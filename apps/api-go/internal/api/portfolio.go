package api

// 포트폴리오 — TS portfolio/. GET 공개(래퍼 없음), PUT template은 본인·관리자

import (
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"

	"github.com/google/uuid"
)

var portfolioTemplates = map[string]bool{"SCRL": true, "EDITORIAL": true, "FILM": true, "SPLIT": true, "MOSAIC": true, "MAGAZINE": true, "MINIMAL": true, "DARK_ROOM": true, "BLOCKS": true}

type propSpec struct {
	key, kind string
	max, min  int64
	options   []string
}

func ptext(k string, n int64) propSpec     { return propSpec{key: k, kind: "text", max: n} }
func penum(k string, o ...string) propSpec { return propSpec{key: k, kind: "enum", options: o} }
func pint(k string, mn, mx int64) propSpec { return propSpec{key: k, kind: "int", min: mn, max: mx} }
func pbool(k string) propSpec              { return propSpec{key: k, kind: "bool"} }

var blockProps = map[string][]propSpec{
	"hero":         {ptext("tagline", 80), penum("align", "left", "center"), pbool("showStats")},
	"featuredWork": {ptext("title", 40)},
	"works":        {ptext("title", 40)},
	"photos":       {ptext("title", 40), pint("columns", 2, 4), pint("limit", 3, 60), {key: "genre", kind: "genre"}},
	"text":         {ptext("title", 60), ptext("body", 2000)},
	"quote":        {ptext("text", 300), ptext("author", 40)},
	"testimonials": {}, "pricing": {}, "press": {}, "clients": {}, "gyeol": {},
	"contact":    {ptext("title", 40), ptext("body", 300), pbool("showBooking")},
	"newsletter": {},
}

var styleProps = []propSpec{{key: "accent", kind: "hex"}, penum("background", "light", "paper", "dark"), penum("spacing", "compact", "normal", "airy"), penum("headingFont", "sans", "serif")}

var (
	blockIDRe = regexp.MustCompile(`^[a-z0-9-]{1,24}$`)
	hexColRe  = regexp.MustCompile(`^#[0-9A-Fa-f]{6}$`)
	genreRe   = regexp.MustCompile(`^[A-Z_]{0,20}$`)
	jsIntRe   = regexp.MustCompile(`^[+-]?\d+$`)
)

func jvText(v any, def string) string {
	switch x := v.(type) {
	case nil:
		return def
	case string:
		return x
	case json.Number:
		return jsNumberString(x)
	case bool:
		return strconv.FormatBool(x)
	}
	return ""
}

func jvInt(v any, def int64) int64 {
	switch x := v.(type) {
	case json.Number:
		f, _ := x.Float64()
		return int64(math.Trunc(f))
	case bool:
		if x {
			return 1
		}
		return 0
	case string:
		s := jsTrim(x)
		if jsIntRe.MatchString(s) {
			n, err := strconv.ParseFloat(s, 64)
			if err != nil || n > 2147483647 || n < -2147483648 {
				return def
			}
			return int64(n)
		}
		if s == "" {
			return def
		}
		d, err := strconv.ParseFloat(s, 64)
		if err != nil || math.IsInf(d, 0) || math.IsNaN(d) {
			return def
		}
		return int64(math.Trunc(d))
	}
	return def
}

func jvBool(v any, def bool) bool {
	switch x := v.(type) {
	case bool:
		return x
	case json.Number:
		f, _ := x.Float64()
		if f == math.Trunc(f) && !math.IsInf(f, 0) {
			return f != 0
		}
		return def
	case string:
		switch jsTrim(x) {
		case "true":
			return true
		case "false":
			return false
		}
	}
	return def
}

func layoutBad(reason string) *AppError { return statusErr(400, reason) }

