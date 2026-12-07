package api

// AI 출사 추천·모임 소개 추천·색 사냥 — TS gathering-ai.controller.ts, gathering-ai-suggest.controller.ts, gathering-color-hunt.controller.ts

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

var (
	fenceRe      = regexp.MustCompile("^```(?:json)?\\s*|\\s*```$")
	hashtagSplit = regexp.MustCompile(`[\s,\x{00a0}\x{1680}\x{2000}-\x{200a}\x{2028}\x{2029}\x{202f}\x{205f}\x{3000}\x{feff}]+`)
	hashHead     = regexp.MustCompile(`^#+`)
	hexColor     = regexp.MustCompile(`^#[0-9A-F]{6}$`)
	aiHitsMu     sync.Mutex
	aiHits       = map[int64][]time.Time{}
	sugMu        sync.Mutex
	sugCache     = map[string]sugEntry{}
	sugOrder     []string
	geminiURL    = "https://generativelanguage.googleapis.com/v1beta/models/"
)

type sugEntry struct {
	at    time.Time
	value []O
}

// aiStr — 문자열이면 태그 제거·trim·길이 자르기, 아니면 ""
func aiStr(v any, max int) string {
	s, isStr := v.(string)
	if !isStr {
		return ""
	}
	return jsSlice(jsTrim(tagRe.ReplaceAllString(s, "")), 0, max)
}

func aiStrs(v any, n, max int) []string {
	out := []string{}
	arr, _ := v.([]any)
	for _, x := range arr {
		if s := aiStr(x, max); s != "" {
			out = append(out, s)
		}
	}
	if len(out) > n {
		out = out[:n]
	}
	return out
}

func asMap(v any) map[string]any { m, _ := v.(map[string]any); return m }

func firstN(v any, n int) []any {
	arr, _ := v.([]any)
	if len(arr) > n {
		arr = arr[:n]
	}
	return arr
}

// normalizeAiResult — 모델 응답을 화면이 믿고 그릴 모양으로
func normalizeAiResult(raw any) O {
	r := asMap(raw)
	places := []O{}
	for _, p := range firstN(r["places"], 5) {
		o := asMap(p)
		if name := aiStr(o["name"], 60); name != "" {
			places = append(places, obj("name", name, "area", aiStr(o["area"], 60), "reason", aiStr(o["reason"], 400), "bestTime", aiStr(o["bestTime"], 80),
				"shootingPoints", aiStrs(o["shootingPoints"], 5, 80), "concept", aiStr(o["concept"], 120), "rainAlternative", aiStr(o["rainAlternative"], 200)))
		}
	}
	foods := []O{}
	for _, f := range firstN(r["foods"], 6) {
		o := asMap(f)
		if name := aiStr(o["name"], 40); name != "" {
			foods = append(foods, obj("name", name, "note", aiStr(o["note"], 150)))
		}
	}
	return obj("summary", aiStr(r["summary"], 600), "season", aiStr(r["season"], 20), "places", places, "foods", foods,
		"restaurantTip", aiStr(r["restaurantTip"], 300), "transport", aiStr(r["transport"], 300), "parking", aiStr(r["parking"], 300),
		"weatherNote", aiStr(r["weatherNote"], 300), "cautions", aiStrs(r["cautions"], 5, 200))
}

func seasonOf(month int) string {
	switch {
	case month >= 3 && month <= 5:
		return "봄"
	case month >= 6 && month <= 8:
		return "여름"
	case month >= 9 && month <= 11:
		return "가을"
	}
	return "겨울"
}

