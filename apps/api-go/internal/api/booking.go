package api

// 촬영 예약 — TS booking/. 래퍼 없는 DTO, 오류는 ApiResponse

import (
	"fmt"
	"log"
	"math"
	"net"
	"strconv"
	"strings"
	"time"
)

func bookingResponse(b *MBookings) O {
	return obj("id", b.Id, "memberId", b.MemberId, "shootDate", ld(b.ShootDate), "shootTime", nv(b.ShootTime), "shootType", nv(b.ShootType),
		"clientName", b.ClientName, "clientPhone", nv(b.ClientPhone), "clientEmail", nv(b.ClientEmail), "memo", nv(b.Memo), "status", nv(b.Status),
		"rejectReason", nv(b.RejectReason), "createdAt", ldt(b.CreatedAt), "confirmedAt", ldtP(b.ConfirmedAt), "cancelledAt", ldtP(b.CancelledAt),
		"checklistJson", nv(b.ChecklistJson), "deliveryDeadline", ldP(b.DeliveryDeadline), "depositStatus", nv(b.DepositStatus), "depositAmount", nv(b.DepositAmount),
		"depositReceivedAt", ldtP(b.DepositReceivedAt), "balanceStatus", nv(b.BalanceStatus), "balanceAmount", nv(b.BalanceAmount), "balanceReceivedAt", ldtP(b.BalanceReceivedAt))
}

func availabilitySettings(weekdays, slots *string, buffer int, note *string, active bool) O {
	return obj("weekdays", nv(weekdays), "timeSlots", nv(slots), "bufferHours", buffer, "bookingNote", nv(note), "active", active)
}

func parseWeekdays(csv *string) map[int]bool {
	set := map[int]bool{}
	if javaIsBlank(csv) {
		return set
	}
	for _, s := range strings.Split(*csv, ",") {
		t := javaTrim(s)
		if intRe.MatchString(t) {
			if n, err := strconv.ParseInt(t, 10, 64); err == nil && n <= math.MaxInt32 && n >= -math.MaxInt32 {
				set[int(n)] = true
			}
		}
	}
	return set
}

func parseTimeSlots(csv *string) []string {
	if javaIsBlank(csv) {
		return []string{"10:00"}
	}
	out := []string{}
	for _, s := range strings.Split(*csv, ",") {
		t := javaTrim(s)
		if !javaIsBlank(&t) {
			out = append(out, t)
		}
	}
	return out
}

func bookingArtist(c *Ctx, profileName string) int64 {
	id, found := val[int64](c, `SELECT id FROM members WHERE profile_name=$1 LIMIT 1`, profileName)
	if !found {
		panic(statusErr(404, "작가를 찾을 수 없습니다"))
	}
	return id
}

func bookingIP(c *Ctx) string {
	ip := c.ClientIP()
	if strings.HasPrefix(ip, "10.") || strings.HasPrefix(ip, "192.168.") || strings.HasPrefix(ip, "172.") || ip == "127.0.0.1" || ip == "0:0:0:0:0:0:0:1" || ip == "::1" {
		host, _, err := net.SplitHostPort(c.R.RemoteAddr)
		if err != nil {
			return c.R.RemoteAddr
		}
		if strings.Contains(host, ":") && !strings.HasPrefix(host, "::ffff:") {
			return host
		}
		if !strings.Contains(host, ":") {
			return "::ffff:" + host
		}
		return host
	}
	return ip
}

func intParam(c *Ctx, name string, def int64) int64 {
	v, has := c.Q(name)
	if !has {
		return def
	}
	t := strings.TrimSpace(v)
	n, err := strconv.ParseInt(t, 10, 64)
	if !intRe.MatchString(t) || err != nil || n > math.MaxInt32 || n < -math.MaxInt32 {
		panic(fmt.Errorf("Failed to convert %s: %s", name, v))
	}
	return n
}

func ownBooking(c *Ctx, id int64) *MBookings {
	b := one[MBookings](c, `SELECT * FROM bookings WHERE id=$1 AND member_id=$2`, id, c.User.ID)
	if b == nil {
		panic(statusErr(403, "접근 권한이 없습니다"))
	}
	return b
}

