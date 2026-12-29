import React, { useEffect, useRef, useState } from 'react';
import { COLORS } from '../../constants/colors';
import BottomSheet from '../common/BottomSheet';
import Button, { LoadingSpinner } from '../common/Button';
import { toast } from '../../utils/toast';
import { wall } from '../../utils/wallEngine';
import { forget, hungWords, MOST_MINE, toWallPhoto } from '../../utils/myWallPhotos';
import type { WallPhoto } from '../../utils/wallPhotos';

/** wait = 내 사진이 벽에 걸리기를 기다리는 중, roll = 찍는 중 */
export type FilmStep = 'wait' | 'roll' | null;
type Clip = { file: File; url: string };

type Props = {
  hung: WallPhoto[];
  film: FilmStep;
  /** 단추에 글자도 보이기(넓은 화면) */
  label: boolean;
  /** 벽의 가로÷세로 */
  ratio: () => number;
  onHang: (list: WallPhoto[]) => void;
  onFilm: (step: FilmStep) => void;
  /** 창이 벽을 덮었다 */
  onCover: (covered: boolean) => void;
};

/**
 * 내 사진 걸어 보기 — 고른 사진이 바로 벽의 작품이 되고, 그 모습을 영상으로 담아 간다 (DESIGN_PROMPT_first-screen-show.md).
 * 사진도 영상도 이 기기 안에만 있고 서버로 보내지 않는다. 엔진이 안 도는 기기에서는 사진만 건다.
 */
