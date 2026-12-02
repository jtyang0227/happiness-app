import { safeFetch } from './fetch';
import { parseMetadata, type ExtractedMetadata } from './parse';
import { ImportError } from './ssrf';
import { sniffImage } from '../images';

export const HTML_MAX = 2 * 1024 * 1024;
export const IMAGE_MAX = 5 * 1024 * 1024;

export async function fetchPageMetadata(url: string): Promise<{ finalUrl: string; meta: ExtractedMetadata }> {
  const res = await safeFetch(url, { maxBytes: HTML_MAX, timeoutMs: 8000, accept: 'text/html,application/xhtml+xml;q=0.9' });
  if (res.status < 200 || res.status >= 300) throw new ImportError(`사이트가 ${res.status} 응답을 보냈습니다.`, 'bad_status');
  if (!/^(text\/html|application\/xhtml\+xml)/.test(res.contentType)) throw new ImportError('HTML 페이지만 가져올 수 있습니다.', 'not_html');
  const charset = /charset=([\w-]+)/.exec(res.contentType)?.[1]?.toLowerCase();
  let html: string;
  try {
    html = new TextDecoder(charset && charset !== 'utf8' ? charset : 'utf-8').decode(res.body);
  } catch {
    html = res.body.toString('utf8');
  }
  return { finalUrl: res.url, meta: parseMetadata(html, res.url) };
}

/** og:image 내려받기 — 같은 SSRF 검사 + 5MB + 매직 바이트 확인. */
export async function fetchImage(url: string): Promise<Buffer> {
  const res = await safeFetch(url, { maxBytes: IMAGE_MAX, timeoutMs: 8000, accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif' });
  if (res.status < 200 || res.status >= 300) throw new ImportError('대표 이미지를 받지 못했습니다.', 'image_status');
  if (!sniffImage(res.body)) throw new ImportError('대표 이미지가 지원하는 이미지 파일이 아닙니다.', 'image_type');
  return res.body;
}

export { ImportError };
