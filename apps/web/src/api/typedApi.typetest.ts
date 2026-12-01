/**
 * 타입 회귀 테스트 — 실행하지 않고 `npm run typecheck`(tsc)만 본다. 어디서도 import하지 않는다.
 * 각 `@ts-expect-error` 줄은 이 저장소에서 실제로 났던 버그다. 타입이 그 버그를 더 이상 잡지 못하면
 * "사용되지 않은 @ts-expect-error"로 typecheck가 실패한다.
 */
import { uploadImage } from '../services/uploadApi';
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

  // 10) 시리즈 상세는 래퍼 없음 — res.data ?? res 폴백이 화면마다 있었다
  const work = await apiCall('GET /series/{id}', { params: { id: 1 } });
  void work.memberId;
  // @ts-expect-error — 래퍼 없음
  void work.data;

  // 11) 모임 알림 읽음 키는 read — isRead를 읽어 모든 알림이 계속 "안 읽음"으로 보였다
  const notifs = await apiCall('GET /gatherings/notifications');
  void notifs.content[0].read;
  // @ts-expect-error — isRead가 아니라 read
  void notifs.content[0].isRead;

  // 12) 모임 목록은 Spring Page(content), 래퍼 없음
  const gs = await apiCall('GET /gatherings');
  void gs.content;
  // @ts-expect-error — 래퍼 없음
  void gs.data;

  // 13) 납품 세트 만료일 키는 expiresInDays — expiryDays로 보내 서버가 0 → 1일로 잘라 모든 링크가 하루 만에 만료됐다
  await apiCall('POST /delivery', {
    // @ts-expect-error — expiresInDays가 빠지고 모르는 키 expiryDays
    body: { title: 't', expiryDays: 30 },
  });
  await apiCall('POST /delivery', { body: { title: 't', expiresInDays: 30 } });

  // 14) 이미지 업로드 응답은 { url } — uploadImage()는 그 url 문자열을 돌려준다.
  //     프로필 화면이 문자열에서 .url을 읽어 undefined를 저장해, 프로필·커버 사진이 "업데이트됨" 문구만 뜨고 안 바뀌었다
  const avatarUrl = await uploadImage(new Blob(), 'avatars');
  // @ts-expect-error — 문자열에는 url이 없다
  void avatarUrl.url;
  const up = await apiCall('POST /upload/image', { body: new FormData() });
  void up.url;
}
