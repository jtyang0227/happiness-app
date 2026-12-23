import { describe, expect, it } from 'vitest';
import { buildKit, pendingAboutMe, refusedPhotoIds, shortDate, untaggedPhotoIds } from './photoCredits';

const person = (memberId: number, instagramId: string | null) => ({ memberId, name: `회원${memberId}`, avatarUrl: null, instagramId });
const base = {
  gatheringId: 1, title: '성수 야경 출사', status: 'ENDED', startDateTime: '2026-12-20T18:00:00',
  participants: [person(1, 'host'), person(2, 'me'), person(3, null), person(4, 'minji')],
  myPhotos: [] as any[], aboutMe: [] as any[],
};

describe('photoCredits', () => {
  it('올리지 말아 달라는 사진 — 인스타 글 만들기에서 뺄 것', () => {
    expect(refusedPhotoIds(null).size).toBe(0);
    const ids = refusedPhotoIds({
      ...base,
      myPhotos: [
        { photoId: 10, imageUrl: 'a', people: [{ memberId: 1, consent: 'OK' }, { memberId: 3, consent: 'NO' }] },
        { photoId: 11, imageUrl: 'b', people: [{ memberId: 1, consent: 'PENDING' }] },
      ],
      aboutMe: [
        { photoId: 20, imageUrl: 'e', takenBy: person(4, 'minji'), consent: 'NO' },
        { photoId: 21, imageUrl: 'f', takenBy: person(1, 'host'), consent: 'OK' },
      ],
    });
    expect([...ids].sort()).toEqual([10, 20]);
  });

  it('날짜', () => {
    expect(shortDate('2026-01-05T10:00:00')).toBe('1.5');
    expect(shortDate('')).toBe('');
  });

  it('허락된 사진만 꾸러미에, 대기·거절은 수만', () => {
    const kit = buildKit({
      ...base,
      myPhotos: [
        { photoId: 10, imageUrl: 'a', people: [{ memberId: 1, consent: 'OK' }, { memberId: 2, consent: 'OK' }] },
        { photoId: 11, imageUrl: 'b', people: [{ memberId: 3, consent: 'PENDING' }] },
        { photoId: 12, imageUrl: 'c', people: [{ memberId: 1, consent: 'NO' }] },
        { photoId: 13, imageUrl: 'd', people: [] },
      ],
      aboutMe: [
        { photoId: 20, imageUrl: 'e', takenBy: person(4, 'minji'), consent: 'OK' },
        { photoId: 21, imageUrl: 'f', takenBy: person(1, 'host'), consent: 'NO' },
      ],
    }, 2, new Set([13]));
    expect(kit.photos.map((p) => p.photoId)).toEqual([10, 13, 20]);
    expect(kit.waiting).toBe(1);
    expect(kit.undecided).toBe(0);
    expect(kit.excluded).toBe(1);
    expect(kit.tags.map((t) => [t.person.memberId, t.role])).toEqual([[4, 'TOOK_ME'], [1, 'IN_PHOTO']]);
    expect(kit.caption).toBe('성수 야경 출사 (12.20)\n\nwith @minji @host\n#해피니스출사');
  });

  it('안 고른 사진은 꾸러미에 넣지 않는다', () => {
    const kit = buildKit({ ...base, myPhotos: [{ photoId: 1, imageUrl: 'a', people: [] }] }, 2);
    expect(kit.photos).toEqual([]);
    expect(kit.undecided).toBe(1);
  });

  it('태그할 아이디가 없으면 해시태그만', () => {
    const kit = buildKit({ ...base, myPhotos: [{ photoId: 1, imageUrl: 'a', people: [{ memberId: 3, consent: 'OK' }] }] }, 2);
    expect(kit.caption).toBe('성수 야경 출사 (12.20)\n\n#해피니스출사');
    expect(kit.tags[0].person.memberId).toBe(3);
  });

  it('물어볼 것', () => {
    const data = { ...base,
      myPhotos: [{ photoId: 1, imageUrl: 'a', people: [] }, { photoId: 2, imageUrl: 'b', people: [{ memberId: 2, consent: 'OK' }] }],
      aboutMe: [{ photoId: 3, imageUrl: 'c', takenBy: person(1, 'host'), consent: 'PENDING' }] };
    expect(untaggedPhotoIds(data as any, new Set())).toEqual([1]);
    expect(untaggedPhotoIds(data as any, new Set([1]))).toEqual([]);
    expect(pendingAboutMe(data as any)).toHaveLength(1);
  });
});
