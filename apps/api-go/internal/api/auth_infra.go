package api

import (
	"context"
	"errors"
	"crypto/rand"
	"encoding/base64"
	"log"
	"os"
	"strconv"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
)

const devDefaultSecret = "happiness-app-dev-secret-key-must-be-at-least-256-bits-long-for-hs256"

// jwtService — Spring JwtTokenProvider·TS JwtService와 같은 토큰(같은 비밀키 바이트, 키 길이로 HS256/384/512)
type jwtService struct {
	key        []byte
	method     jwt.SigningMethod
	issuer     string
	accessTTL  time.Duration
	refreshTTL time.Duration
}

type tokenClaims struct {
	Jti   string `json:"jti"`
	Sub   string `json:"sub"`
	Email string `json:"email"`
	Type  string `json:"type"`
	Role  string `json:"role,omitempty"`
	Exp   int64  `json:"exp"`
	Iat   int64  `json:"iat"`
	Iss   string `json:"iss"`
}

func (c tokenClaims) GetExpirationTime() (*jwt.NumericDate, error) {
	return jwt.NewNumericDate(time.Unix(c.Exp, 0)), nil
}
func (c tokenClaims) GetIssuedAt() (*jwt.NumericDate, error)  { return nil, nil }
func (c tokenClaims) GetNotBefore() (*jwt.NumericDate, error) { return nil, nil }
func (c tokenClaims) GetIssuer() (string, error)              { return c.Iss, nil }
func (c tokenClaims) GetSubject() (string, error)             { return c.Sub, nil }
func (c tokenClaims) GetAudience() (jwt.ClaimStrings, error)  { return nil, nil }

func newJWT() *jwtService {
	secret := os.Getenv("JWT_SECRET")
	if secret == "" {
		secret = devDefaultSecret
	}
	prod := os.Getenv("NODE_ENV") == "production" || os.Getenv("APP_ENV") == "production"
	if prod && (secret == devDefaultSecret || len(secret) < 32) {
		b := make([]byte, 64)
		rand.Read(b)
		secret = base64.StdEncoding.EncodeToString(b)
		log.Print("[SECURITY] JWT_SECRET이 비어 있거나 공개된 기본값/32바이트 미만입니다. 임시 난수 키를 사용합니다.")
	}
	key := []byte(secret)
	var m jwt.SigningMethod = jwt.SigningMethodHS256
	if len(key) >= 64 {
		m = jwt.SigningMethodHS512
	} else if len(key) >= 48 {
		m = jwt.SigningMethodHS384
	}
	return &jwtService{
		key: key, method: m,
		issuer:     envStr("JWT_ISSUER", "happiness-app"),
		accessTTL:  time.Duration(envInt("JWT_ACCESS_TOKEN_EXPIRY_MS", 1_800_000)) * time.Millisecond,
		refreshTTL: time.Duration(envInt("JWT_REFRESH_TOKEN_EXPIRY_MS", 604_800_000)) * time.Millisecond,
	}
}

func (j *jwtService) sign(memberID int64, email, typ string, ttl time.Duration, role string) string {
	now := time.Now().Unix()
	// 키 순서까지 TS(jsonwebtoken)와 같게: jti, iss, sub, email, type, iat, exp, (role)
	claims := orderedClaims{obj("jti", uuid.NewString(), "iss", j.issuer, "sub", strconv.FormatInt(memberID, 10), "email", email, "type", typ, "iat", now, "exp", now+int64(ttl/time.Second))}
	if role != "" {
		claims.O = append(claims.O, KV{"role", role})
	}
	t := jwt.NewWithClaims(j.method, claims)
	s, err := t.SignedString(j.key)
	if err != nil {
		panic(err)
	}
	return s
}

type orderedClaims struct{ O O }

func (c orderedClaims) MarshalJSON() ([]byte, error)                 { return c.O.MarshalJSON() }
func (c orderedClaims) GetExpirationTime() (*jwt.NumericDate, error) { return nil, nil }
func (c orderedClaims) GetIssuedAt() (*jwt.NumericDate, error)       { return nil, nil }
func (c orderedClaims) GetNotBefore() (*jwt.NumericDate, error)      { return nil, nil }
func (c orderedClaims) GetIssuer() (string, error)                   { return "", nil }
func (c orderedClaims) GetSubject() (string, error)                  { return "", nil }
func (c orderedClaims) GetAudience() (jwt.ClaimStrings, error)       { return nil, nil }

func (j *jwtService) accessToken(id int64, email, role string) string {
	return j.sign(id, email, "ACCESS", j.accessTTL, role)
}
func (j *jwtService) refreshToken(id int64, email string) string {
	return j.sign(id, email, "REFRESH", j.refreshTTL, "")
}

// errExpired — 만료(TokenExpiredError)
var errExpired = jwt.ErrTokenExpired

func (j *jwtService) verify(token string) (*tokenClaims, error) {
	var c tokenClaims
	_, err := jwt.ParseWithClaims(token, &c, func(t *jwt.Token) (any, error) { return j.key, nil },
		jwt.WithValidMethods([]string{"HS256", "HS384", "HS512"}), jwt.WithExpirationRequired())
	if err != nil {
		return nil, err
	}
	return &c, nil
}

func (j *jwtService) remaining(c *tokenClaims) time.Duration {
	d := time.Until(time.Unix(c.Exp, 0))
	if d < 0 {
		return 0
	}
	return d
}

// ── 토큰 저장소(Redis rt:{회원}:{기기}, bl:{jti}) — Redis 없거나 실패하면 통과(fail-open) ──

func rctx(ctx context.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(ctx, 2*time.Second)
}

