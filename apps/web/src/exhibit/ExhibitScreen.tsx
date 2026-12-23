'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { COLORS } from '../constants/colors';
import { registerServiceWorker } from '../utils/pwa';
import { serverNow, syncClock } from './clock';
import { fetchPlaylist } from './fetchPlaylist';
import { toHangs } from './frames';
import type { ExhibitFailure, ExhibitPlaylist } from './playlist';
import { exhibitPath, type ExhibitOptions } from './options';
import { showAt, type Show, type Slot } from './plan';
import { clearSaved, savedPlaylist, saveExhibit, type SaveProgress } from './store';
import ExhibitSetup from './ExhibitSetup';
import ExhibitPlayer, { ExhibitRest } from './ExhibitPlayer';

const REFRESH_MS = 10 * 60 * 1000;
const RETRY_MS = 10 * 1000;

const NOTICE: Record<ExhibitFailure, string> = {
  private: '비공개 포트폴리오예요',
  notFound: '전시할 작가나 작업을 찾을 수 없어요',
  unavailable: '연결하고 있어요. 처음에는 1분쯤 걸릴 수 있어요',
};

type Lists = Map<Show, ExhibitPlaylist>;

/** 전시 모드 — 목록을 받아 두고 준비 화면과 전시 화면을 오간다. 전시 중에도 10분마다 목록을 새로 받아 작가가 바꾼 사진이 반영된다 */
export default function ExhibitScreen({ profileName, initial }: { profileName: string; initial: ExhibitOptions }) {
  const [options, setOptions] = useState(initial);
  const [playing, setPlaying] = useState(initial.start);
  const [lists, setLists] = useState<Lists>(new Map());
  const [failure, setFailure] = useState<ExhibitFailure | null>(null);
  const [progress, setProgress] = useState<SaveProgress | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // '걸 사진' — 고른 작업들(차례대로), 없으면 모든 사진
  const base: Show[] = options.works.length > 0 ? options.works : ['all'];
  const baseKey = base.join('.');
  const slot = useSlotNow(options.plan, playing);
  const path = exhibitPath(profileName, options);
  // 준비 화면에서는 고른 것만, 전시 중에는 시간표에 나오는 것까지 미리 받는다. '걸 사진'이 늘 앞에 온다
  const needed = playing ? [...new Set([...base, ...options.plan.map((s) => s.show)])].filter((s) => s !== 'off').join('.') : baseKey;
  const baseCount = base.length;

  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const shows = needed.split('.').map((s): Show => (s === 'all' ? s : Number(s)));

    const load = async () => {
      if (playing) void syncClock();
      const results = await Promise.all(shows.map((s) => fetchPlaylist(profileName, s === 'all' ? null : Number(s))));
      if (abort.signal.aborted) return;
      const failures = results.map((r) => (r.ok === false ? r.reason : null));
      // 고른 작업 중 일부만 지워졌으면 나머지를 걸고, 전부 없을 때만 '찾을 수 없어요'
      const baseFailures = failures.slice(0, baseCount);
      const gone = baseFailures.every((f) => f === 'notFound');
      const fresh: Lists = new Map();
      results.forEach((r, i) => { if (r.ok === true) fresh.set(shows[i], r.playlist); });
      setFailure(failures.includes('private') ? 'private' : gone ? 'notFound' : baseFailures.find((f) => f !== null && f !== 'notFound') ?? null);
      if (failures.includes('private') || gone) {
        // 비공개·삭제로 바뀐 거면 바로 내리고 저장한 것도 지운다
        setLists(new Map());
        void clearSaved(profileName);
      } else {
        // 연결만 끊긴 거면 받아 둔 사진으로 계속 돈다. 작업 하나가 지워졌으면 그것만 뺀다
        setLists((prev) => {
          const next = new Map([...prev, ...fresh]);
          shows.forEach((s, i) => { if (failures[i] === 'notFound') next.delete(s); });
          return next;
        });
        if (playing && !failures.includes('unavailable')) {
          saveExhibit(profileName, path, fresh, (p) => { if (!abort.signal.aborted) setProgress(p); }, abort.signal).catch(() => undefined);
        }
      }
      timer = setTimeout(load, failures.includes('unavailable') ? RETRY_MS : REFRESH_MS);
    };

    const begin = async () => {
      if (playing) {
        registerServiceWorker();
        // 지난번에 저장한 전시가 있으면 연결을 기다리지 않고 그것부터 튼다
        const saved = await Promise.all(shows.map((s) => savedPlaylist(profileName, s)));
        if (abort.signal.aborted) return;
        setLists((prev) => {
          const next = new Map(prev);
          saved.forEach((list, i) => { if (list && !next.has(shows[i])) next.set(shows[i], list); });
          return next;
        });
      }
      await load();
    };
    void begin();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [profileName, needed, baseCount, playing, path]);

  const start = () => {
    window.history.replaceState(window.history.state, '', path.replace(/&start=1$/, ''));
    setPlaying(true);
    rootRef.current?.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => undefined);   // 전체 화면이 없는 기기(아이폰)는 그대로
  };
  const stop = useCallback(() => {
    setPlaying(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
  }, []);

  // 브라우저가 Esc를 먼저 가져가 전체 화면만 풀리는 경우 — 전시도 함께 끝낸다
  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) setPlaying(false); };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // 목록이 그대로면 묶음도 그대로 — 재생 화면이 장면을 다시 만들지 않는다
  const { baseLists, baseHangs, slotHangs } = useMemo(() => {
    const listsOf = (shows: string[]) => shows.flatMap((s) => lists.get(s === 'all' ? s : Number(s)) ?? []);
    const mine = listsOf(baseKey.split('.'));
    return { baseLists: mine, baseHangs: toHangs(mine), slotHangs: slot === null || slot === 'off' ? [] : toHangs(listsOf([String(slot)])) };
  }, [lists, baseKey, slot]);
  const hangs = slotHangs.length > 0 ? slotHangs : baseHangs;           // 시간표의 작업이 비었으면 '걸 사진'으로
  const shown = slotHangs.length > 0 ? String(slot) : baseKey;
  const setupList = baseLists[0] ?? lists.values().next().value;        // 걸 사진을 바꾸는 동안에는 앞 목록을 그대로 보인다
  const known = playing ? (slotHangs.length > 0 || baseLists.length > 0) : setupList !== undefined;
  const artist = (slotHangs.length > 0 ? lists.get(slot as Show) : baseLists[0])?.artist ?? '';
  // 작업 하나를 걸었으면 그 작업 페이지, 여럿이거나 전체면 작가 페이지
  const qrLink = options.qr ? `/portfolio/${encodeURIComponent(profileName)}${hangs.length === 1 && hangs[0].key !== 'all' ? `/work/${hangs[0].key}` : ''}` : null;
  return (
    <div ref={rootRef} style={{ minHeight: 'var(--app-vh)', background: COLORS.darkBg, color: COLORS.darkText }}>
      {playing && known && slot === 'off' ? (
        <ExhibitRest onExit={stop} />
      ) : playing && hangs.length > 0 ? (
        <ExhibitPlayer profileName={profileName} hangs={hangs} listKey={shown} sec={options.sec} fit={options.fit} caption={options.caption}
          artist={artist}
          shuffle={options.shuffle} move={options.move} pair={options.pair} intro={options.intro} wall={options.wall} qrLink={qrLink} sync={options.sync} progress={progress} onExit={stop} />
      ) : setupList && !playing ? (
        <ExhibitSetup path={path} playlist={setupList} hangs={baseHangs.length > 0 ? baseHangs : toHangs([setupList])}
          options={options} onChange={setOptions} onStart={start} />
      ) : (
        <Notice text={known ? '아직 걸 사진이 없어요' : failure ? NOTICE[failure] : '사진을 가져오고 있어요'} />
      )}
    </div>
  );
}

/** 시간표에서 지금 걸리는 줄. 맞는 줄이 없으면(= '걸 사진' 차례) null */
function useSlotNow(plan: Slot[], playing: boolean): Show | null {
  const [, setTick] = useState<Show | null>(null);
  const now = () => showAt(plan, null, new Date(serverNow()));
  useEffect(() => {
    if (!playing || plan.length === 0) return undefined;
    const t = setInterval(() => setTick(showAt(plan, null, new Date(serverNow()))), 1000);
    return () => clearInterval(t);
  }, [plan, playing]);
  return playing && plan.length > 0 ? now() : null;
}

function Notice({ text }: { text: string }) {
  return (
    <p role="status" style={{ minHeight: 'var(--app-vh)', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center', fontSize: 18, wordBreak: 'keep-all', color: COLORS.darkText }}>
      {text}
    </p>
  );
}
