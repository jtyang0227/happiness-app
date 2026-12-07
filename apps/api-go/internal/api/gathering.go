package api

// 모임 — TS gathering.controller.ts / gathering.service.ts / gathering-notification.service.ts

import (
	"fmt"
	"log"
	"sort"
	"strconv"
	"strings"
	"time"
)

type gatheringReq struct {
	title, description, detail, location                      *string
	start, end, recruitEnd                                    *time.Time
	max, min                                                  *int64
	thumbnail, prep, fee, theme, locIntro, refImage, hashtags *string
	spotID                                                    *int64
	beginner, consent                                         *bool
	ticket                                                    ticketInput
}

func readGatheringReq(b map[string]any) gatheringReq {
	s := func(k string) *string { return jsonString(b[k], k) }
	var r gatheringReq
	r.title, r.description, r.detail, r.location = s("title"), s("description"), s("detailDescription"), s("location")
	r.start, r.end = jsonLocalDateTime(b["startDateTime"], "startDateTime"), jsonLocalDateTime(b["endDateTime"], "endDateTime")
	r.max, r.min = jsonInt(b["maxParticipants"], "maxParticipants"), jsonInt(b["minParticipants"], "minParticipants")
	r.recruitEnd = jsonLocalDateTime(b["recruitmentEndDateTime"], "recruitmentEndDateTime")
	r.thumbnail, r.prep, r.fee, r.theme, r.locIntro = s("thumbnailUrl"), s("preparationNote"), s("fee"), s("shootTheme"), s("locationIntro")
	r.refImage, r.hashtags = s("referenceImageUrl"), s("hashtags")
	r.spotID = jsonLong(b["spotId"], "spotId")
	r.beginner, r.consent = jsonBool(b["beginnerFriendly"], "beginnerFriendly"), jsonBool(b["portraitConsentRule"], "portraitConsentRule")
	r.ticket = readTicketInput(b)
	return r
}

func sanitizeP(s *string) any {
	if s == nil {
		return nil
	}
	return cleanTags(*s)
}

func checkMin(min *int64, max int64) any {
	if min == nil || *min == 0 {
		return nil
	}
	if *min < 1 {
		panic(statusErr(400, "최소 인원은 1명 이상이어야 합니다."))
	}
	if *min > max {
		panic(statusErr(400, "최소 인원은 최대 참여 인원보다 클 수 없습니다."))
	}
	return *min
}

func participantBody(p *MGatheringParticipants) O {
	return obj("id", p.Id, "memberId", p.MemberId, "status", p.Status, "reason", nv(p.Reason), "joinedAt", ldt(p.JoinedAt))
}

func gatheringResponses(c *Ctx, list []MGatherings) []O {
	out := []O{}
	if len(list) == 0 {
		return out
	}
	spotIDs, ids, perf := []int64{}, []int64{}, []int64{}
	for _, g := range list {
		ids = append(ids, g.Id)
		if g.SpotId != nil {
			spotIDs = append(spotIDs, *g.SpotId)
		}
		if isPerf(&g) {
			perf = append(perf, g.Id)
		}
	}
	spots := map[int64]*MSpots{}
	if len(spotIDs) > 0 {
		for _, sp := range all[MSpots](c, `SELECT * FROM spots WHERE id = ANY($1)`, spotIDs) {
			x := sp
			spots[sp.Id] = &x
		}
	}
	counts := map[string]int64{}
	rows, err := c.DB().Query(c.ctx, `SELECT gathering_id, status, count(*) FROM gathering_participants WHERE gathering_id = ANY($1) AND status IN ('PARTICIPATING','WAITING') GROUP BY gathering_id, status`, ids)
	if err != nil {
		panic(err)
	}
	for rows.Next() {
		var g, n int64
		var st string
		if err := rows.Scan(&g, &st, &n); err != nil {
			panic(err)
		}
		counts[fmt.Sprintf("%d:%s", g, st)] = n
	}
	rows.Close()
	phases := phasesByGathering(c, perf)
	for i := range list {
		g := &list[i]
		var sp *MSpots
		if g.SpotId != nil {
			sp = spots[*g.SpotId]
		}
		var spID, spName, spRegion, spLat, spLng any
		if sp != nil {
			spID, spName, spRegion, spLat, spLng = sp.Id, sp.Name, nv(sp.Region), sp.Lat, sp.Lng
		}
		p := isPerf(g)
		cat := "OUTING"
		var vendor, turl any
		ph := []O{}
		if p {
			cat, vendor, turl = performance, nv(g.TicketVendor), nv(g.TicketUrl)
			if x := phases[g.Id]; x != nil {
				ph = x
			}
		}
		out = append(out, obj("id", g.Id, "title", g.Title, "description", nv(g.Description), "detailDescription", nv(g.DetailDescription), "location", g.Location,
			"startDateTime", ldt(g.StartDateTime), "endDateTime", ldt(g.EndDateTime), "maxParticipants", g.MaxParticipants, "minParticipants", nv(g.MinParticipants),
			"recruitmentEndDateTime", ldt(g.RecruitmentEndDateTime), "status", g.Status, "thumbnailUrl", nv(g.ThumbnailUrl),
			"preparationNote", nv(g.PreparationNote), "fee", nv(g.Fee), "shootTheme", nv(g.ShootTheme), "locationIntro", nv(g.LocationIntro),
			"referenceImageUrl", nv(g.ReferenceImageUrl), "hashtags", nv(g.Hashtags), "createdBy", g.CreatedBy, "createdAt", ldt(g.CreatedAt),
			"spotId", spID, "spotName", spName, "spotRegion", spRegion, "spotLat", spLat, "spotLng", spLng,
			"beginnerFriendly", g.BeginnerFriendly != nil && *g.BeginnerFriendly, "portraitConsentRule", g.PortraitConsentRule != nil && *g.PortraitConsentRule,
			"participantCount", counts[fmt.Sprintf("%d:PARTICIPATING", g.Id)], "waitingCount", counts[fmt.Sprintf("%d:WAITING", g.Id)],
			"category", cat, "ticketVendor", vendor, "ticketUrl", turl, "ticketPhases", ph))
	}
	return out
}

