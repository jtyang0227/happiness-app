/*
 * 홈 화면 설치(PWA)용 서비스 워커 — 일부러 아주 작게.
 * - 화면 이동(navigate)만 네트워크 먼저, 네트워크가 끊겼을 때만 마지막으로 받은 앱 셸(SHELL)을 보여 준다.
 * - API·사진·JS 파일은 건드리지 않는다(브라우저 기본 캐시) — 배포 후 옛 화면이 남는 문제를 만들지 않기 위해.
 * - 예외: 전시 모드(/exhibit/)는 끊긴 채 켜도 돌아야 해서, 네트워크가 실패했을 때만 전시가 저장해 둔 것(EXHIBIT)을 꺼낸다.
 * 바꿀 때는 CACHE 이름의 숫자를 올린다(이전 캐시는 activate에서 지운다).
 */
const CACHE = 'happiness-shell-v2';
const SHELL = '/';
// src/exhibit/store.ts가 채우고 지운다 — 이름이 같아야 한다
const EXHIBIT = 'happiness-exhibit-v1';
// App Router 화면(app/)은 셸과 다른 HTML이라 셸 자리에 저장하면 안 된다
const NOT_SHELL = /^\/(exhibit\/|privacy$|terms$|account-deletion$|api\/)/;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(SHELL)).catch(() => undefined));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== EXHIBIT).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const { origin, pathname } = new URL(req.url);
  if (req.method === 'GET' && origin === self.location.origin) {
    if (req.mode === 'navigate' && pathname.startsWith('/exhibit/')) {
      event.respondWith(exhibitPage(req));
      return;
    }
    if (pathname.startsWith('/_next/static/')) {
      event.respondWith(fetch(req).catch(() => caches.match(req.url, { cacheName: EXHIBIT }).then((hit) => hit || Response.error())));
      return;
    }
  }
  if (req.mode !== 'navigate' || req.method !== 'GET') return;
  if (NOT_SHELL.test(pathname)) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(SHELL, copy)).catch(() => undefined);
        }
        return res;
      })
      .catch(() => caches.match(SHELL).then((cached) => cached || Response.error())),
  );
});

/** 전시 화면 — 연결이 안 되거나 서버가 고장이면 저장해 둔 화면. 설정이 조금 다른 주소로 열어도 마지막 전시를 튼다 */
async function exhibitPage(req) {
  const saved = () => caches.match(req.url, { cacheName: EXHIBIT, ignoreSearch: true, ignoreVary: true });
  try {
    const res = await fetch(req);
    return res.status >= 500 ? (await saved()) || res : res;
  } catch {
    return (await saved()) || Response.error();
  }
}
