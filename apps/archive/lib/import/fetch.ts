import http from 'node:http';
import https from 'node:https';
import type { LookupFunction } from 'node:net';
import { assertSafeUrl, ImportError, resolvePublic, type Lookup } from './ssrf';

export interface FetchOptions {
  maxBytes: number;
  timeoutMs: number;
  accept: string;
  maxRedirects?: number;
  /** 테스트에서만 바꾼다(로컬 서버용). 운영 코드는 기본값(SSRF 검사)을 쓴다. */
  resolve?: (host: string) => Promise<{ address: string; family: 4 | 6 }>;
  lookup?: Lookup;
}

export interface FetchResult {
  url: string;
  status: number;
  contentType: string;
  body: Buffer;
}

const UA = 'HAPPINESS-Archive-Importer/1.0 (+metadata preview)';

/** 검증한 IP로만 연결하는 GET. 리다이렉트는 직접 따라가며 매번 다시 검사한다. */
export async function safeFetch(rawUrl: string, opts: FetchOptions): Promise<FetchResult> {
  let url = assertSafeUrl(rawUrl);
  const maxRedirects = opts.maxRedirects ?? 3;
  const deadline = Date.now() + opts.timeoutMs;
  for (let hop = 0; ; hop++) {
    const target = opts.resolve ? await opts.resolve(url.hostname) : await resolvePublic(url.hostname, opts.lookup);
    const res = await requestOnce(url, target, opts, Math.max(deadline - Date.now(), 1));
    if (res.status >= 300 && res.status < 400 && res.location) {
      if (hop >= maxRedirects) throw new ImportError('리다이렉트가 너무 많습니다.', 'too_many_redirects');
      url = assertSafeUrl(new URL(res.location, url).toString());
      continue;
    }
    return { url: url.toString(), status: res.status, contentType: res.contentType, body: res.body };
  }
}

function requestOnce(
  url: URL,
  target: { address: string; family: 4 | 6 },
  opts: FetchOptions,
  timeoutMs: number,
): Promise<{ status: number; contentType: string; location?: string; body: Buffer }> {
  const pinned: LookupFunction = (_host, options, cb) => {
    if (options && (options as { all?: boolean }).all) (cb as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [{ address: target.address, family: target.family }]);
    else cb(null, target.address, target.family);
  };
  const mod = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = mod.request(
      url,
      {
        method: 'GET',
        lookup: pinned,
        agent: false,
        timeout: timeoutMs,
        headers: { 'User-Agent': UA, Accept: opts.accept, 'Accept-Encoding': 'identity' },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const contentType = String(res.headers['content-type'] ?? '').toLowerCase();
        if (status >= 300 && status < 400) {
          res.resume();
          return resolve({ status, contentType, location: String(res.headers.location ?? ''), body: Buffer.alloc(0) });
        }
        const declared = Number(res.headers['content-length'] ?? 0);
        if (declared > opts.maxBytes) {
          res.destroy();
          return reject(new ImportError('응답이 너무 큽니다.', 'too_large'));
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (c: Buffer) => {
          size += c.length;
          if (size > opts.maxBytes) {
            res.destroy();
            reject(new ImportError('응답이 너무 큽니다.', 'too_large'));
          } else chunks.push(c);
        });
        res.on('end', () => resolve({ status, contentType, body: Buffer.concat(chunks) }));
        res.on('error', reject);
      },
    );
    const timer = setTimeout(() => req.destroy(new ImportError('응답 시간이 초과되었습니다.', 'timeout')), timeoutMs);
    req.on('timeout', () => req.destroy(new ImportError('응답 시간이 초과되었습니다.', 'timeout')));
    req.on('error', (e) => reject(e instanceof ImportError ? e : new ImportError('사이트에 연결하지 못했습니다.', 'connect_failed')));
    req.on('close', () => clearTimeout(timer));
    req.end();
  });
}
