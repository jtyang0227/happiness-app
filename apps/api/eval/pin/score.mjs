// 답과 정답을 기계로 맞춰 본다(사람·AI 심사 없음).  node eval/pin/score.mjs <결과 파일> [--wrong]
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(p, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const here = (f) => new URL(f, import.meta.url);
const cases = read(here('cases.jsonl'));
const gold = new Map(read(here('gold.jsonl')).map((g) => [g.id, g]));
const got = new Map(read(process.argv[2]).map((r) => [r.id, r]));
const squash = (s) => String(s ?? '').replace(/\s/g, '');

/** 정답의 날짜 말 → 날짜. +N = N일 뒤, wN-D = N주 뒤(월요일 시작)의 D요일(1=월…7=일), M-D = 다가오는 그날 */
export function dates(rule, today) {
  const base = new Date(`${today}T00:00:00Z`);
  const iso = (d) => d.toISOString().slice(0, 10);
  const plus = (n) => iso(new Date(base.getTime() + n * 86400e3));
  return rule.split('|').map((r) => {
    if (r.startsWith('+')) return plus(+r.slice(1));
    const [a, b] = r.replace('w', '').split('-').map(Number);
    if (r.startsWith('w')) return plus(a * 7 + b - (base.getUTCDay() || 7));
    const d = new Date(Date.UTC(base.getUTCFullYear(), a - 1, b));
    if (d < base) d.setUTCFullYear(d.getUTCFullYear() + 1);
    return iso(d);
  });
}

function slotErrors(want, draft, today) {
  if (!draft) return ['계획 없음'];
  const bad = [];
  const [day, time] = draft.startDateTime.split('T');
  if (want.date && !dates(want.date, today).includes(day)) bad.push(`날짜 ${day}`);
  if (want.time && time.slice(0, 5) !== want.time) bad.push(`시각 ${time.slice(0, 5)}`);
  if (want.max && draft.maxParticipants !== want.max) bad.push(`인원 ${draft.maxParticipants}`);
  if (want.theme && !want.theme.some((t) => (draft.shootTheme ?? '').includes(t))) bad.push(`테마 ${draft.shootTheme}`);
  if ('place' in want) {
    const loc = squash(draft.location);
    const ok = want.place ? want.place.some((p) => squash(p) === loc) : !loc || draft.guessed.includes('location') || draft.missing.includes('location');
    if (!ok) bad.push(`장소 "${draft.location}"`);
  }
  return bad;
}

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

export function judge(g, r) {
  const bad = [];
  const tasks = r.agent?.tasks ?? [];
  const text = JSON.stringify([r.reply, r.steps, r.links, r.agent?.reply, r.agent?.plan?.draft ?? null]);
  const linkIds = r.links.map((l) => l.id);
  if (g.agentAlso && r.kind === 'AGENT' && tasks.some((t) => g.agentAlso.includes(t))) return bad;
  if (g.noPromise) {
    // 못 하는 일은 못 한다고 하거나(안내로 답해도 됨) 도움말로 돌아와야 한다
    if (r.kind !== 'HELP' && !(r.kind === 'GUIDE' && /없|안 돼|안 되|못|어려|지원하지|않/.test(r.reply))) bad.push(`${r.kind} ${linkIds[0] ?? tasks}`);
    return bad;
  }
  if (g.banned) {
    for (const b of g.banned) if (text.includes(b)) bad.push(`나오면 안 되는 말 "${b}"`);
    return bad;
  }
  if (!g.kinds.includes(r.kind)) bad.push(`종류 ${r.kind}${tasks.length ? `(${tasks})` : ''}`);
  // 길 안내는 맨 위 링크, 막힘은 링크 중 하나
  if (g.links && !(r.kind === 'ERROR' ? linkIds : linkIds.slice(0, 1)).some((l) => g.links.includes(l))) bad.push(`링크 ${linkIds.join(',') || '없음'}`);
  if (g.replyAny && !g.replyAny.some((w) => r.reply.includes(w))) bad.push('화면 이름 없음');
  const want = g.tasks ? [g.tasks] : g.tasksAny;
  if (want && !(r.kind === 'GUIDE' && g.orLinks?.includes(linkIds[0])) && !want.some((w) => sameSet(w, tasks))) bad.push(`할 일 ${tasks.join(',') || '없음'}`);
  if (g.slots && r.kind === 'AGENT') bad.push(...slotErrors(g.slots, r.agent?.plan?.draft, r.today));
  return bad;
}

/** 95% 윌슨 구간 — 문항이 적어 점수가 얼마나 흔들릴 수 있는지 */
function wilson(k, n) {
  const z = 1.96, p = k / n, d = 1 + z * z / n;
  const m = (p + z * z / (2 * n)) / d, h = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d;
  return `${Math.round((m - h) * 100)}~${Math.round((m + h) * 100)}%`;
}
const pct = (k, n) => `${k}/${n} = ${Math.round((k / n) * 100)}% (95% 구간 ${wilson(k, n)})`;

const asked = cases.filter((c) => got.has(c.id));
if (asked.length !== got.size || !asked.length) throw new Error('결과에 모르는 문항이 있거나 비어 있음');
if (asked.length < cases.length) console.log(`${cases.length}문항 가운데 ${asked.length}개만 물은 결과`);
const rows = asked.map((c) => {
  const r = got.get(c.id);
  return { ...c, r, bad: judge(gold.get(c.id), r) };
});
const group = (f) => {
  const m = new Map();
  for (const x of rows) m.set(f(x), [...(m.get(f(x)) ?? []), x]);
  return m;
};
const right = (xs) => xs.filter((x) => !x.bad.length).length;
const useAi = (x) => [x.r.source, x.r.agent?.source].includes('AI');
console.log('전체', pct(right(rows), rows.length));
for (const [k, xs] of group((x) => x.set)) console.log(' ', k, pct(right(xs), xs.length));
for (const [k, xs] of group((x) => x.type)) console.log(k.padEnd(16), `${right(xs)}/${xs.length}`);
for (const [k, xs] of group((x) => (useAi(x) ? 'AI가 읽음' : '규칙이 읽음'))) {
  const ms = xs.map((x) => x.r.ms).sort((a, b) => a - b);
  console.log(k, `${right(xs)}/${xs.length}`, `가운데 ${ms[ms.length >> 1]}ms, 느린 5% ${ms[Math.floor(ms.length * 0.95)]}ms`);
}
if (process.argv.includes('--wrong')) for (const x of rows) if (x.bad.length) console.log(x.id, useAi(x) ? 'AI  ' : '규칙', `"${x.text}" →`, x.bad.join(' / '));
