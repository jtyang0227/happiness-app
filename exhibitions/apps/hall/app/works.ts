/** 걸려 있는 작품. 방을 하나 더 만들면 여기에 한 줄, app/rooms/에 화면 하나를 더한다. */
export const WORKS = [
  { slug: 'star-night', title: '별 헤는 밤', line: '윤동주가 그 시를 쓴 밤, 서울에 떠 있던 별을 하나씩 헨다.', time: '한 밤이 3분' },
  { slug: 'light-table', title: '빛의 시간표', line: '화면 아홉 개가 저마다 다른 방식으로 지금 이곳의 해를 읽는다.', time: '하루 내내' },
  { slug: 'two-horizons', title: '마주 보는 두 지평선', line: '지구 둘이 위아래로 다가온다. 틈이 닫힐 때 해 뜨는 선 하나가 남는다.', time: '한 바퀴 3분' },
  { slug: 'singing-sand', title: '노래하는 모래', line: '비탈을 쓸면 모래가 무너지고, 무너지는 만큼 방이 낮게 운다.', time: '한 바퀴 4분' },
  { slug: 'echo-well', title: '소리로 보는 방', line: '빛이 없는 계단 우물. 두드리면 소리가 닿은 곳만 보이고, 누군가 같은 장단으로 답한다.', time: '두드리는 동안' },
] as const;
