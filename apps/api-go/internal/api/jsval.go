package api

// JSON 본문 값 다루기 — TS 쪽(Jackson 흉내 json-body.ts, JS 진리값 등)과 같은 결과를 내는 도우미

import (
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"
)

// truthy — JS 진리값
func truthy(v any) bool {
	switch x := v.(type) {
	case nil:
		return false
	case bool:
		return x
	case string:
		return x != ""
	case json.Number:
		f, _ := x.Float64()
		return f != 0 && !math.IsNaN(f)
	case float64:
		return x != 0
	}
	return true
}

// sval — 문자열이면 값과 true
func sval(v any) (string, bool) {
	s, isStr := v.(string)
	return s, isStr
}

// strField — TS `body.x` 가 문자열로 쓰이는 곳: 없거나 null이면 nil, 문자열이면 그 값, 다른 타입은 JS가 .trim() 등에서 터지므로 500
func strField(m map[string]any, k string) *string {
	v, has := m[k]
	if !has || v == nil {
		return nil
	}
	if s, isStr := v.(string); isStr {
		return &s
	}
	panic(fmt.Errorf("TypeError: %s is not a string", k))
}

// mustStr — TS에서 바로 .trim() 하는 필수 문자열(없으면 TypeError → 500)
func mustStr(m map[string]any, k string) string {
	p := strField(m, k)
	if p == nil {
		panic(fmt.Errorf("TypeError: Cannot read properties of undefined (reading 'trim') — %s", k))
	}
	return *p
}

// jsTrim — JS String.prototype.trim(유니코드 공백 포함)
func jsTrim(s string) string {
	return strings.TrimFunc(s, isJSSpace)
}

func isJSSpace(r rune) bool {
	switch r {
	case '\t', '\n', '\v', '\f', '\r', ' ', 0xA0, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF:
		return true
	}
	return r >= 0x2000 && r <= 0x200A
}

func isBlankP(s *string) bool { return s == nil || jsTrim(*s) == "" }

// jsLen — JS 문자열 길이(UTF-16 단위)
func jsLen(s string) int { return len(utf16.Encode([]rune(s))) }

// jsSlice — JS s.slice(0, n) (UTF-16 단위)
func jsSlice(s string, from, to int) string {
	u := utf16.Encode([]rune(s))
	if to > len(u) {
		to = len(u)
	}
	if from > to {
		return ""
	}
	return string(utf16.Decode(u[from:to]))
}

// ── Jackson 변환(json-body.ts) ──

var longRe = regexp.MustCompile(`^[+-]?\d+$`)

func cannot(name string) *clientFormatError { return formatErr("Cannot deserialize %s", name) }

// jsonLong — Long 필드
func jsonLong(v any, name string) *int64 {
	switch x := v.(type) {
	case nil:
		return nil
	case json.Number:
		f, err := x.Float64()
		if err != nil || math.IsInf(f, 0) || math.IsNaN(f) {
			panic(cannot(name))
		}
		if n, err := x.Int64(); err == nil {
			return &n
		}
		n := int64(math.Trunc(f))
		return &n
	case string:
		s := strings.TrimSpace(x)
		if s == "" {
			return nil
		}
		if longRe.MatchString(s) {
			n, err := strconv.ParseInt(s, 10, 64)
			if err == nil {
				return &n
			}
		}
	}
	panic(cannot(name))
}

// jsonInt — Integer 필드(범위 밖이면 실패)
func jsonInt(v any, name string) *int64 {
	n := jsonLong(v, name)
	if n != nil && (*n > math.MaxInt32 || *n < math.MinInt32) {
		panic(cannot(name))
	}
	return n
}

func jsonPrimitiveInt(v any, name string) int64 {
	if n := jsonInt(v, name); n != nil {
		return *n
	}
	return 0
}

// jsonString — String 필드: 숫자·불리언은 글자로, 객체·배열 실패
func jsonString(v any, name string) *string {
	switch x := v.(type) {
	case nil:
		return nil
	case string:
		return &x
	case json.Number:
		s := jsNumberString(x)
		return &s
	case bool:
		s := strconv.FormatBool(x)
		return &s
	}
	panic(cannot(name))
}

// jsNumberString — JS String(number)
func jsNumberString(n json.Number) string {
	f, err := n.Float64()
	if err != nil {
		return n.String()
	}
	return jsNum(f)
}

func jsNum(f float64) string {
	if f == math.Trunc(f) && math.Abs(f) < 1e21 {
		return strconv.FormatFloat(f, 'f', -1, 64)
	}
	return strconv.FormatFloat(f, 'g', -1, 64)
}

func jsonPrimitiveBool(v any, name string) bool {
	switch x := v.(type) {
	case nil:
		return false
	case bool:
		return x
	case json.Number:
		if n, err := x.Int64(); err == nil {
			return n != 0
		}
	case string:
		s := strings.TrimSpace(x)
		if s == "true" {
			return true
		}
		if s == "false" || s == "" {
			return false
		}
	}
	panic(cannot(name))
}

// jsonBool — Boolean(래퍼)
func jsonBool(v any, name string) *bool {
	if v == nil {
		return nil
	}
	if s, isStr := v.(string); isStr && strings.TrimSpace(s) == "" {
		return nil
	}
	b := jsonPrimitiveBool(v, name)
	return &b
}

func jsonDouble(v any, name string) *float64 {
	switch x := v.(type) {
	case nil:
		return nil
	case json.Number:
		f, err := x.Float64()
		if err == nil {
			return &f
		}
	case string:
		s := strings.TrimSpace(x)
		if s == "" {
			return nil
		}
		if f, err := strconv.ParseFloat(s, 64); err == nil && !math.IsInf(f, 0) {
			return &f
		}
	}
	panic(cannot(name))
}

