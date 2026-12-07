package api

// 시리즈(작업) — TS series/. 래퍼 없는 JSON, 상세·목록은 공개(초안은 본인·관리자만)

import (
	"encoding/json"
	"fmt"
	"log"
	"math"
	"regexp"
	"strings"
)

var shootTypes = map[string]bool{"결혼식": true, "제품촬영": true, "인물/프로필": true, "풍경": true, "행사/이벤트": true, "가족": true, "기타": true}
var tagRe = regexp.MustCompile(`<[^>]*>`)

func stripTags(s string) string { return jsTrim(tagRe.ReplaceAllString(s, "")) }

func empty(status int) *EmptyError { return &EmptyError{status} }

func thumbOf(p *MPhotos) string {
	if p.ThumbnailUrl != nil {
		return *p.ThumbnailUrl
	}
	return p.ImageUrl
}

func decodeNumbers(s string) (any, error) {
	d := json.NewDecoder(strings.NewReader(s))
	d.UseNumber()
	var v any
	if err := d.Decode(&v); err != nil {
		return nil, err
	}
	if d.More() {
		return nil, fmt.Errorf("extra")
	}
	return v, nil
}

// readCredits — 깨진 JSON은 빈 목록, 값 없는 키는 뺀다
func readCredits(raw *string) []O {
	out := []O{}
	if raw == nil || jsTrim(*raw) == "" {
		return out
	}
	v, err := decodeNumbers(*raw)
	arr, isArr := v.([]any)
	if err != nil || !isArr {
		return out
	}
	for _, x := range arr {
		m, _ := x.(map[string]any)
		c := O{}
		for _, k := range []string{"role", "name", "profileName", "linked"} {
			if m != nil && m[k] != nil {
				c = append(c, KV{k, m[k]})
			}
		}
		out = append(out, c)
	}
	return out
}

func seriesBody(s *MSeries, photoCount int, photos []O, previews []string, cover *string, credits []O) O {
	cv := any(nil)
	if s.CoverImageUrl != nil {
		cv = *s.CoverImageUrl
	} else if cover != nil {
		cv = *cover
	}
	var ph, pv any
	if photos != nil {
		ph = photos
	}
	if previews != nil {
		pv = previews
	}
	return obj("id", s.Id, "memberId", s.MemberId, "title", s.Title, "description", nv(s.Description), "coverImageUrl", cv, "displayOrder", s.DisplayOrder,
		"shootType", nv(s.ShootType), "clientLabel", nv(s.ClientLabel), "shotOn", nv(s.ShotOn), "story", nv(s.Story),
		"pinned", s.Pinned != nil && *s.Pinned, "draft", s.Draft != nil && *s.Draft, "photoCount", photoCount, "photos", ph, "previewPhotos", pv,
		"createdAt", ldt(s.CreatedAt), "updatedAt", ldt(s.UpdatedAt), "appreciationCount", nil, "viewCount", nil, "appreciatedByMe", nil, "credits", credits)
}

func orderedSeriesPhotos(c *Ctx, seriesID int64) []O {
	sps := all[MSeriesPhotos](c, `SELECT * FROM series_photos WHERE series_id=$1 ORDER BY display_order ASC, id ASC`, seriesID)
	ids := []int64{}
	for _, sp := range sps {
		ids = append(ids, sp.PhotoId)
	}
	byID := map[int64]*MPhotos{}
	for _, p := range all[MPhotos](c, `SELECT * FROM photos WHERE id = ANY($1)`, ids) {
		x := p
		byID[x.Id] = &x
	}
	out := []O{}
	for _, sp := range sps {
		if p := byID[sp.PhotoId]; p != nil {
			out = append(out, photoResponse(p))
		}
	}
	return attachMembers(c, out)
}

func seriesDetailBody(s *MSeries, photos []O) O {
	var cover *string
	if len(photos) > 0 {
		if t := photos[0].Get("thumbnailUrl"); t != nil {
			v := t.(string)
			cover = &v
		} else {
			v := photos[0].Get("imageUrl").(string)
			cover = &v
		}
	}
	return seriesBody(s, len(photos), photos, nil, cover, readCredits(s.CreditsJson))
}

