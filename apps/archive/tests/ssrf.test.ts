import { describe, expect, it } from 'vitest';
import { assertSafeUrl, isPublicIp, resolvePublic } from '@/lib/import/ssrf';

describe('isPublicIp', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.0.10', '169.254.169.254', '100.64.0.1', '0.0.0.0',
    '::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a9fe:a9fe', '224.0.0.1', '2001:db8::1',
  ])('blocks %s', (ip) => expect(isPublicIp(ip)).toBe(false));
  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111', '::ffff:8.8.8.8'])('allows %s', (ip) => expect(isPublicIp(ip)).toBe(true));
});

describe('assertSafeUrl', () => {
  it.each([
    ['file:///etc/passwd', 'bad_scheme'],
    ['ftp://example.com', 'bad_scheme'],
    ['http://localhost/', 'blocked_host'],
    ['http://foo.internal/', 'blocked_host'],
    ['http://127.0.0.1/', 'private_ip'],
    ['http://[::1]/', 'private_ip'],
    ['http://169.254.169.254/latest/meta-data/', 'private_ip'],
    ['http://metadata.google.internal/', 'blocked_host'],
    ['http://user:pw@example.com/', 'userinfo'],
    ['http://example.com:8080/', 'bad_port'],
    ['http://intranet/', 'blocked_host'],
    ['http://2130706433/', 'private_ip'],
  ])('rejects %s', (u, code) => expect(() => assertSafeUrl(u)).toThrowError(expect.objectContaining({ code })));
  it('accepts a normal https url', () => expect(assertSafeUrl('https://example.com/a?b=1').hostname).toBe('example.com'));
});

describe('resolvePublic', () => {
  it('rejects when any resolved address is private (DNS rebinding style)', async () => {
    await expect(resolvePublic('evil.example', async () => [{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.5', family: 4 }])).rejects.toMatchObject({ code: 'private_dns' });
  });
  it('returns the public address', async () => {
    await expect(resolvePublic('ok.example', async () => [{ address: '93.184.216.34', family: 4 }])).resolves.toEqual({ address: '93.184.216.34', family: 4 });
  });
});
