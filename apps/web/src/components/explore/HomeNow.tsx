import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';
import { inquiryApi } from '../../services/api';
import gatheringApi from '../../services/gatheringApi';
import { bookingApi } from '../../services/bookingApi';
import { localTodayKey, nextOuting } from '../../utils/outingRoll';
import { pickHomeNow } from '../../utils/homeNow';
import OutingPaper from './OutingPaper';
import OutingMap from './OutingMap';

/**
 * 메인 "지금 할 일" (DESIGN_PROMPT_home-now-wall.md, 시안 A). 로그인 회원만.
 * 가장 급한 할 일 하나를 큰 카드로(출사 임박 > 새 문의 > 예약 요청 > 다음 출사 > 모집 중 출사),
 * 나머지는 칩으로. 출사 종이·지도는 "내 출사" 칩으로 접어 둔다(펼침 상태는 이 기기에 기억).
 */
const OPEN_KEY = 'home_outing_open';
function readOpen() { try { return localStorage.getItem(OPEN_KEY) === '1'; } catch { return false; } }
function writeOpen(v: boolean) { try { localStorage.setItem(OPEN_KEY, v ? '1' : '0'); } catch { /* 저장 못 해도 동작 */ } }

function greeting(name?: string) {
  const h = new Date().getHours();
  const part = h < 5 ? '늦은 밤이에요' : h < 11 ? '좋은 아침이에요' : h < 17 ? '좋은 오후예요' : '좋은 저녁이에요';
  return name ? `${part}, ${name}님` : part;
}

const chipStyle: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', minHeight: 36, padding: '0 14px', borderRadius: 999,
  background: COLORS.fill, color: COLORS.text, fontSize: 13, fontWeight: 600, textDecoration: 'none',
  border: 'none', cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
};

export default function HomeNow({ user, firstStepsVisible }: { user: any; firstStepsVisible: boolean }) {
  const [data, setData] = useState<null | { next: any; unread: number; requests: number; recruiting: number }>(null);
  const [open, setOpen] = useState(readOpen);
  const today = localTodayKey();

  useEffect(() => {
    let alive = true;
    Promise.allSettled([
      gatheringApi.getMy(),
      inquiryApi.getUnreadCount(user.id),
      bookingApi.getMyBookings('REQUESTED'),
      gatheringApi.list({ status: 'RECRUITING', page: 0, size: 1 }),
    ]).then(([my, inq, req, rec]) => {
      if (!alive) return;
      const val = (r: PromiseSettledResult<any>) => (r.status === 'fulfilled' ? r.value : null);
      const list = val(my);
      const inqV = val(inq);
      const reqV = val(req);
      setData({
        next: nextOuting(Array.isArray(list) ? list : [], today),
        unread: Number(typeof inqV === 'number' ? inqV : inqV?.count) || 0,
        requests: Array.isArray(reqV) ? reqV.length : 0,
        recruiting: Number(val(rec)?.totalElements) || 0,
      });
    });
    return () => { alive = false; };
  }, [user.id, today]);

  const toggle = () => { setOpen(v => { writeOpen(!v); return !v; }); };

  if (!data) {
    return (
      <section aria-busy="true" style={{ maxWidth: 1200, margin: '0 auto', padding: '20px 16px 0' }}>
        <div style={{ width: 140, height: 14, borderRadius: 7, background: COLORS.fill }} />
        <div style={{ marginTop: 14, maxWidth: 560, height: 84, borderRadius: 16, background: COLORS.fill }} />
      </section>
    );
  }

  const { main, chips } = pickHomeNow({
    next: data.next, todayKey: today, unreadInquiries: data.unread, bookingRequests: data.requests,
    recruiting: data.recruiting, firstStepsVisible,
  });

  return (
    <section aria-labelledby={main ? 'home-now-title' : undefined} style={{ maxWidth: 1200, margin: '0 auto', padding: firstStepsVisible ? '8px 16px 0' : '20px 16px 0' }}>
      <style>{`
        .hn-card { transition: transform .12s ease-out, background .15s ease; }
        .hn-card:hover { background: #2A2A2A !important; }
        .hn-card:active { transform: scale(0.98); }
        .hn-chip:hover { background: #EBEBEB !important; }
        .hn-card:focus-visible, .hn-chip:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
        @media (prefers-reduced-motion: reduce) { .hn-card { transition: none; } }
      `}</style>
      <div style={{ maxWidth: 560 }}>
        {main && (
          <>
            {!firstStepsVisible && <div style={{ fontSize: 13, color: COLORS.textMuted }}>{greeting(user.name)}</div>}
            <h2 id="home-now-title" style={{ margin: '4px 0 12px', fontSize: 22, fontWeight: 800, letterSpacing: '-0.4px', color: COLORS.text }}>지금 할 일</h2>
            <Link to={main.to} className="hn-card" style={{
              display: 'flex', alignItems: 'center', gap: 14, padding: '16px 18px', borderRadius: 16,
              background: COLORS.primary, color: '#FFFFFF', textDecoration: 'none',
            }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 12, color: '#BDBDBD' }}>{main.eyebrow}</span>
                <span style={{ display: 'block', fontSize: 17, fontWeight: 700, marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{main.title}</span>
                <span style={{ display: 'block', fontSize: 12, color: '#BDBDBD', marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{main.sub}</span>
              </span>
              <span aria-hidden="true" style={{ fontSize: 18, fontWeight: 700 }}>→</span>
            </Link>
          </>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: main ? 10 : 0 }}>
          {chips.map(c => <Link key={c.key} to={c.to} className="hn-chip" style={chipStyle}>{c.label}</Link>)}
          <button type="button" onClick={toggle} aria-expanded={open} aria-controls="home-outing" className="hn-chip" style={chipStyle}>
            {open ? '내 출사 접기' : '내 출사 종이·지도'}
          </button>
        </div>
      </div>
      {open && (
        <div id="home-outing" style={{ margin: '4px -16px 0' }}>
          <OutingPaper />
          <OutingMap />
        </div>
      )}
    </section>
  );
}
