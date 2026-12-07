package api

// 공연·전시 모임 예매 정보·좌석 메모·오픈 알림 — TS gathering-ticket.service.ts, vendor-time.ts

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"
)

const performance = "PERFORMANCE"

var alertKinds = []string{"DAY", "HOUR", "SOON"}
var alertType = map[string]string{"DAY": "TICKET_OPEN_DAY", "HOUR": "TICKET_OPEN_HOUR", "SOON": "TICKET_OPEN_SOON"}
var checklistKeys = []string{"LOGIN", "VERIFY", "PAYMENT", "ROUND", "TOGETHER", "FANCLUB"}
var resultStates = []string{"GOT", "FAILED", "WAITING"}

func cleanTags(s string) string { return javaTrim(tagRe.ReplaceAllString(s, "")) }

func isPerf(g *MGatherings) bool { return g.Category != nil && *g.Category == performance }

type ticketPhaseIn struct {
	name    string
	opensAt time.Time
}

type ticketInput struct {
	category    *string
	vendor, url *string
	phases      []ticketPhaseIn
	phasesGiven bool
}

func validHTTPURL(s string) bool {
	u, err := url.Parse(s)
	if err != nil {
		return false
	}
	sc := strings.ToLower(u.Scheme)
	if sc != "http" && sc != "https" {
		return false
	}
	return u.Host != "" || strings.TrimLeft(u.Opaque, "/") != ""
}

func readTicketInput(b map[string]any) ticketInput {
	var in ticketInput
	if raw := jsonString(b["category"], "category"); raw != nil && !javaIsBlank(raw) {
		c := strings.ToUpper(jsTrim(*raw))
		if c != "OUTING" && c != performance {
			panic(statusErr(400, "모임 종류는 출사 또는 공연·전시만 고를 수 있습니다."))
		}
		in.category = &c
	}
	if v := jsonString(b["ticketVendor"], "ticketVendor"); v != nil {
		x := cleanTags(*v)
		if jsLen(x) > 50 {
			panic(statusErr(400, "예매처 이름은 50자 이하로 적어 주세요."))
		}
		in.vendor = &x
	}
	if u := jsonString(b["ticketUrl"], "ticketUrl"); u != nil {
		x := jsTrim(*u)
		in.url = &x
		if x != "" {
			if jsLen(x) > 500 {
				panic(statusErr(400, "예매 링크는 500자 이하여야 합니다."))
			}
			if !validHTTPURL(x) {
				panic(statusErr(400, "예매 링크는 http 또는 https 주소여야 합니다."))
			}
		}
	}
	if raw, has := b["ticketPhases"]; has && raw != nil {
		arr, isArr := raw.([]any)
		if !isArr {
			panic(fmt.Errorf("Cannot deserialize ticketPhases"))
		}
		if len(arr) > 4 {
			panic(statusErr(400, "예매 단계는 4개까지 적을 수 있습니다."))
		}
		in.phasesGiven = true
		in.phases = []ticketPhaseIn{}
		for _, p := range arr {
			o, _ := p.(map[string]any)
			n := jsonString(o["name"], "name")
			name := ""
			if n != nil {
				name = cleanTags(*n)
			}
			if name == "" {
				panic(statusErr(400, "예매 단계 이름을 적어 주세요."))
			}
			if jsLen(name) > 30 {
				panic(statusErr(400, "예매 단계 이름은 30자 이하로 적어 주세요."))
			}
			at := jsonLocalDateTime(o["opensAt"], "opensAt")
			if at == nil {
				panic(statusErr(400, "예매 오픈 시각을 적어 주세요."))
			}
			in.phases = append(in.phases, ticketPhaseIn{name, *at})
		}
	}
	return in
}

func checkPhases(ps []ticketPhaseIn, start time.Time) {
	for _, p := range ps {
		if !p.opensAt.Before(start) {
			panic(statusErr(400, "예매 오픈 시각은 모임 시작 시간 이전이어야 합니다."))
		}
	}
}

