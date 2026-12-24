import { earthMatrix, type Scene } from './scene';
import { FRAGMENT, VERTEX } from './shader';

const VALUES = ['gap', 'back', 'lights', 'dawn', 'shade'] as const satisfies readonly (keyof Scene)[];

export interface Painter {
  paint: (scene: Scene, headingDeg: number) => void;
  dispose: () => void;
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

async function load(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

/** 셰이더와 지구 그림 두 장을 준비한다. 이 기기에서 그릴 수 없으면 거절한다 */
export async function createPainter(canvas: HTMLCanvasElement, assets: string): Promise<Painter> {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 없음');
  const [city, land] = await Promise.all([load(`${assets}/lights.webp`), load(`${assets}/land.webp`)]);

  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? '셰이더를 쓸 수 없음');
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
  const [size, turn, zoom, earth] = ['size', 'turn', 'zoom', 'earth'].map(at);

  return {
    paint(scene, headingDeg) {
      const { width, height } = canvas;
      gl.viewport(0, 0, width, height);
      gl.uniform2f(size!, width, height);
      for (const [name, place] of places) gl.uniform1f(place, scene[name]);
      // 세로로 긴 화면에서는 더 넓게 보고, 해를 조금만 옆으로 비킨다
      const aspect = width / height;
      gl.uniform1f(zoom!, aspect < 1 ? 0.74 : 0.6);
      gl.uniform1f(turn!, Math.min(0.24, aspect * 0.14) * (1 - Math.min(1, scene.back / 8)));
      gl.uniformMatrix3fv(earth!, false, earthMatrix(scene, headingDeg));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      textures.forEach((t) => gl.deleteTexture(t));
      gl.deleteProgram(program);
    },
  };
}