var ldRe = regexp.MustCompile(`^(\d{4})-(\d{2})-(\d{2})$`)

// jsonLocalDate — "yyyy-MM-dd", 빈 문자열 nil
func jsonLocalDate(v any, name string) *time.Time {
	if v == nil {
		return nil
	}
	if s, isStr := v.(string); isStr {
		s = strings.TrimSpace(s)
		if s == "" {
			return nil
		}
		if m := ldRe.FindStringSubmatch(s); m != nil {
			y, _ := strconv.Atoi(m[1])
			mo, _ := strconv.Atoi(m[2])
			d, _ := strconv.Atoi(m[3])
			t := time.Date(y, time.Month(mo), d, 0, 0, 0, 0, time.UTC)
			if t.Year() == y && int(t.Month()) == mo && t.Day() == d {
				return &t
			}
		}
	}
	panic(cannot(name))
}

var ldtRe = regexp.MustCompile(`^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?Z?$`)

// jsonLocalDateTime — "yyyy-MM-ddTHH:mm[:ss[.f]]"
func jsonLocalDateTime(v any, name string) *time.Time {
	if v == nil {
		return nil
	}
	if s, isStr := v.(string); isStr {
		s = strings.TrimSpace(s)
		if s == "" {
			return nil
		}
		if m := ldtRe.FindStringSubmatch(s); m != nil {
			a := func(i int) int { n, _ := strconv.Atoi(m[i]); return n }
			y, mo, d, h, mi := a(1), a(2), a(3), a(4), a(5)
			se := 0
			if m[6] != "" {
				se = a(6)
			}
			ms := 0
			if m[7] != "" {
				f, _ := strconv.ParseFloat("0."+m[7], 64)
				ms = int(math.Floor(f * 1000))
			}
			t := time.Date(y, time.Month(mo), d, h, mi, se, ms*1e6, time.UTC)
			if int(t.Month()) == mo && t.Day() == d && h < 24 && mi < 60 && se < 60 {
				return &t
			}
		}
	}
	panic(cannot(name))
}

func jsonStringList(v any, name string) []string {
	if v == nil {
		return nil
	}
	arr, isArr := v.([]any)
	if !isArr {
		panic(cannot(name))
	}
	out := make([]string, 0, len(arr))
	for _, x := range arr {
		s := jsonString(x, name)
		if s == nil {
			out = append(out, "")
		} else {
			out = append(out, *s)
		}
	}
	return out
}

// javaToString — Map 값의 Java toString
func javaToString(v any) string {
	switch x := v.(type) {
	case nil:
		return "null"
	case string:
		return x
	case json.Number:
		return jsNumberString(x)
	case bool:
		return strconv.FormatBool(x)
	case []any:
		parts := make([]string, len(x))
		for i, e := range x {
			parts[i] = javaToString(e)
		}
		return "[" + strings.Join(parts, ", ") + "]"
	case map[string]any:
		parts := []string{}
		for k, e := range x {
			parts = append(parts, k+"="+javaToString(e))
		}
		return "{" + strings.Join(parts, ", ") + "}"
	}
	return fmt.Sprint(v)
}

// javaIntValue — 컨트롤러 num(): Number면 intValue, 아니면 Integer.parseInt(실패 400 C002)
func javaIntValue(v any) int64 {
	if n, isNum := v.(json.Number); isNum {
		f, _ := n.Float64()
		if math.IsNaN(f) {
			return 0
		}
		if f != math.Trunc(f) {
			return int64(math.Max(math.MinInt32, math.Min(math.MaxInt32, math.Trunc(f))))
		}
		if f >= math.MinInt32 && f <= math.MaxInt32 {
			return int64(f)
		}
		i, _ := n.Int64()
		return int64(int32(i))
	}
	s := javaToString(v)
	n, err := strconv.ParseInt(s, 10, 64)
	if !longRe.MatchString(s) || err != nil || n > math.MaxInt32 || n < math.MinInt32 {
		panic(&AppError{Status: 400, Code: "C002", Message: fmt.Sprintf("For input string: \"%s\"", s)})
	}
	return n
}

// javaStrip — Java String.strip(Character.isWhitespace)
func javaStrip(s string) string {
	return strings.TrimFunc(s, func(r rune) bool {
		switch {
		case r == '\t' || r == '\n' || r == '\v' || r == '\f' || r == '\r' || (r >= 0x1C && r <= 0x1F) || r == ' ':
			return true
		case r == 0x1680 || (r >= 0x2000 && r <= 0x2006) || (r >= 0x2008 && r <= 0x200A) || r == 0x2028 || r == 0x2029 || r == 0x205F || r == 0x3000:
			return true
		}
		return false
	})
}

func javaIsBlank(s *string) bool { return s == nil || javaStrip(*s) == "" }

// javaTrim — U+0020 이하만 자름
func javaTrim(s string) string {
	return strings.TrimFunc(s, func(r rune) bool { return r <= 0x20 })
}

// htmlEscape — Spring HtmlUtils.htmlEscape
func htmlEscape(s string) string {
	r := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", "\"", "&quot;", "'", "&#39;")
	return r.Replace(s)
}

// javaSplit — Java String.split(sep) (끝의 빈 문자열 버림)
func javaSplit(s, sep string) []string {
	parts := strings.Split(s, sep)
	for len(parts) > 1 && parts[len(parts)-1] == "" {
		parts = parts[:len(parts)-1]
	}
	if len(parts) == 1 && parts[0] == "" && s != "" {
		return []string{}
	}
	return parts
}

// p — 포인터 만들기
func p[T any](v T) *T { return &v }

// deref — nil이면 JSON null
func nv[T any](v *T) any {
	if v == nil {
		return nil
	}
	return *v
}
