import React from 'react';
import { TouchableOpacity, Text, StyleSheet } from 'react-native';
import { COLORS } from '../constants/colors';

/**
 * 비밀번호 입력란 오른쪽 안의 "보기/숨기기" 글자 버튼(아이콘 라이브러리 없이 뜻이 바로 보이게).
 * 부모 View는 position relative(기본), 입력란 paddingRight 64 이상.
 */
export default function PasswordToggle({ shown, onPress }: { shown: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={styles.btn}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={shown ? '비밀번호 숨기기' : '비밀번호 보기'}
      accessibilityState={{ selected: shown }}
    >
      <Text style={styles.text}>{shown ? '숨기기' : '보기'}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn:  { position: 'absolute', right: 6, top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 8 },
  text: { color: COLORS.textLight, fontSize: 13, fontWeight: '600' },
});
