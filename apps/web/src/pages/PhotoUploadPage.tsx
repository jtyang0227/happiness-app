import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../constants/colors';
import { useUpload } from '../contexts/UploadContext';
import { MAX_FILES } from '../utils/quickUpload';

/**
 * /photo/new — 사진 올리기 v2 (PLANNING_easy-photo-upload-v2.md, 시안 A "고르면 끝").
 * 헤더·하단의 ＋는 이 화면을 거치지 않고 바로 사진첩을 연다. 이 화면은 북마크·빈 화면 링크로 들어왔을 때만 쓰인다
 * (브라우저는 누르지 않은 채로 사진첩을 열 수 없어서 큰 버튼 하나를 둔다). 올리기·진행·완료는 전역 알림(UploadTray)이 맡는다.
 */
const CSS = `
  .pu2-drop { transition: border-color 0.15s, background 0.15s, transform 0.1s; }
  .pu2-drop:hover { border-color: ${COLORS.text}; }
  .pu2-drop:active { transform: scale(0.99); }
  .pu2-drop:focus-visible, .pu2-link:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
  .pu2-link:hover { color: ${COLORS.text}; text-decoration: underline; }
`;

export default function PhotoUploadPage() {
  const u = useUpload();
  const [dragging, setDragging] = useState(false);

  // 붙여넣기(Ctrl/⌘+V) — 입력란 안에서 글자를 붙여넣는 건 방해하지 않는다
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files || []).filter(f => f.type.startsWith('image/'));
      if (files.length === 0) return;
      e.preventDefault();
      u.addFiles(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [u.addFiles]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ maxWidth: 560, margin: '0 auto', padding: '32px 16px 0', boxSizing: 'border-box' }}>
      <style>{CSS}</style>
      <h1 style={{ fontSize: 24, fontWeight: 700, color: COLORS.text, margin: '0 0 6px' }}>사진 올리기</h1>
      <p style={{ fontSize: 15, color: COLORS.textSecondary, margin: '0 0 20px', lineHeight: 1.6 }}>
        고르면 바로 포트폴리오에 올라가요. 입력할 칸은 없어요.
      </p>

      <button
        type="button" className="pu2-drop" onClick={u.pickPhotos}
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); u.addFiles(e.dataTransfer.files); }}
        style={{
          width: '100%', minHeight: 240, borderRadius: 20, cursor: 'pointer', fontFamily: 'inherit',
          border: `2px ${dragging ? 'solid' : 'dashed'} ${dragging ? COLORS.text : COLORS.border}`,
          background: dragging ? COLORS.fill : COLORS.surface,
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24,
        }}
      >
        <span aria-hidden style={{
          width: 64, height: 64, borderRadius: '50%', background: COLORS.primary, color: COLORS.surface,
          fontSize: 32, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        }}>＋</span>
        <span style={{ fontSize: 18, fontWeight: 700, color: COLORS.text }}>사진 고르기</span>
        <span style={{ fontSize: 13, color: COLORS.textSecondary }}>여러 장도 한 번에 · 끌어 놓거나 붙여넣어도 돼요</span>
      </button>

      <ul style={{ margin: '20px 0 0', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {[
          '제목·비율·색은 자동으로 정해져요.',
          '장르·작업 묶기는 올린 뒤에 해도 돼요.',
          '잘못 올렸다면 아래 알림의 "되돌리기"로 바로 지울 수 있어요.',
        ].map(t => (
          <li key={t} style={{ display: 'flex', gap: 8, fontSize: 14, color: COLORS.textSecondary, lineHeight: 1.5 }}>
            <span aria-hidden style={{ color: COLORS.text, fontWeight: 700 }}>✓</span>{t}
          </li>
        ))}
      </ul>

      <p style={{ fontSize: 12.5, color: COLORS.textSecondary, margin: '20px 0 0', lineHeight: 1.6 }}>
        JPG·PNG·WEBP·GIF, 한 장 50MB까지, 한 번에 {MAX_FILES}장까지. 보정하고 올리고 싶다면{' '}
        <Link className="pu2-link" to="/editor" style={{ color: COLORS.textSecondary, fontWeight: 600 }}>사진 편집기</Link>에서 올릴 수 있어요.
      </p>
    </div>
  );
}
