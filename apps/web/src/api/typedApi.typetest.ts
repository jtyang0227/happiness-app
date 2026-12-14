/**
 * 타입 회귀 테스트 — 실행하지 않고 `npm run typecheck`(tsc)만 본다. 어디서도 import하지 않는다.
 * 각 `@ts-expect-error` 줄은 이 저장소에서 실제로 났던 버그다. 타입이 그 버그를 더 이상 잡지 못하면
 * "사용되지 않은 @ts-expect-error"로 typecheck가 실패한다.
 */
import { apiCall } from './typedApi';

export async function _typeRegressions() {
  // 1) 회원가입 중복 확인이 ApiResponse 래퍼를 건너뛰고 res.available을 읽어 배포 이후 결과가 한 번도 반영되지 않았다
  const check = await apiCall('GET /auth/check-email', { query: { email: 'a@b.c' } });
  // @ts-expect-error — 값은 check.data.available
  void check.available;
  void check.data?.available;

  // 2) 관리자 회원 목록에서 래퍼 객체를 배열로 착각해 members.filter is not a function으로 크래시했다
  const members = await apiCall('GET /auth/members');
  // @ts-expect-error — 배열은 members.data
  members.filter(Boolean);
  members.data?.filter(Boolean);

  // 3) bookingApi.getMyBookings()가 없는 /booking/my를 불러 예약 화면이 늘 실패했다
  // @ts-expect-error — 계약 표에 없는 경로
  await apiCall('GET /booking/my');

  // 4) 예약 목록이 shootDate/shootTime 대신 date/time을 읽어 날짜가 늘 빈칸이었다
  const bookings = await apiCall('GET /booking');
  // @ts-expect-error — 필드는 shootDate
  void bookings[0].date;
  void bookings[0].shootDate;

  // 5) 사진 좋아요 수를 likeCount로 읽어 늘 0부터 시작했다 — 사진 목록은 {data,status} 래퍼
  const photos = await apiCall('GET /photos');
  // @ts-expect-error — 필드는 likesCount
  void photos.data[0].likeCount;
  void photos.data[0].likesCount;

  // 6) 가용 시간 저장에 isActive를 보내 조용히 무시되고 매번 예약 받기가 꺼졌다
  await apiCall('PUT /booking/availability-settings', {
    // @ts-expect-error — 키는 active
    body: { weekdays: '1', timeSlots: '10:00', bufferHours: 0, bookingNote: null, isActive: true },
  });

  // 7) 경로 변수 빠뜨림
  // @ts-expect-error — params.id 필요
  await apiCall('PUT /booking/{id}/confirm');

  // 8) 팔로우 여부는 ApiResponse 안에 있다 — res.following을 읽던 코드가 있었다(폴백으로 가려져 있었음)
  const fc = await apiCall('GET /follows/check', { query: { followerId: 1, followingId: 2 } });
  // @ts-expect-error — res.data.following
  void fc.following;

  // 9) 문의 수신함은 래퍼 없는 배열, 읽음 키는 isRead
  const inbox = await apiCall('GET /inquiry/inbox', { query: { memberId: 1 } });
  void inbox[0].isRead;
  // @ts-expect-error — read가 아니라 isRead
  void inbox[0].read;

  // 사진 상세 저장 수를 saveCount로 읽어 늘 숨겨졌다 — 상세도 {data,status} 래퍼
  const one = await apiCall('GET /photos/{id}', { params: { id: 1 } });
  // @ts-expect-error — 필드는 data.savesCount
  void one.data.saveCount;
  void one.data.savesCount;


  // 시리즈 목록에서 res.data를 배열로 읽던 방어 코드 — 래퍼 없는 배열
  const works = await apiCall('GET /series/mine');
  // @ts-expect-error — 배열 그대로
  void works.data;
  // 모바일이 photoId를 쿼리로 보내 400이었다 — 본문의 숫자
  await apiCall('POST /series/{id}/photos', { params: { id: 1 }, body: { photoId: 3 } });
  // @ts-expect-error — photoId는 숫자
  await apiCall('POST /series/{id}/photos', { params: { id: 1 }, body: { photoId: '3' } });

  // 모임 목록은 Spring Page(래퍼 없음) — content가 목록, res.data는 없다
  const page = await apiCall('GET /gatherings');
  // @ts-expect-error — 목록은 page.content
  void page.data;
  void page.content[0].participantCount;
  // 참여 응답 status는 두 값만(WAITING은 서버가 정한다)
  // @ts-expect-error — WAITING은 보낼 수 없다
  await apiCall('POST /gatherings/{id}/participation', { params: { id: 1 }, body: { status: 'WAITING' } });

  // 모임 알림 읽음 키를 isRead로 읽어 모든 알림이 늘 '안 읽음'으로 보였다 — 키는 read
  const notifs = await apiCall('GET /gatherings/notifications');
  // @ts-expect-error — 키는 read
  void notifs.content[0].isRead;
  void notifs.content[0].read;

  // 포트폴리오는 래퍼 없는 객체 — 예전 화면들이 res.data로 한 겹 더 벗겼다
  const pf = await apiCall('GET /portfolio/{profileName}', { params: { profileName: 'a' } });
  // @ts-expect-error — 래퍼 없음
  void pf.data;
  void pf.member;
  // 템플릿은 정해진 값만
  // @ts-expect-error — 모르는 템플릿
  await apiCall('PUT /portfolio/{profileName}/template', { params: { profileName: 'a' }, body: { template: 'NOPE' } });

  // 납품 만들기 화면이 expiryDays로 보내 서버(expiresInDays)가 못 읽고 모든 링크가 1일 뒤 만료됐다
  // @ts-expect-error — 키는 expiresInDays
  await apiCall('POST /delivery', { body: { title: 't', expiryDays: 30 } });
  await apiCall('POST /delivery', { body: { title: 't', expiresInDays: 30 } });

  // 납품 만들기 창이 사진 목록 래퍼({data,status})를 배열로 봐서 사진이 늘 0장이었다
  const mine = await apiCall('GET /photos', { query: { memberId: 1 } });
  // @ts-expect-error — 배열이 아니라 래퍼
  void mine.map;
  void mine.data;

  // 분석 요약 키는 totalLikesChange — likesChange는 없다(예전 화면이 없는 키를 읽었다)
  const sum = await apiCall('GET /analytics/summary', { query: { memberId: 1 } });
  // @ts-expect-error — 없는 키
  void sum.likesChange;
  void sum.totalLikesChange;

  // 신고 처리는 RESOLVED·DISMISSED만(PENDING으로 되돌리면 서버 400)
  // @ts-expect-error — PENDING은 처리 값이 아니다
  await apiCall('PUT /admin/reports/{id}', { params: { id: 1 }, body: { status: 'PENDING' } });
  // 운영 숫자는 ApiResponse 안에 있다
  const ops = await apiCall('GET /admin/ops/stats');
  // @ts-expect-error — ops.members가 아니라 ops.data.members
  void ops.members;
  void ops.data.members;

  // 언론·수상은 한 객체에 두 목록 — 배열이 아니다(관리 화면이 이 목록을 아예 불러오지 않아 저장한 항목이 늘 안 보였다)
  const pressList = await apiCall('GET /press/member/{memberId}', { params: { memberId: 1 } });
  // @ts-expect-error — 배열이 아니라 { press, achievements }
  void pressList.map;
  void pressList.press;
  void pressList.achievements;
  // 수상 종류는 정해진 값만
  // @ts-expect-error — 모르는 종류
  await apiCall('POST /press/achievements', { body: { type: 'PRIZE', title: 't' } });
  await apiCall('POST /press/achievements', { body: { type: 'EXHIBITION', title: 't' } });
  // 추천사·가격·브랜드 목록은 래퍼 없는 배열
  const reviews = await apiCall('GET /testimonials/member/{memberId}', { params: { memberId: 1 } });
  // @ts-expect-error — 래퍼 없음
  void reviews.data;
  void reviews[0].seriesId;
  // 뉴스레터 구독 결과는 세 값뿐
  const sub = await apiCall('POST /newsletter/subscribe/{memberId}', { params: { memberId: 1 }, body: { email: 'a@b.c' } });
  // @ts-expect-error — 없는 상태
  if (sub.status === 'ok') void 0;

  // 출사 투표 응답은 AVAILABLE·UNAVAILABLE·null(지우기)만
  // @ts-expect-error — 모르는 응답 값
  await apiCall('PUT /outing/polls/{id}/votes', { params: { id: 1 }, body: { votes: [{ optionId: 1, availability: 'YES' }] } });
  await apiCall('PUT /outing/polls/{id}/votes', { params: { id: 1 }, body: { votes: [{ optionId: 1, availability: null }] } });
  // 확정에는 집합·종료 시각이 꼭 있어야 한다(없으면 서버 400)
  // @ts-expect-error — startTime·endTime 빠짐
  await apiCall('POST /outing/polls/{id}/confirm', { params: { id: 1 }, body: { optionId: 1, location: '서울숲' } });
  // 리마인드는 상세가 아니라 보낸 수
  const remind = await apiCall('POST /outing/polls/{id}/remind', { params: { id: 1 } });
  // @ts-expect-error — options 없음
  void remind.options;
  void remind.sent;

  // 장소 투표 경로 변수는 gatheringId — {id}로 부르면 타입 오류
  // @ts-expect-error — 경로 변수 이름
  await apiCall('GET /gatherings/{gatheringId}/place-poll', { params: { id: 1 } });
  // 베스트 순위·출사 기록은 래퍼 없는 객체 안의 items
  const ranking = await apiCall('GET /gatherings/best/ranking', { query: { year: 2026 } });
  // @ts-expect-error — 배열이 아니다
  void ranking.map;
  void ranking.items[0].rank;
  const history = await apiCall('GET /gatherings/my/history');
  // @ts-expect-error — 배열이 아니다
  void history.length;
  void history.companionCountByYear;
  // Instagram 공유 템플릿은 세 가지만
  // @ts-expect-error — 모르는 템플릿
  await apiCall('POST /gatherings/{id}/instagram-share', { params: { id: 1 }, body: { template: 'REEL' } });
}
