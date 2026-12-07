package api

import (
	"context"
	"log"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

func envStr(k, def string) string {
	if v, has := os.LookupEnv(k); has {
		return v
	}
	return def
}

func envInt(k string, def int64) int64 {
	if v := os.Getenv(k); v != "" {
		if n, err := strconv.ParseFloat(v, 64); err == nil {
			return int64(n)
		}
	}
	return def
}

type Server struct {
	mux     *http.ServeMux
	db      *pgxpool.Pool
	rdb     *redis.Client
	jwt     *jwtService
	legacy  *httputil.ReverseProxy
	routes  []string
	origins map[string]bool
	limit   *rateLimiter
	ipCache *ipBlockCache
	shared  *sharedLimit
	events  *eventBus
	mu      sync.Mutex
	started time.Time
}

func New(ctx context.Context) (*Server, error) {
	dbURL := os.Getenv("DATABASE_URL")
	cfg, err := pgxpool.ParseConfig(dbURL)
	if err != nil {
		return nil, err
	}
	// Supabase 풀러(트랜잭션 모드)에서도 동작하도록 서버 prepared statement를 쓰지 않는다
	if strings.Contains(dbURL, "pgbouncer=true") || os.Getenv("DB_SIMPLE_PROTOCOL") == "true" {
		cfg.ConnConfig.DefaultQueryExecMode = 4 // pgx.QueryExecModeSimpleProtocol
	}
	cfg.MaxConns = int32(envInt("DB_POOL_MAX", 10))
	cfg.ConnConfig.RuntimeParams["timezone"] = "UTC"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	s := &Server{mux: http.NewServeMux(), db: pool, started: time.Now()}
	if ru := os.Getenv("REDIS_URL"); ru != "" {
		if opt, err := redis.ParseURL(ru); err == nil {
			opt.DialTimeout = 2 * time.Second
			opt.MaxRetries = 0
			s.rdb = redis.NewClient(opt)
		} else {
			log.Printf("REDIS_URL 해석 실패: %v", err)
		}
	}
	s.jwt = newJWT()
	if lu := os.Getenv("LEGACY_API_URL"); lu != "" {
		if u, err := url.Parse(lu); err == nil {
			p := httputil.NewSingleHostReverseProxy(u)
			orig := p.Director
			p.Director = func(r *http.Request) {
				orig(r)
				r.Host = u.Host
			}
			p.ErrorHandler = func(w http.ResponseWriter, r *http.Request, err error) {
				log.Printf("[PROXY] %s %s 실패: %v", r.Method, r.URL.Path, err)
				writeJSON(w, 502, fail("C001", "서버 내부 오류가 발생했습니다."))
			}
			s.legacy = p
		}
	}
	s.origins = map[string]bool{}
	for _, o := range strings.Split(envStr("CORS_ALLOWED_ORIGINS", "http://localhost:3000,http://localhost:19006,http://localhost:8081"), ",") {
		if o = strings.TrimSpace(o); o != "" {
			s.origins[o] = true
		}
	}
	s.limit = newRateLimiter()
	s.ipCache = newIPBlockCache()
	s.shared = &sharedLimit{s: s, mem: map[string]*memEntry{}}
	s.events = newEventBus()
	s.routesAll()
	s.mux.HandleFunc("/", s.fallback)
	return s, nil
}

func (s *Server) Close() {
	s.db.Close()
	if s.rdb != nil {
		s.rdb.Close()
	}
}

// fallback — 어떤 경로에도 안 걸리면 TS API(LEGACY_API_URL)로, 없으면 404 C004
func (s *Server) fallback(w http.ResponseWriter, r *http.Request) {
	if s.legacy != nil {
		// TS도 보안·CORS 헤더를 똑같이 붙이므로 우리 값은 지우고 TS 응답을 그대로 쓴다(두 번 붙지 않게)
		for _, h := range []string{"X-Content-Type-Options", "X-Frame-Options", "Cache-Control", "Pragma", "Expires", "Content-Security-Policy",
			"Referrer-Policy", "X-Xss-Protection", "Strict-Transport-Security", "Vary",
			"Access-Control-Allow-Origin", "Access-Control-Allow-Credentials", "Access-Control-Expose-Headers"} {
			w.Header().Del(h)
		}
		s.legacy.ServeHTTP(w, r)
		return
	}
	writeJSON(w, 404, fail(ErrNotFound.code, r.URL.Path+" 경로를 찾을 수 없습니다."))
}

// Handler — 미들웨어 순서는 Nest main.ts와 같다: CORS → 보안 헤더 → IP 차단 → 스캐너 차단 → 전역 속도 제한 → 라우팅
func (s *Server) Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s.cors(w, r) {
			return
		}
		securityHeaders(w, r)
		if r.Method != http.MethodOptions {
			ip := clientIP(r)
			if s.ipCache.blocked(s, r.Context(), ip) {
				log.Printf("[IP_BLOCK] 차단된 IP 접근 - ip=%s, URI=%s", ip, r.URL.RequestURI())
				writeJSON(w, 403, fail(ErrForbidden.code, ErrForbidden.msg))
				return
			}
			if strings.HasPrefix(r.URL.Path, "/api/") {
				ua := strings.ToLower(r.UserAgent())
				for _, a := range []string{"sqlmap", "nikto", "nmap", "masscan", "zgrab"} {
					if ua != "" && strings.Contains(ua, a) {
						log.Printf("[SECURITY] 차단된 User-Agent 감지 - agent: %s, IP: %s", r.UserAgent(), ip)
						writeJSON(w, 403, fail(ErrForbidden.code, ErrForbidden.msg))
						return
					}
				}
			}
			if !s.limit.allow(ip) {
				log.Printf("[RATE_LIMIT] 요청 초과 - URI: %s", r.URL.Path)
				writeJSON(w, 429, fail("R001", "요청이 너무 많습니다. 잠시 후 다시 시도해주세요."))
				return
			}
		}
		// 경로는 같고 메서드만 다르면 Go는 405를 내지만 Nest는 "없는 경로"(→ TS·404)다
		if _, pat := s.mux.Handler(r); pat == "" {
			s.fallback(w, r)
			return
		}
		s.mux.ServeHTTP(w, r)
	})
}

