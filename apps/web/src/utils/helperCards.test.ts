import { describe, expect, it } from 'vitest';
import { defaultTab, helperCards, prepItems, whenLabel } from './helperCards';

const now = new Date(2027, 2, 26, 9, 0); // 3월 26일 09:00(로컬)
const g = {
  status: 'RECRUITING', category: null, startDateTime: '2027-03-30T10:00:00', endDateTime: '2027-03-30T18:00:00',
  location: '성수역 3번 출구', participantCount: 3, waitingCount: 0, maxParticipants: 8, minParticipants: 4,
  preparationNote: '여분 배터리, 편한 신발\n- 물',
};

describe('해피 카드 규칙', () => {
  it('준비물 나누기 — 줄·쉼표·글머리표, 빈 칸 제외', () => {
    expect(prepItems(g.preparationNote)).toEqual(['여분 배터리', '편한 신발', '물']);
    expect(prepItems(null)).toEqual([]);
    expect(prepItems(Array.from({ length: 12 }, (_, i) => `항목${i}`).join(','))).toHaveLength(8);
  });

  it('오늘·내일·모레 표기', () => {
    expect(whenLabel(new Date(2027, 2, 27, 10, 0), now)).toBe('내일 10:00');
    expect(whenLabel(new Date(2027, 2, 26, 18, 30), now)).toBe('오늘 18:30');
    expect(whenLabel(new Date(2027, 3, 2, 7, 5), now)).toBe('4월 2일 07:05');
  });

  it('모임장·모집 중 — 최소 인원까지 남은 수, 최소가 없거나 넘으면 남은 자리', () => {
    expect(helperCards(g, 'CREATOR', now)).toEqual([{ kind: 'NUDGE', text: '지금 3/8명. 최소 4명까지 1명 더 오면 확정돼요.' }]);
    expect(helperCards({ ...g, minParticipants: null }, 'CREATOR', now)[0].text).toBe('지금 3/8명. 자리 5개 남았어요.');
    expect(helperCards({ ...g, participantCount: 8, waitingCount: 2 }, 'CREATOR', now)).toEqual([{ kind: 'FULL', text: '정원이 찼어요. 대기 2명.' }]);
  });

  it('참여자 — 시작 전엔 준비물, 36시간 안이면 곧 시작 카드가 먼저', () => {
    expect(helperCards(g, 'PARTICIPATING', now).map((c) => c.kind)).toEqual(['PREP']);
    const soon = { ...g, startDateTime: '2027-03-27T10:00:00' };
    const cards = helperCards(soon, 'PARTICIPATING', now);
    expect(cards.map((c) => c.kind)).toEqual(['SOON', 'PREP']);
    expect(cards[0].text).toBe('내일 10:00 · 성수역 3번 출구 · 준비물 3개');
    expect(helperCards(soon, 'WAITING', now).map((c) => c.kind)).toEqual(['PREP']);
  });

  it('모임장이 36시간 안인데 아직 모집 중 — 곧 시작 + 더 모으기 두 장', () => {
    expect(helperCards({ ...g, startDateTime: '2027-03-27T10:00:00' }, 'CREATOR', now).map((c) => c.kind)).toEqual(['SOON', 'NUDGE']);
  });

  it('진행 중·끝남', () => {
    expect(helperCards({ ...g, status: 'ONGOING' }, 'PARTICIPATING', now)[0].text).toBe('지금 출사 중이에요 · 18:00에 끝나요.');
    expect(helperCards({ ...g, status: 'ONGOING' }, 'WAITING', now)).toEqual([]);
    expect(helperCards({ ...g, status: 'ENDED' }, 'PARTICIPATING', now)[0].kind).toBe('ENDED_MEMBER');
    expect(helperCards({ ...g, status: 'ENDED', category: 'PERFORMANCE' }, 'CREATOR', now)[0].text).toMatch(/^다음 모임도 열까요/);
  });

  it('참여하지 않은 사람은 카드 없음, 기본 탭은 정보', () => {
    expect(helperCards(g, 'NONE', now)).toEqual([]);
    expect(defaultTab('NONE')).toBe('info');
    expect(defaultTab('WAITING')).toBe('story');
  });
});
