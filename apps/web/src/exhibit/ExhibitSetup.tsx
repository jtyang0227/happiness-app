'use client';

import { useState, type ReactNode } from 'react';
import { COLORS } from '../constants/colors';
import type { ExhibitPlaylist, ExhibitWork } from './playlist';
import { SECONDS, type ExhibitOptions } from './options';
import { MAX_SLOTS, parseShow, type Slot } from './plan';

interface Props {
  /** 이 설정으로 바로 시작하는 주소 */
  path: string;
  playlist: ExhibitPlaylist;
  options: ExhibitOptions;
  onChange: (next: ExhibitOptions) => void;
  onStart: () => void;
}

/** 준비 화면 — 무엇을, 몇 초씩, 어떻게 걸지 고르고 시작한다 */
export default function ExhibitSetup({ path, playlist, options, onChange, onStart }: Props) {
  const [copied, setCopied] = useState<'done' | 'failed' | null>(null);
  const set = (patch: Partial<ExhibitOptions>) => { setCopied(null); onChange({ ...options, ...patch }); };
  const copy = () => navigator.clipboard.writeText(window.location.origin + path).then(() => setCopied('done'), () => setCopied('failed'));
  const empty = playlist.photos.length === 0;

  return (
    <main className="ex-setup">
      <style>{CSS}</style>
      <div className="ex-grid">
        <div>
          <div className="ex-preview">
            {playlist.photos.slice(0, 4).map((p) => <img key={p.id} src={p.src} alt="" />)}
          </div>
          <h1 style={{ marginTop: 20, fontSize: 'clamp(26px, 3.4vw, 40px)', fontWeight: 700, lineHeight: 1.2, wordBreak: 'keep-all' }}>{playlist.artist}</h1>
          <p style={{ marginTop: 6, fontSize: 16, color: COLORS.darkTextSub }}>
            {playlist.work ? `${playlist.work.title}, ` : ''}사진 {playlist.photos.length}장
          </p>
        </div>

        <form className="ex-form" onSubmit={(e) => { e.preventDefault(); onStart(); }} style={{ display: 'grid', gap: 22, alignContent: 'start' }}>
          {playlist.works.length > 0 && (
            <label style={{ display: 'grid', gap: 8 }}>
              <span className="ex-label">걸 사진</span>
              <select className="ex-select" value={options.work ?? ''} onChange={(e) => set({ work: e.target.value ? Number(e.target.value) : null })}>
                <option value="">모든 사진</option>
                {playlist.works.map((w) => <option key={w.id} value={w.id}>{w.title} ({w.photoCount}장)</option>)}
              </select>
            </label>
          )}
          <Choice legend="한 장에" name="sec" value={String(options.sec)} onPick={(v) => set({ sec: Number(v) })}
            items={SECONDS.map((s) => [String(s), `${s}초`])} />
          <div className="ex-pairs">
            <Choice legend="사진 맞춤" name="fit" value={options.fit} onPick={(v) => set({ fit: v === 'cover' ? 'cover' : 'contain' })}
              items={[['contain', '전부 보이게'], ['cover', '화면 채우기']]} />
            <Choice legend="순서" name="order" value={options.shuffle ? '1' : '0'} onPick={(v) => set({ shuffle: v === '1' })}
              items={[['0', '차례대로'], ['1', '섞어서']]} />
            <Choice legend="사진 움직임" name="move" value={options.move ? '1' : '0'} onPick={(v) => set({ move: v === '1' })}
              items={[['0', '가만히'], ['1', '천천히']]} />
            <Choice legend="제목과 작가 이름" name="caption" value={options.caption ? '1' : '0'} onPick={(v) => set({ caption: v === '1' })}
              items={[['0', '숨기기'], ['1', '보이기']]} />
            <Choice legend="작가 페이지 QR" name="qr" value={options.qr ? '1' : '0'} onPick={(v) => set({ qr: v === '1' })}
              items={[['0', '숨기기'], ['1', '보이기']]} />
            <Choice legend="다른 화면과" name="sync" value={options.sync ? '1' : '0'} onPick={(v) => set({ sync: v === '1' })}
              items={[['0', '따로 넘기기'], ['1', '같이 넘기기']]} />
          </div>
          <Plan plan={options.plan} works={playlist.works} onChange={(plan) => set({ plan })} />

          <div style={{ display: 'grid', gap: 10, marginTop: 6 }}>
            <button type="submit" ref={focusQuietly} disabled={empty} className="ex-btn ex-start">{empty ? '걸 사진이 없어요' : '전시 시작'}</button>
            <button type="button" onClick={copy} className="ex-btn ex-copy">이 설정 주소 복사</button>
            <p aria-live="polite" style={{ fontSize: 14, lineHeight: 1.6, color: COLORS.darkTextSub, wordBreak: 'keep-all', overflowWrap: 'anywhere' }}>
              {copied === 'done' ? '복사했어요. 이 주소를 열면 바로 전시가 시작돼요.'
                : copied === 'failed' ? path
                  : 'TV나 태블릿에서 이 주소를 열면 준비 화면 없이 바로 시작돼요.'}
            </p>
          </div>
        </form>
      </div>
    </main>
  );
}

