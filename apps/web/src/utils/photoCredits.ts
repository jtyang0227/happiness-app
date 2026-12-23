// 출사 뒤 사진·태그 정리(A안) — 서버 응답(PhotoCredits)으로 "지금 물어볼 것"과 인스타 꾸러미를 만든다.
// 규칙만 있고 네트워크는 없다(단위 테스트 photoCredits.test.ts). 이 기기 기억은 loadDone 하나.
import type { CreditPerson, PhotoConsent, PhotoCredits } from '@happiness/api-contract';

export type TagRole = 'TOOK_ME' | 'IN_PHOTO';

export interface KitPhoto {
  photoId: number;
  imageUrl: string;
  /** 남이 찍은 사진이면 찍은 사람(캡션에 사진 출처로) */
  takenBy: CreditPerson | null;
}

export interface KitTag {
  person: CreditPerson;
  role: TagRole;
}

export interface InstaKit {
  photos: KitPhoto[];
  /** 허락을 기다리는 내 사진 수 */
  waiting: number;
  /** 아직 "누가 나왔나"를 안 고른 내 사진 수 */
  undecided: number;
  /** "올리지 말아 주세요"로 빠진 사진 수 */
  excluded: number;
  tags: KitTag[];
  caption: string;
}

/** 인스타그램 한 번에 올릴 수 있는 사진 수(캐러셀) */
export const KIT_MAX_PHOTOS = 10;
export const KIT_HASHTAG = '#해피니스출사';

/** 'YYYY-MM-DDTHH:mm:ss' → 'M.D' */
export function shortDate(wall: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(wall || '');
  return m ? `${Number(m[2])}.${Number(m[3])}` : '';
}

function photoState(consents: PhotoConsent[]): 'READY' | 'WAITING' | 'NO' {
  if (consents.includes('NO')) return 'NO';
  if (consents.includes('PENDING')) return 'WAITING';
  return 'READY';
}

/** 아직 "누가 나왔나"를 안 고른 내 사진(사람 0명 = 안 고름으로 본다) */
export function untaggedPhotoIds(data: PhotoCredits, done: Set<number>): number[] {
  return data.myPhotos.filter((p) => p.people.length === 0 && !done.has(p.photoId)).map((p) => p.photoId);
}

/** 나를 찍은 사진 중 아직 답하지 않은 것 */
export function pendingAboutMe(data: PhotoCredits) {
  return data.aboutMe.filter((a) => a.consent === 'PENDING');
}

/** decided = 이 기기에서 "사람이 안 나왔어요"로 넘긴 사진(서버엔 0명으로 남는다) */
export function buildKit(data: PhotoCredits, meId: number, decided: Set<number> = new Set()): InstaKit {
  const people = new Map(data.participants.map((p) => [p.memberId, p]));
  const photos: KitPhoto[] = [];
  let waiting = 0;
  let undecided = 0;
  let excluded = 0;
  const tagMap = new Map<number, KitTag>();
  const addTag = (id: number, role: TagRole) => {
    if (id === meId) return;
    const person = people.get(id);
    if (!person) return;
    const had = tagMap.get(id);
    // 나를 찍어 준 사람이 사진에도 나왔으면 "찍어 줌"을 앞세운다
    if (!had || (had.role === 'IN_PHOTO' && role === 'TOOK_ME')) tagMap.set(id, { person, role });
  };

  for (const p of data.myPhotos) {
    if (p.people.length === 0 && !decided.has(p.photoId)) { undecided += 1; continue; }
    const state = photoState(p.people.map((x) => x.consent));
    if (state === 'NO') { excluded += 1; continue; }
    if (state === 'WAITING') { waiting += 1; continue; }
    photos.push({ photoId: p.photoId, imageUrl: p.imageUrl, takenBy: null });
    p.people.forEach((x) => addTag(x.memberId, 'IN_PHOTO'));
  }
  for (const a of data.aboutMe) {
    if (a.consent !== 'OK') continue;
    photos.push({ photoId: a.photoId, imageUrl: a.imageUrl, takenBy: a.takenBy });
    addTag(a.takenBy.memberId, 'TOOK_ME');
  }

  const tags = [...tagMap.values()].sort((x, y) => (x.role === y.role ? 0 : x.role === 'TOOK_ME' ? -1 : 1));
  const handles = tags.map((t) => t.person.instagramId).filter((h): h is string => !!h).map((h) => `@${h}`);
  const date = shortDate(data.startDateTime);
  const lines = [`${data.title}${date ? ` (${date})` : ''}`];
  if (handles.length) lines.push('', `with ${handles.join(' ')}`);
  lines.push(handles.length ? KIT_HASHTAG : `\n${KIT_HASHTAG}`);
  return { photos: photos.slice(0, KIT_MAX_PHOTOS), waiting, undecided, excluded, tags, caption: lines.join('\n') };
}

export function roleLabel(t: KitTag): string {
  if (!t.person.instagramId) return '인스타 아이디 없음';
  return t.role === 'TOOK_ME' ? '나를 찍어 줌' : '사진에 나옴 · 허락함';
}

/** "사람이 안 나왔어요"로 넘긴 사진 — 서버엔 0명으로 남으니 이 기기에 기억 */
export function doneKey(gid: number | string, uid: number) { return `credits_done_${gid}_${uid}`; }
export function loadDone(gid: number | string, uid: number): Set<number> {
  try { return new Set(JSON.parse(localStorage.getItem(doneKey(gid, uid)) || '[]')); } catch { return new Set(); }
}

/** 정리 기록에서 누군가 "올리지 말아 주세요"라고 한 사진 — 내 사진에 표시한 사람의 답, 남의 사진에 내가 한 답 */
export function refusedPhotoIds(c: PhotoCredits | null): Set<number> {
  const out = new Set<number>();
  if (!c) return out;
  for (const ph of c.myPhotos) if (ph.people.some((x) => x.consent === 'NO')) out.add(ph.photoId);
  for (const ph of c.aboutMe) if (ph.consent === 'NO') out.add(ph.photoId);
  return out;
}
