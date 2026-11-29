import React from 'react';

/* 빈 상태용 선 아이콘 (2026-11-29 Cosmos 3차) — 예전 이모지 icon 값을 그대로 받아 같은 뜻의 선 아이콘으로 바꾼다.
 * 모르는 값은 기본(사진 틀). stroke는 currentColor라 부모 글자 색을 따른다. */
const P: Record<string, React.ReactNode> = {
  photo:    <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M21 16l-5-5-8 8" /></>,
  pin:      <><path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z" /><circle cx="12" cy="10" r="2.2" /></>,
  board:    <><path d="M6 4h12v16l-6-4-6 4z" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  folder:   <><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></>,
  bell:     <><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20a2 2 0 0 0 4 0" /></>,
  search:   <><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>,
  mail:     <><rect x="3" y="5.5" width="18" height="13" rx="2" /><path d="M3.5 7l8.5 6 8.5-6" /></>,
  people:   <><circle cx="9" cy="9" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><circle cx="16.5" cy="10" r="2.4" /><path d="M15 14.6a4.5 4.5 0 0 1 5.5 4.4" /></>,
  alert:    <><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17v.5" /></>,
  spark:    <><path d="M12 4v4M12 16v4M4 12h4M16 12h4" /></>,
  lock:     <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  chart:    <><path d="M4 20h16M7 16v-5M12 16V7M17 16v-8" /></>,
  box:      <><path d="M4 8l8-4 8 4v8l-8 4-8-4z" /><path d="M4 8l8 4 8-4M12 12v8" /></>,
  link:     <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  check:    <><path d="M5 12.5l4.5 4.5L19 7.5" /></>,
  clock:    <><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></>,
};
const BY_EMOJI: Record<string, string> = {
  '📷': 'photo', '📸': 'photo', '🖼️': 'photo', '🖼': 'photo',
  '📍': 'pin', '📌': 'board', '📅': 'calendar', '🗓': 'calendar', '🗓️': 'calendar',
  '📁': 'folder', '🗂️': 'folder', '🗂': 'folder', '🔔': 'bell', '🔍': 'search',
  '✉': 'mail', '✉️': 'mail', '📬': 'mail', '📭': 'mail', '🤝': 'people', '👥': 'people',
  '⚠️': 'alert', '⚠': 'alert', '🚨': 'alert', '🔒': 'lock', '📊': 'chart', '📦': 'box', '🔗': 'link', '🎉': 'check', '⏰': 'clock', '🏞': 'photo', '🏞️': 'photo', '✨': 'spark', '✦': 'spark',
};

export default function EmptyGlyph({ icon, size = 24 }: { icon?: string; size?: number }) {
  const name = icon && P[icon] ? icon : (BY_EMOJI[icon] || 'photo');
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name]}
    </svg>
  );
}

/* 빈 상태·완료 화면용 얇은 원 + 선 아이콘 (큰 이모지 대체) */
export function EmptyRing({ icon, size = 24, tone = 'light', style }: { icon?: string; size?: number; tone?: string; style?: React.CSSProperties }) {
  const dark = tone === 'dark';
  return (
    <div aria-hidden="true" style={{
      width: size + 32, height: size + 32, borderRadius: '50%', margin: '0 auto',
      border: `1px solid ${dark ? 'rgba(255,255,255,0.16)' : '#EBEBEB'}`,
      color: dark ? 'rgba(255,255,255,0.7)' : '#555555',
      display: 'flex', alignItems: 'center', justifyContent: 'center', ...style,
    }}>
      <EmptyGlyph icon={icon} size={size} />
    </div>
  );
}