func sampleAiResult(month int, region string) O {
	season := seasonOf(month)
	theme := map[string][2]string{"봄": {"꽃길 산책로", "강변 공원"}, "여름": {"계곡·숲길", "해 질 녘 바닷가"}, "가을": {"단풍 숲길", "억새 언덕"}, "겨울": {"설경 공원", "야경 전망대"}}[season]
	r := region
	if r == "" {
		r = "지역 미정"
	}
	places := []O{}
	for i, t := range theme {
		bt := "일몰 1시간 전"
		if i == 0 {
			bt = "오전 9~11시(부드러운 빛)"
		}
		places = append(places, obj("name", "(예시) "+t, "area", r, "reason", season+"에 흔히 추천되는 유형의 장소 예시입니다. 실제 장소가 아닙니다.",
			"bestTime", bt, "shootingPoints", []string{"역광 인물", "넓은 화각 풍경"}, "concept", season+" 감성 스냅", "rainAlternative", "(예시) 실내 전시관·카페"))
	}
	return obj("summary", fmt.Sprintf("[샘플] %s %d월(%s) 출사를 가정한 개발용 예시입니다. AI 키(GEMINI_API_KEY)가 설정되면 실제 추천으로 바뀝니다.", r, month, season),
		"season", season, "places", places,
		"foods", []O{obj("name", "(예시) 지역 제철 음식", "note", "샘플 데이터 — 실제 추천이 아닙니다.")},
		"restaurantTip", "샘플 데이터입니다. 실제 맛집 정보가 아닙니다.", "transport", "샘플 데이터입니다.", "parking", "샘플 데이터입니다.",
		"weatherNote", "날씨·개화 정보는 연동되어 있지 않습니다(예상 정보도 아님).", "cautions", []string{"개발용 샘플 결과입니다."})
}

const aiRecSystem = `너는 한국 사진 출사 코디네이터다. 주어진 출사 날짜·지역·계절·참여자 촬영 취향으로 출사 장소를 추천한다.
반드시 아래 JSON 하나만 출력한다(설명 문장·코드 블록 금지):
{"summary":"","season":"봄|여름|가을|겨울","places":[{"name":"","area":"","reason":"","bestTime":"","shootingPoints":[""],"concept":"","rainAlternative":""}],"foods":[{"name":"","note":""}],"restaurantTip":"","transport":"","parking":"","weatherNote":"","cautions":[""]}
규칙:
- places는 2~4곳, 그 지역에서 널리 알려진 장소 이름만. 모르는 지역이면 장소 유형으로 쓰고 이름에 "(유형)"을 붙인다.
- 주소, 영업시간, 전화번호, 가격, 입장료를 절대 쓰지 않는다.
- 개화·단풍·날씨는 "예년 기준 예상"으로만 쓰고 확정적으로 말하지 않는다. 실시간 정보가 없다는 것을 weatherNote에 밝힌다.
- 맛집은 상호를 지어내지 말고 restaurantTip에 찾는 방법(지역 시장·제철 음식 키워드 등)만 쓴다. foods는 그 지역·계절에 일반적으로 알려진 음식.
- transport·parking은 일반적인 안내만(대중교통 이용 권장 등), 확인되지 않은 구체 정보 금지.
- 한국어로, 각 문장은 짧게.`

// geminiCall — generateContent 한 번. 응답 상태와 본문
func geminiCall(ctx context.Context, key, model, system, prompt string, gen map[string]any, timeout time.Duration) (int, []byte, error) {
	body, _ := json.Marshal(map[string]any{
		"contents":          []any{map[string]any{"role": "user", "parts": []any{map[string]any{"text": prompt}}}},
		"systemInstruction": map[string]any{"parts": []any{map[string]any{"text": system}}},
		"generationConfig":  gen,
	})
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, "POST", geminiURL+url.PathEscape(model)+":generateContent", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-goog-api-key", key)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return 0, nil, err
	}
	defer res.Body.Close()
	b, err := io.ReadAll(res.Body)
	return res.StatusCode, b, err
}

