'use client';

import { useState, type ReactNode } from 'react';
import { COLORS } from '../constants/colors';
import type { Hang } from './frames';
import { clearLog, dayLabel, durationLabel, readLog, type DayLog } from './log';
import type { ExhibitPlaylist, ExhibitWork } from './playlist';
import { MAX_WORKS, SECONDS, type ExhibitOptions } from './options';
import { MAX_SLOTS, parseShow, type Slot } from './plan';

interface Props {
  /** 이 설정으로 바로 시작하는 주소 */
  path: string;
  playlist: ExhibitPlaylist;
  /** '걸 사진'으로 고른 묶음들 — 여러 작업이면 차례대로 */
  hangs: Hang[];
  options: ExhibitOptions;
  onChange: (next: ExhibitOptions) => void;
  onStart: () => void;
}

/** 준비 화면 — 무엇을, 몇 초씩, 어떻게 걸지 고르고 시작한다 */
export default function ExhibitSetup({ path, playlist, hangs, options, onChange, onStart }: Props) {
  const [copied, setCopied] = useState<'done' | 'failed' | null>(null);
  const set = (patch: Partial<ExhibitOptions>) => { setCopied(null); onChange({ ...options, ...patch }); };
  const copy = () => navigator.clipboard.writeText(window.location.origin + path).then(() => setCopied('done'), () => setCopied('failed'));
  const photos = hangs.flatMap((h) => h.photos);
  const titles = hangs.flatMap((h) => h.title ?? []).join(' · ');
  const empty = photos.length === 0;

  return (
    <main className="ex-setup">
      <style>{CSS}</style>
      <div className="ex-grid">
        <div>
          <div className="ex-preview">
            {photos.slice(0, 4).map((p) => <img key={p.id} src={p.src} alt="" />)}
          </div>
          <h1 style={{ marginTop: 20, fontSize: 'clamp(26px, 3.4vw, 40px)', fontWeight: 700, lineHeight: 1.2, wordBreak: 'keep-all' }}>{playlist.artist}</h1>
          <p style={{ marginTop: 6, fontSize: 16, color: COLORS.darkTextSub }}>
            {titles ? `${titles}, ` : ''}사진 {photos.length}장
          </p>
        </div>

        <form className="ex-form" onSubmit={(e) => { e.preventDefault(); onStart(); }} style={{ display: 'grid', gap: 22, alignContent: 'start' }}>
          {playlist.works.length > 0 && <Works all={playlist.works} picked={options.works} onChange={(works) => set({ works })} />}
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
            <Choice legend="화면과 방향이 다른 사진" name="pair" value={options.pair ? '1' : '0'} onPick={(v) => set({ pair: v === '1' })}
              items={[['0', '한 장씩'], ['1', '두 장씩']]} />
            <Choice legend="벽" name="wall" value={options.wall} onPick={(v) => set({ wall: v === 'white' ? 'white' : 'dark' })}
              items={[['dark', '검은 벽'], ['white', '흰 벽']]} />
            <Choice legend="이름 장 (한 바퀴에 한 번)" name="intro" value={options.intro ? '1' : '0'} onPick={(v) => set({ intro: v === '1' })}
              items={[['0', '없음'], ['1', '넣기']]} />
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
            <details className="ex-help">
              <summary>TV에 거는 법</summary>
              <ol>
                <li>TV의 인터넷(웹 브라우저) 앱에서 <b>{window.location.host}/exhibit/{playlist.profileName}</b> 을 열고 [전시 시작]을 눌러요. 리모컨의 방향·확인·뒤로 버튼으로 넘기고 멈추고 끝내요.</li>
                <li>TV에 브라우저가 없거나 화면이 안 뜨면 노트북·태블릿에서 전시를 시작하고 HDMI나 화면 미러링으로 TV에 띄워요.</li>
                <li>전원을 켤 때마다 저절로 시작하게 하려면 [이 설정 주소 복사]로 받은 주소를 기기의 시작 페이지(키오스크 모드)로 정해요.</li>
                <li>보다가 화면이 꺼지면 TV·기기 설정에서 화면 보호기와 절전을 꺼 주세요.</li>
              </ol>
            </details>
            <PlayLog profileName={playlist.profileName} />
          </div>
        </form>
      </div>
    </main>
  );
}

/** 리모컨에서 바로 누를 수 있게 포커스를 주되, 화면을 버튼까지 끌어내리지는 않는다 */
const focusQuietly = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

