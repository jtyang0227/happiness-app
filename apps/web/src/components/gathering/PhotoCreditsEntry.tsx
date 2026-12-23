// 모임 이야기 탭의 "출사 사진 정리" 입구 — 할 일이 있을 때만 한 줄 카드(A안 A1).
// 참여 확정 회원·모임장, 출사 진행 중·끝난 뒤에만. 사진이 하나도 없으면 숨긴다.
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PhotoCredits } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import gatheringApi from '../../services/gatheringApi';
import { buildKit, loadDone, pendingAboutMe, untaggedPhotoIds } from '../../utils/photoCredits';

export default function PhotoCreditsEntry({ gatheringId, userId }: { gatheringId: number | string; userId: number }) {
  const [data, setData] = useState<PhotoCredits | null>(null);
  useEffect(() => {
    let alive = true;
    gatheringApi.getPhotoCredits(gatheringId).then((d) => { if (alive) setData(d); }).catch(() => { /* 입구라 실패하면 숨김 */ });
    return () => { alive = false; };
  }, [gatheringId]);
  if (!data || (data.myPhotos.length === 0 && data.aboutMe.length === 0)) return null;

  const pending = pendingAboutMe(data);
  const done = loadDone(gatheringId, userId);
  const untagged = untaggedPhotoIds(data, done).length;
  const kit = buildKit(data, userId, done);
  let title: string;
  if (pending.length > 0) {
    const names = [...new Set(pending.map((a) => a.takenBy.name))];
    title = `${names[0]}님${names.length > 1 ? ` 외 ${names.length - 1}명` : ''}이 나를 찍은 사진 ${pending.length}장이 왔어요`;
  } else if (untagged > 0) {
    title = `내 사진 ${untagged}장에 누가 나왔는지 골라 주세요`;
  } else if (kit.photos.length > 0) {
    title = `인스타 꾸러미 준비됐어요 · 사진 ${kit.photos.length}장`;
  } else {
    title = '표시한 사람의 허락을 기다리고 있어요';
  }

  return (
    <>
    <style>{`.credits-entry:hover{background:${COLORS.surfaceDim}!important}.credits-entry:focus-visible{outline:2px solid ${COLORS.primary};outline-offset:2px}`}</style>
    <Link to={`/gatherings/${gatheringId}/credits`} className="credits-entry" style={{
      display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', marginBottom: 16, borderRadius: 14,
      border: `1px solid ${COLORS.border}`, background: COLORS.surface, textDecoration: 'none', color: COLORS.text,
    }}>
      <span aria-hidden style={{ fontSize: 22 }}>📸</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 12, color: COLORS.textMuted }}>출사 사진 정리 · 1분이면 돼요</span>
        <span style={{ display: 'block', fontSize: 15, fontWeight: 700, marginTop: 2 }}>{title}</span>
      </span>
      <span aria-hidden style={{ color: COLORS.textMuted }}>›</span>
    </Link>
    </>
  );
}
