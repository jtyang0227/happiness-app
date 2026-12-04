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

/**
 * JPEG EXIF의 찍은 날짜(DateTimeOriginal, 없으면 DateTime) → "YYYY.MM.DD". 없거나 읽지 못하면 null.
 * 날짜만 읽는다 — GPS 등 다른 값은 보지 않는다(집·작업실 위치 노출 방지, CLAUDE.md 스팟 규칙과 같은 이유).
 */
export function readExifDate(buf: ArrayBuffer): string | null {
  try {
    const v = new DataView(buf);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
    let off = 2;
    while (off + 4 <= v.byteLength) {
      const marker = v.getUint16(off);
      if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) return null; // 이미지 본문 시작 — EXIF 없음
      const len = v.getUint16(off + 2);
      if (marker === 0xffe1 && off + 10 <= v.byteLength && v.getUint32(off + 4) === 0x45786966 /* Exif */) {
        return readTiffDate(v, off + 10, Math.min(v.byteLength, off + 2 + len));
      }
      off += 2 + len;
    }
  } catch { /* 깨진 파일 */ }
  return null;
}

function readTiffDate(v: DataView, tiff: number, end: number): string | null {
  const le = v.getUint16(tiff) === 0x4949;
  const u16 = (o: number) => v.getUint16(o, le);
  const u32 = (o: number) => v.getUint32(o, le);
  const ifd = (start: number, want: number): number | null => {
    if (start + 2 > end) return null;
    const n = u16(start);
    for (let i = 0; i < n; i++) {
      const e = start + 2 + i * 12;
      if (e + 12 > end) return null;
      if (u16(e) === want) return u32(e + 8);
    }
    return null;
  };
  const ascii = (rel: number | null): string | null => {
    if (rel == null || tiff + rel + 19 > end) return null;
    let t = '';
    for (let i = 0; i < 19; i++) t += String.fromCharCode(v.getUint8(tiff + rel + i));
    const m = /^(\d{4}):(\d{2}):(\d{2})/.exec(t);
    if (!m) return null;
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (y < 1990 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return `${m[1]}.${m[2]}.${m[3]}`;
  };
  const ifd0 = tiff + u32(tiff + 4);
  const exifPtr = ifd(ifd0, 0x8769);
  const original = exifPtr != null ? ascii(ifd(tiff + exifPtr, 0x9003)) : null;
  return original ?? ascii(ifd(ifd0, 0x0132));
}

/** 파일 앞부분(128KB)만 읽어 찍은 날짜를 찾는다 */
export async function exifDateOf(file: File): Promise<string | null> {
  if (file.type !== 'image/jpeg') return null;
  try { return readExifDate(await file.slice(0, 128 * 1024).arrayBuffer()); } catch { return null; }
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
