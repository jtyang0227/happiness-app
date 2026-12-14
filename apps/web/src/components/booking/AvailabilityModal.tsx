import React, { useState, useEffect } from 'react';
import { COLORS } from '../../constants/colors';
import { bookingApi } from '../../services/bookingApi';
import { apiErrorMessage } from '../../utils/errorMessage';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export default function AvailabilityModal({ onClose }: { onClose?: (...args: any[]) => any }) {
  const [enabledDays, setEnabledDays] = useState(new Set([1, 2, 3, 4, 5])); // Mon-Fri default
  const [slots, setSlots] = useState(['09:00', '11:00', '14:00', '16:00']);
  const [newSlot, setNewSlot] = useState('');
  const [blockedDates, setBlockedDates] = useState([]);
  const [newBlockedDate, setNewBlockedDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // 이 화면에 입력란이 없는 값 — 저장할 때 그대로 돌려보내야 서버가 0·null로 덮어쓰지 않는다(버퍼 시간·예약 안내 문구)
  const [kept, setKept] = useState({ bufferHours: 0, bookingNote: null });

  useEffect(() => {
    bookingApi.getAvailabilitySettings()
      .then(data => {
        if (!data) return;
        if (data.weekdays) setEnabledDays(new Set(data.weekdays.split(',').map(Number)));
        if (data.timeSlots) setSlots(data.timeSlots.split(',').filter(Boolean));
        setKept({ bufferHours: data.bufferHours ?? 0, bookingNote: data.bookingNote ?? null });
      })
      .catch(() => {}); // Use defaults on error
    bookingApi.getBlockedDates()
      .then(data => setBlockedDates(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  const toggleDay = (idx) => {
    setEnabledDays(prev => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const addSlot = () => {
    const v = newSlot.trim();
    if (!v || slots.includes(v)) return;
    setSlots(prev => [...prev, v].sort());
    setNewSlot('');
  };

  const removeSlot = (s) => setSlots(prev => prev.filter(x => x !== s));

  const addBlockedDate = async () => {
    const d = newBlockedDate.trim();
    if (!d || blockedDates.find(b => b.date === d)) return;
    setError('');
    try {
      const result = await bookingApi.addBlockedDate({ date: d });
      setBlockedDates(prev => [...prev, result || { id: Date.now(), date: d }]);
      setNewBlockedDate('');
    } catch (e) {
      // 저장되지 않은 날짜를 목록에 넣으면 막힌 줄 알고 예약을 받게 된다 — 목록은 그대로 두고 알린다
      setError(apiErrorMessage(e, '날짜를 막지 못했어요. 다시 시도해 주세요.'));
    }
  };

  const removeBlockedDate = async (id) => {
    setError('');
    try {
      await bookingApi.deleteBlockedDate(id);
      setBlockedDates(prev => prev.filter(b => b.id !== id));
    } catch (e) {
      setError(apiErrorMessage(e, '막은 날짜를 풀지 못했어요. 다시 시도해 주세요.'));
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      await bookingApi.saveAvailabilitySettings({
        weekdays: Array.from(enabledDays).sort().join(','),
        timeSlots: slots.join(','),
        bufferHours: kept.bufferHours,
        bookingNote: kept.bookingNote,
        active: true,
      });
      onClose();
    } catch (e) {
      setError(apiErrorMessage(e, '저장에 실패했습니다. 다시 시도해주세요.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9000, padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: COLORS.surface, borderRadius: 20, width: '100%', maxWidth: 480, maxHeight: 'calc(var(--app-vh) * 0.9)', overflow: 'auto', boxShadow: '0 16px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '24px 24px 0' }}>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: COLORS.text, margin: 0 }}>가용 시간 설정</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 22, color: COLORS.textMuted, cursor: 'pointer', lineHeight: 1 }}>×</button>
        </div>

        <div style={{ padding: '20px 24px 28px' }}>
          {/* Weekday toggles */}
          <div style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: COLORS.text, marginBottom: 10 }}>예약 가능 요일</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {WEEKDAYS.map((w, idx) => {
                const active = enabledDays.has(idx);
                return (
                  <button
                    key={idx}
                    onClick={() => toggleDay(idx)}
                    style={{
                      width: 36, height: 36, borderRadius: '50%',
                      border: `1.5px solid ${active ? COLORS.primary : COLORS.border}`,
                      background: active ? COLORS.primary : COLORS.surface,
                      color: active ? '#fff' : COLORS.textSecondary,
                      fontSize: 12, fontWeight: active ? 700 : 400, cursor: 'pointer',
                    }}
                  >
                    {w}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Time slots */}
          <div style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: COLORS.text, marginBottom: 10 }}>시간 슬롯</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
              {slots.map(s => (
                <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 10px', borderRadius: 20, background: COLORS.fill, border: `1px solid ${COLORS.border}` }}>
                  <span style={{ fontSize: 12, color: COLORS.text }}>{s}</span>
                  <button onClick={() => removeSlot(s)} style={{ background: 'none', border: 'none', color: COLORS.textMuted, cursor: 'pointer', fontSize: 14, lineHeight: 1, padding: '0 0 0 2px' }}>×</button>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="time"
                value={newSlot}
                onChange={e => setNewSlot(e.target.value)}
                style={{ flex: 1, padding: '9px 12px', borderRadius: 10, border: `1.5px solid ${COLORS.border}`, fontSize: 13, color: COLORS.text, background: COLORS.surface, outline: 'none' }}
              />
              <button onClick={addSlot} style={{ padding: '9px 16px', borderRadius: 10, border: 'none', background: COLORS.primary, color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                + 추가
              </button>
            </div>
          </div>

          {/* Blocked dates */}
          <div style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: COLORS.text, marginBottom: 10 }}>차단 날짜</div>
            {blockedDates.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {blockedDates.map(b => (
                  <div key={b.id} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 10px', borderRadius: 20, background: '#fff0f0', border: `1px solid #fecaca` }}>
                    <span style={{ fontSize: 12, color: COLORS.dangerText }}>{b.date}</span>
                    <button onClick={() => removeBlockedDate(b.id)} style={{ background: 'none', border: 'none', color: COLORS.dangerText, cursor: 'pointer', fontSize: 14, lineHeight: 1, padding: '0 0 0 2px' }}>×</button>
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="date"
                value={newBlockedDate}
                onChange={e => setNewBlockedDate(e.target.value)}
                style={{ flex: 1, padding: '9px 12px', borderRadius: 10, border: `1.5px solid ${COLORS.border}`, fontSize: 13, color: COLORS.text, background: COLORS.surface, outline: 'none' }}
              />
              <button onClick={addBlockedDate} style={{ padding: '9px 16px', borderRadius: 10, border: 'none', background: COLORS.dangerDark, color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                추가
              </button>
            </div>
          </div>

          {error && <div style={{ fontSize: 13, color: COLORS.dangerText, marginBottom: 12 }}>{error}</div>}

          <button
            onClick={handleSave}
            disabled={saving}
            style={{ width: '100%', padding: '13px 0', borderRadius: 12, border: 'none', background: saving ? COLORS.border : COLORS.primary, color: saving ? COLORS.textMuted : '#fff', fontSize: 15, fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', transition: 'background 0.2s' }}
          >
            {saving ? '저장 중...' : '저장'}
          </button>
        </div>
      </div>
    </div>
  );
}
