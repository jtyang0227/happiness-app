/**
 * 홈 화면 설치(PWA) — 서비스 워커 등록 + 설치 가능 신호(beforeinstallprompt) 보관 + 기기 판별.
 * 스토어 없이(비용 0원) 휴대폰 홈 화면에 앱 아이콘으로 설치하게 하는 경로다. 화면은 pages/InstallPage, components/common/InstallBanner.
 */
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

export function initPwa() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();             // 브라우저 기본 띠 대신 우리 버튼으로 연다
    deferred = e as InstallEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => { deferred = null; notify(); });
  registerServiceWorker();
}

/** 개발 서버에서는 등록하지 않는다(새로고침마다 옛 셸이 섞이지 않게). https 또는 localhost에서만 동작. 전시 모드(app/exhibit)도 부른다 */
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || process.env.NODE_ENV !== 'production') return;
  const register = () => { navigator.serviceWorker.register('/sw.js').catch(() => undefined); };
  // 앱 코드는 페이지 로드 뒤에 늦게 실린다 — 이미 load가 끝났으면 바로 등록
  if (document.readyState === 'complete') register(); else window.addEventListener('load', register, { once: true });
}

export function subscribeInstall(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export const canPromptInstall = () => deferred !== null;

/** 브라우저 설치 창을 연다. 설치했으면 true */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  notify();
  await e.prompt();
  const { outcome } = await e.userChoice;
  return outcome === 'accepted';
}

/** 이미 홈 화면 앱으로 열려 있는지 */
export function isInstalled() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/**
 * 예전에 설치한 홈 화면 아이콘은 시작 주소 /explore를 계속 들고 있다(아이폰은 설치한 뒤 바뀌지 않는다).
 * 아이콘으로 막 연 경우만 첫 화면(/)으로 바꾼다 — 새로고침·다른 화면에서 넘어온 경우·메뉴가 붙은 주소는 그대로.
 */
export function isOldIconLaunch(e: { installed: boolean; pathname: string; search: string; referrer: string; historyLength: number; navType?: string }) {
  return e.installed && e.pathname === '/explore' && !e.search && !e.referrer && e.historyLength <= 1 && e.navType !== 'reload';
}

/** 라우터가 주소를 읽기 전에 부른다 */
export function openFirstScreen() {
  if (typeof window === 'undefined') return;
  const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
  const { pathname, search } = window.location;
  if (isOldIconLaunch({ installed: isInstalled(), pathname, search, referrer: document.referrer, historyLength: window.history.length, navType: nav?.type })) {
    window.history.replaceState(window.history.state, '', '/');
  }
}

export type Platform = 'ios' | 'android' | 'desktop';
export function detectPlatform(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent): Platform {
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && typeof document !== 'undefined' && 'ontouchend' in document)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

/** iOS에서 Safari가 아닌 브라우저(카카오톡·인스타 인앱 브라우저, 크롬 등)는 홈 화면 추가가 어렵거나 메뉴가 다르다 */
export function isIosNonSafari(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent) {
  return /CriOS|FxiOS|EdgiOS|KAKAOTALK|Instagram|FBAN|FBAV|NAVER|Line\//i.test(ua);
}