export default function WallMine({ hung, film, label, ratio, onHang, onFilm, onCover }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [clip, setClip] = useState<Clip | null>(null);
  const close = useRef<(() => void) | null>(null);
  const then = useRef<(() => void) | null>(null);
  const stop = useRef<AbortController | null>(null);
  const here = useRef(true);

  useEffect(() => { onCover(open || Boolean(clip)); }, [open, clip]);
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);
  // 화면을 떠나거나 다른 창으로 가면 벽도 멈추므로 찍기를 그만둔다
  useEffect(() => {
    here.current = true;
    const away = () => { if (document.hidden) stop.current?.abort(); };
    // 찍는 도중에 휴대폰을 눕히면 영상의 모양이 어긋난다
    const turned = () => { if (stop.current) { stop.current.abort(); toast('화면을 돌려서 영상 찍기를 멈췄어요. 다시 눌러 주세요.'); } };
    const turn = window.matchMedia?.('(orientation: portrait)');
    document.addEventListener('visibilitychange', away);
    turn?.addEventListener?.('change', turned);
    return () => {
      document.removeEventListener('visibilitychange', away);
      turn?.removeEventListener?.('change', turned);
      stop.current?.abort();
      onCover(false);
      here.current = false;
    };
  }, []);

  const shoot = async () => {
    const mine = hangs.current;
    const now = new AbortController();
    stop.current = now;
    onFilm('wait');
    try {
      const file = await wall.film(mine, () => onFilm('roll'), now.signal);
      setClip({ file, url: URL.createObjectURL(file) });
    } catch (e) {
      if (!now.signal.aborted) toast('영상을 만들지 못했어요. 잠시 뒤 다시 눌러 주세요.', { kind: 'error' });
    } finally {
      stop.current = null;
      onFilm(null);
    }
  };
  // 알림의 단추는 나중에 눌리므로 그때 걸려 있는 사진을 본다
  const hangs = useRef(hung);
  hangs.current = hung;

  const pick = async (list: FileList | null) => {
    const picked = list?.length || 0;
    const chosen = Array.from(list || []).slice(0, MOST_MINE);
    if (!chosen.length) return;
    setBusy(true);
    const good: WallPhoto[] = [];
    // 큰 사진 여러 장을 한꺼번에 펼치면 휴대폰 메모리가 모자랄 수 있어 한 장씩
    for (const file of chosen) {
      const photo = await toWallPhoto(file, ratio());
      if (photo) good.push(photo);
      if (!here.current) { forget(good); return; } // 다듬는 사이에 화면을 떠났다
    }
    setBusy(false);
    if (!good.length) {
      toast('이 사진은 열 수 없어요. JPG나 PNG 사진으로 골라 주세요.', { kind: 'error' });
      return;
    }
    const before = hangs.current.length;
    const all = [...good, ...hangs.current];
    onHang(all.slice(0, MOST_MINE));
    forget(all.slice(MOST_MINE));
    toast(hungWords(chosen.length, good.length, picked + before), {
      kind: 'success', duration: 6000, action: wall.canFilm() ? { label: '영상으로 저장', onClick: shoot } : undefined,
    });
  };

  const takeDown = () => { const list = hangs.current; onHang([]); forget(list); };
  /** 창을 닫은 다음에 한다 */
  const after = (what: () => void) => { then.current = what; close.current?.(); };
  const closed = () => { setOpen(false); setClip(null); then.current?.(); then.current = null; };

  const save = () => {
    const link = document.createElement('a');
    link.href = clip!.url;
    link.download = clip!.file.name;
    link.click();
  };
  const canShare = Boolean(clip && navigator.canShare?.({ files: [clip.file] }));
  const share = () => navigator.share({ files: [clip!.file] }).catch(() => { /* 고르지 않고 닫았다 */ });

  const name = film ? '영상 그만 찍기' : hung.length ? '내 사진' : '내 사진 걸어 보기';
  return (
    <>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={e => { pick(e.target.files); e.target.value = ''; }} />
      <button type="button" className={`xw-sound ${label && !film ? 'wide' : ''} ${hung.length ? 'on' : ''}`} disabled={busy} aria-label={name} title={name}
        onClick={() => { if (film) stop.current?.abort(); else if (hung.length) setOpen(true); else input.current?.click(); }}>
        {busy ? <LoadingSpinner size={20} /> : (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {film ? <><circle cx="12" cy="12" r="9" /><rect x="8.8" y="8.8" width="6.4" height="6.4" rx="1.2" fill="currentColor" /></> : (
              <>
                <path d="M20 12.5V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h7.5" />
                <path d="M3.5 17l4.6-4.8a1.6 1.6 0 0 1 2.3 0L16 18M13.8 15.8l1.5-1.5a1.6 1.6 0 0 1 2.2 0l2.4 2.3" />
                {hung.length ? <path d="M16.4 6.2l1.9 1.9 3.5-3.7" /> : <path d="M19 3v6M16 6h6" />}
              </>
            )}
          </svg>
        )}
        {label && !film && <span>내 사진</span>}
      </button>

      {open && (
        <BottomSheet title="내 사진" onClose={closed} closeRef={close}>
          <div style={{ padding: '6px 20px 20px' }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
              {hung.map(p => (
                <img key={p.src} src={p.src} alt="" style={{ flex: '0 1 64px', minWidth: 0, aspectRatio: '1', objectFit: 'cover', borderRadius: 10, background: COLORS.fill }} />
              ))}
            </div>
            <p style={{ margin: '0 0 18px', fontSize: 14, lineHeight: 1.6, color: COLORS.textSecondary }}>
              이 화면에만 걸리고 서버에 올리지 않아요. 해피니스를 닫으면 사라져요.
            </p>
            <div style={{ display: 'grid', gap: 8 }}>
              {wall.canFilm() && <Button size="lg" fullWidth onClick={() => after(shoot)}>영상으로 저장</Button>}
              <Button size="lg" fullWidth variant="secondary" onClick={() => { input.current?.click(); after(() => {}); }}>사진 더 걸기</Button>
              <Button size="lg" fullWidth variant="ghost" onClick={() => after(takeDown)}>내 사진 내리기</Button>
            </div>
          </div>
        </BottomSheet>
      )}

      {clip && (
        <BottomSheet title="영상이 준비됐어요" onClose={closed} closeRef={close} maxWidth={520}
          footer={(
            <div style={{ display: 'flex', gap: 8, padding: '12px 20px 20px' }}>
              {canShare && <Button size="lg" fullWidth onClick={share}>공유하기</Button>}
              <Button size="lg" fullWidth variant={canShare ? 'secondary' : 'primary'} onClick={save}>저장하기</Button>
            </div>
          )}>
          <div style={{ padding: '6px 20px 0' }}>
            <video src={clip.url} playsInline muted loop autoPlay controls style={{
              display: 'block', width: '100%', maxHeight: 'calc(var(--app-vh) * 0.56)', objectFit: 'contain', borderRadius: 12, background: COLORS.darkBg,
            }} />
            <p style={{ margin: '12px 0 0', fontSize: 14, lineHeight: 1.6, color: COLORS.textSecondary }}>
              이 기기에만 있어요. 저장하지 않고 닫으면 사라져요.
            </p>
          </div>
        </BottomSheet>
      )}
    </>
  );
}
