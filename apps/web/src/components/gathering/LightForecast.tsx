import React, { useMemo, useState } from 'react';
import { COLORS, MOOD_COLORS } from '../../constants/colors';
import { MoodSwatch } from '../photo/MoodTag';
import { phaseMood } from '../../utils/gyeolRead';
import {
  compass, hhmm, latLngOf, lightChips, lightPhase, shadowRatio, splitWallClock, sunAt, sunDay,
} from '../../utils/sunlight';

/**
 * 빛 예보 (시안 G, DESIGN_PROMPT_light-forecast-color-hunt.md) — 출사 날짜·지역으로 해의 위치를 계산해
 * 시각을 눌러 보며 "몇 시에 어떤 빛인지"를 미리 본다. 장소에서 시·도를 못 찾으면 그리지 않는다.
 * 결 P1 E1(2026-12-05): 시각 칩마다 그 빛에서 잘 나오는 결(해 높이로 정한 추정값)을 함께 보여 준다.
 */
// 빛 상태를 보여 주는 하늘 색 — 브랜드 색이 아니라 빛의 상태(밤·골든아워)를 나타내는 값이라 여기서만 쓴다
const SKY = { night: '#161616', warm: '#F3EDE6', day: COLORS.fill };
const W = 358;
const H = 190;
const HORIZON = 140;
const xOf = (az: number) => 16 + Math.max(0, Math.min(1, (az - 45) / 270)) * (W - 32);
const yOf = (alt: number) => HORIZON - Math.max(-15, Math.min(70, alt)) * 1.8;

