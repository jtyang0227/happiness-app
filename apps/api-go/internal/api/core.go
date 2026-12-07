package api

// 요청·응답 공통 — Nest(apps/api)의 컨트롤러·전역 필터·가드와 같은 동작을 Go로 옮긴 것.
// 핸들러는 응답 값을 돌려주고, 오류는 panic(*AppError 등)으로 던진다(Nest의 throw와 같은 흐름 — 핸들러 래퍼가 recover).

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net/http"
	"net/url"
	"regexp"
	"runtime/debug"
	"strconv"
	"strings"
	"time"
)

// ── 오류 ────────────────────────────────────────────────────────────

// AppError — 응답 본문 code까지 정해진 오류 (TS AppError)
type AppError struct {
	Status     int
	Code       string
	Message    string
	RetryAfter *int64
}

func (e *AppError) Error() string { return e.Message }

type errDef struct {
	status int
	code   string
	msg    string
}

// ErrorCode 표 — Spring ErrorCode와 같은 값
var (
	ErrInternal      = errDef{500, "C001", "서버 내부 오류가 발생했습니다."}
	ErrInvalidInput  = errDef{400, "C002", "잘못된 입력값입니다."}
	ErrNotFound      = errDef{404, "C004", "요청한 리소스를 찾을 수 없습니다."}
	ErrUnauthorized  = errDef{401, "A001", "인증이 필요합니다."}
	ErrInvalidToken  = errDef{401, "A002", "유효하지 않은 토큰입니다."}
	ErrExpiredToken  = errDef{401, "A003", "만료된 토큰입니다."}
	ErrInvalidRefresh = errDef{401, "A004", "유효하지 않은 리프레시 토큰입니다."}
	ErrLoginFailed   = errDef{401, "A005", "이메일 또는 비밀번호가 올바르지 않습니다."}
	ErrAccountLocked = errDef{423, "A006", "계정이 잠겼습니다. 잠시 후 다시 시도해주세요."}
	ErrForbidden     = errDef{403, "B001", "접근 권한이 없습니다."}
	ErrTooMany       = errDef{429, "R001", "요청이 너무 많습니다. 잠시 후 다시 시도해주세요."}
	ErrMemberNotFound = errDef{404, "M001", "사용자를 찾을 수 없습니다."}
	ErrFileSize      = errDef{400, "F002", "파일 크기가 초과되었습니다."}
)

// errOf — AppError.of(key, detail?)
func errOf(d errDef, detail ...string) *AppError {
	m := d.msg
	if len(detail) > 0 {
		m = detail[0]
	}
	return &AppError{Status: d.status, Code: d.code, Message: m}
}

// badInput — IllegalArgumentException → 400 C002 + 사유
func badInput(msg string) *AppError { return errOf(ErrInvalidInput, msg) }

// statusErr — ResponseStatusException(status, reason) → code는 상태 숫자 문자열
func statusErr(status int, reason string) *AppError {
	return &AppError{Status: status, Code: strconv.Itoa(status), Message: reason}
}

// RawBodyError — 본문을 그대로 내보내는 오류 (PhotoController의 {status:'error', message})
type RawBodyError struct {
	Status int
	Body   any
}

func (e *RawBodyError) Error() string { return fmt.Sprint(e.Body) }

// EmptyError — 본문 없는 상태 응답
type EmptyError struct{ Status int }

func (e *EmptyError) Error() string { return strconv.Itoa(e.Status) }

// clientFormatError — Spring 필수 파라미터 누락·타입 변환 실패·본문 역직렬화 실패 → 400 C002
type clientFormatError struct{ msg string }

func (e *clientFormatError) Error() string { return e.msg }

func formatErr(format string, a ...any) *clientFormatError {
	return &clientFormatError{msg: fmt.Sprintf(format, a...)}
}

// ── 응답 값 ──────────────────────────────────────────────────────────

// KV·O — 키 순서를 지키는 JSON 객체(JS 객체 리터럴과 같은 순서)
type KV struct {
	K string
	V any
}
type O []KV

// obj("k", v, "k2", v2 …)
func obj(kv ...any) O {
	o := make(O, 0, len(kv)/2)
	for i := 0; i+1 < len(kv); i += 2 {
		o = append(o, KV{kv[i].(string), kv[i+1]})
	}
	return o
}

// Set — 있으면 바꾸고 없으면 끝에 붙인다(JS obj.k = v)
func (o *O) Set(k string, v any) {
	for i := range *o {
		if (*o)[i].K == k {
			(*o)[i].V = v
			return
		}
	}
	*o = append(*o, KV{k, v})
}

func (o O) Get(k string) any {
	for _, kv := range o {
		if kv.K == k {
			return kv.V
		}
	}
	return nil
}

