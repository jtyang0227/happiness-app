import { Body, Controller, HttpCode, Logger, Post } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { AppError } from '../common/app-error.js';
import { jsonString } from '../common/json-body.js';
import { SharedLimitService } from '../common/shared-limit.service.js';
import { AI_SAFETY_RULES, aiDisabled, logSnippet, redactPii, untrusted } from '../common/ai-guard.js';

/** 모임 만들기 — 제목으로 소개·상세·테마·준비물·해시태그 추천 3개. PLANNING_gathering-ai-suggest.md */
export interface GatheringSuggestion {
  label: string;
  description: string;
  detailDescription: string;
  shootTheme: string;
  preparationNote: string;
  hashtags: string;
}
export interface GatheringSuggestResult {
  source: 'AI' | 'SAMPLE';
  suggestions: GatheringSuggestion[];
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/<[^>]*>/g, '').trim().slice(0, max) : '');

/** 해시태그는 "#a #b" 한 줄로 — 공백·쉼표로 나눈 뒤 #을 붙이고 최대 5개 */
export function normalizeHashtags(v: unknown): string {
  const raw = Array.isArray(v) ? v.join(' ') : typeof v === 'string' ? v : '';
  const tags = raw.replace(/<[^>]*>/g, '').split(/[\s,]+/).map((t) => t.replace(/^#+/, '').trim()).filter(Boolean).slice(0, 5);
  return tags.map((t) => `#${t.slice(0, 20)}`).join(' ');
}

/** 모델 응답을 화면이 믿고 쓸 수 있는 모양으로 — 모르는 키는 버리고 길이를 자른다, 제목·소개 없는 안은 뺀다 */
export function normalizeSuggestions(raw: unknown): GatheringSuggestion[] {
  const r = (raw ?? {}) as Record<string, unknown>;
  const list = Array.isArray(raw) ? raw : Array.isArray(r.suggestions) ? r.suggestions : [];
  return list.slice(0, 3).map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    return {
      label: str(o.label, 40), description: str(o.description, 200), detailDescription: str(o.detailDescription, 800),
      shootTheme: str(o.shootTheme, 60), preparationNote: str(o.preparationNote, 200), hashtags: normalizeHashtags(o.hashtags),
    };
  }).filter((s) => s.label && s.description);
}

/** 키가 없거나 AI가 실패했을 때 — 제목을 넣은 기본 문구 3개(지어낸 장소·가격 없음) */
export function sampleSuggestions(title: string, performance: boolean): GatheringSuggestion[] {
  const t = title.trim();
  if (performance) {
    return [
      { label: '같이 예매하고 같이 보기', description: `${t}, 함께 예매하고 같이 볼 분을 모아요.`, detailDescription: '예매 오픈 시간에 맞춰 각자 예매하고, 좌석 우선순위 메모로 서로 정보를 나눠요.\n관람 후 원하는 분은 짧게 후기를 나눠요.', shootTheme: '', preparationNote: '예매처 회원가입·결제 수단을 미리 준비해 주세요.', hashtags: '#같이관람 #예매메이트' },
      { label: '처음 오셔도 괜찮아요', description: `${t}을(를) 혼자 가기 아쉬운 분들 모여요.`, detailDescription: '처음 참여하셔도 괜찮아요. 공연 전 만나서 인사하고 함께 입장해요.\n관람 후 자유롭게 해산해요.', shootTheme: '', preparationNote: '신분증과 예매 내역을 챙겨 주세요.', hashtags: '#동행 #처음환영' },
      { label: '관람 후 이야기 나누기', description: `${t} 보고 나서 이야기 나눌 분 구해요.`, detailDescription: '각자 관람 후 근처에서 만나 좋았던 장면을 이야기해요.\n부담 없이 참여해 주세요.', shootTheme: '', preparationNote: '관람 후 시간을 30분쯤 비워 두세요.', hashtags: '#관람후기 #공연동행' },
    ];
  }
  return [
    { label: '천천히 걸으며 찍는 산책 출사', description: `${t}, 천천히 걸으며 마음에 드는 장면을 담아요.`, detailDescription: '모여서 간단히 인사한 뒤 정해진 코스를 함께 걸으며 촬영해요.\n중간에 쉬면서 서로 찍은 사진을 보여 주고, 마지막에 단체 사진을 남겨요.', shootTheme: '거리 스냅', preparationNote: '편한 신발, 여분 배터리와 메모리 카드를 챙겨 주세요.', hashtags: '#출사 #산책스냅 #주말출사' },
    { label: '초보 환영 · 서로 찍어 주기', description: `${t}, 처음이어도 괜찮아요. 서로 찍어 주며 배워요.`, detailDescription: '카메라·휴대폰 모두 환영해요. 짝을 지어 서로 인물 사진을 찍어 주고\n구도·빛 잡는 법을 편하게 나눠요.', shootTheme: '인물 스냅', preparationNote: '카메라나 휴대폰, 보조 배터리를 챙겨 주세요.', hashtags: '#초보환영 #인물스냅 #사진모임' },
    { label: '빛 좋은 시간에 집중하기', description: `${t}, 빛이 좋은 시간에 맞춰 짧고 굵게 찍어요.`, detailDescription: '해가 낮게 뜨는 시간에 맞춰 모여 1~2시간 집중해서 촬영해요.\n끝나고 원하는 분은 함께 사진을 골라요.', shootTheme: '빛과 그림자', preparationNote: '시간에 늦지 않게 와 주세요. 삼각대는 선택이에요.', hashtags: '#골든아워 #빛사냥 #출사' },
  ];
}

