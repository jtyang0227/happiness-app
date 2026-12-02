// 샘플 데이터 넣기(is_sample = true). 다시 실행하면 샘플만 지우고 새로 넣는다(실데이터는 건드리지 않음).
// 관리자 계정은 ARCHIVE_ADMIN_EMAIL / ARCHIVE_ADMIN_PASSWORD 로 만든다(이미 있으면 그대로 둔다).
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import sharp from 'sharp';
import bcrypt from 'bcryptjs';
import { loadEnv } from './env.mjs';

loadEnv();
const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL이 없습니다'); process.exit(1); }
const sql = postgres(url, { prepare: false, max: 1, onnotice: () => {} });

const useSupabase = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'archive-media';
async function put(storagePath, buf) {
  if (useSupabase) {
    const res = await fetch(`${process.env.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/${bucket}/${storagePath}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'image/webp', 'x-upsert': 'true' },
      body: buf,
    });
    if (!res.ok) throw new Error('upload failed ' + res.status);
    return;
  }
  const full = path.resolve('.data/uploads', storagePath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, buf);
}

// 형식별로 다른 추상 구성의 자리표시 이미지(실제 작품 이미지가 아님).
const PALETTE = ['#2B2A28', '#3E3B36', '#8C8478', '#A8A096', '#BDB6AA', '#C9C2B6', '#D9D4CA', '#E8E4DC', '#6B6B66', '#111111'];
function svgFor(i, w, h, kind) {
  const c = (k) => PALETTE[(i * 3 + k) % PALETTE.length];
  const shapes = {
    image: `<rect width="${w}" height="${h}" fill="${c(0)}"/><circle cx="${w * 0.62}" cy="${h * 0.38}" r="${Math.min(w, h) * 0.22}" fill="${c(4)}"/><rect y="${h * 0.7}" width="${w}" height="${h * 0.3}" fill="${c(2)}"/>`,
    text: `<rect width="${w}" height="${h}" fill="#F1EEE7"/>${Array.from({ length: 14 }, (_, k) => `<rect x="${w * 0.12}" y="${h * 0.14 + k * h * 0.05}" width="${w * (0.5 + ((k * 7 + i) % 5) * 0.06)}" height="${h * 0.012}" fill="#8A8A85"/>`).join('')}<rect x="${w * 0.12}" y="${h * 0.06}" width="${w * 0.4}" height="${h * 0.035}" fill="#111111"/>`,
    website: `<rect width="${w}" height="${h}" fill="#FFFFFF"/><rect width="${w}" height="${h * 0.08}" fill="${c(9)}"/><rect x="${w * 0.08}" y="${h * 0.18}" width="${w * 0.84}" height="${h * 0.42}" fill="${c(5)}"/><rect x="${w * 0.08}" y="${h * 0.66}" width="${w * 0.4}" height="${h * 0.24}" fill="${c(7)}"/><rect x="${w * 0.52}" y="${h * 0.66}" width="${w * 0.4}" height="${h * 0.24}" fill="${c(3)}"/>`,
    book: `<rect width="${w}" height="${h}" fill="${c(6)}"/><rect x="${w * 0.2}" y="${h * 0.12}" width="${w * 0.6}" height="${h * 0.76}" fill="${c(1)}"/><rect x="${w * 0.27}" y="${h * 0.22}" width="${w * 0.46}" height="${h * 0.02}" fill="${c(7)}"/><rect x="${w * 0.27}" y="${h * 0.27}" width="${w * 0.3}" height="${h * 0.02}" fill="${c(7)}"/>`,
    object: `<rect width="${w}" height="${h}" fill="${c(7)}"/><ellipse cx="${w / 2}" cy="${h * 0.78}" rx="${w * 0.3}" ry="${h * 0.04}" fill="${c(4)}"/><rect x="${w * 0.36}" y="${h * 0.32}" width="${w * 0.28}" height="${h * 0.44}" rx="${w * 0.06}" fill="${c(0)}"/>`,
    space: `<rect width="${w}" height="${h}" fill="${c(5)}"/><polygon points="0,${h} ${w * 0.45},${h * 0.35} ${w * 0.45},${h}" fill="${c(1)}"/><rect x="${w * 0.45}" y="${h * 0.35}" width="${w * 0.55}" height="${h * 0.65}" fill="${c(3)}"/><rect x="${w * 0.6}" y="${h * 0.5}" width="${w * 0.12}" height="${h * 0.3}" fill="${c(8)}"/>`,
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${shapes[kind]}</svg>`;
}

const FORMATS = [
  ['Image', 'image'], ['Text', 'text'], ['Website', 'website'], ['Book', 'book'], ['Object', 'object'], ['Space', 'space'],
];
const SUBJECTS = [
  ['Graphic Design', 'graphic-design'], ['Typography', 'typography'], ['Photography', 'photography'], ['Architecture', 'architecture'],
  ['Product', 'product'], ['Interior', 'interior'], ['Publishing', 'publishing'], ['Art', 'art'],
];
const TAGS = ['minimal', 'monochrome', 'grid', 'serif', 'concrete', 'light', 'paper', 'ceramic', 'wood', 'poster', 'editorial', 'archive', 'nature', 'color', 'craft', 'modernism', 'japan', 'korea', 'slow', 'process'];
// 창작 예시용 가상 이름(실존 인물·회사 아님).
const CREATORS = ['Studio Halde', 'Mina Seo', 'Office Rue', 'Ilse Varga', 'North Plate', 'Jun Ahn', 'Atelier Somme', 'Pale Press', 'Hyeon Park', 'Fieldwork', 'Ono & Lark', 'Studio Ember'];

const RATIOS = [[3, 4], [1, 1], [4, 5], [3, 2], [2, 3], [16, 9], [4, 5], [5, 4]];
const ITEMS = [
  ['Morning Light Study', 'image'], ['On Slowness', 'text'], ['An Index of Posters', 'website'], ['Grid Systems, Revisited', 'book'],
  ['Ceramic Cup, Unglazed', 'object'], ['Seaside Pavilion', 'space'], ['Hand-set Specimen', 'image'], ['Paper Weight No. 3', 'object'],
  ['Letters from a Studio', 'text'], ['A Quiet Staircase', 'space'], ['Risograph Swatches', 'image'], ['Wooden Stool, 1956', 'object'],
  ['Quiet Concrete Library', 'space'], ['The Margin Notes', 'book'], ['Type in Motion Archive', 'website'], ['Fog over the Harbour', 'image'],
  ['Why We Keep Things', 'text'], ['Folded Lamp', 'object'], ['Brick Courtyard', 'space'], ['A Catalogue of Blues', 'book'],
  ['Studio Directory', 'website'], ['Window Light, Afternoon', 'image'], ['Notes on Collecting', 'text'], ['Steel Bookend', 'object'],
  ['Reading Room', 'space'], ['Colour and Paper', 'book'], ['Specimen Index', 'website'], ['Snow Field', 'image'],
  ['The Archive as Garden', 'text'], ['Glass Carafe', 'object'], ['Timber Chapel', 'space'], ['Small Press Yearbook', 'book'],
  ['Exhibition Microsite', 'website'], ['Shadow Study No. 7', 'image'], ['Against Novelty', 'text'], ['Linen Pouch', 'object'],
  ['Roof Garden', 'space'], ['Field Guide to Signs', 'book'], ['Poster Wall Online', 'website'], ['Kiln Notes', 'image'],
];
const DESCS = {
  image: '빛과 표면의 관계를 기록한 이미지. 장면보다 분위기를 남기기 위해 수집했다.',
  text: '수집과 기록에 관한 짧은 글. 다시 읽고 싶은 문장을 중심으로 보관한다.',
  website: '구성과 탐색 방식이 인상적인 웹사이트. 정보의 위계를 다루는 방법을 참고한다.',
  book: '판형, 여백, 서체의 조합이 좋은 책. 편집 디자인의 기준점으로 남긴다.',
  object: '재료와 형태가 단정한 오브젝트. 쓰임새가 형태를 결정하는 방식에 주목한다.',
  space: '빛이 머무는 방식이 좋은 공간. 재료의 결과 동선을 함께 기록했다.',
};
const CONTENT = {
  image: (i) => ({ photographer: CREATORS[i % CREATORS.length] }),
  text: (i) => ({ author: CREATORS[i % CREATORS.length], body: '우리는 새로움보다 오래 남는 것을 모은다. 한 번 본 것을 다시 꺼내 볼 수 있을 때 영감은 쌓인다.\n\n수집은 고르는 일이고, 고른다는 것은 버린다는 뜻이기도 하다. 이 아카이브는 그 선택의 기록이다.' }),
  website: (i) => ({ site_name: CREATORS[i % CREATORS.length], url: 'https://example.com/' + i }),
  book: (i) => ({ author: CREATORS[i % CREATORS.length], publisher: 'Pale Press', year: String(1990 + (i % 30)), isbn: '' }),
  object: (i) => ({ brand: CREATORS[i % CREATORS.length], maker: CREATORS[i % CREATORS.length], material: ['Ceramic', 'Oak', 'Steel', 'Glass', 'Linen'][i % 5] }),
  space: (i) => ({ architect: CREATORS[i % CREATORS.length], location: ['Seoul', 'Kyoto', 'Lisbon', 'Copenhagen', 'Busan'][i % 5] }),
};
const SUBJECT_FOR = { image: ['photography', 'art'], text: ['publishing', 'art'], website: ['graphic-design', 'typography'], book: ['publishing', 'typography'], object: ['product', 'interior'], space: ['architecture', 'interior'] };

function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

try {
  // 1) 형식·주제·태그·제작자(없으면 만든다)
  for (const [i, [name, s]] of FORMATS.entries())
    await sql`insert into formats (name, slug, sort_order) values (${name}, ${s}, ${i}) on conflict (slug) do update set name = excluded.name, sort_order = excluded.sort_order`;
  for (const [name, s] of SUBJECTS) await sql`insert into subjects (name, slug) values (${name}, ${s}) on conflict (slug) do nothing`;
  for (const t of TAGS) await sql`insert into tags (name, slug) values (${t}, ${t}) on conflict (slug) do nothing`;
  for (const c of CREATORS) await sql`insert into creators (name, slug) values (${c}, ${slug(c)}) on conflict (slug) do nothing`;

  // 2) 관리자
  const email = (process.env.ARCHIVE_ADMIN_EMAIL || '').trim().toLowerCase();
  const pw = process.env.ARCHIVE_ADMIN_PASSWORD || '';
  if (email && pw) {
    if (process.env.NODE_ENV === 'production' && (pw.length < 12 || pw === 'archive-local-1234')) {
      throw new Error('운영에서는 12자 이상의 새 관리자 비밀번호가 필요합니다.');
    }
    const [exists] = await sql`select id from profiles where email = ${email}`;
    if (!exists) {
      await sql`insert into profiles (email, display_name, role, password_hash) values (${email}, 'Archive Admin', 'admin', ${await bcrypt.hash(pw, 12)})`;
      console.log('admin created:', email);
    }
  }

  // 3) 기존 샘플 정리 후 새로 넣기
  const old = await sql`select storage_path from media_assets where archive_id in (select id from archives where is_sample)`;
  if (!useSupabase) for (const r of old) await fs.rm(path.resolve('.data/uploads', r.storage_path), { force: true });
  await sql`delete from media_assets where archive_id in (select id from archives where is_sample)`;
  await sql`delete from source_records where archive_id in (select id from archives where is_sample)`;
  await sql`delete from collections where is_sample`;
  await sql`delete from archives where is_sample`;

  const fmt = Object.fromEntries((await sql`select slug, id from formats`).map((r) => [r.slug, r.id]));
  const sub = Object.fromEntries((await sql`select slug, id from subjects`).map((r) => [r.slug, r.id]));
  const tag = Object.fromEntries((await sql`select slug, id from tags`).map((r) => [r.slug, r.id]));
  const cre = Object.fromEntries((await sql`select name, id from creators`).map((r) => [r.name, r.id]));

  const ids = [];
  const now = Date.now();
  for (const [i, [title, kind]] of ITEMS.entries()) {
    const [rw, rh] = RATIOS[i % RATIOS.length];
    const w = 1200, h = Math.round((1200 * rh) / rw);
    const s = slug(title);
    const publishedAt = new Date(now - (ITEMS.length - i) * 86400000 * 3);
    const [a] = await sql`insert into archives (title, slug, description, content, format_id, status, is_featured, is_sample, published_at)
      values (${title}, ${s}, ${DESCS[kind]}, ${sql.json(CONTENT[kind](i))}, ${fmt[kind]}, 'published', ${[3, 12, 21, 34].includes(i)}, true, ${publishedAt})
      returning id`;
    ids.push(a.id);
    const svg = Buffer.from(svgFor(i, w, h, kind));
    const out = await sharp(svg).webp({ quality: 80 }).toBuffer();
    const tiny = await sharp(svg).resize(16, 16, { fit: 'inside' }).webp({ quality: 40 }).toBuffer();
    const storagePath = `archives/${a.id}/${randomUUID()}.webp`;
    await put(storagePath, out);
    await sql`insert into media_assets (archive_id, storage_path, media_type, width, height, blur_data, alt_text, is_primary)
      values (${a.id}, ${storagePath}, 'image/webp', ${w}, ${h}, ${'data:image/webp;base64,' + tiny.toString('base64')}, ${title + ' — 샘플 자리표시 이미지'}, true)`;
    if (kind === 'space' || kind === 'object') {
      for (let k = 1; k <= 2; k++) {
        const svg2 = Buffer.from(svgFor(i + k * 5, 1200, 900, kind));
        const p2 = `archives/${a.id}/${randomUUID()}.webp`;
        await put(p2, await sharp(svg2).webp({ quality: 80 }).toBuffer());
        await sql`insert into media_assets (archive_id, storage_path, media_type, width, height, alt_text, sort_order) values (${a.id}, ${p2}, 'image/webp', 1200, 900, ${title + ' 추가 이미지 ' + k}, ${k})`;
      }
    }
    for (const sj of SUBJECT_FOR[kind]) await sql`insert into archive_subjects values (${a.id}, ${sub[sj]})`;
    for (const t of [TAGS[i % TAGS.length], TAGS[(i * 7 + 3) % TAGS.length], TAGS[(i * 11 + 5) % TAGS.length]].filter((v, k, arr) => arr.indexOf(v) === k))
      await sql`insert into archive_tags values (${a.id}, ${tag[t]})`;
    await sql`insert into archive_creators values (${a.id}, ${cre[CREATORS[i % CREATORS.length]]}, 0)`;
    await sql`insert into source_records (archive_id, source_title, creator_credit, license_type, permission_status, attribution_text)
      values (${a.id}, 'HAPPINESS sample', ${CREATORS[i % CREATORS.length]}, 'Sample', 'permitted', '샘플 데이터 — 실제 자료로 교체 예정')`;
    await sql`select archive_refresh_search(${a.id})`;
  }

  const COLS = [
    ['Quiet Materials', 'quiet-materials', '돌, 나무, 종이처럼 조용한 재료로 만든 것들.', [4, 7, 11, 17, 23, 29, 35]],
    ['Light & Space', 'light-and-space', '빛이 머무는 방식이 좋은 공간과 장면.', [0, 5, 9, 12, 18, 21, 24, 30, 36]],
    ['On Collecting', 'on-collecting', '수집과 기록에 관한 글과 책.', [1, 8, 13, 16, 22, 28, 34]],
    ['Grids & Type', 'grids-and-type', '그리드와 타이포그래피의 기준이 되는 자료.', [2, 3, 6, 14, 19, 26, 31]],
    ['Screens Worth Keeping', 'screens-worth-keeping', '다시 열어 보고 싶은 웹사이트.', [2, 14, 20, 26, 32, 38]],
  ];
  for (const [k, [title, s, desc, idx]] of COLS.entries()) {
    const [c] = await sql`insert into collections (title, slug, description, curator_name, status, sort_order, is_sample, published_at)
      values (${title}, ${s}, ${desc}, 'HAPPINESS', 'published', ${k}, true, ${new Date(now - k * 86400000 * 5)}) returning id`;
    for (const [o, n] of idx.entries()) await sql`insert into collection_items values (${c.id}, ${ids[n]}, ${o})`;
  }
  console.log(`seeded ${ITEMS.length} archives, ${COLS.length} collections (sample)`);
} finally {
  await sql.end();
}
