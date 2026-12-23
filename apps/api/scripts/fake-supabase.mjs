// 계약 테스트용 가짜 Supabase Storage — 업로드(POST /storage/v1/object/{bucket}/{key})와 삭제(DELETE /storage/v1/object/{bucket})를
// 받아 메모리에 기록한다. 올린 객체는 공개 주소(GET /storage/v1/object/public/{bucket}/{key})로 다시 내려준다. GET /__log 로 받은 요청 목록, DELETE /__log 로 비우기. 외부 네트워크 없이 업로드 성공 경로를 확인하려고 쓴다.
import http from 'node:http';
const port = Number(process.env.FAKE_SUPABASE_PORT ?? 54321);
let log = [];
const objects = new Map(); // 키 → {body, contentType, cacheControl} — 공개 주소 GET으로 돌려준다(사진 일괄 처리 스크립트 확인용)
http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    if (req.url === '/__log') {
      if (req.method === 'DELETE') log = [];
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(log));
      return;
    }
    const pub = req.url.match(/^\/storage\/v1\/object\/public\/[^/]+\/(.+)$/);
    if (req.method === 'GET' && pub) {
      const o = objects.get(decodeURIComponent(pub[1]));
      if (!o) { res.writeHead(404).end('{"error":"not found"}'); return; }
      res.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Content-Type': o.contentType, 'Cache-Control': o.cacheControl }).end(o.body);
      return;
    }
    const up = req.url.match(/^\/storage\/v1\/object\/[^/]+\/(.+)$/);
    if ((req.method === 'POST' || req.method === 'PUT') && up) {
      objects.set(decodeURIComponent(up[1]), { body, contentType: req.headers['content-type'] ?? 'application/octet-stream', cacheControl: req.headers['cache-control'] ?? 'no-cache' });
    }
    log.push({ method: req.method, url: req.url, contentType: req.headers['content-type'] ?? null, auth: req.headers.authorization ?? null,
      upsert: req.headers['x-upsert'] ?? null, cacheControl: req.headers['cache-control'] ?? null, size: body.length, body: req.method === 'DELETE' ? body.toString() : undefined });
    res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"Key":"ok"}');
  });
}).listen(port, () => console.log(`fake supabase on ${port}`));
