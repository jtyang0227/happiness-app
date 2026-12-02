import dns from 'node:dns/promises';
import net from 'node:net';

// SSRF 방어: 외부(공인) 주소로만 나간다. DNS로 얻은 "모든" 주소가 공인이어야 하고, 연결은 그 확인한 IP로만 한다.

function ipv4ToInt(ip: string) {
  return ip.split('.').reduce((acc, o) => (acc << 8) + Number(o), 0) >>> 0;
}
function inCidr4(ip: string, cidr: string) {
  const [base, bits] = cidr.split('/');
  const mask = Number(bits) === 0 ? 0 : (~0 << (32 - Number(bits))) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

const BLOCKED_V4 = [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12',
  '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24',
  '203.0.113.0/24', '224.0.0.0/4', '240.0.0.0/4', '255.255.255.255/32',
];

export function isPublicIp(ip: string): boolean {
  const v = net.isIP(ip);
  if (v === 4) return !BLOCKED_V4.some((c) => inCidr4(ip, c));
  if (v === 6) {
    const x = ip.toLowerCase();
    // IPv4-mapped(::ffff:a.b.c.d) / IPv4-compatible 은 안의 IPv4로 판단
    const mapped = x.match(/^(?:0*:)*:?ffff:(\d+\.\d+\.\d+\.\d+)$/) || x.match(/^::(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicIp(mapped[1]);
    if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(x)) {
      const [hi, lo] = x.slice(7).split(':').map((h) => parseInt(h, 16));
      return isPublicIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    if (x === '::' || x === '::1') return false;
    const first = parseInt(x.split(':')[0] || '0', 16);
    if ((first & 0xfe00) === 0xfc00) return false; // fc00::/7 고유 로컬
    if ((first & 0xffc0) === 0xfe80) return false; // fe80::/10 링크 로컬
    if ((first & 0xff00) === 0xff00) return false; // 멀티캐스트
    if (x.startsWith('64:ff9b:') || x.startsWith('2001:db8:') || x.startsWith('2002:') || x.startsWith('100::')) return false;
    return (first & 0xe000) === 0x2000; // 전역 유니캐스트 2000::/3만
  }
  return false;
}

export class ImportError extends Error {
  constructor(message: string, public code: string) {
    super(message);
  }
}

const BLOCKED_HOSTS = /(^|\.)(localhost|local|internal|localdomain|home|lan|intranet|corp)$/i;

/** URL 자체 검사: http/https, 기본 포트, 사용자 정보 없음, 내부용 호스트 이름 아님. */
export function assertSafeUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new ImportError('올바른 URL이 아닙니다.', 'invalid_url');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new ImportError('http/https 주소만 가져올 수 있습니다.', 'bad_scheme');
  if (u.username || u.password) throw new ImportError('사용자 정보가 들어간 주소는 쓸 수 없습니다.', 'userinfo');
  if (u.port && u.port !== '80' && u.port !== '443') throw new ImportError('기본 포트(80/443)만 허용합니다.', 'bad_port');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (BLOCKED_HOSTS.test(host) || host === 'metadata.google.internal') throw new ImportError('내부 주소는 가져올 수 없습니다.', 'blocked_host');
  if (net.isIP(host) && !isPublicIp(host)) throw new ImportError('내부·사설 IP 주소는 가져올 수 없습니다.', 'private_ip');
  if (!net.isIP(host) && !host.includes('.')) throw new ImportError('도메인 주소가 필요합니다.', 'bad_host');
  return u;
}

export type Lookup = (host: string) => Promise<{ address: string; family: number }[]>;
const defaultLookup: Lookup = (host) => dns.lookup(host, { all: true, verbatim: true });

/** DNS 조회 결과가 전부 공인 IP인지 확인하고 연결할 IP 하나를 돌려준다. */
export async function resolvePublic(host: string, lookup: Lookup = defaultLookup): Promise<{ address: string; family: 4 | 6 }> {
  const bare = host.replace(/^\[|\]$/g, '');
  if (net.isIP(bare)) {
    if (!isPublicIp(bare)) throw new ImportError('내부·사설 IP 주소는 가져올 수 없습니다.', 'private_ip');
    return { address: bare, family: net.isIP(bare) as 4 | 6 };
  }
  let addrs: { address: string; family: number }[];
  try {
    addrs = await lookup(bare);
  } catch {
    throw new ImportError('도메인을 찾을 수 없습니다.', 'dns_failed');
  }
  if (!addrs.length) throw new ImportError('도메인을 찾을 수 없습니다.', 'dns_failed');
  if (addrs.some((a) => !isPublicIp(a.address))) throw new ImportError('내부 주소로 연결되는 도메인은 가져올 수 없습니다.', 'private_dns');
  const pick = addrs.find((a) => a.family === 4) ?? addrs[0];
  return { address: pick.address, family: pick.family as 4 | 6 };
}