// seriesPhotoIDs — 시리즈별 사진 id(순서대로)
func seriesPhotoIDs(c *Ctx, ids []int64) map[int64][]int64 {
	out := map[int64][]int64{}
	for _, sp := range all[MSeriesPhotos](c, `SELECT * FROM series_photos WHERE series_id = ANY($1) ORDER BY series_id ASC, display_order ASC, id ASC`, ids) {
		out[sp.SeriesId] = append(out[sp.SeriesId], sp.PhotoId)
	}
	return out
}

func thumbsFor(c *Ctx, bySeries map[int64][]int64) map[int64]string {
	need := []int64{}
	for _, ids := range bySeries {
		need = append(need, ids[:min(3, len(ids))]...)
	}
	out := map[int64]string{}
	for _, p := range all[MPhotos](c, `SELECT * FROM photos WHERE id = ANY($1)`, need) {
		x := p
		out[x.Id] = thumbOf(&x)
	}
	return out
}

func previewsOf(ids []int64, thumb map[int64]string) []string {
	out := []string{}
	for _, id := range ids[:min(3, len(ids))] {
		if t, has := thumb[id]; has {
			out = append(out, t)
		}
	}
	return out
}

func seriesSummaries(c *Ctx, list []MSeries) []O {
	ids := []int64{}
	for _, s := range list {
		ids = append(ids, s.Id)
	}
	bySeries := seriesPhotoIDs(c, ids)
	thumb := thumbsFor(c, bySeries)
	out := []O{}
	for i := range list {
		s := &list[i]
		pids := bySeries[s.Id]
		var cover *string
		if len(pids) > 0 {
			if t, has := thumb[pids[0]]; has {
				cover = &t
			}
		}
		out = append(out, seriesBody(s, len(pids), nil, previewsOf(pids, thumb), cover, readCredits(s.CreditsJson)))
	}
	return out
}

func memberSeries(c *Ctx, memberID int64) []MSeries {
	return all[MSeries](c, `SELECT * FROM series WHERE member_id=$1 ORDER BY display_order ASC, created_at DESC, id DESC`, memberID)
}

func publicSeriesList(c *Ctx, memberID *int64) []O {
	if memberID == nil {
		return []O{}
	}
	list := []MSeries{}
	for _, s := range memberSeries(c, *memberID) {
		if s.Draft == nil || !*s.Draft {
			list = append(list, s)
		}
	}
	return seriesSummaries(c, list)
}

func seriesVisible(s *MSeries, u *AuthUser) bool {
	if s.Draft == nil || !*s.Draft {
		return true
	}
	return u != nil && (s.MemberId == u.ID || isAdmin(u))
}

func groupCounts(c *Ctx, sql string, ids []int64) map[int64]int64 {
	out := map[int64]int64{}
	if len(ids) == 0 {
		return out
	}
	rows, err := c.DB().Query(c.ctx, sql, ids)
	if err != nil {
		panic(err)
	}
	defer rows.Close()
	for rows.Next() {
		var id, n int64
		rows.Scan(&id, &n)
		out[id] = n
	}
	return out
}

func seriesViewCounts(c *Ctx, ids []int64) map[int64]int64 {
	return groupCounts(c, `SELECT target_id, count(*) FROM analytics_events WHERE event_type='WORK_VIEW' AND target_type='SERIES' AND target_id = ANY($1) GROUP BY target_id`, ids)
}

func seriesOr(c *Ctx, id int64, notFound any) *MSeries {
	s := one[MSeries](c, `SELECT * FROM series WHERE id=$1`, id)
	if s == nil {
		panic(notFound)
	}
	return s
}

func appreciationState(c *Ctx, sid int64, byMe bool) O {
	return obj("appreciationCount", count(c, `SELECT count(*) FROM series_appreciations WHERE series_id=$1`, sid), "appreciatedByMe", byMe)
}

// jsNum1 — TS typeof v === 'number' 이면 Math.trunc 값
func jsNumTrunc(v any) (int64, bool) {
	n, isNum := v.(json.Number)
	if !isNum {
		return 0, false
	}
	f, _ := n.Float64()
	return int64(math.Trunc(f)), true
}

