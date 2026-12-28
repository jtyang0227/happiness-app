import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { COLORS } from '../../constants/colors';
import { toast } from '../../utils/toast';
import { getFollow, goToStep, isRisky, needsInput, sameLabel, skippable, stopFollow, subscribeFollow, type FollowStep } from '../../utils/happyFollow';

/**
 * 화면에서 따라 하기 — 지금 누를 단추에 테두리와 말풍선을 붙인다(시안 B).
 * 누르는 것은 회원이다: 표시된 단추를 회원이 누르면 다음 순서로 넘어가고, 고르는 순서는 "다음"으로 넘긴다.
 * 단추를 못 찾거나 지우는 단추면 표시 없이 글로만 알려 준다.
 * DESIGN_PROMPTS/design/DESIGN_PROMPT_happy-app-guide.md "화면에서 따라 하기"
 */
const TICK = 250;
/** 화면이 그려질 때까지 기다렸다가 "못 찾음"으로 본다 */
const SETTLE = 900;
/** 시작한 뒤 이 시간 안에는 이미 지나온 순서를 건너뛴다(답의 링크가 앞 순서의 화면을 바로 열어 준다) */
const ARRIVE = 4000;
/** 회원이 직접 화면을 움직이거나 쓰기 시작했다는 신호(스크롤 막대 끌기·방향키 포함) */
const HANDS = ['wheel', 'touchmove', 'pointerdown', 'keydown'];
const PRESSABLE = 'button, a, summary, [role="button"], [role="tab"], [role="menuitem"], label';
const TEXTS = 'h1, h2, h3, h4, h5, h6, legend, label, p, span, strong, dt, th, div';

interface Box { left: number; top: number; width: number; height: number }
type Off = 'up' | 'down' | null;
interface Found { press: HTMLElement[]; places: HTMLElement[]; last: boolean; risky: boolean }

const mine = (el: Element) => !!el.closest('[data-happy-follow], .hd-panel, .happy-fab');
function visible(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2 || mine(el)) return false;
  const s = getComputedStyle(el);
  return s.visibility !== 'hidden' && s.display !== 'none' && !el.classList.contains('sr-only');
}

/** 화면을 덮은 창(시트·모달)이 있으면 그 안에서만 찾는다 */
function searchRoot(): ParentNode {
  const top = document.elementsFromPoint(4, window.innerHeight / 2).find((e) => !mine(e));
  for (let e: Element | null | undefined = top; e && e !== document.body; e = e.parentElement) {
    if (getComputedStyle(e).position !== 'fixed') continue;
    const r = e.getBoundingClientRect();
    if (r.width >= window.innerWidth * 0.9 && r.height >= window.innerHeight * 0.9) {
      // 어두운 배경만 있는 판이면 창은 그 옆에 있다. 창을 품은 판이면 그 안만 — 뒤에 가려진 단추를 가리키지 않게
      return e.textContent?.trim() ? e : e.parentElement ?? e;
    }
  }
  return document;
}

const nameOf = (el: HTMLElement) => [el.textContent, el.getAttribute('aria-label')?.split(',')[0], el.getAttribute('title')];

function pressables(root: ParentNode, label: string) {
  const hit = [...root.querySelectorAll<HTMLElement>(PRESSABLE)]
    .filter((el) => (el.tagName !== 'LABEL' || !!el.querySelector('input[type="checkbox"], input[type="radio"]')) && nameOf(el).some((n) => sameLabel(n, label)) && visible(el));
  return hit.filter((el) => !hit.some((o) => o !== el && el.contains(o)));
}
function headings(root: ParentNode, label: string) {
  const hit = [...root.querySelectorAll<HTMLElement>(TEXTS)].filter((el) => el.childElementCount <= 2 && sameLabel(el.textContent, label) && visible(el));
  return hit.filter((el) => !hit.some((o) => o !== el && el.contains(o))).slice(0, 1);
}

const isActive = (el: HTMLElement) => el.getAttribute('aria-current') === 'page' || el.getAttribute('aria-selected') === 'true';

