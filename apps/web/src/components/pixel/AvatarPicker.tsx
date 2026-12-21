import React from 'react';
import type { GalleryAvatar } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import AvatarPreview from './AvatarPreview';
import { AVATAR_COUNTS } from './galleryLogic';
import {
  COLOR_NAMES, FUR_COLORS, FUR_NAMES, HAIR_COLORS, HAIR_NAMES, KIND_NAMES, OUTFIT_COLORS, OUTFIT_COLOR_NAMES, OUTFIT_NAMES, SKIN_COLORS, SKIN_NAMES,
} from './pixelArt';

/** 캐릭터를 한 줄로 읽어 주는 이름 — "분홍 토끼", "단발, 후드" */
export function avatarLabel(a: GalleryAvatar) {
  return a.kind ? `${FUR_NAMES[a.fur] ?? ''} ${KIND_NAMES[a.kind] ?? '동물'}`.trim() : `${HAIR_NAMES[a.hair] ?? ''}, ${OUTFIT_NAMES[a.outfit] ?? ''}`;
}

function Swatch({ color, label, selected, onClick }: { color: string; label: string; selected: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} aria-pressed={selected} title={label} onClick={onClick}
      style={{
        width: 36, height: 36, borderRadius: 999, background: color, cursor: 'pointer', padding: 0,
        border: `1px solid ${COLORS.border}`, boxShadow: selected ? `0 0 0 2px ${COLORS.bg}, 0 0 0 4px ${COLORS.primary}` : 'none',
      }} />
  );
}

function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick}
      style={{
        minHeight: 36, padding: '0 14px', borderRadius: 999, fontSize: 14, fontWeight: selected ? 700 : 500, cursor: 'pointer', fontFamily: 'inherit',
        border: `1px solid ${selected ? COLORS.primary : COLORS.border}`, background: selected ? COLORS.primary : COLORS.surface, color: selected ? '#FFFFFF' : COLORS.text,
      }}>
      {children}
    </button>
  );
}

const sectionTitle: React.CSSProperties = { margin: '0 0 10px', fontSize: 14, fontWeight: 700, color: COLORS.text };
const row: React.CSSProperties = { display: 'flex', gap: 10, flexWrap: 'wrap' };

/**
 * 캐릭터 고르기 — 종류(사람 + 작은 동물 12종)를 먼저 고르고, 사람은 머리·피부·옷, 동물은 털 색·목도리 색을 고른다.
 * 꾸미기 화면(작가의 기본 캐릭터)과 관람 화면(방문객의 내 캐릭터)이 같이 쓴다.
 */
export default function AvatarPicker({ avatar, onChange }: { avatar: GalleryAvatar; onChange: (next: GalleryAvatar) => void }) {
  const set = (patch: Partial<GalleryAvatar>) => onChange({ ...avatar, ...patch });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <section>
        <h2 style={sectionTitle}>종류</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(68px, 1fr))', gap: 8 }}>
          {KIND_NAMES.slice(0, AVATAR_COUNTS.kind).map((n, i) => {
            const on = avatar.kind === i;
            return (
              <button key={n} type="button" aria-pressed={on} onClick={() => set({ kind: i })}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '8px 2px 6px', borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit',
                  border: `2px solid ${on ? COLORS.primary : 'transparent'}`, background: COLORS.fill, color: COLORS.text,
                }}>
                <AvatarPreview avatar={{ ...avatar, kind: i }} scale={3} />
                <span style={{ fontSize: 12, fontWeight: on ? 700 : 500 }}>{n}</span>
              </button>
            );
          })}
        </div>
      </section>
      {avatar.kind ? (
        <>
          <section>
            <h2 style={sectionTitle}>털 색</h2>
            <div style={row}>
              {FUR_COLORS.map((c, i) => <Swatch key={c} color={c} label={`털 색 ${FUR_NAMES[i]}`} selected={avatar.fur === i} onClick={() => set({ fur: i })} />)}
            </div>
          </section>
          <section>
            <h2 style={sectionTitle}>목도리 색</h2>
            <div style={row}>
              {OUTFIT_COLORS.map((c, i) => <Swatch key={c} color={c} label={`목도리 색 ${OUTFIT_COLOR_NAMES[i]}`} selected={avatar.outfitColor === i} onClick={() => set({ outfitColor: i })} />)}
            </div>
          </section>
        </>
      ) : (
        <>
          <section>
            <h2 style={sectionTitle}>머리</h2>
            <div style={{ ...row, gap: 8 }}>
              {HAIR_NAMES.slice(0, AVATAR_COUNTS.hair).map((n, i) => <Chip key={n} selected={avatar.hair === i} onClick={() => set({ hair: i })}>{n}</Chip>)}
            </div>
          </section>
          <section>
            <h2 style={sectionTitle}>머리색</h2>
            <div style={row}>
              {HAIR_COLORS.map((c, i) => <Swatch key={c} color={c} label={`머리색 ${COLOR_NAMES[i]}`} selected={avatar.hairColor === i} onClick={() => set({ hairColor: i })} />)}
            </div>
          </section>
          <section>
            <h2 style={sectionTitle}>피부</h2>
            <div style={row}>
              {SKIN_COLORS.map((c, i) => <Swatch key={c} color={c} label={SKIN_NAMES[i]} selected={avatar.skin === i} onClick={() => set({ skin: i })} />)}
            </div>
          </section>
          <section>
            <h2 style={sectionTitle}>옷</h2>
            <div style={{ ...row, gap: 8 }}>
              {OUTFIT_NAMES.slice(0, AVATAR_COUNTS.outfit).map((n, i) => <Chip key={n} selected={avatar.outfit === i} onClick={() => set({ outfit: i })}>{n}</Chip>)}
            </div>
          </section>
          <section>
            <h2 style={sectionTitle}>옷 색</h2>
            <div style={row}>
              {OUTFIT_COLORS.map((c, i) => <Swatch key={c} color={c} label={`옷 색 ${OUTFIT_COLOR_NAMES[i]}`} selected={avatar.outfitColor === i} onClick={() => set({ outfitColor: i })} />)}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
