package api

// 모임 피드·앨범·인스타 공유 — TS gathering-post.controller.ts

import (
	"fmt"
	"log"
	"strings"
)

var shareTemplates = map[string]bool{"PHOTO_ONLY": true, "PHOTO_PARTICIPANTS": true, "PHOTO_TEXT": true}

func commentBody(cm *MGatheringPostComments) O {
	return obj("id", cm.Id, "gatheringPostId", cm.GatheringPostId, "memberId", cm.MemberId, "memberName", cm.MemberName,
		"memberAvatarUrl", nv(cm.MemberAvatarUrl), "content", cm.Content, "createdAt", ldt(cm.CreatedAt))
}

func postBody(p *MGatheringPosts, photos []MGatheringPhotos, likeCount int, comments []MGatheringPostComments, likedByMe bool) O {
	ph, cs := []O{}, []O{}
	for _, x := range photos {
		ph = append(ph, obj("id", x.Id, "imageUrl", x.ImageUrl, "caption", nv(x.Caption), "sortOrder", x.SortOrder))
	}
	for i := range comments {
		cs = append(cs, commentBody(&comments[i]))
	}
	return obj("id", p.Id, "gatheringId", p.GatheringId, "memberId", p.MemberId, "memberName", p.MemberName, "memberAvatarUrl", nv(p.MemberAvatarUrl),
		"content", nv(p.Content), "hashtags", nv(p.Hashtags), "wantsFeedback", p.WantsFeedback != nil && *p.WantsFeedback,
		"photos", ph, "likeCount", likeCount, "commentCount", len(comments), "comments", cs, "likedByMe", likedByMe, "createdAt", ldt(p.CreatedAt))
}

func mustGathering(c *Ctx, id int64) *MGatherings {
	g := gatheringByID(c, id)
	if g == nil {
		panic(statusErr(404, "모임을 찾을 수 없습니다."))
	}
	return g
}

// requireParticipating — 모임을 만든 사람은 참여 신청이 없어도 된다(2026-12-04)
func requireParticipating(c *Ctx, gid, member int64, missing, notConfirmed string) {
	if g := gatheringByID(c, gid); g != nil && g.CreatedBy == member {
		return
	}
	st, has := val[string](c, `SELECT status FROM gathering_participants WHERE gathering_id=$1 AND member_id=$2 ORDER BY id LIMIT 1`, gid, member)
	if !has {
		panic(statusErr(403, missing))
	}
	if st != "PARTICIPATING" {
		panic(statusErr(403, notConfirmed))
	}
}

const (
	msgOnlyParticipant = "모임 참여자만 이 기능을 사용할 수 있습니다."
	msgOnlyConfirmed   = "참여 확정된 회원만 이 기능을 사용할 수 있습니다."
)

func requireFeedAction(c *Ctx, gid, member int64) {
	g := mustGathering(c, gid)
	if g.Status != "ONGOING" && g.Status != "ENDED" {
		panic(statusErr(400, "진행 중이거나 종료된 모임에서만 좋아요/댓글을 사용할 수 있습니다."))
	}
	requireParticipating(c, g.Id, member, msgOnlyParticipant, msgOnlyConfirmed)
}

func mustPost(c *Ctx, id int64) *MGatheringPosts {
	p := one[MGatheringPosts](c, `SELECT * FROM gathering_posts WHERE id=$1`, id)
	if p == nil {
		panic(statusErr(404, "게시물을 찾을 수 없습니다."))
	}
	return p
}

func (s *Server) deletePost(c *Ctx, postID int64) any {
	p := one[MGatheringPosts](c, `SELECT * FROM gathering_posts WHERE id=$1 AND member_id=$2`, postID, c.User.ID)
	if p == nil {
		panic(statusErr(403, "게시물을 찾을 수 없거나 삭제 권한이 없습니다."))
	}
	c.Tx(func() {
		exec(c, `DELETE FROM gathering_post_likes WHERE gathering_post_id=$1`, p.Id)
		exec(c, `DELETE FROM gathering_post_comments WHERE gathering_post_id=$1`, p.Id)
		exec(c, `DELETE FROM gathering_photos WHERE gathering_post_id=$1`, p.Id)
		exec(c, `DELETE FROM gathering_posts WHERE id=$1`, p.Id)
	})
	log.Printf("[GATHERING_POST] 게시물 삭제: postId=%d, deletedBy=%d", postID, c.User.ID)
	return noBody(c)
}

