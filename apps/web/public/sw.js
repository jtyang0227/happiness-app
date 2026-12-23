/*
 * 홈 화면 설치(PWA)용 서비스 워커 — 일부러 아주 작게.
 * - 화면 이동(navigate)만 네트워크 먼저, 네트워크가 끊겼을 때만 마지막으로 받은 앱 셸(SHELL)을 보여 준다.
 * - API·사진·JS 파일은 건드리지 않는다(브라우저 기본 캐시) — 배포 후 옛 화면이 남는 문제를 만들지 않기 위해.
 * 바꿀 때는 CACHE 이름의 숫자를 올린다(이전 캐시는 activate에서 지운다).
 */
const CACHE = 'happiness-shell-v2';
const SHELL = '/';
// App Router 화면(app/)은 셸과 다른 HTML이라 셸 자리에 저장하면 안 된다
const NOT_SHELL = /^\/(exhibit\/|privacy$|terms$|account-deletion$|api\/)/;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(SHELL)).catch(() => undefined));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.mode !== 'navigate' || req.method !== 'GET') return;
  if (NOT_SHELL.test(new URL(req.url).pathname)) return;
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
