import { describe, expect, it } from 'vitest';
import { findBlanks, mailtoHref, nextBlank } from './replyDraft';

describe('replyDraft', () => {
  const text = '비용은 [비용을 적어 주세요]\n- 원본: [답을 적어 주세요]\n[메모]는 그대로';

  it('채울 칸만 찾는다', () => {
    expect(findBlanks(text).map(([a, b]) => text.slice(a, b))).toEqual(['[비용을 적어 주세요]', '[답을 적어 주세요]']);
    expect(findBlanks('다 채웠어요')).toEqual([]);
  });

  it('커서 다음 칸으로 가고 끝이면 처음으로 돈다', () => {
    const [first, second] = findBlanks(text);
    expect(nextBlank(text, 0)).toEqual(first);
    expect(nextBlank(text, first[1])).toEqual(second);
    expect(nextBlank(text, text.length)).toEqual(first);
    expect(nextBlank('', 0)).toBeNull();
  });

  it('메일 주소에 다른 항목을 끼워 넣을 수 없다', () => {
    expect(mailtoHref('a+b@x.com', '제목 & 1', '한 줄\n두 줄')).toBe(`mailto:a%2Bb@x.com?subject=${encodeURIComponent('제목 & 1')}&body=${encodeURIComponent('한 줄\r\n두 줄')}`);
    expect(mailtoHref('a@x.com?bcc=b@y.com', 's', 'b')).toContain('a@x.com%3Fbcc%3Db@y.com?subject=');
  });
});
