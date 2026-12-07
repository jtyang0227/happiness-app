package api

// /api/auth/** — 가입·로그인·재발급·로그아웃·회원·관리자 회원 관리(TS auth/·member/)

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"log"
	"math"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
)

const bcryptCost = 10

var (
	emailPattern       = regexp.MustCompile(`^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$`)
	profileNamePattern = regexp.MustCompile(`^[a-z0-9][a-z0-9\-]{1,28}[a-z0-9]$|^[a-z0-9]{1,2}$`)
	instagramPattern   = regexp.MustCompile(`^[a-zA-Z0-9._]{1,30}$`)
	telPattern         = regexp.MustCompile(`^01[0-9]\d{7,8}$`)
	nonDigit           = regexp.MustCompile(`\D`)
)

func b64(s string) string { return base64.StdEncoding.EncodeToString([]byte(s)) }

func sha256hex(s string) string {
	h := sha256.Sum256([]byte(s))
	return hex.EncodeToString(h[:])
}

func hashPassword(pw string) string {
	b, err := bcrypt.GenerateFromPassword([]byte(pw), bcryptCost)
	if err != nil {
		panic(err)
	}
	return string(b)
}

// bcryptMatch — bcryptjs는 72바이트 넘는 비밀번호도 앞 72바이트로 비교한다
func bcryptMatch(pw, hash string) bool {
	b := []byte(pw)
	if len(b) > 72 {
		b = b[:72]
	}
	return bcrypt.CompareHashAndPassword([]byte(hash), b) == nil
}

var (
	dummyOnce sync.Once
	dummyHash string
)

func getDummyHash() string {
	dummyOnce.Do(func() { dummyHash = hashPassword(uuid.NewString()) })
	return dummyHash
}

// memberResponse — Spring MemberResponse와 같은 키·순서
func memberResponse(m *MMembers) O {
	role := "USER"
	if m.Authority == "WM" || m.Authority == "SA" {
		role = "ADMIN"
	}
	return obj("id", m.Id, "email", m.Email, "name", m.Name, "tel", m.Tel, "profileName", nv(m.ProfileName),
		"instagramId", nv(m.InstagramId), "avatarUrl", nv(m.AvatarUrl), "coverUrl", nv(m.CoverUrl), "bio", nv(m.Bio),
		"websiteUrl", nv(m.WebsiteUrl), "location", nv(m.Location), "specialties", nv(m.Specialties), "provider", nv(m.Provider),
		"publicProfile", m.PublicProfile, "emailNotifications", m.EmailNotifications, "portfolioLayout", nv(m.PortfolioLayout),
		"portfolioCoverPhotoId", nv(m.PortfolioCoverPhotoId), "status", m.Status, "authority", m.Authority, "role", role,
		"createdAt", ldt(m.CreatedAt), "updatedAt", ldt(m.UpdatedAt))
}

func withoutContact(o O) O {
	c := append(O{}, o...)
	c.Set("email", nil)
	c.Set("tel", nil)
	return c
}

func maskedContact(o O) O {
	c := append(O{}, o...)
	if e, isStr := c.Get("email").(string); isStr {
		c.Set("email", maskEmailAdmin(e))
	}
	if t, isStr := c.Get("tel").(string); isStr {
		c.Set("tel", maskTel(t))
	}
	return c
}

// maskEmailAdmin — us***@test.com
func maskEmailAdmin(email string) string {
	if jsTrim(email) == "" {
		return email
	}
	at := strings.Index(email, "@")
	if at <= 0 {
		return "***"
	}
	return jsSlice(email, 0, min(2, jsLen(email[:at]))) + "***" + email[at:]
}

// maskTel — 010-****-0002
func maskTel(tel string) string {
	if jsTrim(tel) == "" {
		return tel
	}
	digits := nonDigit.ReplaceAllString(tel, "")
	if len(digits) < 7 {
		return "****"
	}
	if strings.Contains(tel, "-") {
		parts := strings.Split(tel, "-")
		if len(parts) == 3 {
			return parts[0] + "-****-" + parts[2]
		}
	}
	return digits[:3] + "****" + digits[len(digits)-4:]
}

func getMemberByID(c *Ctx, id int64) *MMembers {
	return one[MMembers](c, `SELECT * FROM members WHERE id=$1`, id)
}

func memberOrBad(c *Ctx, id int64) *MMembers {
	m := getMemberByID(c, id)
	if m == nil {
		panic(badInput("회원을 찾을 수 없습니다."))
	}
	return m
}

