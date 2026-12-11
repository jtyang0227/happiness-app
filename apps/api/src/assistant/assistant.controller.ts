import { Body, Controller, HttpCode, Logger, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthUser, CurrentUser, Public } from '../auth/auth.guard.js';
import { clientIp } from '../common/client-ip.js';
import { isBlank, jsonString } from '../common/json-body.js';
import { RawBodyError } from '../common/raw-body-error.js';
import { SharedLimitService } from '../common/shared-limit.service.js';
import { AI_SAFETY_RULES, aiDisabled, logSnippet, redactPii } from '../common/ai-guard.js';

const MAX_HISTORY_TURNS = 20;
const MAX_MESSAGE_LENGTH = 2000;
/** 이전 대화 전체 글자 상한 — 비용 폭주 방지(LLM06). 넘으면 오래된 턴부터 버린다 */
const MAX_HISTORY_CHARS = 12000;
const FALLBACK_REPLY = '죄송해요, 지금은 답변을 드리기 어려워요. 다시 한번 말씀해주시겠어요?';
const FAILED = 'AI 응답 생성에 실패했습니다. 잠시 후 다시 시도해주세요.';

const PORTFOLIO_SYSTEM_PROMPT = `당신은 사진작가 포트폴리오 갤러리 서비스 'Happiness'의 방문객 응대 도우미입니다.
방문객이 포트폴리오를 둘러보다가 촬영 문의, 예약 절차, 서비스 이용 방법 등을
물어보면 친절하고 간결하게 한국어로 답변하세요.

지켜야 할 것:
- 특정 작가의 실제 사진, 가격, 예약 가능 일정 등 구체적인 데이터는 알지 못합니다.
  그런 질문에는 "정확한 정보는 포트폴리오 페이지의 문의하기 또는 예약 버튼을
  이용해 작가에게 직접 문의해주세요"라고 안내하세요.
- 답변은 3~4문장 이내로 간결하게 작성하세요.
- 서비스와 무관한 질문(코딩, 시사, 개인정보 등)에는 정중히 답변을 거절하세요.
${AI_SAFETY_RULES}`;

const WORKSPACE_SYSTEM_PROMPT = `당신은 사진작가 포트폴리오 갤러리 서비스 'Happiness'의 사용법을 안내하는
도우미입니다. 로그인한 작가 회원이 사진 등록, 시리즈 관리, 촬영 예약, 납품,
약속(미팅) 기능 등 앱 사용법을 물어보면 친절하고 간결하게 한국어로 답변하세요.

지켜야 할 것:
- 로그인한 사용자의 실제 사진, 통계, 예약 데이터는 알지 못합니다. 구체적인
  본인 데이터에 대한 질문에는 "프로필 페이지의 해당 메뉴에서 확인하실 수
  있어요"처럼 안내하세요.
- 답변은 3~4문장 이내로 간결하게 작성하세요.
- 서비스와 무관한 질문에는 정중히 답변을 거절하세요.
${AI_SAFETY_RULES}`;

/** 사용자에게 보여도 되는 사유 — 503 {error} */
class AssistantError extends Error {}

/**
 * Spring AssistantController + GeminiClient — 대화는 저장하지 않는다(요청마다 history를 받음).
 * 안전장치는 common/ai-guard.ts(데이터·지시 분리 규칙, 연락처 가림, AI_DISABLED). 키는 x-goog-api-key 헤더(GEMINI_API_KEY), 모델 GEMINI_MODEL(기본 gemini-3-flash-preview — 2.0·2.5 flash는 2026-12 기준 404로 내려감).
 */
@Controller('api/assistant')
export class AssistantController {
  private readonly log = new Logger('GeminiClient');
  constructor(private readonly limits: SharedLimitService) {}

  @Public()
  @Post('chat')
  @HttpCode(200)
  async chatPublic(@Body() body: Record<string, unknown> | undefined, @Req() req: Request) {
    if (!(await this.limits.allow(`assistant-ip:${clientIp(req)}`, 10, 60))) throw new RawBodyError(429, { error: '잠시 후 다시 시도해주세요.' });
    return this.reply(PORTFOLIO_SYSTEM_PROMPT, body ?? {});
  }

  @Post('chat/workspace')
  @HttpCode(200)
  async chatWorkspace(@Body() body: Record<string, unknown> | undefined, @CurrentUser() user: AuthUser) {
    if (!(await this.limits.allow(`assistant-member:${user.id}`, 20, 60))) throw new RawBodyError(429, { error: '잠시 후 다시 시도해주세요.' });
    return this.reply(WORKSPACE_SYSTEM_PROMPT, body ?? {});
  }

  private async reply(systemPrompt: string, b: Record<string, unknown>) {
    const message = jsonString(b.message, 'message');
    if (b.history != null && !Array.isArray(b.history)) throw new Error('Cannot deserialize history');
    const history = ((b.history ?? []) as unknown[]).map((h) => {
      const o = (h ?? {}) as Record<string, unknown>;
      return { role: jsonString(o.role, 'role'), content: jsonString(o.content, 'content') };
    });
    try {
      return { reply: await this.generate(systemPrompt, history, message) };
    } catch (e) {
      if (e instanceof AssistantError) throw new RawBodyError(503, { error: e.message });
      throw e;
    }
  }

  private async generate(systemPrompt: string, history: { role: string | null; content: string | null }[], message: string | null) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || isBlank(apiKey) || aiDisabled()) throw new AssistantError('AI 어시스턴트가 아직 설정되지 않았습니다. 관리자에게 문의해주세요.');
    if (message == null || isBlank(message)) throw new AssistantError('메시지를 입력해주세요.');
    if (message.length > MAX_MESSAGE_LENGTH) throw new AssistantError(`메시지가 너무 깁니다. ${MAX_MESSAGE_LENGTH}자 이내로 입력해주세요.`);
    const turn = (role: string, text: string) => ({ role, parts: [{ text }] });
    // 외부 모델로 보내기 전 연락처를 가리고(LLM02), 턴마다·전체 길이를 자른다(LLM06)
    const kept = history.slice(-MAX_HISTORY_TURNS)
      .filter((h) => h.content != null && !isBlank(h.content))
      .map((h) => turn(h.role === 'model' ? 'model' : 'user', redactPii(h.content!.slice(0, MAX_MESSAGE_LENGTH))));
    let total = 0;
    const contents = kept.reverse().filter((t) => (total += t.parts[0].text.length) <= MAX_HISTORY_CHARS).reverse();
    contents.push(turn('user', redactPii(message)));
    const model = process.env.GEMINI_MODEL || 'gemini-3-flash-preview';
    let res: globalThis.Response;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({ contents, systemInstruction: { parts: [{ text: systemPrompt }] }, generationConfig: { maxOutputTokens: 1024 } }),
        signal: AbortSignal.timeout(30000),
      });
    } catch (e) {
      this.log.error(`Gemini API 호출 실패: ${(e as Error).message}`);
      throw new AssistantError(FAILED);
    }
    if (!res.ok) {
      this.log.error(`Gemini API 오류 응답 ${res.status}: ${logSnippet(await res.text().catch(() => ''))}`);
      throw new AssistantError(FAILED);
    }
    try {
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: unknown }[] } }[] };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      // 화면은 글자로만 그린다(React 이스케이프). 그래도 태그·과도한 길이는 잘라 둔다(LLM10)
      return text != null ? String(text).replace(/<[^>]*>/g, '').slice(0, 4000) : FALLBACK_REPLY;
    } catch (e) {
      this.log.error(`Gemini 응답 파싱 실패: ${(e as Error).message}`);
      return FALLBACK_REPLY;
    }
  }
}
