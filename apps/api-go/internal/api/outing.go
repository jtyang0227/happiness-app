package api

// SNAPDAY 공휴일·월간 출사 투표 — TS outing/outing.controller.ts, holiday.service.ts, outing-poll.service.ts

import (
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net/http"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

const pollGatheringID = 0

var (
	hhmm24Re = regexp.MustCompile(`^([01]\d|2[0-3]):([0-5]\d)$`)
	digit8   = regexp.MustCompile(`^\d{8}$`)
	pollAvl  = map[string]bool{"AVAILABLE": true, "UNAVAILABLE": true}
)

func requireAdminMsg(c *Ctx) {
	if !isAdmin(c.User) {
		panic(statusErr(403, "관리자만 할 수 있습니다."))
	}
}

func yearParam(c *Ctx) int64 {
	v, has := c.Q("year")
	f := float64(nowUTC().Year())
	if has {
		f = jsNumberOf(v)
	}
	if math.IsNaN(f) || f != math.Trunc(f) || f < 2000 || f > 2100 {
		panic(statusErr(400, "연도가 올바르지 않습니다."))
	}
	return int64(f)
}

func dateParam(v string) time.Time {
	if !ymdRe.MatchString(v) {
		panic(statusErr(400, "날짜는 YYYY-MM-DD 형식이어야 합니다."))
	}
	t, err := time.Parse("2006-01-02", v)
	if err != nil || t.Format("2006-01-02") != v {
		panic(statusErr(400, "없는 날짜입니다."))
	}
	return t
}

func holidayBody(h *MPublicHolidays) O {
	return obj("date", ld(h.HolidayDate), "name", h.Name, "substitute", h.Substitute != nil && *h.Substitute, "source", h.Source)
}

type parsedHoliday struct {
	date, name string
	sub        bool
}

// parseHolidayResponse — 특일 정보 getRestDeInfo JSON
func parseHolidayResponse(raw any) ([]parsedHoliday, error) {
	m, _ := raw.(map[string]any)
	res, _ := m["response"].(map[string]any)
	hdr, _ := res["header"].(map[string]any)
	if code, has := hdr["resultCode"]; has && code != nil && fmt.Sprint(code) != "00" {
		msg := ""
		if v, has := hdr["resultMsg"]; has && v != nil {
			msg = fmt.Sprint(v)
		}
		return nil, fmt.Errorf("%s", strings.TrimSpace(fmt.Sprintf("공휴일 API 오류: %v %s", code, msg)))
	}
	body, _ := res["body"].(map[string]any)
	items, _ := body["items"].(map[string]any)
	if items == nil {
		return nil, nil
	}
	var list []any
	switch x := items["item"].(type) {
	case []any:
		list = x
	case map[string]any:
		list = []any{x}
	}
	out := []parsedHoliday{}
	for _, it := range list {
		o, _ := it.(map[string]any)
		if o == nil || o["isHoliday"] != "Y" || o["locdate"] == nil {
			continue
		}
		name, _ := o["dateName"].(string)
		if name == "" {
			continue
		}
		d := fmt.Sprint(o["locdate"])
		if !digit8.MatchString(d) {
			continue
		}
		name = jsSlice(jsTrim(name), 0, 50)
		out = append(out, parsedHoliday{d[0:4] + "-" + d[4:6] + "-" + d[6:8], name, strings.Contains(name, "대체")})
	}
	return out, nil
}

func pollVotingOpen(p *MOutingPolls) bool {
	at := nowUTC()
	return p.Status == "OPEN" && !p.StartsAt.After(at) && at.Before(p.EndsAt)
}

func mustPoll(c *Ctx, id int64) *MOutingPolls {
	p := one[MOutingPolls](c, `SELECT * FROM outing_polls WHERE id=$1`, id)
	if p == nil {
		panic(statusErr(404, "출사 투표를 찾을 수 없습니다."))
	}
	return p
}

func pollSummary(p *MOutingPolls) O {
	return obj("id", p.Id, "year", p.PollYear, "month", p.PollMonth, "title", p.Title, "description", nv(p.Description), "region", nv(p.Region),
		"status", p.Status, "votingOpen", pollVotingOpen(p), "startsAt", ldt(p.StartsAt), "endsAt", ldt(p.EndsAt),
		"minParticipants", nv(p.MinParticipants), "maxParticipants", nv(p.MaxParticipants),
		"confirmedOptionId", nv(p.ConfirmedOptionId), "gatheringId", nv(p.GatheringId), "createdBy", p.CreatedBy, "createdAt", ldt(p.CreatedAt))
}

func appendO(base O, kv ...any) O {
	out := append(O{}, base...)
	return append(out, obj(kv...)...)
}

func pollDetail(c *Ctx, id int64, member *int64) O {
	p := mustPoll(c, id)
	options := all[MOutingPollOptions](c, `SELECT * FROM outing_poll_options WHERE poll_id=$1 ORDER BY option_date ASC`, p.Id)
	type cnt struct {
		OptionId     int64  `db:"option_id"`
		Availability string `db:"availability"`
		N            int64  `db:"n"`
	}
	counts := map[string]int64{}
	for _, r := range all[cnt](c, `SELECT option_id, availability, count(*) AS n FROM outing_poll_votes WHERE poll_id=$1 GROUP BY option_id, availability`, p.Id) {
		counts[fmt.Sprintf("%d:%s", r.OptionId, r.Availability)] = r.N
	}
	voters := count(c, `SELECT count(DISTINCT member_id) FROM outing_poll_votes WHERE poll_id=$1`, p.Id)
	mine := []MOutingPollVotes{}
	if member != nil {
		mine = all[MOutingPollVotes](c, `SELECT * FROM outing_poll_votes WHERE poll_id=$1 AND member_id=$2`, p.Id, *member)
	}
	mineBy := map[int64]string{}
	var lastAt *time.Time
	for i := range mine {
		mineBy[mine[i].OptionId] = mine[i].Availability
		if lastAt == nil || mine[i].UpdatedAt.After(*lastAt) {
			lastAt = &mine[i].UpdatedAt
		}
	}
	opts := []O{}
	type el struct {
		id, avail int64
	}
	eligible := []el{}
	var top int64
	for _, o := range options {
		a, u := counts[fmt.Sprintf("%d:AVAILABLE", o.Id)], counts[fmt.Sprintf("%d:UNAVAILABLE", o.Id)]
		var my any
		if v, has := mineBy[o.Id]; has {
			my = v
		}
		opts = append(opts, obj("id", o.Id, "date", ld(o.OptionDate), "dayKind", o.DayKind, "label", nv(o.Label), "available", a, "unavailable", u, "mine", my))
		if a > 0 && (p.MinParticipants == nil || a >= int64(*p.MinParticipants)) {
			eligible = append(eligible, el{o.Id, a})
			if a > top {
				top = a
			}
		}
	}
	rec := []int64{}
	if top > 0 {
		for _, e := range eligible {
			if e.avail == top {
				rec = append(rec, e.id)
			}
		}
	}
	return appendO(pollSummary(p), "voterCount", voters, "options", opts, "recommended", rec, "myRespondedAt", ldtP(lastAt))
}

func checkPollCounts(min, max *int64) {
	if min != nil && *min < 1 {
		panic(statusErr(400, "최소 인원은 1명 이상이어야 합니다."))
	}
	if max != nil && *max < 1 {
		panic(statusErr(400, "최대 인원은 1명 이상이어야 합니다."))
	}
	if min != nil && max != nil && *min > *max {
		panic(statusErr(400, "최소 인원이 최대 인원보다 클 수 없습니다."))
	}
}

func dayKindOf(d time.Time) string {
	switch d.Weekday() {
	case time.Saturday:
		return "SAT"
	case time.Sunday:
		return "SUN"
	}
	return "WEEKDAY"
}

func stripSlice(s *string, n int) *string {
	v := stripP(s)
	if v == nil {
		return nil
	}
	t := jsSlice(*v, 0, n)
	return &t
}

func pollAudience(c *Ctx, exclude *int64) []int64 {
	since := nowUTC().Add(-183 * 24 * time.Hour)
	seen := map[int64]bool{}
	out := []int64{}
	add := func(ids []int64) {
		for _, m := range ids {
			if !seen[m] {
				seen[m] = true
				out = append(out, m)
			}
		}
	}
	add(col[int64](c, `SELECT p.member_id FROM gathering_participants p JOIN gatherings g ON g.id = p.gathering_id WHERE g.start_date_time >= $1 AND p.status='PARTICIPATING' ORDER BY p.id`, since))
	if exclude != nil {
		add(col[int64](c, `SELECT DISTINCT member_id FROM outing_poll_votes WHERE poll_id <> $1 ORDER BY member_id`, *exclude))
	} else {
		add(col[int64](c, `SELECT DISTINCT member_id FROM outing_poll_votes ORDER BY member_id`))
	}
	return out
}

func pollNonResponders(c *Ctx, pollID int64) []int64 {
	responded := map[int64]bool{}
	for _, m := range col[int64](c, `SELECT DISTINCT member_id FROM outing_poll_votes WHERE poll_id=$1`, pollID) {
		responded[m] = true
	}
	out := []int64{}
	for _, m := range pollAudience(c, &pollID) {
		if !responded[m] {
			out = append(out, m)
		}
	}
	return out
}

// runOutingPollBatch — 배치(10분): 마감 지난 OPEN 마감, 24시간 안 마감이면 미응답자 알림 1회
func (s *Server) runOutingPollBatch(c *Ctx) O {
	at := nowUTC()
	closed := exec(c, `UPDATE outing_polls SET status='CLOSED', updated_at=$1 WHERE status='OPEN' AND ends_at <= $1`, at)
	soon := all[MOutingPolls](c, `SELECT * FROM outing_polls WHERE status='OPEN' AND ends_at > $1 AND ends_at <= $2 AND closing_notified IS NULL`, at, at.Add(24*time.Hour))
	for i := range soon {
		p := &soon[i]
		for _, m := range pollNonResponders(c, p.Id) {
			s.notifySafe(c, m, pollGatheringID, "POLL_CLOSING", p.Title+" 투표가 24시간 안에 마감돼요.", &p.Id)
		}
		exec(c, `UPDATE outing_polls SET closing_notified=true WHERE id=$1`, p.Id)
	}
	if closed > 0 || len(soon) > 0 {
		log.Printf("[OUTING_POLL] 배치: 자동 마감 %d, 마감 임박 알림 %d", closed, len(soon))
	}
	return obj("closed", closed, "closingNotified", len(soon))
}

func init() {
	register(func(s *Server) {
		// ── 공휴일 ──
		s.handle("GET /api/outing/holidays", public, func(c *Ctx) any {
			y := yearParam(c)
			rows := all[MPublicHolidays](c, `SELECT * FROM public_holidays WHERE holiday_date >= $1 AND holiday_date <= $2 ORDER BY holiday_date ASC`,
				time.Date(int(y), 1, 1, 0, 0, 0, 0, time.UTC), time.Date(int(y), 12, 31, 0, 0, 0, 0, time.UTC))
			out := []O{}
			for i := range rows {
				out = append(out, holidayBody(&rows[i]))
			}
			return out
		})

		s.handle("POST /api/outing/holidays/import", authed, func(c *Ctx) any {
			requireAdminMsg(c)
			y := yearParam(c)
			key := os.Getenv("HOLIDAY_API_KEY")
			if key == "" {
				panic(statusErr(503, "공휴일 API 키(HOLIDAY_API_KEY)가 설정되지 않았습니다. 관리자 화면에서 공휴일을 직접 등록하거나 서버에 키를 설정해 주세요."))
			}
			base := os.Getenv("HOLIDAY_API_URL")
			if base == "" {
				base = "https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo"
			}
			client := &http.Client{Timeout: 10 * time.Second}
			found := []parsedHoliday{}
			for m := 1; m <= 12; m++ {
				url := fmt.Sprintf("%s?serviceKey=%s&solYear=%d&solMonth=%02d&_type=json&numOfRows=50", base, key, y, m)
				var raw any
				err := func() error {
					r, err := client.Get(url)
					if err != nil {
						return err
					}
					defer r.Body.Close()
					if r.StatusCode < 200 || r.StatusCode > 299 {
						return fmt.Errorf("HTTP %d", r.StatusCode)
					}
					return json.NewDecoder(r.Body).Decode(&raw)
				}()
				if err != nil {
					log.Printf("[WARN] [HOLIDAY] %d-%d 가져오기 실패: %v", y, m, err)
					panic(statusErr(502, fmt.Sprintf("공휴일 API 호출에 실패했습니다(%d년 %d월). 잠시 후 다시 시도하거나 직접 등록해 주세요.", y, m)))
				}
				hs, err := parseHolidayResponse(raw)
				if err != nil {
					panic(statusErr(502, err.Error()))
				}
				found = append(found, hs...)
			}
			for _, h := range found {
				var sub any
				if h.sub {
					sub = true
				}
				exec(c, `INSERT INTO public_holidays (holiday_date, name, substitute, source, created_at) VALUES ($1,$2,$3,'API',$4)
					ON CONFLICT (holiday_date) DO UPDATE SET name=EXCLUDED.name, substitute=EXCLUDED.substitute, source='API'`, dateParam(h.date), h.name, sub, nowUTC())
			}
			log.Printf("[HOLIDAY] %d년 공휴일 %d건 가져옴", y, len(found))
			return obj("year", y, "imported", len(found))
		})

		s.handle("POST /api/outing/holidays", authed, func(c *Ctx) any {
			requireAdminMsg(c)
			b := c.Body()
			date := jsonLocalDate(b["date"], "date")
			var name string
			if v := jsonString(b["name"], "name"); v != nil {
				name = jsTrim(tagRe.ReplaceAllString(*v, ""))
			}
			if date == nil {
				panic(statusErr(400, "날짜는 필수입니다."))
			}
			if name == "" {
				panic(statusErr(400, "공휴일 이름은 필수입니다."))
			}
			sub := jsonBool(b["substitute"], "substitute")
			if count(c, `SELECT count(*) FROM public_holidays WHERE holiday_date=$1`, *date) > 0 {
				panic(statusErr(409, "이미 등록된 날짜입니다."))
			}
			var sv any
			if sub != nil && *sub {
				sv = true
			}
			id := insertID(c, `INSERT INTO public_holidays (holiday_date, name, substitute, source, created_at) VALUES ($1,$2,$3,'MANUAL',$4) RETURNING id`,
				*date, jsSlice(name, 0, 50), sv, nowUTC())
			return holidayBody(one[MPublicHolidays](c, `SELECT * FROM public_holidays WHERE id=$1`, id))
		})

		s.handle("DELETE /api/outing/holidays/{date}", authed, func(c *Ctx) any {
			requireAdminMsg(c)
			d := dateParam(c.Path("date"))
			if exec(c, `DELETE FROM public_holidays WHERE holiday_date=$1`, d) == 0 {
				panic(statusErr(404, "등록된 공휴일이 아닙니다."))
			}
			return noBody(c)
		})

		// ── 월간 출사 투표 ──
		s.handle("GET /api/outing/polls", public, func(c *Ctx) any {
			y := yearParam(c)
			polls := all[MOutingPolls](c, `SELECT * FROM outing_polls WHERE poll_year=$1 ORDER BY poll_month ASC`, y)
			out := []O{}
			if len(polls) == 0 {
				return out
			}
			ids, conf := []int64{}, []int64{}
			for _, p := range polls {
				ids = append(ids, p.Id)
				if p.ConfirmedOptionId != nil {
					conf = append(conf, *p.ConfirmedOptionId)
				}
			}
			voters := groupCounts(c, `SELECT poll_id, count(DISTINCT member_id) FROM outing_poll_votes WHERE poll_id = ANY($1) GROUP BY poll_id`, ids)
			optCounts := groupCounts(c, `SELECT poll_id, count(*) FROM outing_poll_options WHERE poll_id = ANY($1) GROUP BY poll_id`, ids)
			confBy := map[int64]time.Time{}
			if len(conf) > 0 {
				for _, o := range all[MOutingPollOptions](c, `SELECT * FROM outing_poll_options WHERE id = ANY($1)`, conf) {
					confBy[o.Id] = o.OptionDate
				}
			}
			for i := range polls {
				p := &polls[i]
				var cd any
				if p.ConfirmedOptionId != nil {
					if d, has := confBy[*p.ConfirmedOptionId]; has {
						cd = ld(d)
					}
				}
				out = append(out, appendO(pollSummary(p), "voterCount", voters[p.Id], "optionCount", optCounts[p.Id], "confirmedDate", cd))
			}
			return out
		})

		s.handle("GET /api/outing/polls/{id}", public, func(c *Ctx) any {
			var m *int64
			if c.User != nil {
				m = &c.User.ID
			}
			return pollDetail(c, c.PathLong("id"), m)
		})

		s.handle("POST /api/outing/polls", authed, func(c *Ctx) any {
			requireAdminMsg(c)
			b := c.Body()
			year, month := jsonInt(b["year"], "year"), jsonInt(b["month"], "month")
			if year == nil || month == nil {
				panic(statusErr(400, "연도와 월은 필수입니다."))
			}
			title, desc, region := jsonString(b["title"], "title"), jsonString(b["description"], "description"), jsonString(b["region"], "region")
			startsAt, endsAt := jsonLocalDateTime(b["startsAt"], "startsAt"), jsonLocalDateTime(b["endsAt"], "endsAt")
			minP, maxP := jsonInt(b["minParticipants"], "minParticipants"), jsonInt(b["maxParticipants"], "maxParticipants")
			y, mo := *year, *month
			if y < 2024 || y > 2100 {
				panic(statusErr(400, "연도가 올바르지 않습니다."))
			}
			if mo < 1 || mo > 12 {
				panic(statusErr(400, "월은 1~12 사이여야 합니다."))
			}
			if count(c, `SELECT count(*) FROM outing_polls WHERE poll_year=$1 AND poll_month=$2`, y, mo) > 0 {
				panic(statusErr(409, fmt.Sprintf("%d년 %d월 출사 투표가 이미 있습니다.", y, mo)))
			}
			checkPollCounts(minP, maxP)
			at := nowUTC()
			first := time.Date(int(y), time.Month(mo), 1, 0, 0, 0, 0, time.UTC)
			st := at
			if startsAt != nil {
				st = *startsAt
			}
			var en time.Time
			if endsAt != nil {
				en = *endsAt
			} else if first.After(at) {
				en = first
			} else {
				en = at.Add(7 * 24 * time.Hour)
			}
			if !st.Before(en) {
				panic(statusErr(400, "투표 시작 시각은 마감 시각보다 이전이어야 합니다."))
			}
			t := fmt.Sprintf("%d년 %d월 출사", y, mo)
			if v := stripSlice(title, 100); v != nil {
				t = *v
			}
			pid := insertID(c, `INSERT INTO outing_polls (poll_year, poll_month, title, description, region, status, starts_at, ends_at, min_participants, max_participants, created_by, created_at, updated_at)
				VALUES ($1,$2,$3,$4,$5,'OPEN',$6,$7,$8,$9,$10,$11,$11) RETURNING id`,
				y, mo, t, nv(stripP(desc)), nv(stripSlice(region, 50)), st, en, nv(minP), nv(maxP), c.User.ID, at)
			last := first.AddDate(0, 1, -1)
			hol := map[string]string{}
			for _, h := range all[MPublicHolidays](c, `SELECT * FROM public_holidays WHERE holiday_date >= $1 AND holiday_date <= $2`, first, last) {
				hol[ld(h.HolidayDate)] = h.Name
			}
			n := 0
			for d := first; !d.After(last); d = d.AddDate(0, 0, 1) {
				name, isHol := hol[ld(d)]
				kind := dayKindOf(d)
				if isHol || kind != "WEEKDAY" {
					var label any
					if isHol {
						kind, label = "HOLIDAY", name
					}
					exec(c, `INSERT INTO outing_poll_options (poll_id, option_date, day_kind, label, created_at) VALUES ($1,$2,$3,$4,$5)`, pid, d, kind, label, at)
					n++
				}
			}
			log.Printf("[OUTING_POLL] 생성: id=%d %d-%d, 후보 %d개, by=%d", pid, y, mo, n, c.User.ID)
			for _, m := range pollAudience(c, &pid) {
				s.notifySafe(c, m, pollGatheringID, "POLL_OPENED", t+" 투표가 시작됐어요. 가능한 날짜를 알려 주세요.", &pid)
			}
			return pollDetail(c, pid, &c.User.ID)
		})

		s.handle("PUT /api/outing/polls/{id}", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			requireAdminMsg(c)
			b := c.Body()
			has := func(k string) bool { _, h := b[k]; return h }
			title := jsonString(b["title"], "title")
			var desc, region *string
			if has("description") {
				desc = jsonString(b["description"], "description")
			}
			if has("region") {
				region = jsonString(b["region"], "region")
			}
			endsAt := jsonLocalDateTime(b["endsAt"], "endsAt")
			var minIn, maxIn *int64
			if has("minParticipants") {
				minIn = jsonInt(b["minParticipants"], "minParticipants")
			}
			if has("maxParticipants") {
				maxIn = jsonInt(b["maxParticipants"], "maxParticipants")
			}
			p := mustPoll(c, id)
			if p.Status == "CONFIRMED" {
				panic(statusErr(400, "확정된 투표는 수정할 수 없습니다."))
			}
			i2p := func(v *int) *int64 {
				if v == nil {
					return nil
				}
				n := int64(*v)
				return &n
			}
			minP, maxP := i2p(p.MinParticipants), i2p(p.MaxParticipants)
			if has("minParticipants") {
				minP = minIn
			}
			if has("maxParticipants") {
				maxP = maxIn
			}
			checkPollCounts(minP, maxP)
			if endsAt != nil && !p.StartsAt.Before(*endsAt) {
				panic(statusErr(400, "마감 시각은 투표 시작 시각 이후여야 합니다."))
			}
			d := &colSet{}
			if title != nil {
				t := p.Title
				if v := stripSlice(title, 100); v != nil {
					t = *v
				}
				d.set("title", t)
			}
			if has("description") {
				d.set("description", nv(stripP(desc)))
			}
			if has("region") {
				d.set("region", nv(stripSlice(region, 50)))
			}
			if endsAt != nil {
				d.set("ends_at", *endsAt)
				d.set("closing_notified", nil)
			}
			d.set("min_participants", nv(minP))
			d.set("max_participants", nv(maxP))
			d.set("updated_at", nowUTC())
			sets, args := []string{}, []any{}
			for i, col := range d.cols {
				args = append(args, d.vals[i])
				sets = append(sets, fmt.Sprintf("%s=$%d", col, len(args)))
			}
			args = append(args, p.Id)
			exec(c, fmt.Sprintf(`UPDATE outing_polls SET %s WHERE id=$%d`, strings.Join(sets, ", "), len(args)), args...)
			return pollDetail(c, id, nil)
		})

		s.handle("POST /api/outing/polls/{id}/options", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			requireAdminMsg(c)
			date := jsonLocalDate(c.Body()["date"], "date")
			if date == nil {
				panic(statusErr(400, "날짜는 필수입니다."))
			}
			p := mustPoll(c, id)
			if p.Status == "CONFIRMED" {
				panic(statusErr(400, "확정된 투표에는 날짜를 추가할 수 없습니다."))
			}
			if date.Year() != p.PollYear || int(date.Month()) != p.PollMonth {
				panic(statusErr(400, fmt.Sprintf("%d년 %d월 날짜만 추가할 수 있습니다.", p.PollYear, p.PollMonth)))
			}
			if count(c, `SELECT count(*) FROM outing_poll_options WHERE poll_id=$1 AND option_date=$2`, p.Id, *date) > 0 {
				panic(statusErr(409, "이미 후보에 있는 날짜입니다."))
			}
			kind := dayKindOf(*date)
			var label any
			if h := one[MPublicHolidays](c, `SELECT * FROM public_holidays WHERE holiday_date=$1`, *date); h != nil {
				kind, label = "HOLIDAY", h.Name
			}
			exec(c, `INSERT INTO outing_poll_options (poll_id, option_date, day_kind, label, created_at) VALUES ($1,$2,$3,$4,$5)`, p.Id, *date, kind, label, nowUTC())
			return pollDetail(c, id, nil)
		})

		s.handle("DELETE /api/outing/polls/{id}/options/{optionId}", authed, func(c *Ctx) any {
			id, oid := c.PathLong("id"), c.PathLong("optionId")
			requireAdminMsg(c)
			p := mustPoll(c, id)
			if p.Status == "CONFIRMED" {
				panic(statusErr(400, "확정된 투표의 날짜는 지울 수 없습니다."))
			}
			o := one[MOutingPollOptions](c, `SELECT * FROM outing_poll_options WHERE id=$1 AND poll_id=$2`, oid, p.Id)
			if o == nil {
				panic(statusErr(404, "후보 날짜를 찾을 수 없습니다."))
			}
			c.Tx(func() {
				exec(c, `DELETE FROM outing_poll_votes WHERE option_id=$1`, o.Id)
				exec(c, `DELETE FROM outing_poll_options WHERE id=$1`, o.Id)
			})
			return pollDetail(c, id, nil)
		})

		s.handle("PUT /api/outing/polls/{id}/votes", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			raw, isArr := c.Body()["votes"].([]any)
			if !isArr {
				panic(statusErr(400, "votes 목록이 필요합니다."))
			}
			type vote struct {
				option int64
				avail  *string
			}
			votes := []vote{}
			for i, v := range raw {
				o, _ := v.(map[string]any)
				oid := jsonLong(o["optionId"], fmt.Sprintf("votes[%d].optionId", i))
				if oid == nil {
					panic(statusErr(400, "optionId가 필요합니다."))
				}
				votes = append(votes, vote{*oid, jsonString(o["availability"], fmt.Sprintf("votes[%d].availability", i))})
			}
			p := mustPoll(c, id)
			if !pollVotingOpen(p) {
				if p.Status == "CONFIRMED" {
					panic(statusErr(400, "이미 날짜가 확정된 투표입니다."))
				}
				panic(statusErr(400, "투표 기간이 아닙니다."))
			}
			if len(votes) == 0 {
				panic(statusErr(400, "응답할 날짜를 골라 주세요."))
			}
			if len(votes) > 31 {
				panic(statusErr(400, "한 번에 31개 날짜까지 응답할 수 있습니다."))
			}
			ids, seen := []int64{}, map[int64]bool{}
			for _, v := range votes {
				if !seen[v.option] {
					seen[v.option] = true
					ids = append(ids, v.option)
				}
			}
			if len(ids) != len(votes) {
				panic(statusErr(400, "같은 날짜가 두 번 들어 있습니다."))
			}
			if count(c, `SELECT count(*) FROM outing_poll_options WHERE id = ANY($1) AND poll_id=$2`, ids, p.Id) != int64(len(ids)) {
				panic(statusErr(400, "이 투표의 날짜가 아닌 항목이 있습니다."))
			}
			for _, v := range votes {
				if v.avail != nil && !pollAvl[*v.avail] {
					panic(statusErr(400, "응답은 AVAILABLE 또는 UNAVAILABLE이어야 합니다."))
				}
			}
			at := nowUTC()
			c.Tx(func() {
				for _, v := range votes {
					if v.avail == nil {
						exec(c, `DELETE FROM outing_poll_votes WHERE option_id=$1 AND member_id=$2`, v.option, c.User.ID)
						continue
					}
					exec(c, `INSERT INTO outing_poll_votes (poll_id, option_id, member_id, availability, updated_at) VALUES ($1,$2,$3,$4,$5)
						ON CONFLICT (option_id, member_id) DO UPDATE SET availability=EXCLUDED.availability, updated_at=EXCLUDED.updated_at`, p.Id, v.option, c.User.ID, *v.avail, at)
				}
			})
			return pollDetail(c, id, &c.User.ID)
		})

		s.handle("POST /api/outing/polls/{id}/close", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			requireAdminMsg(c)
			p := mustPoll(c, id)
			if p.Status != "OPEN" {
				panic(statusErr(400, "투표 중인 투표만 마감할 수 있습니다."))
			}
			exec(c, `UPDATE outing_polls SET status='CLOSED', updated_at=$1 WHERE id=$2`, nowUTC(), p.Id)
			log.Printf("[OUTING_POLL] 마감: id=%d", p.Id)
			return pollDetail(c, id, nil)
		})

		s.handle("POST /api/outing/polls/{id}/reopen", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			requireAdminMsg(c)
			p := mustPoll(c, id)
			if p.Status != "CLOSED" {
				panic(statusErr(400, "마감된 투표만 다시 열 수 있습니다."))
			}
			if !p.EndsAt.After(nowUTC()) {
				panic(statusErr(400, "마감 시각이 지났습니다. 마감 시각을 먼저 늦춰 주세요."))
			}
			exec(c, `UPDATE outing_polls SET status='OPEN', updated_at=$1 WHERE id=$2`, nowUTC(), p.Id)
			return pollDetail(c, id, nil)
		})

		s.handle("POST /api/outing/polls/{id}/confirm", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			requireAdminMsg(c)
			b := c.Body()
			optionID := jsonLong(b["optionId"], "optionId")
			if optionID == nil {
				panic(statusErr(400, "확정할 날짜(optionId)가 필요합니다."))
			}
			title, location := jsonString(b["title"], "title"), jsonString(b["location"], "location")
			startT, endT := jsonString(b["startTime"], "startTime"), jsonString(b["endTime"], "endTime")
			maxIn := jsonInt(b["maxParticipants"], "maxParticipants")
			desc := jsonString(b["description"], "description")
			p := mustPoll(c, id)
			if p.Status == "CONFIRMED" {
				panic(statusErr(409, "이미 확정된 투표입니다."))
			}
			o := one[MOutingPollOptions](c, `SELECT * FROM outing_poll_options WHERE id=$1 AND poll_id=$2`, *optionID, p.Id)
			if o == nil {
				panic(statusErr(404, "후보 날짜를 찾을 수 없습니다."))
			}
			hm := func(s *string, name string) (int, int) {
				v := ""
				if s != nil {
					v = *s
				}
				m := hhmm24Re.FindStringSubmatch(v)
				if m == nil {
					panic(statusErr(400, name+"은 HH:MM 형식이어야 합니다."))
				}
				h, _ := strconv.Atoi(m[1])
				mi, _ := strconv.Atoi(m[2])
				return h, mi
			}
			sh, sm := hm(startT, "집합 시각")
			eh, em := hm(endT, "종료 시각")
			d := o.OptionDate.UTC()
			at := func(h, mi int) time.Time { return time.Date(d.Year(), d.Month(), d.Day(), h, mi, 0, 0, time.UTC) }
			start, end := at(sh, sm), at(eh, em)
			if !start.After(nowUTC()) {
				panic(statusErr(400, "이미 지난 날짜·시각으로는 확정할 수 없습니다."))
			}
			dayBefore := time.Date(d.Year(), d.Month(), d.Day()-1, 18, 0, 0, 0, time.UTC)
			recruit := start
			if dayBefore.After(nowUTC()) {
				recruit = dayBefore
			}
			available := col[int64](c, `SELECT member_id FROM outing_poll_votes WHERE option_id=$1 AND availability='AVAILABLE' ORDER BY id`, o.Id)
			var maxP int64
			switch {
			case maxIn != nil:
				maxP = *maxIn
			case p.MaxParticipants != nil:
				maxP = int64(*p.MaxParticipants)
			default:
				maxP = int64(len(available))
				if maxP < 10 {
					maxP = 10
				}
			}
			var minP *int64
			if p.MinParticipants != nil && int64(*p.MinParticipants) <= maxP {
				n := int64(*p.MinParticipants)
				minP = &n
			}
			r := gatheringReq{}
			r.title = stripP(title)
			if r.title == nil {
				r.title = &p.Title
			}
			r.description = stripP(desc)
			if r.description == nil {
				r.description = p.Description
			}
			r.location = location
			r.start, r.end, r.recruitEnd = &start, &end, &recruit
			r.max, r.min = &maxP, minP
			gid := s.createGathering(c, r)
			exec(c, `UPDATE outing_polls SET status='CONFIRMED', confirmed_option_id=$1, gathering_id=$2, updated_at=$3 WHERE id=$4`, o.Id, gid, nowUTC(), p.Id)
			label := fmt.Sprintf("%d월 %d일", int(d.Month()), d.Day())
			for _, m := range available {
				s.notifySafe(c, m, gid, "POLL_CONFIRMED", fmt.Sprintf("%s 날짜가 %s로 확정됐어요. 참가 신청을 해 주세요.", p.Title, label), &p.Id)
			}
			log.Printf("[OUTING_POLL] 확정: id=%d → gathering=%d, %s, by=%d", p.Id, gid, ld(d), c.User.ID)
			return obj("pollId", p.Id, "gatheringId", gid)
		})

		s.handle("POST /api/outing/polls/{id}/remind", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			requireAdminMsg(c)
			p := mustPoll(c, id)
			if !pollVotingOpen(p) {
				panic(statusErr(400, "투표 중일 때만 리마인드를 보낼 수 있습니다."))
			}
			targets := pollNonResponders(c, p.Id)
			for _, m := range targets {
				s.notifySafe(c, m, pollGatheringID, "POLL_REMIND", p.Title+" 투표에 아직 응답하지 않으셨어요.", &p.Id)
			}
			return obj("sent", len(targets))
		})

		s.handle("DELETE /api/outing/polls/{id}", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			requireAdminMsg(c)
			p := mustPoll(c, id)
			if p.Status == "CONFIRMED" {
				panic(statusErr(400, "확정된 투표는 삭제할 수 없습니다."))
			}
			c.Tx(func() {
				exec(c, `DELETE FROM outing_poll_votes WHERE poll_id=$1`, p.Id)
				exec(c, `DELETE FROM outing_poll_options WHERE poll_id=$1`, p.Id)
				exec(c, `DELETE FROM outing_polls WHERE id=$1`, p.Id)
			})
			log.Printf("[OUTING_POLL] 삭제: id=%d", p.Id)
			return noBody(c)
		})
	})
}

var _ = sort.Ints
