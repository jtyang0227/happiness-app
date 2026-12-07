package api

// 모임 알림·장소 투표·리마인더 — TS gathering-notification / place-poll / reminder service

import (
	"fmt"
	"log"
	"strings"
	"time"
	"unicode"
)

var weekdaysKo = []string{"일", "월", "화", "수", "목", "금", "토"}

// scheduleLabel — "3월 27일(토) 10:00"(벽시계 값 그대로)
func scheduleLabel(d time.Time) string {
	return fmt.Sprintf("%d월 %d일(%s) %02d:%02d", int(d.Month()), d.Day(), weekdaysKo[d.Weekday()], d.Hour(), d.Minute())
}

func cut300(s string) string { return jsSlice(s, 0, 300) }

// localeCmp — JS localeCompare 근사(대소문자 무시 후 소문자 먼저)
func localeCmp(a, b string) int {
	la, lb := strings.ToLower(a), strings.ToLower(b)
	if la != lb {
		if la < lb {
			return -1
		}
		return 1
	}
	if a == b {
		return 0
	}
	for i, r := range a {
		if i >= len(b) {
			break
		}
		rb := rune(b[i])
		if r != rb {
			if unicode.IsLower(r) {
				return -1
			}
			return 1
		}
	}
	return strings.Compare(a, b)
}

func (s *Server) notifyGathering(c *Ctx, member, gid int64, typ, msg string, related *int64) {
	exec(c, `INSERT INTO gathering_notifications (member_id, gathering_id, type, message, related_post_id, is_read, created_at) VALUES ($1,$2,$3,$4,$5,false,$6)`,
		member, gid, typ, msg, nv(related), nowUTC())
	s.badge("gathering", member)
}

// notifySafe — 실패는 로그만(본 동작을 막지 않는다)
func (s *Server) notifySafe(c *Ctx, member, gid int64, typ, msg string, related *int64) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("[ERROR] [GATHERING_NOTIFICATION] %s 알림 실패: gatheringId=%d, memberId=%d: %v", typ, gid, member, r)
		}
	}()
	s.notifyGathering(c, member, gid, typ, msg, related)
}

func participantsByStatus(c *Ctx, gid int64, st string) []MGatheringParticipants {
	return all[MGatheringParticipants](c, `SELECT * FROM gathering_participants WHERE gathering_id=$1 AND status=$2 ORDER BY id ASC`, gid, st)
}

func participatingCount(c *Ctx, gid int64) int64 {
	return count(c, `SELECT count(*) FROM gathering_participants WHERE gathering_id=$1 AND status='PARTICIPATING'`, gid)
}

func alreadySent(c *Ctx, ids []int64, typ string) map[string]bool {
	out := map[string]bool{}
	if len(ids) == 0 {
		return out
	}
	rows, err := c.DB().Query(c.ctx, `SELECT gathering_id, member_id FROM gathering_notifications WHERE gathering_id = ANY($1) AND type=$2`, ids, typ)
	if err != nil {
		panic(err)
	}
	defer rows.Close()
	for rows.Next() {
		var g, m int64
		if err := rows.Scan(&g, &m); err != nil {
			panic(err)
		}
		out[fmt.Sprintf("%d:%d", g, m)] = true
	}
	return out
}

func gatheringByID(c *Ctx, id int64) *MGatherings {
	return one[MGatherings](c, `SELECT * FROM gatherings WHERE id=$1`, id)
}

// ── 장소 투표 ──────────────────────────────

func placeCounts(c *Ctx, gid int64) map[int64]int64 {
	return groupCounts(c, `SELECT option_id, count(*) FROM gathering_place_votes WHERE gathering_id = ANY($1) GROUP BY option_id`, []int64{gid})
}

func placeWinner(opts []MGatheringPlaceOptions, counts map[int64]int64) *MGatheringPlaceOptions {
	var best *MGatheringPlaceOptions
	var bc int64
	for i := range opts {
		if n := counts[opts[i].Id]; n > bc {
			best, bc = &opts[i], n
		}
	}
	return best
}

