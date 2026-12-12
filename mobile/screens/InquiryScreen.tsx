import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Linking, Platform, RefreshControl, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { inquiryApi } from '../src/api/inquiryApi';
import { bookingApi } from '../src/api/bookingApi';
import { useAuth } from '../store/AuthContext';
import { COLORS } from '../constants/colors';
import { FONT, RADIUS, SPACING } from '../constants/layout';
import { WEB_ORIGIN } from '../constants/config';
import { BOOKING_CODE_BY_SHOOT_TYPE, shootTypeLabel } from '../constants/shootTypes';
import EmptyState from '../components/EmptyState';
import { apiErrorMessage } from '../utils/errorMessage';

/**
 * 문의함 — 웹 /inbox(InquiryInboxPage)와 같은 규칙 (DESIGN_PROMPT_easy-to-use.md).
 * 상태: 예약됨(같은 이메일 예약, 취소·거절 제외) > 답장함(이 기기에 기록) > 새 문의(안 읽음) > 답장 전.
 * "답장함"은 서버에 칸이 없어 기기에만 저장한다 — 웹과 같은 키 이름(inquiry_replied_{회원}).
 */
const repliedKey = (memberId) => `inquiry_replied_${memberId}`;

const STATUS_META = {
  new:     { label: '새 문의', bg: COLORS.primary, color: COLORS.white },
  todo:    { label: '답장 전', bg: COLORS.tagBg, color: COLORS.textPrimary },
  replied: { label: '답장함',  bg: COLORS.tagBg, color: COLORS.textSecondary },
  booked:  { label: '예약됨',  bg: COLORS.successTonal, color: COLORS.successText },
};

const FILTERS = [
  { key: 'all', label: '전체' },
  { key: 'todo', label: '답장 전' },
  { key: 'replied', label: '답장함' },
  { key: 'booked', label: '예약됨' },
];

const statusOf = (inq, replied: Set<number>, booked: Set<string>) =>
  booked.has((inq.senderEmail || '').toLowerCase()) ? 'booked'
    : replied.has(inq.id) ? 'replied'
    : !inq.isRead ? 'new' : 'todo';

const inFilter = (status: string, filter: string) =>
  filter === 'all' || (filter === 'todo' ? status === 'new' || status === 'todo' : status === filter);

function bookingLink(inq, profileName) {
  if (!profileName) return '';
  const code = BOOKING_CODE_BY_SHOOT_TYPE[inq.shootType];
  return `${WEB_ORIGIN}/booking/${profileName}${code ? `?shootType=${code}` : ''}`;
}

function replyMailto(inq, user) {
  const link = bookingLink(inq, user?.profileName);
  const body = [
    `안녕하세요 ${inq.senderName}님, ${user?.name || ''}입니다.`,
    '문의 주셔서 감사해요.',
    '',
    link ? `아래 링크에서 원하시는 날짜와 시간을 바로 고르실 수 있어요.\n${link}` : '',
    '',
    '---',
    `보내 주신 문의: ${inq.message}`,
  ].join('\n');
  return `mailto:${inq.senderEmail}?subject=${encodeURIComponent(`[촬영 문의 답장] ${user?.name || ''}`)}&body=${encodeURIComponent(body)}`;
}

