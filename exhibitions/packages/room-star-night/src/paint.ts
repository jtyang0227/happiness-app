/** 한 장면 그리기(canvas 2D). 색은 canvas의 글자색(text-star)을 그대로 쓴다. */
import { PLANETS, SEOUL, STARS, equatorialToHorizontal, starBrightness } from '@exhibit/sky';
import { ramp } from '@exhibit/ui';
import { horizonOf, project, scaleOf, type Moment, type Seen, type View } from './night';

/** 같은 색의 투명한 빛. 그냥 transparent로 끝내면 가장자리에 검은 테가 생긴다 */
const faint = (color: string, alpha: number) => color.replace(/^rgb\((.+)\)$/, `rgba($1, ${alpha})`);

function radial(size: number, stops: readonly (readonly [number, string])[]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const fill = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([at, color]) => fill.addColorStop(at, color));
  g.fillStyle = fill;
  g.fillRect(0, 0, size, size);
  return c;
}

/** 해가 뜰 자리의 빛. 가장자리가 보이지 않도록 멀어질수록 천천히 옅어진다 */
function warmth(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number): CanvasGradient {
  const fill = ctx.createRadialGradient(x, y, 0, x, y, r);
  ([[0, 1], [0.25, 0.62], [0.5, 0.28], [0.75, 0.07], [1, 0]] as const)
    .forEach(([at, a]) => fill.addColorStop(at, `rgb(232 158 104 / ${a * alpha})`));
  return fill;
}

/** 별빛과 달무리 한 장씩. 매번 만들지 않고 찍어 쓴다 */
export const makeGlow = (color: string) => ({
  star: radial(64, [[0, color], [0.13, color], [0.22, faint(color, 0.3)], [0.5, faint(color, 0.07)], [1, faint(color, 0)]]),
  halo: radial(256, [[0, faint(color, 0.5)], [0.15, faint(color, 0.24)], [0.4, faint(color, 0.08)], [1, faint(color, 0)]]),
});
export type Glow = ReturnType<typeof makeGlow>;

const mix = (a: readonly number[], b: readonly number[], t: number) => `rgb(${a.map((v, i) => Math.round(v + ((b[i] ?? v) - v) * t)).join(' ')})`;
const NIGHT_TOP = [6, 7, 11], NIGHT_LOW = [17, 20, 30], DAWN_TOP = [40, 56, 92], DAWN_LOW = [150, 128, 130];

export interface Scene {
  ctx: CanvasRenderingContext2D; view: View; moment: Moment; seen: readonly Seen[];
  counted: readonly number[]; glow: Glow; color: string;
  /** 물결·반짝임에 쓰는 초. 움직임 줄이기면 0으로 멈춘다 */
  t: number;
}

