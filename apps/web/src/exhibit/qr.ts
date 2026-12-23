/**
 * QR 코드 만들기 — 전시 화면 구석의 '작가 페이지' QR용. 주소 하나만 담으면 돼서 필요한 범위만 직접 만들었다:
 * 바이트 모드, 오류 정정 M, 버전 1~6(106바이트까지). 더 길면 null.
 */

// [전체 코드워드, 블록당 오류 정정 코드워드, 블록 수] — 버전 1~6, 오류 정정 M
const VERSIONS = [[26, 10, 1], [44, 16, 1], [70, 26, 1], [100, 18, 2], [134, 24, 2], [172, 16, 4]] as const;

// GF(256) 지수·로그 표 (원시 다항식 0x11d)
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i += 1) {
  EXP[i] = x; EXP[i + 255] = x; LOG[x] = i;
  x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
}
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

/** 리드 솔로몬 오류 정정 코드워드 */
function errorWords(data: number[], count: number): number[] {
  let gen = [1];
  for (let i = 0; i < count; i += 1) {
    const next = new Array<number>(gen.length + 1).fill(0);
    gen.forEach((g, k) => { next[k] ^= g; next[k + 1] ^= mul(g, EXP[i]); });
    gen = next;
  }
  const rem = new Array<number>(count).fill(0);
  for (const byte of data) {
    const factor = byte ^ (rem.shift() as number);
    rem.push(0);
    for (let k = 0; k < count; k += 1) rem[k] ^= mul(gen[k + 1], factor);
  }
  return rem;
}

/** 글자 → 데이터 + 오류 정정 코드워드(블록을 섞은 순서) */
function codewords(bytes: Uint8Array, version: number): number[] {
  const [total, ecPer, blocks] = VERSIONS[version - 1];
  const capacity = total - ecPer * blocks;
  const bits: number[] = [];
  const push = (value: number, length: number) => { for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1); };
  push(0b0100, 4);
  push(bytes.length, 8);
  bytes.forEach((b) => push(b, 8));
  push(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((acc, b) => (acc << 1) | b, 0));
  for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) data.push(pad);

  const per = capacity / blocks;
  const dataBlocks = Array.from({ length: blocks }, (_, b) => data.slice(b * per, (b + 1) * per));
  const ecBlocks = dataBlocks.map((block) => errorWords(block, ecPer));
  const out: number[] = [];
  for (let i = 0; i < per; i += 1) dataBlocks.forEach((block) => out.push(block[i]));
  for (let i = 0; i < ecPer; i += 1) ecBlocks.forEach((block) => out.push(block[i]));
  return out;
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** 읽기 어려운 무늬일수록 큰 점수 (규격의 네 가지 벌점) */
function penalty(m: boolean[][]): number {
  const n = m.length;
  let score = 0;
  let dark = 0;
  for (let i = 0; i < n; i += 1) {
    for (const line of [m[i], m.map((row) => row[i])]) {
      let run = 1;
      for (let k = 1; k <= n; k += 1) {
        if (k < n && line[k] === line[k - 1]) { run += 1; continue; }
        if (run >= 5) score += run - 2;
        run = 1;
      }
      for (let k = 0; k + 11 <= n; k += 1) {
        const window = line.slice(k, k + 11).map((d) => (d ? '1' : '0')).join('');
        if (window === '10111010000' || window === '00001011101') score += 40;
      }
    }
  }
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (m[r][c]) dark += 1;
      if (r + 1 < n && c + 1 < n && m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) score += 3;
    }
  }
  return score + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}

/** 형식 정보 15비트 (오류 정정 M + 마스크 번호) */
function formatBits(mask: number): number {
  let rem = mask;   // M의 표시 비트는 00
  for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((mask << 10) | rem) ^ 0x5412;
}

/** QR 무늬 — true가 검은 칸. mask를 주면 그 마스크로, 없으면 가장 읽기 좋은 것으로 */
export function qrMatrix(text: string, forceMask?: number): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const version = VERSIONS.findIndex(([total, ecPer, blocks]) => bytes.length <= total - ecPer * blocks - 2) + 1;
  if (version === 0) return null;
  const n = 17 + version * 4;
  const base = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const fixed = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));   // 데이터가 못 들어가는 칸
  const put = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    base[r][c] = dark; fixed[r][c] = true;
  };

  for (let i = 0; i < n; i += 1) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
  // 위치 찾기 무늬 셋(둘레 흰 줄 포함)
  for (const [r0, c0] of [[3, 3], [3, n - 4], [n - 4, 3]]) {
    for (let dr = -4; dr <= 4; dr += 1) {
      for (let dc = -4; dc <= 4; dc += 1) {
        const d = Math.max(Math.abs(dr), Math.abs(dc));
        put(r0 + dr, c0 + dc, d !== 2 && d !== 4);
      }
    }
  }
  if (version > 1) {
    for (let dr = -2; dr <= 2; dr += 1) {
      for (let dc = -2; dc <= 2; dc += 1) put(n - 7 + dr, n - 7 + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
  }
  // 형식 정보 자리 — 값은 마스크를 고른 뒤에 쓴다
  const format = (grid: boolean[][], mask: number) => {
    const bits = formatBits(mask);
    const bit = (i: number) => ((bits >>> i) & 1) === 1;
    const set = (c: number, r: number, dark: boolean) => { grid[r][c] = dark; fixed[r][c] = true; };
    for (let i = 0; i <= 5; i += 1) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i += 1) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i += 1) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i += 1) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  format(base, 0);

  // 데이터 — 오른쪽 아래부터 두 줄씩 지그재그
  const words = codewords(bytes, version);
  let at = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step += 1) {
      const upward = ((right + 1) & 2) === 0;
      const r = upward ? n - 1 - step : step;
      for (const c of [right, right - 1]) {
        if (fixed[r][c]) continue;
        base[r][c] = at < words.length * 8 && ((words[at >>> 3] >>> (7 - (at & 7))) & 1) === 1;
        at += 1;
      }
    }
  }

  const masked = (mask: number) => {
    const grid = base.map((row, r) => row.map((dark, c) => (!fixed[r][c] && MASKS[mask](r, c) ? !dark : dark)));
    format(grid, mask);
    return grid;
  };
  if (forceMask !== undefined) return masked(forceMask);
  let best = masked(0);
  let bestScore = penalty(best);
  for (let mask = 1; mask < 8; mask += 1) {
    const grid = masked(mask);
    const score = penalty(grid);
    if (score < bestScore) { best = grid; bestScore = score; }
  }
  return best;
}

/** SVG path — 한 칸이 1, 둘레 여백 4칸을 포함한 viewBox는 `0 0 size size` */
export function qrPath(matrix: boolean[][]): { d: string; size: number } {
  const quiet = 4;
  let d = '';
  matrix.forEach((row, r) => row.forEach((dark, c) => { if (dark) d += `M${c + quiet} ${r + quiet}h1v1h-1z`; }));
  return { d, size: matrix.length + quiet * 2 };
}