func gatheringResponse(c *Ctx, id int64) O {
	return gatheringResponses(c, all[MGatherings](c, `SELECT * FROM gatherings WHERE id=$1`, id))[0]
}

func resolveSpot(c *Ctx, id *int64) any {
	if id == nil || *id == 0 {
		return nil
	}
	if count(c, `SELECT count(*) FROM spots WHERE id=$1`, *id) == 0 {
		panic(statusErr(400, "출사 스팟을 찾을 수 없습니다."))
	}
	return *id
}

func ownGathering(c *Ctx, id int64, msg string) *MGatherings {
	g := one[MGatherings](c, `SELECT * FROM gatherings WHERE id=$1 AND created_by=$2`, id, c.User.ID)
	if g == nil {
		panic(statusErr(403, msg))
	}
	return g
}

func trueOrNil(b *bool) any {
	if b != nil && *b {
		return true
	}
	return nil
}

func emptyToNil(s *string) any {
	if s == nil || *s == "" {
		return nil
	}
	return *s
}

func (s *Server) notifyScheduleChanged(c *Ctx, before, after *MGatherings) {
	timeChanged := !before.StartDateTime.Equal(after.StartDateTime)
	placeChanged := before.Location != after.Location
	if (!timeChanged && !placeChanged) || after.Status == "ENDED" {
		return
	}
	what := "장소가"
	if timeChanged && placeChanged {
		what = "일정과 장소가"
	} else if timeChanged {
		what = "일정이"
	}
	msg := cut300(fmt.Sprintf("'%s' %s 바뀌었습니다: %s · %s", after.Title, what, scheduleLabel(after.StartDateTime), after.Location))
	for _, p := range all[MGatheringParticipants](c, `SELECT * FROM gathering_participants WHERE gathering_id=$1 AND status IN ('PARTICIPATING','WAITING') ORDER BY id ASC`, after.Id) {
		s.notifySafe(c, p.MemberId, after.Id, "SCHEDULE_CHANGED", msg, nil)
	}
}

func (s *Server) notifyClosed(c *Ctx, g *MGatherings) {
	for _, st := range []string{"PARTICIPATING", "WAITING"} {
		for _, p := range participantsByStatus(c, g.Id, st) {
			s.notifySafe(c, p.MemberId, g.Id, "RECRUITMENT_CLOSED", fmt.Sprintf("'%s' 모집이 마감되었습니다.", g.Title), nil)
		}
	}
}