func replacePhases(c *Ctx, gid int64, ps []ticketPhaseIn) {
	exec(c, `DELETE FROM gathering_ticket_phases WHERE gathering_id=$1`, gid)
	sorted := append([]ticketPhaseIn{}, ps...)
	sort.SliceStable(sorted, func(i, j int) bool { return sorted[i].opensAt.Before(sorted[j].opensAt) })
	t := nowUTC()
	for i, p := range sorted {
		exec(c, `INSERT INTO gathering_ticket_phases (gathering_id, name, opens_at, sort_order, created_at) VALUES ($1,$2,$3,$4,$5)`, gid, p.name, p.opensAt, i, t)
	}
}

func phasesByGathering(c *Ctx, ids []int64) map[int64][]O {
	out := map[int64][]O{}
	if len(ids) == 0 {
		return out
	}
	for _, r := range all[MGatheringTicketPhases](c, `SELECT * FROM gathering_ticket_phases WHERE gathering_id = ANY($1) ORDER BY sort_order ASC, id ASC`, ids) {
		out[r.GatheringId] = append(out[r.GatheringId], obj("id", r.Id, "name", r.Name, "opensAt", ldt(r.OpensAt)))
	}
	return out
}

// ── items_json ──

type seatItem struct {
	Zone string  `json:"zone"`
	Note *string `json:"note"`
}
type seatResult struct {
	State string  `json:"state"`
	Zone  *string `json:"zone"`
	Count *int64  `json:"count"`
}
type planJSON struct {
	Items     []seatItem  `json:"items"`
	Alerts    []string    `json:"alerts"`
	Checklist []string    `json:"checklist"`
	Result    *seatResult `json:"result"`
	Round     *string     `json:"round"`
	Price     *string     `json:"price"`
}

func filterKnown(keys []string, raw []any) []string {
	out := []string{}
	for _, k := range keys {
		for _, x := range raw {
			if s, isStr := x.(string); isStr && s == k {
				out = append(out, k)
				break
			}
		}
	}
	return out
}

