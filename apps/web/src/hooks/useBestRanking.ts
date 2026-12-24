import useSWR from 'swr';
import { gatheringApi } from '../services/gatheringApi';

/**
 * 베스트 포토 순위 — 같은 기간으로 돌아오면 받아 둔 목록을 바로 보여 주고 뒤에서 새로 받는다(SWR).
 * 누구에게나 같은 공개 목록이라 로그인이 바뀌어도 받아 둔 것을 그대로 써도 된다. "내 것"이 섞인 조회에는 회원 id를 키에 넣는다.
 * month가 null이면 한 해 전체.
 */
export function useBestRanking(year: number, month: number | null) {
  const { data, error } = useSWR(
    ['best-ranking', year, month ?? 'all'],
    () => gatheringApi.getBestRanking({ year, month: month ?? undefined, size: month ? 12 : 24 }),
    // 표는 천천히 쌓여서 창을 오갈 때마다 다시 받지 않는다. 잠든 서버(Render)는 두 번까지 더 물어본다
    { revalidateOnFocus: false, errorRetryCount: 2 },
  );
  return {
    items: data?.items,
    // 보여 줄 목록이 있으면 뒤에서 새로 받다 실패한 것은 알리지 않는다
    error: data ? undefined : error,
  };
}
