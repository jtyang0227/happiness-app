import { createHash } from 'node:crypto';
import pg from 'pg';

/** 계약 테스트 준비용 — HTTP로 만들 수 없는 상태(관리자 권한, 재설정 토큰)만 DB에 직접 넣는다. 두 서버는 같은 DB를 본다. */
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgresql://happy:happy@localhost:5432/happiness' });

export async function makeAdmin(memberId: number) {
  await pool.query("UPDATE members SET authority = 'SA' WHERE id = $1", [memberId]);
}

/** 관리자 화면을 거치지 않은 정지(예: SQL Editor) — 남아 있는 리프레시 토큰 기록을 지우지 않는다 */
export async function setMemberStatus(memberId: number, status: string) {
  await pool.query('UPDATE members SET status = $2 WHERE id = $1', [memberId, status]);
}

export async function setTel(memberId: number, tel: string) {
  await pool.query('UPDATE members SET tel = $2 WHERE id = $1', [memberId, tel]);
}

/** 원문 토큰을 정해서 넣는다(서버는 해시만 저장하므로). minutes가 음수면 이미 만료. */
export async function insertResetToken(memberId: number, raw: string, minutes = 30) {
  const hash = createHash('sha256').update(raw).digest('hex');
  await pool.query(
    "INSERT INTO password_reset_tokens (member_id, token_hash, expires_at, created_at) VALUES ($1, $2, (now() at time zone 'utc') + make_interval(mins => $3), now() at time zone 'utc')",
    [memberId, hash, minutes],
  );
}

export async function closeDb() {
  await pool.end();
}

/** 모임 상태를 바로 바꾼다(배치가 시간에 따라 바꾸는 ONGOING·ENDED를 테스트에서 만들 때) */
export async function setGatheringStatus(gatheringId: number, status: string) {
  await pool.query('UPDATE gatherings SET status = $2 WHERE id = $1', [gatheringId, status]);
}

/** 모임 시각을 옮긴다 — 값은 한국 시간 벽시계('YYYY-MM-DD HH:MM:SS'), 모집 마감은 시작 1시간 전 */
export async function setGatheringTimes(gatheringId: number, start: string, end: string) {
  await pool.query(
    "UPDATE gatherings SET start_date_time = $2, end_date_time = $3, recruitment_end_date_time = $2::timestamp - interval '1 hour' WHERE id = $1",
    [gatheringId, start, end],
  );
}

export async function setInstagramId(memberId: number, instagramId: string | null) {
  await pool.query('UPDATE members SET instagram_id = $2 WHERE id = $1', [memberId, instagramId]);
}

export async function newsletterToken(memberId: number, email: string): Promise<string> {
  const r = await pool.query('SELECT token FROM newsletter_subscribers WHERE member_id = $1 AND email = $2', [memberId, email]);
  return r.rows[0].token;
}

/** SNAPDAY — 투표 마감 시각을 옮긴다(배치·기간 검사 테스트용) */
export async function setPollEndsAt(pollId: number, endsAt: string) {
  await pool.query('UPDATE outing_polls SET ends_at = $2 WHERE id = $1', [pollId, endsAt]);
}

/** SNAPDAY — 관리자 확인용: 특정 회원에게 온 알림 */
export async function notificationsOf(memberId: number, type: string): Promise<{ gathering_id: string; related_post_id: string | null; message: string }[]> {
  return (await pool.query('SELECT gathering_id, related_post_id, message FROM gathering_notifications WHERE member_id = $1 AND type = $2 ORDER BY id', [memberId, type])).rows;
}

/** SNAPDAY — 테스트가 만든 연도의 투표·공휴일 정리(월 1개 제약이 다음 실행과 부딪히지 않게) */
export async function cleanupOutingYear(year: number) {
  await pool.query('DELETE FROM outing_poll_votes WHERE poll_id IN (SELECT id FROM outing_polls WHERE poll_year = $1)', [year]);
  await pool.query('DELETE FROM outing_poll_options WHERE poll_id IN (SELECT id FROM outing_polls WHERE poll_year = $1)', [year]);
  await pool.query('DELETE FROM outing_polls WHERE poll_year = $1', [year]);
  await pool.query("DELETE FROM public_holidays WHERE EXTRACT(YEAR FROM holiday_date) = $1", [year]);
}

/** 픽셀 전시장 — 탈퇴 뒤 행이 남았는지 */
export async function pixelGalleryRows(memberId: number): Promise<number> {
  return Number((await pool.query('SELECT COUNT(*) AS n FROM pixel_galleries WHERE member_id = $1', [memberId])).rows[0].n);
}

/** 사진 판매 정보 — 사진을 지운 뒤 행이 남았는지 */
export async function photoSaleRows(photoId: number): Promise<number> {
  return Number((await pool.query('SELECT COUNT(*) AS n FROM photo_sales WHERE photo_id = $1', [photoId])).rows[0].n);
}

/** 다음 출사 날짜 투표 — 마감 시각을 옮긴다(배치·마감 검사 테스트용, 한국 시간 벽시계) */
export async function setDatePollClosesAt(gatheringId: number, closesAt: string) {
  await pool.query('UPDATE gathering_date_options SET closes_at = $2 WHERE gathering_id = $1', [gatheringId, closesAt]);
}