// Del — JS delete
func (o *O) Del(k string) {
	for i := range *o {
		if (*o)[i].K == k {
			*o = append((*o)[:i], (*o)[i+1:]...)
			return
		}
	}
}

func (o O) MarshalJSON() ([]byte, error) {
	var b bytes.Buffer
	b.WriteByte('{')
	first := true
	for _, kv := range o {
		if _, skip := kv.V.(undef); skip {
			continue // JS undefined — 키를 뺀다
		}
		if !first {
			b.WriteByte(',')
		}
		first = false
		kb, _ := json.Marshal(kv.K)
		b.Write(kb)
		b.WriteByte(':')
		vb, err := marshal(kv.V)
		if err != nil {
			return nil, err
		}
		b.Write(vb)
	}
	b.WriteByte('}')
	return b.Bytes(), nil
}

// undef — JSON에서 키를 빼는 값(JS undefined)
type undef struct{}

var Undef = undef{}

func marshal(v any) ([]byte, error) {
	var b bytes.Buffer
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return nil, err
	}
	return bytes.TrimRight(b.Bytes(), "\n"), nil
}

// rawJSON — 이미 만든 JSON
type rawJSON []byte

func (r rawJSON) MarshalJSON() ([]byte, error) { return r, nil }

// noContent — 본문 없는 응답(Nest에서 아무것도 안 돌려주는 핸들러)
type noContent struct{}

// textBody — 글자 응답
type textBody struct {
	ContentType string
	Body        string
}

// redirect — 302 등
type redirect struct {
	Status   int
	Location string
}

// ok — Spring ApiResponse(success/code/message/data/timestamp, data null이면 키 생략)
func ok(data ...any) O {
	o := obj("success", true, "code", "200", "message", "성공")
	if len(data) > 0 && !isNil(data[0]) {
		o = append(o, KV{"data", data[0]})
	}
	return append(o, KV{"timestamp", ldt(nowUTC())})
}

func fail(code, message string) O {
	return obj("success", false, "code", code, "message", message, "timestamp", ldt(nowUTC()))
}

func isNil(v any) bool {
	if v == nil {
		return true
	}
	switch x := v.(type) {
	case *string:
		return x == nil
	case *int64:
		return x == nil
	case *int:
		return x == nil
	case *bool:
		return x == nil
	case *float64:
		return x == nil
	case O:
		return x == nil
	case []any:
		return x == nil
	case map[string]any:
		return x == nil
	}
	return false
}

// ── 요청 컨텍스트 ─────────────────────────────────────────────────────

type AuthUser struct {
	ID        int64
	Email     string
	Authority string // WM | SA | US
}

func isAdmin(u *AuthUser) bool { return u != nil && (u.Authority == "WM" || u.Authority == "SA") }

type Ctx struct {
	W      http.ResponseWriter
	R      *http.Request
	S      *Server
	User   *AuthUser
	status int
	query  url.Values // XSS 이스케이프된 쿼리
	body   any
	parsed bool
	db     dbtx
	ctx    context.Context
}

func (c *Ctx) Context() context.Context { return c.ctx }

// Status — 기본 상태 코드 바꾸기(@HttpCode)
func (c *Ctx) Status(code int) { c.status = code }

// Q — 쿼리 값(이스케이프됨), 없으면 ok=false
func (c *Ctx) Q(name string) (string, bool) {
	vs, has := c.query[name]
	if !has || len(vs) == 0 {
		return "", false
	}
	return vs[0], true
}

// QS — 쿼리 값 또는 ""
func (c *Ctx) QS(name string) string { v, _ := c.Q(name); return v }

// QP — 쿼리 값 포인터(없으면 nil)
func (c *Ctx) QP(name string) *string {
	if v, has := c.Q(name); has {
		return &v
	}
	return nil
}

// Header — 헤더 값(Spring 래퍼처럼 escapeHtml4)
func (c *Ctx) Header(name string) string { return escapeHtml4(c.R.Header.Get(name)) }

func (c *Ctx) HeaderP(name string) *string {
	if vs := c.R.Header.Values(name); len(vs) > 0 {
		s := escapeHtml4(vs[0])
		return &s
	}
	return nil
}

// Path — 경로 변수 글자
func (c *Ctx) Path(name string) string { return c.R.PathValue(name) }

var intRe = regexp.MustCompile(`^[+-]?\d+$`)

// PathLong — ParseIntPipe: 숫자가 아니면 400 C002
func (c *Ctx) PathLong(name string) int64 {
	v := c.R.PathValue(name)
	if !intRe.MatchString(v) {
		panic(formatErr("Validation failed (numeric string is expected)"))
	}
	n, err := strconv.ParseInt(v, 10, 64)
	if err != nil {
		panic(formatErr("Validation failed (numeric string is expected)"))
	}
	return n
}