func getPlacePoll(c *Ctx, gid int64, viewer *int64) O {
	g := gatheringByID(c, gid)
	if g == nil {
		panic(statusErr(404, "모임을 찾을 수 없습니다."))
	}
	opts := all[MGatheringPlaceOptions](c, `SELECT * FROM gathering_place_options WHERE gathering_id=$1 ORDER BY id ASC`, g.Id)
	counts := placeCounts(c, g.Id)
	open := g.Status == "RECRUITING"
	var winner any
	if !open {
		if w := placeWinner(opts, counts); w != nil {
			winner = w.Id
		}
	}
	var my any
	if viewer != nil {
		if v, has := val[int64](c, `SELECT option_id FROM gathering_place_votes WHERE gathering_id=$1 AND member_id=$2 ORDER BY id LIMIT 1`, g.Id, *viewer); has {
			my = v
		}
	}
	list := []O{}
	var total int64
	for _, n := range counts {
		total += n
	}
	for _, o := range opts {
		list = append(list, obj("id", o.Id, "label", o.Label, "spotId", nv(o.SpotId), "voteCount", counts[o.Id]))
	}
	return obj("options", list, "totalVotes", total, "open", open, "myOptionId", my, "winnerOptionId", winner)
}

// applyWinner — 모집 마감 때 바꿀 location·spot_id(없으면 nil)
func (s *Server) applyPlaceWinner(c *Ctx, g *MGatherings) *MGatheringPlaceOptions {
	opts := all[MGatheringPlaceOptions](c, `SELECT * FROM gathering_place_options WHERE gathering_id=$1 ORDER BY id ASC`, g.Id)
	if len(opts) == 0 {
		return nil
	}
	w := placeWinner(opts, placeCounts(c, g.Id))
	if w == nil {
		return nil
	}
	log.Printf("[GATHERING] 장소 확정: gatheringId=%d, optionId=%d", g.Id, w.Id)
	msg := cut300(fmt.Sprintf("'%s' 장소가 '%s'(으)로 정해졌어요.", g.Title, w.Label))
	for _, st := range []string{"PARTICIPATING", "WAITING"} {
		for _, p := range participantsByStatus(c, g.Id, st) {
			s.notifySafe(c, p.MemberId, g.Id, "PLACE_DECIDED", msg, nil)
		}
	}
	return w
}

// ── 리마인더 ──────────────────────────────

func (s *Server) notifyIfFull(c *Ctx, g *MGatherings) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("[ERROR] [GATHERING_REMINDER] 정원 마감 알림 실패: gatheringId=%d: %v", g.Id, r)
		}
	}()
	if participatingCount(c, g.Id) < int64(g.MaxParticipants) {
		return
	}
	if alreadySent(c, []int64{g.Id}, "GATHERING_FULL")[fmt.Sprintf("%d:%d", g.Id, g.CreatedBy)] {
		return
	}
	s.notifySafe(c, g.CreatedBy, g.Id, "GATHERING_FULL", cut300(fmt.Sprintf("'%s' 정원 %d명이 다 찼어요. 이제 신청하는 사람은 대기자로 등록돼요.", g.Title, g.MaxParticipants)), nil)
}

func (s *Server) notifyIfMinNotMet(c *Ctx, g *MGatherings) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("[ERROR] [GATHERING_REMINDER] 최소 인원 알림 실패: gatheringId=%d: %v", g.Id, r)
		}
	}()
	if g.MinParticipants == nil {
		return
	}
	n := participatingCount(c, g.Id)
	if n >= int64(*g.MinParticipants) {
		return
	}
	if alreadySent(c, []int64{g.Id}, "MIN_NOT_MET")[fmt.Sprintf("%d:%d", g.Id, g.CreatedBy)] {
		return
	}
	s.notifySafe(c, g.CreatedBy, g.Id, "MIN_NOT_MET", cut300(fmt.Sprintf("'%s' 모집이 끝났지만 최소 인원 %d명에 못 미쳐요(참여 %d명). 일정 변경이나 취소를 검토해 주세요.", g.Title, *g.MinParticipants, n)), nil)
}

