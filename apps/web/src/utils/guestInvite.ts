/* ── 로그인 전 첫 화면 "출사 초대장 만들기" (DESIGN_PROMPT_guest-invite.md) ──
 * 무엇 × 언제 두 칩으로 초대장 문구를 만든다. 같은 값이 공유 링크(/explore?invite=night.sat)와
 * 모임 만들기 미리 채우기(/gatherings/new?invite=night.sat)에 쓰인다. 서버·AI 호출 없음. */
import { nextWeekday } from './quickGathering';

export interface InviteWhat {
  key: string; label: string; title: string; location: string; prep: string; theme: string; hashtags: string;
  bg: string; swatches: string[];
}
export interface InviteWhen { key: string; label: string; day: number; hour: number; plusWeek: boolean; durationH: number }

export const INVITE_WHATS: InviteWhat[] = [
  { key: 'night', label: '야경', title: '반포 다리 아래,\n불 켜질 때 모여요', location: '한강 반포대교 남단', prep: '삼각대, 보조배터리', theme: '야경', hashtags: '야경,한강,삼각대', bg: '#111417', swatches: ['#1B2A4A', '#F2B544', '#3E5C8A', '#0E0F12'] },
  { key: 'people', label: '인물', title: '서로 찍어 주는\n성수 골목 오후', location: '성수 연무장길', prep: '50mm 렌즈, 겉옷 하나', theme: '인물 · 서로 찍기', hashtags: '인물,스냅,성수', bg: '#2A211C', swatches: ['#C89B7B', '#EADBC8', '#6B4F3A', '#2A211C'] },
  { key: 'sea', label: '바다', title: '아침 빛 받으러\n을왕리 가요', location: '인천 을왕리 해변', prep: 'ND 필터, 수건', theme: '바다 · 아침 빛', hashtags: '바다,일출,을왕리', bg: '#10262E', swatches: ['#9FC9D6', '#F4E3C1', '#3C7E94', '#10262E'] },
  { key: 'walk', label: '골목', title: '천천히 걷는\n을지로 스냅', location: '을지로3가역 4번 출구', prep: '가벼운 카메라 하나', theme: '골목 스냅', hashtags: '골목,스냅,을지로', bg: '#1E1E1E', swatches: ['#B5462F', '#E8C547', '#5A5A5A', '#1E1E1E'] },
];

export const INVITE_WHENS: InviteWhen[] = [
  { key: 'sat', label: '이번 토요일', day: 6, hour: 17, plusWeek: false, durationH: 3 },
  { key: 'sun', label: '이번 일요일', day: 0, hour: 9, plusWeek: false, durationH: 3 },
  { key: 'next', label: '다음 주', day: 6, hour: 15, plusWeek: true, durationH: 3 },
];

/** "night.sat" → 프리셋. 모르는 값은 null(공유 링크가 망가져도 첫 화면은 기본값). */
export function parseInvite(raw: string | null | undefined): { what: InviteWhat; when: InviteWhen } | null {
  if (!raw) return null;
  const [w, d] = String(raw).split('.');
  const what = INVITE_WHATS.find(x => x.key === w);
  const when = INVITE_WHENS.find(x => x.key === d);
  return what && when ? { what, when } : null;
}

export const inviteCode = (what: InviteWhat, when: InviteWhen) => `${what.key}.${when.key}`;

/** 실제 시작 시각(datetime-local 문자열). "다음 주"는 다가오는 토요일 + 7일. */
export function inviteStart(when: InviteWhen, now = new Date()): string {
  const base = nextWeekday(when.day, when.hour, now);
  if (!when.plusWeek) return base;
  const d = new Date(base);
  d.setDate(d.getDate() + 7);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const DAY = ['일', '월', '화', '수', '목', '금', '토'];
/** 초대장에 찍을 날짜 "12월 13일 (토) 17:00 – 20:00" */
export function inviteWhenText(when: InviteWhen, now = new Date()): string {
  const s = new Date(inviteStart(when, now));
  const e = new Date(s.getTime() + when.durationH * 3600_000);
  const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${s.getMonth() + 1}월 ${s.getDate()}일 (${DAY[s.getDay()]}) ${hm(s)} – ${hm(e)}`;
}

/** 모임 만들기 폼에 채울 값 — 종료·모집 마감은 폼의 30초 출사 규칙이 알아서 채운다. */
export function inviteToForm(what: InviteWhat, when: InviteWhen, now = new Date()) {
  return {
    title: what.title.replace(/\n/g, ' '),
    location: what.location,
    startDateTime: inviteStart(when, now),
    description: `${what.title.replace(/\n/g, ' ')}. 초보도 환영해요.`,
    shootTheme: what.theme,
    preparationNote: what.prep,
    hashtags: what.hashtags,
    maxParticipants: '6',
  };
}