func (s *Server) likePost(c *Ctx, postID int64) any {
	p := mustPost(c, postID)
	requireFeedAction(c, p.GatheringId, c.User.ID)
	if count(c, `SELECT count(*) FROM gathering_post_likes WHERE gathering_post_id=$1 AND member_id=$2`, p.Id, c.User.ID) > 0 {
		panic(statusErr(409, "이미 좋아요를 눌렀습니다."))
	}
	exec(c, `INSERT INTO gathering_post_likes (gathering_post_id, member_id, created_at) VALUES ($1,$2,$3)`, p.Id, c.User.ID, nowUTC())
	if p.MemberId != c.User.ID {
		s.notifySafe(c, p.MemberId, p.GatheringId, "NEW_LIKE", "회원님의 게시물에 좋아요를 받았습니다.", &p.Id)
	}
	c.Status(200)
	return nil
}

func (s *Server) unlikePost(c *Ctx, postID int64) any {
	p := mustPost(c, postID)
	requireFeedAction(c, p.GatheringId, c.User.ID)
	if exec(c, `DELETE FROM gathering_post_likes WHERE gathering_post_id=$1 AND member_id=$2`, p.Id, c.User.ID) == 0 {
		panic(statusErr(404, "좋아요 기록이 없습니다."))
	}
	return nil
}

