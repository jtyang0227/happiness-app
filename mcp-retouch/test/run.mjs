// 가짜 Retouch4me 서버를 띄우고, 번들된 MCP 서버(dist/retouch-mcp.mjs)를 실제 MCP 클라이언트로 호출해 본다.
// 크레딧·네트워크 없이 요청 형식·폴링·저장·원본 보존·오류 처리를 확인한다. 실행: npm test (먼저 npm run build)
import http from "node:http";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const here = dirname(fileURLToPath(import.meta.url));
const TOKEN = "test-token";
const RESULT = Buffer.from("RETOUCHED-JPEG");
const jobs = new Map();
const received = [];
let credits = 3;

const mock = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const send = (code, obj) => {
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(JSON.stringify(obj));
  };
  if (req.url === "/api/v1/balance" && req.method === "POST") {
    if (req.headers["x-retouch-token"] !== TOKEN) return send(401, { error: "bad token" });
    return send(200, { professional: credits });
  }
  if (req.url === "/api/v1/info/limits") return send(200, { images: { maxMb: 250 } });
  if (req.url === "/api/v1/retoucher/start" && req.method === "POST") {
    const form = await new Request("http://x", { method: "POST", headers: req.headers, body }).formData();
    if (form.get("token") !== TOKEN) return send(401, { error: "bad token" });
    if (credits <= 0) return send(402, { error: "no credits" });
    const file = form.get("file");
    if (!file) return send(400, { error: "No file uploaded" });
    const payload = JSON.parse(form.get("payload"));
    received.push({ name: file.name, type: file.type, size: file.size, payload });
    credits--;
    const id = `job-${received.length}`;
    jobs.set(id, 0);
    return send(200, { status: 200, id });
  }
  const st = req.url.match(/^\/api\/v1\/retoucher\/status\/(.+)$/);
  if (st) {
    const n = (jobs.get(st[1]) ?? 0) + 1;
    jobs.set(st[1], n);
    return send(200, { status: 200, state: n < 2 ? "active" : "completed", progress: n < 2 ? 50 : 100 });
  }
  const gf = req.url.match(/^\/api\/v1\/retoucher\/getFile\/(.+)$/);
  if (gf && jobs.has(gf[1])) {
    res.writeHead(200, { "Content-Type": "image/jpeg" });
    return res.end(RESULT);
  }
  send(404, { error: "not found" });
});
await new Promise((r) => mock.listen(0, r));
const base = `http://127.0.0.1:${mock.address().port}`;

const dir = await mkdtemp(join(tmpdir(), "retouch-test-"));
const ORIGINAL = Buffer.from("ORIGINAL-JPEG");
for (const f of ["a.jpg", "b.png", "c_retouched.jpg", "notes.txt"]) await writeFile(join(dir, f), ORIGINAL);

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [join(here, "..", "dist", "retouch-mcp.mjs")],
  env: { ...process.env, RETOUCH4ME_BASE_URL: base, RETOUCH4ME_TOKEN: TOKEN, RETOUCH4ME_POLL_MS: "20" },
  stderr: "ignore",
});
const client = new Client({ name: "test", version: "1.0.0" });
await client.connect(transport);
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  return { text: r.content.map((c) => c.text).join("\n"), isError: !!r.isError };
};
let passed = 0;
const ok = (msg) => {
  passed++;
  console.log(`ok - ${msg}`);
};

const tools = (await client.listTools()).tools.map((t) => t.name).sort();
assert.deepEqual(tools, ["retouch_balance", "retouch_folder", "retouch_photo", "retouch_presets"]);
ok("도구 4개 노출");

const presets = await call("retouch_presets");
assert.match(presets.text, /natural/);
assert.match(presets.text, /Skin Tone/);
ok("프리셋 목록");

const bal = await call("retouch_balance");
assert.ok(!bal.isError, bal.text);
assert.match(bal.text, /"professional": 3/);
ok("크레딧 조회(X-Retouch-Token 헤더)");

const dry = await call("retouch_photo", { input_path: join(dir, "a.jpg"), dry_run: true });
assert.ok(!dry.isError);
assert.match(dry.text, /dry_run/);
assert.equal(received.length, 0);
assert.doesNotMatch(dry.text, /"Skin Tone"/);
ok("dry_run은 업로드하지 않고 피부톤 보정이 빠져 있음");

const one = await call("retouch_photo", { input_path: join(dir, "a.jpg") });
assert.ok(!one.isError, one.text);
const p = received[0].payload;
assert.equal(p.mode, "professional");
assert.equal(p.outputFormat, "jpeg");
const plugins = p.tasks.map((t) => t.Plugin);
assert.deepEqual(plugins, ["Heal", "Stray Hairs", "Eye Vessels", "Eye Brilliance", "Mattifier", "Dodge Burn", "Portrait Volumes"]);
assert.equal(p.tasks.find((t) => t.Plugin === "Dodge Burn").Alpha2, 0);
assert.equal(received[0].type, "image/jpeg");
assert.deepEqual(await readFile(join(dir, "a_retouched.jpg")), RESULT);
assert.deepEqual(await readFile(join(dir, "a.jpg")), ORIGINAL);
ok("한 장 보정: 권장 순서 payload, 폴링 후 _retouched.jpg 저장, 원본 그대로");

const again = await call("retouch_photo", { input_path: join(dir, "a.jpg") });
assert.match(again.text, /건너뜀/);
assert.equal(received.length, 1);
ok("결과가 이미 있으면 건너뜀(크레딧 안 씀)");

const custom = await call("retouch_photo", {
  input_path: join(dir, "b.png"),
  preset: "minimal",
  overrides: { "Skin Tone": 0.5, Heal: 1.8 },
  glasses: true,
  scale: 1,
  dry_run: true,
});
assert.match(custom.text, /피부톤/);
assert.match(custom.text, /0~1로 맞췄어요/);
assert.match(custom.text, /Glasses Anti Glare/);
ok("덮어쓰기 경고·범위 자르기·안경 옵션");

const folderDry = await call("retouch_folder", { folder: dir, dry_run: true });
assert.match(folderDry.text, /2장/);
assert.doesNotMatch(folderDry.text, /c_retouched|notes\.txt/);
ok("폴더 dry_run: 이미지 2장만(_retouched·txt 제외)");

const folder = await call("retouch_folder", { folder: dir, overwrite: false });
assert.match(folder.text, /완료 1\/2장/);
assert.equal(received.at(-1).type, "image/png");
assert.ok(existsSync(join(dir, "b_retouched.jpg")));
ok("폴더 보정: 이미 된 a는 건너뛰고 b만");

// 크레딧 소진 → 402 안내
await writeFile(join(dir, "d.jpg"), ORIGINAL);
await writeFile(join(dir, "e.jpg"), ORIGINAL);
const out = await call("retouch_folder", { folder: dir });
assert.match(out.text, /크레딧이 부족/);
assert.ok(!existsSync(join(dir, "e_retouched.jpg")));
ok("크레딧 부족이면 친절한 문구로 멈춤");

const bad = await call("retouch_photo", { input_path: join(dir, "notes.txt") });
assert.ok(bad.isError);
ok("이미지가 아니면 거절");

await client.close();
mock.close();
console.log(`\n${passed}개 통과 (${(await readdir(dir)).length}개 파일, ${dir})`);
