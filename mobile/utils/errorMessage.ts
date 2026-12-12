/**
 * 웹 apps/web/src/utils/errorMessage.ts와 같은 규칙 — 한쪽을 고치면 다른 쪽도.
 * 요청 실패 → 화면 문구. 서버가 보낸 사유(ApiResponse.message — "이미 지난 날짜예요" 같은 4xx 사유)를 먼저 보여 주고,
 * 서버에 닿지 못했거나(연결·시간 초과) 너무 자주 눌렀거나(429) 서버가 아팠으면(5xx) 그 상황을 알려 준다.
 * fallback은 "무엇을 못 했는지"를 말하는 화면별 문구.
 */
export function apiErrorMessage(err: any, fallback: string): string {
  const status: number | undefined = err?.response?.status;
  const msg = err?.response?.data?.message;
  if (status === 429) return typeof msg === 'string' && msg.trim() ? msg : '요청이 너무 잦아요. 잠시 후 다시 시도해 주세요.';
  if (status && status < 500 && typeof msg === 'string' && msg.trim()) return msg;
  if (err && !err.response && (err.request || err.code === 'ERR_NETWORK' || err.code === 'ECONNABORTED')) {
    return err.code === 'ECONNABORTED'
      ? '서버 응답이 늦어요. 잠시 후 다시 시도해 주세요.'
      : '서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.';
  }
  return fallback;
}
