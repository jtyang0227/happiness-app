import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOPS, LOUD, SOUND_BASE, STRINGS, VOICES, noteAt, soundsOf } from './wallSound';
import { WALL_PIECES } from './wallPieces';

const WALL = resolve(__dirname, '../../../wall');
const sets = readFileSync(resolve(WALL, 'scripts/sound.gd'), 'utf8');

describe('사진 벽 소리', () => {
  it.each(WALL_PIECES.map(p => p.key))('%s: 시험판(sound.gd)과 같은 소리를 같은 크기와 높이로 낸다', (key) => {
    const set = sets.match(new RegExp(`"${key}": \\{([^}]*)\\}`))![1];
    const file = (part: string) => set.match(new RegExp(`"${part}": preload\\("res://sounds/([\\w-]+)\\.wav"\\)`))?.[1];
    const [slow, fast] = set.match(/Vector2\(([\d.]+), ([\d.]+)\)/)!.slice(1).map(Number);
    const bed = sets.match(new RegExp(`const BEDS := \\{.*"${key}": preload\\("res://sounds/([\\w-]+)\\.wav"\\)`))?.[1];
    expect(VOICES[key]).toEqual({
      rub: file('rub'), loud: Number(set.match(/"loud": ([\d.]+)/)![1]), slow, fast,
      wake: file('wake'), begin: file('begin'), open: file('open'), bed,
    });
  });

  it('한 번 나는 소리의 크기도 시험판과 같다', () => {
    for (const [moment, loud] of Object.entries(LOUD)) {
      expect(Number(sets.match(new RegExp(`_ring\\("${moment}", .*, ([\\d.]+)\\)`))![1]), moment).toBe(loud);
    }
  });

  it('되풀이하는 소리의 한 바퀴가 원본 길이와 같다(다르면 이음매가 들린다)', () => {
    for (const [name, long] of Object.entries(LOOPS)) {
      const head = readFileSync(resolve(WALL, `sounds/${name}.wav`)).subarray(0, 44);
      expect(head.readUInt32LE(40) / head.readUInt32LE(28), name).toBeCloseTo(long, 3);
    }
  });

  it('작품마다 필요한 소리 파일이 모두 있고, 되풀이하는 소리는 길이가 적혀 있다', () => {
    for (const { key } of WALL_PIECES) {
      for (const name of soundsOf(key)) expect(statSync(resolve(__dirname, `../../public${SOUND_BASE}/${name}.mp3`)).size, name).toBeGreaterThan(5000);
      expect(LOOPS[VOICES[key].rub]).toBeGreaterThan(0);
    }
  });

  it('현은 왼쪽에서 오른쪽으로 갈수록 높아지고, 녹음에서 반 옥타브 넘게 늘리지 않는다', () => {
    let before = 0;
    for (let step = 0; step < 18; step += 1) {
      const { near, rate } = noteAt((step + 0.5) / 18);
      expect(rate).toBeGreaterThan(0.7);
      expect(rate).toBeLessThan(1.5);
      expect(2 ** near * rate).toBeGreaterThan(before);
      before = 2 ** near * rate;
    }
    expect(noteAt(-1)).toEqual(noteAt(0));
    expect(noteAt(1).near).toBe(STRINGS.length - 1);
  });
});
