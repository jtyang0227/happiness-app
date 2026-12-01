/**
 * 쉬운 사진 등록(/photo/new) 도우미 — PLANNING_easy-photo-upload.md P0.
 * 화면과 무관한 순수 함수만 둔다.
 */

export const MAX_FILES = 30;
export const MAX_PICK_BYTES = 50 * 1024 * 1024;   // 고를 때 상한(브라우저에서 2048로 줄인 뒤 서버 상한 20MB)
export const SERVER_MAX_BYTES = 20 * 1024 * 1024;
export const ACCEPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

/** 서버 `quick-upload.ts`와 같은 목록·같은 판정(로그 비 차이) */
const RATIOS = ['16:9', '3:2', '4:3', '1:1', '3:4', '2:3', '9:16'];
export function nearestRatio(width: number, height: number): string {
  if (!(width > 0) || !(height > 0)) return '1:1';
  const target = Math.log(width / height);
  let best = '1:1';
  let bestDiff = Infinity;
  for (const r of RATIOS) {
    const [w, h] = r.split(':').map(Number);
    const d = Math.abs(Math.log(w / h) - target);
    if (d < bestDiff - 1e-9) { best = r; bestDiff = d; }
  }
  return best;
}

/**
 * 파일 이름 → 제목. 카메라·메신저가 붙이는 이름(IMG_1234, DSC01234, KakaoTalk_2026…, 스크린샷 날짜)은
 * 뜻이 없으니 빈 문자열을 돌려 서버가 "올린 날짜 사진"으로 채우게 한다.
 */
export function titleFromFilename(name: string): string {
  let t = String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '');
  // 접두어 뒤가 구분자·숫자일 때만 뗀다(portrait.jpg의 P, imagery의 image를 떼지 않게)
  t = t.replace(/^(IMG|DSC|DSCF|DSCN|PXL|MVIMG|KakaoTalk|Screenshot|스크린샷|image|photo|P)(?=[\s_\-\d]|$)[\s_-]*/i, '');
  t = t.replace(/[_-]+/g, ' ');
  t = t.replace(/\b\d+\b/g, ' ');            // 숫자만 있는 덩어리(날짜·일련번호)
  t = t.replace(/\s+/g, ' ').trim();
  if (!/[A-Za-z가-힣]/.test(t)) return '';
  return t.slice(0, 100);
}

/** 고른 파일을 거른다 — 받을 수 있는 것과 사유가 붙은 거절 목록 */
export function screenFiles(files: File[], already: number) {
  const ok: File[] = [];
  const rejected: string[] = [];
  for (const f of files) {
    if (ok.length + already >= MAX_FILES) { rejected.push(`한 번에 ${MAX_FILES}장까지 올릴 수 있어요.`); break; }
    const heic = /\.(heic|heif)$/i.test(f.name) || /heic|heif/i.test(f.type);
    if (heic) { rejected.push(`${f.name}: HEIC는 아직 못 올려요. JPG로 바꿔서 올려 주세요.`); continue; }
    if (!ACCEPT_TYPES.includes(f.type)) { rejected.push(`${f.name}: JPG·PNG·WEBP·GIF만 올릴 수 있어요.`); continue; }
    if (f.size > MAX_PICK_BYTES) { rejected.push(`${f.name}: 50MB보다 커서 올릴 수 없어요.`); continue; }
    ok.push(f);
  }
  return { ok, rejected: [...new Set(rejected)] };
}

/** 동시에 `limit`개씩 실행. 각 작업의 실패는 작업 안에서 처리한다는 전제(여기선 삼키지 않음). */
export async function runPool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  let i = 0;
  const next = async (): Promise<void> => {
    while (i < items.length) {
      const item = items[i++];
      await worker(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, next));
}

/** axios 오류 → 화면 문구 */
export function uploadErrorMessage(err: any): string {
  const status = err?.response?.status;
  const msg = err?.response?.data?.message;
  if (status === 401) return '로그인이 풀렸어요. 다시 로그인해 주세요.';
  if (status === 429) return '잠시 뒤에 다시 시도해 주세요.';
  if (msg && typeof msg === 'string') return msg;
  if (!err?.response) return '연결이 끊겼어요. 다시 시도해 주세요.';
  return '올리지 못했어요. 다시 시도해 주세요.';
}

/** localStorage — 사생활 모드·차단에서도 화면은 그대로 동작하게 */
export function readFlag(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
export function writeFlag(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* 저장 못 해도 화면은 정상 */ }
}
