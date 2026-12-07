package api

// 챗봇(assistant) · 카나리 플래그 · 앱 /admin 운영 조회 — TS assistant/, canary/, admin-ops/

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// ── 챗봇 ────────────────────────────────────────────────────────────────

const (
	assistantFallback = "죄송해요, 지금은 답변을 드리기 어려워요. 다시 한번 말씀해주시겠어요?"
	assistantFailed   = "AI 응답 생성에 실패했습니다. 잠시 후 다시 시도해주세요."
)

const portfolioSystemPrompt = `당신은 사진작가 포트폴리오 갤러리 서비스 'Happiness'의 방문객 응대 도우미입니다.
방문객이 포트폴리오를 둘러보다가 촬영 문의, 예약 절차, 서비스 이용 방법 등을
물어보면 친절하고 간결하게 한국어로 답변하세요.

지켜야 할 것:
- 특정 작가의 실제 사진, 가격, 예약 가능 일정 등 구체적인 데이터는 알지 못합니다.
  그런 질문에는 "정확한 정보는 포트폴리오 페이지의 문의하기 또는 예약 버튼을
  이용해 작가에게 직접 문의해주세요"라고 안내하세요.
- 답변은 3~4문장 이내로 간결하게 작성하세요.
- 서비스와 무관한 질문(코딩, 시사, 개인정보 등)에는 정중히 답변을 거절하세요.
`

const workspaceSystemPrompt = `당신은 사진작가 포트폴리오 갤러리 서비스 'Happiness'의 사용법을 안내하는
도우미입니다. 로그인한 작가 회원이 사진 등록, 시리즈 관리, 촬영 예약, 납품,
약속(미팅) 기능 등 앱 사용법을 물어보면 친절하고 간결하게 한국어로 답변하세요.

지켜야 할 것:
- 로그인한 사용자의 실제 사진, 통계, 예약 데이터는 알지 못합니다. 구체적인
  본인 데이터에 대한 질문에는 "프로필 페이지의 해당 메뉴에서 확인하실 수
  있어요"처럼 안내하세요.
- 답변은 3~4문장 이내로 간결하게 작성하세요.
- 서비스와 무관한 질문에는 정중히 답변을 거절하세요.
`

func assistantErr(msg string) *RawBodyError { return &RawBodyError{503, obj("error", msg)} }

