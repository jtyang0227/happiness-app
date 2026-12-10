import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS, MOOD_COLORS } from '../constants/colors';
import { RADIUS, SPACING, FONT } from '../constants/layout';

function MoodBadge({ mood }: { mood?: any }) {
  const m = MOOD_COLORS[mood];
  if (!m) return null;
  return (
    <View style={[styles.badge, { backgroundColor: COLORS.white }]}>
      <View style={[styles.badgeDot, { backgroundColor: m.dot }]} />
      {/* 글자는 중립색(MoodTag 규칙) — 노랑·연두 글자는 흰 바탕에서 대비가 1.7:1로 읽기 어려웠다 */}
      <Text style={[styles.badgeText, { color: COLORS.textPrimary }]}>{m.label}</Text>
    </View>
  );
}

export default function PhotoCard({ photo, onPress }: { photo?: any; onPress?: (...args: any[]) => any }) {
  return (
    <TouchableOpacity style={styles.card} onPress={onPress}>
      <View style={styles.imageWrap}>
        <Image source={{ uri: photo.imageUrl }} style={styles.image} />
        {photo.colorMood && (
          <View style={styles.badgeWrap}>
            <MoodBadge mood={photo.colorMood} />
          </View>
        )}
      </View>
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>{photo.title}</Text>
        <Text style={styles.meta}>
          좋아요 {photo.likesCount || 0}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    margin: 4,
    borderRadius: RADIUS.card,
    backgroundColor: COLORS.card,
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  imageWrap: { position: 'relative' },
  image: { width: '100%', height: 140 },
  badgeWrap: {
    position: 'absolute',
    top: 6,
    right: 6,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 10,
    gap: 4,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  body: { padding: SPACING.sm + 2 },
  title: {
    fontSize: FONT.base,
    fontWeight: '700',
    marginBottom: 4,
    color: COLORS.textPrimary,
  },
  meta: { color: COLORS.textMuted, fontSize: FONT.sm },
});
