package api

// SNAPDAY — 출사 시작·종료, 베스트 포토, 스토리, 내 출사 기록 (TS gathering-snapday.controller.ts)

import (
	"encoding/json"
	"fmt"
	"log"
	"math"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

const maxBestVotes = 3

var httpURLRe = regexp.MustCompile(`(?i)^https?://`)

// stripP — 태그 제거 + JS trim, 비면 nil
func stripP(s *string) *string {
	if s == nil {
		return nil
	}
	t := jsTrim(tagRe.ReplaceAllString(*s, ""))
	if t == "" {
		return nil
	}
	return &t
}

// jsNumberOf — JS Number(v)
func jsNumberOf(v any) float64 {
	switch x := v.(type) {
	case nil:
		return 0
	case bool:
		if x {
			return 1
		}
		return 0
	case json.Number:
		f, err := x.Float64()
		if err != nil {
			return math.NaN()
		}
		return f
	case string:
		t := jsTrim(x)
		if t == "" {
			return 0
		}
		f, err := strconv.ParseFloat(t, 64)
		if err != nil || strings.ContainsAny(t, "_") {
			return math.NaN()
		}
		return f
	}
	return math.NaN()
}

func isParticipating(c *Ctx, gid, member int64) bool {
	if g := gatheringByID(c, gid); g != nil && g.CreatedBy == member {
		return true
	}
	st, _ := val[string](c, `SELECT status FROM gathering_participants WHERE gathering_id=$1 AND member_id=$2 ORDER BY id LIMIT 1`, gid, member)
	return st == "PARTICIPATING"
}

func (s *Server) notifyParticipants(c *Ctx, gid int64, typ, msg string) {
	for _, p := range participantsByStatus(c, gid, "PARTICIPATING") {
		s.notifySafe(c, p.MemberId, gid, typ, msg, nil)
	}
}

type photoWithPost struct {
	ph   MGatheringPhotos
	post MGatheringPosts
}

func photosOf(c *Ctx, gid int64) []photoWithPost {
	posts := all[MGatheringPosts](c, `SELECT * FROM gathering_posts WHERE gathering_id=$1`, gid)
	if len(posts) == 0 {
		return nil
	}
	by, ids := map[int64]MGatheringPosts{}, []int64{}
	for _, p := range posts {
		by[p.Id] = p
		ids = append(ids, p.Id)
	}
	out := []photoWithPost{}
	for _, ph := range all[MGatheringPhotos](c, `SELECT * FROM gathering_photos WHERE gathering_post_id = ANY($1) ORDER BY created_at ASC, id ASC`, ids) {
		out = append(out, photoWithPost{ph, by[ph.GatheringPostId]})
	}
	return out
}

func bestOf(c *Ctx, gid int64) O {
	g := mustGathering(c, gid)
	list := photosOf(c, g.Id)
	counts := groupCounts(c, `SELECT photo_id, count(*) FROM gathering_best_votes WHERE gathering_id = ANY($1) GROUP BY photo_id`, []int64{g.Id})
	mine := []int64{}
	if c.User != nil {
		mine = col[int64](c, `SELECT photo_id FROM gathering_best_votes WHERE gathering_id=$1 AND member_id=$2 ORDER BY id`, g.Id, c.User.ID)
	}
	type row struct {
		o     O
		id    int64
		votes int64
	}
	rows := []row{}
	for _, x := range list {
		n := counts[x.ph.Id]
		rows = append(rows, row{obj("photoId", x.ph.Id, "imageUrl", x.ph.ImageUrl, "caption", nv(x.ph.Caption), "postId", x.post.Id, "memberId", x.post.MemberId,
			"memberName", x.post.MemberName, "votes", n, "createdAt", ldt(x.ph.CreatedAt)), x.ph.Id, n})
	}
	sort.SliceStable(rows, func(i, j int) bool {
		if rows[i].votes != rows[j].votes {
			return rows[i].votes > rows[j].votes
		}
		return rows[i].id < rows[j].id
	})
	photos := []O{}
	for _, r := range rows {
		photos = append(photos, r.o)
	}
	canVote := c.User != nil && g.Status == "ENDED" && isParticipating(c, g.Id, c.User.ID)
	return obj("open", g.Status == "ENDED", "maxVotes", maxBestVotes, "myVotes", mine, "canVote", canVote, "photos", photos)
}

func checkVoter(c *Ctx, gid, photoID int64) *MGatherings {
	g := mustGathering(c, gid)
	if g.Status != "ENDED" {
		panic(statusErr(400, "출사가 끝난 뒤에 베스트 포토 투표를 할 수 있습니다."))
	}
	if !isParticipating(c, g.Id, c.User.ID) {
		panic(statusErr(403, "출사 참여자만 투표할 수 있습니다."))
	}
	pg, has := val[int64](c, `SELECT p.gathering_id FROM gathering_photos ph JOIN gathering_posts p ON p.id = ph.gathering_post_id WHERE ph.id=$1`, photoID)
	if !has || pg != g.Id {
		panic(statusErr(404, "이 출사의 사진이 아닙니다."))
	}
	return g
}

// voteBest — POST/DELETE /api/gatherings/{id}/best/{photoId}
func (s *Server) voteBest(c *Ctx, add bool) any {
	id, photoID := c.PathLong("id"), c.PathLong("photoId")
	g := checkVoter(c, id, photoID)
	if add {
		if count(c, `SELECT count(*) FROM gathering_best_votes WHERE photo_id=$1 AND member_id=$2`, photoID, c.User.ID) == 0 {
			if count(c, `SELECT count(*) FROM gathering_best_votes WHERE gathering_id=$1 AND member_id=$2`, g.Id, c.User.ID) >= maxBestVotes {
				panic(statusErr(400, fmt.Sprintf("베스트 포토는 %d장까지 고를 수 있어요. 다른 사진의 표를 먼저 빼 주세요.", maxBestVotes)))
			}
			exec(c, `INSERT INTO gathering_best_votes (gathering_id, photo_id, member_id, created_at) VALUES ($1,$2,$3,$4)`, g.Id, photoID, c.User.ID, nowUTC())
		}
	} else {
		exec(c, `DELETE FROM gathering_best_votes WHERE photo_id=$1 AND member_id=$2`, photoID, c.User.ID)
	}
	return bestOf(c, id)
}

func splitIDs(s *string) []string {
	out := []string{}
	if s == nil {
		return out
	}
	for _, t := range strings.Split(*s, ",") {
		if t != "" {
			out = append(out, t)
		}
	}
	return out
}

func storyBodies(c *Ctx, rows []MGatheringStories) []O {
	ids := []int64{}
	seen := map[int64]bool{}
	add := func(n int64) {
		if !seen[n] {
			seen[n] = true
			ids = append(ids, n)
		}
	}
	for _, r := range rows {
		add(r.MemberId)
		for _, t := range splitIDs(r.TaggedMemberIds) {
			if n, err := strconv.ParseInt(t, 10, 64); err == nil {
				add(n)
			}
		}
	}
	ms := membersByIDs(c, ids)
	out := []O{}
	for _, r := range rows {
		var name, avatar any
		if m := ms[r.MemberId]; m != nil {
			name, avatar = m.Name, nv(m.AvatarUrl)
		}
		tags := []O{}
		for _, t := range splitIDs(r.TaggedMemberIds) {
			n, _ := strconv.ParseInt(t, 10, 64)
			var tn, ti any
			if m := ms[n]; m != nil {
				tn, ti = m.Name, nv(m.InstagramId)
			}
			tags = append(tags, obj("memberId", n, "name", tn, "instagramId", ti))
		}
		out = append(out, obj("id", r.Id, "gatheringId", r.GatheringId, "memberId", r.MemberId, "memberName", name, "memberAvatarUrl", avatar,
			"imageUrl", r.ImageUrl, "caption", nv(r.Caption), "taggedMembers", tags, "createdAt", ldt(r.CreatedAt)))
	}
	return out
}

// deleteStory — DELETE /api/gatherings/stories/{storyId}
func (s *Server) deleteStory(c *Ctx, storyID int64) any {
	st := one[MGatheringStories](c, `SELECT * FROM gathering_stories WHERE id=$1`, storyID)
	if st == nil {
		panic(statusErr(404, "스토리를 찾을 수 없습니다."))
	}
	if st.MemberId != c.User.ID && !isAdmin(c.User) {
		panic(statusErr(403, "본인 스토리만 삭제할 수 있습니다."))
	}
	exec(c, `DELETE FROM gathering_stories WHERE id=$1`, st.Id)
	return noBody(c)
}

func init() {
	register(func(s *Server) {
		s.handle("POST /api/gatherings/{id}/start", authed, func(c *Ctx) any {
			g := mustGathering(c, c.PathLong("id"))
			if g.CreatedBy != c.User.ID && !isAdmin(c.User) {
				panic(statusErr(403, "모임을 만든 사람이나 관리자만 출사를 시작할 수 있습니다."))
			}
			if g.Status == "ONGOING" {
				panic(statusErr(400, "이미 진행 중인 출사입니다."))
			}
			if g.Status != "RECRUITING" && g.Status != "RECRUITMENT_CLOSED" && g.Status != "SCHEDULED" {
				panic(statusErr(400, fmt.Sprintf("현재 상태(%s)에서는 출사를 시작할 수 없습니다.", g.Status)))
			}
			d := &colSet{}
			d.set("status", "ONGOING")
			if g.Status == "RECRUITING" {
				if w := s.applyPlaceWinner(c, g); w != nil {
					d.set("location", w.Label)
					if w.SpotId != nil {
						d.set("spot_id", *w.SpotId)
					}
				}
			}
			sets, args := []string{}, []any{}
			for i, col := range d.cols {
				args = append(args, d.vals[i])
				sets = append(sets, fmt.Sprintf("%s=$%d", col, len(args)))
			}
			args = append(args, g.Id)
			exec(c, fmt.Sprintf(`UPDATE gatherings SET %s WHERE id=$%d`, strings.Join(sets, ", "), len(args)), args...)
			log.Printf("[GATHERING] 출사 시작: id=%d, by=%d", g.Id, c.User.ID)
			s.notifyParticipants(c, g.Id, "GATHERING_STARTED", fmt.Sprintf("'%s' 출사가 시작됐어요. 현장 사진을 올려 주세요.", g.Title))
			return obj("id", g.Id, "status", "ONGOING")
		})

		s.handle("POST /api/gatherings/{id}/end", authed, func(c *Ctx) any {
			g := mustGathering(c, c.PathLong("id"))
			if g.CreatedBy != c.User.ID && !isAdmin(c.User) {
				panic(statusErr(403, "모임을 만든 사람이나 관리자만 출사를 종료할 수 있습니다."))
			}
			if g.Status != "ONGOING" {
				panic(statusErr(400, "진행 중인 출사만 종료할 수 있습니다."))
			}
			exec(c, `UPDATE gatherings SET status='ENDED' WHERE id=$1`, g.Id)
			log.Printf("[GATHERING] 출사 종료: id=%d, by=%d", g.Id, c.User.ID)
			s.notifyParticipants(c, g.Id, "GATHERING_ENDED", fmt.Sprintf("'%s' 출사가 끝났어요. 앨범에서 베스트 포토에 투표해 주세요.", g.Title))
			return obj("id", g.Id, "status", "ENDED")
		})

		s.handle("GET /api/gatherings/best/ranking", public, func(c *Ctx) any {
			year := int64(nowUTC().Year())
			yf := float64(year)
			if v := c.QS("year"); v != "" {
				yf = jsNumberOf(v)
			}
			var month any
			var mf float64
			hasMonth := false
			if v := c.QS("month"); v != "" {
				mf, hasMonth = jsNumberOf(v), true
			}
			if yf != math.Trunc(yf) || math.IsNaN(yf) || yf < 2000 || yf > 2100 {
				panic(statusErr(400, "연도가 올바르지 않습니다."))
			}
			year = int64(yf)
			if hasMonth && (math.IsNaN(mf) || mf != math.Trunc(mf) || mf < 1 || mf > 12) {
				panic(statusErr(400, "월은 1~12 사이여야 합니다."))
			}
			sf := jsNumberOf(c.QS("size"))
			if math.IsNaN(sf) || sf == 0 {
				sf = 12
			}
			size := int(math.Min(math.Max(sf, 1), 50))
			var from, to time.Time
			if hasMonth {
				month = int64(mf)
				from = time.Date(int(year), time.Month(int(mf)), 1, 0, 0, 0, 0, time.UTC)
				to = from.AddDate(0, 1, 0)
			} else {
				from = time.Date(int(year), 1, 1, 0, 0, 0, 0, time.UTC)
				to = from.AddDate(1, 0, 0)
			}
			empty := obj("year", year, "month", month, "items", []O{})
			gs := all[MGatherings](c, `SELECT * FROM gatherings WHERE status='ENDED' AND start_date_time >= $1 AND start_date_time < $2`, from, to)
			if len(gs) == 0 {
				return empty
			}
			gids, gBy := []int64{}, map[int64]*MGatherings{}
			for i := range gs {
				gids = append(gids, gs[i].Id)
				gBy[gs[i].Id] = &gs[i]
			}
			type tv struct{ photo, votes int64 }
			top := []tv{}
			for ph, n := range groupCounts(c, `SELECT photo_id, count(*) FROM gathering_best_votes WHERE gathering_id = ANY($1) GROUP BY photo_id`, gids) {
				top = append(top, tv{ph, n})
			}
			sort.Slice(top, func(i, j int) bool {
				if top[i].votes != top[j].votes {
					return top[i].votes > top[j].votes
				}
				return top[i].photo < top[j].photo
			})
			if len(top) > size {
				top = top[:size]
			}
			if len(top) == 0 {
				return empty
			}
			pids := []int64{}
			for _, t := range top {
				pids = append(pids, t.photo)
			}
			photoBy := map[int64]MGatheringPhotos{}
			postIDs := []int64{}
			for _, p := range all[MGatheringPhotos](c, `SELECT * FROM gathering_photos WHERE id = ANY($1)`, pids) {
				photoBy[p.Id] = p
				postIDs = append(postIDs, p.GatheringPostId)
			}
			postBy := map[int64]MGatheringPosts{}
			if len(postIDs) > 0 {
				for _, p := range all[MGatheringPosts](c, `SELECT * FROM gathering_posts WHERE id = ANY($1)`, postIDs) {
					postBy[p.Id] = p
				}
			}
			items := []O{}
			rank, prev := 0, int64(-1)
			for i, t := range top {
				ph, has := photoBy[t.photo]
				if !has {
					continue
				}
				post, has := postBy[ph.GatheringPostId]
				if !has {
					continue
				}
				g := gBy[post.GatheringId]
				if g == nil {
					continue
				}
				if t.votes != prev {
					rank, prev = i+1, t.votes
				}
				items = append(items, obj("rank", rank, "photoId", ph.Id, "imageUrl", ph.ImageUrl, "caption", nv(ph.Caption), "votes", t.votes,
					"gatheringId", g.Id, "gatheringTitle", g.Title, "gatheringStartDateTime", ldt(g.StartDateTime),
					"memberId", post.MemberId, "memberName", post.MemberName, "memberAvatarUrl", nv(post.MemberAvatarUrl)))
			}
			return obj("year", year, "month", month, "items", items)
		})

		s.handle("GET /api/gatherings/{id}/best", public, func(c *Ctx) any {
			return bestOf(c, c.PathLong("id"))
		})

		s.handle("GET /api/gatherings/stories/mine", authed, func(c *Ctx) any {
			return storyBodies(c, all[MGatheringStories](c, `SELECT * FROM gathering_stories WHERE member_id=$1 ORDER BY created_at DESC, id DESC LIMIT 100`, c.User.ID))
		})

		s.handle("GET /api/gatherings/{id}/stories", public, func(c *Ctx) any {
			g := mustGathering(c, c.PathLong("id"))
			return storyBodies(c, all[MGatheringStories](c, `SELECT * FROM gathering_stories WHERE gathering_id=$1 ORDER BY created_at DESC, id DESC`, g.Id))
		})

		s.handle("POST /api/gatherings/{id}/stories", authed, func(c *Ctx) any {
			g := mustGathering(c, c.PathLong("id"))
			if g.Status != "ONGOING" && g.Status != "ENDED" {
				panic(statusErr(400, "진행 중이거나 끝난 출사에만 스토리를 올릴 수 있습니다."))
			}
			if !isParticipating(c, g.Id, c.User.ID) {
				panic(statusErr(403, "출사 참여자만 스토리를 올릴 수 있습니다."))
			}
			b := c.Body()
			var img string
			if v := jsonString(b["imageUrl"], "imageUrl"); v != nil {
				img = jsTrim(*v)
			}
			if img == "" || !httpURLRe.MatchString(img) || jsLen(img) > 500 {
				panic(statusErr(400, "스토리 이미지 주소가 올바르지 않습니다."))
			}
			var caption any
			if v := stripP(jsonString(b["caption"], "caption")); v != nil {
				caption = jsSlice(*v, 0, 300)
			}
			wanted := []int64{}
			if raw, has := b["taggedMemberIds"]; has && raw != nil {
				arr, isArr := raw.([]any)
				if !isArr {
					panic(statusErr(400, "taggedMemberIds는 목록이어야 합니다."))
				}
				seen := map[int64]bool{}
				for _, x := range arr {
					f := jsNumberOf(x)
					if math.IsNaN(f) || f != math.Trunc(f) || f <= 0 || f > 9007199254740991 {
						continue
					}
					n := int64(f)
					if !seen[n] {
						seen[n] = true
						wanted = append(wanted, n)
					}
				}
				if len(wanted) > 30 {
					wanted = wanted[:30]
				}
			}
			ordered := []string{}
			if len(wanted) > 0 {
				valid := map[int64]bool{}
				for _, m := range col[int64](c, `SELECT member_id FROM gathering_participants WHERE gathering_id=$1 AND status='PARTICIPATING' AND member_id = ANY($2)`, g.Id, wanted) {
					valid[m] = true
				}
				for _, w := range wanted {
					if valid[w] {
						ordered = append(ordered, strconv.FormatInt(w, 10))
					}
				}
			}
			var tags any
			if len(ordered) > 0 {
				tags = jsSlice(strings.Join(ordered, ","), 0, 500)
			}
			id := insertID(c, `INSERT INTO gathering_stories (gathering_id, member_id, image_url, caption, tagged_member_ids, created_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
				g.Id, c.User.ID, img, caption, tags, nowUTC())
			log.Printf("[GATHERING] 스토리 등록: gathering=%d, member=%d, tags=%d", g.Id, c.User.ID, len(ordered))
			for _, t := range ordered {
				if t != strconv.FormatInt(c.User.ID, 10) {
					n, _ := strconv.ParseInt(t, 10, 64)
					s.notifySafe(c, n, g.Id, "STORY_TAG", fmt.Sprintf("'%s' 스토리에 태그됐어요.", g.Title), nil)
				}
			}
			return storyBodies(c, all[MGatheringStories](c, `SELECT * FROM gathering_stories WHERE id=$1`, id))[0]
		})

		s.handle("GET /api/gatherings/my/history", authed, func(c *Ctx) any {
			me := c.User.ID
			gids := col[int64](c, `SELECT gathering_id FROM gathering_participants WHERE member_id=$1 AND status='PARTICIPATING'`, me)
			gs := []MGatherings{}
			if len(gids) > 0 {
				gs = all[MGatherings](c, `SELECT * FROM gatherings WHERE id = ANY($1) AND status IN ('ONGOING','ENDED') ORDER BY start_date_time DESC, id DESC`, gids)
			}
			ids := []int64{}
			for _, g := range gs {
				ids = append(ids, g.Id)
			}
			storyCount := count(c, `SELECT count(*) FROM gathering_stories WHERE member_id=$1`, me)
			postCounts := map[int64]int64{}
			photosBy := map[int64]int64{}
			partCount := map[int64]int64{}
			companions := map[string]map[int64]bool{}
			years := []string{}
			if len(ids) > 0 {
				type pr struct {
					Id          int64 `db:"id"`
					GatheringId int64 `db:"gathering_id"`
				}
				myPosts := all[pr](c, `SELECT id, gathering_id FROM gathering_posts WHERE gathering_id = ANY($1) AND member_id=$2`, ids, me)
				pids := []int64{}
				for _, p := range myPosts {
					postCounts[p.GatheringId]++
					pids = append(pids, p.Id)
				}
				if len(pids) > 0 {
					pc := groupCounts(c, `SELECT gathering_post_id, count(*) FROM gathering_photos WHERE gathering_post_id = ANY($1) GROUP BY gathering_post_id`, pids)
					for _, p := range myPosts {
						photosBy[p.GatheringId] += pc[p.Id]
					}
				}
				yearOf := map[int64]string{}
				for _, g := range gs {
					yearOf[g.Id] = strconv.Itoa(g.StartDateTime.UTC().Year())
				}
				type tp struct {
					GatheringId int64 `db:"gathering_id"`
					MemberId    int64 `db:"member_id"`
				}
				for _, t := range all[tp](c, `SELECT gathering_id, member_id FROM gathering_participants WHERE gathering_id = ANY($1) AND status='PARTICIPATING' ORDER BY id`, ids) {
					partCount[t.GatheringId]++
					if t.MemberId == me {
						continue
					}
					y := yearOf[t.GatheringId]
					if companions[y] == nil {
						companions[y] = map[int64]bool{}
						years = append(years, y)
					}
					companions[y][t.MemberId] = true
				}
			}
			// JS 객체 키 순서: 정수 키는 오름차순
			sort.Slice(years, func(i, j int) bool { return years[i] < years[j] })
			byYear := O{}
			for _, y := range years {
				byYear = append(byYear, KV{y, len(companions[y])})
			}
			items := []O{}
			for _, g := range gs {
				items = append(items, obj("id", g.Id, "title", g.Title, "location", g.Location, "status", g.Status, "startDateTime", ldt(g.StartDateTime),
					"thumbnailUrl", nv(g.ThumbnailUrl), "myPostCount", postCounts[g.Id], "myPhotoCount", photosBy[g.Id], "participantCount", partCount[g.Id]))
			}
			return obj("count", len(gs), "storyCount", storyCount, "companionCountByYear", byYear, "items", items)
		})
	})
}