// prismaInt — Prisma Int 칸에 넣는 값(정수가 아니면 Prisma 오류 → 500)
func prismaInt(v any, name string) int64 {
	n, isNum := v.(json.Number)
	if isNum {
		if i, err := n.Int64(); err == nil && i <= math.MaxInt32 && i >= math.MinInt32 {
			return i
		}
	}
	panic(fmt.Errorf("Invalid value for %s", name))
}

type colSet struct {
	cols []string
	vals []any
}

func (s *colSet) set(col string, v any) {
	for i, c := range s.cols {
		if c == col {
			s.vals[i] = v
			return
		}
	}
	s.cols = append(s.cols, col)
	s.vals = append(s.vals, v)
}

func (s *colSet) get(col string) (any, bool) {
	for i, c := range s.cols {
		if c == col {
			return s.vals[i], true
		}
	}
	return nil, false
}

func applyWorkNote(d *colSet, b map[string]any) {
	if b["draft"] != nil {
		if truthy(b["draft"]) {
			d.set("draft", true)
		} else {
			d.set("draft", nil)
		}
	}
	nullIfEmpty := func(v string) any {
		if v == "" {
			return nil
		}
		return v
	}
	if p := strField(b, "shootType"); p != nil {
		v := jsTrim(*p)
		if v != "" && !shootTypes[v] {
			panic(statusErr(400, "지원하지 않는 촬영 유형입니다."))
		}
		d.set("shoot_type", nullIfEmpty(v))
	}
	if p := strField(b, "clientLabel"); p != nil {
		v := stripTags(*p)
		if jsLen(v) > 100 {
			panic(statusErr(400, "클라이언트는 100자 이내로 입력해주세요."))
		}
		d.set("client_label", nullIfEmpty(v))
	}
	if p := strField(b, "shotOn"); p != nil {
		v := jsTrim(*p)
		if v != "" && !shotOnRe.MatchString(v) {
			panic(statusErr(400, "작업 시기는 YYYY.MM 형식으로 입력해주세요."))
		}
		d.set("shot_on", nullIfEmpty(v))
	}
	if p := strField(b, "story"); p != nil {
		v := stripTags(*p)
		if jsLen(v) > 3000 {
			panic(statusErr(400, "작업 이야기는 3000자 이내로 입력해주세요."))
		}
		d.set("story", nullIfEmpty(v))
	}
}

var shotOnRe = regexp.MustCompile(`^\d{4}\.(0[1-9]|1[0-2])$`)
var profileRe = regexp.MustCompile(`^[A-Za-z0-9_.-]{1,30}$`)

func applyCredits(d *colSet, b map[string]any) {
	if b["credits"] == nil {
		return
	}
	arr, isArr := b["credits"].([]any)
	if !isArr {
		panic(fmt.Errorf("TypeError: credits is not iterable"))
	}
	if len(arr) > 20 {
		panic(statusErr(400, "함께한 사람은 20명까지 적을 수 있어요."))
	}
	out := []O{}
	for _, x := range arr {
		m, _ := x.(map[string]any)
		if m == nil {
			m = map[string]any{}
		}
		role, name, profile := "", "", ""
		if p := strField(m, "role"); p != nil {
			role = stripTags(*p)
		}
		if p := strField(m, "name"); p != nil {
			name = stripTags(*p)
		}
		if p := strField(m, "profileName"); p != nil {
			profile = strings.TrimPrefix(jsTrim(*p), "@")
		}
		if role == "" && name == "" && profile == "" {
			continue
		}
		if role == "" || name == "" {
			panic(statusErr(400, "함께한 사람은 역할과 이름을 모두 적어 주세요."))
		}
		if jsLen(role) > 20 || jsLen(name) > 40 {
			panic(statusErr(400, "역할은 20자, 이름은 40자 이내로 적어 주세요."))
		}
		if profile != "" && !profileRe.MatchString(profile) {
			panic(statusErr(400, "프로필명 형식이 올바르지 않아요."))
		}
		c := obj("role", role, "name", name)
		if profile != "" {
			c = append(c, KV{"profileName", profile})
		}
		out = append(out, c)
	}
	if len(out) == 0 {
		d.set("credits_json", nil)
	} else {
		raw, _ := marshal(out)
		d.set("credits_json", string(raw))
	}
}