// bookingSave — 바뀐 값이 있을 때만 UPDATE(Hibernate)
func bookingSave(c *Ctx, b *MBookings, d *colSet) O {
	cur := map[string]any{"status": b.Status, "confirmed_at": b.ConfirmedAt, "reject_reason": b.RejectReason, "cancelled_at": b.CancelledAt,
		"checklist_json": b.ChecklistJson, "delivery_deadline": b.DeliveryDeadline, "deposit_status": b.DepositStatus, "deposit_received_at": b.DepositReceivedAt,
		"deposit_amount": b.DepositAmount, "balance_status": b.BalanceStatus, "balance_received_at": b.BalanceReceivedAt, "balance_amount": b.BalanceAmount}
	changed := false
	for i, col := range d.cols {
		if !valEq(cur[col], d.vals[i]) {
			changed = true
		}
	}
	if !changed {
		return bookingResponse(b)
	}
	sets, args := []string{}, []any{}
	for i, col := range d.cols {
		args = append(args, d.vals[i])
		sets = append(sets, fmt.Sprintf("%s=$%d", col, len(args)))
	}
	args = append(args, b.Id)
	exec(c, fmt.Sprintf(`UPDATE bookings SET %s WHERE id=$%d`, strings.Join(sets, ", "), len(args)), args...)
	saved := one[MBookings](c, `SELECT * FROM bookings WHERE id=$1`, b.Id)
	notionBookingChanged(saved)
	return bookingResponse(saved)
}

// valEq — 현재 칸 값(포인터)과 새 값(nil·string·int64·time) 비교
func valEq(cur any, v any) bool {
	switch x := cur.(type) {
	case *time.Time:
		t, isT := v.(time.Time)
		if x == nil {
			return v == nil
		}
		return isT && t.Equal(*x)
	case *float64:
		if x == nil {
			return v == nil
		}
		f, isF := v.(float64)
		return isF && f == *x
	case *int:
		if x == nil {
			return v == nil
		}
		n, isN := v.(int64)
		return isN && n == int64(*x)
	}
	return curEq(cur, v)
}

