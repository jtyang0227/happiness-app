package api

import (
	"io"
	"mime"
	"strings"
)

type upFile struct {
	Data     []byte
	Size     int
	MimeType string
	Name     string
}

// Multipart — multer FileInterceptor: 파일 1개(필드 name) + 텍스트 칸. 20MB 넘으면 400 F002, multipart가 아니면 파일 없음
func (c *Ctx) Multipart(field string) (*upFile, map[string]string) {
	ct, _, _ := mime.ParseMediaType(c.R.Header.Get("Content-Type"))
	fields := map[string]string{}
	if ct != "multipart/form-data" {
		for k, v := range c.Body() {
			if s, isStr := v.(string); isStr {
				fields[k] = s
			} else {
				fields[k] = javaToString(v)
			}
		}
		return nil, fields
	}
	mr, err := c.R.MultipartReader()
	if err != nil {
		panic(formatErr("Cannot deserialize multipart"))
	}
	var file *upFile
	for {
		part, err := mr.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			panic(formatErr("Cannot deserialize multipart"))
		}
		name := part.FormName()
		if part.FileName() != "" || name == field {
			data, err := io.ReadAll(io.LimitReader(part, 20*1024*1024+1))
			if err != nil {
				panic(formatErr("Cannot deserialize multipart"))
			}
			if len(data) > 20*1024*1024 {
				panic(&tooLarge{})
			}
			if name == field && file == nil {
				mt := part.Header.Get("Content-Type")
				if mt == "" {
					mt = "application/octet-stream"
				}
				file = &upFile{Data: data, Size: len(data), MimeType: strings.TrimSpace(mt), Name: part.FileName()}
			} else if name != field {
				// multer: 모르는 파일 필드는 "Unexpected field" 400
				panic(&badJSON{})
			}
			continue
		}
		v, _ := io.ReadAll(io.LimitReader(part, 1024*1024))
		fields[name] = string(v)
	}
	return file, fields
}