// cors — Spring corsConfigurationSource·Nest enableCors와 같은 목록. 프리플라이트면 응답을 끝내고 true
func (s *Server) cors(w http.ResponseWriter, r *http.Request) bool {
	origin := r.Header.Get("Origin")
	h := w.Header()
	h.Add("Vary", "Origin")
	if origin != "" && s.origins[origin] {
		h.Set("Access-Control-Allow-Origin", origin)
		h.Set("Access-Control-Allow-Credentials", "true")
	}
	if r.Method == http.MethodOptions {
		if origin != "" && s.origins[origin] {
			h.Set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS")
			h.Set("Access-Control-Allow-Headers", "Authorization,Content-Type,X-Trace-Id,X-Requested-With,Accept,X-Device-Id")
			h.Set("Access-Control-Max-Age", "3600")
		}
		h.Set("Content-Length", "0")
		w.WriteHeader(http.StatusNoContent)
		return true
	}
	if origin != "" && s.origins[origin] {
		h.Set("Access-Control-Expose-Headers", "X-Trace-Id")
	}
	return false
}

const csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'self';"

func securityHeaders(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Frame-Options", "SAMEORIGIN")
	h.Set("X-XSS-Protection", "0")
	h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
	h.Set("Content-Security-Policy", csp)
	h.Set("Cache-Control", "no-cache, no-store, max-age=0, must-revalidate")
	h.Set("Pragma", "no-cache")
	h.Set("Expires", "0")
	proto := strings.TrimSpace(strings.Split(r.Header.Get("X-Forwarded-Proto"), ",")[0])
	if r.TLS != nil || proto == "https" {
		h.Set("Strict-Transport-Security", "max-age=31536000 ; includeSubDomains")
	}
}

var trustedHops = func() int {
	n, err := strconv.Atoi(strings.TrimSpace(os.Getenv("APP_TRUSTED_PROXY_HOPS")))
	if err != nil {
		return 0
	}
	if n < 0 {
		n = 0
	}
	if n > 10 {
		n = 10
	}
	return n
}()

// clientIP — APP_CLIENT_IP_HEADER → X-Forwarded-For(신뢰 홉) → 소켓 주소 (TS common/client-ip)
func clientIP(r *http.Request) string {
	if th := strings.TrimSpace(os.Getenv("APP_CLIENT_IP_HEADER")); th != "" {
		if v := strings.TrimSpace(escapeHtml4(r.Header.Get(th))); v != "" {
			return v
		}
	}
	if fwd := escapeHtml4(r.Header.Get("X-Forwarded-For")); strings.TrimSpace(fwd) != "" {
		parts := strings.Split(fwd, ",")
		if trustedHops > 0 {
			i := len(parts) - trustedHops
			if i < 0 {
				i = 0
			}
			if v := strings.TrimSpace(parts[i]); v != "" {
				return v
			}
		}
		return strings.TrimSpace(parts[0])
	}
	return socketIP(r)
}

// socketIP — Node req.socket.remoteAddress와 같은 모양(IPv4는 ::ffff: 접두)
func socketIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if ip := net.ParseIP(host); ip != nil && ip.To4() != nil && !strings.Contains(host, ":") {
		return "::ffff:" + host
	}
	return host
}

// ── 전역 속도 제한(토큰 버킷, 인스턴스 메모리) ─────────────────────────

type bucket struct {
	tokens float64
	at     time.Time
}

type rateLimiter struct {
	mu       sync.Mutex
	capacity float64
	perMs    float64
	buckets  map[string]*bucket
}