func assistantReply(ctx context.Context, system string, b map[string]any) any {
	message := jsonString(b["message"], "message")
	type turn struct{ role, content *string }
	hist := []turn{}
	if b["history"] != nil {
		arr, isArr := b["history"].([]any)
		if !isArr {
			panic(formatErr("Cannot deserialize history"))
		}
		for _, h := range arr {
			o, _ := h.(map[string]any)
			hist = append(hist, turn{jsonString(o["role"], "role"), jsonString(o["content"], "content")})
		}
	}
	key := os.Getenv("GEMINI_API_KEY")
	if javaIsBlank(&key) {
		panic(assistantErr("AI 어시스턴트가 아직 설정되지 않았습니다. 관리자에게 문의해주세요."))
	}
	if javaIsBlank(message) {
		panic(assistantErr("메시지를 입력해주세요."))
	}
	if jsLen(*message) > 2000 {
		panic(assistantErr("메시지가 너무 깁니다. 2000자 이내로 입력해주세요."))
	}
	if len(hist) > 20 {
		hist = hist[len(hist)-20:]
	}
	part := func(role, text string) map[string]any {
		return map[string]any{"role": role, "parts": []any{map[string]any{"text": text}}}
	}
	contents := []any{}
	for _, h := range hist {
		if javaIsBlank(h.content) {
			continue
		}
		role := "user"
		if h.role != nil && *h.role == "model" {
			role = "model"
		}
		contents = append(contents, part(role, *h.content))
	}
	contents = append(contents, part("user", *message))
	model := os.Getenv("GEMINI_MODEL")
	if model == "" {
		model = "gemini-3-flash-preview"
	}
	body, _ := json.Marshal(map[string]any{"contents": contents, "systemInstruction": map[string]any{"parts": []any{map[string]any{"text": system}}}})
	req, _ := http.NewRequestWithContext(ctx, "POST", geminiURL+url.PathEscape(model)+":generateContent", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-goog-api-key", key)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		log.Printf("[GeminiClient] Gemini API 호출 실패: %v", err)
		panic(assistantErr(assistantFailed))
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	if res.StatusCode < 200 || res.StatusCode > 299 {
		log.Printf("[GeminiClient] Gemini API 오류 응답: %s", raw)
		panic(assistantErr(assistantFailed))
	}
	var data struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text any `json:"text"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	if json.Unmarshal(raw, &data) != nil || len(data.Candidates) == 0 || len(data.Candidates[0].Content.Parts) == 0 || data.Candidates[0].Content.Parts[0].Text == nil {
		return obj("reply", assistantFallback)
	}
	return obj("reply", jsString(data.Candidates[0].Content.Parts[0].Text))
}

// ── 카나리 ──────────────────────────────────────────────────────────────

type canaryRule struct {
	percent int
	allow   map[int64]bool
}

// canaryFlags — 알려진 플래그와 기본 비율 (TS CANARY_FLAGS와 같게)
var canaryFlags = []struct {
	name    string
	percent int
}{{"colorHunt", 100}}

var canaryPartRe = regexp.MustCompile(`^([A-Za-z][\w-]*)=(\d{1,3})(?::([\d|]+))?$`)

func parseCanaryEnv(raw string) map[string]canaryRule {
	rules := map[string]canaryRule{}
	for _, part := range strings.Split(raw, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		m := canaryPartRe.FindStringSubmatch(part)
		if m == nil {
			log.Printf("[Canary] CANARY 무시: 형식이 틀림: %s", part)
			continue
		}
		known := false
		for _, f := range canaryFlags {
			known = known || f.name == m[1]
		}
		if !known {
			log.Printf("[Canary] CANARY 무시: 모르는 플래그: %s", m[1])
			continue
		}
		pct, _ := strconv.Atoi(m[2])
		allow := map[int64]bool{}
		for _, id := range strings.Split(m[3], "|") {
			if n, err := strconv.ParseInt(id, 10, 64); err == nil && n > 0 {
				allow[n] = true
			}
		}
		rules[m[1]] = canaryRule{int(math.Min(100, math.Max(0, float64(pct)))), allow}
	}
	return rules
}

func canaryBucket(flag string, memberID int64) uint32 {
	h := sha256.Sum256([]byte(fmt.Sprintf("%s:%d", flag, memberID)))
	return binary.BigEndian.Uint32(h[:4]) % 100
}

func canaryOn(rules map[string]canaryRule, flag string, def int, member *AuthUser) bool {
	rule, has := rules[flag]
	if !has {
		rule = canaryRule{def, nil}
	}
	if rule.percent >= 100 {
		return true
	}
	if member == nil {
		return false
	}
	if rule.allow[member.ID] {
		return true
	}
	return int(canaryBucket(flag, member.ID)) < rule.percent
}

// ── 운영 조회 ───────────────────────────────────────────────────────────

func opsInt(v string) int {
	n, _ := jsParseInt(v)
	return int(max(-1<<31, min(1<<31, n)))
}

func opsPaging(c *Ctx) (p, s int) {
	page, size := "0", "20"
	if v, has := c.Q("page"); has {
		page = v
	}
	if v, has := c.Q("size"); has {
		size = v
	}
	p = max(0, opsInt(page))
	s = opsInt(size)
	if s == 0 {
		s = 20
	}
	s = min(100, max(1, s))
	return
}

func maskEmailP(e *string) *string {
	if e == nil {
		return nil
	}
	v := maskEmailAdmin(*e)
	return &v
}

func maskTelP(t *string) *string {
	if t == nil {
		return nil
	}
	v := maskTel(*t)
	return &v
}

func opsNames(c *Ctx, ids []int64) map[int64]string {
	out := map[int64]string{}
	if len(ids) == 0 {
		return out
	}
	for _, m := range all[struct {
		Id   int64  `db:"id"`
		Name string `db:"name"`
	}](c, `SELECT id, name FROM members WHERE id = ANY($1)`, ids) {
		out[m.Id] = m.Name
	}
	return out
}

func nameOrNil(m map[int64]string, id int64) any {
	if v, has := m[id]; has {
		return v
	}
	return nil
}

func init() {
	register(func(s *Server) {
		s.handle("POST /api/assistant/chat", public, func(c *Ctx) any {
			c.Status(200)
			if !s.shared.allow(c.ctx, "assistant-ip:"+c.ClientIP(), 10, 60) {
				panic(&RawBodyError{429, obj("error", "잠시 후 다시 시도해주세요.")})
			}
			return assistantReply(c.ctx, portfolioSystemPrompt, c.Body())
		})
		s.handle("POST /api/assistant/chat/workspace", authed, func(c *Ctx) any {
			c.Status(200)
			if !s.shared.allow(c.ctx, fmt.Sprintf("assistant-member:%d", c.User.ID), 20, 60) {
				panic(&RawBodyError{429, obj("error", "잠시 후 다시 시도해주세요.")})
			}
			return assistantReply(c.ctx, workspaceSystemPrompt, c.Body())
		})

		rules := parseCanaryEnv(os.Getenv("CANARY"))
		summary := []string{}
		for _, f := range canaryFlags {
			p := f.percent
			if r, has := rules[f.name]; has {
				p = r.percent
			}
			summary = append(summary, fmt.Sprintf("%s=%d%%", f.name, p))
		}
		log.Printf("[Canary] 카나리 비율: %s", strings.Join(summary, ", "))
		s.handle("GET /api/flags", public, func(c *Ctx) any {
			c.W.Header().Set("Cache-Control", "no-store")
			flags := O{}
			for _, f := range canaryFlags {
				flags = append(flags, KV{f.name, canaryOn(rules, f.name, f.percent, c.User)})
			}
			return obj("flags", flags)
		})

		s.handle("GET /api/admin/ops/stats", admin, func(c *Ctx) any {
			weekAgo := nowUTC().Add(-7 * 24 * time.Hour)
			n := func(sql string, args ...any) int64 { return count(c, sql, args...) }
			return ok(obj(
				"members", n(`SELECT count(*) FROM members`),
				"newMembers", n(`SELECT count(*) FROM members WHERE created_at >= $1`, weekAgo),
				"suspended", n(`SELECT count(*) FROM members WHERE status='SUSPENDED'`),
				"photos", n(`SELECT count(*) FROM photos`),
				"newPhotos", n(`SELECT count(*) FROM photos WHERE created_at >= $1`, weekAgo),
				"inquiries", n(`SELECT count(*) FROM inquiries`),
				"unreadInquiries", n(`SELECT count(*) FROM inquiries WHERE is_read=false`),
				"bookings", n(`SELECT count(*) FROM bookings`),
				"requestedBookings", n(`SELECT count(*) FROM bookings WHERE status='REQUESTED'`),
				"gatherings", n(`SELECT count(*) FROM gatherings`),
				"recruiting", n(`SELECT count(*) FROM gatherings WHERE status='RECRUITING'`),
				"pendingReports", n(`SELECT count(*) FROM reports WHERE status='PENDING'`),
			))
		})
		s.handle("GET /api/admin/ops/inquiries", admin, func(c *Ctx) any {
			p, sz := opsPaging(c)
			total := count(c, `SELECT count(*) FROM inquiries`)
			rows := all[MInquiries](c, `SELECT * FROM inquiries ORDER BY created_at DESC LIMIT $1 OFFSET $2`, sz, p*sz)
			ids := []int64{}
			for _, r := range rows {
				ids = append(ids, r.ReceiverMemberId)
			}
			names := opsNames(c, ids)
			log.Printf("[AdminOps] [ADMIN] inquiries viewed page=%d by memberId=%d", p, c.User.ID)
			content := []O{}
			for _, r := range rows {
				content = append(content, obj("id", r.Id, "receiverMemberId", r.ReceiverMemberId, "receiverName", nameOrNil(names, r.ReceiverMemberId),
					"senderName", r.SenderName, "senderEmail", maskEmailAdmin(r.SenderEmail), "shootType", r.ShootType, "shootDate", r.ShootDate,
					"budget", r.Budget, "message", r.Message, "isRead", r.IsRead, "createdAt", ldt(r.CreatedAt)))
			}
			return ok(obj("content", content, "page", p, "size", sz, "total", total))
		})
		s.handle("GET /api/admin/ops/bookings", admin, func(c *Ctx) any {
			p, sz := opsPaging(c)
			where, args := "", []any{}
			if st, has := c.Q("status"); has && st != "" {
				where, args = " WHERE status=$1", []any{st}
			}
			total := count(c, `SELECT count(*) FROM bookings`+where, args...)
			n := len(args)
			rows := all[MBookings](c, fmt.Sprintf(`SELECT * FROM bookings%s ORDER BY created_at DESC LIMIT $%d OFFSET $%d`, where, n+1, n+2), append(args, sz, p*sz)...)
			ids := []int64{}
			for _, r := range rows {
				ids = append(ids, r.MemberId)
			}
			names := opsNames(c, ids)
			log.Printf("[AdminOps] [ADMIN] bookings viewed page=%d by memberId=%d", p, c.User.ID)
			content := []O{}
			for _, r := range rows {
				content = append(content, obj("id", r.Id, "memberId", r.MemberId, "photographerName", nameOrNil(names, r.MemberId),
					"clientName", r.ClientName, "clientPhone", maskTelP(r.ClientPhone), "clientEmail", maskEmailP(r.ClientEmail),
					"shootDate", ld(r.ShootDate), "shootTime", r.ShootTime, "shootType", r.ShootType, "status", r.Status, "createdAt", ldt(r.CreatedAt)))
			}
			return ok(obj("content", content, "page", p, "size", sz, "total", total))
		})
		s.handle("GET /api/admin/ops/gatherings", admin, func(c *Ctx) any {
			p, sz := opsPaging(c)
			where, args := "", []any{}
			if st, has := c.Q("status"); has && st != "" {
				where, args = " WHERE status=$1", []any{st}
			}
			total := count(c, `SELECT count(*) FROM gatherings`+where, args...)
			n := len(args)
			rows := all[MGatherings](c, fmt.Sprintf(`SELECT * FROM gatherings%s ORDER BY start_date_time DESC LIMIT $%d OFFSET $%d`, where, n+1, n+2), append(args, sz, p*sz)...)
			ids, creators := []int64{}, []int64{}
			for _, r := range rows {
				ids = append(ids, r.Id)
				creators = append(creators, r.CreatedBy)
			}
			names := opsNames(c, creators)
			counts := map[int64]int64{}
			if len(ids) > 0 {
				counts = groupCounts(c, `SELECT gathering_id, count(*) FROM gathering_participants WHERE gathering_id = ANY($1) AND status='PARTICIPATING' GROUP BY gathering_id`, ids)
			}
			content := []O{}
			for _, r := range rows {
				content = append(content, obj("id", r.Id, "title", r.Title, "category", r.Category, "location", r.Location, "status", r.Status,
					"startDateTime", ldt(r.StartDateTime), "maxParticipants", r.MaxParticipants, "participantCount", counts[r.Id],
					"createdBy", r.CreatedBy, "creatorName", nameOrNil(names, r.CreatedBy), "createdAt", ldt(r.CreatedAt)))
			}
			return ok(obj("content", content, "page", p, "size", sz, "total", total))
		})
	})
}

