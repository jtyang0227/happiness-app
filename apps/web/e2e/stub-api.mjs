// 가짜 API — 전시 모드가 쓰는 두 경로와 사진만 흉내 낸다. 'jt'는 공개(작업 '여름' 5·'겨울' 8), 'hidden'은 비공개, 'asleep'은 처음 두 번 502(잠든 서버), 'mix'는 가로·세로 사진이 섞인 작가
import { createServer } from 'node:http';

const svg = (color) => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="${color}"/></svg>`;
const photo = (id, name) => ({ id, title: `사진 ${id}`, imageUrl: `http://localhost:4010/img/${name}` });
const photos = [photo(1, 'crimson'), photo(2, 'broken'), photo(3, 'seagreen'), photo(4, 'navy')];
// 세로 사진은 가운데에 원을 그려 둔다 — 두 장을 붙였을 때 잘리지 않았는지 화면에서 보인다
const tall = (color) => `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200"><rect width="800" height="1200" fill="${color}"/><circle cx="400" cy="600" r="300" fill="none" stroke="#fff" stroke-width="12"/></svg>`;
const mixed = [
  { ...photo(11, 'crimson'), imageRatio: '3:2' }, { ...photo(12, 'tall-peru'), imageRatio: '2:3' }, { ...photo(13, 'seagreen'), imageRatio: '3:2' },
  { ...photo(14, 'tall-slateblue'), imageRatio: '2:3' }, { ...photo(15, 'tall-dimgray'), imageRatio: '4:5' },
];
const portfolio = (profileName) => ({
  member: { id: 7, name: '정태', profileName, email: 'secret@example.com', tel: '010-0000-0000' },
  photos, series: [{ id: 5, title: '여름', photoCount: 2 }, { id: 8, title: '겨울', photoCount: 2 }],
});
let asleep = 2;

createServer((req, res) => {
  const send = (status, body, type = 'application/json') => {
    res.writeHead(status, { 'content-type': type, 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' });
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
  };
  const { pathname } = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') return send(204, '');   // 기존 화면의 API 호출은 머리글 때문에 먼저 물어본다
  if (pathname === '/img/broken') return send(404, '');
  if (pathname.startsWith('/img/tall-')) return send(200, tall(pathname.slice(10)), 'image/svg+xml');
  if (pathname.startsWith('/img/')) return send(200, svg(pathname.slice(5)), 'image/svg+xml');
  if (pathname === '/api/portfolio/hidden') return send(403, { status: 'private' });
  if (pathname === '/api/portfolio/asleep' && asleep-- > 0) return send(502, '<html>waking up</html>', 'text/html');
  if (pathname === '/api/portfolio/mix') return send(200, { member: { id: 9, name: '서윤', profileName: 'mix' }, photos: mixed, series: [] });
  if (pathname === '/api/portfolio/jt' || pathname === '/api/portfolio/asleep') return send(200, portfolio('jt'));
  if (pathname === '/api/series/discover') {
    return send(200, { data: [{ id: 5, title: '여름', memberProfileName: 'jt', memberName: '정태', photoCount: 2, coverImageUrl: photos[2].imageUrl }], page: 0, size: 6, hasNext: false });
  }
  if (pathname === '/api/series/5') return send(200, { id: 5, title: '여름', memberId: 7, photos: photos.slice(2) });
  if (pathname === '/api/series/8') return send(200, { id: 8, title: '겨울', memberId: 7, photos: [photos[3], photos[0]] });   // 사진 4는 '여름'에도 있다
  if (pathname === '/api/series/6') return send(200, { id: 6, title: '남의 작업', memberId: 8, photos });
  return send(404, {});
}).listen(4010);