func rtKey(id int64, device string) string {
	if device == "" {
		device = "default"
	}
	return "rt:" + strconv.FormatInt(id, 10) + ":" + device
}

func (s *Server) saveRefresh(ctx context.Context, id int64, device, token string) {
	if s.rdb == nil {
		return
	}
	c, cancel := rctx(ctx)
	defer cancel()
	s.rdb.Set(c, rtKey(id, device), token, s.jwt.refreshTTL)
}

func (s *Server) isValidRefresh(ctx context.Context, id int64, device, token string) bool {
	if s.rdb == nil {
		return true
	}
	c, cancel := rctx(ctx)
	defer cancel()
	v, err := s.rdb.Get(c, rtKey(id, device)).Result()
	if err != nil {
		if errors.Is(err, redis.Nil) {
			return false
		}
		return true
	}
	return v == token
}

func (s *Server) deleteRefresh(ctx context.Context, id int64, device string) {
	if s.rdb == nil {
		return
	}
	c, cancel := rctx(ctx)
	defer cancel()
	s.rdb.Del(c, rtKey(id, device))
}

func (s *Server) deleteAllRefresh(ctx context.Context, id int64) {
	if s.rdb == nil {
		return
	}
	c, cancel := rctx(ctx)
	defer cancel()
	keys, err := s.rdb.Keys(c, "rt:"+strconv.FormatInt(id, 10)+":*").Result()
	if err == nil && len(keys) > 0 {
		s.rdb.Del(c, keys...)
	}
}

func (s *Server) blacklist(ctx context.Context, jti string, ttl time.Duration) {
	if ttl <= 0 || s.rdb == nil {
		return
	}
	c, cancel := rctx(ctx)
	defer cancel()
	s.rdb.Set(c, "bl:"+jti, "1", ttl)
}

// ── 기능별 제한·잠금(Redis rl:* 공유, 없으면 메모리) — TS SharedLimitService ──

type memEntry struct {
	n   int64
	exp time.Time
}

type sharedLimit struct {
	s         *Server
	mu        sync.Mutex
	mem       map[string]*memEntry
	lastSweep time.Time
}

const incrScript = "local n = redis.call('INCR', KEYS[1]); if n == 1 or redis.call('PTTL', KEYS[1]) < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end; return n"

// allow — 고정 창, 창 안에서 limit번까지 true
func (l *sharedLimit) allow(ctx context.Context, key string, limit int64, windowSec int64) bool {
	return l.incr(ctx, "rl:"+key, time.Duration(windowSec)*time.Second) <= limit
}

func (l *sharedLimit) windowRemaining(ctx context.Context, key string) time.Duration {
	return l.pttl(ctx, "rl:"+key)
}

// failure — 실패 1회, max번째면 잠금. 남은 실패 횟수(잠겼으면 0)
func (l *sharedLimit) failure(ctx context.Context, key string, max int64, lock time.Duration) int64 {
	n := l.incr(ctx, "rl:fail:"+key, 24*time.Hour)
	if n >= max {
		l.set(ctx, "rl:lock:"+key, lock)
		l.del(ctx, "rl:fail:"+key)
		return 0
	}
	return max - n
}

func (l *sharedLimit) locked(ctx context.Context, key string) time.Duration {
	return l.pttl(ctx, "rl:lock:"+key)
}

func (l *sharedLimit) clear(ctx context.Context, key string) {
	l.del(ctx, "rl:fail:"+key, "rl:lock:"+key)
}

func (l *sharedLimit) pttl(ctx context.Context, k string) time.Duration {
	if l.s.rdb != nil {
		c, cancel := rctx(ctx)
		d, err := l.s.rdb.PTTL(c, k).Result()
		cancel()
		if err == nil {
			if d < 0 {
				return 0
			}
			return d
		}
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	if v := l.memGet(k); v != nil {
		if d := time.Until(v.exp); d > 0 {
			return d
		}
	}
	return 0
}

func (l *sharedLimit) incr(ctx context.Context, key string, window time.Duration) int64 {
	if l.s.rdb != nil {
		c, cancel := rctx(ctx)
		n, err := l.s.rdb.Eval(c, incrScript, []string{key}, window.Milliseconds()).Int64()
		cancel()
		if err == nil {
			return n
		}
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	v := l.memGet(key)
	if v == nil {
		l.mem[key] = &memEntry{n: 1, exp: time.Now().Add(window)}
		return 1
	}
	v.n++
	return v.n
}

func (l *sharedLimit) set(ctx context.Context, key string, d time.Duration) {
	if l.s.rdb != nil {
		c, cancel := rctx(ctx)
		err := l.s.rdb.Set(c, key, "1", d).Err()
		cancel()
		if err == nil {
			return
		}
	}
	l.mu.Lock()
	l.mem[key] = &memEntry{n: 1, exp: time.Now().Add(d)}
	l.mu.Unlock()
}

func (l *sharedLimit) del(ctx context.Context, keys ...string) {
	if l.s.rdb != nil {
		c, cancel := rctx(ctx)
		l.s.rdb.Del(c, keys...)
		cancel()
	}
	l.mu.Lock()
	for _, k := range keys {
		delete(l.mem, k)
	}
	l.mu.Unlock()
}

func (l *sharedLimit) memGet(key string) *memEntry {
	now := time.Now()
	if now.Sub(l.lastSweep) > time.Minute {
		l.lastSweep = now
		for k, v := range l.mem {
			if !v.exp.After(now) {
				delete(l.mem, k)
			}
		}
	}
	v := l.mem[key]
	if v != nil && !v.exp.After(now) {
		delete(l.mem, key)
		return nil
	}
	return v
}