func parseLayout(raw *string, what string) map[string]any {
	if raw == nil || javaStrip(*raw) == "" {
		return nil
	}
	if jsLen(*raw) > 20000 {
		panic(layoutBad(what + " 내용이 너무 큽니다."))
	}
	v, err := decodeNumbers(*raw)
	m, isMap := v.(map[string]any)
	if err != nil || !isMap {
		panic(layoutBad(what + " 형식이 올바르지 않습니다."))
	}
	return m
}

func normalizeProps(input any, spec []propSpec) O {
	out := O{}
	in, isMap := input.(map[string]any)
	if !isMap {
		return out
	}
	for _, p := range spec {
		v := in[p.key]
		if v == nil {
			continue
		}
		switch p.kind {
		case "text":
			s := javaStrip(tagRe.ReplaceAllString(jvText(v, ""), ""))
			if jsLen(s) > int(p.max) {
				s = jsSlice(s, 0, int(p.max))
			}
			out = append(out, KV{p.key, s})
		case "int":
			out = append(out, KV{p.key, max(p.min, min(p.max, jvInt(v, p.min)))})
		case "bool":
			out = append(out, KV{p.key, jvBool(v, false)})
		case "enum":
			s := jvText(v, "")
			okv := false
			for _, o := range p.options {
				if o == s {
					okv = true
				}
			}
			if !okv {
				panic(layoutBad("허용되지 않는 설정 값입니다: " + p.key))
			}
			out = append(out, KV{p.key, s})
		case "hex":
			s := jvText(v, "")
			if !hexColRe.MatchString(s) {
				panic(layoutBad("색은 #RRGGBB 형식이어야 합니다."))
			}
			out = append(out, KV{p.key, strings.ToUpper(s)})
		case "genre":
			s := jvText(v, "")
			if !genreRe.MatchString(s) {
				panic(layoutBad("장르 코드가 올바르지 않습니다."))
			}
			out = append(out, KV{p.key, s})
		}
	}
	return out
}

func normalizeSections(raw *string) *string {
	root := parseLayout(raw, "구성")
	if root == nil {
		return nil
	}
	blocks, isArr := root["blocks"].([]any)
	if !isArr {
		panic(layoutBad("구성에 블록 목록(blocks)이 없습니다."))
	}
	if len(blocks) > 30 {
		panic(layoutBad("블록은 최대 30개까지 둘 수 있습니다."))
	}
	out := []O{}
	ids := map[string]bool{}
	for _, b := range blocks {
		node, _ := b.(map[string]any)
		if node == nil {
			node = map[string]any{}
		}
		typ := jvText(node["type"], "")
		spec, has := blockProps[typ]
		if !has {
			panic(layoutBad("알 수 없는 블록 종류입니다: " + javaStrip(tagRe.ReplaceAllString(typ, ""))))
		}
		id := jvText(node["id"], "")
		if !blockIDRe.MatchString(id) || ids[id] {
			id = uuid.NewString()[:8]
		}
		ids[id] = true
		_, hasVis := node["visible"]
		out = append(out, obj("id", id, "type", typ, "visible", !hasVis || jvBool(node["visible"], true), "props", normalizeProps(node["props"], spec)))
	}
	b, _ := marshal(obj("version", 1, "blocks", out))
	s := string(b)
	return &s
}

func normalizeStyle(raw *string) *string {
	root := parseLayout(raw, "스타일")
	if root == nil {
		return nil
	}
	o := normalizeProps(root, styleProps)
	b, _ := marshal(append(o, KV{"version", 1}))
	s := string(b)
	return &s
}

func asJSONText(v any) *string {
	if v == nil {
		return nil
	}
	if s, isStr := v.(string); isStr {
		return &s
	}
	b, _ := marshal(v)
	s := string(b)
	return &s
}

func findByProfile(c *Ctx, profileName string) *MMembers {
	return one[MMembers](c, `SELECT * FROM members WHERE profile_name=$1 LIMIT 1`, profileName)
}

