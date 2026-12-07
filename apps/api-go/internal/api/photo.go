package api

// 사진(TS photo/·feed/) — 응답은 {status,data} 래퍼, 오류는 {status:'error', message}

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"github.com/google/uuid"
)

func deriveURL(u string, size int) any {
	if !strings.Contains(u, "_1024.") {
		return u
	}
	return strings.Replace(u, "_1024.", fmt.Sprintf("_%d.", size), 1)
}

var subGenreClean = regexp.MustCompile(`[\[\]"\s]`)

func parseSubGenres(raw *string) []string {
	if raw == nil || jsTrim(*raw) == "" {
		return []string{}
	}
	cleaned := subGenreClean.ReplaceAllString(jsTrim(*raw), "")
	if cleaned == "" {
		return []string{}
	}
	return strings.Split(cleaned, ",")
}

func photoResponse(p *MPhotos) O {
	pan := "EDITORIAL"
	if p.PanType != nil {
		pan = *p.PanType
	}
	right := false
	if p.ImageRight != nil {
		right = *p.ImageRight
	}
	return obj("id", p.Id, "memberId", p.MemberId, "memberName", nil, "memberAvatarUrl", nil, "memberProfileName", nil,
		"title", p.Title, "imageUrl", p.ImageUrl, "thumbnailUrl", nv(p.ThumbnailUrl), "imageUrl512", deriveURL(p.ImageUrl, 512), "imageUrl128", deriveURL(p.ImageUrl, 128),
		"description", nv(p.Description), "imageRatio", p.ImageRatio, "likesCount", p.LikesCount, "savesCount", p.SavesCount, "sharesCount", p.SharesCount,
		"gridColSpan", p.GridColSpan, "dominantColor", nv(p.DominantColor), "colorMood", nv(p.ColorMood), "colorPalette", nv(p.ColorPalette),
		"displayOrder", nv(p.DisplayOrder), "tags", nil, "cameraModel", nv(p.CameraModel), "lensModel", nv(p.LensModel), "aperture", nv(p.Aperture),
		"shutterSpeed", nv(p.ShutterSpeed), "iso", nv(p.Iso), "focalLength", nv(p.FocalLength), "genre", nv(p.Genre), "subGenres", parseSubGenres(p.SubGenres),
		"panType", pan, "magazineCaption", nv(p.MagazineCaption), "imageRight", right, "createdAt", ldt(p.CreatedAt), "updatedAt", ldt(p.UpdatedAt),
		"liked", false, "saved", false)
}

func photoResponses(ps []MPhotos) []O {
	out := make([]O, len(ps))
	for i := range ps {
		out[i] = photoResponse(&ps[i])
	}
	return out
}

// attachMembers — 작성자 이름·아바타·프로필명(한 번에)
func attachMembers(c *Ctx, list []O) []O {
	ids := []int64{}
	for _, p := range list {
		ids = append(ids, p.Get("memberId").(int64))
	}
	byID := membersByIDs(c, ids)
	for i := range list {
		if m := byID[list[i].Get("memberId").(int64)]; m != nil {
			list[i].Set("memberName", m.Name)
			list[i].Set("memberAvatarUrl", nv(m.AvatarUrl))
			list[i].Set("memberProfileName", nv(m.ProfileName))
		}
	}
	return list
}

func photoErr(status int, msg string) *RawBodyError {
	return &RawBodyError{status, obj("message", msg, "status", "error")}
}

func photoOK(msg string, data ...any) O {
	if len(data) == 0 {
		return obj("message", msg, "status", "success")
	}
	return obj("data", data[0], "message", msg, "status", "success")
}

func photoOr404(c *Ctx, id int64) *MPhotos {
	p := one[MPhotos](c, `SELECT * FROM photos WHERE id=$1`, id)
	if p == nil {
		panic(photoErr(404, "사진을 찾을 수 없습니다."))
	}
	return p
}

func selfOrAdmin(c *Ctx, owner int64) bool { return c.User.ID == owner || isAdmin(c.User) }

var photoSortFields = map[string]string{"createdAt": "created_at", "likesCount": "likes_count", "savesCount": "saves_count", "sharesCount": "shares_count", "displayOrder": "display_order", "title": "title"}

// photoFilters — JPQL search() 조건(빈 문자열은 조건 없음)
func photoFilters(keyword *string, colorMood, imageRatio, genre string, memberID *int64, args *[]any) string {
	conds := []string{}
	add := func(cond string, v any) {
		*args = append(*args, v)
		conds = append(conds, strings.ReplaceAll(cond, "?", "$"+strconv.Itoa(len(*args))))
	}
	if keyword != nil && *keyword != "" {
		add(`(title ILIKE ? OR description ILIKE ?)`, "%"+likeEscape(*keyword)+"%")
	}
	if colorMood != "" {
		add(`color_mood = ?`, colorMood)
	}
	if memberID != nil {
		add(`member_id = ?`, *memberID)
	}
	if imageRatio != "" {
		add(`image_ratio = ?`, imageRatio)
	}
	if genre != "" {
		add(`genre = ?`, genre)
	}
	if len(conds) == 0 {
		return ""
	}
	return "WHERE " + strings.Join(conds, " AND ")
}