const SYSTEM = `너는 한국 사진 커뮤니티 앱의 모임 소개 글 도우미다. 모임 제목을 보고 모임 만들기 칸을 채울 안 3개를 쓴다.
반드시 아래 JSON 하나만 출력한다(설명 문장·코드 블록 금지):
{"suggestions":[{"label":"","description":"","detailDescription":"","shootTheme":"","preparationNote":"","hashtags":[""]}]}
규칙:
- 3개는 서로 분위기가 달라야 한다(예: 차분한 산책 / 초보 환영 / 특정 빛·테마 집중).
- label: 안을 구분하는 짧은 이름 20자 이내. description: 한 줄 소개 60자 이내. detailDescription: 진행 방식 2~3문장, 줄바꿈 가능.
- shootTheme: 촬영 테마 20자 이내(공연·전시 모임이면 빈 문자열). preparationNote: 준비물 한 문장. hashtags: 3~5개, #없이.
- 장소 주소, 날짜, 시간, 가격, 참가비, 인원, 연락처, 실존 인물·상호를 지어내지 않는다. 제목에 있는 장소 이름만 쓸 수 있다.
- 친근한 한국어 존댓말, 과장·이모지 없이.
${AI_SAFETY_RULES}`;

/** 같은 제목은 다시 묻지 않는다(1시간, 최대 200개) — 무료 한도 아끼기 */
const cache = new Map<string, { at: number; value: GatheringSuggestion[] }>();
const CACHE_MS = 60 * 60_000;

@Controller('api/gatherings')
export class GatheringAiSuggestController {
  private readonly log = new Logger('GatheringAiSuggest');
  constructor(private readonly limits: SharedLimitService) {}

  @Post('ai-suggest')
  @HttpCode(200)
  async suggest(@Body() b: Record<string, unknown> | undefined, @CurrentUser() user: AuthUser): Promise<GatheringSuggestResult> {
    const title = str(jsonString((b ?? {}).title, 'title'), 60);
    if (title.length < 2) throw AppError.status(400, '모임 제목을 두 글자 이상 입력해 주세요.');
    const performance = jsonString((b ?? {}).category, 'category') === 'PERFORMANCE';
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key || aiDisabled()) return { source: 'SAMPLE', suggestions: sampleSuggestions(title, performance) };

    const ck = `${performance ? 'P' : 'O'}|${title}`;
    const hit = cache.get(ck);
    if (hit && Date.now() - hit.at < CACHE_MS) return { source: 'AI', suggestions: hit.value };

    if (!(await this.limits.allow(`gathering-ai-suggest:${user.id}`, 10, 600))) {
      throw AppError.status(429, 'AI 추천은 10분에 10번까지 받을 수 있어요. 잠시 후 다시 눌러 주세요.');
    }
    // 2.x는 새 키에서 404가 났다 — 3 계열 기본, 막히거나 혼잡하면 가벼운 모델로 한 번 더(메모리 gemini-integration)
    const models = [...new Set([process.env.GEMINI_MODEL || 'gemini-3-flash-preview', 'gemini-3.1-flash-lite'])];
    const call = (model: string) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: `모임 종류: ${performance ? '공연·전시 함께 보기' : '사진 출사'}\n${untrusted('모임 제목', redactPii(title))}` }] }],
        systemInstruction: { parts: [{ text: SYSTEM }] },
        generationConfig: { responseMimeType: 'application/json', temperature: 0.8, maxOutputTokens: 4096 },
      }),
      signal: AbortSignal.timeout(20000),
    });
    try {
      let res: globalThis.Response | null = null;
      for (const model of models) {
        try { res = await call(model); } catch (e) { this.log.warn(`[AI] ${model} 호출 실패: ${(e as Error).message}`); res = null; continue; }
        if (res.ok || ![404, 429, 500, 503].includes(res.status)) break;
        this.log.warn(`[AI] ${model} 응답 ${res.status} — 다음 모델 시도`);
      }
      if (!res) throw new Error('모든 모델 호출 실패');
      if (!res.ok) throw new Error(`HTTP ${res.status} ${logSnippet(await res.text().catch(() => ''))}`);
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: unknown }[] } }[] };
      const text = String(data.candidates?.[0]?.content?.parts?.[0]?.text ?? '');
      const suggestions = normalizeSuggestions(JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')));
      if (suggestions.length === 0) throw new Error('추천이 비어 있음');
      if (cache.size >= 200) cache.delete(cache.keys().next().value!);
      cache.set(ck, { at: Date.now(), value: suggestions });
      return { source: 'AI', suggestions };
    } catch (e) {
      this.log.warn(`[AI] 모임 소개 추천 실패 → 기본 문구: by=${user.id}: ${(e as Error).message}`);
      return { source: 'SAMPLE', suggestions: sampleSuggestions(title, performance) };
    }
  }
}