func creditsWithLinks(c *Ctx, credits []O) []O {
	names := []string{}
	for _, cr := range credits {
		if s, isStr := cr.Get("profileName").(string); isStr {
			names = append(names, s)
		}
	}
	pub := map[string]bool{}
	if len(names) > 0 {
		for _, m := range all[MMembers](c, `SELECT * FROM members WHERE profile_name = ANY($1)`, names) {
			if m.PublicProfile && m.ProfileName != nil {
				pub[*m.ProfileName] = true
			}
		}
	}
	out := []O{}
	for _, cr := range credits {
		n := O{}
		for _, k := range []string{"role", "name", "profileName"} {
			if v := cr.Get(k); v != nil {
				n = append(n, KV{k, v})
			}
		}
		pn, isStr := cr.Get("profileName").(string)
		n = append(n, KV{"linked", isStr && pub[pn]})
		out = append(out, n)
	}
	return out
}

// curEq — Prisma 결과 필드와 새 값 비교(TS !==)
func curEq(cur any, v any) bool {
	switch x := cur.(type) {
	case *string:
		if x == nil {
			return v == nil
		}
		s, isStr := v.(string)
		return isStr && s == *x
	case *bool:
		if x == nil {
			return v == nil
		}
		b, isB := v.(bool)
		return isB && b == *x
	case string:
		s, isStr := v.(string)
		return isStr && s == x
	case int:
		n, isN := v.(int64)
		return isN && n == int64(x)
	}
	return false
}