func readPlanJSON(js *string) planJSON {
	p := planJSON{Items: []seatItem{}, Checklist: []string{}}
	if js == nil || *js == "" {
		return p
	}
	var v any
	if err := json.Unmarshal([]byte(*js), &v); err != nil {
		return p
	}
	var o map[string]any
	var raw []any
	switch x := v.(type) {
	case []any:
		raw = x
	case map[string]any:
		o = x
		raw, _ = x["items"].([]any)
	}
	for _, it := range raw {
		m, _ := it.(map[string]any)
		z, isStr := m["zone"].(string)
		if !isStr {
			continue
		}
		var note *string
		if n, isStr := m["note"].(string); isStr {
			note = &n
		}
		p.Items = append(p.Items, seatItem{z, note})
	}
	if o != nil {
		if a, isArr := o["alerts"].([]any); isArr {
			p.Alerts = filterKnown(alertKinds, a)
		}
		if a, isArr := o["checklist"].([]any); isArr {
			p.Checklist = filterKnown(checklistKeys, a)
		}
		if r, isObj := o["result"].(map[string]any); isObj {
			if st, isStr := r["state"].(string); isStr && contains(resultStates, st) {
				res := &seatResult{State: st}
				if z, isStr := r["zone"].(string); isStr {
					res.Zone = &z
				}
				if n, isNum := r["count"].(float64); isNum {
					i := int64(n)
					res.Count = &i
				}
				p.Result = res
			}
		}
		str := func(x any) *string {
			if s, isStr := x.(string); isStr && s != "" {
				return &s
			}
			return nil
		}
		p.Round, p.Price = str(o["round"]), str(o["price"])
	}
	return p
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

func writePlanJSON(p planJSON) string {
	var v any = p
	if p.Alerts == nil && len(p.Checklist) == 0 && p.Result == nil && p.Round == nil && p.Price == nil {
		v = p.Items
	}
	b, _ := marshal(v)
	return string(b)
}

func alertsOf(js *string) []string {
	if a := readPlanJSON(js).Alerts; a != nil {
		return a
	}
	return append([]string{}, alertKinds...)
}

func itemsBody(items []seatItem) []O {
	out := []O{}
	for _, it := range items {
		out = append(out, obj("zone", it.Zone, "note", nv(it.Note)))
	}
	return out
}

func resultBody(r *seatResult) any {
	if r == nil {
		return nil
	}
	return obj("state", r.State, "zone", nv(r.Zone), "count", nv(r.Count))
}

func planBody(p *MGatheringSeatPlans) O {
	var js *string
	if p != nil {
		js = p.ItemsJson
	}
	pj := readPlanJSON(js)
	mode, together, shared, booked := "SEATED", int64(1), false, false
	var upd any
	if p != nil {
		if p.ViewMode != nil {
			mode = *p.ViewMode
		}
		if p.TogetherCount != nil {
			together = int64(*p.TogetherCount)
		}
		shared, booked = p.Shared != nil && *p.Shared, p.Booked != nil && *p.Booked
		upd = ldt(p.UpdatedAt)
	}
	return obj("viewMode", mode, "items", itemsBody(pj.Items), "alerts", alertsOf(js), "checklist", pj.Checklist, "result", resultBody(pj.Result),
		"round", nv(pj.Round), "price", nv(pj.Price), "togetherCount", together, "shared", shared, "booked", booked, "updatedAt", upd)
}

func loadPerf(c *Ctx, id int64) *MGatherings {
	g := gatheringByID(c, id)
	if g == nil {
		panic(statusErr(404, "모임을 찾을 수 없습니다."))
	}
	if !isPerf(g) {
		panic(statusErr(404, "공연·전시 모임이 아닙니다."))
	}
	return g
}

func canPlan(c *Ctx, g *MGatherings, member int64) bool {
	if g.CreatedBy == member {
		return true
	}
	return count(c, `SELECT count(*) FROM gathering_participants WHERE gathering_id=$1 AND member_id=$2 AND status IN ('PARTICIPATING','WAITING')`, g.Id, member) > 0
}

func ticketSummary(c *Ctx, id int64, member *int64) O {
	g := loadPerf(c, id)
	phases := all[MGatheringTicketPhases](c, `SELECT * FROM gathering_ticket_phases WHERE gathering_id=$1 ORDER BY sort_order ASC, id ASC`, g.Id)
	plans := all[MGatheringSeatPlans](c, `SELECT * FROM gathering_seat_plans WHERE gathering_id=$1 ORDER BY id ASC`, g.Id)
	parts := all[MGatheringParticipants](c, `SELECT * FROM gathering_participants WHERE gathering_id=$1 AND status IN ('PARTICIPATING','WAITING')`, g.Id)
	participants, members := map[int64]bool{}, map[int64]bool{g.CreatedBy: true}
	for _, p := range parts {
		members[p.MemberId] = true
		if p.Status == "PARTICIPATING" {
			participants[p.MemberId] = true
		}
	}
	t := wallClockNow()
	var next any
	for _, p := range phases {
		if p.OpensAt.After(t) {
			next = p.Id
			break
		}
	}
	demand, zones := map[string]int64{}, []string{}
	for _, p := range plans {
		if p.Shared == nil || !*p.Shared {
			continue
		}
		items := readPlanJSON(p.ItemsJson).Items
		if len(items) == 0 {
			continue
		}
		z := items[0].Zone
		if _, has := demand[z]; !has {
			zones = append(zones, z)
		}
		demand[z]++
	}
	var got, failed, waiting int64
	type shared struct {
		member int64
		r      *seatResult
	}
	sharedRes := []shared{}
	for _, p := range plans {
		if !members[p.MemberId] {
			continue
		}
		r := readPlanJSON(p.ItemsJson).Result
		if r == nil {
			continue
		}
		switch r.State {
		case "GOT":
			got++
		case "FAILED":
			failed++
		default:
			waiting++
		}
		if p.Shared != nil && *p.Shared {
			sharedRes = append(sharedRes, shared{p.MemberId, r})
		}
	}
	ids := []int64{}
	for _, x := range sharedRes {
		ids = append(ids, x.member)
	}
	names := membersByIDs(c, ids)
	type res struct {
		name string
		mine bool
		r    *seatResult
	}
	rs := []res{}
	for _, x := range sharedRes {
		n := "참여자"
		if m := names[x.member]; m != nil {
			n = m.Name
		}
		rs = append(rs, res{n, member != nil && x.member == *member, x.r})
	}
	order := map[string]int{"GOT": 0, "WAITING": 1, "FAILED": 2}
	zoneOf := func(r *seatResult) string {
		if r.Zone == nil {
			return ""
		}
		return *r.Zone
	}
	sort.SliceStable(rs, func(i, j int) bool {
		a, b := rs[i], rs[j]
		if order[a.r.State] != order[b.r.State] {
			return order[a.r.State] < order[b.r.State]
		}
		if c := localeCmp(zoneOf(a.r), zoneOf(b.r)); c != 0 {
			return c < 0
		}
		return localeCmp(a.name, b.name) < 0
	})
	results := []O{}
	for _, x := range rs {
		results = append(results, obj("name", x.name, "mine", x.mine, "state", x.r.State, "zone", nv(x.r.Zone), "count", nv(x.r.Count)))
	}
	sort.SliceStable(zones, func(i, j int) bool {
		if demand[zones[i]] != demand[zones[j]] {
			return demand[zones[i]] > demand[zones[j]]
		}
		return localeCmp(zones[i], zones[j]) < 0
	})
	zd := []O{}
	for _, z := range zones {
		zd = append(zd, obj("zone", z, "count", demand[z]))
	}
	phaseList := []O{}
	for _, p := range phases {
		phaseList = append(phaseList, obj("id", p.Id, "name", p.Name, "opensAt", ldt(p.OpensAt), "passed", !p.OpensAt.After(t)))
	}
	var booked int64
	for _, p := range plans {
		if p.Booked != nil && *p.Booked && participants[p.MemberId] {
			booked++
		}
	}
	can := member != nil && canPlan(c, g, *member)
	var my any
	if can {
		var mine *MGatheringSeatPlans
		for i := range plans {
			if plans[i].MemberId == *member {
				mine = &plans[i]
				break
			}
		}
		my = planBody(mine)
	}
	return obj("gatheringId", g.Id, "serverNow", ldt(t), "vendor", nv(g.TicketVendor), "url", nv(g.TicketUrl), "phases", phaseList, "nextPhaseId", next,
		"bookedCount", booked, "participantCount", len(participants), "zoneDemand", zd,
		"resultCounts", obj("got", got, "failed", failed, "waiting", waiting), "results", results, "canPlan", can, "myPlan", my)
}

func readSeatResult(v any) *seatResult {
	if v == nil {
		return nil
	}
	o, isObj := v.(map[string]any)
	if !isObj {
		panic(fmt.Errorf("Cannot deserialize result"))
	}
	st := ""
	if s := jsonString(o["state"], "state"); s != nil {
		st = strings.ToUpper(jsTrim(*s))
	}
	if !contains(resultStates, st) {
		panic(statusErr(400, "결과는 됐어요·실패·취소표 기다려요 중에서 골라 주세요."))
	}
	if st != "GOT" {
		return &seatResult{State: st}
	}
	var zone *string
	if z := jsonString(o["zone"], "zone"); z != nil {
		if x := cleanTags(*z); x != "" {
			zone = &x
		}
	}
	if zone != nil && jsLen(*zone) > 40 {
		panic(statusErr(400, "구역은 40자 이하로 적어 주세요."))
	}
	cnt := jsonInt(o["count"], "count")
	if cnt != nil && (*cnt < 1 || *cnt > 10) {
		panic(statusErr(400, "매수는 1~10장이어야 합니다."))
	}
	return &seatResult{State: "GOT", Zone: zone, Count: cnt}
}

func saveSeatPlan(c *Ctx, id, member int64, b map[string]any) O {
	g := loadPerf(c, id)
	if !canPlan(c, g, member) {
		panic(statusErr(403, "모임 참여자만 좌석 우선순위를 적을 수 있습니다."))
	}
	before := one[MGatheringSeatPlans](c, `SELECT * FROM gathering_seat_plans WHERE gathering_id=$1 AND member_id=$2`, g.Id, member)
	var js *string
	if before != nil {
		js = before.ItemsJson
	}
	next := readPlanJSON(js)
	changed := false
	d := &colSet{}
	if m := jsonString(b["viewMode"], "viewMode"); m != nil {
		x := strings.ToUpper(jsTrim(*m))
		if x != "SEATED" && x != "STANDING" {
			panic(statusErr(400, "관람 방식은 지정석 또는 스탠딩만 고를 수 있습니다."))
		}
		d.set("view_mode", x)
	}
	if raw, has := b["items"]; has && raw != nil {
		arr, isArr := raw.([]any)
		if !isArr {
			panic(fmt.Errorf("Cannot deserialize items"))
		}
		items := []seatItem{}
		for _, x := range arr {
			o, _ := x.(map[string]any)
			zone := ""
			if z := jsonString(o["zone"], "zone"); z != nil {
				zone = cleanTags(*z)
			}
			if zone == "" {
				continue
			}
			if jsLen(zone) > 40 {
				panic(statusErr(400, "구역은 40자 이하로 적어 주세요."))
			}
			var note *string
			if n := jsonString(o["note"], "note"); n != nil {
				if x := cleanTags(*n); x != "" {
					note = &x
				}
			}
			if note != nil && jsLen(*note) > 60 {
				panic(statusErr(400, "메모는 60자 이하로 적어 주세요."))
			}
			items = append(items, seatItem{zone, note})
		}
		if len(items) > 5 {
			panic(statusErr(400, "우선순위는 5개까지 적을 수 있습니다."))
		}
		next.Items, changed = items, true
	}
	pickKeys := func(key string, keys []string, msg string) ([]string, bool) {
		raw, has := b[key]
		if !has || raw == nil {
			return nil, false
		}
		arr, isArr := raw.([]any)
		if !isArr {
			panic(statusErr(400, msg))
		}
		for _, x := range arr {
			s, isStr := x.(string)
			if !isStr || !contains(keys, s) {
				panic(statusErr(400, msg))
			}
		}
		return filterKnown(keys, arr), true
	}
	if a, has := pickKeys("alerts", alertKinds, "알림 시점은 DAY(하루 전)·HOUR(1시간 전)·SOON(10분 전) 중에서 고를 수 있습니다."); has {
		next.Alerts, changed = a, true
	}
	if a, has := pickKeys("checklist", checklistKeys, "준비 항목을 다시 골라 주세요."); has {
		next.Checklist, changed = a, true
	}
	for _, kl := range [][2]string{{"round", "회차"}, {"price", "가격대"}} {
		raw, has := b[kl[0]]
		if !has {
			continue
		}
		var v *string
		if raw != nil {
			if s := jsonString(raw, kl[0]); s != nil {
				if x := cleanTags(*s); x != "" {
					v = &x
				}
			}
		}
		if v != nil && jsLen(*v) > 40 {
			panic(statusErr(400, kl[1]+" 메모는 40자 이하로 적어 주세요."))
		}
		if kl[0] == "round" {
			next.Round = v
		} else {
			next.Price = v
		}
		changed = true
	}
	var resultBooked *bool
	if raw, has := b["result"]; has {
		next.Result = readSeatResult(raw)
		rb := next.Result != nil && next.Result.State == "GOT"
		resultBooked, changed = &rb, true
	}
	if changed {
		d.set("items_json", writePlanJSON(next))
	}
	if t := jsonInt(b["togetherCount"], "togetherCount"); t != nil {
		if *t < 1 || *t > 10 {
			panic(statusErr(400, "같이 앉을 인원은 1~10명이어야 합니다."))
		}
		d.set("together_count", *t)
	}
	if v := jsonBool(b["shared"], "shared"); v != nil {
		d.set("shared", *v)
	}
	if v := jsonBool(b["booked"], "booked"); v != nil {
		d.set("booked", *v)
	}
	if resultBooked != nil {
		d.set("booked", *resultBooked)
	}
	now := nowUTC()
	if before == nil {
		get := func(k string, def any) any {
			if v, has := d.get(k); has {
				return v
			}
			return def
		}
		exec(c, `INSERT INTO gathering_seat_plans (gathering_id, member_id, view_mode, items_json, together_count, shared, booked, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
			g.Id, member, get("view_mode", "SEATED"), get("items_json", "[]"), get("together_count", int64(1)), get("shared", false), get("booked", false), now)
	} else {
		sets, args := []string{}, []any{}
		for i, col := range d.cols {
			args = append(args, d.vals[i])
			sets = append(sets, fmt.Sprintf("%s=$%d", col, len(args)))
		}
		args = append(args, now, before.Id)
		sets = append(sets, fmt.Sprintf("updated_at=$%d", len(args)-1))
		exec(c, fmt.Sprintf(`UPDATE gathering_seat_plans SET %s WHERE id=$%d`, strings.Join(sets, ", "), len(args)), args...)
	}
	return planBody(one[MGatheringSeatPlans](c, `SELECT * FROM gathering_seat_plans WHERE gathering_id=$1 AND member_id=$2`, g.Id, member))
}

func (s *Server) sendTicketOpenReminders(c *Ctx) int {
	t := wallClockNow()
	phases := all[MGatheringTicketPhases](c, `SELECT * FROM gathering_ticket_phases WHERE opens_at > $1 AND opens_at <= $2 ORDER BY opens_at ASC`, t, t.Add(24*time.Hour))
	if len(phases) == 0 {
		return 0
	}
	gidSet, pids := []int64{}, []int64{}
	for _, p := range phases {
		gidSet = append(gidSet, p.GatheringId)
		pids = append(pids, p.Id)
	}
	gs := all[MGatherings](c, `SELECT * FROM gatherings WHERE id = ANY($1) AND category='PERFORMANCE' AND status <> 'ENDED'`, gidSet)
	byID, gids := map[int64]*MGatherings{}, []int64{}
	for i := range gs {
		byID[gs[i].Id] = &gs[i]
		gids = append(gids, gs[i].Id)
	}
	parts := all[MGatheringParticipants](c, `SELECT * FROM gathering_participants WHERE gathering_id = ANY($1) AND status IN ('PARTICIPATING','WAITING') ORDER BY id ASC`, gids)
	sent := map[string]bool{}
	for _, n := range all[MGatheringNotifications](c, `SELECT * FROM gathering_notifications WHERE related_post_id = ANY($1) AND type IN ('TICKET_OPEN_DAY','TICKET_OPEN_HOUR','TICKET_OPEN_SOON')`, pids) {
		sent[fmt.Sprintf("%s:%d:%d", n.Type, *n.RelatedPostId, n.MemberId)] = true
	}
	wants := map[string]map[string]bool{}
	for _, p := range all[MGatheringSeatPlans](c, `SELECT * FROM gathering_seat_plans WHERE gathering_id = ANY($1)`, gids) {
		w := map[string]bool{}
		for _, k := range alertsOf(p.ItemsJson) {
			w[alertType[k]] = true
		}
		wants[fmt.Sprintf("%d:%d", p.GatheringId, p.MemberId)] = w
	}
	n := 0
	for i := range phases {
		p := &phases[i]
		g := byID[p.GatheringId]
		if g == nil {
			continue
		}
		left := p.OpensAt.Sub(t)
		typ := "TICKET_OPEN_DAY"
		hh := fmt.Sprintf("%02d:%02d", p.OpensAt.Hour(), p.OpensAt.Minute())
		when := fmt.Sprintf("%d월 %d일 %s에", int(p.OpensAt.Month()), p.OpensAt.Day(), hh)
		if left <= 10*time.Minute {
			typ, when = "TICKET_OPEN_SOON", "곧("+hh+")"
		} else if left <= time.Hour {
			typ, when = "TICKET_OPEN_HOUR", "1시간 안에("+hh+")"
		}
		vendor := ""
		if g.TicketVendor != nil && *g.TicketVendor != "" {
			vendor = " · " + *g.TicketVendor
		}
		msg := cut300(fmt.Sprintf("'%s' %s 예매가 %s 열려요%s. 예매처에서 직접 골라 주세요.", g.Title, p.Name, when, vendor))
		targets, seen := []int64{g.CreatedBy}, map[int64]bool{g.CreatedBy: true}
		for _, x := range parts {
			if x.GatheringId == g.Id && !seen[x.MemberId] {
				seen[x.MemberId] = true
				targets = append(targets, x.MemberId)
			}
		}
		for _, m := range targets {
			if sent[fmt.Sprintf("%s:%d:%d", typ, p.Id, m)] {
				continue
			}
			if w, has := wants[fmt.Sprintf("%d:%d", g.Id, m)]; has && !w[typ] {
				continue
			}
			pid := p.Id
			s.notifySafe(c, m, g.Id, typ, msg, &pid)
			n++
		}
	}
	if n > 0 {
		log.Printf("[TICKET] 예매 오픈 알림 %d건", n)
	}
	return n
}

// ── 예매처 시각 ──

var vendorHosts = []string{"melon.com", "ticketlink.co.kr", "interpark.com", "nol.com", "yes24.com"}
var vendorCache = struct {
	sync.Mutex
	m map[string]struct {
		at time.Time
		v  O
	}
}{m: map[string]struct {
	at time.Time
	v  O
}{}}

func allowedVendorHost(raw *string) string {
	if raw == nil || *raw == "" {
		return ""
	}
	u, err := url.Parse(*raw)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") {
		return ""
	}
	if p := u.Port(); p != "" && p != "443" && p != "80" {
		return ""
	}
	host := strings.ToLower(u.Hostname())
	for _, h := range vendorHosts {
		if host == h || strings.HasSuffix(host, "."+h) {
			return host
		}
	}
	return ""
}

func readVendorTime(raw *string) O {
	host := allowedVendorHost(raw)
	if host == "" {
		return obj("available", false, "host", nil, "offsetMs", nil)
	}
	vendorCache.Lock()
	hit, has := vendorCache.m[host]
	vendorCache.Unlock()
	if has && time.Since(hit.at) < 30*time.Second {
		return hit.v
	}
	v := obj("available", false, "host", host, "offsetMs", nil)
	cl := &http.Client{Timeout: 2 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	t0 := time.Now()
	if res, err := cl.Head("https://" + host + "/"); err == nil {
		t1 := time.Now()
		res.Body.Close()
		if d, err := http.ParseTime(res.Header.Get("Date")); err == nil && t1.Sub(t0) <= 2*time.Second {
			mid := t0.UnixMilli() + (t1.UnixMilli()-t0.UnixMilli())/2
			v = obj("available", true, "host", host, "offsetMs", d.UnixMilli()+500-mid)
		}
	}
	vendorCache.Lock()
	vendorCache.m[host] = struct {
		at time.Time
		v  O
	}{time.Now(), v}
	vendorCache.Unlock()
	return v
}