func normalizeProfileName(raw *string) *string {
	if isBlankP(raw) {
		return nil
	}
	name := strings.ToLower(jsTrim(*raw))
	if !profileNamePattern.MatchString(name) {
		panic(badInput("프로필 이름은 영문 소문자·숫자·하이픈 30자 이하이며, 하이픈으로 시작하거나 끝날 수 없습니다. (예: my-portfolio)"))
	}
	return &name
}

func normalizeTel(raw *string) string {
	if isBlankP(raw) {
		return ""
	}
	digits := nonDigit.ReplaceAllString(*raw, "")
	if !telPattern.MatchString(digits) {
		panic(badInput("올바른 휴대폰 번호 형식이 아닙니다. (예: 010-1234-5678)"))
	}
	mid := len(digits) - 4
	return digits[:3] + "-" + digits[3:mid] + "-" + digits[mid:]
}

func normalizeInstagram(raw *string) *string {
	if isBlankP(raw) {
		return nil
	}
	id := strings.TrimPrefix(jsTrim(*raw), "@")
	if !instagramPattern.MatchString(id) {
		panic(badInput("인스타그램 아이디는 영문, 숫자, 점, 밑줄만 사용 가능하며 30자 이하이어야 합니다."))
	}
	return &id
}

func validateEmail(email *string) {
	if isBlankP(email) {
		panic(badInput("이메일은 필수입니다."))
	}
	if !emailPattern.MatchString(jsTrim(*email)) {
		panic(badInput("올바른 이메일 형식이 아닙니다. (예: user@example.com)"))
	}
}

func validatePassword(pw *string) {
	if pw == nil || jsLen(*pw) < 8 {
		panic(badInput("비밀번호는 8자 이상이어야 합니다."))
	}
}

func existsBy(c *Ctx, sql string, args ...any) bool {
	_, found := val[int64](c, sql, args...)
	return found
}

func tokenResponse(s *Server, m O, access, refresh string) O {
	return obj("accessToken", access, "refreshToken", refresh, "tokenType", "Bearer", "expiresIn", int64(s.jwt.accessTTL/time.Second), "member", m)
}

func resolveDevice(fromBody *string, fromHeader string) string {
	if fromBody != nil && jsTrim(*fromBody) != "" {
		return *fromBody
	}
	if jsTrim(fromHeader) != "" {
		return fromHeader
	}
	return "default"
}

// ── 감사 로그(security_audit_log, 실패해도 요청은 그대로) ──

func maskEmailAudit(email string) string {
	if email == "" || !strings.Contains(email, "@") {
		return "***"
	}
	parts := strings.Split(email, "@")
	local, domain := parts[0], parts[1]
	if jsLen(local) > 2 {
		return jsSlice(local, 0, 2) + "***@" + domain
	}
	return "***@" + domain
}

