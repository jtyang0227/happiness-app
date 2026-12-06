import React, { useState } from 'react';
import {
  Alert, Image, KeyboardAvoidingView, Platform,
  ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
  ActivityIndicator,
} from 'react-native';
import { photoApi } from '../services/api';
import { COLORS, MOOD_COLORS } from '../constants/colors';
import { RADIUS, SPACING, FONT } from '../constants/layout';

const MOODS = Object.entries(MOOD_COLORS).map(([key, val]) => ({ key, ...val }));
const EMPTY = { title: '', description: '', gridColSpan: 6, colorMood: '' };

/**
 * 사진 정보 수정(상세 › 수정) — v3 "업로드만"(PLANNING_upload-only.md): 이미지 바꾸기·카메라·자르기 없음.
 * 서버 PUT /photos/{id}는 imageUrl을 무시해서, 예전 "이미지 변경"은 반영되지 않고 Storage에 고아 파일만 남겼다.
 * 새 사진은 ＋ 탭(QuickUploadScreen)에서 올린다.
 */
export default function PhotoFormScreen({ navigation, route }: { navigation?: any; route?: any }) {
  const { photo } = route?.params || {};

  const [form, setForm] = useState(
    photo
      ? { title: photo.title || '', description: photo.description || '',
          gridColSpan: photo.gridColSpan || 6, colorMood: photo.colorMood || '' }
      : EMPTY
  );
  const imageUri = photo?.imageUrl || null;
  const [saving, setSaving] = useState(false);

  const set = (key, val) => setForm(f => ({ ...f, [key]: val }));

  const handleSave = async () => {
    if (!form.title.trim()) { Alert.alert('제목을 입력해 주세요'); return; }
    if (!photo) { Alert.alert('사진을 찾을 수 없어요', '새 사진은 ＋ 탭에서 올려 주세요.'); return; }
    setSaving(true);
    try {
      await photoApi.update(photo.id, { ...form, title: form.title.trim() });
      navigation.goBack();
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      Alert.alert('저장하지 못했어요', typeof msg === 'string' && msg ? msg : '잠시 뒤에 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.screenTitle}>사진 정보 수정</Text>

        {/* 미리보기 — 사진 자체는 바꾸지 않는다 */}
        <View style={styles.group}>
          {imageUri ? <Image source={{ uri: imageUri }} style={styles.preview} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
          <Text style={styles.hint}>사진 자체는 바꿀 수 없어요. 다른 사진은 ＋ 탭에서 새로 올려 주세요.</Text>
        </View>

        {/* 제목 */}
        <View style={styles.group}>
          <Text style={styles.label}>제목 *</Text>
          <TextInput
            style={styles.input}
            placeholder="제목을 입력하세요"
            placeholderTextColor={COLORS.textHint}
            value={form.title}
            onChangeText={v => set('title', v)}
          />
        </View>

        {/* 설명 */}
        <View style={styles.group}>
          <Text style={styles.label}>설명</Text>
          <TextInput
            style={[styles.input, styles.textarea]}
            placeholder="간단한 설명을 입력하세요"
            placeholderTextColor={COLORS.textHint}
            value={form.description}
            onChangeText={v => set('description', v)}
            multiline
          />
        </View>

        {/* 무드 선택 */}
        <View style={styles.group}>
          <Text style={styles.label}>무드</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.moodRow}>
              <TouchableOpacity
                style={[styles.moodChip, !form.colorMood && styles.moodChipActive]}
                onPress={() => set('colorMood', '')}
              >
                <Text style={[styles.moodChipText, !form.colorMood && { color: '#fff' }]}>없음</Text>
              </TouchableOpacity>
              {MOODS.map(m => (
                <TouchableOpacity
                  key={m.key}
                  style={[styles.moodChip, form.colorMood === m.key && { backgroundColor: m.bg, borderColor: m.dot }]}
                  onPress={() => set('colorMood', m.key)}
                >
                  <View style={[styles.moodDot, { backgroundColor: m.dot }]} />
                  <Text style={[styles.moodChipText, form.colorMood === m.key && { color: m.dot }]}>
                    {m.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        </View>

        {/* 버튼 */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.btn, styles.btnSave, saving && styles.btnDisabled]}
            onPress={handleSave}
            disabled={saving}
          >
            {saving
              ? <ActivityIndicator color="#fff" size="small" />
              : <Text style={styles.btnText}>저장</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={[styles.btn, styles.btnCancel]} onPress={() => navigation.goBack()}>
            <Text style={[styles.btnText, styles.btnCancelText]}>취소</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: SPACING.lg, paddingBottom: 40 },
  screenTitle: { fontSize: FONT.hero, fontWeight: '800', marginBottom: SPACING.lg, color: COLORS.textPrimary },
  group: { marginBottom: SPACING.lg },
  label: { fontWeight: '700', marginBottom: SPACING.sm, color: COLORS.textPrimary },
  input: {
    borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md,
    paddingHorizontal: 14, paddingVertical: 12, backgroundColor: COLORS.white,
    color: COLORS.textPrimary, fontSize: FONT.base,
  },
  textarea: { height: 100, textAlignVertical: 'top' },

  preview: { width: '100%', height: 220, borderRadius: RADIUS.card, backgroundColor: COLORS.inputBg },
  hint: { marginTop: SPACING.sm, fontSize: FONT.xs, color: COLORS.textSecondary, lineHeight: 18 },

  moodRow: { flexDirection: 'row', gap: 8 },
  moodChip: { flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20,
    borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white },
  moodChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  moodChipText: { fontSize: FONT.xs, fontWeight: '600', color: COLORS.textSecondary },
  moodDot: { width: 8, height: 8, borderRadius: 4 },

  actionRow: { flexDirection: 'row', gap: 8 },
  btn: { flex: 1, paddingVertical: 14, borderRadius: RADIUS.lg, alignItems: 'center' },
  btnSave:     { backgroundColor: COLORS.primary },
  // 흰 글자 + 연회색(대비 약 2.3:1)이던 취소 → 흰 바탕 보조 버튼
  btnCancel:   { backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.border },
  btnCancelText: { color: COLORS.textPrimary },
  btnDisabled: { opacity: 0.5 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: FONT.base },
});