const formatDate = (v) => {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}월 ${d.getDate()}일`;
};

export default function InquiryScreen() {
  const { user } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [replied, setReplied] = useState<Set<number>>(new Set());
  const [booked, setBooked] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!user?.id) return;
    try {
      const list = await inquiryApi.getInbox(user.id);
      setItems(Array.isArray(list) ? list : []);
      setError('');
    } catch (e: any) {
      setError(apiErrorMessage(e, '문의를 불러오지 못했어요. 당겨서 다시 시도해 주세요.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
    // 예약됨 판정은 실패해도 문의함은 그대로
    bookingApi.getMyBookings()
      .then(list => setBooked(new Set((Array.isArray(list) ? list : [])
        .filter(b => b.clientEmail && b.status !== 'CANCELLED' && b.status !== 'REJECTED')
        .map(b => b.clientEmail.toLowerCase()))))
      .catch(() => {});
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    AsyncStorage.getItem(repliedKey(user.id))
      .then(raw => { if (raw) setReplied(new Set(JSON.parse(raw))); })
      .catch(() => {});
    load();
  }, [user?.id, load]);

  const flash = (text) => {
    setNotice(text);
    setTimeout(() => setNotice(''), 2200);
  };

  const setRepliedFor = (id: number, on: boolean) => {
    setReplied(prev => {
      const next = new Set(prev);
      if (on) next.add(id); else next.delete(id);
      AsyncStorage.setItem(repliedKey(user?.id), JSON.stringify([...next])).catch(() => {});
      return next;
    });
  };

  const toggleOpen = (inq) => {
    setOpenId(prev => (prev === inq.id ? null : inq.id));
    if (!inq.isRead) {
      setItems(prev => prev.map(i => (i.id === inq.id ? { ...i, isRead: true } : i)));
      inquiryApi.markRead(inq.id).catch(() => {});
    }
  };

  const reply = async (inq) => {
    try {
      await Linking.openURL(replyMailto(inq, user));
      setRepliedFor(inq.id, true);
    } catch {
      Alert.alert('메일 앱을 열지 못했어요', `${inq.senderEmail} 로 직접 답장해 주세요.`);
    }
  };

  const copyLink = async (inq) => {
    const link = bookingLink(inq, user?.profileName);
    await Clipboard.setStringAsync(link);
    flash('예약 링크를 복사했어요');
  };

  const remove = (inq) => {
    const run = async () => {
      try {
        await inquiryApi.remove(inq.id);
        setItems(prev => prev.filter(i => i.id !== inq.id));
      } catch (e) {
        Alert.alert('삭제하지 못했어요', apiErrorMessage(e, '잠시 뒤 다시 시도해 주세요.'));
      }
    };
    // react-native-web 에서는 Alert 확인 창이 뜨지 않는다 — 웹 번들에선 바로 지운다
    if (Platform.OS === 'web') { run(); return; }
    Alert.alert('문의 삭제', `${inq.senderName}님의 문의를 삭제할까요? 되돌릴 수 없어요.`, [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: run },
    ]);
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color={COLORS.primary} /></View>;
  }

  const withStatus = items.map(i => ({ ...i, _status: statusOf(i, replied, booked) }));
  const countOf = (k) => withStatus.filter(i => inFilter(i._status, k)).length;
  const shown = withStatus.filter(i => inFilter(i._status, filter));

  const renderItem = ({ item }) => {
    const meta = STATUS_META[item._status];
    const open = openId === item.id;
    const type = shootTypeLabel(item.shootType);
    return (
      <View style={[styles.card, !item.isRead && styles.cardUnread]}>
        <TouchableOpacity onPress={() => toggleOpen(item)} accessibilityRole="button"
          accessibilityState={{ expanded: open }} accessibilityLabel={`${item.senderName} 문의, ${meta.label}`}>
          <View style={styles.cardTop}>
            <Text style={styles.sender} numberOfLines={1}>{item.senderName}</Text>
            <View style={[styles.badge, { backgroundColor: meta.bg }]}>
              <Text style={[styles.badgeText, { color: meta.color }]}>{meta.label}</Text>
            </View>
          </View>
          <Text style={styles.meta} numberOfLines={1}>
            {[type, item.shootDate, item.budget, formatDate(item.createdAt)].filter(Boolean).join(' · ')}
          </Text>
          <Text style={styles.message} numberOfLines={open ? undefined : 2}>{item.message}</Text>
          {item.sourceSeriesTitle ? (
            <Text style={styles.source} numberOfLines={1}>작업 보고 문의 · {item.sourceSeriesTitle}</Text>
          ) : null}
        </TouchableOpacity>

        {open ? (
          <View style={styles.actions}>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => reply(item)} accessibilityRole="button">
              <Text style={styles.primaryBtnText}>메일로 답장</Text>
            </TouchableOpacity>
            {user?.profileName ? (
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => copyLink(item)} accessibilityRole="button">
                <Text style={styles.secondaryBtnText}>예약 링크 복사</Text>
              </TouchableOpacity>
            ) : null}
            <View style={styles.subRow}>
              <TouchableOpacity onPress={() => setRepliedFor(item.id, !replied.has(item.id))} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.subAction}>{replied.has(item.id) ? '답장 전으로 되돌리기' : '답장했어요'}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => remove(item)} accessibilityRole="button" hitSlop={8}>
                <Text style={[styles.subAction, { color: COLORS.dangerText }]}>삭제</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.email} selectable>{item.senderEmail}</Text>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      <View style={styles.chips}>
        {FILTERS.map(f => {
          const active = filter === f.key;
          const n = f.key === 'all' ? withStatus.length : countOf(f.key);
          return (
            <TouchableOpacity key={f.key} onPress={() => setFilter(f.key)}
              style={[styles.chip, active && styles.chipActive]}
              accessibilityRole="button" accessibilityState={{ selected: active }}>
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{f.label} {n}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <FlatList
        data={shown}
        keyExtractor={i => String(i.id)}
        renderItem={renderItem}
        contentContainerStyle={shown.length ? styles.list : styles.emptyWrap}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
        ListEmptyComponent={
          <EmptyState
            icon="✉"
            title={filter === 'all' ? '아직 들어온 문의가 없어요' : '여기에 해당하는 문의가 없어요'}
            description={filter === 'all' ? '내 페이지에서 누군가 촬영을 문의하면 여기에 모여요.' : '다른 칩을 눌러 보세요.'}
          />
        }
      />
      {notice ? <View style={styles.toast}><Text style={styles.toastText}>{notice}</Text></View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: SPACING.md, paddingBottom: SPACING.sm },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: COLORS.tagBg, justifyContent: 'center' },
  chipActive: { backgroundColor: COLORS.primary },
  chipText: { fontSize: FONT.sm, fontWeight: '600', color: COLORS.textSecondary },
  chipTextActive: { color: COLORS.white },
  error: { marginHorizontal: SPACING.md, marginBottom: SPACING.sm, color: COLORS.dangerText, fontSize: FONT.sm },
  list: { padding: SPACING.md, paddingTop: SPACING.xs, gap: 10, paddingBottom: 40 },
  emptyWrap: { flexGrow: 1 },
  card: { backgroundColor: COLORS.white, borderRadius: RADIUS.card, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.lg },
  cardUnread: { borderColor: COLORS.primary },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  sender: { flex: 1, fontSize: FONT.lg, fontWeight: '700', color: COLORS.textPrimary },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  badgeText: { fontSize: FONT.xs, fontWeight: '700' },
  meta: { fontSize: FONT.xs, color: COLORS.textMuted, marginBottom: 6 },
  message: { fontSize: FONT.md, lineHeight: 21, color: COLORS.textSecondary },
  source: { marginTop: 6, fontSize: FONT.xs, color: COLORS.textMuted },
  actions: { marginTop: SPACING.md, gap: 8 },
  primaryBtn: { minHeight: 44, borderRadius: 22, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: COLORS.white, fontSize: FONT.md, fontWeight: '700' },
  secondaryBtn: { minHeight: 44, borderRadius: 22, backgroundColor: COLORS.tagBg, alignItems: 'center', justifyContent: 'center' },
  secondaryBtnText: { color: COLORS.textPrimary, fontSize: FONT.md, fontWeight: '600' },
  subRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4, paddingTop: 4 },
  subAction: { fontSize: FONT.sm, fontWeight: '600', color: COLORS.textSecondary, paddingVertical: 6 },
  email: { fontSize: FONT.xs, color: COLORS.textHint, paddingHorizontal: 4 },
  toast: { position: 'absolute', left: 24, right: 24, bottom: 24, backgroundColor: COLORS.primary, borderRadius: 12, padding: 12, alignItems: 'center' },
  toastText: { color: COLORS.white, fontSize: FONT.sm, fontWeight: '600' },
});
