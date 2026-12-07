package api

// 배치 — TS batch/batch.service.ts와 같은 cron(서버 시간대 UTC). BATCH_ENABLED가 없거나 "true"면 켬.
// 같은 DB에 서버를 여러 대(TS·Go 함께) 띄우면 한 대만 켠다.

import (
	"context"
	"fmt"
	"log"
	"os"
	"sort"
	"strings"
	"time"
)

type batchJob struct {
	name string
	// 초·분·시·일 조건 (-1 = 아무 값). minStep>0이면 분이 그 배수일 때
	sec, minStep, min, hour, day int
	run                             func(s *Server, c *Ctx)
}

var batchJobs = []batchJob{
	{"deliveries", 0, 0, 0, -1, -1, (*Server).cleanupExpiredDeliveries},
	{"bookings", 0, 0, 0, 2, -1, (*Server).expireStaleBookings},
	{"meets", 0, 0, 0, 3, -1, (*Server).completeExpiredMeets},
	{"gatherings", 0, 5, -1, -1, -1, (*Server).transitionGatheringStatuses},
	{"gathering-reminders", 30, 5, -1, -1, -1, func(s *Server, c *Ctx) { s.sendGatheringReminders(c) }},
	{"monthly-digest", 0, 0, 0, 1, 1, func(s *Server, c *Ctx) { s.sendMonthlyDigest(c) }},
	{"outing-polls", 0, 10, -1, -1, -1, func(s *Server, c *Ctx) { s.runOutingPollBatch(c) }},
}

func (j batchJob) due(t time.Time) bool {
	if t.Second() != j.sec {
		return false
	}
	if j.minStep > 0 {
		if t.Minute()%j.minStep != 0 {
			return false
		}
	} else if t.Minute() != j.min {
		return false
	}
	return (j.hour < 0 || t.Hour() == j.hour) && (j.day < 0 || t.Day() == j.day)
}

func batchEnabled() bool {
	v, has := os.LookupEnv("BATCH_ENABLED")
	return !has || v == "true"
}

func (s *Server) batchCtx() *Ctx {
	return &Ctx{S: s, db: s.db, ctx: context.Background()}
}

// runJob — 한 번 실행, 실패는 로그만(다음 실행에서 재시도)
func (s *Server) runJob(j batchJob) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("[ERROR] [BatchService] %s 배치 실행 중 오류 — 다음 실행에서 재시도됩니다: %v", j.name, r)
		}
	}()
	j.run(s, s.batchCtx())
}

// StartBatch — 1초마다 cron 조건을 보고 맞는 배치를 따로 돌린다
func (s *Server) StartBatch() {
	if !batchEnabled() {
		log.Printf("[BatchService] BATCH_ENABLED=%s — 배치 꺼짐", os.Getenv("BATCH_ENABLED"))
		return
	}
	go func() {
		last := time.Now().UTC().Truncate(time.Second)
		for {
			next := last.Add(time.Second)
			time.Sleep(time.Until(next))
			now := time.Now().UTC().Truncate(time.Second)
			for t := next; !t.After(now); t = t.Add(time.Second) {
				for _, j := range batchJobs {
					if j.due(t) {
						go s.runJob(j)
					}
				}
			}
			last = now
		}
	}()
}

// RunBatch — 배치 하나(또는 all)를 지금 실행(운영 점검·테스트, TS scripts/run-batch.mjs)
func (s *Server) RunBatch(name string) error {
	names := []string{}
	for _, j := range batchJobs {
		names = append(names, j.name)
	}
	sort.Strings(names)
	ran := false
	for _, j := range batchJobs {
		if name == "all" || name == j.name {
			s.runJob(j)
			ran = true
		}
	}
	if !ran {
		return fmt.Errorf("사용: batch <%s|all>", strings.Join(names, "|"))
	}
	return nil
}

func (s *Server) cleanupExpiredDeliveries(c *Ctx) {
	log.Printf("[BatchService] Cleaning up expired delivery sets...")
	exec(c, `DELETE FROM delivery_sets WHERE expires_at < $1`, nowUTC())
}

func (s *Server) expireStaleBookings(c *Ctx) {
	t := todayUTC()
	expired := exec(c, `UPDATE bookings SET status='CANCELLED' WHERE status='REQUESTED' AND shoot_date < $1`, t)
	cleaned := exec(c, `DELETE FROM booking_blocked_dates WHERE blocked_date < $1`, t.AddDate(0, 0, -30))
	log.Printf("[BatchService] Booking batch: %d REQUESTED 예약 만료, %d 차단 날짜 정리", expired, cleaned)
}

