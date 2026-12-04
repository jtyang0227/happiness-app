import { useEffect, useState } from 'react';
import { apiCall } from '../api/typedApi';
import useAuthStore from '../store/authStore';

/**
 * 카나리 플래그 — 서버(GET /api/flags)가 이 회원에게 켰는지 알려 준다(PLANNING_canary-release.md).
 *
 *   const showNew = useFlag('colorHunt', true);   // 응답 전·실패 시엔 fallback
 *
 * fallback은 "지금 운영에서 모두가 보는 상태"로 둔다. 서버가 아직 이 경로를 모르는(예전 버전) 경우에도 화면이 바뀌지 않게.
 * 회원이 바뀌면(로그인·로그아웃) 다시 받는다. 한 화면에서 여러 번 불러도 요청은 회원당 한 번.
 */
let cacheKey: string | null = null;
let cached: Promise<Record<string, boolean> | null> | null = null;

function loadFlags(memberId: number | undefined) {
  const key = String(memberId ?? 'guest');
  if (cached && cacheKey === key) return cached;
  cacheKey = key;
  cached = apiCall('GET /flags').then((r) => r.flags).catch(() => null);
  return cached;
}

export default function useFlag(flag: string, fallback: boolean): boolean {
  const memberId = useAuthStore((s) => s.user?.id) as number | undefined;
  const [on, setOn] = useState(fallback);
  useEffect(() => {
    let alive = true;
    loadFlags(memberId).then((flags) => {
      if (alive) setOn(flags && flag in flags ? flags[flag] : fallback);
    });
    return () => { alive = false; };
  }, [flag, fallback, memberId]);
  return on;
}
