'use client';

import { memo, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { PLACES, SEOUL, compass, hhmm, kstToUtc, utcToKst, type Place } from '@exhibit/sky';
import { Choice, Placard, RoomFrame, TextButton, cx, loopPhase, useNow, useReducedMotion, type PlacardText } from '@exhibit/ui';
import { PHASE_LABELS, dayCurve, eventsOf, inkOn, lightColor, nextEvent, readSun, shiftDate, yearOfDays, type LightEvent, type Reading } from './reading';

/** 하루를 돌려 보는 데 걸리는 시간 */
const SWEEP_MS = 96_000;
type Mode = 'now' | 'sweep';

const PLACARD: PlacardText = {
  title: '빛의 시간표',
  year: '2026',
  medium: '해의 자리 계산, 글자, 선. 하루',
  body: [
    '화면 아홉 개가 해 하나를 읽는다. 어떤 화면은 높이만, 어떤 화면은 그림자만, 어떤 화면은 다음 빛까지 남은 시간만 안다.',
    '모든 값은 고른 곳의 해 위치를 그 자리에서 계산한 것이다. 시계에 맞춰 움직이므로 화면 여러 대를 나란히 두어도 같은 박자로 간다.',
  ],
};

/** 화면 하나. 크기는 제 칸 너비를 기준으로 잡는다(@container) */
function Panel({ label, className, style, children }: { label: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <section aria-label={label} className={cx('@container relative flex min-h-44 flex-col justify-between overflow-hidden bg-ink p-4 md:min-h-0 md:p-5', className)} style={style}>
      <h2 className="text-sm opacity-75">{label}</h2>
      {children}
    </section>
  );
}

const BIG = 'font-mono text-[clamp(2rem,22cqw,6.5rem)] leading-none font-light tracking-tighter tabular-nums';

function Clock({ r, live }: { r: Reading; live: boolean }) {
  return (
    <Panel label="시각">
      <p className={BIG}>
        {hhmm(r.minutes)}
        {live && <span className="ml-[2cqw] text-[0.35em] text-paper/70">{String(r.seconds).padStart(2, '0')}</span>}
      </p>
    </Panel>
  );
}

function Altitude({ r }: { r: Reading }) {
  return (
    <Panel label="해 높이">
      <p className={BIG}>{r.altitude.toFixed(1).replace('-', '−')}<span className="text-[0.4em]">°</span></p>
      {/* 가운데 선이 지평선, 움직이는 선이 해 */}
      <div aria-hidden className="absolute inset-y-0 right-4 w-8 md:right-5">
        <span className="absolute inset-x-0 top-1/2 h-px bg-paper/40" />
        <span className="absolute inset-x-0 h-0.5 bg-signal" style={{ top: `${50 - r.altitude / 1.9}%` }} />
      </div>
    </Panel>
  );
}

const TAPE = Array.from({ length: 49 }, (_, i) => (i * 22.5) % 360);

function Azimuth({ r }: { r: Reading }) {
  return (
    <Panel label="해가 있는 쪽">
      {/* 방위 줄자: 한 칸 22.5도, 가운데 선이 해가 있는 쪽 */}
      <div aria-hidden className="absolute inset-x-0 top-1/2 h-10 -translate-y-1/2">
        <div className="absolute left-1/2 flex" style={{ transform: `translateX(${-((r.azimuth + 360) / 22.5 + 0.5) * 4}rem)` }}>
          {TAPE.map((deg, i) => (
            <span key={i} className={cx('relative w-16 shrink-0 pt-3 text-center text-xs before:absolute before:top-0 before:left-1/2 before:w-px', deg % 90 === 0 ? 'text-paper before:h-2.5 before:bg-paper' : 'text-paper/65 before:h-1.5 before:bg-paper/40')}>
              {deg % 45 === 0 ? compass(deg) : ''}
            </span>
          ))}
        </div>
        <span className="absolute top-0 left-1/2 h-10 w-0.5 -translate-x-1/2 bg-signal" />
      </div>
      <p className="flex items-baseline justify-between text-2xl">{compass(r.azimuth)}<span className="font-mono text-sm text-paper/70 tabular-nums">{Math.round(r.azimuth) % 360}°</span></p>
    </Panel>
  );
}

function Shadow({ r }: { r: Reading }) {
  const west = r.azimuth < 180; // 해가 동쪽이면 그림자는 서쪽(왼쪽)으로 눕는다
  return (
    <Panel label="그림자">
      <div aria-hidden className="absolute inset-x-0 top-1/2 flex h-12 -translate-y-full items-end">
        <span className="absolute bottom-0 h-px w-full bg-line" />
        <span className={cx('absolute left-1/2 h-12 w-0.5 -translate-x-1/2 transition-colors duration-700', r.shadow === null ? 'bg-paper/25' : 'bg-paper')} />
        {r.shadow !== null && (
          <span className={cx('absolute bottom-0 h-1 bg-signal', west ? 'right-1/2' : 'left-1/2')} style={{ width: `min(50%, ${r.shadow * 3}rem)` }} />
        )}
      </div>
      <p className="text-2xl break-keep">{r.shadow === null ? '없음' : <>키의 <span className="font-mono tabular-nums">{r.shadow > 20 ? '20' : r.shadow.toFixed(1)}</span>배{r.shadow > 20 && ' 넘게'}</>}</p>
    </Panel>
  );
}

const Bars = memo(function Bars({ curve, current }: { curve: readonly number[]; current: number }) {
  return (
    <div aria-hidden className="absolute inset-x-4 top-12 bottom-4 flex items-stretch gap-px md:inset-x-5 md:bottom-5">
      {curve.map((alt, i) => (
        <span key={i} className="relative flex-1">
          <span
            className={cx('absolute inset-x-0', i === current ? 'bg-signal' : alt > 0 ? 'bg-paper' : 'bg-paper/25')}
            style={alt > 0 ? { bottom: '50%', height: `${(alt / 90) * 50}%` } : { top: '50%', height: `${(-alt / 90) * 50}%` }}
          />
        </span>
      ))}
    </div>
  );
});

function DayCurve({ r, curve }: { r: Reading; curve: readonly number[] }) {
  return <Panel label="하루" className="col-span-2 md:col-span-1"><Bars curve={curve} current={Math.floor(r.minutes / 15)} /></Panel>;
}

function Until({ next }: { next: { event: LightEvent; seconds: number } | null }) {
  if (!next) return <Panel label="다음 빛" className="col-span-2 md:col-span-1"><p>오늘은 없음</p></Panel>;
  const minutes = Math.ceil(next.seconds / 60);
  return (
    <Panel label={`${next.event.label}까지`} className="col-span-2 md:col-span-1">
      <p className={BIG}>{hhmm(minutes)}</p>
    </Panel>
  );
}

function Timetable({ events, minute }: { events: readonly LightEvent[]; minute: number }) {
  const next = events.find((e) => e.minute > minute);
  return (
    <Panel label="시간표" className="col-span-2 md:col-span-1">
      <ul className="mt-2 text-sm">
        {events.map((e) => (
          <li key={e.key} className={cx('flex justify-between border-t border-line py-1 leading-5 md:py-px [@media(min-height:900px)]:md:py-1 transition-colors duration-500', e === next ? 'text-signal' : e.minute <= minute ? 'text-paper/60' : 'text-paper')}>
            {e.label}<span className="font-mono tabular-nums">{hhmm(e.minute)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const Year = memo(function Year({ hours, today }: { hours: readonly number[]; today: number }) {
  const h = hours[today] ?? 0;
  return (
    <Panel label="올해의 낮" className="col-span-2 md:col-span-1">
      <div aria-hidden className="absolute inset-x-4 top-12 bottom-16 flex items-end md:inset-x-5">
        {hours.map((v, i) => (
          <span key={i} className={cx('flex-1', i === today ? 'min-w-0.5 bg-signal' : i < today ? 'bg-paper/70' : 'bg-paper/30')} style={{ height: i === today ? '100%' : `${((v - 8) / 8) * 100}%` }} />
        ))}
      </div>
      <p className="text-lg">오늘 낮 <span className="font-mono tabular-nums">{Math.floor(h)}</span>시간 <span className="font-mono tabular-nums">{Math.round((h % 1) * 60)}</span>분</p>
    </Panel>
  );
});

function Light({ r }: { r: Reading }) {
  const rgb = lightColor(r.altitude);
  return (
    <Panel label="지금의 빛" className={cx('col-span-2 md:col-span-1 [&_h2]:opacity-100', inkOn(rgb) === 'black' ? 'text-black' : 'text-white')} style={{ backgroundColor: `rgb(${rgb.join(' ')})` }}>
      <p className="font-serif text-[clamp(1.75rem,14cqw,4rem)] leading-none">{PHASE_LABELS[r.phase]}</p>
    </Panel>
  );
}

export function LightTable({ exit }: { exit: ReactNode }) {
  const [mode, setMode] = useState<Mode>('now');
  const [place, setPlace] = useState<Place>(SEOUL);
  const [about, setAbout] = useState(false);
  const reduced = useReducedMotion();
  // 하루를 돌릴 때는 1초에 20번, 움직임 줄이기면 1초에 한 번만 넘긴다
  const now = useNow(mode === 'sweep' && !reduced ? 50 : 1000);

  const today = now === null ? null : utcToKst(now).dateKey;
  const day = useMemo(() => today && {
    events: eventsOf(today, place), tomorrow: eventsOf(shiftDate(today, 1), place), curve: dayCurve(today, place), year: yearOfDays(today, place),
  }, [today, place]);

  let table: ReactNode = null;
  if (now !== null && today && day) {
    const utc = mode === 'now' ? now : kstToUtc(today, loopPhase(now, SWEEP_MS) * 1440);
    const r = readSun(utc, place);
    table = (
      <>
        <Clock r={r} live={mode === 'now'} />
        <Altitude r={r} />
        <Azimuth r={r} />
        <Shadow r={r} />
        <DayCurve r={r} curve={day.curve} />
        <Until next={nextEvent(day.events, day.tomorrow, r.minutes * 60 + r.seconds)} />
        <Timetable events={day.events} minute={r.minutes} />
        <Year hours={day.year.hours} today={day.year.today} />
        <Light r={r} />
      </>
    );
  }

  return (
    <RoomFrame
      header={<>{exit}<TextButton aria-expanded={about} onClick={() => setAbout(!about)}>{about ? '설명 닫기' : '작품 설명'}</TextButton></>}
      controls={
        <>
          <Choice label="보는 때" value={mode} options={[{ value: 'now', label: '지금' }, { value: 'sweep', label: '하루 돌려 보기' }]} onChange={setMode} />
          <label className="ml-auto flex min-h-11 items-center gap-2 px-3 text-sm text-paper/75">
            보는 곳
            <select
              value={place.key}
              onChange={(e) => setPlace(PLACES.find((p) => p.key === e.target.value) ?? SEOUL)}
              className="min-h-11 cursor-pointer border-0 bg-ink text-base text-paper focus-visible:outline-2 focus-visible:outline-signal md:text-sm"
            >
              {PLACES.map((p) => <option key={p.key}>{p.key}</option>)}
            </select>
          </label>
        </>
      }
    >
      {/* 칸 사이 1px 틈으로 바탕 선이 비친다 */}
      <div className="grid flex-1 grid-cols-2 gap-px border-y border-line bg-line md:grid-cols-3 md:grid-rows-3">{table}</div>
      {about && (
        <div className="absolute inset-0 overflow-y-auto bg-ink/95 px-5 py-6 md:px-8">
          <Placard text={PLACARD} />
        </div>
      )}
    </RoomFrame>
  );
}
