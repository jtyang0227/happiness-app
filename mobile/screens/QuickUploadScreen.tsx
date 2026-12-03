import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Platform,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { photoApi, seriesApi } from '../services/api';
import { useAuth } from '../store/AuthContext';
import { COLORS } from '../constants/colors';
import { RADIUS, SPACING, FONT } from '../constants/layout';
import { ensureLibraryAccess } from '../utils/uploadImage';

/**
 * 사진 올리기 v2 "고르면 끝" (PLANNING_easy-photo-upload-v2.md, 시안 A) — 하단 ＋ 탭.
 * 탭을 누르면 사진첩이 바로 열리고(처음 한 번은 안내 먼저), 고른 사진은 바로 POST /photos/quick 으로 올라간다.
 * 입력 칸 없음 · 여러 장 · 자르기 강제 없음. 끝나면 올린 사진 보기 / 작업으로 묶기 / 되돌리기.
 * 기존 PhotoFormScreen은 사진 수정 전용으로 남는다.
 */

type Status = 'waiting' | 'uploading' | 'done' | 'error' | 'removed';
interface Item { key: string; uri: string; name: string; mime: string; status: Status; progress: number; error: string; photo: any }

const INTRO_KEY = 'upload_intro_seen_v2';
const MAX = 30;
const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
let seq = 0;

function errorText(err: any) {
  const status = err?.response?.status;
  const msg = err?.response?.data?.message;
  if (status === 401) return '로그인이 풀렸어요. 다시 로그인해 주세요.';
  if (status === 429) return '잠시 뒤에 다시 시도해 주세요.';
  if (typeof msg === 'string' && msg) return msg;
  if (!err?.response) return '연결이 끊겼어요. 다시 시도해 주세요.';
  return '올리지 못했어요. 다시 시도해 주세요.';
}