func outingWord(g *MGatherings, perf, outing string) string {
	if g.Category != nil && *g.Category == "PERFORMANCE" {
		return perf
	}
	return outing
}

func (s *Server) notifyFollowersOfNew(c *Ctx, g *MGatherings) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("[ERROR] [GATHERING_REMINDER] 새 모임 알림 실패: gatheringId=%d: %v", g.Id, r)
		}
	}()
	followers := col[int64](c, `SELECT follower_id FROM follows WHERE following_id=$1`, g.CreatedBy)
	if len(followers) == 0 {
		return
	}
	blocked := map[int64]bool{}
	rows, err := c.DB().Query(c.ctx, `SELECT blocker_id, blocked_id FROM member_blocks WHERE blocker_id=$1 OR blocked_id=$1`, g.CreatedBy)
	if err != nil {
		panic(err)
	}
	for rows.Next() {
		var a, b int64
		rows.Scan(&a, &b)
		if a == g.CreatedBy {
			blocked[b] = true
		} else {
			blocked[a] = true
		}
	}
	rows.Close()
	name := "팔로우한 작가"
	if m := getMemberByID(c, g.CreatedBy); m != nil {
		name = m.Name
	}
	msg := cut300(fmt.Sprintf("%s님이 새 %s 모임을 열었어요: '%s' · %s", name, outingWord(g, "공연·전시", "출사"), g.Title, scheduleLabel(g.StartDateTime)))
	for _, f := range followers {
		if f == g.CreatedBy || blocked[f] {
			continue
		}
		s.notifySafe(c, f, g.Id, "NEW_GATHERING", msg, nil)
	}
}

// sendGatheringReminders — 5분 배치(모집 마감 임박·전날·곧 시작 + 예매 오픈)
func (s *Server) sendGatheringReminders(c *Ctx) int {
	t := wallClockNow()
	sent := 0
	closing := all[MGatherings](c, `SELECT * FROM gatherings WHERE status='RECRUITING' AND recruitment_end_date_time > $1 AND recruitment_end_date_time <= $2`, t, t.Add(24*time.Hour))
	ids := []int64{}
	for _, g := range closing {
		ids = append(ids, g.Id)
	}
	done := alreadySent(c, ids, "RECRUITMENT_CLOSING")
	for i := range closing {
		g := &closing[i]
		if done[fmt.Sprintf("%d:%d", g.Id, g.CreatedBy)] {
			continue
		}
		n := participatingCount(c, g.Id)
		short := ""
		if g.MinParticipants != nil && n < int64(*g.MinParticipants) {
			short = fmt.Sprintf(" · 최소 %d명까지 %d명 더 필요해요", *g.MinParticipants, int64(*g.MinParticipants)-n)
		}
		s.notifySafe(c, g.CreatedBy, g.Id, "RECRUITMENT_CLOSING", cut300(fmt.Sprintf("'%s' 모집이 %s에 마감돼요. 지금 %d/%d명%s", g.Title, scheduleLabel(g.RecruitmentEndDateTime), n, g.MaxParticipants, short)), nil)
		sent++
	}
	type win struct {
		typ      string
		from, to time.Duration
		msg      func(g *MGatherings) string
	}
	wins := []win{
		{"GATHERING_REMINDER_DAY", 2 * time.Hour, 24 * time.Hour, func(g *MGatherings) string {
			prep := ""
			if g.PreparationNote != nil && *g.PreparationNote != "" {
				prep = " · 준비물: " + *g.PreparationNote
			}
			return fmt.Sprintf("'%s' %s %s에 시작해요 · %s%s", g.Title, outingWord(g, "모임이", "출사가"), scheduleLabel(g.StartDateTime), g.Location, prep)
		}},
		{"GATHERING_REMINDER_SOON", 0, 2 * time.Hour, func(g *MGatherings) string {
			return fmt.Sprintf("'%s' %s 곧 시작해요(%02d:%02d) · %s", g.Title, outingWord(g, "모임이", "출사가"), g.StartDateTime.Hour(), g.StartDateTime.Minute(), g.Location)
		}},
	}
	for _, w := range wins {
		list := all[MGatherings](c, `SELECT * FROM gatherings WHERE status = ANY($1) AND start_date_time > $2 AND start_date_time <= $3`,
			[]string{"RECRUITING", "RECRUITMENT_CLOSED", "SCHEDULED"}, t.Add(w.from), t.Add(w.to))
		if len(list) == 0 {
			continue
		}
		ids := []int64{}
		for _, g := range list {
			ids = append(ids, g.Id)
		}
		done := alreadySent(c, ids, w.typ)
		parts := all[MGatheringParticipants](c, `SELECT * FROM gathering_participants WHERE gathering_id = ANY($1) AND status='PARTICIPATING' ORDER BY id ASC`, ids)
		for i := range list {
			g := &list[i]
			msg := cut300(w.msg(g))
			for _, p := range parts {
				if p.GatheringId != g.Id || done[fmt.Sprintf("%d:%d", g.Id, p.MemberId)] {
					continue
				}
				s.notifySafe(c, p.MemberId, g.Id, w.typ, msg, nil)
				sent++
			}
		}
	}
	if sent > 0 {
		log.Printf("[GATHERING_REMINDER] 리마인더 %d건 발송", sent)
	}
	return sent + s.sendTicketOpenReminders(c)
}

