package api

// 문의 — TS inquiry/. 등록은 공개, 수신함·읽음·삭제는 수신자 본인·관리자

import (
	"log"
	"regexp"
	"strings"
)

func inquiryResponse(i *MInquiries) O {
	return obj("id", i.Id, "receiverMemberId", i.ReceiverMemberId, "senderName", i.SenderName, "senderEmail", i.SenderEmail, "shootType", nv(i.ShootType),
		"shootDate", nv(i.ShootDate), "budget", nv(i.Budget), "message", i.Message, "sourceSeriesId", nv(i.SourceSeriesId), "sourceSeriesTitle", nil,
		"isRead", i.IsRead, "createdAt", ldt(i.CreatedAt))
}

func buildInquiryHTML(name, email, shootType, shootDate, budget, message *string) string {
	esc := func(v *string) string {
		if v == nil {
			return ""
		}
		return htmlEscape(*v)
	}
	orDash := func(v *string) string {
		if v == nil {
			return "—"
		}
		return esc(v)
	}
	return `<div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#f9f9f9;border-radius:12px;">
  <h2 style="color:#5b6ef5;">✦ 새 촬영 문의</h2>
  <table style="width:100%;border-collapse:collapse;">
    <tr><td style="padding:8px 0;color:#666;width:100px;">보내는 분</td><td style="padding:8px 0;font-weight:700;">` + esc(name) + `</td></tr>
    <tr><td style="padding:8px 0;color:#666;">이메일</td><td style="padding:8px 0;">` + esc(email) + `</td></tr>
    <tr><td style="padding:8px 0;color:#666;">촬영 종류</td><td style="padding:8px 0;">` + orDash(shootType) + `</td></tr>
    <tr><td style="padding:8px 0;color:#666;">희망 날짜</td><td style="padding:8px 0;">` + orDash(shootDate) + `</td></tr>
    <tr><td style="padding:8px 0;color:#666;">예산</td><td style="padding:8px 0;">` + orDash(budget) + `</td></tr>
  </table>
  <div style="margin-top:16px;padding:16px;background:#fff;border-radius:8px;border-left:3px solid #5b6ef5;">
    <p style="color:#333;line-height:1.7;margin:0;">` + strings.ReplaceAll(esc(message), "\n", "<br>") + `</p>
  </div>
  <p style="color:#999;font-size:12px;margin-top:16px;">Happiness 포트폴리오 갤러리에서 발송된 문의입니다.</p>
</div>
`
}

var crlfRe = regexp.MustCompile(`[\r\n]+`)

func inquiryOwner(c *Ctx, id int64) *MInquiries {
	i := one[MInquiries](c, `SELECT * FROM inquiries WHERE id=$1`, id)
	if i == nil {
		panic(empty(404))
	}
	if i.ReceiverMemberId != c.User.ID && !isAdmin(c.User) {
		panic(empty(403))
	}
	return i
}

func selfMemberParam(c *Ctx) int64 {
	id := c.RequiredLong("memberId")
	if id != c.User.ID && !isAdmin(c.User) {
		panic(empty(403))
	}
	return id
}