func photoViews(c *Ctx, ids []int64) map[int64]int64 {
	out := map[int64]int64{}
	rows, err := c.DB().Query(c.ctx, `SELECT target_id, count(*) FROM analytics_events WHERE event_type='PHOTO_VIEW' AND target_type='PHOTO' AND target_id = ANY($1) GROUP BY target_id`, ids)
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

func splitGenres(raw *string) []string {
	if raw == nil || jsTrim(*raw) == "" {
		return nil
	}
	out := []string{}
	for _, s := range strings.Split(subGenreClean.ReplaceAllString(*raw, ""), ",") {
		if s != "" {
			out = append(out, s)
		}
	}
	return out
}

var hexRe = regexp.MustCompile(`^#?[0-9a-fA-F]{6}$`)

func parseHex(h *string) []float64 {
	if h == nil || !hexRe.MatchString(*h) {
		return nil
	}
	s := strings.TrimPrefix(*h, "#")
	r, _ := strconv.ParseInt(s[0:2], 16, 0)
	g, _ := strconv.ParseInt(s[2:4], 16, 0)
	b, _ := strconv.ParseInt(s[4:6], 16, 0)
	return []float64{float64(r), float64(g), float64(b)}
}

// toDouble — @RequestParam Double: 없으면 nil, 숫자가 아니면 500
func toDouble(v string, has bool) *float64 {
	if !has {
		return nil
	}
	f, err := strconv.ParseFloat(strings.TrimSpace(v), 64)
	if jsTrim(v) == "" || err != nil {
		panic(fmt.Errorf("Failed to convert %s", v))
	}
	return &f
}

func needUser(c *Ctx) {
	if c.User == nil {
		panic(errOf(ErrUnauthorized))
	}
}

// ── 자동 태그 ──

var moodTags = map[string][]string{
	"WARM": {"따뜻한", "황금빛", "노을", "여름", "일몰"}, "COOL": {"청량한", "시원한", "겨울", "블루", "새벽"}, "NATURAL": {"자연", "초록", "숲", "자연광", "맑은"},
	"VIBRANT": {"활기찬", "생동감", "컬러풀", "선명한"}, "MUTED": {"차분한", "파스텔", "소프트", "은은한"}, "ROMANTIC": {"로맨틱", "핑크", "감성", "봄", "따뜻한"},
	"DRAMATIC": {"강렬한", "대비", "어두운", "무거운"}, "ENERGETIC": {"역동적인", "생동감", "선명한", "스포티"}, "SERENE": {"고요한", "평화로운", "미니멀", "여백"},
	"CLEAN": {"깔끔한", "화이트", "밝은", "심플"}, "MONOCHROME": {"흑백", "모노크롬", "클래식", "필름"},
}
var stopWords = map[string]bool{}
var tagSplit = regexp.MustCompile(`[\s,.!?;:()/\[\]]+`)

func init() {
	for _, w := range strings.Fields("의 가 이 은 는 을 를 에 에서 로 으로 과 와 도 만 까지 부터 한 하다 이다 있다 없다 그 저 것 수 들 a the an is are was were in on at to for of and or it this that with") {
		stopWords[w] = true
	}
}

type orderedSet struct {
	items []string
	seen  map[string]bool
}

func (o *orderedSet) add(s string) {
	if o.seen == nil {
		o.seen = map[string]bool{}
	}
	if !o.seen[s] {
		o.seen[s] = true
		o.items = append(o.items, s)
	}
}

func suggestTags(title string, desc, mood *string) []string {
	set := &orderedSet{}
	text := title + " "
	if desc != nil {
		text += *desc
	}
	parts := tagSplit.Split(text, -1)
	for len(parts) > 0 && parts[len(parts)-1] == "" {
		parts = parts[:len(parts)-1]
	}
	for _, tok := range parts {
		w := jsTrim(tok)
		if jsLen(w) >= 2 && !stopWords[strings.ToLower(w)] {
			set.add(w)
		}
		if len(set.items) >= 6 {
			break
		}
	}
	if mood != nil {
		for _, t := range moodTags[strings.ToUpper(*mood)] {
			set.add(t)
		}
	}
	if len(set.items) > 10 {
		return set.items[:10]
	}
	return set.items
}

func visionLabels(ctx context.Context, imageURL string) []string {
	key := envStr("GOOGLE_VISION_API_KEY", "")
	if jsTrim(key) == "" || jsTrim(imageURL) == "" {
		return nil
	}
	body := map[string]any{"requests": []any{map[string]any{"image": map[string]any{"source": map[string]any{"imageUri": imageURL}},
		"features": []any{map[string]any{"type": "LABEL_DETECTION", "maxResults": 8}, map[string]any{"type": "IMAGE_PROPERTIES", "maxResults": 3}}}}}
	var out struct {
		Responses []struct {
			LabelAnnotations []struct {
				Score       any `json:"score"`
				Description any `json:"description"`
			} `json:"labelAnnotations"`
		} `json:"responses"`
	}
	if !postJSON(ctx, "https://vision.googleapis.com/v1/images:annotate?key="+key, nil, body, &out) || len(out.Responses) == 0 {
		return nil
	}
	labels := []string{}
	for _, l := range out.Responses[0].LabelAnnotations {
		score, isNum := l.Score.(float64)
		d, isStr := l.Description.(string)
		if isNum && score >= 0.75 && isStr {
			labels = append(labels, d)
		}
	}
	if len(labels) > 8 {
		labels = labels[:8]
	}
	return labels
}

func init() {
	register(func(s *Server) {
		s.handle("GET /api/photos", public, func(c *Ctx) any {
			memberID := c.OptionalLong("memberId")
			sizeQ := c.OptionalInt("size", 30)
			pageQ := c.OptionalLong("page")
			sortBy, has := c.Q("sortBy")
			if !has {
				sortBy = "createdAt"
			}
			order, has := c.Q("order")
			if !has {
				order = "desc"
			}
			keyword := c.QP("keyword")
			colorMood, imageRatio, genre := c.QS("colorMood"), c.QS("imageRatio"), c.QS("genre")
			byViews := sortBy == "views"
			field, ok := photoSortFields[sortBy]
			if !ok {
				field = "created_at"
			}
			dir := "DESC"
			if strings.ToLower(order) == "asc" {
				dir = "ASC"
			}
			first := field + " " + dir
			if field == "display_order" {
				first += " NULLS LAST"
			}
			orderBy := "ORDER BY " + first + ", id " + dir

			var tagged map[int64]bool
			if tags, has := c.Q("tags"); has && jsTrim(tags) != "" {
				names := []string{}
				for _, t := range strings.Split(tags, ",") {
					if n := strings.ToLower(jsTrim(t)); n != "" {
						names = append(names, n)
					}
				}
				if len(names) > 0 {
					tagged = map[int64]bool{}
					for _, id := range col[int64](c, `SELECT DISTINCT photo_id FROM photo_tags WHERE LOWER(member_name) = ANY($1)`, names) {
						tagged[id] = true
					}
				}
			}
			hasKeyword := keyword != nil && jsTrim(*keyword) != ""
			paged := pageQ != nil
			pageNo := int64(0)
			if paged {
				pageNo = max(*pageQ, 0)
			}
			pageSize := min(max(sizeQ, 1), 100)
			var hasNext bool
			var list []O
			if paged && !hasKeyword && tagged == nil {
				var rows []MPhotos
				args := []any{}
				where := photoFilters(nil, colorMood, imageRatio, genre, memberID, &args)
				n := len(args)
				if byViews {
					rows = all[MPhotos](c, fmt.Sprintf(`SELECT p.* FROM photos p %s ORDER BY (SELECT COUNT(*) FROM analytics_events e WHERE e.event_type='PHOTO_VIEW' AND e.target_type='PHOTO' AND e.target_id=p.id) DESC, p.created_at DESC, p.id DESC OFFSET $%d LIMIT $%d`, where, n+1, n+2), append(args, pageNo*pageSize, pageSize+1)...)
				} else {
					rows = all[MPhotos](c, fmt.Sprintf(`SELECT * FROM photos %s %s OFFSET $%d LIMIT $%d`, where, orderBy, n+1, n+2), append(args, pageNo*pageSize, pageSize+1)...)
				}
				hasNext = int64(len(rows)) > pageSize
				if hasNext {
					rows = rows[:pageSize]
				}
				list = photoResponses(rows)
			} else {
				var rows []MPhotos
				if hasKeyword {
					rows = fuzzyPhotos(c, *keyword, colorMood, imageRatio, genre, memberID)
					if rows == nil {
						args := []any{}
						where := photoFilters(keyword, colorMood, imageRatio, genre, memberID, &args)
						rows = all[MPhotos](c, `SELECT * FROM photos `+where+" "+orderBy, args...)
					}
				} else {
					args := []any{}
					where := photoFilters(nil, colorMood, imageRatio, genre, memberID, &args)
					rows = all[MPhotos](c, `SELECT * FROM photos `+where+" "+orderBy, args...)
				}
				if tagged != nil {
					f := rows[:0:0]
					for _, r := range rows {
						if tagged[r.Id] {
							f = append(f, r)
						}
					}
					rows = f
				}
				if byViews && len(rows) > 0 {
					ids := []int64{}
					for _, r := range rows {
						ids = append(ids, r.Id)
					}
					views := photoViews(c, ids)
					sort.SliceStable(rows, func(i, j int) bool { return views[rows[i].Id] > views[rows[j].Id] })
				}
				list = photoResponses(rows)
				if paged {
					from := min(pageNo*pageSize, int64(len(list)))
					to := min(from+pageSize, int64(len(list)))
					hasNext = to < int64(len(list))
					list = list[from:to]
				}
			}
			attachMembers(c, list)
			res := obj("data", list)
			if paged {
				res = append(res, KV{"size", pageSize}, KV{"hasNext", hasNext}, KV{"page", pageNo})
			}
			return append(res, KV{"status", "success"})
		})

		s.handle("GET /api/photos/suggestions", public, func(c *Ctx) any {
			q := c.QS("q")
			out := []string{}
			if jsTrim(q) != "" {
				out = col[string](c, `SELECT title FROM photos WHERE title ILIKE $1 ORDER BY title ASC LIMIT 5`, "%"+likeEscape(q)+"%")
			}
			return obj("data", out, "status", "success")
		})

		s.handle("GET /api/photos/genres/stats", authed, func(c *Ctx) any {
			memberID := c.OptionalLong("memberId")
			q := `SELECT genre, count(*) FROM photos WHERE genre IS NOT NULL`
			args := []any{}
			if memberID != nil {
				q += ` AND member_id=$1`
				args = append(args, *memberID)
			}
			rows, err := c.DB().Query(c.ctx, q+` GROUP BY genre ORDER BY count(*) DESC`, args...)
			if err != nil {
				panic(err)
			}
			defer rows.Close()
			out := []O{}
			for rows.Next() {
				var g string
				var n int64
				rows.Scan(&g, &n)
				out = append(out, obj("count", n, "genre", g))
			}
			return obj("data", out, "status", "success")
		})

		// /api/photos/{a}/{b} — saves/{memberId}와 {id}/comments·similar·tags·likes·shares (Go mux 충돌 회피, Nest 등록 순서와 같은 결과)
		s.handle("GET /api/photos/{a}/{b}", public, func(c *Ctx) any {
			a, b := c.Path("a"), c.Path("b")
			if a == "saves" {
				needUser(c)
				memberID := pathLongOf(b)
				saves := col[int64](c, `SELECT photo_id FROM photo_saves WHERE member_id=$1 ORDER BY id ASC`, memberID)
				byID := map[int64]*MPhotos{}
				for _, p := range all[MPhotos](c, `SELECT * FROM photos WHERE id = ANY($1)`, saves) {
					x := p
					byID[x.Id] = &x
				}
				out := []O{}
				for _, id := range saves {
					if p := byID[id]; p != nil {
						out = append(out, photoResponse(p))
					}
				}
				return obj("data", out, "status", "success")
			}
			switch b {
			case "comments":
				return listComments(c, pathLongOf(a))
			case "similar":
				return similarPhotos(c, pathLongOf(a))
			case "tags":
				needUser(c)
				id := pathLongOf(a)
				rows := all[MPhotoTags](c, `SELECT * FROM photo_tags WHERE photo_id=$1 ORDER BY id ASC`, id)
				out := []O{}
				for _, t := range rows {
					out = append(out, obj("id", t.Id, "memberId", t.MemberId, "memberName", t.MemberName, "positionX", nv(t.Positionx), "positionY", nv(t.Positiony), "createdAt", ldt(t.CreatedAt)))
				}
				return obj("data", out, "status", "success")
			case "likes":
				needUser(c)
				rows := all[MPhotoLikes](c, `SELECT * FROM photo_likes WHERE photo_id=$1 ORDER BY id ASC`, pathLongOf(a))
				out := []O{}
				for _, l := range rows {
					out = append(out, obj("id", l.Id, "photoId", l.PhotoId, "memberId", l.MemberId, "createdAt", ldt(l.CreatedAt)))
				}
				return obj("data", out, "count", len(out), "status", "success")
			case "shares":
				needUser(c)
				rows := all[MPhotoShares](c, `SELECT * FROM photo_shares WHERE photo_id=$1 ORDER BY id ASC`, pathLongOf(a))
				out := []O{}
				for _, l := range rows {
					out = append(out, obj("id", l.Id, "photoId", l.PhotoId, "memberId", l.MemberId, "platform", l.Platform, "createdAt", ldt(l.CreatedAt)))
				}
				return obj("data", out, "count", len(out), "status", "success")
			}
			s.fallback(c.W, c.R)
			return streamed{}
		})

		s.handle("GET /api/photos/{id}", public, func(c *Ctx) any {
			id := c.PathLong("id")
			p := one[MPhotos](c, `SELECT * FROM photos WHERE id=$1`, id)
			if p == nil {
				c.Status(404)
				return obj("message", "사진을 찾을 수 없습니다.", "status", "error")
			}
			return obj("data", attachMembers(c, []O{photoResponse(p)})[0], "status", "success")
		})

		s.handle("POST /api/photos", authed, func(c *Ctx) any {
			b := c.Body()
			memberID := jsonLong(b["memberId"], "memberId")
			if memberID == nil {
				panic(photoErr(400, "memberId는 필수입니다."))
			}
			if !selfOrAdmin(c, *memberID) {
				panic(photoErr(403, "본인 명의로만 사진을 등록할 수 있습니다."))
			}
			title, imageURL := jsonString(b["title"], "title"), jsonString(b["imageUrl"], "imageUrl")
			if isBlankP(title) {
				panic(photoErr(400, "사진 제목은 필수입니다."))
			}
			if isBlankP(imageURL) {
				panic(photoErr(400, "이미지 URL은 필수입니다."))
			}
			colSpan := int64(6)
			if g := jsonInt(b["gridColSpan"], "gridColSpan"); g != nil && *g >= 1 && *g <= 12 {
				colSpan = *g
			}
			var thumb *string
			if t := jsonString(b["thumbnailUrl"], "thumbnailUrl"); isOwnPublicURL(t) {
				thumb = t
			}
			str := func(k string) *string { return jsonString(b[k], k) }
			def := func(k, d string) string {
				if v := str(k); v != nil {
					return *v
				}
				return d
			}
			right := false
			if v := jsonBool(b["imageRight"], "imageRight"); v != nil {
				right = *v
			}
			t := nowUTC()
			id := insertID(c, `INSERT INTO photos (member_id,title,image_url,thumbnail_url,description,image_ratio,grid_col_span,color_mood,genre,sub_genres,camera_model,lens_model,aperture,shutter_speed,iso,focal_length,likes_count,saves_count,shares_count,pan_type,magazine_caption,image_right,created_at,updated_at)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,0,0,0,$17,$18,$19,$20,$20) RETURNING id`,
				*memberID, *title, *imageURL, thumb, str("description"), def("imageRatio", "1:1"), colSpan, str("colorMood"), str("genre"), str("subGenres"),
				str("cameraModel"), str("lensModel"), str("aperture"), str("shutterSpeed"), jsonInt(b["iso"], "iso"), str("focalLength"), def("panType", "EDITORIAL"),
				str("magazineCaption"), right, t)
			return photoOK("사진이 등록되었습니다.", photoResponse(one[MPhotos](c, `SELECT * FROM photos WHERE id=$1`, id)))
		})

		s.handle("POST /api/photos/upload", authed, func(c *Ctx) any {
			file, raw := c.Multipart("file")
			f := map[string]*string{}
			for k, v := range raw {
				e := escapeHtml4(v)
				f[k] = &e
			}
			memberIDs, has := f["memberId"]
			if !has {
				panic(formatErr("Required request parameter memberId is not present"))
			}
			memberID := toLong(*memberIDs, "memberId")
			if f["title"] == nil {
				panic(formatErr("Required request parameter title is not present"))
			}
			if file == nil {
				panic(fmt.Errorf("Required part 'file' is not present."))
			}
			colSpan := int64(6)
			if g := f["gridColSpan"]; g != nil {
				colSpan = toLong(*g, "gridColSpan")
			}
			if !selfOrAdmin(c, memberID) {
				panic(photoErr(403, "본인 명의로만 사진을 등록할 수 있습니다."))
			}
			var prep variantPrep
			func() {
				defer func() {
					if r := recover(); r != nil {
						msg := fmt.Sprint(r)
						if e, isIn := r.(*inputErr); isIn {
							msg = e.msg
						} else if e, isErr := r.(error); isErr {
							msg = e.Error()
						}
						panic(photoErr(500, "사진 업로드 중 오류: "+msg))
					}
				}()
				prep = prepareVariants(file.Data, file.MimeType)
				uid := uuid.NewString()
				urls := map[int]string{}
				for _, size := range photoSizes {
					urls[size] = uploadBytes(c.ctx, prep.Variants[size], fmt.Sprintf("photos/%s_%d.%s", uid, size, prep.Ext), prep.CT)
				}
				if colSpan < 1 || colSpan > 12 {
					colSpan = 6
				}
				mood := prep.ColorMood
				if cm := f["colorMood"]; cm != nil && jsTrim(*cm) != "" {
					mood = *cm
				}
				ratio := "1:1"
				if r := f["imageRatio"]; r != nil {
					ratio = *r
				}
				t := nowUTC()
				id := insertID(c, `INSERT INTO photos (member_id,title,image_url,thumbnail_url,description,image_ratio,grid_col_span,dominant_color,color_mood,color_palette,genre,sub_genres,likes_count,saves_count,shares_count,pan_type,image_right,created_at,updated_at)
					VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,0,0,0,'EDITORIAL',false,$13,$13) RETURNING id`,
					memberID, *f["title"], urls[1024], urls[256], f["description"], ratio, colSpan, prep.DominantColor, mood, prep.ColorPalette, f["genre"], f["subGenres"], t)
				prep.Ext = strconv.FormatInt(id, 10)
			}()
			id, _ := strconv.ParseInt(prep.Ext, 10, 64)
			return photoOK("사진이 업로드되었습니다.", photoResponse(one[MPhotos](c, `SELECT * FROM photos WHERE id=$1`, id)))
		})

		s.handle("POST /api/photos/quick", authed, func(c *Ctx) any {
			file, raw := c.Multipart("file")
			if file == nil {
				panic(photoErr(400, "사진 파일이 필요합니다."))
			}
			var meta quickMeta
			var prep quickPrep
			func() {
				defer func() {
					if r := recover(); r != nil {
						if e, isApp := r.(*AppError); isApp {
							panic(photoErr(e.Status, e.Message))
						}
						panic(r)
					}
				}()
				meta = parseQuickMeta(raw)
				prep = prepareQuick(file.Data)
			}()
			var id int64
			func() {
				defer func() {
					if r := recover(); r != nil {
						msg := fmt.Sprint(r)
						if e, isErr := r.(error); isErr {
							msg = e.Error()
						}
						panic(photoErr(500, "사진 업로드 중 오류: "+msg))
					}
				}()
				uid := uuid.NewString()
				img := uploadBytes(c.ctx, prep.Main, "photos/"+uid+"."+prep.Ext, prep.CT)
				thumb := uploadBytes(c.ctx, prep.Thumb, "photos/thumbs/"+uid+"."+prep.Ext, prep.CT)
				title := meta.Title
				if title == nil {
					w := wallClockNow()
					t := fmt.Sprintf("%04d.%02d.%02d 사진", w.Year(), int(w.Month()), w.Day())
					title = &t
				}
				ratio := nearestRatio(prep.Width, prep.Height)
				if meta.ImageRatio != nil {
					ratio = *meta.ImageRatio
				}
				mood := prep.ColorMood
				if meta.ColorMood != nil {
					mood = *meta.ColorMood
				}
				t := nowUTC()
				id = insertID(c, `INSERT INTO photos (member_id,title,image_url,thumbnail_url,description,image_ratio,grid_col_span,dominant_color,color_mood,color_palette,genre,likes_count,saves_count,shares_count,pan_type,image_right,created_at,updated_at)
					VALUES ($1,$2,$3,$4,$5,$6,6,$7,$8,$9,$10,0,0,0,'EDITORIAL',false,$11,$11) RETURNING id`,
					c.User.ID, *title, img, thumb, meta.Description, ratio, prep.DominantColor, mood, prep.ColorPalette, meta.Genre, t)
			}()
			return photoOK("사진이 등록되었습니다.", photoResponse(one[MPhotos](c, `SELECT * FROM photos WHERE id=$1`, id)))
		})

		s.handle("PUT /api/photos/reorder", authed, func(c *Ctx) any {
			arr, isArr := c.BodyAny().([]any)
			if !isArr {
				panic(fmt.Errorf("JSON parse error: expected array"))
			}
			for _, it := range arr {
				m, isMap := it.(map[string]any)
				if !isMap {
					continue
				}
				idN, ok1 := m["id"].(json.Number)
				ordN, ok2 := m["displayOrder"].(json.Number)
				if !ok1 || !ok2 {
					continue
				}
				idF, _ := idN.Float64()
				ordF, _ := ordN.Float64()
				p := one[MPhotos](c, `SELECT * FROM photos WHERE id=$1`, int64(math.Trunc(idF)))
				if p != nil && selfOrAdmin(c, p.MemberId) {
					o := int(math.Trunc(ordF))
					if p.DisplayOrder == nil || *p.DisplayOrder != o {
						exec(c, `UPDATE photos SET display_order=$1, updated_at=$2 WHERE id=$3`, o, nowUTC(), p.Id)
					}
				}
			}
			return photoOK("순서가 저장되었습니다.")
		})

		s.handle("PUT /api/photos/{id}", authed, func(c *Ctx) any {
			p := photoOr404(c, c.PathLong("id"))
			if !selfOrAdmin(c, p.MemberId) {
				panic(photoErr(403, "본인 사진만 수정할 수 있습니다."))
			}
			b := c.Body()
			str := func(k string) *string { return jsonString(b[k], k) }
			sets, args := []string{}, []any{}
			set := func(col string, v any, changed bool) {
				args = append(args, v)
				sets = append(sets, fmt.Sprintf("%s=$%d", col, len(args)))
				_ = changed
			}
			changed := false
			cmpS := func(cur *string, v *string) bool {
				if cur == nil || v == nil {
					return !(cur == nil && v == nil)
				}
				return *cur != *v
			}
			upd := func(col string, cur *string, v *string) {
				if cmpS(cur, v) {
					changed = true
				}
				set(col, v, true)
			}
			if t := str("title"); !isBlankP(t) {
				if *t != p.Title {
					changed = true
				}
				set("title", *t, true)
			}
			if v := str("description"); v != nil {
				upd("description", p.Description, v)
			}
			if v := str("imageRatio"); v != nil {
				if *v != p.ImageRatio {
					changed = true
				}
				set("image_ratio", *v, true)
			}
			if g := jsonInt(b["gridColSpan"], "gridColSpan"); g != nil && *g >= 1 && *g <= 12 {
				if int(*g) != p.GridColSpan {
					changed = true
				}
				set("grid_col_span", *g, true)
			}
			if v := str("colorMood"); !isBlankP(v) {
				upd("color_mood", p.ColorMood, v)
			}
			emptyNull := func(v *string) *string {
				if jsTrim(*v) == "" {
					return nil
				}
				return v
			}
			if v := str("genre"); v != nil {
				upd("genre", p.Genre, emptyNull(v))
			}
			if v := str("subGenres"); v != nil {
				upd("sub_genres", p.SubGenres, emptyNull(v))
			}
			for _, f := range []struct {
				k, col string
				cur    *string
			}{{"cameraModel", "camera_model", p.CameraModel}, {"lensModel", "lens_model", p.LensModel}, {"aperture", "aperture", p.Aperture},
				{"shutterSpeed", "shutter_speed", p.ShutterSpeed}, {"focalLength", "focal_length", p.FocalLength}} {
				if v := str(f.k); v != nil {
					upd(f.col, f.cur, v)
				}
			}
			if v := jsonInt(b["iso"], "iso"); v != nil {
				if p.Iso == nil || int64(*p.Iso) != *v {
					changed = true
				}
				set("iso", *v, true)
			}
			if v := str("panType"); !isBlankP(v) {
				upd("pan_type", p.PanType, v)
			}
			if v := str("magazineCaption"); v != nil {
				upd("magazine_caption", p.MagazineCaption, v)
			}
			if v := jsonBool(b["imageRight"], "imageRight"); v != nil {
				if p.ImageRight == nil || *p.ImageRight != *v {
					changed = true
				}
				set("image_right", *v, true)
			}
			if changed {
				args = append(args, nowUTC(), p.Id)
				exec(c, fmt.Sprintf(`UPDATE photos SET %s, updated_at=$%d WHERE id=$%d`, strings.Join(sets, ", "), len(args)-1, len(args)), args...)
				p = photoOr404(c, p.Id)
			}
			return photoOK("사진이 수정되었습니다.", photoResponse(p))
		})

		s.handle("DELETE /api/photos/{id}", authed, func(c *Ctx) any {
			p := photoOr404(c, c.PathLong("id"))
			if !selfOrAdmin(c, p.MemberId) {
				panic(photoErr(403, "본인 사진만 삭제할 수 있습니다."))
			}
			c.Tx(func() {
				for _, t := range []string{"photo_likes", "photo_saves", "moodboard_items", "photo_spots", "photo_shares", "photo_tags"} {
					exec(c, `DELETE FROM `+t+` WHERE photo_id=$1`, p.Id)
				}
			})
			deletePhotoVariants(c.ctx, p.ImageUrl)
			exec(c, `DELETE FROM photos WHERE id=$1`, p.Id)
			return photoOK("사진이 삭제되었습니다.")
		})

		s.handle("POST /api/photos/{id}/auto-tags", authed, func(c *Ctx) any {
			c.Status(200)
			p := photoOr404(c, c.PathLong("id"))
			if !selfOrAdmin(c, p.MemberId) {
				panic(photoErr(403, "내 사진에만 쓸 수 있습니다."))
			}
			set := &orderedSet{}
			for _, l := range visionLabels(c.ctx, p.ImageUrl) {
				set.add(l)
			}
			for _, t := range suggestTags(p.Title, p.Description, p.ColorMood) {
				set.add(t)
			}
			out := set.items
			if out == nil {
				out = []string{}
			}
			if len(out) > 10 {
				out = out[:10]
			}
			return obj("data", out, "status", "success")
		})

		s.handle("POST /api/photos/{photoId}/tags", authed, func(c *Ctx) any {
			photoID := c.PathLong("photoId")
			memberID := c.RequiredLong("memberId")
			x, hx := c.Q("positionX")
			y, hy := c.Q("positionY")
			px, py := toDouble(x, hx), toDouble(y, hy)
			p := photoOr404(c, photoID)
			if !selfOrAdmin(c, p.MemberId) {
				panic(photoErr(403, "내 사진에만 태그할 수 있습니다."))
			}
			m := getMemberByID(c, memberID)
			if m == nil {
				panic(photoErr(404, "태그할 회원을 찾을 수 없습니다."))
			}
			if count(c, `SELECT count(*) FROM photo_tags WHERE photo_id=$1 AND member_id=$2`, p.Id, memberID) > 0 {
				panic(photoErr(400, "이미 태그된 사용자입니다."))
			}
			exec(c, `INSERT INTO photo_tags (photo_id, member_id, member_name, positionx, positiony, created_at) VALUES ($1,$2,$3,$4,$5,$6)`, p.Id, memberID, m.Name, px, py, nowUTC())
			return photoOK("사용자가 태그되었습니다.")
		})

		s.handle("DELETE /api/photos/{photoId}/tags/{tagId}", authed, func(c *Ctx) any {
			photoID, tagID := c.PathLong("photoId"), c.PathLong("tagId")
			p := one[MPhotos](c, `SELECT * FROM photos WHERE id=$1`, photoID)
			t := one[MPhotoTags](c, `SELECT * FROM photo_tags WHERE id=$1`, tagID)
			if p == nil || t == nil || t.PhotoId != photoID {
				panic(photoErr(404, "태그를 찾을 수 없습니다."))
			}
			if c.User.ID != p.MemberId && c.User.ID != t.MemberId && !isAdmin(c.User) {
				panic(photoErr(403, "이 태그를 지울 권한이 없습니다."))
			}
			exec(c, `DELETE FROM photo_tags WHERE id=$1`, t.Id)
			return photoOK("태그가 제거되었습니다.")
		})

		for _, kind := range []string{"likes", "saves"} {
			kind := kind
			s.handle("POST /api/photos/{photoId}/"+kind, authed, func(c *Ctx) any {
				return togglePhoto(c, kind, true)
			})
			s.handle("DELETE /api/photos/{photoId}/"+kind, authed, func(c *Ctx) any {
				return togglePhoto(c, kind, false)
			})
		}

		s.handle("POST /api/photos/{photoId}/shares", authed, func(c *Ctx) any {
			photoID := c.PathLong("photoId")
			memberID := c.RequiredLong("memberId")
			platform, has := c.Q("platform")
			if !has {
				panic(formatErr("Required request parameter platform is not present"))
			}
			if !selfOrAdmin(c, memberID) {
				panic(photoErr(403, "본인 계정으로만 할 수 있습니다."))
			}
			p := photoOr404(c, photoID)
			t := nowUTC()
			exec(c, `INSERT INTO photo_shares (photo_id, member_id, platform, created_at) VALUES ($1,$2,$3,$4)`, p.Id, memberID, platform, t)
			exec(c, `UPDATE photos SET shares_count = shares_count + 1, updated_at=$1 WHERE id=$2`, t, p.Id)
			return photoOK("사진이 공유되었습니다.")
		})

		// ── 피드 ──
		s.handle("GET /api/feed", authed, func(c *Ctx) any {
			memberID := c.RequiredLong("memberId")
			page, size := c.OptionalInt("page", 0), c.OptionalInt("size", 20)
			if c.User.ID != memberID && !isAdmin(c.User) {
				panic(statusErr(403, "본인 피드만 볼 수 있습니다."))
			}
			page, size = max(0, page), max(1, min(size, 50))
			ids := col[int64](c, `SELECT following_id FROM follows WHERE follower_id=$1 ORDER BY id ASC`, memberID)
			if len(ids) == 0 {
				return ok([]O{})
			}
			rows := all[MPhotos](c, `SELECT * FROM photos WHERE member_id = ANY($1) ORDER BY created_at DESC, id DESC OFFSET $2 LIMIT $3`, ids, page*size, size)
			return ok(attachMembers(c, photoResponses(rows)))
		})
	})
}

func pathLongOf(v string) int64 {
	if !intRe.MatchString(v) {
		panic(formatErr("Validation failed (numeric string is expected)"))
	}
	n, err := strconv.ParseInt(v, 10, 64)
	if err != nil {
		panic(formatErr("Validation failed (numeric string is expected)"))
	}
	return n
}

func togglePhoto(c *Ctx, kind string, on bool) any {
	photoID := c.PathLong("photoId")
	memberID := c.RequiredLong("memberId")
	if !selfOrAdmin(c, memberID) {
		panic(photoErr(403, "본인 계정으로만 할 수 있습니다."))
	}
	p := photoOr404(c, photoID)
	like := kind == "likes"
	table, counter := "photo_saves", "saves_count"
	cur := p.SavesCount
	if like {
		table, counter, cur = "photo_likes", "likes_count", p.LikesCount
	}
	exists := count(c, `SELECT count(*) FROM `+table+` WHERE photo_id=$1 AND member_id=$2`, p.Id, memberID) > 0
	t := nowUTC()
	pick := func(a, b string) string {
		if like {
			return a
		}
		return b
	}
	if on {
		if exists {
			panic(photoErr(400, pick("이미 좋아요한 사진입니다.", "이미 저장한 사진입니다.")))
		}
		exec(c, `INSERT INTO `+table+` (photo_id, member_id, created_at) VALUES ($1,$2,$3)`, p.Id, memberID, t)
		exec(c, `UPDATE photos SET `+counter+` = `+counter+` + 1, updated_at=$1 WHERE id=$2`, t, p.Id)
		return photoOK(pick("좋아요가 추가되었습니다.", "사진이 저장되었습니다."))
	}
	if !exists {
		panic(photoErr(400, pick("좋아요 기록이 없습니다.", "저장 기록이 없습니다.")))
	}
	exec(c, `DELETE FROM `+table+` WHERE photo_id=$1 AND member_id=$2`, p.Id, memberID)
	exec(c, `UPDATE photos SET `+counter+`=$1, updated_at=$2 WHERE id=$3`, max(0, cur-1), t, p.Id)
	return photoOK(pick("좋아요가 취소되었습니다.", "저장이 취소되었습니다."))
}

// fuzzyPhotos — pg_trgm 유사도 검색, 실패하면 nil(호출 측이 LIKE)
func fuzzyPhotos(c *Ctx, kw, colorMood, imageRatio, genre string, memberID *int64) []MPhotos {
	var out []MPhotos
	func() {
		defer func() {
			if r := recover(); r != nil {
				out = nil
			}
		}()
		out = all[MPhotos](c, `SELECT * FROM photos
      WHERE (
        title ILIKE CONCAT('%', $1::text, '%') OR COALESCE(description, '') ILIKE CONCAT('%', $1::text, '%') OR
        (CHAR_LENGTH($1::text) >= 2 AND (
          LOWER(title) % LOWER($1::text) OR LOWER(COALESCE(description, '')) % LOWER($1::text) OR
          LOWER($1::text) <% LOWER(title) OR LOWER($1::text) <% LOWER(COALESCE(description, ''))))
      )
      AND ($2::text = '' OR color_mood = $2::text)
      AND ($3::bigint IS NULL OR member_id = $3::bigint)
      AND ($4::text = '' OR image_ratio = $4::text)
      AND ($5::text = '' OR genre = $5::text)
      ORDER BY GREATEST(
        similarity(LOWER(title), LOWER($1::text)), similarity(LOWER(COALESCE(description, '')), LOWER($1::text)),
        word_similarity(LOWER($1::text), LOWER(title)), word_similarity(LOWER($1::text), LOWER(COALESCE(description, '')))
      ) DESC, created_at DESC`, kw, colorMood, memberID, imageRatio, genre)
		if out == nil {
			out = []MPhotos{}
		}
	}()
	return out
}

func listComments(c *Ctx, photoID int64) any {
	rows := all[MComments](c, `SELECT * FROM comments WHERE photo_id=$1 ORDER BY created_at ASC, id ASC`, photoID)
	top := map[int64]int{}
	out := []O{}
	for i := range rows {
		if rows[i].ParentId == nil {
			top[rows[i].Id] = len(out)
			out = append(out, commentResponse(&rows[i]))
		}
	}
	for i := range rows {
		if pid := rows[i].ParentId; pid != nil {
			if idx, has := top[*pid]; has {
				out[idx].Set("replies", append(out[idx].Get("replies").([]O), commentResponse(&rows[i])))
			}
		}
	}
	return ok(out)
}

func similarPhotos(c *Ctx, id int64) any {
	size := c.OptionalInt("size", 12)
	base := one[MPhotos](c, `SELECT * FROM photos WHERE id=$1`, id)
	if base == nil {
		c.Status(404)
		return obj("message", "사진을 찾을 수 없습니다.", "status", "error")
	}
	limit := int(min(max(size, 1), 24))
	q := `SELECT * FROM photos WHERE id<>$1`
	args := []any{base.Id}
	if base.Genre != nil || base.ColorMood != nil {
		ors := []string{}
		if base.Genre != nil {
			args = append(args, *base.Genre)
			ors = append(ors, fmt.Sprintf("genre=$%d", len(args)))
		}
		if base.ColorMood != nil {
			args = append(args, *base.ColorMood)
			ors = append(ors, fmt.Sprintf("color_mood=$%d", len(args)))
		}
		q += " AND (" + strings.Join(ors, " OR ") + ")"
	}
	cands := all[MPhotos](c, q+` ORDER BY created_at DESC, id DESC LIMIT 300`, args...)
	baseSubs := map[string]bool{}
	for _, s := range splitGenres(base.SubGenres) {
		baseSubs[s] = true
	}
	baseRGB := parseHex(base.DominantColor)
	type scored struct {
		p *MPhotos
		s float64
	}
	ranked := []scored{}
	for i := range cands {
		p := &cands[i]
		s := 0.0
		if base.Genre != nil && p.Genre != nil && *base.Genre == *p.Genre {
			s += 3
		}
		if base.ColorMood != nil && p.ColorMood != nil && *base.ColorMood == *p.ColorMood {
			s += 2
		}
		for _, sub := range splitGenres(p.SubGenres) {
			if baseSubs[sub] {
				s++
			}
		}
		if rgb := parseHex(p.DominantColor); baseRGB != nil && rgb != nil {
			d := math.Sqrt(math.Pow(baseRGB[0]-rgb[0], 2) + math.Pow(baseRGB[1]-rgb[1], 2) + math.Pow(baseRGB[2]-rgb[2], 2))
			s += 2 * math.Max(0, 1-d/220.0)
		}
		if s > 0 && base.ImageRatio == p.ImageRatio {
			s += 0.5
		}
		if s > 0 {
			ranked = append(ranked, scored{p, s})
		}
	}
	sort.SliceStable(ranked, func(i, j int) bool { return ranked[i].s > ranked[j].s })
	per := map[int64]int{}
	out := []O{}
	for _, r := range ranked {
		if len(out) >= limit {
			break
		}
		per[r.p.MemberId]++
		if per[r.p.MemberId] > 4 {
			continue
		}
		out = append(out, photoResponse(r.p))
	}
	return obj("data", attachMembers(c, out), "status", "success")
}

type quickMeta struct{ Title, Description, Genre, ColorMood, ImageRatio *string }

func parseQuickMeta(raw map[string]string) quickMeta {
	o := map[string]any{}
	if s, has := raw["meta"]; has && jsTrim(s) != "" {
		var v any
		if err := json.Unmarshal([]byte(s), &v); err != nil {
			panic(statusErr(400, "사진 정보 형식이 올바르지 않습니다."))
		}
		m, isMap := v.(map[string]any)
		if !isMap {
			panic(statusErr(400, "사진 정보 형식이 올바르지 않습니다."))
		}
		o = m
	}
	text := func(k string, n int) *string {
		s, isStr := o[k].(string)
		if !isStr {
			return nil
		}
		t := jsTrim(s)
		if t == "" {
			return nil
		}
		t = jsSlice(t, 0, n)
		return &t
	}
	m := quickMeta{Title: text("title", 255), Description: text("description", 3000), Genre: text("genre", 20), ColorMood: text("colorMood", 30)}
	if r := text("imageRatio", 10); r != nil {
		for _, q := range quickRatios {
			if q == *r {
				m.ImageRatio = r
			}
		}
	}
	return m
}