// RequiredLong — @RequestParam Long(필수): 없거나 숫자가 아니면 400 C002
func (c *Ctx) RequiredLong(name string) int64 {
	v, has := c.Q(name)
	if !has {
		panic(formatErr("Required request parameter %s is not present", name))
	}
	return toLong(v, name)
}

// OptionalLong — 없으면 nil, 숫자가 아니면 400 C002
func (c *Ctx) OptionalLong(name string) *int64 {
	v, has := c.Q(name)
	if !has {
		return nil
	}
	n := toLong(v, name)
	return &n
}

// OptionalInt — 없으면 기본값
func (c *Ctx) OptionalInt(name string, def int64) int64 {
	v, has := c.Q(name)
	if !has {
		return def
	}
	return toLong(v, name)
}

func toLong(v, name string) int64 {
	s := strings.TrimSpace(v)
	if !intRe.MatchString(s) {
		panic(formatErr("Failed to convert %s: %s", name, v))
	}
	n, err := strconv.ParseInt(s, 10, 64)
	if err != nil {
		panic(formatErr("Failed to convert %s: %s", name, v))
	}
	return n
}

// Body — JSON(또는 폼) 본문. Express json 파서처럼 객체·배열만, 깨지면 400 C002, JSON이 아니면 {}
func (c *Ctx) Body() map[string]any {
	b := c.BodyAny()
	if m, isMap := b.(map[string]any); isMap {
		return m
	}
	return map[string]any{}
}

// BodyNil — 본문이 없거나 객체가 아니면 nil(Nest `body ?? {}` 와 구분이 필요할 때)
func (c *Ctx) BodyAny() any {
	if c.parsed {
		return c.body
	}
	c.parsed = true
	ct, _, _ := mime.ParseMediaType(c.R.Header.Get("Content-Type"))
	switch {
	case ct == "application/json" || strings.HasSuffix(ct, "+json"):
		raw, err := io.ReadAll(io.LimitReader(c.R.Body, 100*1024+1))
		if err != nil {
			panic(formatErr("Cannot deserialize body"))
		}
		if len(raw) > 100*1024 {
			panic(&tooLarge{})
		}
		if len(bytes.TrimSpace(raw)) == 0 {
			c.body = map[string]any{}
			return c.body
		}
		d := json.NewDecoder(bytes.NewReader(raw))
		d.UseNumber()
		var v any
		if err := d.Decode(&v); err != nil {
			panic(&badJSON{})
		}
		if d.More() {
			panic(&badJSON{})
		}
		switch v.(type) {
		case map[string]any, []any:
		default:
			panic(&badJSON{}) // strict 모드 — 객체·배열만
		}
		c.body = v
	case ct == "application/x-www-form-urlencoded":
		raw, _ := io.ReadAll(io.LimitReader(c.R.Body, 100*1024))
		vals, _ := url.ParseQuery(string(raw))
		m := map[string]any{}
		for k, vs := range vals {
			if len(vs) == 1 {
				m[k] = vs[0]
			} else {
				arr := make([]any, len(vs))
				for i, s := range vs {
					arr[i] = s
				}
				m[k] = arr
			}
		}
		c.body = m
	default:
		c.body = map[string]any{}
	}
	return c.body
}

type tooLarge struct{}

func (*tooLarge) Error() string { return "payload too large" }

type badJSON struct{}

func (*badJSON) Error() string { return "bad json" }

// MustUser — 인증 경로에서 로그인 회원(가드가 이미 확인)
func (c *Ctx) MustUser() *AuthUser {
	if c.User == nil {
		panic(errOf(ErrUnauthorized))
	}
	return c.User
}

func (c *Ctx) ClientIP() string { return clientIP(c.R) }

// ── 라우팅 ──────────────────────────────────────────────────────────

type access int

const (
	authed access = iota // 로그인 필요
	public               // @Public
	admin                // @Roles('WM','SA')
)

type HandlerFunc func(c *Ctx) any

// handle — "GET /api/x/{id}" 패턴 등록. POST 기본 201(Nest), 나머지 200
func (s *Server) handle(pattern string, acc access, h HandlerFunc) {
	method := strings.SplitN(pattern, " ", 2)[0]
	def := 200
	if method == "POST" {
		def = 201
	}
	s.routes = append(s.routes, pattern)
	s.mux.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) {
		c := &Ctx{W: w, R: r, S: s, status: def, db: s.db, ctx: r.Context()}
		c.query = escapedQuery(r.URL.RawQuery)
		defer func() {
			if rec := recover(); rec != nil {
				if rec == http.ErrAbortHandler {
					panic(rec)
				}
				s.writeError(c, rec)
			}
		}()
		c.User = s.resolveUser(c)
		switch acc {
		case authed:
			if c.User == nil {
				panic(errOf(ErrUnauthorized))
			}
		case admin:
			if c.User == nil {
				panic(errOf(ErrUnauthorized))
			}
			if !isAdmin(c.User) {
				panic(errOf(ErrForbidden))
			}
		}
		res := h(c)
		s.writeResult(c, res)
	})
}