/** 걸 사진 — 모든 사진, 또는 작업을 고른 차례대로 이어서 */
function Works({ all, picked, onChange }: { all: ExhibitWork[]; picked: number[]; onChange: (works: number[]) => void }) {
  const left = all.filter((w) => !picked.includes(w.id));
  // 줄마다 자기가 고른 작업 + 아직 아무도 안 고른 작업만 보인다
  const options = (mine: number | undefined) => (
    <>
      {all.filter((w) => w.id === mine || !picked.includes(w.id)).map((w) => <option key={w.id} value={w.id}>{w.title} ({w.photoCount}장)</option>)}
      {mine !== undefined && !all.some((w) => w.id === mine) && <option value={mine}>지워진 작업</option>}
    </>
  );
  const put = (i: number, id: number) => onChange(picked.map((w, k) => (k === i ? id : w)));
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <label style={{ display: 'grid', gap: 8 }}>
        <span className="ex-label">걸 사진</span>
        <select className="ex-select" value={picked[0] ?? ''} onChange={(e) => onChange(e.target.value ? [Number(e.target.value), ...picked.slice(1)] : [])}>
          <option value="">모든 사진</option>
          {options(picked[0])}
        </select>
      </label>
      {picked.slice(1).map((id, k) => (
        <div key={id} style={{ display: 'flex', gap: 8 }}>
          <select aria-label={`이어서 걸 작업 ${k + 2}`} className="ex-select" value={id} onChange={(e) => put(k + 1, Number(e.target.value))}>
            {options(id)}
          </select>
          <button type="button" className="ex-btn ex-copy ex-remove" aria-label={`이어서 걸 작업 ${k + 2} 빼기`} onClick={() => onChange(picked.filter((w) => w !== id))}>빼기</button>
        </div>
      ))}
      {picked.length > 0 && picked.length < MAX_WORKS && left.length > 0 && (
        <button type="button" className="ex-btn ex-copy" onClick={() => onChange([...picked, left[0].id])}>이어서 걸 작업 추가</button>
      )}
      {picked.length > 1 && <p className="ex-hint">위에서부터 차례대로 이어서 걸어요. 두 작업에 같은 사진이 있으면 앞 작업에서 한 번만 나와요.</p>}
    </div>
  );
}

/** 이 기기 재생 기록 — 펼칠 때 읽는다(전시를 막 끝냈을 때의 마지막 기록까지 보이게) */
function PlayLog({ profileName }: { profileName: string }) {
  const [log, setLog] = useState<DayLog[]>([]);
  const [asking, setAsking] = useState(false);
  const clear = () => {
    if (!asking) { setAsking(true); return; }
    clearLog(profileName);
    setLog([]);
    setAsking(false);
  };
  return (
    <details className="ex-help" onToggle={(e) => { if (e.currentTarget.open) { setLog(readLog(profileName)); setAsking(false); } }}>
      <summary>이 기기 재생 기록</summary>
      {log.length === 0 ? <p>아직 기록이 없어요. 이 기기에서 전시를 틀면 날짜별로 적혀요.</p> : (
        <ul className="ex-log">
          {log.map((d) => (
            <li key={d.day}>
              <b>{dayLabel(d.day)}</b>
              <span>{durationLabel(d.sec)} · 장면 {d.shown.toLocaleString('ko-KR')}번</span>
              {d.missed.length > 0 && <span className="ex-missed">뜨지 않은 사진 {d.missed.length}장: {d.missed.map((m) => m.title || `사진 ${m.id}`).join(', ')}</span>}
            </li>
          ))}
        </ul>
      )}
      <p style={{ marginTop: 10 }}>이 기기에만 남고 14일이 지나면 지워져요. 다른 기기의 기록은 여기서 볼 수 없어요.</p>
      {log.length > 0 && (
        <button type="button" className="ex-btn ex-copy ex-clear" onClick={clear} aria-live="polite">{asking ? '한 번 더 누르면 지워요' : '기록 지우기'}</button>
      )}
    </details>
  );
}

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
  .ex-help { font-size: 14px; line-height: 1.7; color: ${COLORS.darkTextSub}; word-break: keep-all; overflow-wrap: anywhere; }
  .ex-help summary { display: inline-block; padding: 12px 0; font-size: 15px; color: ${COLORS.darkText}; text-decoration: underline; text-underline-offset: 4px; cursor: pointer; list-style: none; }
  .ex-help summary::-webkit-details-marker { display: none; }
  .ex-help summary:focus-visible { outline: 3px solid ${COLORS.darkAccent}; outline-offset: 3px; }
  .ex-help ol { margin: 4px 0 0; padding-left: 1.4em; display: grid; gap: 8px; }
  .ex-help b { color: ${COLORS.darkText}; font-weight: 600; }
  .ex-log { list-style: none; margin: 4px 0 0; padding: 0; display: grid; font-variant-numeric: tabular-nums; }
  .ex-log li { display: grid; grid-template-columns: 8.5em 1fr; gap: 2px 12px; padding: 9px 0; border-top: 1px solid ${COLORS.darkBorder}; }
  .ex-log li:last-child { border-bottom: 1px solid ${COLORS.darkBorder}; }
  .ex-missed { grid-column: 1 / -1; overflow-wrap: anywhere; }
  .ex-clear { margin-top: 12px; height: 44px; padding: 0 16px; font-size: 14px; }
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