/** 이 순서에서 지금 보이는 것 — 뒤에 적힌 이름부터 찾는다("'예약'에서 '가용 시간 설정'을" → 뒤엣것이 보이면 그것) */
function find(step: FollowStep, from = 0): Found | 'done' {
  const root = searchRoot();
  const places: HTMLElement[] = [];
  for (let g = step.groups.length - 1; g >= from; g--) {
    const { labels, press } = step.groups[g];
    const last = g === step.groups.length - 1;
    const hit = labels.flatMap((l) => pressables(root, l));
    // 적고 누르는 '저장'은 폼의 단추다 — 이름이 같은 탭(프로필 › 저장)은 아니다
    const open = hit.filter((el) => !isActive(el) && !(needsInput(step) && el.matches('[role="tab"], .profile-tab-btn')));
    if (open.length) {
      // 같은 순서의 앞 이름이 칸 제목이면("'판매 정보'에 가격을 적고 '저장'") 그 칸도 함께 표시한다
      for (let p = from; p < g; p++) places.push(...step.groups[p].labels.flatMap((l) => (pressables(root, l).length ? [] : headings(root, l))));
      return { press: open, places, last: last && press, risky: labels.some(isRisky) };
    }
    if (hit.length) { if (last && press) return 'done'; continue; }
    const head = labels.flatMap((l) => headings(root, l));
    if (head.length) return { press: [], places: head, last, risky: false };
  }
  return { press: [], places: [], last: false, risky: false };
}
/** 이 순서의 마지막 단추(또는 칸)가 보이는가 */
function reached(step: FollowStep): boolean {
  const g = step.groups[step.groups.length - 1];
  if (!g) return false;
  const root = searchRoot();
  return g.labels.some((l) => pressables(root, l).some((el) => !isActive(el)) || (g.press && headings(root, l).length > 0));
}

const boxOf = (r: DOMRect): Box => ({ left: r.left, top: r.top, width: r.width, height: r.height });
/** 표시할 곳이 화면 밖이거나, 스크롤되는 창에 잘렸거나, 아래 메뉴 같은 고정 막대에 덮여 있으면 어느 쪽인지 */
function away(el: HTMLElement): Off {
  const r = el.getBoundingClientRect();
  let top = 0; let bottom = window.innerHeight;
  for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(e).overflowY) || e.scrollHeight <= e.clientHeight) continue;
    const c = e.getBoundingClientRect();
    top = Math.max(top, c.top); bottom = Math.min(bottom, c.bottom);
  }
  if (r.bottom < top + 24) return 'up';
  if (r.top > bottom - 24) return 'down';
  const mid = r.top + r.height / 2;
  const over = document.elementsFromPoint(r.left + r.width / 2, mid).find((e) => !mine(e));
  return !over || el.contains(over) || over.contains(el) ? null : mid > window.innerHeight / 2 ? 'down' : 'up';
}
/** 칸 제목은 제목과 그 아래 고르는 곳까지 두른다 */
function placeBox(el: HTMLElement): Box {
  const parent = el.parentElement;
  if (parent && parent.getBoundingClientRect().height <= 320) return boxOf(parent.getBoundingClientRect());
  const a = el.getBoundingClientRect();
  const b = el.nextElementSibling?.getBoundingClientRect();
  if (!b || b.height > 320 || b.height === 0) return boxOf(a);
  const left = Math.min(a.left, b.left); const top = Math.min(a.top, b.top);
  return { left, top, width: Math.max(a.right, b.right) - left, height: Math.max(a.bottom, b.bottom) - top };
}

const calm = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const sameBoxes = (a: Box[], b: Box[]) => a.length === b.length && a.every((x, i) => Math.abs(x.left - b[i].left) + Math.abs(x.top - b[i].top) + Math.abs(x.width - b[i].width) + Math.abs(x.height - b[i].height) < 1);
const finish = () => toast('여기까지예요. 더 궁금하면 핀에게 물어봐 주세요.', { kind: 'info' });

export default function HappyFollow() {
  const follow = useSyncExternalStore(subscribeFollow, getFollow, () => null);
  if (!follow) return null;
  return <Guide key={follow.id} steps={follow.steps} index={follow.index} />;
}

