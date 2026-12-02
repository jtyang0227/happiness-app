import { describe, expect, it } from 'vitest';
import { parseArchiveParams, toQuery } from '@/lib/archive-params';
import { sniffImage } from '@/lib/images';

describe('archive params', () => {
  it('drops unknown values and keeps valid ones', () => {
    const p = parseArchiveParams({ format: 'image', subject: 'Bad Slug!', tags: 'a,b,../x', sort: 'evil', view: 'list', from: '2024' });
    expect(p).toMatchObject({ format: 'image', subject: undefined, tags: ['a', 'b'], sort: 'latest', view: 'list', from: 2024 });
    expect(toQuery(p)).toBe('format=image&tags=a%2Cb&from=2024&view=list');
  });
});

describe('sniffImage', () => {
  it('detects by magic bytes, not by name', () => {
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('jpeg');
    expect(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(sniffImage(Buffer.from('RIFF0000WEBPVP8 '))).toBe('webp');
  });
});