func newRateLimiter() *rateLimiter {
	capacity := float64(envInt("SECURITY_RATE_LIMIT_CAPACITY", 100))
	refill := float64(envInt("SECURITY_RATE_LIMIT_REFILL_TOKENS", 100))
	ms := float64(envInt("SECURITY_RATE_LIMIT_REFILL_SECONDS", 60)) * 1000
	return &rateLimiter{capacity: capacity, perMs: refill / ms, buckets: map[string]*bucket{}}
}

func (l *rateLimiter) allow(key string) bool {
	if l.capacity <= 0 {
		return true
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	b := l.buckets[key]
	if b == nil {
		if len(l.buckets) >= 50000 {
			for k, x := range l.buckets {
				if x.tokens+float64(now.Sub(x.at).Milliseconds())*l.perMs >= l.capacity {
					delete(l.buckets, k)
				}
			}
			if len(l.buckets) > 50000 {
				l.buckets = map[string]*bucket{}
			}
		}
		b = &bucket{tokens: l.capacity, at: now}
		l.buckets[key] = b
	} else {
		b.tokens = min(l.capacity, b.tokens+float64(now.Sub(b.at).Microseconds())/1000*l.perMs)
		b.at = now
	}
	if b.tokens >= 1 {
		b.tokens--
		return true
	}
	return false
}

// ── IP 차단(Redis ipblock:{ip}, 10초/60초 로컬 기억) ────────────────────

type ipBlockCache struct {
	mu      sync.Mutex
	blockd  map[string]time.Time
	allowed map[string]time.Time
}

func newIPBlockCache() *ipBlockCache {
	return &ipBlockCache{blockd: map[string]time.Time{}, allowed: map[string]time.Time{}}
}

func (c *ipBlockCache) blocked(s *Server, ctx context.Context, ip string) bool {
	if s.rdb == nil {
		return false
	}
	now := time.Now()
	c.mu.Lock()
	if until, has := c.blockd[ip]; has {
		if now.Before(until) {
			c.mu.Unlock()
			return true
		}
		delete(c.blockd, ip)
	}
	if until, has := c.allowed[ip]; has && now.Before(until) {
		c.mu.Unlock()
		return false
	}
	c.mu.Unlock()
	hit := s.redisExists(ctx, "ipblock:"+ip)
	c.mu.Lock()
	defer c.mu.Unlock()
	if hit {
		c.blockd[ip] = now.Add(10 * time.Second)
		delete(c.allowed, ip)
	} else {
		if len(c.allowed) >= 10000 {
			c.allowed = map[string]time.Time{}
		}
		c.allowed[ip] = now.Add(60 * time.Second)
	}
	return hit
}

func (s *Server) redisExists(ctx context.Context, key string) bool {
	if s.rdb == nil {
		return false
	}
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	n, err := s.rdb.Exists(ctx, key).Result()
	return err == nil && n > 0
}

// ── 인증 ────────────────────────────────────────────────────────────

// resolveUser — Bearer 토큰이 있으면(공개 경로 포함) 사용자를 채운다. 실패는 조용히 nil
func (s *Server) resolveUser(c *Ctx) *AuthUser {
	h := c.R.Header.Get("Authorization")
	if !strings.HasPrefix(h, "Bearer ") {
		return nil
	}
	claims, err := s.jwt.verify(h[7:])
	if err != nil {
		return nil
	}
	if claims.Jti != "" && s.redisExists(c.ctx, "bl:"+claims.Jti) {
		return nil
	}
	if claims.Type != "ACCESS" {
		return nil
	}
	var u AuthUser
	err = s.db.QueryRow(c.ctx, `SELECT id, email, authority FROM members WHERE email=$1`, claims.Email).Scan(&u.ID, &u.Email, &u.Authority)
	if err != nil {
		return nil
	}
	return &u
}

// health
func (s *Server) routesBase() {
	s.handle("GET /actuator/health", public, func(c *Ctx) any {
		if commit := os.Getenv("RENDER_GIT_COMMIT"); commit != "" {
			if len(commit) > 7 {
				commit = commit[:7]
			}
			return obj("status", "UP", "commit", commit)
		}
		return obj("status", "UP")
	})
	s.handle("GET /api/hello", authed, func(c *Ctx) any {
		t := time.Now().UTC()
		ms := t.Format("2006-01-02T15:04:05.000")
		if strings.HasSuffix(ms, ".000") {
			ms = strings.TrimSuffix(ms, ".000")
			ms = strings.TrimSuffix(ms, ":00")
		}
		return obj("message", "해피니스 모바일 앱 백엔드에서 Hello World!", "status", "success", "timestamp", ms)
	})
}

// routesAll — 영역별 경로 등록(옮긴 것만. 나머지는 fallback → TS)
func (s *Server) routesAll() {
	s.routesBase()
	for _, f := range registry {
		f(s)
	}
}

// registry — 각 파일이 init()에서 자기 경로 등록 함수를 넣는다
var registry []func(*Server)

func register(f func(*Server)) { registry = append(registry, f) }