func (s *Server) writeResult(c *Ctx, res any) {
	w := c.W
	switch v := res.(type) {
	case streamed:
		return
	case noContent:
		w.WriteHeader(c.status)
		return
	case nil:
		w.WriteHeader(c.status)
		return
	case textBody:
		w.Header().Set("Content-Type", v.ContentType)
		w.WriteHeader(c.status)
		io.WriteString(w, v.Body)
		return
	case redirect:
		w.Header().Set("Location", v.Location)
		w.WriteHeader(v.Status)
		return
	case []byte:
		w.WriteHeader(c.status)
		w.Write(v)
		return
	}
	writeJSON(w, c.status, res)
}

// streamed — 핸들러가 직접 응답을 썼다(SSE 등)
type streamed struct{}

func writeJSON(w http.ResponseWriter, status int, v any) {
	b, err := marshal(v)
	if err != nil {
		log.Printf("[ERROR] JSON 직렬화 실패: %v", err)
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(500)
		b, _ = marshal(fail(ErrInternal.code, ErrInternal.msg))
		w.Write(b)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	w.Write(b)
}

// writeError — Nest AllExceptionsFilter와 같은 응답
func (s *Server) writeError(c *Ctx, rec any) {
	w := c.W
	switch e := rec.(type) {
	case *AppError:
		body := fail(e.Code, e.Message)
		if e.RetryAfter != nil {
			body = append(body, KV{"retryAfterSeconds", *e.RetryAfter})
		}
		writeJSON(w, e.Status, body)
		return
	case *EmptyError:
		w.WriteHeader(e.Status)
		return
	case *RawBodyError:
		writeJSON(w, e.Status, e.Body)
		return
	case *tooLarge:
		writeJSON(w, 400, fail(ErrFileSize.code, ErrFileSize.msg))
		return
	case *badJSON, *clientFormatError:
		writeJSON(w, 400, fail(ErrInvalidInput.code, ErrInvalidInput.msg))
		return
	}
	if err, isErr := rec.(error); isErr && errors.Is(err, context.Canceled) {
		return
	}
	log.Printf("[ERROR] Unhandled exception %s: %v\n%s", c.R.URL.Path, rec, debug.Stack())
	writeJSON(w, 500, fail(ErrInternal.code, ErrInternal.msg))
}

// ── XSS(escapeHtml4) 쿼리 ─────────────────────────────────────────────

func escapedQuery(raw string) url.Values {
	if raw == "" {
		return url.Values{}
	}
	vals, _ := url.ParseQuery(raw)
	for k, vs := range vals {
		for i, v := range vs {
			vs[i] = escapeHtml4(v)
		}
		vals[k] = vs
	}
	return vals
}

// ── 시간 ────────────────────────────────────────────────────────────

// nowUTC — Prisma Date(밀리초)와 같은 정밀도의 지금 시각
func nowUTC() time.Time { return time.Now().UTC().Truncate(time.Millisecond) }

// ldt — Spring LocalDateTime JSON(시간대 없음, 소수 초 끝 0 제거, 밀리초까지)
func ldt(t time.Time) string {
	t = t.UTC().Truncate(time.Millisecond)
	s := t.Format("2006-01-02T15:04:05")
	ms := t.Nanosecond() / 1e6
	if ms == 0 {
		return s
	}
	f := strings.TrimRight(fmt.Sprintf("%03d", ms), "0")
	return s + "." + f
}

// ldtP — nil이면 JSON null
func ldtP(t *time.Time) any {
	if t == nil {
		return nil
	}
	return ldt(*t)
}

// ld — LocalDate JSON("2026-11-24")
func ld(t time.Time) string { return t.UTC().Format("2006-01-02") }

func ldP(t *time.Time) any {
	if t == nil {
		return nil
	}
	return ld(*t)
}

// todayUTC — LocalDate.now() (UTC 자정)
func todayUTC() time.Time {
	n := time.Now().UTC()
	return time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, time.UTC)
}

// wallClockNow — 한국 시간 벽시계(APP_WALL_CLOCK_OFFSET_MINUTES, 기본 +540분)
func wallClockNow() time.Time {
	off := 540.0
	if raw := envStr("APP_WALL_CLOCK_OFFSET_MINUTES", ""); raw != "" {
		if f, err := strconv.ParseFloat(raw, 64); err == nil {
			off = f
		}
	}
	return time.Now().UTC().Add(time.Duration(off * float64(time.Minute))).Truncate(time.Millisecond)
}
