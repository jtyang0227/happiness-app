package api

// 무드보드 — TS moodboard/. 래퍼 없는 JSON, 남의 보드는 404, 공유 보기만 공개

import (
	"strings"

	"github.com/google/uuid"
)

func cleanBoardName(v any) string {
	name := ""
	if v != nil {
		name = jsTrim(tagRe.ReplaceAllString(jsString(v), ""))
	}
	if name == "" {
		panic(statusErr(400, "보드 이름을 입력해 주세요."))
	}
	if jsLen(name) > 50 {
		panic(statusErr(400, "보드 이름은 50자 이내로 입력해 주세요."))
	}
	return name
}

// jsString — JS String(v)
func jsString(v any) string {
	switch x := v.(type) {
	case string:
		return x
	case bool:
		if x {
			return "true"
		}
		return "false"
	case []any:
		parts := make([]string, len(x))
		for i, e := range x {
			if e != nil {
				parts[i] = jsString(e)
			}
		}
		return strings.Join(parts, ",")
	case map[string]any:
		return "[object Object]"
	}
	if s := jsonString(v, ""); s != nil {
		return *s
	}
	return ""
}

func myBoard(c *Ctx, id int64) *MMoodboards {
	b := one[MMoodboards](c, `SELECT * FROM moodboards WHERE id=$1 AND member_id=$2`, id, c.User.ID)
	if b == nil {
		panic(statusErr(404, "보드를 찾을 수 없습니다."))
	}
	return b
}

func boardPhotos(c *Ctx, boardID int64) []O {
	items := all[MMoodboardItems](c, `SELECT * FROM moodboard_items WHERE moodboard_id=$1 ORDER BY created_at DESC, id DESC`, boardID)
	ids := []int64{}
	for _, i := range items {
		ids = append(ids, i.PhotoId)
	}
	byID := map[int64]*MPhotos{}
	for _, p := range all[MPhotos](c, `SELECT * FROM photos WHERE id = ANY($1)`, ids) {
		x := p
		byID[x.Id] = &x
	}
	out := []O{}
	for _, i := range items {
		if p := byID[i.PhotoId]; p != nil {
			out = append(out, photoResponse(p))
		}
	}
	return out
}

