import { BASE_URL, lendAccessToken } from '../api/apiClient';
import { getAuthStore } from '../store/authStore';
import { HALL_ENGINE, engineCanRun, engineFetch, engineScript } from './godotEngine';

/**
 * 걸어 다니는 전시장(Godot, apps/gallery) 연결.
 * 약속: 엔진이 window.happyHall의 ready·pick·leave·login·member·token을 부른다 — apps/gallery/scripts/web_page.gd와 짝.
 * 로그인은 이 페이지의 것을 빌려 준다 — 엔진 안에서는 비밀번호를 받지 않고, 짧은 access token만 건넨다.
 * 엔진은 한 화면에 하나만 켠다(사진 벽과 같이 켜면 휴대폰이 버거워한다) — 그래서 들어올 때와 나갈 때 페이지를 새로 연다.
 */
const HALL_BASE = '/hall/v3';
const TOTAL = 13_400_000;           // 엔진 + 전시장(처음 받는 양) — 진행률 계산용
const LONGEST = 2048;

type GiveFiles = (...pairs: (string | ArrayBuffer)[]) => void;

export const hallCanRun = engineCanRun;

/** 고른 사진을 엔진이 읽는 JPG로 — 방향을 바로 세우고, 아이폰 사진(HEIC)도 브라우저가 읽으면 된다 */
async function asJpeg(file: File): Promise<[string, ArrayBuffer]> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, LONGEST / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>(done => c.toBlob(done, 'image/jpeg', 0.92));
    if (!blob) throw new Error('jpeg');
    return [file.name.replace(/\.[^.]*$/, '') + '.jpg', await blob.arrayBuffer()];
  } finally {
    URL.revokeObjectURL(url);
  }
}

function pick(give: GiveFiles) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = true;
  input.hidden = true;
  input.onchange = async () => {
    const pairs: (string | ArrayBuffer)[] = [];
    // 한 장씩 — 큰 사진 여러 장을 한꺼번에 펼치면 휴대폰 메모리가 모자란다
    for (const file of Array.from(input.files ?? [])) {
      try { pairs.push(...await asJpeg(file)); } catch { /* 못 읽는 파일은 뺀다 */ }
    }
    input.remove();
    give(...pairs);
  };
  input.oncancel = () => input.remove();
  document.body.appendChild(input);
  input.click();
}

interface Hooks {
  onProgress(ratio: number): void;
  onReady(): void;
  onFail(): void;
  onLeave(): void;
  onLogin(): void;
}

/** 전시장을 연다. profileName을 주면 그 작가가 공개한 전시, 없으면 내 전시장. 단추를 누른 순간에 불러야 소리가 난다 */
export function openHall(box: HTMLElement, hooks: Hooks, profileName = ''): void {
  const w = window as any;
  const title = document.title;
  const canvas = document.createElement('canvas');
  canvas.id = 'happy-hall-canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', '걸어 다니는 전시장. 방향키로 걷고, Tab으로 메뉴를 열어요.');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none';
  box.appendChild(canvas);

  const size = () => {
    const k = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(8, Math.round(box.clientWidth * k));
    canvas.height = Math.max(8, Math.round(box.clientHeight * k));
  };
  size();
  const watch = new ResizeObserver(size);
  watch.observe(box);

  let over = false;
  const fail = () => {
    if (over) return;
    over = true;
    watch.disconnect();
    canvas.remove();
    hooks.onFail();
  };
  canvas.addEventListener('webglcontextlost', fail);

  let got = 0;
  w.happyWallFetch = (file: string) => engineFetch(file, n => { got += n; hooks.onProgress(Math.min(1, got / TOTAL)); });
  w.happyHall = {
    ready: () => { document.title = title; canvas.focus(); hooks.onReady(); },
    pick,
    leave: hooks.onLeave,
    login: hooks.onLogin,
    member: () => JSON.stringify(getAuthStore().refreshToken ? getAuthStore().user : null),
    token: (stale: string, give: (code: number, token: string) => void) => {
      lendAccessToken(stale).then(({ code, token }) => give(code, token));
    },
  };
  engineScript(HALL_ENGINE).then(Engine => new Engine({
    canvas, canvasResizePolicy: 0, focusCanvas: true, experimentalVK: true,
    executable: `${HALL_BASE}/hall`, mainPack: `${HALL_BASE}/hall.pck`,
    args: ['--', `--api=${BASE_URL}`, ...(profileName ? [`--profile=${profileName}`] : [])],
    onPrint: () => {}, onPrintError: () => {}, onExit: fail,
  }).startGame()).then(() => { document.title = title; }, fail);
}
