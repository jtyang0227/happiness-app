import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { COLORS } from '../constants/colors';
import { TYPE_META } from '../utils/scheduleEvents';
import { calendarApi, ScheduleEvent } from '../services/calendarApi';
import DotEmptyState from '../components/common/DotEmptyState';
import Button from '../components/common/Button';
import UnifiedCalendar from '../components/calendar/UnifiedCalendar';
import AddToCalendarButton from '../components/calendar/AddToCalendarButton';
import WorkspaceTabs from '../components/workspace/WorkspaceTabs';
import CalendarSubscribeCard from '../components/calendar/CalendarSubscribeCard';

/**
 * 일정 관리 (/calendar) — 출사·확정 예약·확정 약속을 목록/달력으로 보고, 앱 밖 캘린더로 내보낸다.
 * 데이터는 GET /api/calendar/my 하나(모집 중에 참여 확정한 출사도 포함). PLANNING_schedule-calendar-sync.md
 */
type TypeKey = ScheduleEvent['type'];
const TYPE_LABEL: Record<TypeKey, string> = { gathering: '출사', booking: '예약', meet: '약속', ticket: '예매 오픈' };
const ROLE_LABEL: Record<string, string> = { HOST: '내가 연 출사', PARTICIPANT: '참여', PHOTOGRAPHER: '촬영', REQUESTER: '내가 요청', RECEIVER: '요청 받음' };
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const VIEW_KEY = 'schedule_view';

const dayKey = (s: string) => s.slice(0, 10);
const hhmm = (s: string) => s.slice(11, 16);
function localTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDays(key: string, n: number) {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function timeLabel(e: ScheduleEvent) {
  if (e.allDay) return '하루 종일';
  const sameDay = dayKey(e.start) === dayKey(e.end);
  return sameDay ? `${hhmm(e.start)}–${hhmm(e.end)}` : `${hhmm(e.start)} ~ ${Number(e.end.slice(5, 7))}/${Number(e.end.slice(8, 10))} ${hhmm(e.end)}`;
}
function readView(): 'list' | 'calendar' {
  try { return localStorage.getItem(VIEW_KEY) === 'calendar' ? 'calendar' : 'list'; } catch { return 'list'; }
}

/* ── 목록 카드 ─────────────────────────────── */
function EventCard({ event, onOpen, index }: { event: ScheduleEvent; onOpen: (e: ScheduleEvent) => void; index: number }) {
  const meta = TYPE_META[event.type];
  const d = new Date(`${dayKey(event.start)}T00:00:00Z`);
  return (
    <div className="sched-wrap" style={{ position: 'relative', animation: 'fadeInUp 0.25s ease-out both', animationDelay: `${Math.min(index, 6) * 40}ms` }}>
      <div
        role="link"
        tabIndex={0}
        className="sched-card"
        onClick={() => onOpen(event)}
        onKeyDown={e => { if (e.key === 'Enter') onOpen(event); }}
        style={{
          display: 'flex', gap: 14, alignItems: 'flex-start', padding: '14px 14px 12px', borderRadius: 14,
          background: COLORS.surface, border: `1px solid ${COLORS.border}`, cursor: 'pointer',
        }}
      >
        <div aria-hidden="true" style={{ width: 48, flexShrink: 0, textAlign: 'center', padding: '6px 0', borderRadius: 10, background: meta.bg }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: meta.color }}>{d.getUTCMonth() + 1}월</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: COLORS.text, lineHeight: 1.2 }}>{d.getUTCDate()}</div>
          <div style={{ fontSize: 11, color: COLORS.textSecondary }}>{WEEKDAYS[d.getUTCDay()]}</div>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
            <span style={{ padding: '2px 8px', borderRadius: 99, background: meta.bg, color: meta.color, fontSize: 11, fontWeight: 700 }}>{TYPE_LABEL[event.type]}</span>
            {event.role && ROLE_LABEL[event.role] && (
              <span style={{ padding: '2px 8px', borderRadius: 99, background: COLORS.surfaceDim, color: COLORS.textSecondary, fontSize: 11, fontWeight: 600 }}>{ROLE_LABEL[event.role]}</span>
            )}
            {event.status === 'RECRUITING' && (
              <span style={{ padding: '2px 8px', borderRadius: 99, background: COLORS.surfaceDim, color: COLORS.textSecondary, fontSize: 11, fontWeight: 600 }}>모집 중</span>
            )}
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, color: COLORS.text, marginBottom: 3, overflowWrap: 'anywhere' }}>{event.title}</div>
          <div style={{ fontSize: 13, color: COLORS.textSecondary }}>⏰ {timeLabel(event)}</div>
          {event.location && <div style={{ fontSize: 13, color: COLORS.textMuted, marginTop: 2, overflowWrap: 'anywhere' }}>📍 {event.location}</div>}
          <div style={{ marginTop: 6, marginLeft: -8 }}>
            <AddToCalendarButton event={event} variant="text" label="캘린더에 추가" />
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({ title, events, onOpen }: { title: string; events: ScheduleEvent[]; onOpen: (e: ScheduleEvent) => void }) {
  if (!events.length) return null;
  return (
    <section style={{ marginBottom: 22 }}>
      <h2 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 700, color: COLORS.textSecondary }}>{title} <span style={{ color: COLORS.textMuted, fontWeight: 600 }}>{events.length}</span></h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {events.map((e, i) => <EventCard key={e.id} event={e} onOpen={onOpen} index={i} />)}
      </div>
    </section>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="sched-chip" aria-pressed={active} onClick={onClick} style={{
      flexShrink: 0, padding: '7px 13px', borderRadius: 99, cursor: 'pointer', fontSize: 13, fontWeight: 700,
      border: `1px solid ${active ? COLORS.text : COLORS.border}`, background: active ? COLORS.text : COLORS.surface,
      color: active ? COLORS.surface : COLORS.textSecondary,
    }}>{children}</button>
  );
}

