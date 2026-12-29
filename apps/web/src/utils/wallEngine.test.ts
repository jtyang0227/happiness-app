import { readFileSync } from 'node:fs';
import { WALL_PIECES } from './wallPieces';
import type { WallPhoto } from './wallPhotos';

vi.mock('./godotEngine', () => ({ ENGINE_BASE: '/wall/v1', engineCanRun: () => true, engineScript: async () => {}, engineFetch: vi.fn() }));

const gd = (name: string) => readFileSync(`../wall/scripts/${name}.gd`, 'utf8');
const photo = (key: string): WallPhoto => ({ key, src: `/${key}.webp`, title: key } as WallPhoto);

/** 가짜 브라우저 그림·엔진으로 벽을 켠다 */
async function turnOn() {
  vi.resetModules();
  localStorage.clear();
  vi.stubGlobal('Image', class { src = ''; naturalWidth = 8; naturalHeight = 4; decode = async () => {}; });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: () => {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  } as any);
  const win = window as any;
  const startGame = vi.fn(async () => {});
  win.HappyWallEngine = class { startGame = startGame; };
  const { wall } = await import('./wallEngine');
  const states: string[] = [];
  wall.attach(document.createElement('div'), (s) => states.push(s));
  const list = [photo('a'), photo('b')];
  wall.photos(list, list[0]);
  wall.start();
  await vi.waitFor(() => expect(startGame).toHaveBeenCalled());
  return { wall, bridge: win.happyWall, states };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

test('작품 이름과 차례가 엔진과 같다', () => {
  const kinds = JSON.parse(gd('piece').match(/const KINDS := (\[[^\]]*\])/)![1]);
  const order = JSON.parse(readFileSync('src/utils/wallEngine.ts', 'utf8').match(/const ORDER: WallPiece\[\] = (\[[^\]]*\])/)![1].replaceAll("'", '"'));
  expect(order).toEqual(kinds);
  expect(WALL_PIECES.map(p => p.key).sort()).toEqual([...kinds].sort());
});

test('엔진이 읽는 칸을 화면이 모두 내어 준다', async () => {
  const { bridge } = await turnOn();
  const names = [...new Set([...gd('web').matchAll(/_page\.([a-z]+)/g)].map(m => m[1]))];
  expect(names.length).toBeGreaterThan(10);
  expect(names.filter(n => !(n in bridge))).toEqual([]);
  expect(bridge).toMatchObject({ piece: 'tour', first: 'prints', next: false, paused: false, tempo: 1.2 });
  expect(bridge.photo).toMatchObject({ id: 'a', w: 8, h: 4 });
});

test('손은 방금 움직인 것만 표시하고, 엔진이 읽기 전에는 표시를 지우지 않는다', async () => {
  const { wall, bridge } = await turnOn();
  const hand = (x: number, down = true) => ({ x, y: 0.25, down });
  wall.hands(new Map([[7, hand(0.5)]]), 7);
  expect(bridge.hands).toBe('p7,0.5000,0.2500,1,m;');
  // 엔진이 아직 못 읽었는데 손을 뗐다 — 눌렀던 움직임을 놓치지 않는다
  wall.hands(new Map([[7, hand(0.5, false)]]));
  expect(bridge.hands).toBe('p7,0.5000,0.2500,0,m;');
  bridge.hands = bridge.hands.replaceAll(',m;', ';'); // 엔진이 읽었다
  wall.hands(new Map([[7, hand(0.5, false)], [8, hand(0.75)]]), 8);
  expect(bridge.hands).toBe('p7,0.5000,0.2500,0;p8,0.7500,0.2500,1,m;');
});

test('다음 작품과 쉬는 시간은 켜진 뒤에만 엔진에 닿는다', async () => {
  const { wall, bridge, states } = await turnOn();
  wall.next();
  expect(bridge.next).toBe(false);
  bridge.ready();
  wall.next();
  wall.tempo(5);
  expect(bridge).toMatchObject({ next: true, tempo: 5 });
  expect(states.at(-1)).toBe('on');
  bridge.hung('sand');
  expect(localStorage.getItem('wall_last_shown')).toBe('sand');
});
