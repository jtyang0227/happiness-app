import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { inquiryApi } from '../src/api/inquiryApi';
import { bookingApi } from '../src/api/bookingApi';
import { deliveryApi } from '../src/api/deliveryApi';
import { meetApi } from '../services/api';
import { useAuth } from '../store/AuthContext';
import { COLORS } from '../constants/colors';
import { FONT, RADIUS, SPACING } from '../constants/layout';
import { TYPE_META, formatDayLabel, loadScheduleEvents, localKey, type ScheduleEvent } from '../utils/scheduleEvents';

/**
 * 업무 탭 — 웹 /workspace "한눈에"와 같은 규칙 (DESIGN_PROMPT_easy-to-use.md, 시안 A).
 * 처리할 것이 있는 카드만 크게, 0인 것은 한 줄로 접고, 아래에 오늘부터 7일 일정.
 * 기존 API를 병렬로 부르고 하나가 실패해도 나머지는 보인다(실패한 것은 "—").
 */
const DAYS_AHEAD = 7;

const SUMMARY = [
  { key: 'inquiry',           label: '새 문의',            short: '문의',     hint: '문의 확인하기',  screen: 'Inquiry' },
  { key: 'bookingRequests',   label: '예약 요청',          short: '예약 요청', hint: '확정·거절하기',  screen: 'Booking', params: { filter: 'requested' } },
  { key: 'unpaid',            label: '미수금 예약',        short: '미수금',   hint: '수금 확인하기',  screen: 'Booking', params: { filter: 'unpaid' } },
  { key: 'deliveriesWaiting', label: '고객 확인 대기 납품', short: '납품',     hint: '납품 보기',     screen: 'Delivery' },
  { key: 'meets',             label: '응답 대기 약속',      short: '약속',     hint: '약속 보기',     screen: 'Meets' },
];

const SHORTCUTS = [
  { label: '문의함', screen: 'Inquiry' },
  { label: '예약 관리', screen: 'Booking' },
  { label: '일정', screen: 'Schedule' },
  { label: '약속', screen: 'Meets' },
  { label: '납품', screen: 'Delivery' },
];

