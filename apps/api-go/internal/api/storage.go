package api

// Supabase Storage(TS storage/) — SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY·SUPABASE_BUCKET(기본 images)

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
)

const immutableCache = "public, max-age=31536000, immutable"

var storageClient = &http.Client{Timeout: 60 * time.Second}

// storageErr — Spring StorageException: 전역 핸들러가 없어 500 C001
type storageErr struct{ msg string }

func (e *storageErr) Error() string { return e.msg }

func supaURL() string { return os.Getenv("SUPABASE_URL") }
func supaBucket() string {
	if b := os.Getenv("SUPABASE_BUCKET"); b != "" {
		return b
	}
	return "images"
}
func publicBase() string { return supaURL() + "/storage/v1/object/public" }

func uploadBytes(ctx context.Context, data []byte, key, ct string) string {
	u := fmt.Sprintf("%s/storage/v1/object/%s/%s", supaURL(), url.PathEscape(supaBucket()), strings.ReplaceAll(url.PathEscape(key), "/", "%2F"))
	req, err := http.NewRequestWithContext(ctx, "POST", u, bytes.NewReader(data))
	if err != nil {
		panic(&storageErr{err.Error()})
	}
	req.Header.Set("Authorization", "Bearer "+os.Getenv("SUPABASE_SERVICE_ROLE_KEY"))
	req.Header.Set("Content-Type", ct)
	req.Header.Set("x-upsert", "true")
	req.Header.Set("Cache-Control", immutableCache)
	res, err := storageClient.Do(req)
	if err != nil {
		panic(&storageErr{"fetch failed"})
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	if res.StatusCode < 200 || res.StatusCode > 299 {
		panic(&storageErr{"Supabase 업로드 실패: " + string(body)})
	}
	pub := publicBase() + "/" + supaBucket() + "/" + key
	log.Printf("Supabase upload success: %s", pub)
	return pub
}

func isOwnPublicURL(u *string) bool {
	prefix := publicBase() + "/" + supaBucket() + "/"
	if u == nil || !strings.HasPrefix(*u, prefix) {
		return false
	}
	key := (*u)[len(prefix):]
	return jsTrim(key) != "" && !strings.Contains(key, "..") && jsLen(*u) <= 255
}

func deleteImage(ctx context.Context, key string) error {
	b, _ := json.Marshal(map[string]any{"prefixes": []string{key}})
	req, _ := http.NewRequestWithContext(ctx, "DELETE", supaURL()+"/storage/v1/object/"+supaBucket(), bytes.NewReader(b))
	req.Header.Set("Authorization", "Bearer "+os.Getenv("SUPABASE_SERVICE_ROLE_KEY"))
	req.Header.Set("Content-Type", "application/json")
	res, err := storageClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	if res.StatusCode < 200 || res.StatusCode > 299 {
		return fmt.Errorf("Supabase 삭제 실패: %s", body)
	}
	log.Printf("Supabase delete success: %s", key)
	return nil
}

var quickKeyRe = regexp.MustCompile(`^photos/([0-9a-f-]{36}\.(?:jpg|png))$`)

// deletePhotoVariants — 우리 주소면 변형(4단계 또는 쉬운 등록 2개)을 지운다, 실패는 무시
func deletePhotoVariants(ctx context.Context, imageURL string) {
	prefix := publicBase() + "/" + supaBucket() + "/"
	if imageURL == "" || !strings.HasPrefix(imageURL, prefix) {
		return
	}
	key := imageURL[len(prefix):]
	if m := quickKeyRe.FindStringSubmatch(key); m != nil {
		for _, k := range []string{key, "photos/thumbs/" + m[1]} {
			if err := deleteImage(ctx, k); err != nil {
				log.Printf("사진 삭제 실패(무시하고 계속): %s - %v", k, err)
			}
		}
		return
	}
	if !strings.Contains(key, "_1024.") {
		return
	}
	for _, size := range photoSizes {
		k := strings.Replace(key, "_1024.", fmt.Sprintf("_%d.", size), 1)
		if err := deleteImage(ctx, k); err != nil {
			log.Printf("사진 변형 삭제 실패(무시하고 계속): %s - %v", k, err)
		}
	}
}

func uploadImageFile(ctx context.Context, f *upFile, folder string) string {
	if f == nil || f.Size == 0 {
		panic(&storageErr{"파일이 비어있습니다."})
	}
	if f.Size > 20*1024*1024 {
		panic(&storageErr{"파일 크기는 20MB를 초과할 수 없습니다."})
	}
	switch f.MimeType {
	case "image/jpeg", "image/png", "image/webp", "image/gif":
	default:
		panic(&storageErr{"허용되지 않는 파일 형식입니다. (JPEG, PNG, WebP, GIF만 허용)"})
	}
	actual := detectImageType(f.Data)
	if actual == "" {
		panic(&storageErr{"이미지 파일이 아닙니다. (JPEG, PNG, WebP, GIF만 허용)"})
	}
	data, ext := shrinkUpload(f.Data, actual, imageExtension(actual))
	return uploadBytes(ctx, data, folder+"/"+uuid.NewString()+"."+ext, actual)
}

func init() {
	register(func(s *Server) {
		s.handle("POST /api/upload/image", authed, func(c *Ctx) any {
			c.Status(200)
			file, _ := c.Multipart("file")
			if file == nil {
				panic(fmt.Errorf("Required part 'file' is not present."))
			}
			folder := "photos"
			if f, has := c.Q("folder"); has {
				folder = f
			}
			if strings.Contains(folder, "..") || strings.Contains(folder, "/") {
				c.Status(400)
				return obj("error", "유효하지 않은 folder 값입니다.")
			}
			return obj("url", uploadImageFile(c.ctx, file, folder), "status", "success")
		})
	})
}