func init() {
	register(func(s *Server) {
		s.handle("GET /api/portfolio/{profileName}", public, func(c *Ctx) any {
			m := findByProfile(c, c.Path("profileName"))
			if m == nil {
				panic(empty(404))
			}
			if !m.PublicProfile {
				panic(&RawBodyError{403, obj("status", "private", "message", "비공개 포트폴리오입니다.")})
			}
			rows := all[MPhotos](c, `SELECT * FROM photos WHERE member_id=$1 ORDER BY created_at DESC, id DESC`, m.Id)
			followers := count(c, `SELECT count(*) FROM follows WHERE following_id=$1`, m.Id)
			following := count(c, `SELECT count(*) FROM follows WHERE follower_id=$1`, m.Id)
			series := publicSeriesList(c, &m.Id)
			av := one[MBookingAvailability](c, `SELECT * FROM booking_availability WHERE member_id=$1 LIMIT 1`, m.Id)
			photos := photoResponses(rows)
			likes := int64(0)
			for _, r := range rows {
				likes += int64(r.LikesCount)
			}
			return obj("member", withoutContact(memberResponse(m)), "photos", photos, "photoCount", len(photos), "series", series,
				"followerCount", followers, "followingCount", following, "totalLikes", likes, "acceptingBookings", av != nil && av.IsActive)
		})

		s.handle("GET /api/portfolio/{profileName}/config", public, func(c *Ctx) any {
			m := findByProfile(c, c.Path("profileName"))
			if m == nil {
				panic(statusErr(404, "포트폴리오를 찾을 수 없습니다."))
			}
			tpl := "EDITORIAL"
			if m.PortfolioTemplate != nil {
				tpl = *m.PortfolioTemplate
			}
			return obj("template", tpl, "styleJson", nv(m.PortfolioStyleJson), "sectionsJson", nv(m.PortfolioSectionsJson))
		})

		s.handle("PUT /api/portfolio/{profileName}/template", authed, func(c *Ctx) any {
			req := c.Body()
			m := findByProfile(c, c.Path("profileName"))
			if m == nil {
				panic(statusErr(404, "포트폴리오를 찾을 수 없습니다."))
			}
			if !isAdmin(c.User) && m.Id != c.User.ID {
				panic(&RawBodyError{403, obj("message", "본인의 포트폴리오만 수정할 수 있습니다.")})
			}
			d := &colSet{}
			if t := req["template"]; t != nil {
				ts, isStr := t.(string)
				if !isStr {
					panic(fmt.Errorf("template is not a String"))
				}
				if !portfolioTemplates[ts] {
					panic(&RawBodyError{400, obj("message", "유효하지 않은 템플릿입니다.")})
				}
				d.set("portfolio_template", ts)
			}
			if v, has := req["styleJson"]; has {
				d.set("portfolio_style_json", nv(normalizeStyle(asJSONText(v))))
			}
			if v, has := req["sectionsJson"]; has {
				d.set("portfolio_sections_json", nv(normalizeSections(asJSONText(v))))
			}
			cur := map[string]any{"portfolio_template": m.PortfolioTemplate, "portfolio_style_json": m.PortfolioStyleJson, "portfolio_sections_json": m.PortfolioSectionsJson}
			changed := false
			for i, col := range d.cols {
				if !curEq(cur[col], d.vals[i]) {
					changed = true
				}
			}
			if changed {
				sets, args := []string{}, []any{}
				for i, col := range d.cols {
					args = append(args, d.vals[i])
					sets = append(sets, fmt.Sprintf("%s=$%d", col, len(args)))
				}
				args = append(args, nowUTC(), m.Id)
				exec(c, fmt.Sprintf(`UPDATE members SET %s, updated_at=$%d WHERE id=$%d`, strings.Join(sets, ", "), len(args)-1, len(args)), args...)
				m = getMemberByID(c, m.Id)
			}
			return obj("status", "success", "template", nv(m.PortfolioTemplate), "sectionsJson", nv(m.PortfolioSectionsJson), "styleJson", nv(m.PortfolioStyleJson))
		})
	})
}
