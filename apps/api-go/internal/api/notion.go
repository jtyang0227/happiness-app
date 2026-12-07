package api

// 노션 운영 센터 동기화(TS ops/notion-sync) — NOTION_TOKEN·DB ID 없으면 아무것도 안 함, 요청을 막지 않는다

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"regexp"
	"strings"
	"time"
)

var notionStatus = map[string]string{"REQUESTED": "요청", "CONFIRMED": "확정", "REJECTED": "거절", "CANCELLED": "취소"}
var notionShoot = map[string]string{"WEDDING": "웨딩", "SNAP": "스냅", "PROFILE": "프로필", "MATERNITY": "만삭", "NEWBORN": "신생아", "COMMERCIAL": "상업", "CUSTOM": "협의"}
var notionPay = map[string]string{"PENDING": "미수", "RECEIVED": "수금"}

func nText(s *string) any {
	if s == nil || *s == "" {
		return obj("rich_text", []any{})
	}
	return obj("rich_text", []any{obj("text", obj("content", jsSlice(*s, 0, 2000)))})
}
func nTitle(s string) any {
	return obj("title", []any{obj("text", obj("content", jsSlice(s, 0, 200)))})
}
func nSelect(s *string) any {
	if s == nil || *s == "" {
		return obj("select", nil)
	}
	return obj("select", obj("name", strings.ReplaceAll(*s, ",", " ")))
}
func nDate(d *string) any {
	if d == nil {
		return obj("date", nil)
	}
	return obj("date", obj("start", *d))
}
func nNum(n any) any { return obj("number", n) }

func maskName(name *string) string {
	s := ""
	if name != nil {
		s = jsTrim(*name)
	}
	r := []rune(s)
	switch len(r) {
	case 0:
		return "(이름 없음)"
	case 1:
		return "*"
	case 2:
		return string(r[0]) + "*"
	}
	return string(r[0]) + strings.Repeat("*", len(r)-2) + string(r[len(r)-1])
}

func labelOr(m map[string]string, v *string) *string {
	if v == nil || *v == "" {
		return nil
	}
	if l, has := m[*v]; has {
		return &l
	}
	return v
}

func dateStr(t *time.Time) *string {
	if t == nil {
		return nil
	}
	s := ld(*t)
	return &s
}

func bookingProperties(b *MBookings, contact bool) O {
	typ := labelOr(notionShoot, b.ShootType)
	t := maskName(&b.ClientName)
	if typ != nil {
		t += " · " + *typ
	}
	var st *string
	if b.Status != nil {
		if l, has := notionStatus[*b.Status]; has {
			st = &l
		} else {
			st = b.Status
		}
	}
	pay := func(v *string) *string {
		if v == nil {
			return nil
		}
		if l, has := notionPay[*v]; has {
			return &l
		}
		return nil
	}
	sd := ld(b.ShootDate)
	ca := ld(b.CreatedAt)
	p := obj("고객", nTitle(t), "예약 ID", nNum(b.Id), "상태", nSelect(st), "촬영일", nDate(&sd), "촬영 시간", nText(b.ShootTime), "촬영 종류", nSelect(typ),
		"작가 회원 ID", nNum(b.MemberId), "납품 기한", nDate(dateStr(b.DeliveryDeadline)), "계약금", nNum(nv(b.DepositAmount)), "계약금 상태", nSelect(pay(b.DepositStatus)),
		"잔금", nNum(nv(b.BalanceAmount)), "잔금 상태", nSelect(pay(b.BalanceStatus)), "메모", nText(b.Memo), "거절 사유", nText(b.RejectReason), "접수일", nDate(&ca))
	if contact {
		parts := []string{}
		for _, v := range []*string{b.ClientPhone, b.ClientEmail} {
			if v != nil && *v != "" {
				parts = append(parts, *v)
			}
		}
		var c *string
		if len(parts) > 0 {
			j := strings.Join(parts, " / ")
			c = &j
		}
		p = append(p, KV{"연락처", nText(c)})
	}
	return p
}

