package api

// 소셜 로그인 — TS oauth/oauth.controller.ts, oauth.service.ts (Spring 1:1: 외부 실패는 500 C001, Apple은 302)

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

var oauthClient = &http.Client{Timeout: 30 * time.Second}

func oauthCfg(prefix, defRedirect string) (id, secret, redirect string) {
	id, secret, redirect = os.Getenv(prefix+"_CLIENT_ID"), os.Getenv(prefix+"_CLIENT_SECRET"), os.Getenv(prefix+"_REDIRECT_URI")
	if redirect == "" {
		redirect = defRedirect
	}
	return
}

// oauthFetch — RestTemplate처럼 4xx/5xx면 예외(→ 500)
func oauthFetch(method, u string, headers map[string]string, body string) map[string]any {
	var rd io.Reader
	if body != "" {
		rd = strings.NewReader(body)
	}
	req, err := http.NewRequest(method, u, rd)
	if err != nil {
		panic(err)
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	res, err := oauthClient.Do(req)
	if err != nil {
		panic(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	if res.StatusCode < 200 || res.StatusCode > 299 {
		panic(fmt.Errorf("OAuth %d %s", res.StatusCode, strings.SplitN(u, "?", 2)[0]))
	}
	d := json.NewDecoder(strings.NewReader(string(raw)))
	d.UseNumber()
	var v any
	if err := d.Decode(&v); err != nil {
		panic(err)
	}
	m, _ := v.(map[string]any)
	if m == nil {
		m = map[string]any{}
	}
	return m
}

func requiredV(v any, has bool) any {
	if !has || v == nil {
		panic(fmt.Errorf("OAuth 응답 파싱 실패"))
	}
	return v
}

func undefStr(v any) string {
	if v == nil {
		return "undefined"
	}
	return jsString(v)
}

func oauthFindOrCreate(c *Ctx, provider, providerID string, email *string, name string) *MMembers {
	if m := one[MMembers](c, `SELECT * FROM members WHERE provider=$1 AND provider_id=$2 ORDER BY id LIMIT 1`, provider, providerID); m != nil {
		return m
	}
	if email != nil {
		if m := one[MMembers](c, `SELECT * FROM members WHERE email=$1`, *email); m != nil {
			return m
		}
	}
	t := nowUTC()
	id := insertID(c, `INSERT INTO members (email,name,tel,password,status,authority,provider,provider_id,public_profile,email_notifications,created_at,updated_at)
		VALUES ($1,$2,'',NULL,'ACTIVE','US',$3,$4,true,true,$5,$5) RETURNING id`, nv(email), name, provider, providerID, t)
	return getMemberByID(c, id)
}

func (s *Server) issueForOAuth(c *Ctx, m *MMembers) O {
	device := resolveDevice(nil, c.Header("X-Device-Id"))
	access := s.jwt.accessToken(m.Id, m.Email, m.Authority)
	refresh := s.jwt.refreshToken(m.Id, m.Email)
	s.saveRefresh(c.ctx, m.Id, device, refresh)
	return tokenResponse(s, memberResponse(m), access, refresh)
}

func bodyStr(b map[string]any, k string) string {
	if v, has := b[k]; has && v != nil {
		return jsString(v)
	}
	return "undefined"
}

func oauthApple(c *Ctx, idToken, userJSON *string) *MMembers {
	if idToken == nil || strings.TrimSpace(*idToken) == "" {
		panic(fmt.Errorf("Apple id_token이 없습니다."))
	}
	parts := strings.Split(*idToken, ".")
	if len(parts) < 2 {
		panic(fmt.Errorf("bad token"))
	}
	raw, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(parts[1], "="))
	if err != nil {
		panic(err)
	}
	d := json.NewDecoder(strings.NewReader(string(raw)))
	d.UseNumber()
	var pv any
	if err := d.Decode(&pv); err != nil {
		panic(err)
	}
	payload, _ := pv.(map[string]any)
	sub, has := payload["sub"]
	providerID := jsString(requiredV(sub, has))
	email := providerID + "@privaterelay.appleid.com"
	if v, has := payload["email"]; has {
		email = jsString(v)
	}
	name := "Apple 사용자"
	if userJSON != nil && strings.TrimSpace(*userJSON) != "" {
		var u map[string]any
		if json.Unmarshal([]byte(*userJSON), &u) == nil {
			if n, isMap := u["name"].(map[string]any); isMap {
				f, _ := n["firstName"].(string)
				l, _ := n["lastName"].(string)
				if full := jsTrim(f + " " + l); full != "" {
					name = full
				}
			}
		}
	}
	return oauthFindOrCreate(c, "apple", providerID, &email, name)
}

func init() {
	register(func(s *Server) {
		s.handle("POST /api/auth/oauth/kakao", public, func(c *Ctx) any {
			c.Status(200)
			b := c.Body()
			id, secret, redirect := oauthCfg("KAKAO", "http://localhost:3000/oauth/kakao/callback")
			form := map[string]string{"Content-type": "application/x-www-form-urlencoded;charset=utf-8"}
			token := oauthFetch("POST", "https://kauth.kakao.com/oauth/token", form,
				fmt.Sprintf("grant_type=authorization_code&client_id=%s&redirect_uri=%s&code=%s&client_secret=%s", id, redirect, bodyStr(b, "code"), secret))
			info := oauthFetch("GET", "https://kapi.kakao.com/v2/user/me", map[string]string{"Authorization": "Bearer " + undefStr(token["access_token"]),
				"Content-type": "application/x-www-form-urlencoded;charset=utf-8"}, "")
			account, isMap := info["kakao_account"].(map[string]any)
			if !isMap {
				panic(fmt.Errorf("Cannot read properties of undefined (reading 'profile')"))
			}
			name := "카카오 사용자"
			if p, isMap := account["profile"].(map[string]any); isMap {
				name = jsString(p["nickname"])
			}
			var email *string
			if e, has := account["email"]; has && e != nil {
				v := jsString(e)
				email = &v
			}
			return ok(s.issueForOAuth(c, oauthFindOrCreate(c, "kakao", jsString(info["id"]), email, name)))
		})

		s.handle("POST /api/auth/oauth/google", public, func(c *Ctx) any {
			c.Status(200)
			b := c.Body()
			id, secret, redirect := oauthCfg("GOOGLE", "http://localhost:3000/oauth/google/callback")
			token := oauthFetch("POST", "https://oauth2.googleapis.com/token", map[string]string{"Content-Type": "application/x-www-form-urlencoded"},
				fmt.Sprintf("grant_type=authorization_code&client_id=%s&client_secret=%s&redirect_uri=%s&code=%s", id, secret, redirect, bodyStr(b, "code")))
			at, has := token["access_token"]
			info := oauthFetch("GET", "https://www.googleapis.com/oauth2/v2/userinfo", map[string]string{"Authorization": "Bearer " + jsString(requiredV(at, has))}, "")
			pv, has := info["id"]
			providerID := jsString(requiredV(pv, has))
			email := providerID + "@google.user"
			if v, has := info["email"]; has {
				email = jsString(v)
			}
			name := "Google 사용자"
			if v, has := info["name"]; has {
				name = jsString(v)
			}
			return ok(s.issueForOAuth(c, oauthFindOrCreate(c, "google", providerID, &email, name)))
		})

		s.handle("POST /api/auth/oauth/naver", public, func(c *Ctx) any {
			c.Status(200)
			b := c.Body()
			id, secret, redirect := oauthCfg("NAVER", "http://localhost:3000/oauth/naver/callback")
			u := fmt.Sprintf("https://nid.naver.com/oauth2.0/token?grant_type=authorization_code&client_id=%s&client_secret=%s&redirect_uri=%s&code=%s", id, secret, redirect, bodyStr(b, "code"))
			if st, has := b["state"]; has && st != nil && strings.TrimSpace(jsString(st)) != "" {
				u += "&state=" + jsString(st)
			}
			token := oauthFetch("GET", u, nil, "")
			at, has := token["access_token"]
			root := oauthFetch("GET", "https://openapi.naver.com/v1/nid/me", map[string]string{"Authorization": "Bearer " + jsString(requiredV(at, has))}, "")
			rv, has := root["response"]
			res, _ := requiredV(rv, has).(map[string]any)
			pv, has := res["id"]
			providerID := jsString(requiredV(pv, has))
			email := providerID + "@naver.user"
			if v, has := res["email"]; has {
				email = jsString(v)
			}
			name := "네이버 사용자"
			if v, has := res["name"]; has {
				name = jsString(v)
			} else if v, has := res["nickname"]; has {
				name = jsString(v)
			}
			return ok(s.issueForOAuth(c, oauthFindOrCreate(c, "naver", providerID, &email, name)))
		})

		s.handle("POST /api/auth/oauth/apple/callback", public, func(c *Ctx) (res any) {
			base := os.Getenv("APPLE_FRONTEND_REDIRECT_URI")
			if base == "" {
				base = "http://localhost:3000/oauth/apple/result"
			}
			defer func() {
				if r := recover(); r != nil {
					res = redirect{Status: 302, Location: base + "?error=apple_login_failed"}
				}
			}()
			b := c.Body()
			esc := func(k string) *string {
				if v, has := b[k]; has && v != nil {
					e := escapeHtml4(jsString(v))
					return &e
				}
				return nil
			}
			var t O
			c.Tx(func() { t = s.issueForOAuth(c, oauthApple(c, esc("id_token"), esc("user"))) })
			mid := t.Get("member").(O).Get("id")
			return redirect{Status: 302, Location: fmt.Sprintf("%s?accessToken=%s&refreshToken=%s&memberId=%v", base,
				url.QueryEscape(t.Get("accessToken").(string)), url.QueryEscape(t.Get("refreshToken").(string)), mid)}
		})
	})
}
