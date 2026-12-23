import { describe, expect, it } from 'vitest';
import { buildCaption, cleanHandle, cleanTag } from './instaCaption';

describe('instaCaption', () => {
  it('cleans handles and tags', () => {
    expect(cleanHandle('@happy.shot_1 ')).toBe('happy.shot_1');
    expect(cleanHandle('한글 아이디')).toBeNull();
    expect(cleanHandle('')).toBeNull();
    expect(cleanTag('#한강 야경')).toBe('한강야경');
    expect(cleanTag('!!!')).toBeNull();
  });

  it('builds a caption without names', () => {
    const text = buildCaption({
      title: '한강 야경 출사', location: '반포 한강공원', startDateTime: '2026-12-26T19:00:00', hashtags: '야경,한강',
      shootTheme: '야경', tags: ['@mina', 'mina', 'bad id'], credits: ['mina', null, 'jun_'],
    });
    expect(text.split('\n')[0]).toBe('2026.12.26 반포 한강공원 출사 📷');
    expect(text).toContain('함께한 사람 @mina');
    expect(text).not.toContain('bad');
    expect(text).toContain('사진 1 @mina · 3 @jun_');
    expect(text.trim().split('\n').pop()).toBe('#야경 #한강 #출사 #사진모임 #해피니스');
  });

  it('leaves out empty parts', () => {
    const text = buildCaption({ title: '', location: '', startDateTime: null, hashtags: null, shootTheme: null, tags: [], credits: [] });
    expect(text).toBe('출사 📷\n\n#출사 #사진모임 #해피니스');
  });
});