/** 리모컨에서 바로 누를 수 있게 포커스를 주되, 화면을 버튼까지 끌어내리지는 않는다 */
const focusQuietly = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

const DAYS = ['월', '화', '수', '목', '금', '토', '일'];

/** 시간표 — 줄마다 요일·시간·걸 것. 없으면 '걸 사진'이 하루 종일 */
function Plan({ plan, works, onChange }: { plan: Slot[]; works: ExhibitWork[]; onChange: (plan: Slot[]) => void }) {
  const patch = (i: number, p: Partial<Slot>) => onChange(plan.map((s, k) => (k === i ? { ...s, ...p } : s)));
  const toggle = (i: number, day: number) => {
    const { days } = plan[i];
    patch(i, { days: days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort() });
  };
  return (
    <fieldset style={{ border: 'none', minWidth: 0, display: 'grid', gap: 10 }}>
      <legend className="ex-label" style={{ marginBottom: 8 }}>시간표</legend>
      {plan.map((s, i) => (
        <div key={i} role="group" aria-label={`시간표 ${i + 1}`} className="ex-slot">
          <div style={{ display: 'flex', gap: 4 }}>
            {DAYS.map((label, d) => (
              <label key={label} className="ex-choice ex-day">
                <input type="checkbox" checked={s.days.includes(d + 1)} onChange={() => toggle(i, d + 1)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <div className="ex-times">
            <input type="time" aria-label="시작" className="ex-select" value={s.from} onChange={(e) => e.target.value && patch(i, { from: e.target.value })} />
            <span aria-hidden="true">~</span>
            <input type="time" aria-label="끝" className="ex-select" value={s.to} onChange={(e) => e.target.value && patch(i, { to: e.target.value })} />
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <select aria-label="이 시간에 걸 것" className="ex-select" value={s.show} onChange={(e) => patch(i, { show: parseShow(e.target.value) })}>
              <option value="all">모든 사진</option>
              {works.map((w) => <option key={w.id} value={w.id}>{w.title} ({w.photoCount}장)</option>)}
              {typeof s.show === 'number' && !works.some((w) => w.id === s.show) && <option value={s.show}>지워진 작업</option>}
              <option value="off">화면 끄기</option>
            </select>
            <button type="button" className="ex-btn ex-copy ex-remove" onClick={() => onChange(plan.filter((_, k) => k !== i))}>빼기</button>
          </div>
          {s.days.length === 0 ? <p className="ex-hint">요일을 하나 이상 골라 주세요</p>
            : s.to < s.from ? <p className="ex-hint">다음 날 {s.to}까지 걸려요</p>
              : s.to === s.from ? <p className="ex-hint">24시간 걸려요</p> : null}
        </div>
      ))}
      {plan.length < MAX_SLOTS && (
        <button type="button" className="ex-btn ex-copy"
          onClick={() => onChange([...plan, { days: [1, 2, 3, 4, 5], from: '09:00', to: '18:00', show: 'all' }])}>
          시간 추가
        </button>
      )}
      <p className="ex-hint">
        {plan.length === 0 ? '요일과 시간마다 다른 작업을 걸거나 화면을 끌 수 있어요.' : "시간이 겹치면 위에 있는 것이 먼저예요. 나머지 시간에는 '걸 사진'이 나와요."}
      </p>
    </fieldset>
  );
}

function Choice({ legend, name, value, items, onPick }: { legend: string; name: string; value: string; items: [string, ReactNode][]; onPick: (v: string) => void }) {
  return (
    <fieldset style={{ border: 'none', minWidth: 0 }}>
      <legend className="ex-label" style={{ marginBottom: 8 }}>{legend}</legend>
      <div style={{ display: 'flex', gap: 8 }}>
        {items.map(([v, label]) => (
          <label key={v} className="ex-choice">
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onPick(v)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const CSS = `
  .ex-setup { padding: 28px 24px calc(40px + env(safe-area-inset-bottom, 0px)); }
  .ex-grid { display: grid; gap: 36px; max-width: 1080px; margin: 0 auto; }
  .ex-preview { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
  .ex-preview img { width: 100%; aspect-ratio: 3 / 4; object-fit: cover; display: block; background: ${COLORS.darkSurface}; }
  .ex-label { font-size: 14px; color: ${COLORS.darkTextSub}; }
  .ex-select, .ex-btn { height: 50px; border-radius: 10px; font-size: 16px; color: ${COLORS.darkText}; background: ${COLORS.darkSurface}; border: 1px solid ${COLORS.darkBorder}; }
  .ex-select { width: 100%; padding: 0 14px; }
  .ex-btn { cursor: pointer; font-weight: 600; }
  .ex-start { background: ${COLORS.darkAccent}; color: ${COLORS.darkOnAccent}; border-color: ${COLORS.darkAccent}; height: 56px; font-weight: 700; }
  .ex-start:disabled { background: ${COLORS.darkElevated}; border-color: ${COLORS.darkBorder}; color: ${COLORS.darkTextSub}; cursor: not-allowed; }
  .ex-copy:hover { background: ${COLORS.darkElevated}; }
  .ex-choice { flex: 1; position: relative; cursor: pointer; }
  .ex-choice input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  .ex-choice span { display: grid; place-items: center; height: 46px; border-radius: 10px; border: 1px solid ${COLORS.darkBorder}; font-size: 15px; white-space: nowrap; }
  .ex-form { container-type: inline-size; }
  .ex-pairs { display: grid; gap: 22px 14px; }
  @container (min-width: 430px) { .ex-pairs { grid-template-columns: 1fr 1fr; } }
  .ex-slot { display: grid; gap: 8px; padding-bottom: 14px; border-bottom: 1px solid ${COLORS.darkBorder}; }
  .ex-day span { height: 40px; }
  .ex-times { display: grid; grid-template-columns: 1fr auto 1fr; gap: 8px; align-items: center; }
  .ex-times input { color-scheme: dark; min-width: 0; }
  .ex-remove { flex: none; width: 72px; }
  .ex-hint { font-size: 14px; line-height: 1.6; color: ${COLORS.darkTextSub}; word-break: keep-all; }
  .ex-choice input:checked + span { background: ${COLORS.darkText}; color: ${COLORS.darkOnAccent}; font-weight: 700; }
  .ex-choice input:focus-visible + span, .ex-select:focus-visible, .ex-btn:focus-visible { outline: 3px solid ${COLORS.darkAccent}; outline-offset: 3px; }
  @media (min-width: 900px) {
    .ex-setup { min-height: var(--app-vh); display: grid; align-items: center; }
    .ex-grid { width: 100%; }
    .ex-grid { grid-template-columns: 1.15fr 1fr; gap: 64px; }
    .ex-preview { grid-template-columns: 1fr 1fr; }
    .ex-preview img { aspect-ratio: 4 / 3; }
  }
  /* TV — 소파에서도 읽히게 */
  @media (min-width: 1700px) { .ex-grid { zoom: 1.4; } }
`;
