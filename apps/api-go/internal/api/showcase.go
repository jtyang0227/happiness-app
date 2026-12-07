package api

// 포트폴리오 신뢰 신호 4종 + 뉴스레터 — TS showcase/*.ts (Spring 1:1, 래퍼 없음)

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"regexp"
	"strings"
)

func scStr(b map[string]any, k string) *string {
	if b[k] == nil {
		return nil
	}
	v := javaToString(b[k])
	return &v
}

func scNum(b map[string]any, k string) int64 {
	if b[k] == nil {
		return 0
	}
	return javaIntValue(b[k])
}

func scHas(b map[string]any, k string) bool { _, has := b[k]; return has }

func scTrue(v any) bool { x, isBool := v.(bool); return isBool && x }

// scRequired — NOT NULL 컬럼에 null → 500
func scRequired(v *string, col string) string {
	if v == nil {
		panic(fmt.Errorf("not-null property references a null value: %s", col))
	}
	return *v
}

// scUpdate — 바뀐 칸만 UPDATE (값이 같아도 Prisma는 UPDATE하지만 응답은 같다)
func scUpdate(c *Ctx, table string, id int64, d *colSet) {
	if len(d.cols) == 0 {
		return
	}
	sets, args := []string{}, []any{}
	for i, col := range d.cols {
		args = append(args, d.vals[i])
		sets = append(sets, fmt.Sprintf("%s=$%d", col, len(args)))
	}
	args = append(args, id)
	exec(c, fmt.Sprintf(`UPDATE %s SET %s WHERE id=$%d`, table, strings.Join(sets, ", "), len(args)), args...)
}

func testimonialBody(t MTestimonials) O {
	return obj("id", t.Id, "clientName", t.ClientName, "clientRole", t.ClientRole, "content", t.Content, "shootDate", t.ShootDate,
		"featured", t.Featured, "displayOrder", t.DisplayOrder, "seriesId", t.SeriesId, "createdAt", ldt(t.CreatedAt))
}

func pressBody(p MPressFeatures) O {
	return obj("id", p.Id, "publication", p.Publication, "title", p.Title, "url", p.Url, "publishedDate", p.PublishedDate, "logoUrl", p.LogoUrl, "displayOrder", p.DisplayOrder)
}

func achievementBody(a MAchievements) O {
	return obj("id", a.Id, "type", a.Type, "title", a.Title, "organizer", a.Organizer, "location", a.Location, "yearMonth", a.YearMonth, "url", a.Url, "displayOrder", a.DisplayOrder)
}

func pricingBody(p MPricingPackages) O {
	return obj("id", p.Id, "name", p.Name, "price", p.Price, "priceLabel", p.PriceLabel, "description", p.Description, "features", p.Features,
		"featured", p.Featured, "displayOrder", p.DisplayOrder, "active", p.Active)
}

func brandBody(b MClientBrands) O {
	return obj("id", b.Id, "name", b.Name, "logoUrl", b.LogoUrl, "displayOrder", b.DisplayOrder)
}

var signedIntRe = regexp.MustCompile(`^[+-]?\d+$`)

func resolveTestimonialSeries(c *Ctx, b map[string]any) *int64 {
	v := b["seriesId"]
	if v == nil || func() bool { x := javaToString(v); return javaIsBlank(&x) }() {
		return nil
	}
	var id int64
	if _, isNum := v.(interface{ Float64() (float64, error) }); isNum {
		f, _ := v.(interface{ Float64() (float64, error) }).Float64()
		id = int64(f)
	} else {
		s := javaToString(v)
		if !signedIntRe.MatchString(s) {
			panic(statusErr(400, "잘못된 작업입니다."))
		}
		fmt.Sscan(s, &id)
	}
	owner, _ := val[*int64](c, `SELECT (SELECT member_id FROM series WHERE id=$1)`, id)
	if owner == nil || *owner != c.User.ID {
		panic(statusErr(400, "본인 작업만 연결할 수 있습니다."))
	}
	return &id
}

func newsletterToken() string {
	b := make([]byte, 16)
	rand.Read(b)
	b[6] = b[6]&0x0f | 0x40
	b[8] = b[8]&0x3f | 0x80
	return hex.EncodeToString(b)
}

var newsletterEmailRe = regexp.MustCompile("^[^@ \t\n\v\f\r]+@[^@ \t\n\v\f\r]+\\.[^@ \t\n\v\f\r]+$")