func init() {
	register(func(s *Server) {
		s.handle("POST /api/inquiry", public, func(c *Ctx) any {
			b := c.Body()
			receiverP := jsonLong(b["receiverMemberId"], "receiverMemberId")
			str := func(k string) *string { return jsonString(b[k], k) }
			name, email, shootType, shootDate, budget, message := str("senderName"), str("senderEmail"), str("shootType"), str("shootDate"), str("budget"), str("message")
			seriesP := jsonLong(b["sourceSeriesId"], "sourceSeriesId")
			if javaIsBlank(name) {
				panic(&RawBodyError{400, obj("message", "보내는 분 이름을 입력해주세요.")})
			}
			if javaIsBlank(email) {
				panic(&RawBodyError{400, obj("message", "이메일을 입력해주세요.")})
			}
			if javaIsBlank(message) {
				panic(&RawBodyError{400, obj("message", "메시지를 입력해주세요.")})
			}
			if receiverP == nil {
				panic(&RawBodyError{400, obj("message", "receiverMemberId는 필수입니다.")})
			}
			receiver := *receiverP
			var source *int64
			if seriesP != nil {
				if owner, found := val[int64](c, `SELECT member_id FROM series WHERE id=$1`, *seriesP); found && owner == receiver {
					source = seriesP
				}
			}
			id := insertID(c, `INSERT INTO inquiries (receiver_member_id, sender_name, sender_email, shoot_type, shoot_date, budget, message, source_series_id, is_read, created_at)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,$9) RETURNING id`, receiver, javaTrim(*name), javaTrim(*email), shootType, shootDate, budget, javaTrim(*message), source, nowUTC())
			tt := "PORTFOLIO"
			if source != nil {
				tt = "SERIES"
			}
			if _, err := tryExec(c, `INSERT INTO analytics_events (event_type, target_type, target_id, member_id, created_at) VALUES ('INQUIRY_SENT',$1,$2,$3,$4)`, tt, source, receiver, nowUTC()); err != nil {
				log.Printf("[WARN] [Analytics] INQUIRY_SENT 기록 실패 (문의는 저장됨): %v", err)
			}
			saved := one[MInquiries](c, `SELECT * FROM inquiries WHERE id=$1`, id)
			notionInquiryCreated(saved)
			s.badge("inquiry", receiver)
			if artist := getMemberByID(c, receiver); artist != nil {
				if envStr("MAIL_HOST", "") == "" || javaIsBlank(&artist.Email) {
					log.Printf("Mail not configured or artist email not set — inquiry saved to DB only.")
				} else {
					subject := "[Happiness] 새 문의가 도착했습니다 — " + crlfRe.ReplaceAllString(*name, " ")
					if s.sendMail(c.ctx, artist.Email, subject, buildInquiryHTML(name, email, shootType, shootDate, budget, message), "Inquiry") {
						log.Printf("Inquiry notification sent to %s", maskEmailAudit(artist.Email))
					}
				}
			}
			return obj("message", "문의가 성공적으로 접수되었습니다.", "id", id)
		})

		s.handle("GET /api/inquiry/inbox", authed, func(c *Ctx) any {
			id := selfMemberParam(c)
			rows := all[MInquiries](c, `SELECT * FROM inquiries WHERE receiver_member_id=$1 ORDER BY created_at DESC, id DESC`, id)
			ids := []int64{}
			for _, r := range rows {
				if r.SourceSeriesId != nil {
					ids = append(ids, *r.SourceSeriesId)
				}
			}
			titles := map[int64]string{}
			if len(ids) > 0 {
				for _, sr := range all[MSeries](c, `SELECT * FROM series WHERE id = ANY($1)`, ids) {
					titles[sr.Id] = sr.Title
				}
			}
			out := []O{}
			for i := range rows {
				o := inquiryResponse(&rows[i])
				if sid := rows[i].SourceSeriesId; sid != nil {
					if t, has := titles[*sid]; has {
						o.Set("sourceSeriesTitle", t)
					}
				}
				out = append(out, o)
			}
			return out
		})

		s.handle("GET /api/inquiry/inbox/unread-count", authed, func(c *Ctx) any {
			id := selfMemberParam(c)
			return obj("count", count(c, `SELECT count(*) FROM inquiries WHERE receiver_member_id=$1 AND is_read=false`, id))
		})

		s.handle("PUT /api/inquiry/{id}/read", authed, func(c *Ctx) any {
			i := inquiryOwner(c, c.PathLong("id"))
			if !i.IsRead {
				exec(c, `UPDATE inquiries SET is_read=true WHERE id=$1`, i.Id)
				s.badge("inquiry", i.ReceiverMemberId)
			}
			return obj("message", "읽음 처리되었습니다.")
		})

		s.handle("DELETE /api/inquiry/{id}", authed, func(c *Ctx) any {
			i := inquiryOwner(c, c.PathLong("id"))
			exec(c, `DELETE FROM inquiries WHERE id=$1`, i.Id)
			if !i.IsRead {
				s.badge("inquiry", i.ReceiverMemberId)
			}
			c.Status(204)
			return noContent{}
		})
	})
}