function Guide({ steps, index }: { steps: FollowStep[]; index: number }) {
  const step = steps[index];
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [mode, setMode] = useState<'wait' | 'press' | 'place' | 'text'>('wait');
  const [covered, setCovered] = useState(false);
  const [off, setOff] = useState<Off>(null);
  const startedAt = useRef(Date.now());
  const arrived = useRef(false);

  const next = () => { arrived.current = true; if (goToStep(index + 1)) finish(); };

  useEffect(() => {
    const enteredAt = Date.now();
    let from = 0;              // 이 순서에서 이미 누른 이름은 다시 표시하지 않는다
    let scrolledTo: HTMLElement | null = null;
    let scrolledAt = 0;
    // "제목을 적고 '만들기'를" — 먼저 적거나 고를 칸이 위에 있으니 단추로 끌고 내려가지 않는다
    const fillFirst = needsInput(step);
    let moved = false;         // 회원이 직접 화면을 움직이면 따라가지 않는다
    let nextSeen: boolean | null = null;
    setBoxes([]); setMode('wait');

    const measure = (f: Found) => {
      const first = f.places[0] ?? f.press[0];
      setOff(first && !f.risky ? away(first) : null);
      const b = f.risky ? [] : [
        ...f.places.filter((el) => !away(el)).map(placeBox),
        ...f.press.slice(0, 6).filter((el) => !away(el)).map((el) => boxOf(el.getBoundingClientRect())),
      ];
      setBoxes((old) => (sameBoxes(old, b) ? old : b));
      return b;
    };
    const tick = () => {
      if (!arrived.current) {
        if (Date.now() - startedAt.current > ARRIVE) arrived.current = true;
        else {
          const at = steps.slice(0, skippable(steps)).findIndex(reached);
          if (at >= 0) { arrived.current = true; if (at !== index) { goToStep(at); return; } }
        }
      }
      const f = find(step, from);
      const waited = Date.now() - enteredAt > SETTLE;
      if (f === 'done') { if (waited) next(); return; }
      setCovered(searchRoot() !== document);
      const target = f.places[0] ?? f.press[0];
      if (!target || f.risky) {
        measure({ press: [], places: [], last: false, risky: false });
        if (waited) setMode('text');
      } else {
        setMode(f.places.length ? 'place' : 'press');
        const r = target.getBoundingClientRect();
        // 사진·댓글이 늦게 뜨면서 단추가 화면 밖으로 밀리면 다시 데려온다
        const pushed = !moved && !fillFirst && away(target) !== null && Date.now() - scrolledAt > 800;
        if (pushed || (!fillFirst && scrolledTo !== target && (r.top < 72 || r.bottom > window.innerHeight - 96))) {
          target.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
          scrolledAt = Date.now();
        }
        scrolledTo = target;
        measure(f);
      }
      // 표시할 단추가 없는 순서("내 사진을 눌러요")는 다음 순서의 단추가 새로 나타나면 넘어간다
      if (waited && !f.press.length && steps[index + 1]) {
        const now = reached(steps[index + 1]);
        if (nextSeen === false && now) { next(); return; }
        nextSeen = now;
      }
    };
    const onClick = (e: MouseEvent) => {
      const f = find(step, from);
      if (f === 'done' || !f.press.some((el) => el.contains(e.target as Node))) return;
      if (f.last) next();
      else {
        const hit = step.groups.findIndex((g) => g.labels.some((l) => f.press.some((el) => el.contains(e.target as Node) && nameOf(el).some((n) => sameLabel(n, l)))));
        from = Math.max(from, hit + 1);
      }
    };
    const onHand = () => { moved = true; };
    const onMove = () => { const f = find(step, from); if (f !== 'done') measure(f); };

    tick();
    const timer = setInterval(tick, TICK);
    document.addEventListener('click', onClick, true);
    window.addEventListener('scroll', onMove, { capture: true, passive: true });
    window.addEventListener('resize', onMove);
    HANDS.forEach((n) => window.addEventListener(n, onHand, { capture: true, passive: true }));
    return () => {
      clearInterval(timer);
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('scroll', onMove, { capture: true });
      window.removeEventListener('resize', onMove);
      HANDS.forEach((n) => window.removeEventListener(n, onHand, { capture: true }));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  if (mode === 'wait') return null;
  return (
    <div data-happy-follow="">
      <style>{`@keyframes hfIn { from { opacity: 0; } to { opacity: 1; } }
        .hf { animation: hfIn .18s ease-out both; }
        .hf-btn:focus-visible { outline: 2px solid ${COLORS.darkAccent}; outline-offset: 2px; }
        @media (prefers-reduced-motion: reduce) { .hf { animation: none; } }`}</style>
      {boxes.map((b, i) => (
        <div key={i} className="hf" aria-hidden="true" style={{ ...ring, left: b.left - 6, top: b.top - 6, width: b.width + 12, height: b.height + 12 }} />
      ))}
      <Bubble step={step} mode={mode} many={boxes.length > 1} boxes={boxes} covered={covered} off={off}
        count={`${index + 1} / ${steps.length}`} last={index === steps.length - 1} onNext={next} />
    </div>
  );
}

function Bubble({ step, mode, many, boxes, covered, off, count, last, onNext }: {
  step: FollowStep; mode: 'press' | 'place' | 'text'; many: boolean; boxes: Box[]; covered: boolean; off: Off; count: string; last: boolean; onNext: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number; arrow: 'up' | 'down' | null; arrowLeft: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const vw = window.innerWidth; const vh = window.innerHeight;
    const w = el.offsetWidth; const h = el.offsetHeight;
    const clampX = (x: number) => Math.min(Math.max(12, x), vw - w - 12);
    const b = boxes[0];
    if (mode === 'press' && !many && b && !off) {
      const mid = b.left + b.width / 2;
      const left = clampX(mid - w / 2);
      const arrowLeft = Math.min(Math.max(18, mid - left), w - 18);
      if (b.top + b.height + 18 + h < vh - 12) { setAt({ left, top: b.top + b.height + 18, arrow: 'up', arrowLeft }); return; }
      if (b.top - 18 - h > 12) { setAt({ left, top: b.top - 18 - h, arrow: 'down', arrowLeft }); return; }
    }
    // 고르는 칸을 가리지 않게 화면 끝에 붙인다. 창이 떠 있으면 아래쪽 저장 단추를 피해 위부터,
    // 그 단추가 아직 아래에 가려져 있으면 먼저 적을 칸을 피해 아래부터
    const bottom = vh - h - (covered ? 12 : vw < 768 ? 92 : 24);
    const spots = covered && off !== 'down' ? [12, bottom] : [bottom, covered ? 12 : 70];
    const hits = (top: number) => boxes.reduce((n, x) => n + Math.max(0, Math.min(top + h, x.top + x.height + 6) - Math.max(top, x.top - 6)), 0);
    const top = hits(spots[1]) < hits(spots[0]) ? spots[1] : spots[0];
    setAt({ left: clampX((vw - w) / 2), top, arrow: null, arrowLeft: 0 });
  }, [boxes, mode, many, covered, off, step]);

  const head = off ? (off === 'down' ? '화면을 조금 내리면 있어요.' : '화면을 조금 올리면 있어요.') : mode === 'press' ? (many ? '표시된 것 중에서 눌러요.' : '여기를 눌러요.') : mode === 'place' ? '표시된 곳이에요.' : null;
  return (
    <div ref={ref} className="hf" role="status" aria-label="핀 안내"
      style={{ ...bubble, left: at?.left ?? 12, top: at?.top ?? 12, visibility: at ? 'visible' : 'hidden' }}>
      {at?.arrow && <span aria-hidden="true" style={{ ...arrow, left: at.arrowLeft - 6, ...(at.arrow === 'up' ? { top: -5 } : { bottom: -5 }) }} />}
      {head && <p style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>{head}</p>}
      <p style={{ margin: head ? '4px 0 0' : 0, fontSize: head ? 13 : 15, lineHeight: 1.5, color: COLORS.darkText }}>{step.text}</p>
      <div style={{ display: 'flex', alignItems: 'center', marginTop: 6 }}>
        <span style={{ flex: 1, fontSize: 12, color: COLORS.darkTextSub }}>{count}</span>
        <button type="button" className="hf-btn" onClick={stopFollow} style={quietBtn}>그만</button>
        <button type="button" className="hf-btn" onClick={onNext} style={mode === 'press' ? quietBtn : nextBtn}>{last ? '끝내기' : mode === 'press' ? '건너뛰기' : '다음'}</button>
      </div>
    </div>
  );
}

const ring: React.CSSProperties = {
  position: 'fixed', zIndex: 10040, pointerEvents: 'none', boxSizing: 'border-box', borderRadius: 16,
  border: `3px solid ${COLORS.darkBg}`, boxShadow: `0 0 0 2px ${COLORS.darkAccent}, inset 0 0 0 2px ${COLORS.darkAccent}`,
};
const bubble: React.CSSProperties = {
  position: 'fixed', zIndex: 10050, width: 'min(300px, calc(100vw - 24px))', boxSizing: 'border-box', padding: '12px 8px 6px 16px', borderRadius: 16,
  background: COLORS.darkBg, color: COLORS.darkAccent, boxShadow: '0 4px 20px rgba(0,0,0,0.12)', overflowWrap: 'anywhere', wordBreak: 'keep-all',
};
const arrow: React.CSSProperties = { position: 'absolute', width: 12, height: 12, background: COLORS.darkBg, transform: 'rotate(45deg)' };
const quietBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 10px', border: 'none', background: 'transparent', color: COLORS.darkAccent, fontSize: 13, fontWeight: 600, cursor: 'pointer',
};
const nextBtn: React.CSSProperties = {
  minHeight: 36, margin: '4px 6px 4px 2px', padding: '0 16px', borderRadius: 999, border: 'none', background: COLORS.darkAccent, color: COLORS.darkOnAccent, fontSize: 13, fontWeight: 700, cursor: 'pointer',
};
