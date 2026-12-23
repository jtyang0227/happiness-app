import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildIndex, findLogSites, locate, locateByText } from '../src/lib/locate.ts';
import { mask } from '../src/lib/mask.ts';
import { parseLog } from '../src/lib/parse.ts';
import { splitSql } from '../src/lib/sql.ts';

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
  assert.deepEqual(locateByText('정원 알림 실패: id=3: 끊김', sites), [{ file: 'x.rs', line: 2, role: 'log' }]);
  assert.deepEqual(locateByText('다른 문장', sites), []);
});

const API_LINE = '2026-12-23T13:52:40.807904Z ERROR request{id=cb7fe417d80a method=POST route=/api/x/{id}}: happiness_api_rs::error: [ERROR] Unhandled exception 값이 없음 at=src/routes/x.rs:7';

test('요청 번호·경로·코드 줄을 글자 로그와 JSON 로그에서 똑같이 읽는다', () => {
  const json = JSON.stringify({ timestamp: '2026-12-23T13:52:40.807904Z', level: 'ERROR', fields: { message: '[ERROR] Unhandled exception 값이 없음', at: 'src/routes/x.rs:7' }, target: 'happiness_api_rs::error', span: { id: 'cb7fe417d80a', method: 'POST', route: '/api/x/{id}', name: 'request' } });
  const [a, b] = parseLog(`${API_LINE}\n${json}`).entries;
  assert.deepEqual(a, b);
  assert.deepEqual([a?.requestId, a?.route, a?.code, a?.message], ['cb7fe417d80a', 'POST /api/x/{id}', 'src/routes/x.rs:7', '[ERROR] Unhandled exception 값이 없음']);
  assert.equal(parseLog('2026-12-23T13:52:40Z  INFO request{id=cb7fe417d80a method=GET route=/x}: a: 정상').linesSkipped, 0);
});

test('저장소 밖을 가리키거나 다른 곳에서 찍은 위치는 믿지 않는다', () => {
  for (const bad of ['/rustc/abc/function.rs:250', '../../etc/passwd:1', 'src/../x.rs:1']) assert.equal(parseLog(API_LINE.replace('src/routes/x.rs:7', bad)).entries[0]?.code, null, bad);
  assert.equal(parseLog(API_LINE.replace('happiness_api_rs::error', 'happiness_api_rs::other')).entries[0]?.code, null);
});

test('오류 줄과 요청을 처리한 함수를 찾고, 공통 함수는 뒤로 보낸다', () => {
  const code = ['fn router() {', '  r.route("/api/x/{id}", get(read).post(save))', '}', 'fn sql_err(e: E) -> AppError {', '  internal(e)', '}', 'async fn save() {', '  fail()', '}'].join('\n');
  const index = buildIndex(new Map([['apps/api-rs/src/routes/x.rs', code]]));
  const at = (line: number) => locate(parseLog(API_LINE.replace('x.rs:7', `x.rs:${line}`)).entries[0]!, index).map((l) => [l.line, l.role]);
  assert.deepEqual(at(8), [[8, 'error'], [7, 'handler']]);
  assert.deepEqual(at(5), [[7, 'handler'], [5, 'shared']]);
});

test('SQL을 문장으로 나눌 때 주석과 문자열에 속지 않는다', () => {
  const sql = "-- DROP TABLE a;\n/* x;\n y */ SELECT 'a;b';\nCREATE FUNCTION f() AS $$ DELETE FROM a; $$;\n";
  assert.deepEqual(splitSql(sql), [{ sql: "SELECT ''", line: 3 }, { sql: "CREATE FUNCTION f() AS ''", line: 4 }]);
});
