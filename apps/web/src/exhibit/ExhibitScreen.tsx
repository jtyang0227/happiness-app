'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { COLORS } from '../constants/colors';
import { fetchPlaylist } from './fetchPlaylist';
import type { ExhibitFailure, ExhibitPlaylist } from './playlist';
import { exhibitPath, type ExhibitOptions } from './options';
import ExhibitSetup from './ExhibitSetup';
import ExhibitPlayer from './ExhibitPlayer';

const REFRESH_MS = 10 * 60 * 1000;
const RETRY_MS = 10 * 1000;

const NOTICE: Record<ExhibitFailure, string> = {
  private: '비공개 포트폴리오예요',
  notFound: '전시할 작가나 작업을 찾을 수 없어요',
  unavailable: '연결하고 있어요. 처음에는 1분쯤 걸릴 수 있어요',
};

/** 전시 모드 — 목록을 받아 두고 준비 화면과 전시 화면을 오간다. 전시 중에도 10분마다 목록을 새로 받아 작가가 바꾼 사진이 반영된다 */
export default function ExhibitScreen({ profileName, initial }: { profileName: string; initial: ExhibitOptions }) {
  const [options, setOptions] = useState(initial);
  const [playing, setPlaying] = useState(initial.start);
  const [playlist, setPlaylist] = useState<ExhibitPlaylist | null>(null);
  const [failure, setFailure] = useState<ExhibitFailure | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      const result = await fetchPlaylist(profileName, options.work);
      if (cancelled) return;
      if (result.ok === true) {
        setPlaylist(result.playlist);
        setFailure(null);
      } else {
        setFailure(result.reason);
        // 연결만 끊긴 거면 받아 둔 사진으로 계속 돈다. 비공개·삭제로 바뀐 거면 바로 내린다
        if (result.reason !== 'unavailable') setPlaylist(null);
      }
      timer = setTimeout(load, result.ok === false && result.reason === 'unavailable' ? RETRY_MS : REFRESH_MS);
    };
    load();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [profileName, options.work]);

  const start = () => {
    window.history.replaceState(window.history.state, '', exhibitPath(profileName, options).replace(/&start=1$/, ''));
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

  const hasPhotos = playlist !== null && playlist.photos.length > 0;
  return (
    <div ref={rootRef} style={{ minHeight: 'var(--app-vh)', background: COLORS.darkBg, color: COLORS.darkText }}>
      {playing && hasPhotos ? (
        <ExhibitPlayer photos={playlist.photos} sec={options.sec} fit={options.fit} caption={options.caption} onExit={stop} />
      ) : playlist && !playing ? (
        <ExhibitSetup profileName={profileName} playlist={playlist} options={options} onChange={setOptions} onStart={start} />
      ) : (
        <Notice text={playlist ? '아직 걸 사진이 없어요' : failure ? NOTICE[failure] : '사진을 가져오고 있어요'} />
      )}
    </div>
  );
}

function Notice({ text }: { text: string }) {
  return (
    <p role="status" style={{ minHeight: 'var(--app-vh)', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center', fontSize: 18, wordBreak: 'keep-all', color: COLORS.darkText }}>
      {text}
    </p>
  );
}