/* ── 이번 주 띠 (오늘부터 7일) — 날짜를 누르면 그날 일정만 ─────────── */
function WeekStrip({ days, byDate, todayKey, selected, onSelect }: {
  days: string[]; byDate: Record<string, any[]>; todayKey: string; selected: string | null; onSelect: (d: string) => void;
}) {
  return (
    <div role="group" aria-label="이번 주" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4, marginBottom: 14 }}>
      {days.map(d => {
        const date = new Date(`${d}T00:00:00Z`);
        const list = byDate[d] || [];
        const types = Array.from(new Set(list.map((e: any) => e.type))).slice(0, 3) as TypeKey[];
        const active = selected === d;
        const label = `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 ${WEEKDAYS[date.getUTCDay()]}요일, 일정 ${list.length}개`;
        return (
          <button key={d} type="button" className="sched-day" aria-pressed={active} aria-label={label} onClick={() => onSelect(d)} style={{
            minHeight: 62, padding: '6px 0', border: 'none', borderRadius: 14, cursor: 'pointer',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3,
            background: active ? COLORS.text : COLORS.surface, color: active ? COLORS.surface : COLORS.text,
          }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: active ? COLORS.surface : COLORS.textSecondary }}>{d === todayKey ? '오늘' : WEEKDAYS[date.getUTCDay()]}</span>
            <span style={{ fontSize: 17, fontWeight: 700 }}>{date.getUTCDate()}</span>
            <span aria-hidden="true" style={{ display: 'flex', gap: 3, height: 6 }}>
              {types.map(t => <span key={t} style={{ width: 6, height: 6, borderRadius: 3, background: active ? COLORS.surface : TYPE_META[t].dot }} />)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ── IntegratedCalendarPage ─────────────────────────────── */
export default function IntegratedCalendarPage() {
  const navigate = useNavigate();
  const [events, setEvents] = useState<ScheduleEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<'list' | 'calendar'>(readView);
  const [type, setType] = useState<'all' | TypeKey>('all');
  const [hostOnly, setHostOnly] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState('');

  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [weekDay, setWeekDay] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    calendarApi.my()
      .then(list => setEvents(Array.isArray(list) ? list : []))
      .catch(() => setError('일정을 불러오지 못했어요.'))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  function changeView(v: 'list' | 'calendar') {
    setView(v);
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* 저장 못 해도 동작 */ }
  }

  async function exportAll() {
    setExporting(true);
    setNotice('');
    try {
      await calendarApi.downloadMy();
      setNotice('파일을 받았어요. 구글 캘린더는 설정 › 가져오기에서 불러오고, 아이폰·맥은 파일을 열면 추가돼요.');
    } catch {
      setNotice('파일을 받지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      setExporting(false);
    }
  }

  const counts = useMemo(() => {
    const c = { all: events.length, gathering: 0, booking: 0, meet: 0 };
    for (const e of events) c[e.type]++;
    return c;
  }, [events]);

  const filtered = useMemo(() => events.filter(e =>
    (type === 'all' || e.type === type) && (!hostOnly || type !== 'gathering' || e.role === 'HOST')), [events, type, hostOnly]);

  const sections = useMemo(() => {
    const t = localTodayKey();
    const weekEnd = addDays(t, 7);
    const s = { past: [] as ScheduleEvent[], today: [] as ScheduleEvent[], week: [] as ScheduleEvent[], later: [] as ScheduleEvent[] };
    for (const e of filtered) {
      const start = dayKey(e.start);
      const end = dayKey(e.end);
      if (end < t) s.past.push(e);
      else if (start <= t) s.today.push(e);
      else if (start < weekEnd) s.week.push(e);
      else s.later.push(e);
    }
    s.past.reverse();
    return s;
  }, [filtered]);

  const byDate = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const e of filtered) {
      const k = dayKey(e.start);
      (map[k] ||= []).push({ ...e, dateKey: k, dotColor: TYPE_META[e.type].dot });
    }
    return map;
  }, [filtered]);

  const todayKey = localTodayKey();
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(todayKey, i)), [todayKey]);
  const dayEvents = useMemo(() => (weekDay ? filtered.filter(e => dayKey(e.start) <= weekDay && dayKey(e.end) >= weekDay) : []), [filtered, weekDay]);
  const weekDayLabel = weekDay ? (() => { const d = new Date(`${weekDay}T00:00:00Z`); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${WEEKDAYS[d.getUTCDay()]})`; })() : '';

  const open = (e: ScheduleEvent) => navigate(e.path);
  const upcomingCount = sections.today.length + sections.week.length + sections.later.length;

  return (
    <div style={{ minHeight: 'var(--app-vh)', background: COLORS.bg, paddingBottom: 80 }}>
      <WorkspaceTabs />
      <div style={{ maxWidth: 640, margin: '0 auto', padding: '28px 16px' }}>

        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
          <div>
            <h1 style={{ margin: '0 0 6px', fontSize: 20, fontWeight: 700, color: COLORS.text }}>일정 관리</h1>
            <p style={{ margin: 0, fontSize: 13, color: COLORS.textMuted }}>{loading ? '출사·촬영 예약·약속을 한곳에서' : `오늘 ${sections.today.length}건 · 이번 주 ${sections.week.length}건 · 이후 ${sections.later.length}건`}</p>
          </div>
          <Button variant="secondary" size="sm" loading={exporting} disabled={!events.length} onClick={exportAll}>
            {exporting ? '내보내는 중' : '전체를 캘린더로'}
          </Button>
        </div>

        {notice && (
          <div role="status" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 12, marginBottom: 16, background: COLORS.primaryLight, color: COLORS.text, fontSize: 13, lineHeight: 1.6 }}>
            <span style={{ flex: 1 }}>{notice}</span>
            <button type="button" aria-label="안내 닫기" onClick={() => setNotice('')} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 15, color: COLORS.textSecondary }}>✕</button>
          </div>
        )}

        {/* 목록 | 달력 */}
        <div role="tablist" aria-label="보기 방식" style={{ display: 'flex', padding: 4, borderRadius: 12, background: COLORS.surfaceDim, marginBottom: 14 }}>
          {([['list', '목록'], ['calendar', '달력']] as const).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} className="sched-seg" onClick={() => changeView(k)} style={{
              flex: 1, padding: '8px 0', border: 'none', borderRadius: 9, cursor: 'pointer', fontSize: 14, fontWeight: 700,
              background: view === k ? COLORS.surface : 'transparent', color: view === k ? COLORS.text : COLORS.textMuted,
              boxShadow: view === k ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
            }}>{label}</button>
          ))}
        </div>

        {/* 종류 칩 */}
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4, marginBottom: type === 'gathering' ? 8 : 16 }}>
          <Chip active={type === 'all'} onClick={() => setType('all')}>전체 {counts.all}</Chip>
          {(['gathering', 'booking', 'meet'] as TypeKey[]).map(k => (
            <Chip key={k} active={type === k} onClick={() => setType(k)}>{TYPE_LABEL[k]} {counts[k]}</Chip>
          ))}
        </div>
        {type === 'gathering' && (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 16, fontSize: 13, color: COLORS.textSecondary, cursor: 'pointer' }}>
            <input type="checkbox" checked={hostOnly} onChange={e => setHostOnly(e.target.checked)} /> 내가 연 출사만
          </label>
        )}

        {view === 'list' && !loading && !error && events.length > 0 && (
          <WeekStrip days={weekDays} byDate={byDate} todayKey={todayKey} selected={weekDay}
            onSelect={d => setWeekDay(prev => (prev === d ? null : d))} />
        )}

        {error && (
          <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '12px 16px', borderRadius: 12, marginBottom: 16, background: COLORS.dangerTonal, color: COLORS.dangerText, fontSize: 13 }}>
            {error}
            <Button variant="secondary" size="sm" onClick={load}>다시 시도</Button>
          </div>
        )}

        {view === 'list' ? (
          loading ? (
            <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[0, 1, 2].map(i => <div key={i} style={{ height: 112, borderRadius: 14, background: COLORS.surface, border: `1px solid ${COLORS.border}`, animation: 'pulse 1.4s ease-in-out infinite' }} />)}
            </div>
          ) : !error && upcomingCount === 0 && !sections.past.length ? (
            <DotEmptyState theme="light" icon="📅" title="다가오는 일정이 없어요"
              description="출사에 참여하거나 예약·약속이 확정되면 여기에 모여요."
              actionLabel="출사 둘러보기" onAction={() => navigate('/gatherings')} />
          ) : (
            weekDay ? (
              <section>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10 }}>
                  <h2 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: COLORS.textSecondary }}>{weekDayLabel} <span style={{ color: COLORS.textMuted, fontWeight: 600 }}>{dayEvents.length}</span></h2>
                  <button type="button" className="sched-chip" onClick={() => setWeekDay(null)} style={{ border: 'none', background: 'transparent', padding: '10px 4px', cursor: 'pointer', fontSize: 13, fontWeight: 700, color: COLORS.textSecondary }}>전체 보기</button>
                </div>
                {dayEvents.length ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {dayEvents.map((e, i) => <EventCard key={e.id} event={e} onOpen={open} index={i} />)}
                  </div>
                ) : (
                  <p style={{ margin: 0, padding: '18px 16px', borderRadius: 14, background: COLORS.surface, fontSize: 14, color: COLORS.textMuted }}>이 날은 비어 있어요.</p>
                )}
              </section>
            ) : (
            <>
              {upcomingCount === 0 && !error && (
                <p style={{ margin: '0 0 16px', fontSize: 14, color: COLORS.textMuted }}>다가오는 일정이 없어요.</p>
              )}
              <Section title="오늘" events={sections.today} onOpen={open} />
              <Section title="이번 주" events={sections.week} onOpen={open} />
              <Section title="이후" events={sections.later} onOpen={open} />
              {sections.past.length > 0 && (
                <div>
                  <button type="button" className="sched-chip" aria-expanded={showPast} onClick={() => setShowPast(p => !p)} style={{
                    border: 'none', background: 'transparent', padding: '6px 0', cursor: 'pointer', fontSize: 14, fontWeight: 700, color: COLORS.textSecondary, marginBottom: 10,
                  }}>{showPast ? '▾' : '▸'} 지난 일정(30일) {sections.past.length}</button>
                  {showPast && <Section title="지난 일정" events={sections.past} onOpen={open} />}
                </div>
              )}
            </>
            )
          )
        ) : (
          <UnifiedCalendar
            viewYear={viewYear}
            viewMonth={viewMonth}
            onChangeMonth={(y, m) => { setSelectedDate(null); setViewYear(y); setViewMonth(m); }}
            eventsByDate={byDate}
            selectedDate={selectedDate}
            onSelectDate={d => setSelectedDate(prev => (prev === d ? null : d))}
            loading={loading}
            emptyDayMessage="이 날짜에는 일정이 없습니다"
            emptyStateNode={<DotEmptyState theme="light" icon="📅" title="예정된 일정이 없어요" description="출사·확정 예약·확정 약속이 여기에 표시됩니다." />}
            renderItem={(ev, i) => <EventCard event={ev} onOpen={open} index={i} />}
          />
        )}

        {/* 시안 D: 주간 띠·목록을 위로, 한 번 설정하면 되는 구독은 아래로 */}
        <div style={{ marginTop: 28 }}>
          <CalendarSubscribeCard />
        </div>
      </div>
      <style>{`
        /* 등장 애니메이션이 카드마다 쌓임 맥락을 만들어 메뉴가 다음 카드 밑에 깔린다 → 메뉴가 열린(포커스 안) 카드를 위로 */
        .sched-wrap:focus-within { z-index: 5; }
        .sched-card:hover { border-color: ${COLORS.textHint} !important; background: ${COLORS.surfaceDim} !important; }
        .sched-card:focus-visible, .sched-chip:focus-visible, .sched-seg:focus-visible, .sched-day:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
        .sched-chip:active, .sched-seg:active, .sched-day:active { transform: scale(0.98); }
      `}</style>
    </div>
  );
}