func (s *Server) closeRecruitment(c *Ctx, g *MGatherings) {
	d := &colSet{}
	d.set("status", "RECRUITMENT_CLOSED")
	if w := s.applyPlaceWinner(c, g); w != nil {
		d.set("location", w.Label)
		if w.SpotId != nil {
			d.set("spot_id", *w.SpotId)
		}
	}
	sets, args := []string{}, []any{}
	for i, col := range d.cols {
		args = append(args, d.vals[i])
		sets = append(sets, fmt.Sprintf("%s=$%d", col, len(args)))
	}
	args = append(args, g.Id)
	exec(c, fmt.Sprintf(`UPDATE gatherings SET %s WHERE id=$%d`, strings.Join(sets, ", "), len(args)), args...)
}

func init() {
	register(func(s *Server) {
		// ── 알림 ──
		s.handle("GET /api/gatherings/notifications", authed, func(c *Ctx) any {
			page, size := intParam(c, "page", 0), min(intParam(c, "size", 20), 50)
			skip, take := pageRequest(page, size)
			rows := all[MGatheringNotifications](c, `SELECT * FROM gathering_notifications WHERE member_id=$1 ORDER BY created_at DESC, id DESC OFFSET $2 LIMIT $3`, c.User.ID, skip, take)
			total := count(c, `SELECT count(*) FROM gathering_notifications WHERE member_id=$1`, c.User.ID)
			content := []O{}
			for _, n := range rows {
				content = append(content, obj("id", n.Id, "gatheringId", n.GatheringId, "type", n.Type, "message", n.Message, "relatedPostId", nv(n.RelatedPostId),
					"read", n.IsRead, "createdAt", ldt(n.CreatedAt)))
			}
			return springPage(content, page, size, total)
		})
		s.handle("GET /api/gatherings/notifications/unread-count", authed, func(c *Ctx) any {
			return obj("count", count(c, `SELECT count(*) FROM gathering_notifications WHERE member_id=$1 AND is_read=false`, c.User.ID))
		})
		s.handle("PUT /api/gatherings/notifications/{id}/read", authed, func(c *Ctx) any {
			n := one[MGatheringNotifications](c, `SELECT * FROM gathering_notifications WHERE id=$1`, c.PathLong("id"))
			if n == nil {
				panic(statusErr(404, "알림을 찾을 수 없습니다."))
			}
			if n.MemberId != c.User.ID {
				panic(statusErr(403, "본인의 알림만 읽음 처리할 수 있습니다."))
			}
			if !n.IsRead {
				exec(c, `UPDATE gathering_notifications SET is_read=true WHERE id=$1`, n.Id)
				s.badge("gathering", c.User.ID)
			}
			return noBody(c)
		})
		s.handle("POST /api/gatherings/notifications/read-all", authed, func(c *Ctx) any {
			if exec(c, `UPDATE gathering_notifications SET is_read=true WHERE member_id=$1 AND is_read=false`, c.User.ID) > 0 {
				s.badge("gathering", c.User.ID)
			}
			return noBody(c)
		})

		// ── 장소 투표 ──
		s.handle("GET /api/gatherings/{id}/place-poll", public, func(c *Ctx) any {
			id := c.PathLong("id")
			var viewer *int64
			if c.User != nil {
				viewer = &c.User.ID
			}
			return getPlacePoll(c, id, viewer)
		})
		s.handle("PUT /api/gatherings/{id}/place-poll", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			raw := c.Body()["options"]
			list := []any{}
			if raw != nil {
				arr, isArr := raw.([]any)
				if !isArr {
					panic(statusErr(400, "options는 배열이어야 합니다."))
				}
				list = arr
			}
			items := []map[string]any{}
			for _, o := range list {
				m, isObj := o.(map[string]any)
				if !isObj {
					panic(statusErr(400, "장소 후보 형식이 올바르지 않습니다."))
				}
				items = append(items, m)
			}
			g := one[MGatherings](c, `SELECT * FROM gatherings WHERE id=$1 AND created_by=$2`, id, c.User.ID)
			if g == nil {
				panic(statusErr(403, "모임을 만든 사람만 장소 후보를 정할 수 있어요."))
			}
			if g.Status != "RECRUITING" {
				panic(statusErr(400, "모집 중인 모임에서만 장소 투표를 열 수 있어요."))
			}
			if count(c, `SELECT count(*) FROM gathering_place_votes WHERE gathering_id=$1`, g.Id) > 0 {
				panic(statusErr(409, "이미 투표가 시작돼 후보를 바꿀 수 없어요."))
			}
			if len(items) > 0 && (len(items) < 2 || len(items) > 5) {
				panic(statusErr(400, "장소 후보는 2~5개로 정해 주세요."))
			}
			type opt struct {
				spot  any
				label string
			}
			next := []opt{}
			for _, it := range items {
				var spotID *int64
				if raw, has := it["spotId"]; has && raw != nil {
					str := javaToString(raw)
					if !javaIsBlank(&str) {
						if n, isNum := jsNumTrunc(raw); isNum {
							spotID = &n
						} else if n, ok := jsParseLong(str); ok {
							spotID = &n
						} else {
							panic(statusErr(400, "스팟 id가 올바르지 않습니다."))
						}
					}
				}
				var spot *MSpots
				if spotID != nil {
					spot = one[MSpots](c, `SELECT * FROM spots WHERE id=$1`, *spotID)
					if spot == nil {
						panic(statusErr(400, "출사 스팟을 찾을 수 없습니다."))
					}
				}
				label := ""
				if l, has := it["label"]; has && l != nil {
					label = cleanTags(javaToString(l))
				}
				if label == "" && spot != nil {
					label = spot.Name
				}
				if label == "" {
					panic(statusErr(400, "장소 후보 이름을 입력해 주세요."))
				}
				if jsLen(label) > 100 {
					panic(statusErr(400, "장소 후보 이름은 100자 이내로 입력해 주세요."))
				}
				var sid any
				if spot != nil {
					sid = spot.Id
				}
				next = append(next, opt{sid, label})
			}
			c.Tx(func() {
				exec(c, `DELETE FROM gathering_place_options WHERE gathering_id=$1`, g.Id)
				for _, o := range next {
					exec(c, `INSERT INTO gathering_place_options (gathering_id, spot_id, label, created_at) VALUES ($1,$2,$3,$4)`, g.Id, o.spot, o.label, nowUTC())
				}
			})
			log.Printf("[GATHERING] 장소 후보 설정: gatheringId=%d, count=%d", id, len(next))
			return getPlacePoll(c, id, &c.User.ID)
		})
		s.handle("POST /api/gatherings/{id}/place-poll/vote", authed, func(c *Ctx) any {
			c.Status(200)
			id := c.PathLong("id")
			var optionID *int64
			if raw := c.Body()["optionId"]; raw != nil {
				if n, isNum := jsNumTrunc(raw); isNum {
					optionID = &n
				} else {
					str := javaToString(raw)
					if _, isStr := raw.(string); !isStr {
						b, _ := marshal(raw)
						str = string(b)
					}
					n, ok := jsParseLong(str)
					if !ok {
						panic(statusErr(400, "후보 id가 올바르지 않습니다."))
					}
					optionID = &n
				}
			}
			g := gatheringByID(c, id)
			if g == nil {
				panic(statusErr(404, "모임을 찾을 수 없습니다."))
			}
			if g.Status != "RECRUITING" {
				panic(statusErr(400, "모집이 끝나 투표할 수 없어요."))
			}
			st, _ := val[string](c, `SELECT status FROM gathering_participants WHERE gathering_id=$1 AND member_id=$2 ORDER BY id LIMIT 1`, g.Id, c.User.ID)
			if st != "PARTICIPATING" && st != "WAITING" {
				panic(statusErr(403, "참여 신청한 사람만 투표할 수 있어요."))
			}
			if optionID == nil {
				panic(statusErr(400, "투표할 후보를 골라 주세요."))
			}
			o := one[MGatheringPlaceOptions](c, `SELECT * FROM gathering_place_options WHERE id=$1`, *optionID)
			if o == nil || o.GatheringId != g.Id {
				panic(statusErr(404, "장소 후보를 찾을 수 없습니다."))
			}
			type vote struct {
				Id       int64 `db:"id"`
				OptionId int64 `db:"option_id"`
			}
			v := one[vote](c, `SELECT id, option_id FROM gathering_place_votes WHERE gathering_id=$1 AND member_id=$2 ORDER BY id LIMIT 1`, g.Id, c.User.ID)
			if v == nil {
				exec(c, `INSERT INTO gathering_place_votes (gathering_id, member_id, option_id, voted_at) VALUES ($1,$2,$3,$4)`, g.Id, c.User.ID, o.Id, nowUTC())
			} else if v.OptionId != o.Id {
				exec(c, `UPDATE gathering_place_votes SET option_id=$1, voted_at=$2 WHERE id=$3`, o.Id, nowUTC(), v.Id)
			}
			return getPlacePoll(c, id, &c.User.ID)
		})

		// ── 모임 ──
		s.handle("GET /api/gatherings", public, func(c *Ctx) any {
			page, size := intParam(c, "page", 0), min(intParam(c, "size", 20), 50)
			skip, take := pageRequest(page, size)
			where, args := "", []any{}
			if st := c.QP("status"); st != nil && !javaIsBlank(st) {
				where, args = "WHERE status=$1", append(args, *st)
			}
			n := len(args)
			rows := all[MGatherings](c, fmt.Sprintf(`SELECT * FROM gatherings %s ORDER BY created_at DESC, id DESC OFFSET $%d LIMIT $%d`, where, n+1, n+2), append(args, skip, take)...)
			total := count(c, `SELECT count(*) FROM gatherings `+where, args...)
			return springPage(gatheringResponses(c, rows), page, size, total)
		})

		s.handle("GET /api/gatherings/my", authed, func(c *Ctx) any {
			me := c.User.ID
			created := all[MGatherings](c, `SELECT * FROM gatherings WHERE created_by=$1`, me)
			createdIDs := map[int64]bool{}
			for _, g := range created {
				createdIDs[g.Id] = true
			}
			parts := all[MGatheringParticipants](c, `SELECT * FROM gathering_participants WHERE member_id=$1 AND status IN ('PARTICIPATING','WAITING')`, me)
			my := map[int64]string{}
			other := []int64{}
			for _, p := range parts {
				my[p.GatheringId] = p.Status
				if !createdIDs[p.GatheringId] {
					other = append(other, p.GatheringId)
				}
			}
			list := created
			if len(other) > 0 {
				list = append(list, all[MGatherings](c, `SELECT * FROM gatherings WHERE id = ANY($1)`, other)...)
			}
			sort.SliceStable(list, func(i, j int) bool {
				if !list[i].CreatedAt.Equal(list[j].CreatedAt) {
					return list[i].CreatedAt.After(list[j].CreatedAt)
				}
				return list[i].Id > list[j].Id
			})
			rows := gatheringResponses(c, list)
			for i := range rows {
				st, has := my[list[i].Id]
				if !has {
					st = "CREATOR"
				}
				rows[i] = append(rows[i], KV{"myStatus", st})
			}
			return rows
		})

		s.handle("GET /api/gatherings/{id}", public, func(c *Ctx) any {
			id := c.PathLong("id")
			if gatheringByID(c, id) == nil {
				panic(statusErr(404, "모임을 찾을 수 없습니다."))
			}
			return gatheringResponse(c, id)
		})

		s.handle("POST /api/gatherings", authed, func(c *Ctx) any {
			return gatheringResponse(c, s.createGathering(c, readGatheringReq(c.Body())))
		})

		s.handle("PUT /api/gatherings/{id}", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			r := readGatheringReq(c.Body())
			g := ownGathering(c, id, "모임을 찾을 수 없거나 수정 권한이 없습니다.")
			d := &colSet{}
			if r.title != nil && !javaIsBlank(r.title) {
				d.set("title", sanitizeP(r.title))
			}
			if r.description != nil {
				d.set("description", sanitizeP(r.description))
			}
			if r.detail != nil {
				d.set("detail_description", sanitizeP(r.detail))
			}
			if r.location != nil && !javaIsBlank(r.location) {
				d.set("location", sanitizeP(r.location))
			}
			start, end := g.StartDateTime, g.EndDateTime
			if r.start != nil {
				start = *r.start
				d.set("start_date_time", start)
			}
			if r.end != nil {
				end = *r.end
				d.set("end_date_time", end)
			}
			if !start.Before(end) {
				panic(statusErr(400, "모임 시작 시간은 종료 시간보다 이전이어야 합니다."))
			}
			if r.max != nil {
				if *r.max <= 0 {
					panic(statusErr(400, "최대 참여 인원은 1명 이상이어야 합니다."))
				}
				d.set("max_participants", *r.max)
			}
			if r.min != nil || r.max != nil {
				max := int64(g.MaxParticipants)
				if r.max != nil {
					max = *r.max
				}
				var mn *int64
				if r.min != nil {
					mn = r.min
				} else if g.MinParticipants != nil {
					x := int64(*g.MinParticipants)
					mn = &x
				}
				d.set("min_participants", checkMin(mn, max))
			}
			if r.recruitEnd != nil {
				if r.recruitEnd.After(start) {
					panic(statusErr(400, "모집 마감 시간은 모임 시작 시간 이전이어야 합니다."))
				}
				d.set("recruitment_end_date_time", *r.recruitEnd)
			}
			for _, f := range []struct {
				col string
				v   *string
			}{{"thumbnail_url", r.thumbnail}, {"preparation_note", r.prep}, {"fee", r.fee}, {"shoot_theme", r.theme}, {"location_intro", r.locIntro},
				{"reference_image_url", r.refImage}, {"hashtags", r.hashtags}} {
				if f.v != nil {
					d.set(f.col, sanitizeP(f.v))
				}
			}
			if r.spotID != nil {
				if *r.spotID == 0 {
					d.set("spot_id", nil)
				} else {
					d.set("spot_id", resolveSpot(c, r.spotID))
				}
			}
			if r.beginner != nil {
				d.set("beginner_friendly", trueOrNil(r.beginner))
			}
			if r.consent != nil {
				d.set("portrait_consent_rule", trueOrNil(r.consent))
			}
			tk := r.ticket
			perf := isPerf(g)
			if tk.category != nil {
				perf = *tk.category == performance
				if perf {
					d.set("category", performance)
				} else {
					d.set("category", nil)
				}
			}
			if perf {
				if tk.vendor != nil {
					d.set("ticket_vendor", emptyToNil(tk.vendor))
				}
				if tk.url != nil {
					d.set("ticket_url", emptyToNil(tk.url))
				}
				if tk.phasesGiven {
					checkPhases(tk.phases, start)
				} else if r.start != nil {
					if count(c, `SELECT count(*) FROM gathering_ticket_phases WHERE gathering_id=$1 AND opens_at >= $2`, g.Id, start) > 0 {
						panic(statusErr(400, "예매 오픈 시각은 모임 시작 시간 이전이어야 합니다."))
					}
				}
			} else if isPerf(g) {
				d.set("ticket_vendor", nil)
				d.set("ticket_url", nil)
			}
			if len(d.cols) > 0 {
				sets, args := []string{}, []any{}
				for i, col := range d.cols {
					args = append(args, d.vals[i])
					sets = append(sets, fmt.Sprintf("%s=$%d", col, len(args)))
				}
				args = append(args, g.Id)
				exec(c, fmt.Sprintf(`UPDATE gatherings SET %s WHERE id=$%d`, strings.Join(sets, ", "), len(args)), args...)
			}
			if perf && tk.phasesGiven {
				replacePhases(c, g.Id, tk.phases)
			} else if !perf && isPerf(g) {
				replacePhases(c, g.Id, nil)
			}
			saved := gatheringByID(c, g.Id)
			s.notifyScheduleChanged(c, g, saved)
			return gatheringResponse(c, g.Id)
		})

		s.handle("DELETE /api/gatherings/{id}", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			g := ownGathering(c, id, "모임을 찾을 수 없거나 삭제 권한이 없습니다.")
			exec(c, `DELETE FROM gathering_participants WHERE gathering_id=$1`, g.Id)
			exec(c, `DELETE FROM gathering_place_votes WHERE gathering_id=$1`, g.Id)
			exec(c, `DELETE FROM gathering_place_options WHERE gathering_id=$1`, g.Id)
			exec(c, `DELETE FROM gathering_ticket_phases WHERE gathering_id=$1`, g.Id)
			exec(c, `DELETE FROM gathering_seat_plans WHERE gathering_id=$1`, g.Id)
			exec(c, `DELETE FROM gatherings WHERE id=$1`, g.Id)
			log.Printf("[GATHERING] 모임 삭제: id=%d, deletedBy=%d", id, c.User.ID)
			return noBody(c)
		})

		s.handle("POST /api/gatherings/{id}/participation", authed, func(c *Ctx) any {
			c.Status(200)
			id := c.PathLong("id")
			b := c.Body()
			status, reason := jsonString(b["status"], "status"), jsonString(b["reason"], "reason")
			if status == nil || (*status != "PARTICIPATING" && *status != "NOT_PARTICIPATING") {
				panic(statusErr(400, "status는 PARTICIPATING 또는 NOT_PARTICIPATING만 가능합니다."))
			}
			g := gatheringByID(c, id)
			if g == nil {
				panic(statusErr(404, "모임을 찾을 수 없습니다."))
			}
			if g.Status != "RECRUITING" {
				panic(statusErr(400, "모집이 마감된 모임에는 참여/미참여 응답을 변경할 수 없습니다."))
			}
			ex := one[MGatheringParticipants](c, `SELECT * FROM gathering_participants WHERE gathering_id=$1 AND member_id=$2 ORDER BY id LIMIT 1`, g.Id, c.User.ID)
			resolved := "NOT_PARTICIPATING"
			var newReason *string
			if reason != nil {
				x := cleanTags(*reason)
				newReason = &x
			}
			if *status == "PARTICIPATING" {
				n := participatingCount(c, g.Id)
				already := ex != nil && ex.Status == "PARTICIPATING"
				resolved = "PARTICIPATING"
				if !already && n >= int64(g.MaxParticipants) {
					resolved = "WAITING"
				}
				newReason = nil
			}
			var pid int64
			if ex != nil {
				pid = ex.Id
				if !(ex.Status == resolved && curEqP(ex.Reason, newReason)) {
					exec(c, `UPDATE gathering_participants SET status=$1, reason=$2 WHERE id=$3`, resolved, nv(newReason), ex.Id)
				}
			} else {
				pid = insertID(c, `INSERT INTO gathering_participants (gathering_id, member_id, status, reason, joined_at) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
					g.Id, c.User.ID, resolved, nv(newReason), nowUTC())
			}
			log.Printf("[GATHERING] 참여 응답: gatheringId=%d, memberId=%d, status=%s", id, c.User.ID, resolved)
			if resolved == "PARTICIPATING" && (ex == nil || ex.Status != "PARTICIPATING") {
				s.notifyIfFull(c, g)
			}
			return participantBody(one[MGatheringParticipants](c, `SELECT * FROM gathering_participants WHERE id=$1`, pid))
		})

		s.handle("GET /api/gatherings/{id}/participants", authed, func(c *Ctx) any {
			g := ownGathering(c, c.PathLong("id"), "모임을 찾을 수 없거나 접근 권한이 없습니다.")
			ps := all[MGatheringParticipants](c, `SELECT * FROM gathering_participants WHERE gathering_id=$1 ORDER BY joined_at ASC, id ASC`, g.Id)
			by := func(st string) []O {
				out := []O{}
				for i := range ps {
					if ps[i].Status == st {
						out = append(out, participantBody(&ps[i]))
					}
				}
				return out
			}
			pa, wa := by("PARTICIPATING"), by("WAITING")
			return obj("participating", pa, "waiting", wa, "notParticipating", by("NOT_PARTICIPATING"), "participantCount", len(pa), "waitingCount", len(wa),
				"maxParticipants", g.MaxParticipants)
		})

		s.handle("POST /api/gatherings/{id}/close-recruitment", authed, func(c *Ctx) any {
			c.Status(200)
			id := c.PathLong("id")
			g := ownGathering(c, id, "모임을 찾을 수 없거나 권한이 없습니다.")
			if g.Status == "RECRUITMENT_CLOSED" {
				return gatheringResponse(c, g.Id)
			}
			if g.Status != "RECRUITING" {
				panic(statusErr(400, fmt.Sprintf("현재 상태(%s)에서는 모집을 마감할 수 없습니다.", g.Status)))
			}
			s.closeRecruitment(c, g)
			log.Printf("[GATHERING] 모집 마감: id=%d, closedBy=%d", id, c.User.ID)
			saved := gatheringByID(c, g.Id)
			s.notifyClosed(c, saved)
			s.notifyIfMinNotMet(c, saved)
			return gatheringResponse(c, g.Id)
		})

		// ── 예매 ──
		s.handle("GET /api/gatherings/{id}/ticket", public, func(c *Ctx) any {
			id := c.PathLong("id")
			var me *int64
			if c.User != nil {
				me = &c.User.ID
			}
			return ticketSummary(c, id, me)
		})
		s.handle("GET /api/gatherings/{id}/ticket/vendor-time", public, func(c *Ctx) any {
			id := c.PathLong("id")
			if !s.shared.allow(c.ctx, "vendor-time:"+c.ClientIP(), 30, 60) {
				panic(statusErr(429, "잠시 후 다시 시도해 주세요."))
			}
			return readVendorTime(loadPerf(c, id).TicketUrl)
		})
		s.handle("PUT /api/gatherings/{id}/seat-plan", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			return saveSeatPlan(c, id, c.User.ID, c.Body())
		})
	})
}

// jsParseLong — /^[+-]?\d+$/ 전체 일치
func jsParseLong(s string) (int64, bool) {
	if !intRe.MatchString(s) {
		return 0, false
	}
	n, err := strconv.ParseInt(s, 10, 64)
	return n, err == nil
}

func curEqP(a, b *string) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}

// cancelParticipation — DELETE /api/gatherings/{id}/participation (gathering_post.go 분배기에서 부른다)
func (s *Server) cancelParticipation(c *Ctx) any {
	id := c.PathLong("id")
	p := one[MGatheringParticipants](c, `SELECT * FROM gathering_participants WHERE gathering_id=$1 AND member_id=$2 ORDER BY id LIMIT 1`, id, c.User.ID)
	if p == nil {
		panic(statusErr(404, "참여 정보를 찾을 수 없습니다."))
	}
	if p.Status != "PARTICIPATING" && p.Status != "WAITING" {
		panic(statusErr(400, "취소할 수 있는 상태가 아닙니다."))
	}
	exec(c, `UPDATE gathering_participants SET status='CANCELLED' WHERE id=$1`, p.Id)
	if p.Status == "PARTICIPATING" {
		if g := gatheringByID(c, id); g != nil && g.Status == "RECRUITING" {
			w := one[MGatheringParticipants](c, `SELECT * FROM gathering_participants WHERE gathering_id=$1 AND status='WAITING' ORDER BY joined_at ASC, id ASC LIMIT 1`, g.Id)
			if w != nil {
				exec(c, `UPDATE gathering_participants SET status='PARTICIPATING' WHERE id=$1`, w.Id)
				log.Printf("[GATHERING] 대기자 승격: gatheringId=%d, memberId=%d", id, w.MemberId)
				s.notifySafe(c, w.MemberId, g.Id, "PARTICIPATION_CONFIRMED", fmt.Sprintf("'%s' 모임 참여가 확정되었습니다.", g.Title), nil)
			}
		}
	}
	log.Printf("[GATHERING] 참여 취소: gatheringId=%d, memberId=%d", id, c.User.ID)
	return noBody(c)
}

// createGathering — GatheringService.create (출사 투표 확정도 쓴다). 만든 사람 = c.User
func (s *Server) createGathering(c *Ctx, r gatheringReq) int64 {
	if r.title == nil || javaIsBlank(r.title) {
		panic(statusErr(400, "모임 제목은 필수입니다."))
	}
	if r.location == nil || javaIsBlank(r.location) {
		panic(statusErr(400, "모임 장소는 필수입니다."))
	}
	if r.max == nil || *r.max <= 0 {
		panic(statusErr(400, "최대 참여 인원은 1명 이상이어야 합니다."))
	}
	minP := checkMin(r.min, *r.max)
	if r.start == nil || r.end == nil {
		panic(statusErr(400, "모임 시작/종료 시간은 필수입니다."))
	}
	if !r.start.Before(*r.end) {
		panic(statusErr(400, "모임 시작 시간은 종료 시간보다 이전이어야 합니다."))
	}
	if r.recruitEnd == nil {
		panic(statusErr(400, "모집 마감 시간은 필수입니다."))
	}
	if r.recruitEnd.After(*r.start) {
		panic(statusErr(400, "모집 마감 시간은 모임 시작 시간 이전이어야 합니다."))
	}
	spot := resolveSpot(c, r.spotID)
	perf := r.ticket.category != nil && *r.ticket.category == performance
	if perf && r.ticket.phasesGiven {
		checkPhases(r.ticket.phases, *r.start)
	}
	var cat, vendor, turl any
	if perf {
		cat, vendor, turl = performance, emptyToNil(r.ticket.vendor), emptyToNil(r.ticket.url)
	}
	id := insertID(c, `INSERT INTO gatherings (title, description, detail_description, location, start_date_time, end_date_time, max_participants, min_participants,
		recruitment_end_date_time, status, thumbnail_url, preparation_note, fee, shoot_theme, location_intro, reference_image_url, hashtags, created_by, spot_id,
		beginner_friendly, portrait_consent_rule, created_at, category, ticket_vendor, ticket_url)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'RECRUITING',$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24) RETURNING id`,
		sanitizeP(r.title), sanitizeP(r.description), sanitizeP(r.detail), sanitizeP(r.location), *r.start, *r.end, *r.max, minP, *r.recruitEnd,
		sanitizeP(r.thumbnail), sanitizeP(r.prep), sanitizeP(r.fee), sanitizeP(r.theme), sanitizeP(r.locIntro), sanitizeP(r.refImage), sanitizeP(r.hashtags),
		c.User.ID, spot, trueOrNil(r.beginner), trueOrNil(r.consent), nowUTC(), cat, vendor, turl)
	if perf && len(r.ticket.phases) > 0 {
		replacePhases(c, id, r.ticket.phases)
	}
	log.Printf("[GATHERING] 모임 생성: id=%d, createdBy=%d", id, c.User.ID)
	s.notifyFollowersOfNew(c, gatheringByID(c, id))
	return id
}