func (s *Server) commentPost(c *Ctx, postID int64) any {
	content := jsonString(c.Body()["content"], "content")
	if isBlankP(content) {
		panic(statusErr(400, "댓글 내용을 입력해주세요."))
	}
	p := mustPost(c, postID)
	requireFeedAction(c, p.GatheringId, c.User.ID)
	m := getMemberByID(c, c.User.ID)
	if m == nil {
		panic(statusErr(404, "사용자를 찾을 수 없습니다."))
	}
	id := insertID(c, `INSERT INTO gathering_post_comments (gathering_post_id, member_id, member_name, member_avatar_url, content, created_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
		p.Id, c.User.ID, m.Name, nv(m.AvatarUrl), cleanTags(*content), nowUTC())
	if p.MemberId != c.User.ID {
		s.notifySafe(c, p.MemberId, p.GatheringId, "NEW_COMMENT", "회원님의 게시물에 댓글이 달렸습니다.", &p.Id)
	}
	return commentBody(one[MGatheringPostComments](c, `SELECT * FROM gathering_post_comments WHERE id=$1`, id))
}

func init() {
	register(func(s *Server) {
		s.handle("GET /api/gatherings/{gatheringId}/posts", public, func(c *Ctx) any {
			gid := c.PathLong("gatheringId")
			page := intParam(c, "page", 0)
			size := intParam(c, "size", 20)
			if size > 50 {
				size = 50
			}
			skip, take := pageRequest(page, size)
			g := mustGathering(c, gid)
			if g.Status != "ONGOING" && g.Status != "ENDED" {
				panic(statusErr(400, "진행 중이거나 종료된 모임의 피드만 조회할 수 있습니다."))
			}
			posts := all[MGatheringPosts](c, `SELECT * FROM gathering_posts WHERE gathering_id=$1 ORDER BY created_at DESC, id DESC OFFSET $2 LIMIT $3`, g.Id, skip, take)
			total := count(c, `SELECT count(*) FROM gathering_posts WHERE gathering_id=$1`, g.Id)
			ids := []int64{}
			for _, p := range posts {
				ids = append(ids, p.Id)
			}
			photos := map[int64][]MGatheringPhotos{}
			likes := map[int64][]int64{}
			comments := map[int64][]MGatheringPostComments{}
			if len(ids) > 0 {
				for _, x := range all[MGatheringPhotos](c, `SELECT * FROM gathering_photos WHERE gathering_post_id = ANY($1) ORDER BY sort_order ASC, id ASC`, ids) {
					photos[x.GatheringPostId] = append(photos[x.GatheringPostId], x)
				}
				for _, l := range all[MGatheringPostLikes](c, `SELECT * FROM gathering_post_likes WHERE gathering_post_id = ANY($1)`, ids) {
					likes[l.GatheringPostId] = append(likes[l.GatheringPostId], l.MemberId)
				}
				for _, x := range all[MGatheringPostComments](c, `SELECT * FROM gathering_post_comments WHERE gathering_post_id = ANY($1) ORDER BY created_at ASC, id ASC`, ids) {
					comments[x.GatheringPostId] = append(comments[x.GatheringPostId], x)
				}
			}
			content := []O{}
			for i := range posts {
				p := &posts[i]
				mine := false
				if c.User != nil {
					for _, m := range likes[p.Id] {
						if m == c.User.ID {
							mine = true
						}
					}
				}
				content = append(content, postBody(p, photos[p.Id], len(likes[p.Id]), comments[p.Id], mine))
			}
			return springPage(content, page, size, total)
		})

		s.handle("GET /api/gatherings/{gatheringId}/album", public, func(c *Ctx) any {
			g := mustGathering(c, c.PathLong("gatheringId"))
			if g.Status != "ENDED" {
				panic(statusErr(400, "종료된 모임의 앨범만 조회할 수 있습니다."))
			}
			postIDs := col[int64](c, `SELECT id FROM gathering_posts WHERE gathering_id=$1`, g.Id)
			photos := []MGatheringPhotos{}
			if len(postIDs) > 0 {
				photos = all[MGatheringPhotos](c, `SELECT * FROM gathering_photos WHERE gathering_post_id = ANY($1) ORDER BY created_at ASC, id ASC`, postIDs)
			}
			list := []O{}
			for _, p := range photos {
				list = append(list, obj("imageUrl", p.ImageUrl, "caption", nv(p.Caption), "postId", p.GatheringPostId, "createdAt", ldt(p.CreatedAt)))
			}
			return obj("gatheringId", g.Id, "title", g.Title, "photoCount", len(photos), "postCount", len(postIDs),
				"participantCount", participatingCount(c, g.Id), "photos", list)
		})

		s.handle("POST /api/gatherings/{gatheringId}/posts", authed, func(c *Ctx) any {
			gid := c.PathLong("gatheringId")
			b := c.Body()
			content := jsonString(b["content"], "content")
			hashtags := jsonString(b["hashtags"], "hashtags")
			wants := jsonBool(b["wantsFeedback"], "wantsFeedback")
			type item struct {
				url, caption *string
				sort         *int64
			}
			items := []item{}
			if raw, has := b["photos"]; has && raw != nil {
				arr, isArr := raw.([]any)
				if !isArr {
					panic(fmt.Errorf("Cannot deserialize photos"))
				}
				for _, x := range arr {
					o, _ := x.(map[string]any)
					items = append(items, item{jsonString(o["imageUrl"], "imageUrl"), jsonString(o["caption"], "caption"), jsonInt(o["sortOrder"], "sortOrder")})
				}
			}
			g := mustGathering(c, gid)
			if g.Status != "ONGOING" {
				panic(statusErr(400, "진행 중인 모임에만 게시물을 올릴 수 있습니다."))
			}
			requireParticipating(c, g.Id, c.User.ID, "모임 참여자만 게시물을 올릴 수 있습니다.", "참여 확정된 회원만 게시물을 올릴 수 있습니다.")
			if isBlankP(content) && len(items) == 0 {
				panic(statusErr(400, "내용 또는 사진 중 하나 이상을 입력해야 합니다."))
			}
			m := getMemberByID(c, c.User.ID)
			if m == nil {
				panic(statusErr(404, "사용자를 찾을 수 없습니다."))
			}
			var postID int64
			var wf any
			if wants != nil && *wants {
				wf = true
			}
			c.Tx(func() {
				postID = insertID(c, `INSERT INTO gathering_posts (gathering_id, member_id, member_name, member_avatar_url, content, hashtags, wants_feedback, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
					g.Id, c.User.ID, m.Name, nv(m.AvatarUrl), sanitizeP(content), sanitizeP(hashtags), wf, nowUTC())
				for _, it := range items {
					if isBlankP(it.url) {
						continue
					}
					var so int64
					if it.sort != nil {
						so = *it.sort
					}
					exec(c, `INSERT INTO gathering_photos (gathering_post_id, image_url, caption, sort_order, created_at) VALUES ($1,$2,$3,$4,$5)`,
						postID, cleanTags(*it.url), sanitizeP(it.caption), so, nowUTC())
				}
			})
			log.Printf("[GATHERING_POST] 게시물 작성: gatheringId=%d, postId=%d, memberId=%d", gid, postID, c.User.ID)
			for _, p := range participantsByStatus(c, g.Id, "PARTICIPATING") {
				if p.MemberId == c.User.ID {
					continue
				}
				s.notifySafe(c, p.MemberId, g.Id, "NEW_POST", fmt.Sprintf("'%s'에 새 사진이 올라왔습니다.", g.Title), &postID)
			}
			post := one[MGatheringPosts](c, `SELECT * FROM gathering_posts WHERE id=$1`, postID)
			photos := all[MGatheringPhotos](c, `SELECT * FROM gathering_photos WHERE gathering_post_id=$1 ORDER BY id ASC`, postID)
			return postBody(post, photos, 0, nil, false)
		})

		s.handle("GET /api/gatherings/{id}/instagram-candidates", authed, func(c *Ctx) any {
			g := mustGathering(c, c.PathLong("id"))
			requireParticipating(c, g.Id, c.User.ID, msgOnlyParticipant, msgOnlyConfirmed)
			others := []int64{}
			for _, m := range col[int64](c, `SELECT member_id FROM gathering_participants WHERE gathering_id=$1 AND status='PARTICIPATING'`, g.Id) {
				if m != c.User.ID {
					others = append(others, m)
				}
			}
			out := []O{}
			if len(others) == 0 {
				return out
			}
			for _, m := range all[MMembers](c, `SELECT * FROM members WHERE id = ANY($1) ORDER BY id ASC`, others) {
				if m.InstagramId == nil || jsTrim(*m.InstagramId) == "" {
					continue
				}
				out = append(out, obj("memberId", m.Id, "name", m.Name, "avatarUrl", nv(m.AvatarUrl), "instagramId", *m.InstagramId))
			}
			return out
		})

		s.handle("POST /api/gatherings/{id}/instagram-share", authed, func(c *Ctx) any {
			c.Status(200)
			id := c.PathLong("id")
			b := c.Body()
			postID := jsonLong(b["gatheringPostId"], "gatheringPostId")
			tmpl := jsonString(b["template"], "template")
			caption := jsonString(b["captionText"], "captionText")
			tagged := []string{}
			if raw, has := b["taggedMemberIds"]; has && raw != nil {
				arr, isArr := raw.([]any)
				if !isArr {
					panic(fmt.Errorf("Cannot deserialize taggedMemberIds"))
				}
				for _, x := range arr {
					n := jsonLong(x, "taggedMemberIds")
					if n == nil {
						tagged = append(tagged, "null")
					} else {
						tagged = append(tagged, fmt.Sprint(*n))
					}
				}
			}
			g := mustGathering(c, id)
			requireParticipating(c, g.Id, c.User.ID, msgOnlyParticipant, msgOnlyConfirmed)
			if tmpl == nil || !shareTemplates[*tmpl] {
				panic(statusErr(400, "유효하지 않은 템플릿입니다. PHOTO_ONLY, PHOTO_PARTICIPANTS, PHOTO_TEXT 중 하나를 사용하세요."))
			}
			var tags any
			if len(tagged) > 0 {
				tags = strings.Join(tagged, ",")
			}
			at := nowUTC()
			sid := insertID(c, `INSERT INTO instagram_story_shares (gathering_id, member_id, gathering_post_id, template, caption_text, tagged_member_ids, shared_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
				g.Id, c.User.ID, nv(postID), *tmpl, sanitizeP(caption), tags, at)
			log.Printf("[INSTAGRAM_SHARE] gatheringId=%d, memberId=%d, template=%s, taggedCount=%d", id, c.User.ID, *tmpl, len(tagged))
			return obj("id", sid, "sharedAt", ldt(at))
		})

		// Go mux는 겹치는 패턴을 거절한다 — posts/{id}·stories/{id}·{id}/participation 등은 여기서 나눈다
		s.handle("DELETE /api/gatherings/{a}/{b}", public, func(c *Ctx) any {
			a, b := c.Path("a"), c.Path("b")
			switch {
			case a == "posts":
				needUser(c)
				c.R.SetPathValue("postId", b)
				return s.deletePost(c, c.PathLong("postId"))
			case a == "stories":
				needUser(c)
				c.R.SetPathValue("storyId", b)
				return s.deleteStory(c, c.PathLong("storyId"))
			case b == "participation":
				needUser(c)
				c.R.SetPathValue("id", a)
				return s.cancelParticipation(c)
			}
			s.fallback(c.W, c.R)
			return streamed{}
		})
		for _, method := range []string{"POST", "DELETE"} {
			method := method
			s.handle(method+" /api/gatherings/{a}/{b}/{c}", public, func(c *Ctx) any {
				a, b, x := c.Path("a"), c.Path("b"), c.Path("c")
				switch {
				case a == "posts" && x == "like":
					needUser(c)
					c.R.SetPathValue("postId", b)
					if method == "POST" {
						return s.likePost(c, c.PathLong("postId"))
					}
					return s.unlikePost(c, c.PathLong("postId"))
				case a == "posts" && x == "comments" && method == "POST":
					needUser(c)
					c.R.SetPathValue("postId", b)
					return s.commentPost(c, c.PathLong("postId"))
				case b == "best":
					needUser(c)
					c.R.SetPathValue("id", a)
					c.R.SetPathValue("photoId", x)
					return s.voteBest(c, method == "POST")
				}
				s.fallback(c.W, c.R)
				return streamed{}
			})
		}
	})
}
