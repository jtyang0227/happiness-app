import React, { useEffect, useRef, useState } from 'react';
import { EditorProvider, useEditor } from '../../contexts/EditorContext';
import EditorShell from '../editor/EditorShell';
import { renderEditedCanvas, canvasToBlob } from '../editor/ExportModal';
import { KeyboardHandler } from '../../pages/ImageEditorPage';

/**
 * 쉬운 사진 등록 카드의 "보정하기" — 기존 다크 에디터를 전체 화면으로 덮어 쓴다(비파괴·실행 취소 그대로).
 * "적용하고 돌아가기"를 누르면 보정한 이미지를 File로 돌려준다. 원본 해상도로 렌더링하고, 서버가 2048로 줄인다.
 */
function Inner({ file, onApply, onCancel }: { file: File; onApply: (f: File) => void; onCancel: () => void }) {
  const { state, dispatch, currentImage, currentEditState } = useEditor();
  const loaded = useRef(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    dispatch({ type: 'IMAGES_ADD', files: [file] });
  }, [dispatch, file]);

  const apply = async () => {
    if (!currentImage) return;
    setApplying(true); setError('');
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = rej;
        i.src = currentImage.objectUrl;
      });
      const png = file.type === 'image/png';
      const canvas = renderEditedCanvas(img, currentEditState, { size: 'original' });
      const blob = await canvasToBlob(canvas, png ? 'PNG' : 'JPG', 92);
      const base = file.name.replace(/\.[^.]+$/, '') || 'photo';
      onApply(new File([blob], `${base}.${png ? 'png' : 'jpg'}`, { type: png ? 'image/png' : 'image/jpeg' }));
    } catch {
      setError('보정한 사진을 만들지 못했어요. 다시 눌러 주세요.');
      setApplying(false);
    }
  };

  return (
    <>
      <KeyboardHandler />
      <EditorShell applyMode={{ onApply: apply, onCancel, applying }} />
      {error && (
        <div role="alert" style={{
          position: 'fixed', left: '50%', top: 16, transform: 'translateX(-50%)', zIndex: 2100,
          background: '#F04452', color: '#fff', padding: '10px 16px', borderRadius: 10, fontSize: 13, fontWeight: 600,
        }}>{error}</div>
      )}
      {state.images.length === 0 && (
        <div style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', pointerEvents: 'none' }}>
          불러오는 중…
        </div>
      )}
    </>
  );
}

export default function QuickEditorOverlay(props: { file: File; onApply: (f: File) => void; onCancel: () => void }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  return (
    <div role="dialog" aria-modal="true" aria-label="사진 보정" style={{ position: 'fixed', inset: 0, zIndex: 2000, background: '#080810' }}>
      <EditorProvider>
        <Inner {...props} />
      </EditorProvider>
    </div>
  );
}
