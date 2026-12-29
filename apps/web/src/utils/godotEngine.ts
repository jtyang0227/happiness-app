/**
 * 웹에서 여는 Godot 장면들이 같이 쓰는 엔진 받기 — 첫 화면 사진 벽(wallEngine)과 걸어 다니는 전시장(hallEngine).
 * 엔진은 둘이다. 벽은 필요한 것만 담아 다시 지은 엔진(gzip 3.3MB, apps/wall/tools/engine)을, 전시장은 공식 엔진(9.5MB)을 쓴다.
 */
export const WALL_ENGINE = '/wall/v5';
export const HALL_ENGINE = '/wall/v1';

/** 그래픽·압축 풀기를 쓸 수 있는 브라우저인가 */
export function engineCanRun(): boolean {
  if (typeof window === 'undefined' || typeof WebAssembly === 'undefined' || !('DecompressionStream' in window)) return false;
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return Boolean(gl);
}

function counted(res: Response, onBytes: (n: number) => void): ReadableStream<Uint8Array<ArrayBuffer>> {
  return res.body!.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, out) { onBytes(chunk.byteLength); out.enqueue(chunk); },
  }));
}

/** 엔진이 파일을 달라고 할 때 — 엔진 본체는 눌러 둔 것을 받아 풀어 준다. 벽과 전시장이 이 함수를 번갈아 걸어 두므로 어느 엔진인지는 이름으로 가른다 */
export async function engineFetch(file: string, onBytes: (n: number) => void = () => {}): Promise<Response> {
  const wasm = file.endsWith('.wasm');
  const res = await fetch(wasm ? `${file.startsWith('/hall/') ? HALL_ENGINE : WALL_ENGINE}/engine.bin` : file);
  if (!res.ok || !res.body) throw new Error(file);
  const body = counted(res, onBytes);
  if (!wasm) return new Response(body);
  return new Response(body.pipeThrough(new DecompressionStream('gzip')), { headers: { 'Content-Type': 'application/wasm' } });
}

const engines = new Map<string, Promise<any>>();

/** 엔진 켜는 코드를 받아 그 엔진의 생성자를 돌려준다. 둘 다 같은 전역 이름에 올리므로 받자마자 챙겨 두고 다시 받지 않는다 */
export function engineScript(base: string): Promise<any> {
  if (!engines.has(base)) {
    engines.set(base, new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = `${base}/wall.js`;
      el.onload = () => resolve((window as any).HappyWallEngine);
      el.onerror = () => { engines.delete(base); reject(new Error(el.src)); };
      document.head.appendChild(el);
    }));
  }
  return engines.get(base)!;
}
