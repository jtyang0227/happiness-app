import type { ExhibitPhoto, ExhibitPlaylist } from './playlist';
import type { Show } from './plan';

/**
 * 기기 저장 — 인터넷이 끊겨도, 껐다 켜도 전시가 이어지게 화면·목록·사진을 Cache Storage에 둔다.
 * 기기 하나에 전시 하나만. 끊긴 채 새로 열 때 화면을 꺼내 주는 일은 public/sw.js가 한다(이름이 같아야 한다).
 */
export const EXHIBIT_CACHE = 'happiness-exhibit-v1';
const listKey = (profileName: string, show: Show) => `/__exhibit/${encodeURIComponent(profileName)}/${show}`;
const supported = () => typeof window !== 'undefined' && 'caches' in window;   // http 주소로 연 기기에는 없다

export async function savedPlaylist(profileName: string, show: Show): Promise<ExhibitPlaylist | null> {
  if (!supported()) return null;
  try {
    const hit = await caches.match(listKey(profileName, show), { cacheName: EXHIBIT_CACHE });
    return hit ? await hit.json() : null;
  } catch { return null; }
}

/** 이 작가의 전시가 저장돼 있으면 통째로 지운다 */
export async function clearSaved(profileName: string): Promise<void> {
  if (!supported()) return;
  try {
    const keys = await (await caches.open(EXHIBIT_CACHE)).keys();
    if (keys.some((r) => new URL(r.url).pathname.startsWith(listKey(profileName, 'all').slice(0, -3)))) await caches.delete(EXHIBIT_CACHE);
  } catch { /* 저장소를 못 쓰는 기기 */ }
}

/** 화면 HTML이 부르는 우리 스크립트·스타일 주소 */
export function assetPaths(html: string): string[] {
  const found = html.match(/static\/(?:chunks|css)\/[^"'\\\s)<>]+/g) ?? [];
  return [...new Set(found)].map((p) => `/_next/${p}`);
}

export interface SaveProgress { saved: number; total: number; done: boolean }

/** 지금 전시에 필요한 것을 모두 저장하고 나머지는 지운다. 사진 하나가 실패해도 계속한다 */
export async function saveExhibit(
  profileName: string, path: string, lists: Map<Show, ExhibitPlaylist>,
  onProgress: (p: SaveProgress) => void, signal: AbortSignal,
): Promise<void> {
  if (!supported()) return;
  const cache = await caches.open(EXHIBIT_CACHE);
  const keep = new Set<string>();
  const add = async (url: string) => {
    keep.add(new URL(url, window.location.origin).href);
    if (await cache.match(url)) return;
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`${res.status}`);
    await cache.put(url, res);
  };

  for (const [show, list] of lists) {
    const key = listKey(profileName, show);
    keep.add(new URL(key, window.location.origin).href);
    await cache.put(key, Response.json(list));
  }

  // 스크립트까지 다 받은 뒤에 화면을 바꿔 넣는다 — 중간에 끊겨도 옛 화면과 옛 스크립트가 짝이 맞게 남는다
  const page = await fetch(path, { cache: 'no-store', signal });
  if (!page.ok || page.redirected) return;
  const copy = page.clone();
  for (const asset of assetPaths(await page.text())) await add(asset);
  await cache.put(path, copy);
  keep.add(new URL(path, window.location.origin).href);

  const photos = new Map<string, ExhibitPhoto>();
  for (const list of lists.values()) for (const p of list.photos) photos.set(p.src, p);
  let saved = 0;
  for (const src of photos.keys()) {
    if (signal.aborted) return;
    try { await add(src); saved += 1; } catch (e) {
      if (e instanceof DOMException && e.name === 'QuotaExceededError') break;
    }
    onProgress({ saved, total: photos.size, done: false });
  }
  onProgress({ saved, total: photos.size, done: true });
  for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
}

// 저장한 사진은 blob 주소로 그린다. 이미 그린 사진은 주소를 지워도 남으므로 최근 것만 들고 있는다
const blobUrls = new Map<string, string>();
const MAX_BLOBS = 6;

/** 저장해 둔 사진이면 그 주소, 아니면 원래 주소 */
export async function photoUrl(src: string): Promise<string> {
  const known = blobUrls.get(src);
  if (known) { blobUrls.delete(src); blobUrls.set(src, known); return known; }
  if (!supported()) return src;
  try {
    const hit = await caches.match(src, { cacheName: EXHIBIT_CACHE });
    if (!hit) return src;
    const url = URL.createObjectURL(await hit.blob());
    blobUrls.set(src, url);
    if (blobUrls.size > MAX_BLOBS) {
      const [oldest, old] = blobUrls.entries().next().value as [string, string];
      blobUrls.delete(oldest);
      URL.revokeObjectURL(old);
    }
    return url;
  } catch { return src; }
}
