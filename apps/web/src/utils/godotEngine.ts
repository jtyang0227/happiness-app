/**
 * 웹에서 여는 Godot 장면들이 같이 쓰는 엔진 받기 — 첫 화면 사진 벽(wallEngine)과 걸어 다니는 전시장(hallEngine).
 * 엔진 파일은 하나(public/wall/v1, gzip 9.5MB)라 한쪽을 본 사람은 다시 받지 않는다.
 */
export const ENGINE_BASE = '/wall/v1';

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

/** 엔진이 파일을 달라고 할 때 — 엔진 본체는 눌러 둔 것을 받아 풀어 준다 */
export async function engineFetch(file: string, onBytes: (n: number) => void = () => {}): Promise<Response> {
  const wasm = file.endsWith('.wasm');
  const res = await fetch(wasm ? `${ENGINE_BASE}/engine.bin` : file);
  if (!res.ok || !res.body) throw new Error(file);
  const body = counted(res, onBytes);
  if (!wasm) return new Response(body);
  return new Response(body.pipeThrough(new DecompressionStream('gzip')), { headers: { 'Content-Type': 'application/wasm' } });
}

export function engineScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = `${ENGINE_BASE}/wall.js`;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error(el.src));
    document.head.appendChild(el);
  });
}