var wsRe = regexp.MustCompile(`\s+`)
var ymdRe = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

func inquiryProperties(i *MInquiries, contact bool) O {
	typ := labelOr(notionShoot, i.ShootType)
	label := "문의"
	if typ != nil {
		label = *typ
	}
	summary := jsTrim(wsRe.ReplaceAllString(i.Message, " "))
	if jsLen(summary) > 200 {
		summary = jsSlice(summary, 0, 200) + "…"
	}
	var want *string
	if i.ShootDate != nil && ymdRe.MatchString(*i.ShootDate) {
		want = i.ShootDate
	}
	src, state := "앱", "새 문의"
	ca := ld(i.CreatedAt)
	p := obj("제목", nTitle(maskName(&i.SenderName)+" · "+label), "문의 ID", nNum(i.Id), "출처", nSelect(&src), "처리 상태", nSelect(&state),
		"작가 회원 ID", nNum(i.ReceiverMemberId), "촬영 종류", nText(typ), "희망 날짜", nDate(want), "예산", nText(i.Budget), "요약", nText(&summary), "접수일", nDate(&ca))
	if contact {
		p = append(p, KV{"연락처", nText(&i.SenderEmail)})
	}
	return p
}

func notionToken() string { return jsTrim(envStr("NOTION_TOKEN", "")) }

func notionBookingChanged(b *MBookings) {
	db := jsTrim(envStr("NOTION_BOOKING_DB_ID", ""))
	if notionToken() == "" || db == "" {
		return
	}
	props := bookingProperties(b, envStr("OPS_NOTION_INCLUDE_CONTACT", "") == "true")
	go func() {
		if err := notionUpsert(db, "예약 ID", b.Id, props, false); err != nil {
			log.Printf("[WARN] [Notion] 예약 %d 동기화 실패 (예약은 저장됨): %v", b.Id, err)
		}
	}()
}

func notionInquiryCreated(i *MInquiries) {
	db := jsTrim(envStr("NOTION_INQUIRY_DB_ID", ""))
	if notionToken() == "" || db == "" {
		return
	}
	props := inquiryProperties(i, envStr("OPS_NOTION_INCLUDE_CONTACT", "") == "true")
	go func() {
		if err := notionUpsert(db, "문의 ID", i.Id, props, true); err != nil {
			log.Printf("[WARN] [Notion] 문의 %d 동기화 실패 (문의는 저장됨): %v", i.Id, err)
		}
	}()
}

func notionUpsert(dbID, keyProp string, key int64, props O, createOnly bool) error {
	var found struct {
		Results []struct {
			ID string `json:"id"`
		} `json:"results"`
	}
	if err := notionCall("POST", "/databases/"+dbID+"/query", obj("filter", obj("property", keyProp, "number", obj("equals", key)), "page_size", 1), &found); err != nil {
		return err
	}
	if len(found.Results) > 0 {
		if !createOnly {
			return notionCall("PATCH", "/pages/"+found.Results[0].ID, obj("properties", props), nil)
		}
		return nil
	}
	return notionCall("POST", "/pages", obj("parent", obj("database_id", dbID), "properties", props), nil)
}

func notionCall(method, path string, body any, out any) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	buf, _ := marshal(body)
	req, _ := http.NewRequestWithContext(ctx, method, "https://api.notion.com/v1"+path, bytes.NewReader(buf))
	req.Header.Set("Authorization", "Bearer "+notionToken())
	req.Header.Set("Notion-Version", "2022-06-28")
	req.Header.Set("Content-Type", "application/json")
	res, err := extClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode/100 != 2 {
		return fmt.Errorf("Notion %s %s → %d", method, strings.Split(path, "/")[1], res.StatusCode)
	}
	if out != nil {
		return json.NewDecoder(res.Body).Decode(out)
	}
	return nil
}