// sendMonthlyDigest — 매월 1일 10:00(한국 시간) 이번 달 모집 소식
func (s *Server) sendMonthlyDigest(c *Ctx) int {
	t := wallClockNow()
	monthStart := time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, time.UTC)
	next := monthStart.AddDate(0, 1, 0)
	titles := col[string](c, `SELECT title FROM gatherings WHERE status='RECRUITING' AND start_date_time >= $1 AND start_date_time < $2 ORDER BY start_date_time ASC, id ASC`, monthStart, next)
	if len(titles) == 0 {
		return 0
	}
	offset := t.Sub(nowUTC())
	got := map[int64]bool{}
	for _, m := range col[int64](c, `SELECT member_id FROM gathering_notifications WHERE type='MONTHLY_DIGEST' AND created_at >= $1`, monthStart.Add(-offset)) {
		got[m] = true
	}
	more := ""
	if len(titles) > 1 {
		more = fmt.Sprintf(" 외 %d개", len(titles)-1)
	}
	month := int(t.Month())
	msg := cut300(fmt.Sprintf("%d월 출사 모집 소식 — 모집 중인 모임 %d개: '%s'%s. 자리 있을 때 신청해 보세요.", month, len(titles), titles[0], more))
	sent := 0
	for _, m := range outingAudience(c) {
		if got[m] {
			continue
		}
		s.notifySafe(c, m, 0, "MONTHLY_DIGEST", msg, nil)
		sent++
	}
	log.Printf("[GATHERING_REMINDER] %d월 모집 소식 %d건 발송(모임 %d개)", month, sent, len(titles))
	return sent
}

// outingAudience — 최근 6개월 모임 참여자 ∪ 출사 투표 응답자
func outingAudience(c *Ctx) []int64 {
	since := nowUTC().Add(-183 * 24 * time.Hour)
	ids := col[int64](c, `SELECT DISTINCT member_id FROM (
		SELECT p.member_id FROM gathering_participants p JOIN gatherings g ON g.id = p.gathering_id WHERE g.start_date_time >= $1 AND p.status='PARTICIPATING'
		UNION SELECT member_id FROM outing_poll_votes) x`, since)
	return ids
}
