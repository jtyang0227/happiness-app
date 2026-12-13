import { describe, expect, it } from 'vitest';
import { embedCode } from './EmbedCodeModal';

describe('embedCode — 다른 사이트에 붙일 슬라이드쇼 iframe 코드', () => {
  it('지금 사이트 주소와 슬라이드쇼 경로를 쓴다', () => {
    const code = embedCode('https://happiness.io.kr', 'jt-yang', '800', '500');
    expect(code).toContain('src="https://happiness.io.kr/portfolio/jt-yang/slideshow"');
    expect(code).toContain('width="800" height="500"');
    expect(code).toContain('title="jt-yang 포트폴리오"');
    expect(code).not.toContain('app.example.com');
  });

  it('주소·제목에 들어가는 이름은 이스케이프한다', () => {
    const code = embedCode('https://happiness.io.kr', 'a"b<c', '100%', '600');
    expect(code).toContain('/portfolio/a%22b%3Cc/slideshow');
    expect(code).toContain('title="a&quot;b&lt;c 포트폴리오"');
  });
});
