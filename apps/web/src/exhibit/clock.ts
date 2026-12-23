let offset = 0;

/** 서버 시계와의 차이를 잰다. 켤 때 시계가 틀린 TV도 있어서 전시 중에는 목록을 새로 받을 때마다 다시 잰다. 못 재면 앞서 잰 값 그대로 */
export async function syncClock(): Promise<void> {
  try {
    const before = Date.now();
    const res = await fetch('/api/bff/health', { cache: 'no-store', signal: AbortSignal.timeout(3000) });
    const { now } = await res.json();
    if (Number.isFinite(now)) offset = now - (before + Date.now()) / 2;
  } catch { /* 연결 안 됨 */ }
}

export const serverNow = () => Date.now() + offset;
