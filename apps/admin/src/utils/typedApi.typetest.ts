/** 타입 회귀 테스트 — tsc만 본다(import하지 않음). apps/web/src/api/typedApi.typetest.ts 참고. */
import { adminCall } from './typedApi';

export async function _typeRegressions() {
  // 어드민 목록은 래퍼 없는 PageResponse — 배열은 .content (앱 API의 ApiResponse .data와 다르다)
  const page = await adminCall('GET /admin/members', { query: { page: 0 } });
  // @ts-expect-error — 배열은 page.content
  void page.data;
  void page.content[0].verified;
  // @ts-expect-error — Lombok isVerified → JSON 키는 verified
  void page.content[0].isVerified;
  // @ts-expect-error — 계약 표에 없는 경로
  await adminCall('GET /admin/member-list');
}
