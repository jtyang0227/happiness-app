package api

// 방문자 분석 — TS analytics/. track만 공개, 나머지는 본인·관리자

import (
	"math"
	"strings"
	"sync"
	"time"
)

var trackRate = struct {
	sync.Mutex
	m map[string][2]int64
}{m: map[string][2]int64{}}

func daysAgo(days int64) time.Time { return nowUTC().Add(-time.Duration(days) * 24 * time.Hour) }

func calcChange(cur, prev int64) float64 {
	if prev == 0 {
		if cur > 0 {
			return 100.0
		}
		return 0.0
	}
	return math.Round(float64(cur-prev)/float64(prev)*10000.0) / 100.0
}

func topPhoto(p *MPhotos, metric string, n int64) O {
	thumb := p.ImageUrl
	if p.ThumbnailUrl != nil {
		thumb = *p.ThumbnailUrl
	}
	return obj("photoId", p.Id, "title", p.Title, "thumbnailUrl", thumb, "count", n, "metric", metric,
		"likesCount", p.LikesCount, "savesCount", p.SavesCount, "sharesCount", p.SharesCount)
}

func verifyMember(c *Ctx, memberID int64) {
	if memberID != c.User.ID && !isAdmin(c.User) {
		panic(statusErr(403, "접근 권한이 없습니다"))
	}
}

func clampI(v, lo, hi int64) int64 { return max(lo, min(hi, v)) }