func init() {
	register(func(s *Server) {
		s.handle("GET /api/booking", authed, func(c *Ctx) any {
			st := c.QP("status")
			var rows []MBookings
			if st != nil && !javaIsBlank(st) {
				rows = all[MBookings](c, `SELECT * FROM bookings WHERE member_id=$1 AND status=$2 ORDER BY id ASC`, c.User.ID, strings.ToUpper(*st))
			} else {
				rows = all[MBookings](c, `SELECT * FROM bookings WHERE member_id=$1 ORDER BY shoot_date ASC, id ASC`, c.User.ID)
			}
			out := []O{}
			for i := range rows {
				out = append(out, bookingResponse(&rows[i]))
			}
			return out
		})

		s.handle("GET /api/booking/availability-settings", authed, func(c *Ctx) any {
			av := one[MBookingAvailability](c, `SELECT * FROM booking_availability WHERE member_id=$1`, c.User.ID)
			if av == nil {
				return availabilitySettings(p("1,2,3,4,5"), p("10:00,14:00"), 0, nil, true)
			}
			return availabilitySettings(av.Weekdays, av.TimeSlots, av.BufferHours, av.BookingNote, av.IsActive)
		})

		s.handle("PUT /api/booking/availability-settings", authed, func(c *Ctx) any {
			b := c.Body()
			wd, ts := jsonString(b["weekdays"], "weekdays"), jsonString(b["timeSlots"], "timeSlots")
			buffer := jsonPrimitiveInt(b["bufferHours"], "bufferHours")
			note := jsonString(b["bookingNote"], "bookingNote")
			active := jsonPrimitiveBool(b["active"], "active")
			av := one[MBookingAvailability](c, `SELECT * FROM booking_availability WHERE member_id=$1`, c.User.ID)
			if wd == nil {
				if av != nil {
					wd = av.Weekdays
				} else {
					wd = p("1,2,3,4,5")
				}
			}
			if ts == nil {
				if av != nil {
					ts = av.TimeSlots
				} else {
					ts = p("10:00,14:00")
				}
			}
			if av == nil {
				if wd == nil {
					wd = p("1,2,3,4,5")
				}
				if ts == nil {
					ts = p("10:00,14:00")
				}
				exec(c, `INSERT INTO booking_availability (member_id, weekdays, time_slots, buffer_hours, booking_note, is_active, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
					c.User.ID, wd, ts, buffer, note, active, nowUTC())
				return availabilitySettings(wd, ts, int(buffer), note, active)
			}
			changed := !curEq(av.Weekdays, nv(wd)) || !curEq(av.TimeSlots, nv(ts)) || int64(av.BufferHours) != buffer || !curEq(av.BookingNote, nv(note)) || av.IsActive != active
			if changed {
				exec(c, `UPDATE booking_availability SET weekdays=$1, time_slots=$2, buffer_hours=$3, booking_note=$4, is_active=$5, updated_at=$6 WHERE id=$7`,
					wd, ts, buffer, note, active, nowUTC(), av.Id)
				return availabilitySettings(wd, ts, int(buffer), note, active)
			}
			return availabilitySettings(av.Weekdays, av.TimeSlots, av.BufferHours, av.BookingNote, av.IsActive)
		})

		s.handle("GET /api/booking/blocked-dates", authed, func(c *Ctx) any {
			out := []O{}
			for _, b := range all[MBookingBlockedDates](c, `SELECT * FROM booking_blocked_dates WHERE member_id=$1 ORDER BY id ASC`, c.User.ID) {
				out = append(out, obj("id", b.Id, "date", ld(b.BlockedDate), "reason", nv(b.Reason)))
			}
			return out
		})

		s.handle("POST /api/booking/blocked-dates", authed, func(c *Ctx) any {
			b := c.Body()
			date := jsonLocalDate(b["date"], "date")
			reason := jsonString(b["reason"], "reason")
			if date == nil {
				panic(statusErr(400, "날짜를 입력해주세요"))
			}
			var id int64
			err := c.DB().QueryRow(c.ctx, `INSERT INTO booking_blocked_dates (member_id, blocked_date, reason) VALUES ($1,$2,$3) RETURNING id`, c.User.ID, *date, reason).Scan(&id)
			if err != nil {
				panic(statusErr(409, "이미 차단된 날짜입니다"))
			}
			return obj("id", id, "date", ld(*date), "reason", nv(reason))
		})

		s.handle("DELETE /api/booking/blocked-dates/{id}", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			if exec(c, `DELETE FROM booking_blocked_dates WHERE id=$1 AND member_id=$2`, id, c.User.ID) == 0 {
				panic(statusErr(403, "접근 권한이 없습니다"))
			}
			c.Status(204)
			return noContent{}
		})

		s.handle("GET /api/booking/{profileName}/availability", public, func(c *Ctx) any {
			now := time.Now().UTC()
			year, month := intParam(c, "year", int64(now.Year())), intParam(c, "month", int64(now.Month()))
			memberID := bookingArtist(c, c.Path("profileName"))
			av := one[MBookingAvailability](c, `SELECT * FROM booking_availability WHERE member_id=$1`, memberID)
			wdCSV, slotCSV := p("1,2,3,4,5"), p("10:00,14:00")
			var note *string
			if av != nil {
				wdCSV, slotCSV, note = av.Weekdays, av.TimeSlots, av.BookingNote
			}
			weekdays, slots := parseWeekdays(wdCSV), parseTimeSlots(slotCSV)
			if av != nil && !av.IsActive {
				return obj("availableDates", []string{}, "bookedSlots", O{}, "timeSlots", slots, "bookingNote", nv(note))
			}
			if month < 1 || month > 12 || year < -999999999 || year > 999999999 {
				panic(fmt.Errorf("Invalid value for MonthOfYear: %d", month))
			}
			start := time.Date(int(year), time.Month(month), 1, 0, 0, 0, 0, time.UTC)
			end := start.AddDate(0, 1, -1)
			blocked := map[string]bool{}
			for _, d := range col[time.Time](c, `SELECT blocked_date FROM booking_blocked_dates WHERE member_id=$1 AND blocked_date >= $2 AND blocked_date <= $3`, memberID, start, end) {
				blocked[ld(d)] = true
			}
			booked := O{}
			for _, b := range all[MBookings](c, `SELECT * FROM bookings WHERE member_id=$1 AND shoot_date >= $2 AND shoot_date <= $3 ORDER BY id ASC`, memberID, start, end) {
				if b.Status != nil && (*b.Status == "CONFIRMED" || *b.Status == "REQUESTED") {
					k := ld(b.ShootDate)
					t := ""
					if b.ShootTime != nil {
						t = *b.ShootTime
					}
					cur, _ := booked.Get(k).([]string)
					booked.Set(k, append(cur, t))
				}
			}
			avail := []string{}
			today := todayUTC()
			for d := start; !d.After(end); d = d.AddDate(0, 0, 1) {
				k := ld(d)
				wd := (int(d.Weekday())+6)%7 + 1
				n := 0
				if cur, has := booked.Get(k).([]string); has {
					n = len(cur)
				}
				if !d.Before(today) && weekdays[wd] && !blocked[k] && n < len(slots) {
					avail = append(avail, k)
				}
			}
			return obj("availableDates", avail, "bookedSlots", booked, "timeSlots", slots, "bookingNote", nv(note))
		})

		s.handle("POST /api/booking/{profileName}", public, func(c *Ctx) any {
			profile := c.Path("profileName")
			b := c.Body()
			date := jsonLocalDate(b["shootDate"], "shootDate")
			str := func(k string) *string { return jsonString(b[k], k) }
			shootTime, shootType, name, phone, email, memo := str("shootTime"), str("shootType"), str("clientName"), str("clientPhone"), str("clientEmail"), str("memo")
			if !s.shared.allow(c.ctx, "booking:"+bookingIP(c), 10, 60) {
				panic(statusErr(429, "너무 많은 예약 시도입니다. 잠시 후 다시 시도해주세요."))
			}
			memberID := bookingArtist(c, profile)
			if date == nil || !date.After(todayUTC()) {
				panic(statusErr(400, "촬영일은 오늘 이후 날짜여야 합니다"))
			}
			same := col[int64](c, `SELECT id FROM bookings WHERE member_id=$1 AND shoot_date=$2 AND shoot_time IS NOT DISTINCT FROM $3 LIMIT 2`, memberID, *date, shootTime)
			if len(same) > 1 {
				panic(fmt.Errorf("query did not return a unique result"))
			}
			if len(same) == 1 {
				panic(statusErr(409, "해당 시간은 이미 예약되어 있습니다"))
			}
			if name == nil {
				panic(fmt.Errorf("not-null property references a null value: clientName"))
			}
			id := insertID(c, `INSERT INTO bookings (member_id, shoot_date, shoot_time, shoot_type, client_name, client_phone, client_email, memo, status, deposit_status, balance_status, created_at)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'REQUESTED','PENDING','PENDING',$9) RETURNING id`, memberID, *date, shootTime, shootType, *name, phone, email, memo, nowUTC())
			log.Printf("New booking created: id=%d, memberId=%d, date=%s", id, memberID, ld(*date))
			saved := one[MBookings](c, `SELECT * FROM bookings WHERE id=$1`, id)
			notionBookingChanged(saved)
			return bookingResponse(saved)
		})

		s.handle("PUT /api/booking/{id}/confirm", authed, func(c *Ctx) any {
			b := ownBooking(c, c.PathLong("id"))
			d := &colSet{}
			d.set("status", "CONFIRMED")
			d.set("confirmed_at", nowUTC())
			return bookingSave(c, b, d)
		})
		s.handle("PUT /api/booking/{id}/reject", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			reason := jsonString(c.Body()["reason"], "reason")
			b := ownBooking(c, id)
			d := &colSet{}
			d.set("status", "REJECTED")
			d.set("reject_reason", nv(reason))
			return bookingSave(c, b, d)
		})
		s.handle("PUT /api/booking/{id}/cancel", authed, func(c *Ctx) any {
			b := ownBooking(c, c.PathLong("id"))
			d := &colSet{}
			d.set("status", "CANCELLED")
			d.set("cancelled_at", nowUTC())
			return bookingSave(c, b, d)
		})
		s.handle("PUT /api/booking/{id}/checklist", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			body := c.Body()
			cj := jsonString(body["checklistJson"], "checklistJson")
			dl := jsonLocalDate(body["deliveryDeadline"], "deliveryDeadline")
			b := ownBooking(c, id)
			d := &colSet{}
			d.set("checklist_json", nv(cj))
			if dl == nil {
				d.set("delivery_deadline", nil)
			} else {
				d.set("delivery_deadline", *dl)
			}
			return bookingSave(c, b, d)
		})
		s.handle("PUT /api/booking/{id}/payment", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			body := c.Body()
			ds, da := jsonString(body["depositStatus"], "depositStatus"), jsonInt(body["depositAmount"], "depositAmount")
			bs, ba := jsonString(body["balanceStatus"], "balanceStatus"), jsonInt(body["balanceAmount"], "balanceAmount")
			b := ownBooking(c, id)
			d := &colSet{}
			valid := func(v string) {
				if v != "PENDING" && v != "RECEIVED" {
					panic(statusErr(400, "수금 상태는 PENDING 또는 RECEIVED만 허용됩니다"))
				}
			}
			recv := func(v string) any {
				if v == "RECEIVED" {
					return nowUTC()
				}
				return nil
			}
			if ds != nil {
				valid(*ds)
				d.set("deposit_status", *ds)
				d.set("deposit_received_at", recv(*ds))
			}
			if da != nil {
				d.set("deposit_amount", *da)
			}
			if bs != nil {
				valid(*bs)
				d.set("balance_status", *bs)
				d.set("balance_received_at", recv(*bs))
			}
			if ba != nil {
				d.set("balance_amount", *ba)
			}
			return bookingSave(c, b, d)
		})
	})
}
