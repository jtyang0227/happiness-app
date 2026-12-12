import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import {
  Alert, SectionList, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import { bookingApi } from '../src/api/bookingApi';
import { COLORS } from '../constants/colors';
import { FONT, RADIUS, SPACING } from '../constants/layout';
import EmptyState from '../components/EmptyState';
import { ChecklistSection, PaymentSection, isDeliveryDeadlineNear } from '../components/BookingWorkSection';
import { apiErrorMessage } from '../utils/errorMessage';

const SHOOT_LABELS = {
  WEDDING: '웨딩', SNAP: '스냅', PROFILE: '프로필',
  MATERNITY: '만삭', NEWBORN: '신생아', COMMERCIAL: '상업', CUSTOM: '협의',
};

const SECTION_ORDER = [
  { key: 'REQUESTED', title: '대기 중' },
  { key: 'CONFIRMED', title: '확정됨' },
  { key: 'COMPLETED', title: '완료' },
  { key: 'CANCELLED', title: '취소/거절' },
];

// 웹 BookingDashboard와 같은 규칙 — 미수금 = 확정 예약 중 계약금·잔금 어느 한쪽이라도 미수령
const isUnpaid = b => b.status === 'CONFIRMED' && (b.depositStatus === 'PENDING' || b.balanceStatus === 'PENDING');
const FILTERS = [
  { key: 'all', label: '전체', test: () => true },
  { key: 'requested', label: '대기 중', test: b => b.status === 'REQUESTED' },
  { key: 'unpaid', label: '미수금', test: isUnpaid },
];

function formatDate(dateStr) {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

export default function BookingScreen({ navigation, route }: { navigation?: any; route?: any }) {
  const [bookings, setBookings] = useState([]);
  const [filter, setFilter] = useState(route?.params?.filter || 'all');
  // 업무 탭 카드에서 다시 들어오면 그 카드의 보기로
  useEffect(() => { if (route?.params?.filter) setFilter(route.params.filter); }, [route?.params?.filter]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    bookingApi.getMyBookings()
      .then(data => setBookings(Array.isArray(data) ? data : []))
      .catch(() => setBookings([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleConfirm = (id) => {
    Alert.alert('예약 확정', '이 예약을 확정하시겠습니까?', [
      { text: '취소', style: 'cancel' },
      {
        text: '확정',
        onPress: async () => {
          setActionLoading(id);
          try {
            await bookingApi.confirmBooking(id);
            load();
          } catch (e) {
            Alert.alert('오류', apiErrorMessage(e, '확정 처리에 실패했습니다.'));
          } finally {
            setActionLoading(null);
          }
        },
      },
    ]);
  };

  const handleReject = (id) => {
    Alert.alert('예약 거절', '이 예약을 거절하시겠습니까?', [
      { text: '취소', style: 'cancel' },
      {
        text: '거절', style: 'destructive',
        onPress: async () => {
          setActionLoading(id);
          try {
            await bookingApi.rejectBooking(id);
            load();
          } catch (e) {
            Alert.alert('오류', apiErrorMessage(e, '거절 처리에 실패했습니다.'));
          } finally {
            setActionLoading(null);
          }
        },
      },
    ]);
  };

  // 체크리스트·수금 저장 응답(BookingResponse)으로 해당 예약만 교체 — 목록 전체를 다시 불러오지 않는다
  const replaceBooking = (updated) => {
    if (!updated?.id) return;
    setBookings(prev => prev.map(b => (b.id === updated.id ? { ...b, ...updated } : b)));
  };

  const openAvailabilitySettings = () => {
    navigation.navigate && navigation.navigate('AvailabilitySettings');
  };
  // 가용 시간 설정은 공통 헤더 오른쪽에 (예전 자체 헤더는 뒤로 가기·노치 여백이 없었다)
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity onPress={openAvailabilitySettings} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button" accessibilityLabel="가용 시간 설정">
          <Text style={styles.settingsLink}>설정</Text>
        </TouchableOpacity>
      ),
    });
  });


  const activeFilter = FILTERS.find(f => f.key === filter) || FILTERS[0];
  const visible = bookings.filter(activeFilter.test);
  const sections = SECTION_ORDER
    .map(s => ({ ...s, data: visible.filter(b => b.status === s.key) }))
    .filter(s => s.data.length > 0);

  if (!loading && bookings.length === 0) {
    return (
      <View style={{ flex: 1 }}>
        <EmptyState
          icon="📅"
          title="예약이 없습니다"
          description="가용 시간을 설정해두면 클라이언트가 예약을 요청할 수 있어요"
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <View style={styles.filterRow} accessibilityRole="tablist">
        {FILTERS.map(f => {
          const n = bookings.filter(f.test).length;
          const on = f.key === filter;
          return (
            <TouchableOpacity key={f.key} onPress={() => setFilter(f.key)}
              style={[styles.chip, on && styles.chipOn]}
              accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{f.label} {n}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <SectionList
        sections={sections}
        ListEmptyComponent={loading ? null : (
          <Text style={styles.emptyFilter}>
            {filter === 'unpaid' ? '받을 돈이 남은 예약이 없어요.' : '이 보기에 해당하는 예약이 없어요.'}
          </Text>
        )}
        keyExtractor={item => String(item.id)}
        refreshing={loading}
        onRefresh={load}
        contentContainerStyle={styles.list}
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectionTitle}>{section.title} ({section.data.length})</Text>
        )}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.titleRow}>
              <Text style={styles.shootType}>{SHOOT_LABELS[item.shootType] || item.shootType || '촬영'}</Text>
              {item.status === 'CONFIRMED' && isDeliveryDeadlineNear(item.deliveryDeadline) && (
                <Text style={styles.deadlineBadge}>납품 임박</Text>
              )}
            </View>
            <Text style={styles.meta}>{formatDate(item.shootDate)} {item.shootTime ? `· ${item.shootTime}` : ''}</Text>
            <Text style={styles.client}>{item.clientName || '-'}</Text>
            {item.clientPhone ? <Text style={styles.meta}>{item.clientPhone}</Text> : null}
            {item.memo ? <Text style={styles.memo}>{item.memo}</Text> : null}

            {item.status === 'REQUESTED' && (
              <View style={styles.actions}>
                <TouchableOpacity
                  style={[styles.actionBtn, styles.confirmBtn]}
                  disabled={actionLoading === item.id}
                  onPress={() => handleConfirm(item.id)}
                >
                  <Text style={styles.confirmBtnText}>확정</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionBtn, styles.rejectBtn]}
                  disabled={actionLoading === item.id}
                  onPress={() => handleReject(item.id)}
                >
                  <Text style={styles.rejectBtnText}>거절</Text>
                </TouchableOpacity>
              </View>
            )}

            {item.status === 'CONFIRMED' && (
              <>
                <ChecklistSection booking={item} onUpdate={replaceBooking} />
                <PaymentSection booking={item} onUpdate={replaceBooking} />
              </>
            )}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  settingsLink: { fontSize: FONT.sm, fontWeight: '600', color: COLORS.primary, marginRight: SPACING.md },
  list: { padding: SPACING.md, paddingTop: 0, paddingBottom: 40 },
  filterRow: { flexDirection: 'row', gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingTop: SPACING.md, paddingBottom: SPACING.xs },
  chip: { paddingHorizontal: 14, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.border },
  chipOn: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: FONT.sm, fontWeight: '600', color: COLORS.textSecondary },
  chipTextOn: { color: COLORS.white },
  emptyFilter: { fontSize: FONT.sm, color: COLORS.textMuted, textAlign: 'center', marginTop: SPACING.xl },
  sectionTitle: { fontSize: FONT.sm, fontWeight: '700', color: COLORS.textMuted, marginTop: SPACING.md, marginBottom: SPACING.sm },
  card: {
    backgroundColor: COLORS.white, borderRadius: RADIUS.card,
    padding: SPACING.lg, marginBottom: SPACING.sm,
    borderWidth: 1, borderColor: COLORS.border,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  shootType: { fontSize: FONT.base, fontWeight: '700', color: COLORS.textPrimary },
  deadlineBadge: {
    fontSize: 11, fontWeight: '700', color: '#B45309',
    backgroundColor: 'rgba(180,83,9,0.10)', borderRadius: RADIUS.sm,
    paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden',
  },
  meta: { fontSize: FONT.sm, color: COLORS.textSecondary, marginBottom: 2 },
  client: { fontSize: FONT.sm, fontWeight: '600', color: COLORS.textPrimary, marginBottom: 2 },
  memo: {
    fontSize: FONT.sm - 1, color: COLORS.textMuted, marginTop: SPACING.xs,
    padding: SPACING.sm, backgroundColor: COLORS.bg, borderRadius: RADIUS.sm, lineHeight: 18,
  },
  actions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.md },
  actionBtn: { flex: 1, paddingVertical: 10, borderRadius: RADIUS.sm, alignItems: 'center' },
  confirmBtn: { backgroundColor: COLORS.primary },  // 흰 글자 + 초록(#00C471)은 대비 2.3:1이라 검정으로
  confirmBtnText: { color: '#fff', fontWeight: '700', fontSize: FONT.sm },
  rejectBtn: { borderWidth: 1.5, borderColor: COLORS.danger, backgroundColor: COLORS.white },
  rejectBtnText: { color: COLORS.dangerText, fontWeight: '700', fontSize: FONT.sm },
});
