package api

// 일정 관리 + 캘린더에 추가(.ics) + 구독 주소 — TS calendar/, common/ics.ts

import (
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"log"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

type schedEvent struct {
	id, typ                     string
	targetID                    int64
	title                       string
	start, end                  time.Time
	allDay                      bool
	location, description, role *string
	status, path                string
}

var bookingTypes = map[string]struct {
	label string
	hours int
}{"WEDDING": {"웨딩", 8}, "SNAP": {"스냅", 2}, "PROFILE": {"프로필", 1}, "MATERNITY": {"만삭", 2}, "NEWBORN": {"신생아", 3}, "COMMERCIAL": {"상업", 4}, "CUSTOM": {"협의", 2}}

var hhmmRe = regexp.MustCompile(`^(\d{1,2}):(\d{2})`)

func withTime(day time.Time, t *string) *time.Time {
	if t == nil || *t == "" {
		return nil
	}
	m := hhmmRe.FindStringSubmatch(jsTrim(*t))
	if m == nil {
		return nil
	}
	h, _ := strconv.Atoi(m[1])
	mi, _ := strconv.Atoi(m[2])
	if h > 23 || mi > 59 {
		return nil
	}
	r := time.Date(day.Year(), day.Month(), day.Day(), h, mi, 0, 0, time.UTC)
	return &r
}

func sp(s string) *string { return &s }

func bookingEvent(b *MBookings) schedEvent {
	var label *string
	hours := 2
	if b.ShootType != nil {
		if t, has := bookingTypes[*b.ShootType]; has {
			label, hours = &t.label, t.hours
		}
	}
	title := b.ClientName + " 촬영"
	var desc *string
	if label != nil {
		title += " (" + *label + ")"
		desc = sp("촬영 유형: " + *label)
	}
	st := "CONFIRMED"
	if b.Status != nil {
		st = *b.Status
	}
	e := schedEvent{id: fmt.Sprintf("booking-%d", b.Id), typ: "booking", targetID: b.Id, title: title, start: b.ShootDate, end: b.ShootDate, allDay: true,
		description: desc, status: st, role: sp("PHOTOGRAPHER"), path: "/bookings"}
	if s := withTime(b.ShootDate, b.ShootTime); s != nil {
		e.start, e.end, e.allDay = *s, s.Add(time.Duration(hours)*time.Hour), false
	}
	return e
}

func meetEvent(m *MMeets, me int64, names map[int64]string) schedEvent {
	isReq := m.RequesterId == me
	other := m.RequesterId
	if isReq {
		other = m.ReceiverId
	}
	title := "촬영 약속"
	if n, has := names[other]; has && n != "" {
		title = n + "님과 촬영 약속"
	}
	day := *m.ConfirmedDate
	parts := []string{}
	for _, p := range []*string{m.LocationName, m.LocationAddress} {
		if p != nil && *p != "" {
			parts = append(parts, *p)
		}
	}
	var loc *string
	if len(parts) > 0 {
		loc = sp(strings.Join(parts, " · "))
	}
	role := "RECEIVER"
	if isReq {
		role = "REQUESTER"
	}
	e := schedEvent{id: fmt.Sprintf("meet-%d", m.Id), typ: "meet", targetID: m.Id, title: title, start: day, end: day, allDay: true,
		location: loc, status: m.Status, role: &role, path: fmt.Sprintf("/meets/%d", m.Id)}
	if s := withTime(day, m.ConfirmedTime); s != nil {
		e.start, e.end, e.allDay = *s, s.Add(time.Hour), false
	}
	return e
}

func gatheringEvent(g *MGatherings, me *int64) schedEvent {
	var desc, role *string
	if g.PreparationNote != nil && *g.PreparationNote != "" {
		desc = sp("준비물: " + *g.PreparationNote)
	}
	if me != nil {
		if g.CreatedBy == *me {
			role = sp("HOST")
		} else {
			role = sp("PARTICIPANT")
		}
	}
	return schedEvent{id: fmt.Sprintf("gathering-%d", g.Id), typ: "gathering", targetID: g.Id, title: "📷 " + g.Title, start: g.StartDateTime, end: g.EndDateTime,
		location: sp(g.Location), description: desc, status: g.Status, role: role, path: fmt.Sprintf("/gatherings/%d", g.Id)}
}

func ticketEvent(p *MGatheringTicketPhases, g *MGatherings) schedEvent {
	parts := []string{}
	if g.TicketVendor != nil && *g.TicketVendor != "" {
		parts = append(parts, "예매처: "+*g.TicketVendor)
	}
	if g.TicketUrl != nil && *g.TicketUrl != "" {
		parts = append(parts, *g.TicketUrl)
	}
	parts = append(parts, "예매는 예매처에서 직접 해 주세요.")
	var loc *string
	if g.TicketVendor != nil {
		loc = g.TicketVendor
	}
	return schedEvent{id: fmt.Sprintf("ticket-%d", p.Id), typ: "ticket", targetID: p.Id, title: "🎫 " + g.Title + " " + p.Name + " 예매 오픈",
		start: p.OpensAt, end: p.OpensAt.Add(30 * time.Minute), location: loc, description: sp(strings.Join(parts, "\n")), status: g.Status,
		path: fmt.Sprintf("/gatherings/%d", g.Id)}
}

func parseFrom(raw *string) time.Time {
	if raw == nil || *raw == "" {
		t := wallClockNow()
		return time.Date(t.Year(), t.Month(), t.Day()-30, 0, 0, 0, 0, time.UTC)
	}
	if m := isoDateRe.FindStringSubmatch(*raw); m != nil {
		y, _ := strconv.Atoi(m[1])
		mo, _ := strconv.Atoi(m[2])
		d, _ := strconv.Atoi(m[3])
		t := time.Date(y, time.Month(mo), d, 0, 0, 0, 0, time.UTC)
		if t.Day() == d {
			return t
		}
	}
	panic(statusErr(400, "from은 YYYY-MM-DD 형식이어야 합니다."))
}

func myEvents(c *Ctx, me int64, from time.Time) []schedEvent {
	bookings := all[MBookings](c, `SELECT * FROM bookings WHERE member_id=$1 AND status='CONFIRMED' AND shoot_date >= $2`, me, from)
	meets := all[MMeets](c, `SELECT * FROM meets WHERE status='CONFIRMED' AND confirmed_date >= $1 AND (requester_id=$2 OR receiver_id=$2)`, from, me)
	gs := all[MGatherings](c, `SELECT * FROM gatherings WHERE status = ANY($1) AND end_date_time >= $2 AND (created_by=$3 OR id IN
		(SELECT gathering_id FROM gathering_participants WHERE member_id=$3 AND status='PARTICIPATING'))`,
		[]string{"RECRUITING", "RECRUITMENT_CLOSED", "SCHEDULED", "ONGOING"}, from, me)
	others := []int64{}
	for _, m := range meets {
		if m.RequesterId == me {
			others = append(others, m.ReceiverId)
		} else {
			others = append(others, m.RequesterId)
		}
	}
	names := map[int64]string{}
	for id, m := range membersByIDs(c, others) {
		names[id] = m.Name
	}
	ev := []schedEvent{}
	for i := range bookings {
		ev = append(ev, bookingEvent(&bookings[i]))
	}
	for i := range meets {
		ev = append(ev, meetEvent(&meets[i], me, names))
	}
	for i := range gs {
		ev = append(ev, gatheringEvent(&gs[i], &me))
	}
	sort.SliceStable(ev, func(i, j int) bool {
		if !ev[i].start.Equal(ev[j].start) {
			return ev[i].start.Before(ev[j].start)
		}
		return ev[i].id < ev[j].id
	})
	if len(ev) > 500 {
		ev = ev[:500]
	}
	return ev
}

func oneEvent(c *Ctx, typ string, id int64) schedEvent {
	nf := func() error { return statusErr(404, "일정을 찾을 수 없습니다.") }
	var me *int64
	if c.User != nil {
		me = &c.User.ID
	}
	switch typ {
	case "gathering":
		g := one[MGatherings](c, `SELECT * FROM gatherings WHERE id=$1`, id)
		if g == nil {
			panic(nf())
		}
		return gatheringEvent(g, me)
	case "ticket":
		p := one[MGatheringTicketPhases](c, `SELECT * FROM gathering_ticket_phases WHERE id=$1`, id)
		var g *MGatherings
		if p != nil {
			g = one[MGatherings](c, `SELECT * FROM gatherings WHERE id=$1`, p.GatheringId)
		}
		if p == nil || g == nil || g.Category == nil || *g.Category != "PERFORMANCE" {
			panic(nf())
		}
		return ticketEvent(p, g)
	}
	if me == nil {
		panic(statusErr(401, "로그인이 필요합니다."))
	}
	switch typ {
	case "booking":
		b := one[MBookings](c, `SELECT * FROM bookings WHERE id=$1 AND member_id=$2 LIMIT 1`, id, *me)
		if b == nil {
			panic(nf())
		}
		return bookingEvent(b)
	case "meet":
		m := one[MMeets](c, `SELECT * FROM meets WHERE id=$1 AND (requester_id=$2 OR receiver_id=$2) LIMIT 1`, id, *me)
		if m == nil || m.ConfirmedDate == nil {
			panic(nf())
		}
		other := m.RequesterId
		if other == *me {
			other = m.ReceiverId
		}
		names := map[int64]string{}
		if o := getMemberByID(c, other); o != nil {
			names[other] = o.Name
		}
		return meetEvent(m, *me, names)
	}
	panic(nf())
}

func (e schedEvent) json() O {
	return obj("id", e.id, "type", e.typ, "targetId", e.targetID, "title", e.title, "start", ldt(e.start), "end", ldt(e.end), "allDay", e.allDay,
		"location", nv(e.location), "description", nv(e.description), "status", e.status, "role", nv(e.role), "path", e.path)
}

// ── iCalendar ────────────────────────────────

func icsDate(d time.Time) string { return d.Format("20060102") }
func icsDT(d time.Time) string   { return d.Format("20060102T150405") }

// TS escapeText와 같게 — ';'는 원본에서 이스케이프되지 않는다
func icsEscape(s string) string {
	s = strings.ReplaceAll(s, `\`, `\\`)
	s = strings.ReplaceAll(s, ",", `\,`)
	s = strings.ReplaceAll(s, "\r\n", `\n`)
	s = strings.ReplaceAll(s, "\r", `\n`)
	return strings.ReplaceAll(s, "\n", `\n`)
}

func icsFold(line string) string {
	out := []string{}
	cur, bytes := "", 0
	for _, ch := range line {
		b := utf8.RuneLen(ch)
		limit := 75
		if len(out) > 0 {
			limit = 74
		}
		if bytes+b > limit {
			out = append(out, cur)
			cur, bytes = "", 0
		}
		cur += string(ch)
		bytes += b
	}
	out = append(out, cur)
	return strings.Join(out, "\r\n ")
}

func buildIcs(events []schedEvent, name string, refreshHours int) string {
	lines := []string{"BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Happiness//Schedule//KO", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
		"X-WR-CALNAME:" + icsEscape(name), "X-WR-TIMEZONE:Asia/Seoul"}
	if refreshHours > 0 {
		lines = append(lines, fmt.Sprintf("REFRESH-INTERVAL;VALUE=DURATION:PT%dH", refreshHours), fmt.Sprintf("X-PUBLISHED-TTL:PT%dH", refreshHours))
	}
	lines = append(lines, "BEGIN:VTIMEZONE", "TZID:Asia/Seoul", "X-LIC-LOCATION:Asia/Seoul",
		"BEGIN:STANDARD", "TZOFFSETFROM:+0900", "TZOFFSETTO:+0900", "TZNAME:KST", "DTSTART:19700101T000000", "END:STANDARD", "END:VTIMEZONE")
	stamp := icsDT(time.Now().UTC()) + "Z"
	base := strings.TrimRight(frontendBase(), "/")
	for _, e := range events {
		url := base + e.path
		lines = append(lines, "BEGIN:VEVENT", "UID:"+e.id+"@happiness.io.kr", "DTSTAMP:"+stamp)
		if e.allDay {
			endDay := time.Date(e.end.Year(), e.end.Month(), e.end.Day(), 0, 0, 0, 0, time.UTC)
			if !endDay.After(time.Date(e.start.Year(), e.start.Month(), e.start.Day(), 0, 0, 0, 0, time.UTC)) {
				endDay = endDay.AddDate(0, 0, 1)
			}
			lines = append(lines, "DTSTART;VALUE=DATE:"+icsDate(e.start), "DTEND;VALUE=DATE:"+icsDate(endDay))
		} else {
			lines = append(lines, "DTSTART;TZID=Asia/Seoul:"+icsDT(e.start), "DTEND;TZID=Asia/Seoul:"+icsDT(e.end))
		}
		lines = append(lines, "SUMMARY:"+icsEscape(e.title))
		if e.location != nil && *e.location != "" {
			lines = append(lines, "LOCATION:"+icsEscape(*e.location))
		}
		desc := url
		if e.description != nil && *e.description != "" {
			desc = *e.description + "\n\n" + url
		}
		lines = append(lines, "DESCRIPTION:"+icsEscape(desc), "URL:"+url)
		alarm := 60
		if e.typ == "ticket" {
			alarm = 10
		}
		if !e.allDay {
			lines = append(lines, "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:"+icsEscape(e.title), fmt.Sprintf("TRIGGER:-PT%dM", alarm), "END:VALARM")
		}
		lines = append(lines, "END:VEVENT")
	}
	lines = append(lines, "END:VCALENDAR")
	for i := range lines {
		lines[i] = icsFold(lines[i])
	}
	return strings.Join(lines, "\r\n") + "\r\n"
}

func sendIcs(c *Ctx, filename, body string, inline bool) any {
	disp := "attachment"
	if inline {
		disp = "inline"
	}
	h := c.W.Header()
	h.Set("Content-Type", "text/calendar; charset=utf-8")
	h.Set("Content-Disposition", fmt.Sprintf(`%s; filename="%s"`, disp, filename))
	h.Set("Cache-Control", "private, no-store")
	c.W.WriteHeader(200)
	c.W.Write([]byte(body))
	return streamed{}
}

var feedTokenRe = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)
var feedFileRe = regexp.MustCompile(`^(.+)\.ics$`)
var eventFileRe = regexp.MustCompile(`^(\d{1,18})\.ics$`)

func feedMemberOf(c *Ctx, raw string) *int64 {
	if !feedTokenRe.MatchString(raw) {
		return nil
	}
	t := one[MCalendarFeedTokens](c, `SELECT * FROM calendar_feed_tokens WHERE token_hash=$1`, sha256hex(raw))
	if t == nil || getMemberByID(c, t.MemberId) == nil {
		return nil
	}
	if t.LastUsedAt == nil || nowUTC().Sub(*t.LastUsedAt) > time.Hour {
		tryExec(c, `UPDATE calendar_feed_tokens SET last_used_at=$1 WHERE id=$2`, nowUTC(), t.Id)
	}
	return &t.MemberId
}

func init() {
	register(func(s *Server) {
		s.handle("GET /api/calendar/feed", authed, func(c *Ctx) any {
			t := one[MCalendarFeedTokens](c, `SELECT * FROM calendar_feed_tokens WHERE member_id=$1`, c.User.ID)
			if t == nil {
				return obj("active", false, "createdAt", nil, "lastUsedAt", nil)
			}
			return obj("active", true, "createdAt", ldt(t.CreatedAt), "lastUsedAt", ldtP(t.LastUsedAt))
		})

		s.handle("POST /api/calendar/feed", authed, func(c *Ctx) any {
			buf := make([]byte, 32)
			rand.Read(buf)
			raw := base64.RawURLEncoding.EncodeToString(buf)
			created := nowUTC()
			exec(c, `INSERT INTO calendar_feed_tokens (member_id, token_hash, created_at) VALUES ($1,$2,$3)
				ON CONFLICT (member_id) DO UPDATE SET token_hash=EXCLUDED.token_hash, created_at=EXCLUDED.created_at, last_used_at=NULL`, c.User.ID, sha256hex(raw), created)
			log.Printf("[CALENDAR_FEED] 구독 주소 발급: memberId=%d", c.User.ID)
			base := strings.TrimRight(os.Getenv("PUBLIC_API_URL"), "/")
			if base == "" {
				proto := c.R.Header.Get("X-Forwarded-Proto")
				if proto == "" {
					proto = "http"
				}
				base = strings.TrimSpace(strings.Split(proto, ",")[0]) + "://" + c.R.Host
			}
			url := base + "/api/calendar/feed/" + raw + ".ics"
			webcal := regexp.MustCompile(`^https?:`).ReplaceAllString(url, "webcal:")
			return obj("url", url, "webcalUrl", webcal, "createdAt", ldt(created))
		})

		s.handle("DELETE /api/calendar/feed", authed, func(c *Ctx) any {
			exec(c, `DELETE FROM calendar_feed_tokens WHERE member_id=$1`, c.User.ID)
			log.Printf("[CALENDAR_FEED] 구독 주소 끊기: memberId=%d", c.User.ID)
			return noBody(c)
		})

		s.handle("GET /api/calendar/feed/{file}", public, func(c *Ctx) any {
			var mid *int64
			if m := feedFileRe.FindStringSubmatch(c.R.PathValue("file")); m != nil {
				mid = feedMemberOf(c, m[1])
			}
			if mid == nil {
				panic(statusErr(404, "구독 주소가 없거나 끊겼습니다."))
			}
			return sendIcs(c, "happiness-schedule.ics", buildIcs(myEvents(c, *mid, parseFrom(nil)), "Happiness 일정", 1), true)
		})

		s.handle("GET /api/calendar/my", authed, func(c *Ctx) any {
			out := []O{}
			for _, e := range myEvents(c, c.User.ID, parseFrom(c.QP("from"))) {
				out = append(out, e.json())
			}
			return out
		})

		s.handle("GET /api/calendar/my.ics", authed, func(c *Ctx) any {
			return sendIcs(c, "happiness-schedule.ics", buildIcs(myEvents(c, c.User.ID, parseFrom(c.QP("from"))), "Happiness 일정", 0), false)
		})

		s.handle("GET /api/calendar/event/{type}/{file}", public, func(c *Ctx) any {
			m := eventFileRe.FindStringSubmatch(c.R.PathValue("file"))
			if m == nil {
				panic(statusErr(404, "일정을 찾을 수 없습니다."))
			}
			id, _ := strconv.ParseInt(m[1], 10, 64)
			e := oneEvent(c, c.R.PathValue("type"), id)
			return sendIcs(c, "happiness-"+e.id+".ics", buildIcs([]schedEvent{e}, e.title, 0), false)
		})
	})
}
