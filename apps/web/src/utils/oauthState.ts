/**
 * 카카오·네이버 로그인 state — Google(utils/googleOAuth.ts)과 같은 방식. 로그인 화면이 이 탭 sessionStorage에 난수를 두고,
 * 콜백이 돌아온 state와 맞을 때만 코드를 서버로 보낸다(다른 사이트가 자기 code를 붙인 주소로 남을 그 계정에 로그인시키는 것을 막는다).
 */
export type OAuthProvider = 'kakao' | 'naver';

const key = (p: OAuthProvider) => `${p}_oauth_state`;

export function newOAuthState(provider: OAuthProvider): string {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  const state = Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
  sessionStorage.setItem(key(provider), state);
  return state;
}

/** 콜백에서 한 번만 — 맞는지 보고 저장값을 지운다 */
export function consumeOAuthState(provider: OAuthProvider, received: string | null): boolean {
  const saved = sessionStorage.getItem(key(provider));
  sessionStorage.removeItem(key(provider));
  return !!saved && !!received && saved === received;
}

/** Apple 로그인 결과 — 토큰은 # 뒤(새 서버), 없으면 ? 쿼리(예전 서버). 실패는 ?error= */
export function readAppleResult(hash: string, search: string) {
  const fromHash = new URLSearchParams(hash.replace(/^#/, ''));
  const fromQuery = new URLSearchParams(search);
  const p = fromHash.get('accessToken') ? fromHash : fromQuery;
  return {
    accessToken: p.get('accessToken'),
    refreshToken: p.get('refreshToken'),
    memberId: p.get('memberId'),
    error: fromQuery.get('error') || fromHash.get('error'),
  };
}
