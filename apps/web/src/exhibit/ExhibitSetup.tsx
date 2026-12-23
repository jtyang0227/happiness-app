'use client';

import { useState, type ReactNode } from 'react';
import { COLORS } from '../constants/colors';
import type { ExhibitPlaylist } from './playlist';
import { exhibitPath, SECONDS, type ExhibitOptions } from './options';

interface Props {
  profileName: string;
  playlist: ExhibitPlaylist;
  options: ExhibitOptions;
  onChange: (next: ExhibitOptions) => void;
  onStart: () => void;
}

/** 준비 화면 — 무엇을, 몇 초씩, 어떻게 걸지 고르고 시작한다 */
export default function ExhibitSetup({ profileName, playlist, options, onChange, onStart }: Props) {
  const [copied, setCopied] = useState<'done' | 'failed' | null>(null);
  const set = (patch: Partial<ExhibitOptions>) => { setCopied(null); onChange({ ...options, ...patch }); };
  const path = exhibitPath(profileName, options);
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

        <form onSubmit={(e) => { e.preventDefault(); onStart(); }} style={{ display: 'grid', gap: 22, alignContent: 'start' }}>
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
          <Choice legend="사진 맞춤" name="fit" value={options.fit} onPick={(v) => set({ fit: v === 'cover' ? 'cover' : 'contain' })}
            items={[['contain', '전부 보이게'], ['cover', '화면 채우기']]} />
          <Choice legend="사진 제목" name="caption" value={options.caption ? '1' : '0'} onPick={(v) => set({ caption: v === '1' })}
            items={[['0', '숨기기'], ['1', '보이기']]} />

          <div style={{ display: 'grid', gap: 10, marginTop: 6 }}>
            <button type="submit" autoFocus disabled={empty} className="ex-btn ex-start">{empty ? '걸 사진이 없어요' : '전시 시작'}</button>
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