export default function LightForecast({ gathering }: { gathering: any }) {
  const place = latLngOf(gathering?.location);
  const start = splitWallClock(gathering?.startDateTime);
  const endRaw = splitWallClock(gathering?.endDateTime);
  const data = useMemo(() => {
    if (!place || !start) return null;
    const day = sunDay(start.dateKey, place.lat, place.lng);
    const endMin = endRaw && endRaw.dateKey === start.dateKey ? endRaw.minutes : 1439;
    const chips = lightChips(start.minutes, endMin, day).map((c) => {
      const alt = sunAt(start.dateKey, c.minutes, place.lat, place.lng).altitude;
      return { ...c, mood: phaseMood(lightPhase(alt, c.minutes < day.noon).key) };
    });
    const path: string[] = [];
    for (let m = 0; m <= 1440; m += 10) {
      const p = sunAt(start.dateKey, m, place.lat, place.lng);
      if (p.altitude > -12) path.push(`${path.length ? 'L' : 'M'}${xOf(p.azimuth).toFixed(1)} ${yOf(p.altitude).toFixed(1)}`);
    }
    return { day, chips, path: path.join(' ') };
  }, [place?.lat, place?.lng, start?.dateKey, start?.minutes, endRaw?.dateKey, endRaw?.minutes]);
  const firstEvent = data ? Math.max(0, data.chips.findIndex((c) => c.event)) : 0;
  const [pick, setPick] = useState<number | null>(null);
  if (!place || !start || !data || data.chips.length === 0) return null;

  const idx = pick ?? firstEvent;
  const chip = data.chips[Math.min(idx, data.chips.length - 1)];
  const sun = sunAt(start.dateKey, chip.minutes, place.lat, place.lng);
  const phase = lightPhase(sun.altitude, chip.minutes < data.day.noon);
  const ratio = shadowRatio(sun.altitude);
  const mood = phaseMood(phase.key);
  const moodMeta: any = mood ? (MOOD_COLORS as any)[mood] : null;
  const sky = phase.dark ? SKY.night : phase.warm ? SKY.warm : SKY.day;
  const ink = phase.dark ? '#FFFFFF' : COLORS.text;
  const ground = phase.dark ? '#000000' : COLORS.primaryTonal;
  const { day } = data;
  const golden = [
    day.sunrise != null && day.morningGoldenEnd != null ? `아침 ${hhmm(day.sunrise)}~${hhmm(day.morningGoldenEnd)}` : null,
    day.eveningGoldenStart != null && day.sunset != null ? `저녁 ${hhmm(day.eveningGoldenStart)}~${hhmm(day.sunset)}` : null,
  ].filter(Boolean).join(' · ');

  return (
    <section aria-labelledby="light-forecast-title" style={{ marginBottom: 20, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 16, background: COLORS.surface }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <h2 id="light-forecast-title" style={{ margin: 0, fontSize: 16, fontWeight: 800, color: COLORS.text }}>빛 예보</h2>
        <span style={{ fontSize: 12, color: COLORS.textSecondary }}>{place.region} 기준 · 골든아워 {golden || '없음'}</span>
      </div>

      <div style={{
        position: 'relative', marginTop: 12, borderRadius: 12, overflow: 'hidden',
        // 넓은 화면에서는 그림을 460px로 두고 양옆은 같은 하늘·땅으로 채운다
        background: `linear-gradient(to bottom, ${sky} 0 ${(HORIZON / H) * 100}%, ${ground} ${(HORIZON / H) * 100}% 100%)`,
      }}>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${chip.label} 해 높이 ${Math.round(sun.altitude)}도, ${compass(sun.azimuth)}쪽`} style={{ display: 'block', maxWidth: 460, margin: '0 auto', overflow: 'visible' }}>
          <rect x={-400} y={0} width={W + 800} height={HORIZON} fill={sky} />
          <path d={data.path} fill="none" stroke={phase.dark ? '#555555' : '#BDBDBD'} strokeWidth={1.5} strokeDasharray="4 6" />
          <rect x={-400} y={HORIZON} width={W + 800} height={H - HORIZON} fill={ground} />
          <line x1={-400} y1={HORIZON} x2={W + 400} y2={HORIZON} stroke={ink} strokeWidth={1.5} />
          <text x={16} y={H - 10} fontSize={11} fill={phase.dark ? '#A0A0A0' : COLORS.textSecondary}>동</text>
          <text x={W / 2} y={H - 10} fontSize={11} textAnchor="middle" fill={phase.dark ? '#A0A0A0' : COLORS.textSecondary}>남</text>
          <text x={W - 16} y={H - 10} fontSize={11} textAnchor="end" fill={phase.dark ? '#A0A0A0' : COLORS.textSecondary}>서</text>
          <g style={{ transform: `translate(${xOf(sun.azimuth)}px, ${yOf(sun.altitude)}px)`, transition: 'transform .45s cubic-bezier(.3,1,.4,1)' }} className="lf-sun">
            <circle r={12} fill={sun.altitude < -1.5 ? 'none' : phase.warm ? COLORS.text : '#FFFFFF'} stroke={ink} strokeWidth={1.5} />
          </g>
        </svg>
        <div style={{ position: 'absolute', left: 12, top: 10, fontSize: 12, fontWeight: 700, color: ink }}>{phase.title}</div>
        <div style={{ position: 'absolute', right: 12, top: 10, fontSize: 12, fontWeight: 700, color: ink }}>{chip.label}</div>
      </div>
      <style>{'@media (prefers-reduced-motion: reduce){.lf-sun{transition:none!important}}'}</style>

      <div role="group" aria-label="시각 고르기" style={{ marginTop: 12, display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
        {data.chips.map((c, i) => {
          const on = c === chip;
          return (
            <button key={`${c.minutes}-${c.event ?? ''}`} type="button" aria-pressed={on} onClick={() => setPick(i)} style={{
              flex: '0 0 auto', minHeight: 40, padding: '0 12px', borderRadius: 999, cursor: 'pointer',
              border: `1.5px solid ${COLORS.primary}`, background: on ? COLORS.primary : COLORS.surface,
              color: on ? '#FFFFFF' : COLORS.text, fontSize: 12, fontWeight: 700, lineHeight: 1.2,
            }}>
              {c.label}{c.event ? <span style={{ display: 'block', fontSize: 10, fontWeight: 600, opacity: 0.8 }}>{c.event}</span> : null}
              {c.mood && (MOOD_COLORS as any)[c.mood] ? (
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 2, fontSize: 10, fontWeight: 600, opacity: 0.85 }}>
                  <MoodSwatch color={(MOOD_COLORS as any)[c.mood].dot} size={7} tone={on ? 'dark' : 'light'} />{(MOOD_COLORS as any)[c.mood].label}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div style={{ marginTop: 12, padding: 14, borderRadius: 12, background: COLORS.fill }}>
        {moodMeta && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, fontSize: 13, fontWeight: 700, color: COLORS.text }}>
            <MoodSwatch color={moodMeta.dot} size={10} />
            <span>잘 나오는 결 · {moodMeta.label}</span>
          </div>
        )}
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: COLORS.text }}>{phase.tip}</p>
        <div style={{ marginTop: 8, display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12, fontWeight: 700, color: COLORS.textSecondary }}>
          <span>해 방향 {sun.altitude < -6 ? '지평선 아래' : `${compass(sun.azimuth)} ${Math.round(sun.azimuth)}°`}</span>
          <span>해 높이 {Math.round(sun.altitude)}°</span>
          <span>그림자 {ratio == null ? '없음' : `키의 ${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)}배`}</span>
        </div>
      </div>
      <p style={{ margin: '8px 0 0', fontSize: 11, color: COLORS.textMuted }}>날짜와 지역으로 계산한 값이에요. 결은 빛만 보고 짐작한 거라 실제 사진과 다를 수 있고, 구름·건물 그림자는 알 수 없어요.</p>
    </section>
  );
}
