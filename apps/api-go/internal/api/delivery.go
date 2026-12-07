package api

// 납품 — TS delivery/. 토큰 경로는 공개(비밀번호 세트는 본문 password, 5회 실패 시 15분 차단)

import (
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

func jsonLongList(v any, name string) []int64 {
	if v == nil {
		return nil
	}
	arr, isArr := v.([]any)
	if !isArr {
		panic(fmt.Errorf("Cannot deserialize %s", name))
	}
	out := []int64{}
	for _, x := range arr {
		n := jsonLong(x, name)
		if n == nil {
			panic(fmt.Errorf("%s contains null", name))
		}
		out = append(out, *n)
	}
	return out
}

func deliveryResponse(s *MDeliverySets, photoCount, liked int64) O {
	return obj("id", s.Id, "token", s.Token, "title", s.Title, "clientName", nv(s.ClientName), "status", nv(s.Status), "expiresAt", ldt(s.ExpiresAt),
		"createdAt", ldt(s.CreatedAt), "photoCount", photoCount, "likedCount", liked, "feedback", nv(s.Feedback), "viewedAt", ldtP(s.ViewedAt),
		"approvedAt", ldtP(s.ApprovedAt), "hasPassword", s.PasswordHash != nil)
}

func deliveryByToken(c *Ctx, token string) *MDeliverySets {
	s := one[MDeliverySets](c, `SELECT * FROM delivery_sets WHERE token=$1`, token)
	if s == nil {
		panic(statusErr(404, "배달 세트를 찾을 수 없습니다"))
	}
	if time.Now().After(s.ExpiresAt) {
		panic(statusErr(410, "링크가 만료되었습니다"))
	}
	return s
}

func verifyDeliveryPassword(c *Ctx, s *MDeliverySets, token string, password *string) {
	if s.PasswordHash == nil {
		return
	}
	key := "delivery:" + token
	if c.S.shared.locked(c.ctx, key) > 0 {
		panic(statusErr(429, "너무 많은 시도로 잠시 차단되었습니다. 15분 후 다시 시도해주세요."))
	}
	if password == nil || !bcryptMatch(*password, *s.PasswordHash) {
		c.S.shared.failure(c.ctx, key, 5, 15*time.Minute)
		panic(statusErr(401, "비밀번호가 올바르지 않습니다"))
	}
	c.S.shared.clear(c.ctx, key)
}

func deliveryDetail(c *Ctx, token string, password *string) O {
	s := deliveryByToken(c, token)
	verifyDeliveryPassword(c, s, token, password)
	sps := all[MDeliverySetPhotos](c, `SELECT * FROM delivery_set_photos WHERE delivery_set_id=$1 ORDER BY sort_order ASC, photo_id ASC`, s.Id)
	ids := []int64{}
	for _, sp := range sps {
		ids = append(ids, sp.PhotoId)
	}
	byID := map[int64]*MPhotos{}
	for _, p := range all[MPhotos](c, `SELECT * FROM photos WHERE id = ANY($1)`, ids) {
		x := p
		byID[x.Id] = &x
	}
	photos := []O{}
	for _, sp := range sps {
		var img, thumb, title any
		if p := byID[sp.PhotoId]; p != nil {
			img, thumb, title = p.ImageUrl, nv(p.ThumbnailUrl), p.Title
		}
		photos = append(photos, obj("id", sp.PhotoId, "imageUrl", img, "thumbnailUrl", thumb, "title", title, "liked", sp.Liked, "sortOrder", sp.SortOrder))
	}
	return obj("id", s.Id, "token", s.Token, "title", s.Title, "clientName", nv(s.ClientName), "status", nv(s.Status), "feedback", nv(s.Feedback),
		"expiresAt", ldt(s.ExpiresAt), "photos", photos)
}

func deliveryAction(c *Ctx) (liked []int64, feedback, password *string) {
	b := c.Body()
	return jsonLongList(b["likedPhotoIds"], "likedPhotoIds"), jsonString(b["feedback"], "feedback"), jsonString(b["password"], "password")
}

func validateFeedback(f *string) {
	if f != nil && jsLen(*f) > 2000 {
		panic(statusErr(400, "의견은 2000자 이하로 적어 주세요"))
	}
}

func ownDeliverySet(c *Ctx, id int64) {
	if count(c, `SELECT count(*) FROM delivery_sets WHERE id=$1 AND member_id=$2`, id, c.User.ID) == 0 {
		panic(statusErr(403, "접근 권한이 없습니다"))
	}
}

func init() {
	register(func(s *Server) {
		s.handle("POST /api/delivery", authed, func(c *Ctx) any {
			b := c.Body()
			title, client := jsonString(b["title"], "title"), jsonString(b["clientName"], "clientName")
			photoIDs := jsonLongList(b["photoIds"], "photoIds")
			days := max(1, min(90, jsonPrimitiveInt(b["expiresInDays"], "expiresInDays")))
			password := jsonString(b["password"], "password")
			if title == nil {
				panic(fmt.Errorf("not-null property references a null value: title"))
			}
			var hash *string
			if password != nil && !javaIsBlank(password) {
				h := hashPassword(*password)
				hash = &h
			}
			t := nowUTC()
			var id int64
			c.Tx(func() {
				id = insertID(c, `INSERT INTO delivery_sets (member_id, token, title, client_name, status, password_hash, expires_at, created_at) VALUES ($1,$2,$3,$4,'PENDING',$5,$6,$7) RETURNING id`,
					c.User.ID, strings.ReplaceAll(uuid.NewString(), "-", ""), *title, client, hash, t.AddDate(0, 0, int(days)), t)
				order := map[int64]int{}
				keys := []int64{}
				for i, pid := range photoIDs {
					if _, has := order[pid]; !has {
						keys = append(keys, pid)
					}
					order[pid] = i
				}
				for _, pid := range keys {
					exec(c, `INSERT INTO delivery_set_photos (delivery_set_id, photo_id, sort_order, liked) VALUES ($1,$2,$3,false)`, id, pid, order[pid])
				}
			})
			return deliveryResponse(one[MDeliverySets](c, `SELECT * FROM delivery_sets WHERE id=$1`, id), int64(len(photoIDs)), 0)
		})

		s.handle("GET /api/delivery", authed, func(c *Ctx) any {
			sets := all[MDeliverySets](c, `SELECT * FROM delivery_sets WHERE member_id=$1 ORDER BY created_at DESC, id DESC`, c.User.ID)
			ids := []int64{}
			for _, s := range sets {
				ids = append(ids, s.Id)
			}
			cnt := groupCounts(c, `SELECT delivery_set_id, count(*) FROM delivery_set_photos WHERE delivery_set_id = ANY($1) GROUP BY delivery_set_id`, ids)
			liked := groupCounts(c, `SELECT delivery_set_id, count(*) FROM delivery_set_photos WHERE delivery_set_id = ANY($1) AND liked=true GROUP BY delivery_set_id`, ids)
			out := []O{}
			for i := range sets {
				out = append(out, deliveryResponse(&sets[i], cnt[sets[i].Id], liked[sets[i].Id]))
			}
			return out
		})

		s.handle("GET /api/delivery/{token}", public, func(c *Ctx) any {
			return deliveryDetail(c, c.Path("token"), nil)
		})
		s.handle("POST /api/delivery/{token}", public, func(c *Ctx) any {
			c.Status(200)
			return deliveryDetail(c, c.Path("token"), jsonString(c.Body()["password"], "password"))
		})

		s.handle("PUT /api/delivery/{token}/view", public, func(c *Ctx) any {
			exec(c, `UPDATE delivery_sets SET viewed_at=$1 WHERE token=$2 AND viewed_at IS NULL`, nowUTC(), c.Path("token"))
			c.Status(204)
			return noContent{}
		})

		s.handle("PUT /api/delivery/{token}/approve", public, func(c *Ctx) any {
			token := c.Path("token")
			liked, feedback, password := deliveryAction(c)
			ds := deliveryByToken(c, token)
			verifyDeliveryPassword(c, ds, token, password)
			validateFeedback(feedback)
			c.Tx(func() {
				if len(liked) > 0 {
					exec(c, `UPDATE delivery_set_photos SET liked=true WHERE delivery_set_id=$1 AND photo_id = ANY($2)`, ds.Id, liked)
					exec(c, `UPDATE delivery_set_photos SET liked=false WHERE delivery_set_id=$1 AND NOT (photo_id = ANY($2))`, ds.Id, liked)
				}
				exec(c, `UPDATE delivery_sets SET status='APPROVED', approved_at=$1, feedback=$2 WHERE id=$3`, nowUTC(), feedback, ds.Id)
			})
			c.Status(204)
			return noContent{}
		})

		s.handle("PUT /api/delivery/{token}/reject", public, func(c *Ctx) any {
			token := c.Path("token")
			_, feedback, password := deliveryAction(c)
			ds := deliveryByToken(c, token)
			verifyDeliveryPassword(c, ds, token, password)
			validateFeedback(feedback)
			if ds.Status == nil || *ds.Status != "REJECTED" || !curEq(ds.Feedback, nv(feedback)) {
				exec(c, `UPDATE delivery_sets SET status='REJECTED', feedback=$1 WHERE id=$2`, feedback, ds.Id)
			}
			c.Status(204)
			return noContent{}
		})

		s.handle("GET /api/delivery/{id}/selections", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			ownDeliverySet(c, id)
			liked := all[MDeliverySetPhotos](c, `SELECT * FROM delivery_set_photos WHERE delivery_set_id=$1 AND liked=true ORDER BY sort_order ASC, photo_id ASC`, id)
			out := []O{}
			if len(liked) == 0 {
				return out
			}
			ids := []int64{}
			for _, l := range liked {
				ids = append(ids, l.PhotoId)
			}
			byID := map[int64]*MPhotos{}
			for _, p := range all[MPhotos](c, `SELECT * FROM photos WHERE id = ANY($1)`, ids) {
				x := p
				byID[x.Id] = &x
			}
			for _, l := range liked {
				var thumb, img, title any
				if p := byID[l.PhotoId]; p != nil {
					thumb, img, title = nv(p.ThumbnailUrl), p.ImageUrl, p.Title
				}
				out = append(out, obj("id", l.PhotoId, "thumbnailUrl", thumb, "imageUrl", img, "title", title))
			}
			return out
		})

		s.handle("DELETE /api/delivery/{id}", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			ownDeliverySet(c, id)
			c.Tx(func() {
				exec(c, `DELETE FROM delivery_set_photos WHERE delivery_set_id=$1`, id)
				exec(c, `DELETE FROM delivery_sets WHERE id=$1`, id)
			})
			c.Status(204)
			return noContent{}
		})
	})
}
