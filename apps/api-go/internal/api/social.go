package api

// 댓글·팔로우·차단·신고(TS comment/·follow/·block/·report/)

import (
	"fmt"
	"log"
	"strings"
)

func commentResponse(cm *MComments) O {
	return obj("id", cm.Id, "photoId", cm.PhotoId, "memberId", cm.MemberId, "memberName", cm.MemberName, "memberAvatarUrl", nv(cm.MemberAvatarUrl),
		"content", cm.Content, "parentId", nv(cm.ParentId), "createdAt", ldt(cm.CreatedAt), "replies", []O{})
}

var validReasons = map[string]bool{"COPYRIGHT": true, "INAPPROPRIATE": true, "PRIVACY": true, "SPAM": true, "OTHER": true}

func reportResponse(r *MReports) O {
	return obj("id", r.Id, "photoId", r.PhotoId, "reason", r.Reason, "detail", nv(r.Detail), "evidenceUrl", nv(r.EvidenceUrl), "status", r.Status,
		"resolutionNote", nv(r.ResolutionNote), "reporterSeen", r.ReporterSeen, "createdAt", ldt(r.CreatedAt), "resolvedAt", ldtP(r.ResolvedAt))
}

func validReason(b map[string]any) string {
	reason := strField(b, "reason")
	if reason == nil || !validReasons[strings.ToUpper(*reason)] {
		panic(statusErr(400, "reason 은 COPYRIGHT / INAPPROPRIATE / PRIVACY / SPAM / OTHER 중 하나여야 합니다."))
	}
	r := strings.ToUpper(*reason)
	if r == "OTHER" && isBlankP(strField(b, "detail")) {
		panic(statusErr(400, "reason 이 OTHER 일 때는 detail 을 반드시 입력해야 합니다."))
	}
	return r
}

func reportRate(c *Ctx, memberID int64) {
	if !c.S.shared.allow(c.ctx, fmt.Sprintf("report:%d", memberID), 5, 600) {
		panic(statusErr(429, "너무 많은 신고를 제출했습니다. 10분 후에 다시 시도해주세요."))
	}
}

func adminReports(c *Ctx, rows []MReports) []O {
	photoIDs, memberIDs, commentIDs := []int64{}, []int64{}, []int64{}
	for _, r := range rows {
		photoIDs = append(photoIDs, r.PhotoId)
		memberIDs = append(memberIDs, r.ReporterId)
		if r.CommentId != nil {
			commentIDs = append(commentIDs, *r.CommentId)
		}
	}
	photos := map[int64]*MPhotos{}
	for _, ph := range all[MPhotos](c, `SELECT * FROM photos WHERE id = ANY($1)`, photoIDs) {
		x := ph
		photos[x.Id] = &x
	}
	members := membersByIDs(c, memberIDs)
	comments := map[int64]*MComments{}
	for _, cm := range all[MComments](c, `SELECT * FROM comments WHERE id = ANY($1)`, commentIDs) {
		x := cm
		comments[x.Id] = &x
	}
	out := []O{}
	for _, r := range rows {
		ph, m := photos[r.PhotoId], members[r.ReporterId]
		photo := obj("id", r.PhotoId, "title", "(사진 없음)", "thumbnailUrl", nil)
		if ph != nil {
			photo = obj("id", ph.Id, "title", ph.Title, "thumbnailUrl", nv(ph.ThumbnailUrl))
		}
		name, email := "(알 수 없음)", ""
		if m != nil {
			name, email = m.Name, m.Email
		}
		var cc, ca any
		if r.CommentId != nil {
			if cm := comments[*r.CommentId]; cm != nil {
				cc, ca = cm.Content, cm.MemberName
			}
		}
		out = append(out, obj("id", r.Id, "photo", photo, "reason", r.Reason, "detail", nv(r.Detail), "evidenceUrl", nv(r.EvidenceUrl),
			"reporterName", name, "reporterEmail", email, "reportedAt", ldt(r.CreatedAt), "status", r.Status, "resolutionNote", nv(r.ResolutionNote),
			"commentId", nv(r.CommentId), "commentContent", cc, "commentAuthorName", ca))
	}
	return out
}