// geminiJSON — 응답 본문에서 첫 후보 글을 꺼내 JSON으로
func geminiJSON(body []byte) (any, error) {
	var data struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text any `json:"text"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	if err := json.Unmarshal(body, &data); err != nil {
		return nil, err
	}
	text := ""
	if len(data.Candidates) > 0 && len(data.Candidates[0].Content.Parts) > 0 && data.Candidates[0].Content.Parts[0].Text != nil {
		text = fmt.Sprint(data.Candidates[0].Content.Parts[0].Text)
	}
	var v any
	d := json.NewDecoder(strings.NewReader(fenceRe.ReplaceAllString(text, "")))
	d.UseNumber()
	if err := d.Decode(&v); err != nil {
		return nil, err
	}
	return v, nil
}

func aiRecBody(r *MGatheringAiRecommendations) O {
	var raw any
	d := json.NewDecoder(strings.NewReader(r.ResultJson))
	d.UseNumber()
	if err := d.Decode(&raw); err != nil {
		raw = nil
	}
	return obj("id", r.Id, "source", r.Source, "model", nv(r.Model), "question", nv(r.Question), "memberId", r.MemberId,
		"result", normalizeAiResult(raw), "createdAt", ldt(r.CreatedAt))
}

// ── 모임 소개 추천 ──

func normalizeHashtags(v any) string {
	raw := ""
	switch x := v.(type) {
	case string:
		raw = x
	case []any:
		parts := []string{}
		for _, e := range x {
			switch y := e.(type) {
			case nil:
				parts = append(parts, "")
			case string:
				parts = append(parts, y)
			case json.Number:
				parts = append(parts, jsNumberString(y))
			case bool:
				parts = append(parts, fmt.Sprint(y))
			default:
				parts = append(parts, "[object Object]")
			}
		}
		raw = strings.Join(parts, " ")
	}
	tags := []string{}
	for _, t := range hashtagSplit.Split(tagRe.ReplaceAllString(raw, ""), -1) {
		t = jsTrim(hashHead.ReplaceAllString(t, ""))
		if t != "" {
			tags = append(tags, t)
		}
	}
	if len(tags) > 5 {
		tags = tags[:5]
	}
	out := []string{}
	for _, t := range tags {
		out = append(out, "#"+jsSlice(t, 0, 20))
	}
	return strings.Join(out, " ")
}

func normalizeSuggestions(raw any) []O {
	list, isArr := raw.([]any)
	if !isArr {
		list, _ = asMap(raw)["suggestions"].([]any)
	}
	if len(list) > 3 {
		list = list[:3]
	}
	out := []O{}
	for _, x := range list {
		o := asMap(x)
		label, desc := aiStr(o["label"], 40), aiStr(o["description"], 200)
		if label == "" || desc == "" {
			continue
		}
		out = append(out, obj("label", label, "description", desc, "detailDescription", aiStr(o["detailDescription"], 800),
			"shootTheme", aiStr(o["shootTheme"], 60), "preparationNote", aiStr(o["preparationNote"], 200), "hashtags", normalizeHashtags(o["hashtags"])))
	}
	return out
}

func sug(label, desc, detail, theme, prep, tags string) O {
	return obj("label", label, "description", desc, "detailDescription", detail, "shootTheme", theme, "preparationNote", prep, "hashtags", tags)
}

func sampleSuggestions(title string, perf bool) []O {
	t := jsTrim(title)
	if perf {
		return []O{
			sug("같이 예매하고 같이 보기", t+", 함께 예매하고 같이 볼 분을 모아요.", "예매 오픈 시간에 맞춰 각자 예매하고, 좌석 우선순위 메모로 서로 정보를 나눠요.\n관람 후 원하는 분은 짧게 후기를 나눠요.", "", "예매처 회원가입·결제 수단을 미리 준비해 주세요.", "#같이관람 #예매메이트"),
			sug("처음 오셔도 괜찮아요", t+"을(를) 혼자 가기 아쉬운 분들 모여요.", "처음 참여하셔도 괜찮아요. 공연 전 만나서 인사하고 함께 입장해요.\n관람 후 자유롭게 해산해요.", "", "신분증과 예매 내역을 챙겨 주세요.", "#동행 #처음환영"),
			sug("관람 후 이야기 나누기", t+" 보고 나서 이야기 나눌 분 구해요.", "각자 관람 후 근처에서 만나 좋았던 장면을 이야기해요.\n부담 없이 참여해 주세요.", "", "관람 후 시간을 30분쯤 비워 두세요.", "#관람후기 #공연동행"),
		}
	}
	return []O{
		sug("천천히 걸으며 찍는 산책 출사", t+", 천천히 걸으며 마음에 드는 장면을 담아요.", "모여서 간단히 인사한 뒤 정해진 코스를 함께 걸으며 촬영해요.\n중간에 쉬면서 서로 찍은 사진을 보여 주고, 마지막에 단체 사진을 남겨요.", "거리 스냅", "편한 신발, 여분 배터리와 메모리 카드를 챙겨 주세요.", "#출사 #산책스냅 #주말출사"),
		sug("초보 환영 · 서로 찍어 주기", t+", 처음이어도 괜찮아요. 서로 찍어 주며 배워요.", "카메라·휴대폰 모두 환영해요. 짝을 지어 서로 인물 사진을 찍어 주고\n구도·빛 잡는 법을 편하게 나눠요.", "인물 스냅", "카메라나 휴대폰, 보조 배터리를 챙겨 주세요.", "#초보환영 #인물스냅 #사진모임"),
		sug("빛 좋은 시간에 집중하기", t+", 빛이 좋은 시간에 맞춰 짧고 굵게 찍어요.", "해가 낮게 뜨는 시간에 맞춰 모여 1~2시간 집중해서 촬영해요.\n끝나고 원하는 분은 함께 사진을 골라요.", "빛과 그림자", "시간에 늦지 않게 와 주세요. 삼각대는 선택이에요.", "#골든아워 #빛사냥 #출사"),
	}
}

const aiSuggestSystem = `너는 한국 사진 커뮤니티 앱의 모임 소개 글 도우미다. 모임 제목을 보고 모임 만들기 칸을 채울 안 3개를 쓴다.
반드시 아래 JSON 하나만 출력한다(설명 문장·코드 블록 금지):
{"suggestions":[{"label":"","description":"","detailDescription":"","shootTheme":"","preparationNote":"","hashtags":[""]}]}
규칙:
- 3개는 서로 분위기가 달라야 한다(예: 차분한 산책 / 초보 환영 / 특정 빛·테마 집중).
- label: 안을 구분하는 짧은 이름 20자 이내. description: 한 줄 소개 60자 이내. detailDescription: 진행 방식 2~3문장, 줄바꿈 가능.
- shootTheme: 촬영 테마 20자 이내(공연·전시 모임이면 빈 문자열). preparationNote: 준비물 한 문장. hashtags: 3~5개, #없이.
- 장소 주소, 날짜, 시간, 가격, 참가비, 인원, 연락처, 실존 인물·상호를 지어내지 않는다. 제목에 있는 장소 이름만 쓸 수 있다.
- 친근한 한국어 존댓말, 과장·이모지 없이.`

// ── 색 사냥 ──

func readPalette(b map[string]any) []O {
	raw, isArr := b["colors"].([]any)
	if !isArr {
		panic(statusErr(400, "colors 목록이 필요합니다."))
	}
	out := []O{}
	if len(raw) == 0 {
		return out
	}
	if len(raw) < 3 || len(raw) > 5 {
		panic(statusErr(400, "색은 3~5개를 골라 주세요."))
	}
	seen := map[string]bool{}
	for _, x := range raw {
		o, isObj := x.(map[string]any)
		if !isObj {
			panic(statusErr(400, "색 형식이 올바르지 않습니다."))
		}
		hex := ""
		if s, isStr := o["hex"].(string); isStr {
			hex = strings.ToUpper(jsTrim(s))
		}
		if !hexColor.MatchString(hex) {
			panic(statusErr(400, "색은 #RRGGBB 형식이어야 합니다."))
		}
		if seen[hex] {
			panic(statusErr(400, "같은 색을 두 번 고를 수 없습니다."))
		}
		seen[hex] = true
		name := ""
		if s, isStr := o["name"].(string); isStr {
			name = jsTrim(tagRe.ReplaceAllString(s, ""))
		}
		if name == "" {
			panic(statusErr(400, "색마다 이름을 적어 주세요."))
		}
		if len([]rune(name)) > 12 {
			panic(statusErr(400, "색 이름은 12자까지 적을 수 있습니다."))
		}
		out = append(out, obj("hex", hex, "name", name))
	}
	return out
}

func parsePalette(s *string) []O {
	out := []O{}
	if s == nil || *s == "" {
		return out
	}
	var v []any
	if json.Unmarshal([]byte(*s), &v) != nil {
		return out
	}
	for _, x := range v {
		o := asMap(x)
		h, hs := o["hex"].(string)
		n, ns := o["name"].(string)
		if hs && ns {
			out = append(out, obj("hex", h, "name", n))
		}
	}
	return out
}

func init() {
	register(func(s *Server) {
		s.handle("GET /api/gatherings/{id}/ai-recommendations", public, func(c *Ctx) any {
			g := mustGathering(c, c.PathLong("id"))
			out := []O{}
			for _, r := range all[MGatheringAiRecommendations](c, `SELECT * FROM gathering_ai_recommendations WHERE gathering_id=$1 ORDER BY created_at DESC, id DESC LIMIT 20`, g.Id) {
				out = append(out, aiRecBody(&r))
			}
			return out
		})

		s.handle("POST /api/gatherings/{id}/ai-recommendations", authed, func(c *Ctx) any {
			id := c.PathLong("id")
			b := c.Body()
			g := mustGathering(c, id)
			st, _ := val[string](c, `SELECT status FROM gathering_participants WHERE gathering_id=$1 AND member_id=$2 ORDER BY id LIMIT 1`, g.Id, c.User.ID)
			if g.CreatedBy != c.User.ID && !isAdmin(c.User) && st != "PARTICIPATING" && st != "WAITING" {
				panic(statusErr(403, "출사를 만든 사람이나 참가 신청한 회원만 추천을 받을 수 있습니다."))
			}
			now := time.Now()
			aiHitsMu.Lock()
			recent := []time.Time{}
			for _, t := range aiHits[c.User.ID] {
				if now.Sub(t) < 10*time.Minute {
					recent = append(recent, t)
				}
			}
			if len(recent) >= 5 {
				aiHits[c.User.ID] = recent
				aiHitsMu.Unlock()
				panic(statusErr(429, "AI 추천은 10분에 5번까지 받을 수 있어요. 잠시 후 다시 시도해 주세요."))
			}
			aiHits[c.User.ID] = append(recent, now)
			aiHitsMu.Unlock()

			var question any
			if q := aiStr(func() any {
				if v := jsonString(b["question"], "question"); v != nil {
					return *v
				}
				return nil
			}(), 300); q != "" {
				question = q
			}
			start := g.StartDateTime.UTC()
			month := int(start.Month())
			var spotName, spotRegion, pollRegion string
			if g.SpotId != nil {
				if sp := one[MSpots](c, `SELECT * FROM spots WHERE id=$1`, *g.SpotId); sp != nil {
					spotName = sp.Name
					if sp.Region != nil {
						spotRegion = *sp.Region
					}
				}
			}
			if v, has := val[*string](c, `SELECT region FROM outing_polls WHERE gathering_id=$1 ORDER BY id LIMIT 1`, g.Id); has && v != nil {
				pollRegion = *v
			}
			parts := []string{}
			for _, x := range []string{pollRegion, spotRegion, g.Location} {
				if x != "" {
					parts = append(parts, x)
				}
			}
			region := strings.Join(parts, " / ")
			tally := map[string]int{}
			order := []string{}
			pids := col[int64](c, `SELECT member_id FROM gathering_participants WHERE gathering_id=$1 AND status='PARTICIPATING'`, g.Id)
			if len(pids) > 0 {
				for _, sp := range col[*string](c, `SELECT specialties FROM members WHERE id = ANY($1)`, pids) {
					if sp == nil {
						continue
					}
					for _, x := range strings.Split(*sp, ",") {
						x = jsTrim(x)
						if x == "" {
							continue
						}
						if _, has := tally[x]; !has {
							order = append(order, x)
						}
						tally[x]++
					}
				}
			}
			sort.SliceStable(order, func(i, j int) bool { return tally[order[i]] > tally[order[j]] })
			if len(order) > 5 {
				order = order[:5]
			}
			tl := []string{}
			for _, k := range order {
				tl = append(tl, fmt.Sprintf("%s %d명", k, tally[k]))
			}
			tastes := strings.Join(tl, ", ")
			if tastes == "" {
				tastes = "정보 없음"
			}

			key := strings.TrimSpace(os.Getenv("GEMINI_API_KEY"))
			source := "SAMPLE"
			var model any
			var result O
			if key == "" {
				result = sampleAiResult(month, region)
			} else {
				m := os.Getenv("GEMINI_MODEL")
				if m == "" {
					m = "gemini-3-flash-preview"
				}
				model = m
				wd := []string{"일", "월", "화", "수", "목", "금", "토"}[start.Weekday()]
				rg := region
				if rg == "" {
					rg = "미정"
				}
				prompt := fmt.Sprintf("출사 날짜: %d년 %d월 %d일(%s) %s\n지역/장소: %s", start.Year(), month, start.Day(), wd, seasonOf(month), rg)
				if spotName != "" {
					prompt += fmt.Sprintf(" (출사 스팟: %s)", spotName)
				}
				prompt += fmt.Sprintf("\n출사 제목: %s\n참여자 촬영 취향: %s", g.Title, tastes)
				if question != nil {
					prompt += "\n추가 질문: " + question.(string)
				}
				err := func() error {
					status, body, err := geminiCall(c.ctx, key, m, aiRecSystem, prompt, map[string]any{"responseMimeType": "application/json", "temperature": 0.6}, 30*time.Second)
					if err != nil {
						return err
					}
					if status < 200 || status > 299 {
						return fmt.Errorf("HTTP %d %s", status, jsSlice(string(body), 0, 200))
					}
					v, err := geminiJSON(body)
					if err != nil {
						return err
					}
					result = normalizeAiResult(v)
					if len(result.Get("places").([]O)) == 0 {
						return fmt.Errorf("추천 장소가 비어 있음")
					}
					return nil
				}()
				if err != nil {
					log.Printf("[ERROR] [AI] Gemini 추천 실패: gathering=%d: %v", g.Id, err)
					panic(statusErr(503, "AI 추천을 받지 못했어요. 잠시 후 다시 시도해 주세요."))
				}
				source = "AI"
			}
			js, _ := marshal(result)
			rid := insertID(c, `INSERT INTO gathering_ai_recommendations (gathering_id, member_id, source, model, question, result_json, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
				g.Id, c.User.ID, source, model, question, string(js), nowUTC())
			log.Printf("[AI] 추천 저장: gathering=%d, source=%s, by=%d", g.Id, source, c.User.ID)
			return aiRecBody(one[MGatheringAiRecommendations](c, `SELECT * FROM gathering_ai_recommendations WHERE id=$1`, rid))
		})

		s.handle("POST /api/gatherings/ai-suggest", authed, func(c *Ctx) any {
			c.Status(200)
			b := c.Body()
			var tv any
			if v := jsonString(b["title"], "title"); v != nil {
				tv = *v
			}
			title := aiStr(tv, 60)
			if jsLen(title) < 2 {
				panic(statusErr(400, "모임 제목을 두 글자 이상 입력해 주세요."))
			}
			cat := jsonString(b["category"], "category")
			perf := cat != nil && *cat == "PERFORMANCE"
			key := strings.TrimSpace(os.Getenv("GEMINI_API_KEY"))
			if key == "" {
				return obj("source", "SAMPLE", "suggestions", sampleSuggestions(title, perf))
			}
			ck := "O|" + title
			if perf {
				ck = "P|" + title
			}
			sugMu.Lock()
			hit, has := sugCache[ck]
			sugMu.Unlock()
			if has && time.Since(hit.at) < time.Hour {
				return obj("source", "AI", "suggestions", hit.value)
			}
			if !s.shared.allow(c.ctx, fmt.Sprintf("gathering-ai-suggest:%d", c.User.ID), 10, 600) {
				panic(statusErr(429, "AI 추천은 10분에 10번까지 받을 수 있어요. 잠시 후 다시 눌러 주세요."))
			}
			models := []string{}
			m0 := os.Getenv("GEMINI_MODEL")
			if m0 == "" {
				m0 = "gemini-3-flash-preview"
			}
			models = append(models, m0)
			if m0 != "gemini-3.1-flash-lite" {
				models = append(models, "gemini-3.1-flash-lite")
			}
			kind := "사진 출사"
			if perf {
				kind = "공연·전시 함께 보기"
			}
			prompt := fmt.Sprintf("모임 종류: %s\n모임 제목: %s", kind, title)
			gen := map[string]any{"responseMimeType": "application/json", "temperature": 0.8, "maxOutputTokens": 4096}
			list, err := func() ([]O, error) {
				var status int
				var body []byte
				got := false
				for _, m := range models {
					st, bd, err := geminiCall(c.ctx, key, m, aiSuggestSystem, prompt, gen, 20*time.Second)
					if err != nil {
						log.Printf("[WARN] [AI] %s 호출 실패: %v", m, err)
						got = false
						continue
					}
					status, body, got = st, bd, true
					if (st >= 200 && st <= 299) || (st != 404 && st != 429 && st != 500 && st != 503) {
						break
					}
					log.Printf("[WARN] [AI] %s 응답 %d — 다음 모델 시도", m, st)
				}
				if !got {
					return nil, fmt.Errorf("모든 모델 호출 실패")
				}
				if status < 200 || status > 299 {
					return nil, fmt.Errorf("HTTP %d %s", status, jsSlice(string(body), 0, 200))
				}
				v, err := geminiJSON(body)
				if err != nil {
					return nil, err
				}
				out := normalizeSuggestions(v)
				if len(out) == 0 {
					return nil, fmt.Errorf("추천이 비어 있음")
				}
				return out, nil
			}()
			if err != nil {
				log.Printf("[WARN] [AI] 모임 소개 추천 실패 → 기본 문구: by=%d: %v", c.User.ID, err)
				return obj("source", "SAMPLE", "suggestions", sampleSuggestions(title, perf))
			}
			sugMu.Lock()
			if _, exists := sugCache[ck]; !exists {
				if len(sugOrder) >= 200 {
					delete(sugCache, sugOrder[0])
					sugOrder = sugOrder[1:]
				}
				sugOrder = append(sugOrder, ck)
			}
			sugCache[ck] = sugEntry{time.Now(), list}
			sugMu.Unlock()
			return obj("source", "AI", "suggestions", list)
		})

		s.handle("GET /api/gatherings/{gatheringId}/color-hunt", public, func(c *Ctx) any {
			g := mustGathering(c, c.PathLong("gatheringId"))
			colors := parsePalette(g.ColorPalette)
			photos := []O{}
			if len(colors) > 0 && (g.Status == "ONGOING" || g.Status == "ENDED") {
				posts := all[MGatheringPosts](c, `SELECT * FROM gathering_posts WHERE gathering_id=$1`, g.Id)
				by, ids := map[int64]MGatheringPosts{}, []int64{}
				for _, p := range posts {
					by[p.Id] = p
					ids = append(ids, p.Id)
				}
				if len(ids) > 0 {
					for _, r := range all[MGatheringPhotos](c, `SELECT * FROM gathering_photos WHERE gathering_post_id = ANY($1) ORDER BY id DESC LIMIT 40`, ids) {
						p := by[r.GatheringPostId]
						photos = append(photos, obj("id", r.Id, "imageUrl", r.ImageUrl, "memberId", p.MemberId, "memberName", p.MemberName))
					}
				}
			}
			return obj("colors", colors, "status", g.Status, "photos", photos)
		})

		s.handle("PUT /api/gatherings/{gatheringId}/color-hunt", authed, func(c *Ctx) any {
			id := c.PathLong("gatheringId")
			b := c.Body()
			g := mustGathering(c, id)
			if g.CreatedBy != c.User.ID && !isAdmin(c.User) {
				panic(statusErr(403, "모임을 만든 사람만 색을 정할 수 있습니다."))
			}
			if g.Category != nil && *g.Category == performance {
				panic(statusErr(400, "출사 모임에서만 색 사냥을 할 수 있습니다."))
			}
			if g.Status == "ENDED" {
				panic(statusErr(400, "끝난 출사의 색은 바꿀 수 없습니다."))
			}
			colors := readPalette(b)
			var v any
			if len(colors) > 0 {
				js, _ := marshal(colors)
				v = string(js)
			}
			exec(c, `UPDATE gatherings SET color_palette=$1 WHERE id=$2`, v, g.Id)
			log.Printf("[GATHERING] 색 사냥 저장: id=%d, colors=%d, by=%d", g.Id, len(colors), c.User.ID)
			return obj("colors", colors)
		})
	})
}