export default function QuickUploadScreen({ navigation }: { navigation?: any }) {
  const { user } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const itemsRef = useRef<Item[]>([]);
  const runningRef = useRef(false);
  const [running, setRunning] = useState(false);
  const [introSeen, setIntroSeen] = useState<boolean | null>(null);
  const [grouping, setGrouping] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [groupBusy, setGroupBusy] = useState(false);
  const [grouped, setGrouped] = useState(false);
  const [undoBusy, setUndoBusy] = useState(false);
  const [undone, setUndone] = useState<number | null>(null);
  const [notice, setNotice] = useState('');

  const commit = (next: Item[]) => { itemsRef.current = next; setItems(next); };
  const patch = (key: string, p: Partial<Item>) => commit(itemsRef.current.map(i => (i.key === key ? { ...i, ...p } : i)));

  useEffect(() => {
    AsyncStorage.getItem(INTRO_KEY).then(v => setIntroSeen(v === '1')).catch(() => setIntroSeen(false));
  }, []);

  const uploadOne = async (it: Item) => {
    patch(it.key, { status: 'uploading', progress: 0, error: '' });
    try {
      const fd = new FormData();
      fd.append('file', { uri: it.uri, name: it.name, type: it.mime } as any);
      fd.append('meta', JSON.stringify({}));
      const res = await photoApi.quickUpload(fd, pct => patch(it.key, { progress: Math.min(95, pct) }));
      patch(it.key, { status: 'done', progress: 100, photo: res?.data ?? null });
    } catch (err) {
      patch(it.key, { status: 'error', progress: 0, error: errorText(err) });
    }
  };

  const drain = async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    for (;;) {
      const targets = itemsRef.current.filter(i => i.status === 'waiting');
      if (targets.length === 0) break;
      let idx = 0;
      const worker = async () => { while (idx < targets.length) { const t = targets[idx++]; await uploadOne(t); } };
      await Promise.all([worker(), worker()]);
    }
    runningRef.current = false;
    setRunning(false);
  };

  const addAssets = (assets: ImagePicker.ImagePickerAsset[]) => {
    const busy = itemsRef.current.some(i => i.status === 'waiting' || i.status === 'uploading');
    const base = busy ? itemsRef.current : [];
    if (!busy) { setGrouped(false); setGrouping(false); setGroupTitle(''); setUndone(null); }
    const room = MAX - base.length;
    setNotice(assets.length > room ? `한 번에 ${MAX}장까지 올릴 수 있어요.` : '');
    const added: Item[] = assets.slice(0, Math.max(0, room)).map(a => {
      const name = a.fileName || a.uri.split('/').pop() || 'photo.jpg';
      const ext = name.split('.').pop()?.toLowerCase() || 'jpg';
      return {
        key: `m${Date.now()}_${seq++}`, uri: a.uri, name,
        mime: a.mimeType && MIME[a.mimeType.split('/')[1]] ? a.mimeType : (MIME[ext] || 'image/jpeg'),
        status: 'waiting', progress: 0, error: '', photo: null,
      };
    });
    if (added.length === 0) return;
    commit([...base, ...added]);
    void drain();
  };

  const pickFromLibrary = useCallback(async () => {
    if (!(await ensureLibraryAccess())) {
      Alert.alert('사진 접근 권한이 필요해요', '설정에서 사진 접근을 허용해 주세요.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: MAX,
      allowsEditing: false,
      quality: 0.9,   // iOS는 HEIC를 JPEG로 바꿔 준다
    });
    if (!result.canceled && result.assets?.length) addAssets(result.assets);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const takePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) { Alert.alert('카메라 권한이 필요해요', '설정에서 카메라 접근을 허용해 주세요.'); return; }
    const result = await ImagePicker.launchCameraAsync({ allowsEditing: false, quality: 0.9 });
    if (!result.canceled && result.assets?.length) addAssets(result.assets);
  };

  const confirmIntro = async () => {
    setIntroSeen(true);
    AsyncStorage.setItem(INTRO_KEY, '1').catch(() => {});
    await pickFromLibrary();
  };

  // ＋ 탭을 누르면 바로 사진첩 — 비어 있을 때만(올리는 중·결과를 보는 중엔 열지 않음)
  useFocusEffect(useCallback(() => {
    if (introSeen && itemsRef.current.length === 0 && user) void pickFromLibrary();
  }, [introSeen, user, pickFromLibrary]));

  const visible = items.filter(i => i.status !== 'removed');
  const done = items.filter(i => i.status === 'done');
  const failed = items.filter(i => i.status === 'error');
  const finished = items.length > 0 && !running && !items.some(i => i.status === 'waiting' || i.status === 'uploading');

  const retry = () => { commit(itemsRef.current.map(i => (i.status === 'error' ? { ...i, status: 'waiting', error: '' } : i))); void drain(); };
  const reset = () => { commit([]); setGrouped(false); setGrouping(false); setUndone(null); setNotice(''); };

  const viewPhotos = () => {
    const one = done.length === 1 ? done[0].photo : null;
    reset();
    if (one) navigation.navigate('PhotoDetail', { photo: one });
    else navigation.navigate('GalleryTab');
  };

  const group = async () => {
    const ids = done.map(i => i.photo?.id).filter(Boolean);
    if (ids.length < 2 || groupBusy) return;
    setGroupBusy(true);
    try {
      const s = await seriesApi.create({ title: groupTitle.trim() || `${ids.length}장 작업`, draft: true });
      const sid = s?.id ?? s?.data?.id;
      for (let i = 0; i < ids.length; i++) await seriesApi.addPhoto(sid, ids[i], i);
      setGrouped(true);
      setGrouping(false);
    } catch {
      Alert.alert('작업으로 묶지 못했어요', '사진은 올라갔어요. 내 작업에서 다시 묶어 주세요.');
    } finally {
      setGroupBusy(false);
    }
  };

  const undo = () => {
    Alert.alert(`방금 올린 ${done.length}장을 지울까요?`, '지운 사진은 되살릴 수 없어요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '지우기', style: 'destructive', onPress: async () => {
          setUndoBusy(true);
          let n = 0;
          for (const it of itemsRef.current.filter(i => i.status === 'done')) {
            try { await photoApi.remove(it.photo?.id); n++; patch(it.key, { status: 'removed' }); } catch { /* 사진 상세에서 지울 수 있다 */ }
          }
          setUndone(n);
          setUndoBusy(false);
        },
      },
    ]);
  };

  /* ── 처음 한 번 안내 / 비어 있음 ── */
  if (items.length === 0) {
    const first = introSeen === false;
    return (
      <View style={styles.screen}>
        <Text style={styles.title}>{first ? '사진을 고르면 바로 올라가요' : '사진 올리기'}</Text>
        <Text style={styles.sub}>입력할 칸은 없어요. 여러 장도 한 번에 고를 수 있어요.</Text>
        {first && (
          <View style={styles.steps}>
            {[
              ['1', '사진첩에서 고르기', `최대 ${MAX}장`],
              ['2', '알아서 정리돼요', '제목·비율·색은 자동, 장르는 나중에 바꿔도 돼요'],
              ['3', '실수했다면 되돌리기', '올린 직후 한 번에 지울 수 있어요'],
            ].map(([n, t, d]) => (
              <View key={n} style={styles.step}>
                <View style={styles.stepNum}><Text style={styles.stepNumText}>{n}</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.stepTitle}>{t}</Text>
                  <Text style={styles.stepDesc}>{d}</Text>
                </View>
              </View>
            ))}
          </View>
        )}
        {!!notice && <Text style={styles.notice}>{notice}</Text>}
        <View style={{ flex: 1 }} />
        <TouchableOpacity style={styles.primary} onPress={first ? confirmIntro : pickFromLibrary} accessibilityRole="button">
          <Text style={styles.primaryText}>사진 고르기</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.ghost} onPress={takePhoto} accessibilityRole="button">
          <Text style={styles.ghostText}>카메라로 찍기</Text>
        </TouchableOpacity>
      </View>
    );
  }

  let headline = `사진 올리는 중 · ${done.length}/${visible.length}`;
  let sub = '다른 탭으로 가도 계속 올라가요.';
  if (finished) {
    if (undone != null) { headline = `${undone}장을 지웠어요`; sub = '방금 올린 사진을 되돌렸어요.'; }
    else if (failed.length) { headline = done.length ? `${done.length}장 올림 · ${failed.length}장 실패` : `${failed.length}장을 올리지 못했어요`; sub = failed[0].error; }
    else if (grouped) { headline = '작업 초안으로 묶었어요'; sub = '웹의 내 작업에서 이야기를 쓰고 공개할 수 있어요.'; }
    else { headline = `${done.length}장을 올렸어요`; sub = '포트폴리오에 바로 보여요. 사진을 누르면 제목을 바꿀 수 있어요.'; }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Text style={styles.title} accessibilityLiveRegion="polite">{headline}</Text>
      {!!sub && <Text style={styles.sub}>{sub}</Text>}
      {!!notice && <Text style={styles.notice}>{notice}</Text>}

      <FlatList
        data={visible}
        keyExtractor={i => i.key}
        numColumns={3}
        style={{ flexGrow: 0, maxHeight: 360, marginTop: SPACING.md }}
        columnWrapperStyle={{ gap: 4 }}
        contentContainerStyle={{ gap: 4 }}
        renderItem={({ item }) => (
          <View style={styles.thumbWrap}>
            <Image source={{ uri: item.uri }} style={[styles.thumb, item.status === 'error' && { opacity: 0.4 }]} />
            {item.status !== 'done' && item.status !== 'error' && (
              <View style={styles.thumbOverlay}>
                {item.status === 'uploading'
                  ? <Text style={styles.thumbPct}>{item.progress}%</Text>
                  : <ActivityIndicator color={COLORS.white} size="small" />}
              </View>
            )}
            {item.status === 'done' && <View style={styles.check}><Text style={styles.checkText}>✓</Text></View>}
            {item.status === 'error' && <View style={[styles.check, { backgroundColor: COLORS.danger }]}><Text style={styles.checkText}>!</Text></View>}
          </View>
        )}
      />

      <View style={{ flex: 1 }} />

      {finished && grouping && (
        <View style={styles.groupRow}>
          <TextInput
            value={groupTitle} onChangeText={setGroupTitle} maxLength={100} autoFocus
            placeholder="어떤 촬영이었나요? 예: 제주 스냅" placeholderTextColor={COLORS.textMuted}
            style={styles.input} accessibilityLabel="작업 이름" returnKeyType="done" onSubmitEditing={group}
          />
          <TouchableOpacity style={[styles.primary, { marginTop: SPACING.sm }]} onPress={group} disabled={groupBusy}>
            {groupBusy ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.primaryText}>작업으로 묶기</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={styles.ghost} onPress={() => setGrouping(false)}><Text style={styles.ghostText}>취소</Text></TouchableOpacity>
        </View>
      )}

      {finished && !grouping && (
        <View>
          {failed.length > 0 && undone == null && (
            <TouchableOpacity style={styles.primary} onPress={retry}><Text style={styles.primaryText}>실패한 {failed.length}장 다시 올리기</Text></TouchableOpacity>
          )}
          {failed.length === 0 && done.length > 0 && undone == null && (
            <TouchableOpacity style={styles.primary} onPress={viewPhotos}><Text style={styles.primaryText}>올린 사진 보기</Text></TouchableOpacity>
          )}
          <View style={styles.row}>
            {done.length >= 2 && !grouped && undone == null && (
              <TouchableOpacity style={styles.secondary} onPress={() => setGrouping(true)}><Text style={styles.secondaryText}>작업으로 묶기</Text></TouchableOpacity>
            )}
            {done.length > 0 && !grouped && undone == null && (
              <TouchableOpacity style={styles.secondary} onPress={undo} disabled={undoBusy}>
                <Text style={styles.secondaryText}>{undoBusy ? '지우는 중' : '되돌리기'}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.secondary} onPress={() => { reset(); void pickFromLibrary(); }}>
              <Text style={styles.secondaryText}>＋ 더 올리기</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {!finished && (
        <TouchableOpacity style={styles.ghost} onPress={pickFromLibrary}><Text style={styles.ghostText}>사진 더 고르기</Text></TouchableOpacity>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen:      { flex: 1, backgroundColor: COLORS.white, padding: SPACING.xl, paddingBottom: SPACING.lg },
  title:       { fontSize: FONT.xxl, fontWeight: '700', color: COLORS.textPrimary },
  sub:         { fontSize: FONT.md, color: COLORS.textSecondary, marginTop: 6, lineHeight: 20 },
  notice:      { fontSize: FONT.sm, color: COLORS.danger, marginTop: SPACING.sm },
  steps:       { marginTop: SPACING.xl, gap: SPACING.lg },
  step:        { flexDirection: 'row', gap: SPACING.md, alignItems: 'flex-start' },
  stepNum:     { width: 28, height: 28, borderRadius: 14, backgroundColor: COLORS.inputBg, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontSize: FONT.sm, fontWeight: '700', color: COLORS.textPrimary },
  stepTitle:   { fontSize: FONT.base, fontWeight: '700', color: COLORS.textPrimary },
  stepDesc:    { fontSize: FONT.sm, color: COLORS.textSecondary, marginTop: 2 },
  primary:     { height: 52, borderRadius: 999, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: COLORS.white, fontSize: FONT.lg, fontWeight: '700' },
  ghost:       { height: 44, alignItems: 'center', justifyContent: 'center', marginTop: SPACING.xs },
  ghostText:   { color: COLORS.textSecondary, fontSize: FONT.md, fontWeight: '600' },
  row:         { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm, flexWrap: 'wrap' },
  secondary:   { flexGrow: 1, height: 44, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.md },
  secondaryText: { color: COLORS.textPrimary, fontSize: FONT.md, fontWeight: '700' },
  groupRow:    { marginBottom: SPACING.sm },
  input:       { height: 48, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: SPACING.md, fontSize: FONT.base, color: COLORS.textPrimary, backgroundColor: COLORS.white },
  thumbWrap:   { flex: 1 / 3, aspectRatio: 1, borderRadius: 8, overflow: 'hidden', backgroundColor: COLORS.inputBg },
  thumb:       { width: '100%', height: '100%' },
  thumbOverlay:{ ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
  thumbPct:    { color: COLORS.white, fontWeight: '700', fontSize: FONT.sm },
  check:       { position: 'absolute', right: 4, bottom: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  checkText:   { color: COLORS.white, fontSize: 11, fontWeight: '800' },
});