func init() {
	register(func(s *Server) {
		s.handle("POST /api/analytics/track", public, func(c *Ctx) any {
			c.Status(200)
			b := c.Body()
			eventType, targetType := jsonString(b["eventType"], "eventType"), jsonString(b["targetType"], "targetType")
			targetID, memberID := jsonLong(b["targetId"], "targetId"), jsonLong(b["memberId"], "memberId")
			token := jsonString(b["visitorToken"], "visitorToken")
			if memberID == nil || eventType == nil || javaIsBlank(eventType) {
				return nil
			}
			owner := func(table string) bool {
				if targetID == nil {
					return false
				}
				m, has := val[int64](c, `SELECT member_id FROM `+table+` WHERE id=$1`, *targetID)
				return has && m == *memberID
			}
			if targetType != nil && *targetType == "SERIES" && !owner("series") {
				return nil
			}
			if targetType != nil && *targetType == "PHOTO" && !owner("photos") {
				return nil
			}
			if token != nil {
				now := time.Now().Unix()
				trackRate.Lock()
				st := trackRate.m[*token]
				if st[1] == 0 || now-st[1] > 60 {
					st = [2]int64{1, now}
				} else {
					st[0]++
				}
				trackRate.m[*token] = st
				trackRate.Unlock()
				if st[0] > 60 {
					panic(statusErr(429, "너무 많은 요청입니다. 잠시 후 다시 시도해주세요."))
				}
			}
			exec(c, `INSERT INTO analytics_events (event_type, target_type, target_id, member_id, visitor_token, created_at) VALUES ($1,$2,$3,$4,$5,$6)`,
				*eventType, nv(targetType), nv(targetID), *memberID, nv(token), nowUTC())
			return nil
		})

		cnt := func(c *Ctx, id int64, typ string, since time.Time) int64 {
			return count(c, `SELECT count(*) FROM analytics_events WHERE member_id=$1 AND event_type=$2 AND created_at >= $3`, id, typ, since)
		}

		s.handle("GET /api/analytics/summary", authed, func(c *Ctx) any {
			id := c.RequiredLong("memberId")
			period := intParam(c, "period", 7)
			verifyMember(c, id)
			cur, prev := daysAgo(period), daysAgo(period*2)
			pv, pv2 := cnt(c, id, "PORTFOLIO_VIEW", cur), cnt(c, id, "PORTFOLIO_VIEW", prev)
			phv, phv2 := cnt(c, id, "PHOTO_VIEW", cur), cnt(c, id, "PHOTO_VIEW", prev)
			iq, iq2 := cnt(c, id, "INQUIRY_SENT", cur), cnt(c, id, "INQUIRY_SENT", prev)
			var likes, saves int64
			if err := c.DB().QueryRow(c.ctx, `SELECT COALESCE(sum(likes_count),0), COALESCE(sum(saves_count),0) FROM photos WHERE member_id=$1`, id).Scan(&likes, &saves); err != nil {
				panic(err)
			}
			return obj("portfolioViews", pv, "portfolioViewsPrev", pv2-pv, "portfolioViewsChange", calcChange(pv, pv2-pv),
				"photoViews", phv, "photoViewsPrev", phv2-phv, "photoViewsChange", calcChange(phv, phv2-phv),
				"totalLikes", likes, "totalLikesPrev", 0, "totalLikesChange", 0,
				"totalSaves", saves, "totalSavesPrev", 0, "totalSavesChange", 0,
				"inquiryCount", iq, "inquiryCountPrev", iq2-iq, "inquiryCountChange", calcChange(iq, iq2-iq),
				"period", period)
		})

		s.handle("GET /api/analytics/daily", authed, func(c *Ctx) any {
			id := c.RequiredLong("memberId")
			period := intParam(c, "period", 30)
			verifyMember(c, id)
			rows, err := c.DB().Query(c.ctx, `SELECT to_char(created_at, 'YYYY-MM-DD') AS d, COUNT(*) FROM analytics_events
				WHERE member_id=$1 AND event_type='PORTFOLIO_VIEW' AND created_at >= $2 GROUP BY d ORDER BY d`, id, daysAgo(period))
			if err != nil {
				panic(err)
			}
			defer rows.Close()
			out := []O{}
			for rows.Next() {
				var d string
				var n int64
				if err := rows.Scan(&d, &n); err != nil {
					panic(err)
				}
				out = append(out, obj("date", d, "count", n))
			}
			return out
		})

		s.handle("GET /api/analytics/top-photos", authed, func(c *Ctx) any {
			id := c.RequiredLong("memberId")
			metric := "views"
			if v, has := c.Q("metric"); has {
				metric = v
			}
			limit := clampI(intParam(c, "limit", 5), 1, 20)
			verifyMember(c, id)
			m := strings.ToLower(metric)
			out := []O{}
			if m != "views" {
				field := "likes_count"
				if m == "saves" {
					field = "saves_count"
				} else if m == "shares" {
					field = "shares_count"
				}
				for _, p := range all[MPhotos](c, `SELECT * FROM photos WHERE member_id=$1 ORDER BY `+field+` DESC, created_at DESC, id DESC LIMIT $2`, id, limit) {
					n := int64(p.LikesCount)
					if field == "saves_count" {
						n = int64(p.SavesCount)
					} else if field == "shares_count" {
						n = int64(p.SharesCount)
					}
					if n > 0 {
						out = append(out, topPhoto(&p, m, n))
					}
				}
				return out
			}
			rows, err := c.DB().Query(c.ctx, `SELECT target_id, count(*) FROM analytics_events WHERE member_id=$1 AND target_type='PHOTO' AND event_type='PHOTO_VIEW'
				GROUP BY target_id ORDER BY count(target_id) DESC, target_id ASC NULLS LAST LIMIT $2`, id, limit)
			if err != nil {
				panic(err)
			}
			type g struct {
				id *int64
				n  int64
			}
			gs := []g{}
			for rows.Next() {
				var x g
				if err := rows.Scan(&x.id, &x.n); err != nil {
					panic(err)
				}
				gs = append(gs, x)
			}
			rows.Close()
			ids := []int64{}
			for _, x := range gs {
				if x.id != nil {
					ids = append(ids, *x.id)
				}
			}
			byID := map[int64]*MPhotos{}
			if len(ids) > 0 {
				ps := all[MPhotos](c, `SELECT * FROM photos WHERE id = ANY($1)`, ids)
				for i := range ps {
					byID[ps[i].Id] = &ps[i]
				}
			}
			for _, x := range gs {
				if x.id != nil && byID[*x.id] != nil {
					out = append(out, topPhoto(byID[*x.id], "views", x.n))
				}
			}
			return out
		})

		s.handle("GET /api/analytics/top-works", authed, func(c *Ctx) any {
			id := c.RequiredLong("memberId")
			period := clampI(intParam(c, "period", 30), 1, 365)
			limit := clampI(intParam(c, "limit", 5), 1, 20)
			verifyMember(c, id)
			since := daysAgo(period)
			rows, err := c.DB().Query(c.ctx, `SELECT target_id, count(*) FROM analytics_events WHERE member_id=$1 AND event_type='WORK_VIEW' AND target_type='SERIES'
				AND target_id IS NOT NULL AND created_at >= $2 GROUP BY target_id ORDER BY count(target_id) DESC, target_id ASC LIMIT $3`, id, since, limit)
			if err != nil {
				panic(err)
			}
			type g struct{ id, n int64 }
			gs, ids := []g{}, []int64{}
			for rows.Next() {
				var x g
				if err := rows.Scan(&x.id, &x.n); err != nil {
					panic(err)
				}
				gs = append(gs, x)
				ids = append(ids, x.id)
			}
			rows.Close()
			out := []O{}
			if len(ids) == 0 {
				return out
			}
			byID := map[int64]*MSeries{}
			ss := all[MSeries](c, `SELECT * FROM series WHERE id = ANY($1)`, ids)
			for i := range ss {
				byID[ss[i].Id] = &ss[i]
			}
			iqRows, err := c.DB().Query(c.ctx, `SELECT source_series_id, count(*) FROM inquiries WHERE receiver_member_id=$1 AND source_series_id = ANY($2) AND created_at >= $3 GROUP BY source_series_id`, id, ids, since)
			if err != nil {
				panic(err)
			}
			iq := map[int64]int64{}
			for iqRows.Next() {
				var k, n int64
				if err := iqRows.Scan(&k, &n); err != nil {
					panic(err)
				}
				iq[k] = n
			}
			iqRows.Close()
			for _, x := range gs {
				if s := byID[x.id]; s != nil {
					out = append(out, obj("seriesId", s.Id, "title", s.Title, "coverImageUrl", nv(s.CoverImageUrl), "views", x.n, "inquiries", iq[s.Id]))
				}
			}
			return out
		})

		s.handle("GET /api/analytics/genre-distribution", authed, func(c *Ctx) any {
			id := c.RequiredLong("memberId")
			verifyMember(c, id)
			rows, err := c.DB().Query(c.ctx, `SELECT genre, count(*) FROM photos WHERE member_id=$1 AND genre IS NOT NULL GROUP BY genre ORDER BY count(genre) DESC, genre ASC`, id)
			if err != nil {
				panic(err)
			}
			defer rows.Close()
			out := []O{}
			for rows.Next() {
				var g string
				var n int64
				if err := rows.Scan(&g, &n); err != nil {
					panic(err)
				}
				out = append(out, obj("genre", g, "count", n))
			}
			return out
		})
	})
}
