import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findLogSites, locate } from '../src/lib/locate.ts';
import { mask } from '../src/lib/mask.ts';
import { parseLog } from '../src/lib/parse.ts';

const jwt = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxIn0', 'abc_DEF-123'].join('.');

test('비밀값과 개인정보가 남지 않는다', () => {
  const cases: [string, string[]][] = [
    ['connect postgresql://happy:s3cr3t@db.example.com:5432/x failed', ['s3cr3t', 'happy', 'db.example.com']],
    [`Authorization: Bearer ${jwt}`, [jwt, 'abc_DEF']],
    [`token ${jwt} 만료`, [jwt, 'eyJ']],
    ['password="hunter 2 long" 다음', ['hunter', 'long']],
    ['{"apiKey":"k-1234","ok":1}', ['k-1234']],
    ['JWT_SECRET=abc123', ['abc123']],
    ['GET https://x.kr/reset-password?token=zzz 실패', ['zzz']],
    ['GET /api/photos?keyword=홍길동 500', ['홍길동']],
    ['GET https://x.kr/proof/short-token 404', ['short-token']],
    ['hash $2a$10$abcdefghijklmnopqrstuv', ['abcdefghij']],
    ['Key (name, tel)=(홍길동, 010-1234-5678) already exists', ['홍길동', '1234']],
    ['a.b+c@test.co.kr / 010 1234 5678 / +82-10-1234-5678', ['a.b', '1234', '5678']],
    ['client 203.0.113.9 and 2001:db8:0:0:1:0:0:1', ['203.0.113.9', '2001:db8']],
    ['발급 실패 memberId=42: x', ['42']],
  ];
  for (const [line, secrets] of cases) {
    const out = mask(line);
    for (const s of secrets) assert.ok(!out.includes(s), `"${s}"가 남음: ${out}`);
  }
});

test('분석에 필요한 글자는 남긴다', () => {
  assert.equal(mask('DB: pool timed out while waiting'), 'DB: pool timed out while waiting');
  assert.equal(mask('happiness_api_rs::routes::gathering_ai 실패'), 'happiness_api_rs::routes::gathering_ai 실패');
  assert.equal(mask('at src/routes/gathering.rs:498:9 12:30:01'), 'at src/routes/gathering.rs:498:9 12:30:01');
});

test('서비스 키는 지우고 비슷한 일반 단어는 남긴다', () => {
  const key = ['re', 'a1B2c3D4e5F6g7H8i9'].join('_');
  assert.equal(mask(`mail ${key} 거절`), 'mail [토큰] 거절');
  assert.equal(mask('representativeimage 없음'), 'representativeimage 없음');
});

test('긴 줄 끝에서 잘려도 비밀값 조각이 남지 않는다', () => {
  const out = mask(`${'가'.repeat(1990)} password=supersecretvalue`);
  assert.ok(!out.includes('super'));
});

test('색상 코드가 있는 줄을 읽고, 모르는 줄은 세어 둔다', () => {
  const r = parseLog("\u001b[2m2026-12-23T01:02:03Z\u001b[0m \u001b[31mERROR\u001b[0m \u001b[2ma::b\u001b[0m\u001b[2m:\u001b[0m 실패\n2026-12-23T01:02:03Z  INFO a: 정상\nthread 'main' panicked at src/x.rs:1:2:\n뭐지");
  assert.deepEqual(r.entries.map((e) => [e.level, e.source, e.message]), [['ERROR', 'a::b', '실패'], ['ERROR', 'panic', 'panicked at src/x.rs:1:2:']]);
  assert.equal(r.linesRead, 4);
  assert.equal(r.linesSkipped, 1);
});

test('로그 문장으로 코드 위치를 찾는다', () => {
  const code = 'fn a() {\n  tracing::error!(target: "BatchService", "정원 알림 실패: id={}: {}", id, e);\n  tracing::warn!("정원 알림");\n}';
  const sites = findLogSites('x.rs', code);
  assert.deepEqual(sites.map((s) => [s.line, s.parts]), [[2, ['정원 알림 실패: id=']]]);
  assert.deepEqual(locate('정원 알림 실패: id=3: 끊김', sites), [{ file: 'x.rs', line: 2, shared: false }]);
  assert.deepEqual(locate('다른 문장', sites), []);
});
