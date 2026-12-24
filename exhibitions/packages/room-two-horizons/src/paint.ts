import { MAX_POINTS, MAX_WAVES, STRIDE, type Wave } from './flock';
import type { Scene, View } from './scene';
import { FRAGMENT, LIGHT_FRAGMENT, LIGHT_VERTEX, VERTEX } from './shader';

const VALUES = ['gap', 'back', 'lights', 'dawn', 'shade'] as const satisfies readonly (keyof Scene)[];

/** 장면 위에 얹히는 것들. 멈춘 장면에는 없다 */
export interface Overlay {
  waves: readonly Wave[];
  touch: { x: number; y: number; strength: number };
  points: Float32Array;
  count: number;
}

export interface Painter {
  paint: (view: View, overlay?: Overlay) => void;
  dispose: () => void;
}

async function load(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

function link(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? '셰이더를 쓸 수 없음');
  return program;
}

/** 셰이더와 지구 그림 두 장을 준비한다. 이 기기에서 그릴 수 없으면 거절한다 */
export async function createPainter(canvas: HTMLCanvasElement, assets: string): Promise<Painter> {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 없음');
  const [city, land] = await Promise.all([load(`${assets}/lights.webp`), load(`${assets}/land.webp`)]);

  const program = link(gl, VERTEX, FRAGMENT);
  const lights = link(gl, LIGHT_VERTEX, LIGHT_FRAGMENT);
  gl.useProgram(program);
  const at = (name: string) => gl.getUniformLocation(program, name);

  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const textures = [city, land].map((image, unit) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  });
  gl.uniform1i(at('cityMap'), 0);
  gl.uniform1i(at('landMap'), 1);
  const places = VALUES.map((name) => [name, at(name)] as const);
  const [size, turn, zoom, earth, waves, wave, waveOf, touch] = ['size', 'turn', 'zoom', 'earth', 'waves', 'wave', 'waveOf', 'touch'].map(at);
  const lightSize = gl.getUniformLocation(lights, 'size');

  // 화면을 덮는 삼각형은 점 자료를 읽지 않으므로 상태를 따로 둔다
  const blank = gl.createVertexArray();
  const dots = gl.createVertexArray();
  const buffer = gl.createBuffer();
  gl.bindVertexArray(dots);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, MAX_POINTS * STRIDE * 4, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, STRIDE * 4, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, STRIDE * 4, 16);
  gl.blendFunc(gl.ONE, gl.ONE);

  const wavePlaces = new Float32Array(MAX_WAVES * 4);
  const waveKinds = new Float32Array(MAX_WAVES * 2);

  return {
    paint(view, overlay) {
      const { width, height } = canvas;
      gl.viewport(0, 0, width, height);
      gl.useProgram(program);
      gl.bindVertexArray(blank);
      gl.disable(gl.BLEND);
      gl.uniform2f(size!, width, height);
      for (const [name, place] of places) gl.uniform1f(place, view.scene[name]);
      gl.uniform1f(zoom!, view.zoom);
      gl.uniform1f(turn!, view.turn);
      gl.uniformMatrix3fv(earth!, false, view.earth);
      overlay?.waves.forEach((w, i) => {
        wavePlaces.set([...w.at, w.age], i * 4);
        waveKinds.set([w.side, w.strength], i * 2);
      });
      gl.uniform1i(waves!, overlay?.waves.length ?? 0);
      gl.uniform4fv(wave!, wavePlaces);
      gl.uniform2fv(waveOf!, waveKinds);
      gl.uniform3f(touch!, overlay?.touch.x ?? 0, overlay?.touch.y ?? 0, overlay?.touch.strength ?? 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (!overlay?.count) return;
      gl.useProgram(lights);
      gl.bindVertexArray(dots);
      gl.enable(gl.BLEND);
      gl.uniform2f(lightSize, width, height);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, overlay.points, 0, overlay.count * STRIDE);
      gl.drawArrays(gl.POINTS, 0, overlay.count);
    },
    dispose() {
      textures.forEach((t) => gl.deleteTexture(t));
      gl.deleteBuffer(buffer);
      [blank, dots].forEach((v) => gl.deleteVertexArray(v));
      [program, lights].forEach((p) => gl.deleteProgram(p));
    },
  };
}