func init() {
	register(func(s *Server) {
		s.handle("GET /api/series", public, func(c *Ctx) any {
			return publicSeriesList(c, c.OptionalLong("memberId"))
		})

		s.handle("GET /api/series/discover", public, func(c *Ctx) any {
			featuredQ, hasF := c.Q("featured")
			if hasF && !boolWordRe.MatchString(jsTrim(featuredQ)) {
				panic(fmt.Errorf("Failed to convert featured: %s", featuredQ))
			}
			featured := hasF && trueWordRe.MatchString(jsTrim(featuredQ))
			sort, has := c.Q("sort")
			if !has {
				sort = "recent"
			}
			page, size := c.OptionalInt("page", 0), c.OptionalInt("size", 24)
			var typ, loc any
			if st, has := c.Q("shootType"); has && shootTypes[jsTrim(st)] {
				typ = jsTrim(st)
			}
			if l, has := c.Q("location"); has {
				if v := jsTrim(l); v != "" {
					loc = jsSlice(v, 0, 50)
				}
			}
			page = max(page, 0)
			size = min(max(size, 1), 60)
			var rows []MSeries
			if featured {
				rows = all[MSeries](c, `SELECT s.* FROM series s JOIN members m ON s.member_id = m.id
        WHERE m.public_profile = true AND s.featured_at IS NOT NULL AND (s.draft IS NULL OR s.draft = false)
          AND EXISTS (SELECT 1 FROM series_photos sp WHERE sp.series_id = s.id)
        ORDER BY s.featured_at DESC, s.id DESC OFFSET $1 LIMIT $2`, page*size, size+1)
			} else {
				order := "ORDER BY s.updated_at DESC, s.id DESC"
				switch sort {
				case "appreciated":
					order = "ORDER BY (SELECT COUNT(*) FROM series_appreciations a WHERE a.series_id = s.id) DESC, s.updated_at DESC, s.id DESC"
				case "viewed":
					order = "ORDER BY (SELECT COUNT(*) FROM analytics_events e WHERE e.event_type = 'WORK_VIEW' AND e.target_type = 'SERIES' AND e.target_id = s.id) DESC, s.updated_at DESC, s.id DESC"
				}
				rows = all[MSeries](c, `SELECT s.* FROM series s JOIN members m ON s.member_id = m.id
       WHERE m.public_profile = true
         AND ($1::text IS NULL OR s.shoot_type = $1::text)
         AND ($2::text IS NULL OR LOWER(m.location) LIKE CONCAT('%', LOWER($2::text), '%'))
         AND (s.draft IS NULL OR s.draft = false)
         AND EXISTS (SELECT 1 FROM series_photos sp WHERE sp.series_id = s.id)
       `+order+` OFFSET $3 LIMIT $4`, typ, loc, page*size, size+1)
			}
			hasNext := int64(len(rows)) > size
			if hasNext {
				rows = rows[:size]
			}
			mids, ids := []int64{}, []int64{}
			for _, r := range rows {
				mids = append(mids, r.MemberId)
				ids = append(ids, r.Id)
			}
			members := membersByIDs(c, mids)
			accepting := map[int64]bool{}
			for _, a := range all[MBookingAvailability](c, `SELECT * FROM booking_availability WHERE member_id = ANY($1)`, mids) {
				if a.IsActive {
					accepting[a.MemberId] = true
				}
			}
			bySeries := seriesPhotoIDs(c, ids)
			appr := groupCounts(c, `SELECT series_id, count(*) FROM series_appreciations WHERE series_id = ANY($1) GROUP BY series_id`, ids)
			views := seriesViewCounts(c, ids)
			thumb := thumbsFor(c, bySeries)
			data := []O{}
			for i := range rows {
				r := &rows[i]
				pids := bySeries[r.Id]
				pv := previewsOf(pids, thumb)
				cover := any(nil)
				if r.CoverImageUrl != nil {
					cover = *r.CoverImageUrl
				} else if len(pv) > 0 {
					cover = pv[0]
				}
				m := members[r.MemberId]
				var name, pn, av, ml any
				if m != nil {
					name, pn, av, ml = m.Name, nv(m.ProfileName), nv(m.AvatarUrl), nv(m.Location)
				}
				data = append(data, obj("id", r.Id, "title", r.Title, "coverImageUrl", cover, "shootType", nv(r.ShootType), "clientLabel", nv(r.ClientLabel),
					"shotOn", nv(r.ShotOn), "photoCount", len(pids), "previewPhotos", pv, "updatedAt", ldt(r.UpdatedAt), "memberId", r.MemberId,
					"memberName", name, "memberProfileName", pn, "memberAvatarUrl", av, "memberLocation", ml,
					"acceptingBookings", accepting[r.MemberId], "appreciationCount", appr[r.Id], "viewCount", views[r.Id], "featured", r.FeaturedAt != nil))
			}
			return obj("data", data, "size", size, "hasNext", hasNext, "page", page)
		})

		s.handle("GET /api/series/mine", authed, func(c *Ctx) any {
			return seriesSummaries(c, memberSeries(c, c.User.ID))
		})

		s.handle("GET /api/series/{id}", public, func(c *Ctx) any {
			id := c.PathLong("id")
			sr := one[MSeries](c, `SELECT * FROM series WHERE id=$1`, id)
			if sr == nil || !seriesVisible(sr, c.User) {
				panic(empty(404))
			}
			body := seriesDetailBody(sr, orderedSeriesPhotos(c, sr.Id))
			body.Set("appreciationCount", count(c, `SELECT count(*) FROM series_appreciations WHERE series_id=$1`, sr.Id))
			body.Set("credits", creditsWithLinks(c, body.Get("credits").([]O)))
			body.Set("viewCount", seriesViewCounts(c, []int64{sr.Id})[sr.Id])
			byMe := c.User != nil && count(c, `SELECT count(*) FROM series_appreciations WHERE series_id=$1 AND member_id=$2`, sr.Id, c.User.ID) > 0
			body.Set("appreciatedByMe", byMe)
			return body
		})

		notFound := func() *AppError { return statusErr(404, "작업을 찾을 수 없습니다.") }
		s.handle("GET /api/series/{id}/appreciation", authed, func(c *Ctx) any {
			sr := seriesOr(c, c.PathLong("id"), notFound())
			return appreciationState(c, sr.Id, count(c, `SELECT count(*) FROM series_appreciations WHERE series_id=$1 AND member_id=$2`, sr.Id, c.User.ID) > 0)
		})
		s.handle("POST /api/series/{id}/appreciation", authed, func(c *Ctx) any {
			c.Status(200)
			sr := one[MSeries](c, `SELECT * FROM series WHERE id=$1`, c.PathLong("id"))
			if sr == nil || !seriesVisible(sr, c.User) {
				panic(notFound())
			}
			if sr.MemberId == c.User.ID {
				panic(statusErr(400, "본인 작업에는 감상할 수 없어요."))
			}
			exec(c, `INSERT INTO series_appreciations (series_id, member_id, created_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, sr.Id, c.User.ID, nowUTC())
			return appreciationState(c, sr.Id, true)
		})
		s.handle("DELETE /api/series/{id}/appreciation", authed, func(c *Ctx) any {
			sr := seriesOr(c, c.PathLong("id"), notFound())
			exec(c, `DELETE FROM series_appreciations WHERE series_id=$1 AND member_id=$2`, sr.Id, c.User.ID)
			return appreciationState(c, sr.Id, false)
		})

		s.handle("POST /api/series", authed, func(c *Ctx) any {
			b := c.Body()
			title := strField(b, "title")
			if title == nil || jsTrim(*title) == "" {
				panic(empty(400))
			}
			memberID := c.User.ID
			if b["memberId"] != nil {
				n, isNum := b["memberId"].(json.Number)
				mi, err := n.Int64()
				if !isNum || err != nil || mi != c.User.ID {
					if !isAdmin(c.User) {
						panic(empty(403))
					}
					memberID = prismaInt(b["memberId"], "member_id")
				}
			}
			next := count(c, `SELECT count(*) FROM series WHERE member_id=$1`, memberID)
			d := &colSet{}
			applyWorkNote(d, b)
			applyCredits(d, b)
			order := next
			if b["displayOrder"] != nil {
				order = prismaInt(b["displayOrder"], "display_order")
			}
			t := nowUTC()
			cols := []string{"member_id", "title", "description", "cover_image_url", "display_order", "created_at", "updated_at"}
			vals := []any{memberID, jsTrim(*title), strField(b, "description"), strField(b, "coverImageUrl"), order, t, t}
			cols, vals = append(cols, d.cols...), append(vals, d.vals...)
			ph := []string{}
			for i := range cols {
				ph = append(ph, fmt.Sprintf("$%d", i+1))
			}
			id := insertID(c, `INSERT INTO series (`+strings.Join(cols, ",")+`) VALUES (`+strings.Join(ph, ",")+`) RETURNING id`, vals...)
			return seriesDetailBody(one[MSeries](c, `SELECT * FROM series WHERE id=$1`, id), []O{})
		})

		s.handle("PUT /api/series/{id}", authed, func(c *Ctx) any {
			sr := seriesOr(c, c.PathLong("id"), empty(404))
			if sr.MemberId != c.User.ID {
				panic(empty(403))
			}
			b := c.Body()
			d := &colSet{}
			if t := strField(b, "title"); t != nil && jsTrim(*t) != "" {
				d.set("title", jsTrim(*t))
			}
			if p := strField(b, "description"); p != nil {
				d.set("description", *p)
			}
			if p := strField(b, "coverImageUrl"); p != nil {
				d.set("cover_image_url", *p)
			}
			if b["displayOrder"] != nil {
				d.set("display_order", prismaInt(b["displayOrder"], "display_order"))
			}
			applyWorkNote(d, b)
			applyCredits(d, b)
			pinTrue := false
			if b["pinned"] != nil {
				pv, isB := b["pinned"].(bool)
				if !isB {
					panic(fmt.Errorf("Invalid value for pinned"))
				}
				d.set("pinned", pv)
				pinTrue = pv
			}
			cur := map[string]any{"title": sr.Title, "description": sr.Description, "cover_image_url": sr.CoverImageUrl, "display_order": sr.DisplayOrder,
				"draft": sr.Draft, "shoot_type": sr.ShootType, "client_label": sr.ClientLabel, "shot_on": sr.ShotOn, "story": sr.Story, "credits_json": sr.CreditsJson, "pinned": sr.Pinned}
			changed := false
			for i, col := range d.cols {
				if !curEq(cur[col], d.vals[i]) {
					changed = true
				}
			}
			c.Tx(func() {
				if changed {
					sets := []string{}
					args := []any{}
					for i, col := range d.cols {
						args = append(args, d.vals[i])
						sets = append(sets, fmt.Sprintf("%s=$%d", col, len(args)))
					}
					args = append(args, nowUTC(), sr.Id)
					exec(c, fmt.Sprintf(`UPDATE series SET %s, updated_at=$%d WHERE id=$%d`, strings.Join(sets, ", "), len(args)-1, len(args)), args...)
				}
				if pinTrue {
					exec(c, `UPDATE series SET pinned=false WHERE member_id=$1 AND id<>$2 AND pinned=true`, sr.MemberId, sr.Id)
				}
			})
			saved := one[MSeries](c, `SELECT * FROM series WHERE id=$1`, sr.Id)
			return seriesDetailBody(saved, orderedSeriesPhotos(c, sr.Id))
		})

		s.handle("DELETE /api/series/{id}", authed, func(c *Ctx) any {
			sr := seriesOr(c, c.PathLong("id"), empty(404))
			if sr.MemberId != c.User.ID {
				panic(empty(403))
			}
			c.Tx(func() {
				exec(c, `DELETE FROM series_photos WHERE series_id=$1`, sr.Id)
				exec(c, `DELETE FROM series_appreciations WHERE series_id=$1`, sr.Id)
				exec(c, `DELETE FROM series WHERE id=$1`, sr.Id)
			})
			c.Status(204)
			return noContent{}
		})

		s.handle("POST /api/series/{id}/photos", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			b := c.Body()
			photoID, isNum := jsNumTrunc(b["photoId"])
			if !isNum {
				panic(empty(400))
			}
			sr := seriesOr(c, id, empty(404))
			if sr.MemberId != c.User.ID {
				panic(empty(403))
			}
			if count(c, `SELECT count(*) FROM photos WHERE id=$1`, photoID) == 0 {
				panic(empty(404))
			}
			if count(c, `SELECT count(*) FROM series_photos WHERE series_id=$1 AND photo_id=$2`, sr.Id, photoID) > 0 {
				panic(&RawBodyError{409, obj("message", "이미 추가된 사진입니다.")})
			}
			order := count(c, `SELECT count(*) FROM series_photos WHERE series_id=$1`, sr.Id)
			if o, isN := jsNumTrunc(b["displayOrder"]); isN {
				order = o
			}
			exec(c, `INSERT INTO series_photos (series_id, photo_id, display_order, created_at) VALUES ($1,$2,$3,$4)`, sr.Id, photoID, order, nowUTC())
			return nil
		})

		s.handle("DELETE /api/series/{id}/photos/{photoId}", authed, func(c *Ctx) any {
			id, photoID := c.PathLong("id"), c.PathLong("photoId")
			sr := seriesOr(c, id, empty(404))
			if sr.MemberId != c.User.ID {
				panic(empty(403))
			}
			exec(c, `DELETE FROM series_photos WHERE series_id=$1 AND photo_id=$2`, sr.Id, photoID)
			c.Status(204)
			return noContent{}
		})

		s.handle("PUT /api/admin/series/{id}/featured", admin, func(c *Ctx) any {
			id := c.PathLong("id")
			f, isB := c.Body()["featured"].(bool)
			if !isB {
				panic(statusErr(400, "featured(true/false)가 필요합니다."))
			}
			sr := seriesOr(c, id, statusErr(404, "작업을 찾을 수 없습니다."))
			if f && sr.Draft != nil && *sr.Draft {
				panic(statusErr(400, "초안 작업은 추천할 수 없어요."))
			}
			var at any
			if f {
				at = nowUTC()
			}
			exec(c, `UPDATE series SET featured_at=$1 WHERE id=$2`, at, sr.Id)
			log.Printf("[ADMIN] series featured: seriesId=%d featured=%v by memberId=%d", id, f, c.User.ID)
			return obj("id", id, "featured", f)
		})
	})
}

var boolWordRe = regexp.MustCompile(`(?i)^(true|false|on|off|yes|no|1|0)$`)
var trueWordRe = regexp.MustCompile(`(?i)^(true|on|yes|1)$`)
