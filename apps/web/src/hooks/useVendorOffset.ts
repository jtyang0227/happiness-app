import { useEffect, useState } from 'react';
import gatheringApi from '../services/gatheringApi';

/**
 * 예매처 시계 보정(PLANNING_ticket-assist-v2.md P0-1) — 예매 링크가 있을 때 서버에 한 번 묻고 5분마다 다시.
 * 서버가 예매처 첫 화면에 HEAD 1번(30초 캐시)으로 읽은 Date 헤더 차이를 쓴다. 실패하면 null(우리 서버 시각).
 */
export default function useVendorOffset(gatheringId: number | string, url: string | null | undefined) {
  const [offsetMs, setOffsetMs] = useState<number | null>(null);
  useEffect(() => {
    if (!url) { setOffsetMs(null); return undefined; }
    let alive = true;
    const read = () => gatheringApi.getVendorTime(gatheringId)
      .then((v) => { if (alive) setOffsetMs(v.available ? v.offsetMs : null); })
      .catch(() => { if (alive) setOffsetMs(null); });
    read();
    const t = setInterval(read, 5 * 60000);
    return () => { alive = false; clearInterval(t); };
  }, [gatheringId, url]);
  return offsetMs;
}