func (s *Server) completeExpiredMeets(c *Ctx) {
	n := exec(c, `UPDATE meets SET status='COMPLETED' WHERE status='CONFIRMED' AND confirmed_date < $1`, todayUTC())
	log.Printf("[BatchService] Meet batch: %d 약속 자동 완료 처리", n)
}

func (s *Server) batchNotifyAll(c *Ctx, ids []int64, typ string, message func(string) string, statuses []string) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("[ERROR] [GATHERING_NOTIFICATION] 배치 알림 루프 실패: type=%s: %v", typ, r)
		}
	}()
	titles := map[int64]string{}
	for _, g := range all[MGatherings](c, `SELECT * FROM gatherings WHERE id = ANY($1)`, ids) {
		titles[g.Id] = g.Title
	}
	for _, id := range ids {
		t, has := titles[id]
		if !has {
			t = "모임"
		}
		msg := message(t)
		for _, st := range statuses {
			for _, p := range participantsByStatus(c, id, st) {
				s.notifySafe(c, p.MemberId, id, typ, msg, nil)
			}
		}
	}
}

func gatheringIDs(c *Ctx, sql string, args ...any) []int64 {
	return col[int64](c, sql, args...)
}

// transitionGatheringStatuses — 5분마다 모집 마감 → 예정 → 시작 → 종료 + 알림 (모임 시각은 한국 시간 벽시계)
func (s *Server) transitionGatheringStatuses(c *Ctx) {
	t := wallClockNow()
	toClose := gatheringIDs(c, `SELECT id FROM gatherings WHERE status='RECRUITING' AND recruitment_end_date_time < $1`, t)
	closed := exec(c, `UPDATE gatherings SET status='RECRUITMENT_CLOSED' WHERE status='RECRUITING' AND recruitment_end_date_time < $1`, t)
	for _, id := range toClose {
		func() {
			defer func() {
				if r := recover(); r != nil {
					log.Printf("[ERROR] [GATHERING] 장소 투표 확정 실패: gatheringId=%d: %v", id, r)
				}
			}()
			g := one[MGatherings](c, `SELECT * FROM gatherings WHERE id=$1`, id)
			if g == nil {
				return
			}
			if w := s.applyPlaceWinner(c, g); w != nil {
				exec(c, `UPDATE gatherings SET location=$2, spot_id=COALESCE($3, spot_id) WHERE id=$1`, id, w.Label, w.SpotId)
			}
			s.notifyIfMinNotMet(c, g)
		}()
	}
	if len(toClose) > 0 {
		s.batchNotifyAll(c, toClose, "RECRUITMENT_CLOSED", func(t string) string { return fmt.Sprintf("'%s' 모집이 마감되었습니다.", t) }, []string{"PARTICIPATING", "WAITING"})
	}
	scheduled := exec(c, `UPDATE gatherings SET status='SCHEDULED' WHERE status='RECRUITMENT_CLOSED'`)
	toStart := gatheringIDs(c, `SELECT id FROM gatherings WHERE status='SCHEDULED' AND start_date_time < $1`, t)
	started := exec(c, `UPDATE gatherings SET status='ONGOING' WHERE status='SCHEDULED' AND start_date_time < $1`, t)
	if len(toStart) > 0 {
		s.batchNotifyAll(c, toStart, "GATHERING_STARTED", func(t string) string { return fmt.Sprintf("'%s' 모임이 시작되었습니다.", t) }, []string{"PARTICIPATING"})
	}
	toEnd := gatheringIDs(c, `SELECT id FROM gatherings WHERE status='ONGOING' AND end_date_time < $1`, t)
	ended := exec(c, `UPDATE gatherings SET status='ENDED' WHERE status='ONGOING' AND end_date_time < $1`, t)
	if len(toEnd) > 0 {
		s.batchNotifyAll(c, toEnd, "GATHERING_ENDED", func(t string) string { return fmt.Sprintf("'%s' 모임이 종료되어 앨범이 생성되었습니다.", t) }, []string{"PARTICIPATING"})
	}
	log.Printf("[BatchService] Gathering batch: %d 모집마감, %d 모임예정 전환, %d 모임시작, %d 모임종료", closed, scheduled, started, ended)
}