export default function WorkspaceScreen({ navigation }: { navigation?: any }) {
  const { user } = useAuth();
  // undefined = 로딩 중, null = 실패, number = 값
  const [counts, setCounts] = useState<Record<string, number | null | undefined>>({});
  const [events, setEvents] = useState<ScheduleEvent[] | null>(null);
  const [scheduleError, setScheduleError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user?.id) return;
    const num = (r, pick) => (r.status === 'fulfilled' ? pick(r.value) : null);
    const countsP = Promise.allSettled([
      inquiryApi.getUnreadCount(user.id),
      bookingApi.getMyBookings('REQUESTED'),
      bookingApi.getMyBookings('CONFIRMED'),
      deliveryApi.getMyList(),
      meetApi.getPendingCount(),
    ]).then(([inq, requested, confirmed, deliveries, meets]) => {
      setCounts({
        inquiry: num(inq, v => v?.count ?? 0),
        bookingRequests: num(requested, v => (Array.isArray(v) ? v.length : 0)),
        unpaid: num(confirmed, v => (Array.isArray(v) ? v : [])
          .filter(b => b.depositStatus === 'PENDING' || b.balanceStatus === 'PENDING').length),
        deliveriesWaiting: num(deliveries, v => (Array.isArray(v) ? v : [])
          .filter(d => d.status === 'PENDING' || d.status === 'REVIEWED').length),
        meets: num(meets, v => v || 0),
      });
    });
    const scheduleP = loadScheduleEvents(user.id).then(({ events: all, failed }) => {
      const start = new Date();
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + DAYS_AHEAD - 1);
      const from = localKey(start);
      const to = localKey(end);
      setEvents(all.filter(e => e.dateKey >= from && e.dateKey <= to));
      setScheduleError(failed.length ? `${failed.join('·')} 일정을 불러오지 못했어요.` : '');
    });
    await Promise.all([countsP, scheduleP]);
    setRefreshing(false);
  }, [user?.id]);

  // 탭에 돌아올 때마다 새로 — 다른 화면에서 문의를 읽거나 예약을 확정하면 숫자가 바로 맞는다
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const loaded = SUMMARY.every(s => counts[s.key] !== undefined);
  const active = SUMMARY.filter(s => typeof counts[s.key] === 'number' && counts[s.key] > 0);
  const failed = SUMMARY.filter(s => counts[s.key] === null);
  const zero = SUMMARY.filter(s => counts[s.key] === 0);
  const allZero = loaded && zero.length === SUMMARY.length;

  const today = new Date();
  const todayKey = localKey(today);
  const tomorrowKey = localKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
  const grouped = (events || []).reduce((acc, e) => {
    (acc[e.dateKey] = acc[e.dateKey] || []).push(e);
    return acc;
  }, {} as Record<string, ScheduleEvent[]>);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
    >
      <Text style={styles.lead}>오늘 처리할 일을 모아 봤어요</Text>

      {!loaded ? (
        <View style={styles.cardGrid}>
          {[0, 1].map(i => <View key={i} style={[styles.card, styles.skeleton]} />)}
        </View>
      ) : allZero ? (
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>아직 들어온 일이 없어요</Text>
          <Text style={styles.panelBody}>누군가 내 페이지에서 촬영을 문의하거나 예약하면 여기에 모여요.</Text>
        </View>
      ) : (
        <>
          {active.length > 0 ? (
            <View style={styles.cardGrid}>
              {active.map(s => (
                <TouchableOpacity key={s.key} style={styles.card} onPress={() => navigation.navigate(s.screen, (s as any).params)}
                  accessibilityRole="button" accessibilityLabel={`${s.label} ${counts[s.key]}건, ${s.hint}`}>
                  <Text style={styles.cardLabel}>{s.label}</Text>
                  <Text style={styles.cardValue}>{counts[s.key]}</Text>
                  <Text style={styles.cardHint}>{s.hint} →</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          {zero.length > 0 ? (
            <Text style={styles.zeroLine}>처리할 것 없음 · {zero.map(s => s.short).join(' · ')}</Text>
          ) : null}
          {failed.length > 0 ? (
            <Text style={styles.failLine}>불러오지 못함 · {failed.map(s => s.short).join(' · ')} (당겨서 다시)</Text>
          ) : null}
        </>
      )}

      <Text style={styles.sectionTitle}>다가오는 7일</Text>
      {scheduleError ? <Text style={styles.failLine}>{scheduleError}</Text> : null}
      {events === null ? (
        <View style={[styles.eventRow, styles.skeleton, { height: 56 }]} />
      ) : events.length === 0 ? (
        <Text style={styles.emptyLine}>7일 안에 잡힌 일정이 없어요</Text>
      ) : (
        Object.keys(grouped).map(key => (
          <View key={key} style={styles.dayGroup}>
            <Text style={styles.dayLabel}>{formatDayLabel(key, todayKey, tomorrowKey)}</Text>
            {grouped[key].map(e => {
              const meta = TYPE_META[e.type];
              return (
                <TouchableOpacity key={e.id} style={styles.eventRow}
                  onPress={() => navigation.navigate(e.target.screen, e.target.params)}
                  accessibilityRole="button" accessibilityLabel={`${meta.label} ${e.title} ${e.time}`}>
                  <View style={[styles.stripe, { backgroundColor: meta.color }]} />
                  <Text style={styles.eventTime}>{e.time || '종일'}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eventTitle} numberOfLines={1}>{e.title}</Text>
                    {e.subtitle ? <Text style={styles.eventSub} numberOfLines={1}>{e.subtitle}</Text> : null}
                  </View>
                  <Text style={[styles.eventType, { color: meta.color }]}>{meta.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ))
      )}

      <View style={styles.shortcuts}>
        {SHORTCUTS.map(s => (
          <TouchableOpacity key={s.screen} style={styles.shortcut} onPress={() => navigation.navigate(s.screen)} accessibilityRole="button">
            <Text style={styles.shortcutText}>{s.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: SPACING.lg, paddingBottom: 48 },
  lead: { fontSize: FONT.md, color: COLORS.textMuted, marginBottom: SPACING.md },
  cardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: {
    flexGrow: 1, flexBasis: '45%', minHeight: 104, padding: SPACING.lg, borderRadius: RADIUS.card,
    backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.primary, gap: 4,
  },
  skeleton: { backgroundColor: COLORS.borderLight, borderColor: COLORS.borderLight },
  cardLabel: { fontSize: FONT.sm, color: COLORS.textMuted },
  cardValue: { fontSize: 28, fontWeight: '800', color: COLORS.textPrimary, fontVariant: ['tabular-nums'] },
  cardHint: { fontSize: FONT.xs, fontWeight: '600', color: COLORS.textPrimary },
  zeroLine: { marginTop: SPACING.md, fontSize: FONT.sm, color: COLORS.textMuted },
  failLine: { marginTop: SPACING.sm, fontSize: FONT.sm, color: COLORS.dangerText },
  panel: { backgroundColor: COLORS.white, borderRadius: RADIUS.card, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.lg },
  panelTitle: { fontSize: FONT.lg, fontWeight: '800', color: COLORS.textPrimary },
  panelBody: { marginTop: 6, fontSize: FONT.md, lineHeight: 21, color: COLORS.textSecondary },
  sectionTitle: { marginTop: SPACING.xl, marginBottom: SPACING.sm, fontSize: FONT.lg, fontWeight: '800', color: COLORS.textPrimary },
  emptyLine: { fontSize: FONT.md, color: COLORS.textMuted, paddingVertical: SPACING.sm },
  dayGroup: { marginBottom: SPACING.md },
  dayLabel: { fontSize: FONT.sm, fontWeight: '700', color: COLORS.textMuted, marginBottom: 6 },
  eventRow: {
    flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: 56, marginBottom: 6,
    backgroundColor: COLORS.white, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.border,
    paddingRight: SPACING.md, overflow: 'hidden',
  },
  stripe: { width: 4, alignSelf: 'stretch' },
  eventTime: { width: 44, fontSize: FONT.sm, fontWeight: '700', color: COLORS.textPrimary, fontVariant: ['tabular-nums'] },
  eventTitle: { fontSize: FONT.md, fontWeight: '700', color: COLORS.textPrimary },
  eventSub: { fontSize: FONT.xs, color: COLORS.textMuted, marginTop: 2 },
  eventType: { fontSize: FONT.xs, fontWeight: '700' },
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: SPACING.lg },
  shortcut: { minHeight: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: COLORS.tagBg, justifyContent: 'center' },
  shortcutText: { fontSize: FONT.sm, fontWeight: '600', color: COLORS.textPrimary },
});