func init() {
	register(func(s *Server) {
		// ── 추천사 ──
		s.handle("GET /api/testimonials/member/{memberId}", public, func(c *Ctx) any {
			rows := all[MTestimonials](c, `SELECT * FROM testimonials WHERE member_id=$1 ORDER BY display_order, created_at DESC, id DESC`, c.PathLong("memberId"))
			out := []O{}
			for _, t := range rows {
				out = append(out, testimonialBody(t))
			}
			return out
		})
		s.handle("POST /api/testimonials", authed, func(c *Ctx) any {
			b := c.Body()
			name, content := scStr(b, "clientName"), scStr(b, "content")
			role, shoot, featured, order := scStr(b, "clientRole"), scStr(b, "shootDate"), scTrue(b["featured"]), scNum(b, "displayOrder")
			series := resolveTestimonialSeries(c, b)
			id := insertID(c, `INSERT INTO testimonials (member_id,client_name,client_role,content,shoot_date,featured,display_order,series_id,created_at)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, c.User.ID, scRequired(name, "clientName"), role, scRequired(content, "content"), shoot, featured, int32(order), series, nowUTC())
			return testimonialBody(*one[MTestimonials](c, `SELECT * FROM testimonials WHERE id=$1`, id))
		})
		s.handle("PUT /api/testimonials/{id}", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			b := c.Body()
			t := one[MTestimonials](c, `SELECT * FROM testimonials WHERE id=$1`, id)
			if t == nil || t.MemberId != c.User.ID {
				panic(statusErr(404, "추천사를 찾을 수 없습니다."))
			}
			d := &colSet{}
			if scHas(b, "clientName") {
				d.set("client_name", scRequired(scStr(b, "clientName"), "clientName"))
			}
			if scHas(b, "clientRole") {
				d.set("client_role", scStr(b, "clientRole"))
			}
			if scHas(b, "content") {
				d.set("content", scRequired(scStr(b, "content"), "content"))
			}
			if scHas(b, "shootDate") {
				d.set("shoot_date", scStr(b, "shootDate"))
			}
			if scHas(b, "featured") {
				d.set("featured", scTrue(b["featured"]))
			}
			if scHas(b, "displayOrder") {
				d.set("display_order", int32(scNum(b, "displayOrder")))
			}
			if scHas(b, "seriesId") {
				d.set("series_id", resolveTestimonialSeries(c, b))
			}
			scUpdate(c, "testimonials", id, d)
			return testimonialBody(*one[MTestimonials](c, `SELECT * FROM testimonials WHERE id=$1`, id))
		})
		s.handle("DELETE /api/testimonials/{id}", authed, func(c *Ctx) any {
			exec(c, `DELETE FROM testimonials WHERE id=$1 AND member_id=$2`, c.PathLong("id"), c.User.ID)
			return noBody(c)
		})

		// ── 언론·수상 ──
		s.handle("GET /api/press/member/{memberId}", public, func(c *Ctx) any {
			id := c.PathLong("memberId")
			press := []O{}
			for _, p := range all[MPressFeatures](c, `SELECT * FROM press_features WHERE member_id=$1 ORDER BY display_order, created_at DESC, id DESC`, id) {
				press = append(press, pressBody(p))
			}
			ach := []O{}
			for _, a := range all[MAchievements](c, `SELECT * FROM achievements WHERE member_id=$1 ORDER BY year_month DESC NULLS FIRST, display_order, id`, id) {
				ach = append(ach, achievementBody(a))
			}
			return obj("press", press, "achievements", ach)
		})
		s.handle("POST /api/press", authed, func(c *Ctx) any {
			b := c.Body()
			id := insertID(c, `INSERT INTO press_features (member_id,publication,title,url,published_date,logo_url,display_order,created_at)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, c.User.ID, scRequired(scStr(b, "publication"), "publication"), scStr(b, "title"), scStr(b, "url"),
				scStr(b, "publishedDate"), scStr(b, "logoUrl"), int32(scNum(b, "displayOrder")), nowUTC())
			return pressBody(*one[MPressFeatures](c, `SELECT * FROM press_features WHERE id=$1`, id))
		})
		s.handle("POST /api/press/achievements", authed, func(c *Ctx) any {
			b := c.Body()
			typ, title := scStr(b, "type"), scStr(b, "title")
			organizer, location, ym, u, order := scStr(b, "organizer"), scStr(b, "location"), scStr(b, "yearMonth"), scStr(b, "url"), scNum(b, "displayOrder")
			id := insertID(c, `INSERT INTO achievements (member_id,type,title,organizer,location,year_month,url,display_order,created_at)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, c.User.ID, scRequired(typ, "type"), scRequired(title, "title"), organizer, location, ym, u, int32(order), nowUTC())
			return achievementBody(*one[MAchievements](c, `SELECT * FROM achievements WHERE id=$1`, id))
		})
		s.handle("DELETE /api/press/{id}", authed, func(c *Ctx) any {
			exec(c, `DELETE FROM press_features WHERE id=$1 AND member_id=$2`, c.PathLong("id"), c.User.ID)
			return noBody(c)
		})
		s.handle("DELETE /api/press/achievements/{id}", authed, func(c *Ctx) any {
			exec(c, `DELETE FROM achievements WHERE id=$1 AND member_id=$2`, c.PathLong("id"), c.User.ID)
			return noBody(c)
		})

		// ── 촬영 패키지 ──
		listPricing := func(c *Ctx, where string, id int64) any {
			out := []O{}
			for _, p := range all[MPricingPackages](c, `SELECT * FROM pricing_packages WHERE `+where+` ORDER BY display_order, id`, id) {
				out = append(out, pricingBody(p))
			}
			return out
		}
		s.handle("GET /api/pricing/member/{memberId}", public, func(c *Ctx) any {
			return listPricing(c, "member_id=$1 AND active=true", c.PathLong("memberId"))
		})
		s.handle("GET /api/pricing/my", authed, func(c *Ctx) any { return listPricing(c, "member_id=$1", c.User.ID) })
		s.handle("POST /api/pricing", authed, func(c *Ctx) any {
			b := c.Body()
			var price *int32
			if b["price"] != nil {
				p := int32(scNum(b, "price"))
				price = &p
			}
			name := scStr(b, "name")
			label, desc, feats, featured, order := scStr(b, "priceLabel"), scStr(b, "description"), scStr(b, "features"), scTrue(b["featured"]), scNum(b, "displayOrder")
			active := b["active"] == nil || scTrue(b["active"])
			id := insertID(c, `INSERT INTO pricing_packages (member_id,name,price,price_label,description,features,featured,display_order,active,created_at)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, c.User.ID, scRequired(name, "name"), price, label, desc, feats, featured, int32(order), active, nowUTC())
			return pricingBody(*one[MPricingPackages](c, `SELECT * FROM pricing_packages WHERE id=$1`, id))
		})
		s.handle("PUT /api/pricing/{id}", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			b := c.Body()
			p := one[MPricingPackages](c, `SELECT * FROM pricing_packages WHERE id=$1`, id)
			if p == nil || p.MemberId != c.User.ID {
				panic(fmt.Errorf("not found"))
			}
			d := &colSet{}
			if scHas(b, "name") {
				d.set("name", scRequired(scStr(b, "name"), "name"))
			}
			if scHas(b, "price") {
				var price *int32
				if b["price"] != nil {
					v := int32(scNum(b, "price"))
					price = &v
				}
				d.set("price", price)
			}
			for _, kv := range [][2]string{{"priceLabel", "price_label"}, {"description", "description"}, {"features", "features"}} {
				if scHas(b, kv[0]) {
					d.set(kv[1], scStr(b, kv[0]))
				}
			}
			if scHas(b, "featured") {
				d.set("featured", scTrue(b["featured"]))
			}
			if scHas(b, "displayOrder") {
				d.set("display_order", int32(scNum(b, "displayOrder")))
			}
			if scHas(b, "active") {
				d.set("active", scTrue(b["active"]))
			}
			scUpdate(c, "pricing_packages", id, d)
			return pricingBody(*one[MPricingPackages](c, `SELECT * FROM pricing_packages WHERE id=$1`, id))
		})
		s.handle("DELETE /api/pricing/{id}", authed, func(c *Ctx) any {
			exec(c, `DELETE FROM pricing_packages WHERE id=$1 AND member_id=$2`, c.PathLong("id"), c.User.ID)
			return noBody(c)
		})

		// ── 클라이언트 브랜드 ──
		s.handle("GET /api/brands/member/{memberId}", public, func(c *Ctx) any {
			out := []O{}
			for _, x := range all[MClientBrands](c, `SELECT * FROM client_brands WHERE member_id=$1 ORDER BY display_order, created_at, id`, c.PathLong("memberId")) {
				out = append(out, brandBody(x))
			}
			return out
		})
		s.handle("POST /api/brands", authed, func(c *Ctx) any {
			b := c.Body()
			name := scRequired(scStr(b, "name"), "name")
			id := insertID(c, `INSERT INTO client_brands (member_id,name,logo_url,display_order,created_at) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
				c.User.ID, name, scStr(b, "logoUrl"), int32(scNum(b, "displayOrder")), nowUTC())
			return brandBody(*one[MClientBrands](c, `SELECT * FROM client_brands WHERE id=$1`, id))
		})
		s.handle("PUT /api/brands/{id}", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			b := c.Body()
			x := one[MClientBrands](c, `SELECT * FROM client_brands WHERE id=$1`, id)
			if x == nil || x.MemberId != c.User.ID {
				panic(fmt.Errorf("not found"))
			}
			d := &colSet{}
			if scHas(b, "name") {
				d.set("name", scRequired(scStr(b, "name"), "name"))
			}
			if scHas(b, "logoUrl") {
				d.set("logo_url", scStr(b, "logoUrl"))
			}
			if scHas(b, "displayOrder") {
				d.set("display_order", int32(scNum(b, "displayOrder")))
			}
			scUpdate(c, "client_brands", id, d)
			return brandBody(*one[MClientBrands](c, `SELECT * FROM client_brands WHERE id=$1`, id))
		})
		s.handle("DELETE /api/brands/{id}", authed, func(c *Ctx) any {
			exec(c, `DELETE FROM client_brands WHERE id=$1 AND member_id=$2`, c.PathLong("id"), c.User.ID)
			return noBody(c)
		})

		// ── 뉴스레터 ──
		s.handle("POST /api/newsletter/subscribe/{memberId}", public, func(c *Ctx) any {
			memberID := c.PathLong("memberId")
			if !s.shared.allow(c.ctx, "newsletter:"+c.ClientIP(), 5, 60) {
				panic(&RawBodyError{429, obj("error", "잠시 후 다시 시도해주세요.")})
			}
			b := c.Body()
			raw := ""
			if b["email"] != nil {
				raw = javaToString(b["email"])
			}
			email := strings.ToLower(javaTrim(raw))
			if !newsletterEmailRe.MatchString(email) {
				panic(&RawBodyError{400, obj("error", "이메일 형식이 올바르지 않습니다.")})
			}
			ex := one[MNewsletterSubscribers](c, `SELECT * FROM newsletter_subscribers WHERE member_id=$1 AND email=$2 ORDER BY id LIMIT 1`, memberID, email)
			if ex != nil {
				c.Status(200)
				if ex.UnsubscribedAt != nil {
					exec(c, `UPDATE newsletter_subscribers SET unsubscribed_at=NULL WHERE id=$1`, ex.Id)
					return obj("status", "resubscribed")
				}
				return obj("status", "already_subscribed")
			}
			exec(c, `INSERT INTO newsletter_subscribers (member_id,email,token,subscribed_at) VALUES ($1,$2,$3,$4)`, memberID, email, newsletterToken(), nowUTC())
			return obj("status", "subscribed")
		})
		s.handle("GET /api/newsletter/unsubscribe/{token}", public, func(c *Ctx) any {
			sub := one[MNewsletterSubscribers](c, `SELECT * FROM newsletter_subscribers WHERE token=$1`, c.Path("token"))
			if sub == nil {
				panic(&EmptyError{404})
			}
			exec(c, `UPDATE newsletter_subscribers SET unsubscribed_at=$2 WHERE id=$1`, sub.Id, nowUTC())
			return obj("status", "unsubscribed")
		})
		s.handle("GET /api/newsletter/subscribers", authed, func(c *Ctx) any {
			rows := all[MNewsletterSubscribers](c, `SELECT * FROM newsletter_subscribers WHERE member_id=$1 AND unsubscribed_at IS NULL ORDER BY subscribed_at DESC, id DESC`, c.User.ID)
			subs := []O{}
			for _, r := range rows {
				subs = append(subs, obj("id", r.Id, "email", r.Email, "subscribedAt", ldt(r.SubscribedAt)))
			}
			return obj("count", len(rows), "subscribers", subs)
		})
	})
}