func init() {
	register(func(s *Server) {
		s.handle("GET /api/moodboards", authed, func(c *Ctx) any {
			photoID := c.OptionalLong("photoId")
			boards := all[MMoodboards](c, `SELECT * FROM moodboards WHERE member_id=$1 ORDER BY updated_at DESC, id DESC`, c.User.ID)
			ids := []int64{}
			for _, b := range boards {
				ids = append(ids, b.Id)
			}
			byBoard := map[int64][]MMoodboardItems{}
			if len(ids) > 0 {
				for _, i := range all[MMoodboardItems](c, `SELECT * FROM moodboard_items WHERE moodboard_id = ANY($1) ORDER BY created_at DESC, id DESC`, ids) {
					byBoard[i.MoodboardId] = append(byBoard[i.MoodboardId], i)
				}
			}
			need := []int64{}
			for _, list := range byBoard {
				for _, i := range list[:min(3, len(list))] {
					need = append(need, i.PhotoId)
				}
			}
			thumbs := map[int64]string{}
			for _, p := range all[MPhotos](c, `SELECT * FROM photos WHERE id = ANY($1)`, need) {
				x := p
				thumbs[x.Id] = thumbOf(&x)
			}
			out := []O{}
			for _, b := range boards {
				list := byBoard[b.Id]
				pv := []string{}
				for _, i := range list[:min(3, len(list))] {
					if t, has := thumbs[i.PhotoId]; has {
						pv = append(pv, t)
					}
				}
				m := obj("id", b.Id, "name", b.Name, "itemCount", len(list), "previewPhotos", pv)
				if photoID != nil {
					contains := false
					for _, i := range list {
						if i.PhotoId == *photoID {
							contains = true
						}
					}
					m = append(m, KV{"containsPhoto", contains})
				}
				out = append(out, append(m, KV{"updatedAt", ldt(b.UpdatedAt)}))
			}
			return out
		})

		s.handle("POST /api/moodboards", authed, func(c *Ctx) any {
			name := cleanBoardName(c.Body()["name"])
			if count(c, `SELECT count(*) FROM moodboards WHERE member_id=$1`, c.User.ID) >= 30 {
				panic(statusErr(400, "보드는 최대 30개까지 만들 수 있어요."))
			}
			t := nowUTC()
			id := insertID(c, `INSERT INTO moodboards (member_id, name, created_at, updated_at) VALUES ($1,$2,$3,$3) RETURNING id`, c.User.ID, name, t)
			return obj("id", id, "name", name)
		})

		s.handle("GET /api/moodboards/shared/{token}", public, func(c *Ctx) any {
			token := c.Path("token")
			var b *MMoodboards
			if jsLen(token) == 32 {
				b = one[MMoodboards](c, `SELECT * FROM moodboards WHERE share_token=$1`, token)
			}
			if b == nil {
				panic(statusErr(404, "공유가 끝났거나 없는 보드예요."))
			}
			photos := attachMembers(c, boardPhotos(c, b.Id))
			var owner any
			if m := getMemberByID(c, b.MemberId); m != nil {
				owner = m.Name
			}
			return obj("name", b.Name, "ownerName", owner, "photos", photos)
		})

		s.handle("GET /api/moodboards/{id}", authed, func(c *Ctx) any {
			b := myBoard(c, c.PathLong("id"))
			return obj("id", b.Id, "name", b.Name, "shareToken", nv(b.ShareToken), "photos", boardPhotos(c, b.Id))
		})

		s.handle("PUT /api/moodboards/{id}/share", authed, func(c *Ctx) any {
			b := myBoard(c, c.PathLong("id"))
			enabled := c.Body()["enabled"] == true
			token := b.ShareToken
			if enabled && token == nil {
				t := strings.ReplaceAll(uuid.NewString(), "-", "")
				token = &t
			} else if !enabled {
				token = nil
			}
			if !curEq(b.ShareToken, nv(token)) {
				exec(c, `UPDATE moodboards SET share_token=$1, updated_at=$2 WHERE id=$3`, token, nowUTC(), b.Id)
			}
			return obj("id", b.Id, "shareToken", nv(token))
		})

		s.handle("PUT /api/moodboards/{id}", authed, func(c *Ctx) any {
			b := myBoard(c, c.PathLong("id"))
			name := cleanBoardName(c.Body()["name"])
			if name != b.Name {
				exec(c, `UPDATE moodboards SET name=$1, updated_at=$2 WHERE id=$3`, name, nowUTC(), b.Id)
			}
			return obj("id", b.Id, "name", name)
		})

		s.handle("DELETE /api/moodboards/{id}", authed, func(c *Ctx) any {
			b := myBoard(c, c.PathLong("id"))
			c.Tx(func() {
				exec(c, `DELETE FROM moodboard_items WHERE moodboard_id=$1`, b.Id)
				exec(c, `DELETE FROM moodboards WHERE id=$1`, b.Id)
			})
			c.Status(204)
			return noContent{}
		})

		s.handle("POST /api/moodboards/{id}/photos", authed, func(c *Ctx) any {
			c.Status(200)
			id := c.PathLong("id")
			b := myBoard(c, id)
			photoID, isNum := jsNumTrunc(c.Body()["photoId"])
			if !isNum {
				panic(statusErr(400, "photoId가 필요합니다."))
			}
			if count(c, `SELECT count(*) FROM photos WHERE id=$1`, photoID) == 0 {
				panic(statusErr(404, "사진을 찾을 수 없습니다."))
			}
			if count(c, `SELECT count(*) FROM moodboard_items WHERE moodboard_id=$1 AND photo_id=$2`, b.Id, photoID) == 0 {
				if count(c, `SELECT count(*) FROM moodboard_items WHERE moodboard_id=$1`, b.Id) >= 500 {
					panic(statusErr(400, "보드 하나에는 사진을 500장까지 담을 수 있어요."))
				}
				exec(c, `INSERT INTO moodboard_items (moodboard_id, photo_id, created_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, b.Id, photoID, nowUTC())
				exec(c, `UPDATE moodboards SET updated_at=$1 WHERE id=$2`, nowUTC(), b.Id)
			}
			return obj("moodboardId", id, "photoId", photoID, "contains", true)
		})

		s.handle("DELETE /api/moodboards/{id}/photos/{photoId}", authed, func(c *Ctx) any {
			id, photoID := c.PathLong("id"), c.PathLong("photoId")
			b := myBoard(c, id)
			exec(c, `DELETE FROM moodboard_items WHERE moodboard_id=$1 AND photo_id=$2`, b.Id, photoID)
			return obj("moodboardId", id, "photoId", photoID, "contains", false)
		})
	})
}
