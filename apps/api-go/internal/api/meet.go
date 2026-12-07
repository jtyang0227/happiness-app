package api

// 약속 — TS meet/. 전부 인증, 요청자·수신자 외 403

import (
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

func meetSanitize(s *string) any {
	if s == nil {
		return nil
	}
	return javaTrim(tagRe.ReplaceAllString(*s, ""))
}

func validLat(v *float64) any {
	if v == nil {
		return nil
	}
	if *v < -90 || *v > 90 {
		panic(statusErr(400, "유효하지 않은 위도입니다."))
	}
	return *v
}

func validLng(v *float64) any {
	if v == nil {
		return nil
	}
	if *v < -180 || *v > 180 {
		panic(statusErr(400, "유효하지 않은 경도입니다."))
	}
	return *v
}

func castString(v any, name string) *string {
	if v == nil {
		return nil
	}
	s, isStr := v.(string)
	if !isStr {
		panic(fmt.Errorf("%s is not a String", name))
	}
	return &s
}

func castNumber(v any, name string) *float64 {
	if v == nil {
		return nil
	}
	n, isNum := v.(interface{ Float64() (float64, error) })
	if !isNum {
		panic(fmt.Errorf("%s is not a Number", name))
	}
	f, _ := n.Float64()
	return &f
}

func castStringList(v any, name string) []string {
	if v == nil {
		return nil
	}
	arr, isArr := v.([]any)
	if !isArr {
		panic(fmt.Errorf("%s is not a List<String>", name))
	}
	out := []string{}
	for _, x := range arr {
		s, isStr := x.(string)
		if !isStr {
			panic(fmt.Errorf("%s is not a List<String>", name))
		}
		out = append(out, s)
	}
	return out
}

var isoDateRe = regexp.MustCompile(`^(\d{4})-(\d{2})-(\d{2})$`)

func parseLocalDate(s *string) time.Time {
	if s != nil {
		if m := isoDateRe.FindStringSubmatch(*s); m != nil {
			y, _ := strconv.Atoi(m[1])
			mo, _ := strconv.Atoi(m[2])
			d, _ := strconv.Atoi(m[3])
			t := time.Date(y, time.Month(mo), d, 0, 0, 0, 0, time.UTC)
			if int(t.Month()) == mo && t.Day() == d {
				return t
			}
		}
	}
	str := "null"
	if s != nil {
		str = *s
	}
	panic(fmt.Errorf("Text '%s' could not be parsed", str))
}

func meetMessage(m *MMeetMessages) O {
	return obj("id", m.Id, "meetId", m.MeetId, "senderId", m.SenderId, "senderName", m.SenderName, "senderAvatar", nv(m.SenderAvatar), "content", m.Content, "createdAt", ldt(m.CreatedAt))
}

func meetResponses(c *Ctx, list []MMeets) []O {
	out := []O{}
	if len(list) == 0 {
		return out
	}
	mids, ids := []int64{}, []int64{}
	for _, m := range list {
		mids = append(mids, m.RequesterId, m.ReceiverId)
		ids = append(ids, m.Id)
	}
	byID := membersByIDs(c, mids)
	cnt := groupCounts(c, `SELECT meet_id, count(*) FROM meet_messages WHERE meet_id = ANY($1) GROUP BY meet_id`, ids)
	who := func(id int64) (any, any, any) {
		if m := byID[id]; m != nil {
			return m.Name, nv(m.AvatarUrl), nv(m.ProfileName)
		}
		return "", nil, nil
	}
	for i := range list {
		m := &list[i]
		rqn, rqa, rqp := who(m.RequesterId)
		rcn, rca, rcp := who(m.ReceiverId)
		out = append(out, obj("id", m.Id, "status", m.Status,
			"requesterId", m.RequesterId, "requesterName", rqn, "requesterAvatarUrl", rqa, "requesterProfileName", rqp,
			"receiverId", m.ReceiverId, "receiverName", rcn, "receiverAvatarUrl", rca, "receiverProfileName", rcp,
			"locationName", nv(m.LocationName), "locationAddress", nv(m.LocationAddress), "locationLat", nv(m.LocationLat), "locationLng", nv(m.LocationLng),
			"confirmedDate", ldP(m.ConfirmedDate), "confirmedTime", nv(m.ConfirmedTime), "initialMessage", nv(m.InitialMessage),
			"messageCount", cnt[m.Id], "createdAt", ldt(m.CreatedAt), "updatedAt", ldt(m.UpdatedAt)))
	}
	return out
}

func meetAccess(c *Ctx, id int64) *MMeets {
	m := one[MMeets](c, `SELECT * FROM meets WHERE id=$1 AND (requester_id=$2 OR receiver_id=$2)`, id, c.User.ID)
	if m == nil {
		panic(statusErr(403, "접근 권한이 없습니다."))
	}
	return m
}

func meetSave(c *Ctx, m *MMeets, d *colSet) {
	cur := map[string]any{"status": &m.Status, "confirmed_date": m.ConfirmedDate, "confirmed_time": m.ConfirmedTime, "location_name": m.LocationName,
		"location_address": m.LocationAddress, "location_lat": m.LocationLat, "location_lng": m.LocationLng}
	changed := false
	for i, col := range d.cols {
		if !valEq(cur[col], d.vals[i]) {
			changed = true
		}
	}
	if !changed {
		return
	}
	sets, args := []string{}, []any{}
	for i, col := range d.cols {
		args = append(args, d.vals[i])
		sets = append(sets, fmt.Sprintf("%s=$%d", col, len(args)))
	}
	args = append(args, nowUTC(), m.Id)
	exec(c, fmt.Sprintf(`UPDATE meets SET %s, updated_at=$%d WHERE id=$%d`, strings.Join(sets, ", "), len(args)-1, len(args)), args...)
	if st, has := d.get("status"); has && st != m.Status {
		c.S.badge("meet", m.RequesterId, m.ReceiverId)
	}
}

func meetStatus(c *Ctx, m *MMeets, st string) {
	d := &colSet{}
	d.set("status", st)
	meetSave(c, m, d)
}

func noBody(c *Ctx) any {
	c.Status(204)
	return noContent{}
}

func init() {
	register(func(s *Server) {
		s.handle("POST /api/meets", authed, func(c *Ctx) any {
			b := c.Body()
			receiver := jsonLong(b["receiverId"], "receiverId")
			proposed := jsonStringList(b["proposedDates"], "proposedDates")
			name, addr := jsonString(b["locationName"], "locationName"), jsonString(b["locationAddress"], "locationAddress")
			lat, lng := jsonDouble(b["locationLat"], "locationLat"), jsonDouble(b["locationLng"], "locationLng")
			msg := jsonString(b["initialMessage"], "initialMessage")
			if receiver != nil && *receiver == c.User.ID {
				panic(statusErr(400, "자기 자신에게 약속을 요청할 수 없습니다."))
			}
			if receiver == nil {
				panic(fmt.Errorf("The given id must not be null"))
			}
			if getMemberByID(c, *receiver) == nil {
				panic(statusErr(404, "상대방을 찾을 수 없습니다."))
			}
			la, lo := validLat(lat), validLng(lng)
			t := nowUTC()
			var id int64
			c.Tx(func() {
				id = insertID(c, `INSERT INTO meets (requester_id, receiver_id, status, location_name, location_address, location_lat, location_lng, initial_message, created_at, updated_at)
					VALUES ($1,$2,'PENDING',$3,$4,$5,$6,$7,$8,$8) RETURNING id`, c.User.ID, *receiver, meetSanitize(name), meetSanitize(addr), la, lo, meetSanitize(msg), t)
				if len(proposed) > 0 {
					exec(c, `INSERT INTO meet_availabilities (meet_id, member_id, available_dates, updated_at) VALUES ($1,$2,$3,$4)`, id, c.User.ID, strings.Join(proposed, ","), nowUTC())
				}
			})
			s.badge("meet", *receiver)
			return meetResponses(c, all[MMeets](c, `SELECT * FROM meets WHERE id=$1`, id))[0]
		})

		s.handle("GET /api/meets", authed, func(c *Ctx) any {
			return meetResponses(c, all[MMeets](c, `SELECT * FROM meets WHERE requester_id=$1 OR receiver_id=$1 ORDER BY updated_at DESC, id DESC`, c.User.ID))
		})

		s.handle("GET /api/meets/pending-count", authed, func(c *Ctx) any {
			return obj("count", count(c, `SELECT count(*) FROM meets WHERE receiver_id=$1 AND status='PENDING'`, c.User.ID))
		})

		s.handle("GET /api/meets/{id}", authed, func(c *Ctx) any {
			m := meetAccess(c, c.PathLong("id"))
			return meetResponses(c, []MMeets{*m})[0]
		})

		s.handle("PUT /api/meets/{id}/respond", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			action := jsonString(c.Body()["action"], "action")
			m := meetAccess(c, id)
			if m.Status != "PENDING" {
				panic(statusErr(400, "이미 처리된 요청입니다."))
			}
			if m.ReceiverId != c.User.ID {
				panic(statusErr(403, "수신자만 응답할 수 있습니다."))
			}
			switch {
			case action != nil && *action == "accept":
				meetStatus(c, m, "NEGOTIATING")
			case action != nil && *action == "reject":
				meetStatus(c, m, "CANCELLED")
			default:
				panic(statusErr(400, "action은 accept 또는 reject여야 합니다."))
			}
			return noBody(c)
		})

		s.handle("POST /api/meets/{id}/availability", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			b := c.Body()
			dates, times := castStringList(b["dates"], "dates"), castStringList(b["times"], "times")
			m := meetAccess(c, id)
			if m.Status == "CANCELLED" || m.Status == "COMPLETED" {
				panic(statusErr(400, "이미 종료된 약속입니다."))
			}
			nd, nt := strings.Join(dates, ","), strings.Join(times, ",")
			cur := one[MMeetAvailabilities](c, `SELECT * FROM meet_availabilities WHERE meet_id=$1 AND member_id=$2 ORDER BY id LIMIT 1`, m.Id, c.User.ID)
			if cur == nil {
				exec(c, `INSERT INTO meet_availabilities (meet_id, member_id, available_dates, available_times, updated_at) VALUES ($1,$2,$3,$4,$5)`, m.Id, c.User.ID, nd, nt, nowUTC())
			} else if !curEq(cur.AvailableDates, nd) || !curEq(cur.AvailableTimes, nt) {
				exec(c, `UPDATE meet_availabilities SET available_dates=$1, available_times=$2, updated_at=$3 WHERE id=$4`, nd, nt, nowUTC(), cur.Id)
			}
			if m.Status == "PENDING" && m.ReceiverId == c.User.ID {
				meetStatus(c, m, "NEGOTIATING")
			}
			return noBody(c)
		})

		s.handle("GET /api/meets/{id}/availability", authed, func(c *Ctx) any {
			m := meetAccess(c, c.PathLong("id"))
			rows := all[MMeetAvailabilities](c, `SELECT * FROM meet_availabilities WHERE meet_id=$1 ORDER BY id ASC`, m.Id)
			split := func(s *string) []string {
				if s == nil || javaIsBlank(s) {
					return []string{}
				}
				return javaSplit(*s, ",")
			}
			byMember := map[int64]O{}
			keys := []int64{}
			for _, a := range rows {
				if _, has := byMember[a.MemberId]; !has {
					keys = append(keys, a.MemberId)
				}
				byMember[a.MemberId] = obj("memberId", a.MemberId, "dates", split(a.AvailableDates), "times", split(a.AvailableTimes), "updatedAt", ldt(a.UpdatedAt))
			}
			sort.Slice(keys, func(i, j int) bool { return keys[i] < keys[j] })
			out := O{}
			for _, k := range keys {
				out = append(out, KV{strconv.FormatInt(k, 10), byMember[k]})
			}
			return out
		})

		s.handle("PUT /api/meets/{id}/confirm", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			b := c.Body()
			date, tm := jsonString(b["date"], "date"), jsonString(b["time"], "time")
			m := meetAccess(c, id)
			if m.Status != "NEGOTIATING" {
				panic(statusErr(400, "날짜 조율 중인 약속만 확정할 수 있습니다."))
			}
			d := &colSet{}
			d.set("confirmed_date", parseLocalDate(date))
			d.set("confirmed_time", nv(tm))
			d.set("status", "CONFIRMED")
			meetSave(c, m, d)
			return noBody(c)
		})

		s.handle("PUT /api/meets/{id}/location", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			b := c.Body()
			name, addr := castString(b["locationName"], "locationName"), castString(b["locationAddress"], "locationAddress")
			lat, lng := castNumber(b["locationLat"], "locationLat"), castNumber(b["locationLng"], "locationLng")
			m := meetAccess(c, id)
			if m.Status == "CANCELLED" || m.Status == "COMPLETED" {
				panic(statusErr(400, "이미 종료된 약속입니다."))
			}
			d := &colSet{}
			d.set("location_name", meetSanitize(name))
			d.set("location_address", meetSanitize(addr))
			d.set("location_lat", validLat(lat))
			d.set("location_lng", validLng(lng))
			meetSave(c, m, d)
			return noBody(c)
		})

		s.handle("PUT /api/meets/{id}/cancel", authed, func(c *Ctx) any {
			m := meetAccess(c, c.PathLong("id"))
			if m.Status == "COMPLETED" {
				panic(statusErr(400, "완료된 약속은 취소할 수 없습니다."))
			}
			meetStatus(c, m, "CANCELLED")
			return noBody(c)
		})

		s.handle("PUT /api/meets/{id}/complete", authed, func(c *Ctx) any {
			m := meetAccess(c, c.PathLong("id"))
			if m.Status != "CONFIRMED" {
				panic(statusErr(400, "확정된 약속만 완료 처리할 수 있습니다."))
			}
			meetStatus(c, m, "COMPLETED")
			return noBody(c)
		})

		s.handle("GET /api/meets/{id}/messages", authed, func(c *Ctx) any {
			m := meetAccess(c, c.PathLong("id"))
			out := []O{}
			for _, x := range all[MMeetMessages](c, `SELECT * FROM meet_messages WHERE meet_id=$1 ORDER BY created_at ASC, id ASC`, m.Id) {
				out = append(out, meetMessage(&x))
			}
			return out
		})

		s.handle("POST /api/meets/{id}/messages", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			content := jsonString(c.Body()["content"], "content")
			m := meetAccess(c, id)
			if m.Status == "CANCELLED" {
				panic(statusErr(400, "취소된 약속에는 메시지를 보낼 수 없습니다."))
			}
			if content == nil || javaIsBlank(content) {
				panic(statusErr(400, "메시지 내용을 입력하세요."))
			}
			safe := meetSanitize(content).(string)
			if jsLen(safe) > 1000 {
				panic(statusErr(400, "메시지는 1000자 이하로 입력하세요."))
			}
			sender := getMemberByID(c, c.User.ID)
			if sender == nil {
				panic(statusErr(404, "사용자를 찾을 수 없습니다."))
			}
			mid := insertID(c, `INSERT INTO meet_messages (meet_id, sender_id, sender_name, sender_avatar, content, created_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
				m.Id, c.User.ID, sender.Name, sender.AvatarUrl, safe, nowUTC())
			s.events.emit([]int64{m.RequesterId, m.ReceiverId}, streamEvent{"meet.message", obj("meetId", m.Id)})
			return meetMessage(one[MMeetMessages](c, `SELECT * FROM meet_messages WHERE id=$1`, mid))
		})
	})
}
