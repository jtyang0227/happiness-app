import { afterEach, describe, expect, it } from 'vitest';
import { followStart, getFollow, goToStep, isRisky, needsInput, parseStep, sameLabel, skippable, startFollow, stepsFor, stopFollow } from './happyFollow';

const HOURS = ["업무 › '예약'에서 '가용 시간 설정'을 눌러요.", "'예약 가능 요일'과 '시간 슬롯'을 골라요.", "'저장'을 눌러요. 이제 손님이 내 포트폴리오에서 예약할 수 있어요."];

describe('parseStep', () => {
  it('자리와 누를 단추를 나눈다', () => {
    expect(parseStep(HOURS[0]).groups).toEqual([{ labels: ['예약'], press: false }, { labels: ['가용 시간 설정'], press: true }]);
  });
  it('이어진 이름은 한 묶음', () => {
    expect(parseStep(HOURS[1]).groups).toEqual([{ labels: ['예약 가능 요일', '시간 슬롯'], press: true }]);
    expect(parseStep("고친 뒤 '복사'하거나 '메일 앱에서 보내기'를 눌러요.").groups[0].labels).toEqual(['복사', '메일 앱에서 보내기']);
    expect(parseStep("소개·'활동 지역'·'포트폴리오 주소'를 고쳐요.").groups).toHaveLength(1);
  });
  it('덧붙인 문장과 필요할 때만 하는 일은 표시하지 않는다', () => {
    expect(parseStep("'복사'를 눌러 주소를 보내요. '링크 끄기'를 누르면 그 주소는 더 열리지 않아요.").groups).toEqual([{ labels: ['복사'], press: true }]);
    expect(parseStep("잘못 올렸으면 같은 알림에서 '되돌리기'를 눌러요.").groups).toEqual([]);
  });
});

describe('stepsFor', () => {
  const LOGOUT = ['PC는 오른쪽 위 내 사진을 눌러요. 휴대폰은 프로필을 열어요.', "'로그아웃'을 눌러요."];
  it('기기에 맞는 문장만', () => {
    expect(stepsFor(LOGOUT, true)[0].text).toBe('휴대폰은 프로필을 열어요.');
    expect(stepsFor(LOGOUT, false)[0].text).toBe('PC는 오른쪽 위 내 사진을 눌러요.');
  });
  it('이 답 아래 단추 이야기는 빼고 나머지는 남긴다', () => {
    const s = stepsFor(["이유를 고르고 '신고하기'를 눌러요. 처리 결과는 이 답 아래 단추로 봐요.", '휴대폰은 이 답 아래 단추로 열어요.'], true);
    expect(s.map((x) => x.text)).toEqual(["이유를 고르고 '신고하기'를 눌러요."]);
  });
});

describe('followStart', () => {
  it('설정에서 하는 일은 설정을 열고 바로 시작한다', () => {
    const PW = ['프로필 오른쪽 위 톱니를 눌러 설정을 열어요.', "'비밀번호 변경'까지 내려가요."];
    expect(followStart(PW, [{ path: '/portfolio-builder' }], true)).toBe('/profile?tab=settings');
    expect(stepsFor(PW, true).map((s) => s.text)).toEqual(["'비밀번호 변경'까지 내려가요."]);
  });
  it('있는 곳만 알려 주는 순서는 단추를 표시하지 않는다', () => {
    expect(parseStep("담은 사진은 프로필 › '저장' 탭에 있어요.").groups).toEqual([]);
    expect(parseStep("'저장'을 눌러요. 이제 손님이 예약할 수 있어요.").groups).toHaveLength(1);
  });
  it('모임 만들기는 목록에서 시작한다', () => {
    expect(followStart(["'모임'에서 '+ 모임 만들기'를 눌러요.", "'모임 만들기'를 눌러요."], [{ path: '/gatherings/new' }], true)).toBe('/gatherings');
  });
  it('답의 첫 화면에서 시작한다', () => expect(followStart(HOURS, [{ path: '/bookings' }], true)).toBe('/bookings'));
  it('주소가 없는 화면은 고르러 가는 목록에서', () => {
    expect(followStart(['내 사진을 눌러 사진 상세를 열어요.', "내 이름 옆 '수정'을 눌러요."], [], true)).toBe('/profile');
    expect(followStart(['신고할 사진을 눌러 열어요.', "'신고하기'를 눌러요."], [{ path: '/reports/mine' }], true)).toBe('/explore?tab=photos');
    expect(followStart(["'모임'에서 끝난 모임을 눌러요.", "'사진 앨범 보기'를 눌러요."], [], false)).toBe('/gatherings');
  });
  it('따라 할 단추가 없거나 로그인이 필요하면 보이지 않는다', () => {
    expect(followStart(['프로필을 열어요.', '새 사진을 골라요.'], [{ path: '/profile' }], true)).toBeNull();
    expect(followStart(HOURS, [{ path: '/bookings' }], false)).toBeNull();
    expect(followStart(["'홈 화면에 추가'를 눌러요.", "'추가'를 눌러요."], [{ path: '/install' }], true)).toBeNull();
    expect(followStart(undefined, undefined, true)).toBeNull();
  });
});

describe('이름 맞추기', () => {
  it('장식과 배지 숫자는 무시한다', () => {
    expect(sameLabel('＋ 올리기', '올리기')).toBe(true);
    expect(sameLabel('📌 대표로', '대표로')).toBe(true);
    expect(sameLabel('문의3', '문의')).toBe(true);
    expect(sameLabel('문의함', '문의')).toBe(false);
    expect(sameLabel('저장하고 공개', '저장')).toBe(false);
    expect(sameLabel('', '저장')).toBe(false);
  });
  it('지우는 단추는 가리키지 않는다', () => {
    expect(isRisky('삭제')).toBe(true);
    expect(isRisky('계정 삭제')).toBe(true);
    expect(isRisky('저장')).toBe(false);
  });
});

describe('건너뛰기', () => {
  it('회원이 고르는 순서는 건너뛰지 않는다', () => {
    const steps = ['내 사진을 눌러 사진 상세를 열어요.', "내 이름 옆 '수정'을 눌러요.", "제목을 고치고 '저장'을 눌러요."];
    expect(skippable(stepsFor(steps, true))).toBe(0);
    expect(skippable(stepsFor(HOURS, true))).toBe(3);
  });
  it('펼치는 칸은 누르면 끝난다', () => {
    expect(parseStep("'비밀번호 변경'까지 내려가요.").groups[0].press).toBe(true);
  });
});

describe('진행', () => {
  afterEach(stopFollow);
  it('마지막을 넘기면 끝난다', () => {
    startFollow(stepsFor(HOURS, false));
    expect(getFollow()?.index).toBe(0);
    expect(goToStep(2)).toBe(false);
    expect(getFollow()?.index).toBe(2);
    expect(goToStep(3)).toBe(true);
    expect(getFollow()).toBeNull();
  });
});

describe('needsInput', () => {
  it('칸 이름 없이 먼저 적으라는 순서만', () => {
    expect(needsInput(parseStep("제목을 적고 '만들기'를 눌러요."))).toBe(true);
    expect(needsInput(parseStep("'내 작업'에서 '새 작업'을 눌러요."))).toBe(false);
  });
  it('칸 이름이 적혀 있으면 그 칸으로 데려간다', () => {
    expect(needsInput(parseStep("'판매 정보'에 가격을 적고 '저장'을 눌러요."))).toBe(false);
    expect(needsInput(parseStep("직접 쌓으려면 '직접 구성'을 고르고 '구성 편집하기'를 눌러요."))).toBe(false);
  });
});