func membersInOrder(c *Ctx, ids []int64) []O {
	byID := membersByIDs(c, ids)
	out := []O{}
	for _, id := range ids {
		if m := byID[id]; m != nil {
			out = append(out, withoutContact(memberResponse(m)))
		}
	}
	return out
}

func requireSelfFollow(c *Ctx, followerID int64) {
	if c.User.ID != followerID && !isAdmin(c.User) {
		panic(statusErr(403, "본인 계정으로만 할 수 있습니다."))
	}
}

func isFollowing(c *Ctx, f, t int64) bool {
	return count(c, `SELECT count(*) FROM follows WHERE follower_id=$1 AND following_id=$2`, f, t) > 0
}

func init() {
	register(func(s *Server) {
		// ── 댓글 ──
		s.handle("GET /api/photos/{photoId}/comments", public, func(c *Ctx) any {
			photoID := c.PathLong("photoId")
			rows := all[MComments](c, `SELECT * FROM comments WHERE photo_id=$1 ORDER BY created_at ASC, id ASC`, photoID)
			top := map[int64]O{}
			order := []int64{}
			for i := range rows {
				if rows[i].ParentId == nil {
					top[rows[i].Id] = commentResponse(&rows[i])
					order = append(order, rows[i].Id)
				}
			}
			for i := range rows {
				if pid := rows[i].ParentId; pid != nil {
					if t, has := top[*pid]; has {
						t.Set("replies", append(t.Get("replies").([]O), commentResponse(&rows[i])))
						top[*pid] = t
					}
				}
			}
			out := make([]O, 0, len(order))
			for _, id := range order {
				out = append(out, top[id])
			}
			return ok(out)
		})

		s.handle("POST /api/photos/{photoId}/comments", authed, func(c *Ctx) any {
			c.Status(200)
			photoID := c.PathLong("photoId")
			b := c.Body()
			content := strField(b, "content")
			if isBlankP(content) {
				panic(badInput("댓글 내용을 입력해주세요."))
			}
			if jsLen(*content) > 500 {
				panic(badInput("댓글은 500자 이하로 작성해주세요."))
			}
			parentID := jsonLong(b["parentId"], "parentId")
			if parentID != nil {
				parent := one[MComments](c, `SELECT * FROM comments WHERE id=$1`, *parentID)
				if parent == nil || parent.PhotoId != photoID {
					panic(badInput("답글을 달 댓글을 찾을 수 없습니다."))
				}
			}
			author := getMemberByID(c, c.User.ID)
			if author == nil {
				panic(badInput("회원을 찾을 수 없습니다."))
			}
			id := insertID(c, `INSERT INTO comments (photo_id, member_id, member_name, member_avatar_url, content, parent_id, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
				photoID, author.Id, author.Name, author.AvatarUrl, jsTrim(*content), parentID, nowUTC())
			return ok(commentResponse(one[MComments](c, `SELECT * FROM comments WHERE id=$1`, id)))
		})

		s.handle("DELETE /api/comments/{id}", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			cm := one[MComments](c, `SELECT * FROM comments WHERE id=$1`, id)
			if cm == nil {
				panic(badInput("댓글을 찾을 수 없습니다."))
			}
			if !isAdmin(c.User) && cm.MemberId != c.User.ID {
				panic(badInput("본인의 댓글만 삭제할 수 있습니다."))
			}
			c.Tx(func() {
				exec(c, `DELETE FROM comments WHERE parent_id=$1`, id)
				exec(c, `DELETE FROM comments WHERE id=$1`, id)
			})
			return ok()
		})

		// ── 팔로우 ──
		s.handle("POST /api/follows", authed, func(c *Ctx) any {
			c.Status(200)
			f, t := c.RequiredLong("followerId"), c.RequiredLong("followingId")
			requireSelfFollow(c, f)
			if f == t {
				panic(badInput("자기 자신을 팔로우할 수 없습니다."))
			}
			if isFollowing(c, f, t) {
				panic(badInput("이미 팔로우 중입니다."))
			}
			exec(c, `INSERT INTO follows (follower_id, following_id, created_at) VALUES ($1,$2,$3)`, f, t, nowUTC())
			return ok()
		})
		s.handle("DELETE /api/follows", authed, func(c *Ctx) any {
			f, t := c.RequiredLong("followerId"), c.RequiredLong("followingId")
			requireSelfFollow(c, f)
			exec(c, `DELETE FROM follows WHERE follower_id=$1 AND following_id=$2`, f, t)
			return ok()
		})
		s.handle("GET /api/follows/check", authed, func(c *Ctx) any {
			return ok(obj("following", isFollowing(c, c.RequiredLong("followerId"), c.RequiredLong("followingId"))))
		})
		s.handle("GET /api/follows/count", authed, func(c *Ctx) any {
			id := c.RequiredLong("memberId")
			return ok(obj("followerCount", count(c, `SELECT count(*) FROM follows WHERE following_id=$1`, id),
				"followingCount", count(c, `SELECT count(*) FROM follows WHERE follower_id=$1`, id)))
		})
		s.handle("GET /api/follows/followers", authed, func(c *Ctx) any {
			return ok(membersInOrder(c, col[int64](c, `SELECT follower_id FROM follows WHERE following_id=$1 ORDER BY id ASC`, c.RequiredLong("memberId"))))
		})
		s.handle("GET /api/follows/following", authed, func(c *Ctx) any {
			return ok(membersInOrder(c, col[int64](c, `SELECT following_id FROM follows WHERE follower_id=$1 ORDER BY id ASC`, c.RequiredLong("memberId"))))
		})

		// ── 차단 ──
		s.handle("GET /api/blocks", authed, func(c *Ctx) any {
			blocks := all[MMemberBlocks](c, `SELECT * FROM member_blocks WHERE blocker_id=$1 ORDER BY created_at DESC, id DESC`, c.User.ID)
			ids := []int64{}
			for _, b := range blocks {
				ids = append(ids, b.BlockedId)
			}
			byID := membersByIDs(c, ids)
			out := []O{}
			for _, b := range blocks {
				m := byID[b.BlockedId]
				if m != nil {
					out = append(out, obj("memberId", b.BlockedId, "name", m.Name, "profileName", nv(m.ProfileName), "avatarUrl", nv(m.AvatarUrl), "blockedAt", ldt(b.CreatedAt)))
				} else {
					out = append(out, obj("memberId", b.BlockedId, "name", "(탈퇴한 회원)", "profileName", nil, "avatarUrl", nil, "blockedAt", ldt(b.CreatedAt)))
				}
			}
			return ok(out)
		})
		s.handle("POST /api/blocks/{memberId}", authed, func(c *Ctx) any {
			c.Status(200)
			id := c.PathLong("memberId")
			if c.User.ID == id {
				panic(statusErr(400, "자기 자신은 차단할 수 없습니다."))
			}
			if getMemberByID(c, id) == nil {
				panic(statusErr(404, "회원을 찾을 수 없습니다."))
			}
			if count(c, `SELECT count(*) FROM member_blocks WHERE blocker_id=$1 AND blocked_id=$2`, c.User.ID, id) == 0 {
				exec(c, `INSERT INTO member_blocks (blocker_id, blocked_id, created_at) VALUES ($1,$2,$3)`, c.User.ID, id, nowUTC())
				log.Printf("[ADMIN] 사용자 차단 — blockerId=%d blockedId=%d", c.User.ID, id)
			}
			return ok()
		})
		s.handle("DELETE /api/blocks/{memberId}", authed, func(c *Ctx) any {
			exec(c, `DELETE FROM member_blocks WHERE blocker_id=$1 AND blocked_id=$2`, c.User.ID, c.PathLong("memberId"))
			return ok()
		})

		// ── 신고(래퍼 없는 JSON) ──
		s.handle("POST /api/photos/{photoId}/report", authed, func(c *Ctx) any {
			photoID := c.PathLong("photoId")
			b := c.Body()
			reason := validReason(b)
			if count(c, `SELECT count(*) FROM photos WHERE id=$1`, photoID) == 0 {
				panic(statusErr(404, "사진을 찾을 수 없습니다."))
			}
			reportRate(c, c.User.ID)
			id := insertID(c, `INSERT INTO reports (photo_id, reporter_id, reason, detail, evidence_url, status, reporter_seen, created_at) VALUES ($1,$2,$3,$4,$5,'PENDING',false,$6) RETURNING id`,
				photoID, c.User.ID, reason, strField(b, "detail"), strField(b, "evidenceUrl"), nowUTC())
			log.Printf("[ADMIN] 신고 접수 — reportId=%d photoId=%d reporterId=%d reason=%s", id, photoID, c.User.ID, reason)
			return reportResponse(one[MReports](c, `SELECT * FROM reports WHERE id=$1`, id))
		})
		s.handle("POST /api/comments/{commentId}/report", authed, func(c *Ctx) any {
			commentID := c.PathLong("commentId")
			b := c.Body()
			reason := validReason(b)
			cm := one[MComments](c, `SELECT * FROM comments WHERE id=$1`, commentID)
			if cm == nil {
				panic(statusErr(404, "댓글을 찾을 수 없습니다."))
			}
			if cm.MemberId == c.User.ID {
				panic(statusErr(400, "본인 댓글은 신고할 수 없습니다."))
			}
			reportRate(c, c.User.ID)
			id := insertID(c, `INSERT INTO reports (photo_id, comment_id, reporter_id, reason, detail, status, reporter_seen, created_at) VALUES ($1,$2,$3,$4,$5,'PENDING',false,$6) RETURNING id`,
				cm.PhotoId, cm.Id, c.User.ID, reason, strField(b, "detail"), nowUTC())
			log.Printf("[ADMIN] 댓글 신고 접수 — reportId=%d commentId=%d reporterId=%d reason=%s", id, commentID, c.User.ID, reason)
			return reportResponse(one[MReports](c, `SELECT * FROM reports WHERE id=$1`, id))
		})
		s.handle("GET /api/photos/reports/mine", authed, func(c *Ctx) any {
			rows := all[MReports](c, `SELECT * FROM reports WHERE reporter_id=$1 ORDER BY created_at DESC, id DESC`, c.User.ID)
			out := []O{}
			for i := range rows {
				out = append(out, reportResponse(&rows[i]))
			}
			return out
		})
		s.handle("GET /api/photos/reports/mine/unread-count", authed, func(c *Ctx) any {
			return obj("count", count(c, `SELECT count(*) FROM reports WHERE reporter_id=$1 AND status<>'PENDING' AND reporter_seen=false`, c.User.ID))
		})
		s.handle("PUT /api/photos/reports/mine/{id}/seen", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			if exec(c, `UPDATE reports SET reporter_seen=true WHERE id=$1 AND reporter_id=$2`, id, c.User.ID) == 0 {
				panic(statusErr(404, "신고를 찾을 수 없습니다."))
			}
			return obj("message", "확인 처리되었습니다.")
		})
		s.handle("GET /api/admin/reports", admin, func(c *Ctx) any {
			page, size := c.OptionalInt("page", 0), c.OptionalInt("size", 20)
			skip, take := pageRequest(page, size)
			st := c.QS("status")
			where, args := "", []any{}
			if jsTrim(st) != "" && strings.ToUpper(st) != "ALL" {
				where, args = "WHERE status=$1", []any{strings.ToUpper(st)}
			}
			n := len(args)
			rows := all[MReports](c, fmt.Sprintf(`SELECT * FROM reports %s ORDER BY created_at DESC, id DESC OFFSET $%d LIMIT $%d`, where, n+1, n+2), append(args, skip, take)...)
			total := count(c, `SELECT count(*) FROM reports `+where, args...)
			return springPage(adminReports(c, rows), page, size, total)
		})
		s.handle("PUT /api/admin/reports/{id}", admin, func(c *Ctx) any {
			id := c.PathLong("id")
			b := c.Body()
			if count(c, `SELECT count(*) FROM reports WHERE id=$1`, id) == 0 {
				panic(statusErr(404, "신고를 찾을 수 없습니다."))
			}
			st := strField(b, "status")
			if st == nil || (*st != "RESOLVED" && *st != "DISMISSED") {
				panic(statusErr(400, "status 는 RESOLVED 또는 DISMISSED 여야 합니다."))
			}
			exec(c, `UPDATE reports SET status=$1, resolution_note=$2, resolved_at=$3 WHERE id=$4`, *st, strField(b, "resolutionNote"), nowUTC(), id)
			log.Printf("[ADMIN] 신고 처리 — reportId=%d status=%s by %s", id, *st, c.User.Email)
			return adminReports(c, all[MReports](c, `SELECT * FROM reports WHERE id=$1`, id))[0]
		})
	})
}