func (s *Server) audit(memberID *int64, role *string, action, detail, ip string, success bool) {
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, err := s.db.Exec(ctx, `INSERT INTO security_audit_log (created_at, member_id, role, action_type, action_detail, ip_address, success) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
			nowUTC(), memberID, role, action, detail, ip, success)
		if err != nil {
			log.Printf("[AUDIT] 감사 로그 저장 실패: %v", err)
		}
	}()
}

func lockedError(d time.Duration) *AppError {
	minutes := max(1, int64(math.Ceil(float64(d.Milliseconds())/60000)))
	return statusErr(429, fmt.Sprintf("로그인 시도가 너무 많습니다. %d분 뒤에 다시 시도해주세요.", minutes))
}

const loginMaxFailures = 5
const loginLock = 15 * time.Minute

func init() {
	register(func(s *Server) {
		s.handle("POST /api/auth/signup", public, func(c *Ctx) any {
			b := c.Body()
			email, pw := strField(b, "email"), strField(b, "password")
			validateEmail(email)
			validatePassword(pw)
			em := strings.ToLower(jsTrim(*email))
			if existsBy(c, `SELECT id FROM members WHERE email=$1`, em) {
				panic(badInput("이미 등록된 이메일입니다."))
			}
			if !truthy(b["termsAgreed"]) {
				panic(badInput("이용약관에 동의해야 합니다."))
			}
			name := strField(b, "name")
			if isBlankP(name) {
				panic(badInput("이름은 필수입니다."))
			}
			pn := normalizeProfileName(strField(b, "profileName"))
			if pn != nil && existsBy(c, `SELECT id FROM members WHERE profile_name=$1`, *pn) {
				panic(badInput("이미 사용 중인 프로필 이름입니다."))
			}
			ig := normalizeInstagram(strField(b, "instagramId"))
			tel := normalizeTel(strField(b, "tel"))
			t := nowUTC()
			id := insertID(c, `INSERT INTO members (email,password,name,tel,profile_name,instagram_id,status,authority,provider,public_profile,email_notifications,created_at,updated_at)
				VALUES ($1,$2,$3,$4,$5,$6,'ACTIVE','US','local',true,true,$7,$7) RETURNING id`, em, hashPassword(*pw), jsTrim(*name), tel, pn, ig, t)
			return ok(memberResponse(getMemberByID(c, id)))
		})

		s.handle("POST /api/auth/login", public, func(c *Ctx) any {
			c.Status(200)
			b := c.Body()
			ip := c.ClientIP()
			device := resolveDevice(strField(b, "deviceId"), c.Header("X-Device-Id"))
			rawEmail := mustStr(b, "email")
			email := strings.ToLower(jsTrim(rawEmail))
			key := "login:" + email
			if d := s.shared.locked(c.ctx, key); d > 0 {
				panic(lockedError(d))
			}
			m := one[MMembers](c, `SELECT * FROM members WHERE email=$1`, email)
			hash := getDummyHash()
			if m != nil && m.Password != nil {
				hash = *m.Password
			}
			pw := ""
			if v := strField(b, "password"); v != nil {
				pw = *v
			}
			matches := bcryptMatch(pw, hash)
			if m == nil || m.Password == nil || !matches {
				left := s.shared.failure(c.ctx, key, loginMaxFailures, loginLock)
				log.Printf("[SECURITY] 로그인 실패 - email=%s, ip=%s", maskEmailAudit(rawEmail), ip)
				s.audit(nil, nil, "LOGIN_FAILURE", "email="+maskEmailAudit(rawEmail), ip, false)
				if left == 0 {
					panic(lockedError(loginLock))
				}
				if left <= 2 {
					panic(errOf(ErrLoginFailed, fmt.Sprintf("이메일 또는 비밀번호가 올바르지 않습니다. %d번 더 틀리면 %d분 동안 로그인이 잠겨요.", left, int(loginLock/time.Minute))))
				}
				panic(errOf(ErrLoginFailed))
			}
			s.shared.clear(c.ctx, key)
			if m.Status == "SUSPENDED" {
				panic(errOf(ErrAccountLocked))
			}
			access := s.jwt.accessToken(m.Id, m.Email, m.Authority)
			refresh := s.jwt.refreshToken(m.Id, m.Email)
			s.saveRefresh(c.ctx, m.Id, device, refresh)
			s.audit(&m.Id, nil, "LOGIN_SUCCESS", "ip="+ip, ip, true)
			log.Printf("[AUTH] 로그인 성공 - memberId=%d, role=%s, device=%s", m.Id, m.Authority, device)
			return ok(tokenResponse(s, memberResponse(m), access, refresh))
		})

		s.handle("POST /api/auth/refresh", public, func(c *Ctx) any {
			c.Status(200)
			b := c.Body()
			rt := strField(b, "refreshToken")
			if rt == nil || *rt == "" || jsTrim(*rt) == "" {
				panic(badInput("리프레시 토큰은 필수입니다."))
			}
			device := resolveDevice(strField(b, "deviceId"), c.Header("X-Device-Id"))
			claims, err := s.jwt.verify(*rt)
			if err != nil {
				if errors.Is(err, errExpired) {
					panic(errOf(ErrExpiredToken))
				}
				panic(errOf(ErrInvalidRefresh))
			}
			if claims.Type == "ACCESS" {
				panic(errOf(ErrInvalidRefresh))
			}
			id, _ := strconv.ParseInt(claims.Sub, 10, 64)
			if !s.isValidRefresh(c.ctx, id, device, *rt) {
				log.Printf("[AUTH] RefreshToken 불일치 - memberId=%d, device=%s", id, device)
				panic(errOf(ErrInvalidRefresh))
			}
			m := getMemberByID(c, id)
			if m == nil {
				panic(errOf(ErrMemberNotFound))
			}
			access := s.jwt.accessToken(id, claims.Email, m.Authority)
			refresh := s.jwt.refreshToken(id, claims.Email)
			s.saveRefresh(c.ctx, id, device, refresh)
			return ok(tokenResponse(s, memberResponse(m), access, refresh))
		})

		s.handle("POST /api/auth/logout", authed, func(c *Ctx) any {
			c.Status(200)
			b := c.Body()
			device := resolveDevice(strField(b, "deviceId"), c.Header("X-Device-Id"))
			authz := c.R.Header.Get("Authorization")
			if strings.HasPrefix(authz, "Bearer ") {
				if claims, err := s.jwt.verify(authz[7:]); err == nil {
					s.blacklist(c.ctx, claims.Jti, s.jwt.remaining(claims))
					id, _ := strconv.ParseInt(claims.Sub, 10, 64)
					if truthy(b["allDevices"]) {
						s.deleteAllRefresh(c.ctx, id)
					} else {
						s.deleteRefresh(c.ctx, id, device)
					}
				}
			}
			return ok()
		})

		s.handle("GET /api/auth/check-email", public, func(c *Ctx) any {
			email := c.QS("email")
			avail := false
			if emailPattern.MatchString(jsTrim(email)) {
				avail = !existsBy(c, `SELECT id FROM members WHERE email=$1`, strings.ToLower(jsTrim(email)))
			}
			return ok(obj("available", avail))
		})

		s.handle("GET /api/auth/check-profile-name", public, func(c *Ctx) any {
			name := c.QS("name")
			n := normalizeProfileName(&name)
			avail := n != nil && !existsBy(c, `SELECT id FROM members WHERE profile_name=$1`, *n)
			return ok(obj("available", avail))
		})

		s.handle("GET /api/auth/member/{id}", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			m := memberResponse(memberOrBad(c, id))
			if c.User.ID == id || isAdmin(c.User) {
				return ok(m)
			}
			return ok(withoutContact(m))
		})

		s.handle("PUT /api/auth/member/{id}/profile", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			verifySelfOrAdmin(c, id)
			return ok(memberResponse(updateProfile(c, id, c.Body())))
		})

		s.handle("GET /api/auth/member/{id}/stats", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			var photoCount, likes, saves, shares int64
			err := c.DB().QueryRow(c.ctx, `SELECT count(*), COALESCE(sum(likes_count),0), COALESCE(sum(saves_count),0), COALESCE(sum(shares_count),0) FROM photos WHERE member_id=$1`, id).
				Scan(&photoCount, &likes, &saves, &shares)
			if err != nil {
				panic(err)
			}
			var inq, unread int64
			if err := c.DB().QueryRow(c.ctx, `SELECT count(*), count(*) FILTER (WHERE is_read=false) FROM inquiries WHERE receiver_member_id=$1`, id).Scan(&inq, &unread); err != nil {
				panic(err)
			}
			return ok(obj("photoCount", photoCount, "totalLikes", likes, "totalSaves", saves, "totalShares", shares, "inquiryCount", inq, "unreadInquiryCount", unread))
		})

		s.handle("PUT /api/auth/member/{id}/password", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			verifySelfOrAdmin(c, id)
			b := c.Body()
			m := memberOrBad(c, id)
			cur := strField(b, "currentPassword")
			if m.Password == nil || cur == nil || !bcryptMatch(*cur, *m.Password) {
				panic(badInput("현재 비밀번호가 일치하지 않습니다."))
			}
			np := strField(b, "newPassword")
			validatePassword(np)
			exec(c, `UPDATE members SET password=$1, updated_at=$2 WHERE id=$3`, hashPassword(*np), nowUTC(), id)
			return ok()
		})

		s.handle("DELETE /api/auth/member/{id}", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			verifySelfOrAdmin(c, id)
			deleteAccount(c, id)
			return ok()
		})

		s.handle("GET /api/auth/members", admin, func(c *Ctx) any {
			ms := all[MMembers](c, `SELECT * FROM members ORDER BY id ASC`)
			out := make([]O, len(ms))
			for i := range ms {
				out[i] = maskedContact(memberResponse(&ms[i]))
			}
			return ok(out)
		})

		s.handle("GET /api/auth/members/search", authed, func(c *Ctx) any {
			q, has := c.Q("q")
			if !has {
				panic(formatErr("Required request parameter q is not present"))
			}
			size := int64(10)
			if sz, has := c.Q("size"); has {
				n, ok := jsParseInt(sz)
				if !ok {
					panic(errors.New("size is not a number"))
				}
				size = n
			}
			out := []O{}
			if jsTrim(q) == "" {
				return out
			}
			term := "%" + likeEscape(jsTrim(q)) + "%"
			ms := all[MMembers](c, `SELECT * FROM members WHERE name ILIKE $1 OR profile_name ILIKE $1 ORDER BY id ASC LIMIT $2`, term, max(1, min(size, 30)))
			for i := range ms {
				out = append(out, withoutContact(memberResponse(&ms[i])))
			}
			return out
		})

		s.handle("PUT /api/auth/member/{id}/role", admin, func(c *Ctx) any {
			id := c.PathLong("id")
			b := c.Body()
			m := memberOrBad(c, id)
			auth := "US"
			if r := strField(b, "role"); r != nil && strings.ToUpper(*r) == "ADMIN" {
				auth = "SA"
			}
			if m.Authority != auth {
				exec(c, `UPDATE members SET authority=$1, updated_at=$2 WHERE id=$3`, auth, nowUTC(), id)
				m = getMemberByID(c, id)
			}
			return ok(memberResponse(m))
		})

		s.handle("PUT /api/auth/member/{id}/status", admin, func(c *Ctx) any {
			id := c.PathLong("id")
			b := c.Body()
			next := ""
			if st := strField(b, "status"); st != nil {
				next = strings.ToUpper(*st)
			}
			if next != "ACTIVE" && next != "SUSPENDED" {
				panic(badInput("status는 ACTIVE 또는 SUSPENDED여야 합니다."))
			}
			if id == c.User.ID {
				panic(badInput("본인 계정은 정지할 수 없습니다."))
			}
			m := memberOrBad(c, id)
			if m.Status != next {
				exec(c, `UPDATE members SET status=$1, updated_at=$2 WHERE id=$3`, next, nowUTC(), id)
				m = getMemberByID(c, id)
			}
			if m.Status == "SUSPENDED" {
				s.deleteAllRefresh(c.ctx, id)
			}
			log.Printf("[ADMIN] member status: memberId=%d status=%s by memberId=%d", id, m.Status, c.User.ID)
			return ok(maskedContact(memberResponse(m)))
		})

		// ── 계정 찾기(전부 공개) ──
		s.handle("POST /api/auth/find-email", public, func(c *Ctx) any {
			c.Status(200)
			b := c.Body()
			checkRate(c, "find-email:"+c.ClientIP(), 5, 600, "아이디 찾기를 너무 많이 시도했습니다. 10분 뒤에 다시 시도해주세요.")
			name, tel := strField(b, "name"), strField(b, "tel")
			if name == nil || jsTrim(*name) == "" || tel == nil || jsTrim(*tel) == "" {
				panic(badInput("이름과 휴대폰 번호를 입력해주세요."))
			}
			digits := nonDigit.ReplaceAllString(*tel, "")
			if !telPattern.MatchString(digits) {
				panic(badInput("올바른 휴대폰 번호 형식이 아닙니다. (예: 010-1234-5678)"))
			}
			ms := all[MMembers](c, `SELECT * FROM members WHERE name=$1 ORDER BY id ASC`, jsTrim(*name))
			accounts := []O{}
			for _, m := range ms {
				if m.Status != "ACTIVE" || nonDigit.ReplaceAllString(m.Tel, "") != digits {
					continue
				}
				prov := "local"
				if m.Provider != nil {
					prov = *m.Provider
				}
				accounts = append(accounts, obj("maskedEmail", maskEmailRecovery(m.Email), "provider", prov, "joinedAt", m.CreatedAt.Format("2006.01.02")))
			}
			return ok(obj("accounts", accounts))
		})

		s.handle("POST /api/auth/password-reset/request", public, func(c *Ctx) any {
			c.Status(200)
			b := c.Body()
			checkRate(c, "reset-ip:"+c.ClientIP(), 5, 600, "재설정 요청을 너무 많이 했습니다. 10분 뒤에 다시 시도해주세요.")
			email := strField(b, "email")
			if email == nil || jsTrim(*email) == "" {
				panic(badInput("이메일을 입력해주세요."))
			}
			norm := strings.ToLower(jsTrim(*email))
			if !s.shared.allow(c.ctx, "reset-email:"+norm, 3, 3600) {
				log.Print("[password-reset] per-email limit reached")
				secs := max(60, int64(math.Ceil(float64(s.shared.windowRemaining(c.ctx, "reset-email:"+norm).Milliseconds())/1000)))
				e := statusErr(429, fmt.Sprintf("같은 이메일로는 1시간에 3번까지 보낼 수 있어요. 약 %d분 뒤에 다시 보내 주세요.", int64(math.Ceil(float64(secs)/60))))
				e.RetryAfter = &secs
				panic(e)
			}
			m := one[MMembers](c, `SELECT * FROM members WHERE email=$1`, norm)
			if m != nil && m.Status == "ACTIVE" {
				issueResetAndSend(c, m)
			}
			return ok(obj("message", "가입된 이메일이면 비밀번호 재설정 메일을 보냈습니다. 메일함(스팸함 포함)을 확인해주세요."))
		})

		s.handle("GET /api/auth/password-reset/verify", public, func(c *Ctx) any {
			token, has := c.Q("token")
			if !has {
				panic(formatErr("Required request parameter token is not present"))
			}
			t := usableResetToken(c, token)
			m := getMemberByID(c, t.MemberId)
			if m == nil {
				panic(invalidLink())
			}
			return ok(obj("valid", true, "maskedEmail", maskEmailRecovery(m.Email)))
		})

		s.handle("POST /api/auth/password-reset/confirm", public, func(c *Ctx) any {
			c.Status(200)
			b := c.Body()
			checkRate(c, "reset-confirm:"+c.ClientIP(), 10, 600, "재설정을 너무 많이 시도했습니다. 10분 뒤에 다시 시도해주세요.")
			np := strField(b, "newPassword")
			if np == nil || jsLen(*np) < 8 {
				panic(badInput("비밀번호는 8자 이상이어야 합니다."))
			}
			raw := ""
			tp := strField(b, "token")
			if tp != nil {
				raw = *tp
			} else {
				panic(invalidLink())
			}
			t := usableResetToken(c, raw)
			m := getMemberByID(c, t.MemberId)
			if m == nil {
				panic(invalidLink())
			}
			now := nowUTC()
			hash := hashPassword(*np)
			c.Tx(func() {
				exec(c, `UPDATE members SET password=$1, updated_at=$2 WHERE id=$3`, hash, now, m.Id)
				exec(c, `UPDATE password_reset_tokens SET used_at=$1 WHERE id=$2`, now, t.Id)
			})
			s.deleteAllRefresh(c.ctx, m.Id)
			s.shared.clear(c.ctx, "login:"+strings.ToLower(jsTrim(m.Email)))
			log.Printf("[password-reset] memberId=%d password changed via reset link", m.Id)
			return ok()
		})
	})
}

func verifySelfOrAdmin(c *Ctx, id int64) {
	if c.User.ID != id && !isAdmin(c.User) {
		panic(errOf(ErrForbidden))
	}
}

func checkRate(c *Ctx, key string, limit, window int64, msg string) {
	if !c.S.shared.allow(c.ctx, key, limit, window) {
		panic(statusErr(429, msg))
	}
}

// jsParseInt — Number.parseInt(s, 10)
func jsParseInt(s string) (int64, bool) {
	s = jsTrim(s)
	m := regexp.MustCompile(`^[+-]?\d+`).FindString(s)
	if m == "" {
		return 0, false
	}
	n, err := strconv.ParseInt(m, 10, 64)
	if err != nil {
		f, _ := strconv.ParseFloat(m, 64)
		return int64(f), true
	}
	return n, true
}

// likeEscape — Prisma contains처럼 %·_·\ 를 글자로
func likeEscape(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

// updateProfile — null 필드는 그대로, 빈 문자열은 비우기(이름은 빈 값 무시). 실제로 바뀐 값이 있을 때만 updated_at
func updateProfile(c *Ctx, id int64, b map[string]any) *MMembers {
	m := memberOrBad(c, id)
	sets := []string{}
	args := []any{}
	set := func(col string, v any, changed bool) {
		if !changed {
			return
		}
		args = append(args, v)
		sets = append(sets, fmt.Sprintf("%s=$%d", col, len(args)))
	}
	eqS := func(a *string, b *string) bool {
		if a == nil || b == nil {
			return a == nil && b == nil
		}
		return *a == *b
	}
	blankToNull := func(v string) *string {
		if jsTrim(v) == "" {
			return nil
		}
		t := jsTrim(v)
		return &t
	}
	if n := strField(b, "name"); !isBlankP(n) {
		set("name", jsTrim(*n), jsTrim(*n) != m.Name)
	}
	if t := strField(b, "tel"); t != nil {
		set("tel", jsTrim(*t), jsTrim(*t) != m.Tel)
	}
	rawPN := strField(b, "profileName")
	pn := normalizeProfileName(rawPN)
	if pn != nil && !eqS(pn, m.ProfileName) {
		if existsBy(c, `SELECT id FROM members WHERE profile_name=$1`, *pn) {
			panic(badInput("이미 사용 중인 프로필 이름입니다."))
		}
		set("profile_name", *pn, true)
	} else if rawPN != nil && jsTrim(*rawPN) == "" {
		set("profile_name", nil, m.ProfileName != nil)
	}
	if ig := strField(b, "instagramId"); ig != nil {
		v := normalizeInstagram(ig)
		set("instagram_id", v, !eqS(v, m.InstagramId))
	}
	for _, f := range []struct {
		key, col string
		cur      *string
	}{{"avatarUrl", "avatar_url", m.AvatarUrl}, {"coverUrl", "cover_url", m.CoverUrl}, {"bio", "bio", m.Bio}, {"websiteUrl", "website_url", m.WebsiteUrl},
		{"location", "location", m.Location}, {"specialties", "specialties", m.Specialties}, {"portfolioLayout", "portfolio_layout", m.PortfolioLayout}} {
		if v := strField(b, f.key); v != nil {
			nvv := blankToNull(*v)
			set(f.col, nvv, !eqS(nvv, f.cur))
		}
	}
	if v, has := b["publicProfile"]; has && v != nil {
		bv := truthy(v)
		if bb, isB := v.(bool); isB {
			bv = bb
		}
		set("public_profile", bv, bv != m.PublicProfile)
	}
	if v, has := b["emailNotifications"]; has && v != nil {
		bv := truthy(v)
		if bb, isB := v.(bool); isB {
			bv = bb
		}
		set("email_notifications", bv, bv != m.EmailNotifications)
	}
	if v, has := b["portfolioCoverPhotoId"]; has && v != nil {
		n := jsonLong(v, "portfolioCoverPhotoId")
		set("portfolio_cover_photo_id", *n, m.PortfolioCoverPhotoId == nil || *m.PortfolioCoverPhotoId != *n)
	}
	if len(sets) == 0 {
		return m
	}
	args = append(args, nowUTC(), id)
	exec(c, fmt.Sprintf(`UPDATE members SET %s, updated_at=$%d WHERE id=$%d`, strings.Join(sets, ", "), len(args)-1, len(args)), args...)
	return getMemberByID(c, id)
}

// ── 비밀번호 재설정 ──

const resetTTLMinutes = 30

func invalidLink() *AppError {
	return badInput("링크가 만료되었거나 이미 사용되었습니다. 비밀번호 찾기를 다시 요청해주세요.")
}

// maskEmailRecovery — ja****@gmail.com
func maskEmailRecovery(email string) string {
	at := strings.Index(email, "@")
	if at <= 0 {
		return "****"
	}
	local := email[:at]
	keep := 2
	if jsLen(local) <= 2 {
		keep = 1
	}
	return jsSlice(local, 0, keep) + strings.Repeat("*", max(jsLen(local)-keep, 2)) + email[at:]
}

func usableResetToken(c *Ctx, raw string) *MPasswordResetTokens {
	if jsTrim(raw) == "" || jsLen(raw) > 100 {
		panic(invalidLink())
	}
	t := one[MPasswordResetTokens](c, `SELECT * FROM password_reset_tokens WHERE token_hash=$1`, sha256hex(raw))
	if t == nil || t.UsedAt != nil || !t.ExpiresAt.After(time.Now().UTC()) {
		panic(invalidLink())
	}
	return t
}

func frontendBase() string {
	base := os.Getenv("FRONTEND_URL")
	if base == "" {
		base = "http://localhost:3000"
		if os.Getenv("NODE_ENV") == "production" || os.Getenv("APP_ENV") == "production" {
			base = "https://happiness.io.kr"
		}
	}
	return strings.TrimRight(base, "/")
}

func issueResetAndSend(c *Ctx, m *MMembers) {
	if m.Password == nil {
		c.S.sendMail(c.ctx, m.Email, "[Happiness] 로그인 방법 안내", socialAccountHTML(m.Provider), "password-reset")
		return
	}
	t := nowUTC()
	buf := make([]byte, 32)
	rand.Read(buf)
	raw := base64.RawURLEncoding.EncodeToString(buf)
	c.Tx(func() {
		exec(c, `UPDATE password_reset_tokens SET used_at=$1 WHERE member_id=$2 AND used_at IS NULL`, t, m.Id)
		exec(c, `INSERT INTO password_reset_tokens (member_id, token_hash, expires_at, created_at) VALUES ($1,$2,$3,$4)`, m.Id, sha256hex(raw), t.Add(resetTTLMinutes*time.Minute), t)
	})
	link := frontendBase() + "/reset-password?token=" + raw
	sent := c.S.sendMail(c.ctx, m.Email, "[Happiness] 비밀번호 재설정 안내", resetHTML(link), "password-reset")
	if !sent && os.Getenv("NODE_ENV") != "production" && os.Getenv("APP_ENV") != "production" {
		log.Printf("[password-reset][dev] 메일 서버 없음 — 재설정 링크: %s", link)
	}
}

func resetHTML(link string) string {
	return `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:28px;background:#ffffff;border:1px solid #E5E8EB;border-radius:16px;color:#191F28;">
  <h2 style="margin:0 0 12px;font-size:20px;">비밀번호 재설정</h2>
  <p style="color:#4E5968;line-height:1.7;margin:0 0 20px;">아래 버튼을 눌러 새 비밀번호를 정해주세요. 링크는 30분 동안 한 번만 쓸 수 있어요.</p>
  <a href="` + link + `" style="display:inline-block;padding:12px 20px;background:#3182F6;color:#ffffff;border-radius:12px;text-decoration:none;font-weight:700;">새 비밀번호 정하기</a>
  <p style="color:#8B95A1;font-size:12px;line-height:1.6;margin:20px 0 0;">직접 요청하지 않았다면 이 메일을 무시하세요. 비밀번호는 바뀌지 않습니다.</p>
</div>
`
}

func socialAccountHTML(providerKey *string) string {
	names := map[string]string{"kakao": "카카오", "google": "Google", "naver": "네이버", "apple": "Apple"}
	provider := "소셜"
	if providerKey != nil {
		if n, has := names[*providerKey]; has {
			provider = n
		}
	}
	return `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:28px;background:#ffffff;border:1px solid #E5E8EB;border-radius:16px;color:#191F28;">
  <h2 style="margin:0 0 12px;font-size:20px;">로그인 방법 안내</h2>
  <p style="color:#4E5968;line-height:1.7;margin:0;">이 이메일은 <b>` + provider + `</b> 계정으로 가입되어 있어 따로 정한 비밀번호가 없어요. 로그인 화면에서 <b>` + provider + `로 계속하기</b>를 눌러주세요.</p>
  <p style="color:#8B95A1;font-size:12px;line-height:1.6;margin:20px 0 0;">직접 요청하지 않았다면 이 메일을 무시하세요.</p>
</div>
`
}

// deleteAccount — Spring MemberService.deleteAccount와 같은 범위(한 트랜잭션)
func deleteAccount(c *Ctx, id int64) {
	c.Tx(func() {
		photoIDs := col[int64](c, `SELECT id FROM photos WHERE member_id=$1`, id)
		if len(photoIDs) > 0 {
			for _, t := range []string{"photo_likes", "photo_saves", "moodboard_items", "photo_shares", "photo_tags", "series_photos", "comments", "photo_spots"} {
				exec(c, `DELETE FROM `+t+` WHERE photo_id = ANY($1)`, photoIDs)
			}
		}
		exec(c, `DELETE FROM photo_likes WHERE member_id=$1`, id)
		exec(c, `DELETE FROM photo_saves WHERE member_id=$1`, id)
		seriesIDs := col[int64](c, `SELECT id FROM series WHERE member_id=$1`, id)
		if len(seriesIDs) > 0 {
			exec(c, `DELETE FROM series_photos WHERE series_id = ANY($1)`, seriesIDs)
			exec(c, `DELETE FROM series_appreciations WHERE series_id = ANY($1)`, seriesIDs)
		}
		exec(c, `DELETE FROM series_appreciations WHERE member_id=$1`, id)
		boardIDs := col[int64](c, `SELECT id FROM moodboards WHERE member_id=$1`, id)
		if len(boardIDs) > 0 {
			exec(c, `DELETE FROM moodboard_items WHERE moodboard_id = ANY($1)`, boardIDs)
		}
		for _, q := range []string{
			`DELETE FROM moodboards WHERE member_id=$1`, `DELETE FROM series WHERE member_id=$1`, `DELETE FROM photos WHERE member_id=$1`,
			`DELETE FROM inquiries WHERE receiver_member_id=$1`, `DELETE FROM password_reset_tokens WHERE member_id=$1`, `DELETE FROM comments WHERE member_id=$1`,
			`DELETE FROM member_blocks WHERE blocker_id=$1 OR blocked_id=$1`, `DELETE FROM outing_poll_votes WHERE member_id=$1`,
			`DELETE FROM gathering_best_votes WHERE member_id=$1`, `DELETE FROM gathering_stories WHERE member_id=$1`,
			`DELETE FROM gathering_ai_recommendations WHERE member_id=$1`, `DELETE FROM calendar_feed_tokens WHERE member_id=$1`, `DELETE FROM members WHERE id=$1`,
		} {
			exec(c, q, id)
		}
	})
}
