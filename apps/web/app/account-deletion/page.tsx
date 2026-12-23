import type { Metadata } from 'next';
import { COLORS } from '../../src/constants/colors';
import { SUPPORT_EMAIL } from '../../src/constants/legal';
import { LegalSections, LegalShell } from '../../src/components/legal/LegalShell';

/**
 * 계정 삭제 안내 — /account-deletion. 공개, 헤더 없는 단독 화면.
 * Google Play "데이터 보안 › 계정 삭제 URL" 필수 항목(앱 밖에서도 삭제를 요청할 수 있는 웹 주소).
 * 삭제 범위는 apps/api-rs/src/routes/account.rs delete_account 기준 — 그 범위가 바뀌면 이 문구도 고친다.
 */
const MAIL_SUBJECT = encodeURIComponent('[Happiness] 계정 삭제 요청');
const MAIL_BODY = encodeURIComponent('가입한 이메일 주소:\n\n(가입한 이메일 주소에서 보내 주시면 본인 확인이 빨라집니다.)');

export const metadata: Metadata = { title: 'Happiness 계정 삭제 안내' };

const SECTIONS = [
  {
    title: '1. 앱에서 바로 삭제하기',
    body: 'Happiness 앱 › 아래 탭 "프로필" › 화면 맨 아래 "회원 탈퇴" › 두 번 확인하면 즉시 삭제되고 로그아웃됩니다.',
  },
  {
    title: '2. 앱을 쓸 수 없을 때 — 메일로 요청하기',
    body: `가입한 이메일 주소에서 ${SUPPORT_EMAIL} 로 "계정 삭제 요청"을 보내 주세요. 본인 확인 후 [확인 필요: 처리 기한, 예: 7일] 안에 삭제하고 결과를 메일로 알려 드립니다.`,
  },
  {
    title: '3. 삭제되는 정보',
    body: '• 계정 정보: 이메일, 이름, 비밀번호, 전화번호, 프로필(사진·소개·위치·웹사이트·인스타그램 아이디)\n'
      + '• 올린 사진과 사진에 달린 좋아요·저장·태그·댓글, 내가 남긴 댓글·좋아요·저장\n'
      + '• 작업(시리즈)과 감상, 무드보드\n'
      + '• 받은 촬영 문의, 차단 목록, 비밀번호 재설정·캘린더 구독 주소\n'
      + '• 출사 투표 응답, 베스트 포토 투표, 스토리, AI 추천 기록',
  },
  {
    title: '4. 남을 수 있는 정보',
    body: '아래 정보는 다른 회원과 함께 쓰는 기록이라 탈퇴 후에도 남을 수 있습니다. 함께 지우기를 원하시면 2번의 메일로 요청해 주세요.\n\n'
      + '• 팔로우 관계, 촬영 예약·납품 기록, 약속(1:1) 대화, 모임 참여·게시물·알림\n'
      + '• 신고 처리 기록, 익명 방문 통계\n'
      + '• 법령에 따라 보관하는 로그인 기록(3개월)',
  },
];

export default function AccountDeletionPage() {
  return (
    <LegalShell title="Happiness 계정 삭제 안내" current="/account-deletion">
      <p style={{ margin: '0 0 24px', fontSize: 15, lineHeight: 1.75, color: COLORS.textSecondary, wordBreak: 'keep-all' }}>
        Happiness(사진작가 포트폴리오 앱, 개발자: [확인 필요: 스토어에 표시되는 개발자 이름]) 계정과 데이터를 삭제하는 방법입니다.
      </p>
      <LegalSections sections={SECTIONS} />
      <a href={`mailto:${SUPPORT_EMAIL}?subject=${MAIL_SUBJECT}&body=${MAIL_BODY}`}
        style={{ display: 'inline-block', marginTop: 4, padding: '12px 20px', borderRadius: 999, background: COLORS.primary, color: '#fff', fontSize: 15, fontWeight: 700, textDecoration: 'none' }}>
        메일로 삭제 요청하기
      </a>
    </LegalShell>
  );
}
