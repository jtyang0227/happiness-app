import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS } from '../constants/colors';
import { RADIUS, SPACING, FONT } from '../constants/layout';

export default function EmptyState({ icon, title, description, actionLabel, onAction }: { icon?: any; title?: any; description?: any; actionLabel?: any; onAction?: (...args: any[]) => any }) {
  return (
    <View style={styles.container}>
      {/* 2026-11-29 Cosmos 3차: 이모지 대신 얇은 원 표시(아이콘 라이브러리 없음). icon 값은 호환용으로만 받는다 */}
      <View style={styles.ring}><View style={styles.ringMark} /></View>
      {title && <Text style={styles.title}>{title}</Text>}
      {description && <Text style={styles.description}>{description}</Text>}
      {actionLabel && onAction && (
        <TouchableOpacity style={styles.action} onPress={onAction} activeOpacity={0.75}>
          <Text style={styles.actionText}>{actionLabel}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl + 8,
    paddingVertical: 60,
  },
  ring: { width: 56, height: 56, borderRadius: 28, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center', marginBottom: SPACING.lg },
  ringMark: { width: 16, height: 1.5, borderRadius: 1, backgroundColor: COLORS.textMuted },
  title: { fontSize: FONT.lg, fontWeight: '700', color: COLORS.textPrimary, textAlign: 'center' },
  description: { fontSize: FONT.md, color: COLORS.textMuted, textAlign: 'center', marginTop: SPACING.sm, lineHeight: 22 },
  action: {
    marginTop: SPACING.xl,
    height: 44,
    paddingHorizontal: SPACING.xl,
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionText: { color: COLORS.white, fontSize: FONT.base, fontWeight: '600' },
});
