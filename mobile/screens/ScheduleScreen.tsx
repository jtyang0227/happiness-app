import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, SectionList, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import { useAuth } from '../store/AuthContext';
import { COLORS } from '../constants/colors';
import { FONT, RADIUS, SPACING } from '../constants/layout';
import EmptyState from '../components/EmptyState';
import { TYPE_META, formatDayLabel, loadScheduleEvents, localKey } from '../utils/scheduleEvents';

// 웹 IntegratedCalendarPage(/calendar)와 같은 규칙(병합은 utils/scheduleEvents.ts — 업무 탭과 공유).
// 모바일은 달력 그리드 대신 "오늘 / 이번 주 / 이후" 일정 목록으로 보여준다 (지난 일정은 제외).

export default function ScheduleScreen({ navigation }: { navigation?: any }) {
  const { user } = useAuth();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [partialError, setPartialError] = useState('');

  const load = useCallback(async () => {
    const { events: merged, failed } = await loadScheduleEvents(user?.id);
    setEvents(merged);
    setPartialError(failed.length
      ? `${failed.join('·')} 일정을 불러오지 못했어요. 나머지 일정은 정상 표시됩니다.`
      : '');
    setLoading(false);
    setRefreshing(false);
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const today = new Date();
  const todayKey = localKey(today);
  const weekEnd = new Date(today);
  weekEnd.setDate(today.getDate() + 6);
  const weekEndKey = localKey(weekEnd);

  const upcoming = events.filter(e => e.dateKey >= todayKey);
  const sections = [
    { key: 'today', title: '오늘', data: upcoming.filter(e => e.dateKey === todayKey) },
    { key: 'week', title: '이번 주', data: upcoming.filter(e => e.dateKey > todayKey && e.dateKey <= weekEndKey) },
    { key: 'later', title: '이후', data: upcoming.filter(e => e.dateKey > weekEndKey) },
  ].filter(s => s.data.length > 0);

  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator style={{ marginTop: 48 }} size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.legend}>
        {Object.values(TYPE_META).map(m => (
          <View key={m.label} style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: m.color }]} />
            <Text style={styles.legendText}>{m.label}</Text>
          </View>
        ))}
      </View>
      {partialError ? <Text style={styles.partialError}>{partialError}</Text> : null}

      <SectionList
        sections={sections}
        keyExtractor={item => item.id}
        refreshing={refreshing}
        onRefresh={() => { setRefreshing(true); load(); }}
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectionTitle}>{section.title} ({section.data.length})</Text>
        )}
        renderItem={({ item }) => {
          const meta = TYPE_META[item.type];
          return (
            <TouchableOpacity
              style={styles.card}
              onPress={() => navigation.navigate(item.target.screen, item.target.params)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`${meta.label} ${item.title}`}
            >
              <View style={[styles.stripe, { backgroundColor: meta.color }]} />
              <View style={styles.cardBody}>
                <Text style={styles.when}>
                  {formatDayLabel(item.dateKey, todayKey)}{item.time ? ` · ${item.time}` : ''}
                </Text>
                <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
                {item.subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{item.subtitle}</Text> : null}
              </View>
              <Text style={[styles.typeBadge, { color: meta.color }]}>{meta.label}</Text>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <EmptyState
            icon="📅"
            title="다가오는 일정이 없어요"
            description="확정된 예약·약속과 예정된 모임이 여기에 모입니다"
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  legend: { flexDirection: 'row', gap: SPACING.md, paddingHorizontal: SPACING.lg, paddingTop: SPACING.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: FONT.sm - 1, color: COLORS.textSecondary },
  partialError: {
    marginHorizontal: SPACING.md, marginTop: SPACING.sm, padding: SPACING.sm,
    fontSize: FONT.sm - 1, color: '#B45309',
    backgroundColor: 'rgba(180,83,9,0.08)', borderRadius: RADIUS.sm,
  },
  list: { padding: SPACING.md, paddingBottom: 40, flexGrow: 1 },
  sectionTitle: {
    fontSize: FONT.sm, fontWeight: '700', color: COLORS.textMuted,
    marginTop: SPACING.md, marginBottom: SPACING.sm,
  },
  card: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: COLORS.white, borderRadius: RADIUS.card,
    borderWidth: 1, borderColor: COLORS.border,
    marginBottom: SPACING.sm, overflow: 'hidden',
  },
  stripe: { width: 4, alignSelf: 'stretch' },
  cardBody: { flex: 1, paddingVertical: SPACING.md, paddingHorizontal: SPACING.md },
  when: { fontSize: FONT.sm - 1, color: COLORS.textSecondary, marginBottom: 2 },
  title: { fontSize: FONT.base, fontWeight: '700', color: COLORS.textPrimary },
  subtitle: { fontSize: FONT.sm - 1, color: COLORS.textMuted, marginTop: 2 },
  typeBadge: { fontSize: FONT.sm - 1, fontWeight: '700', paddingHorizontal: SPACING.md },
});