export function paint({ ctx, view, moment, seen, counted, glow, color, t }: Scene): void {
  const { width, height } = view;
  const horizon = horizonOf(view);
  const dawn = ramp(moment.sun.altitude, -16, -2);

  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, mix(NIGHT_TOP, DAWN_TOP, dawn));
  sky.addColorStop(1, mix(NIGHT_LOW, DAWN_LOW, dawn));
  ctx.globalAlpha = 1;
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, horizon);

  // 해가 뜰 자리의 빛
  const east = project({ altitude: 0, azimuth: moment.sun.azimuth }, view);
  if (dawn > 0 && east) {
    ctx.fillStyle = warmth(ctx, east.x, horizon, height * 0.95, 0.75 * dawn);
    ctx.fillRect(0, 0, width, horizon);
  }

  ctx.fillStyle = color;
  const dot = (x: number, y: number, magnitude: number, alpha: number) => {
    if (magnitude < 2.6) {
      const size = 10 + (2.6 - magnitude) * 6;
      ctx.globalAlpha = alpha;
      ctx.drawImage(glow.star, x - size / 2, y - size / 2, size, size);
    } else {
      const size = 2.3 - (magnitude - 2.6) * 0.38;
      ctx.globalAlpha = alpha;
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
    }
  };

  const where = new Map<number, Seen>();
  for (const s of seen) {
    const star = STARS[s.index]!;
    where.set(s.index, s);
    // 지평선에 가까울수록 공기가 두꺼워 어둡고 더 흔들린다
    const air = ramp(s.altitude, 0, 14);
    const shimmer = t === 0 ? 1 : 1 - (0.14 + 0.3 * (1 - air)) * (0.5 + 0.5 * Math.sin(t * (1.6 + (s.index % 7) * 0.35) + s.index * 2.4));
    dot(s.x, s.y, star.magnitude, Math.min(1, 0.36 + starBrightness(star.magnitude) * 1.1) * (0.25 + 0.75 * air) * shimmer * moment.stars);
  }

  for (const p of PLANETS) {
    const h = equatorialToHorizontal(p.raDeg, p.decDeg, moment.utcMs, SEOUL.lat, SEOUL.lng);
    const at = h.altitude > 0 ? project(h, view) : null;
    if (at) dot(at.x, at.y, p.magnitude, moment.stars);
  }

  const moon = moment.moon.altitude > -1 ? project(moment.moon, view) : null;
  const moonSize = Math.max(7, scaleOf(view) * 0.018); // 실제(약 0.5도)보다 크게
  if (moon) {
    const spread = height * 0.7;
    ctx.globalAlpha = 0.55 * (1 - dawn);
    ctx.globalCompositeOperation = 'lighter'; // 옅은 빛을 덮어 칠하면 가장자리가 도리어 어두워진다
    ctx.drawImage(glow.halo, moon.x - spread / 2, moon.y - spread / 2, spread, spread);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.95 - 0.35 * dawn;
    ctx.beginPath();
    ctx.arc(moon.x, moon.y, moonSize, 0, Math.PI * 2);
    ctx.fill();
  }

  // 센 별을 센 차례대로 잇는다
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.4 * moment.stars;
  for (let i = 1; i < counted.length; i++) {
    const a = where.get(counted[i - 1]!), b = where.get(counted[i]!);
    // 하늘을 한 바퀴 두른 벽에서는 별이 한쪽 끝에서 다른 쪽 끝으로 넘어간다. 그 사이는 잇지 않는다
    if (!a || !b || (view.around && Math.abs(a.x - b.x) > width / 2)) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // 바닥: 물처럼 하늘을 되비춘다
  const floor = ctx.createLinearGradient(0, horizon, 0, height);
  floor.addColorStop(0, mix([13, 15, 22], [104, 92, 100], dawn));
  floor.addColorStop(1, mix([7, 8, 11], [30, 34, 48], dawn));
  ctx.globalAlpha = 1;
  ctx.fillStyle = floor;
  ctx.fillRect(0, horizon, width, height - horizon);
  if (dawn > 0 && east) {
    ctx.fillStyle = warmth(ctx, east.x, horizon, height * 0.6, 0.45 * dawn);
    ctx.fillRect(0, horizon, width, height - horizon);
  }
  ctx.fillStyle = color;
  const sway = (y: number) => (t === 0 ? 0 : Math.sin(y * 0.11 - t * 1.1) * (1 + (y - horizon) * 0.03));
  for (const s of seen) {
    const y = 2 * horizon - s.y;
    const magnitude = STARS[s.index]!.magnitude;
    if (y > height || magnitude > 4) continue;
    ctx.globalAlpha = Math.min(0.5, starBrightness(magnitude) * 0.8) * moment.stars;
    ctx.fillRect(s.x + sway(y) - 0.75, y, 1.5, 3 + (y - horizon) * 0.04);
  }
  if (moon) {
    // 달빛은 물결을 따라 세로로 부서진다
    for (let y = horizon + 4; y < height; y += 5) {
      const w = moonSize * (0.7 + (y - horizon) * 0.012) * (t === 0 ? 1 : 0.65 + 0.35 * Math.sin(y * 0.5 + t * 1.7));
      ctx.globalAlpha = 0.26 * (1 - (y - horizon) / (height - horizon)) * (1 - 0.6 * dawn);
      ctx.fillRect(moon.x + sway(y) * 2 - w, y, w * 2, 1.5);
    }
  }

  if (moment.veil < 1) {
    ctx.globalAlpha = 1 - moment.veil;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.globalAlpha = 1;
}
