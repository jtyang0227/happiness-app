'use client';
import * as React from 'react';
import { ArrowLeft, ArrowRight, Star, X } from 'lucide-react';
import type { EditableMedia } from '@/lib/queries/admin';
import { cn } from '@/lib/utils';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/avif';

export function MediaUploader({ value, onChange, error }: { value: EditableMedia[]; onChange: React.Dispatch<React.SetStateAction<EditableMedia[]>>; error?: string }) {
  const [busy, setBusy] = React.useState(0);
  const [err, setErr] = React.useState<string | null>(null);
  const [drag, setDrag] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  async function upload(files: FileList | File[]) {
    setErr(null);
    for (const f of Array.from(files).slice(0, 12)) {
      if (f.size > 15 * 1024 * 1024) { setErr(`${f.name}: 15MB 이하만 올릴 수 있습니다.`); continue; }
      setBusy((n) => n + 1);
      try {
        const fd = new FormData();
        fd.append('file', f);
        const res = await fetch('/api/admin/media', { method: 'POST', body: fd });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) { setErr(`${f.name}: ${j.error ?? '업로드 실패'}`); continue; }
        onChange((cur) => [...cur, { id: j.id, url: j.url, width: j.width, height: j.height, blur: j.blur, alt: '', isPrimary: cur.length === 0 }]);
      } catch {
        setErr(`${f.name}: 네트워크 오류`);
      } finally {
        setBusy((n) => n - 1);
      }
    }
  }

  const move = (i: number, d: -1 | 1) => {
    const n = [...value];
    const j = i + d;
    if (j < 0 || j >= n.length) return;
    [n[i], n[j]] = [n[j], n[i]];
    onChange(n);
  };
  const setPrimary = (i: number) => onChange(value.map((m, k) => ({ ...m, isPrimary: k === i })));
  const remove = (i: number) => {
    const n = value.filter((_, k) => k !== i);
    if (n.length && !n.some((m) => m.isPrimary)) n[0] = { ...n[0], isPrimary: true };
    onChange(n);
  };

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) upload(e.dataTransfer.files); }}
        className={cn('flex flex-col items-center justify-center gap-3 border border-dashed px-4 py-8 text-center', drag ? 'border-ink bg-paper' : 'border-line')}
      >
        <p className="font-kr text-sm text-body">이미지를 끌어다 놓거나</p>
        <button type="button" onClick={() => inputRef.current?.click()} className="h-9 border border-ink px-4 text-xs font-semibold tracking-[0.06em]">파일 고르기</button>
        <p className="meta">JPG · PNG · WebP · GIF · AVIF / 15MB 이하 / 긴 변 2400px WebP로 저장, 위치 정보(EXIF)는 지웁니다</p>
        <input ref={inputRef} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { if (e.target.files) upload(e.target.files); e.target.value = ''; }} />
        {busy ? <p className="meta" role="status">업로드 중… ({busy})</p> : null}
      </div>
      {err || error ? <p role="alert" className="mt-2 font-kr text-[13px] text-danger">{err ?? error}</p> : null}
      {value.length ? (
        <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {value.map((m, i) => (
            <li key={m.id} className={cn('border', m.isPrimary ? 'border-ink' : 'border-line')}>
              <div className="relative aspect-[4/3] bg-paper">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.url} alt="" className="h-full w-full object-contain" />
                {m.isPrimary ? <span className="absolute top-2 left-2 bg-ink px-2 py-0.5 font-mono text-[10px] text-ivory">PRIMARY</span> : null}
              </div>
              <div className="flex flex-col gap-2 p-2">
                <label className="sr-only" htmlFor={`alt-${m.id}`}>이미지 {i + 1} 대체 텍스트</label>
                <input
                  id={`alt-${m.id}`}
                  value={m.alt}
                  maxLength={300}
                  onChange={(e) => onChange(value.map((x) => (x.id === m.id ? { ...x, alt: e.target.value } : x)))}
                  placeholder="대체 텍스트(필수) — 이미지에 보이는 것을 한 문장으로"
                  aria-invalid={!m.alt}
                  className="h-9 w-full border border-line bg-paper px-2 font-kr text-[13px] outline-none focus:border-ink aria-[invalid=true]:border-danger/50"
                />
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setPrimary(i)} disabled={m.isPrimary} aria-label="대표 이미지로" title="대표 이미지로" className="grid h-8 w-8 place-items-center border border-line disabled:opacity-40"><Star size={14} aria-hidden /></button>
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="앞으로" className="grid h-8 w-8 place-items-center border border-line disabled:opacity-40"><ArrowLeft size={14} aria-hidden /></button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === value.length - 1} aria-label="뒤로" className="grid h-8 w-8 place-items-center border border-line disabled:opacity-40"><ArrowRight size={14} aria-hidden /></button>
                  <span className="meta ml-auto">{m.width && m.height ? `${m.width}×${m.height}` : ''}</span>
                  <button type="button" onClick={() => remove(i)} aria-label="이 이미지 빼기" title="빼기(미디어 라이브러리에는 남음)" className="grid h-8 w-8 place-items-center border border-line hover:border-danger hover:text-danger"><X size={14} aria-hidden /></button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
