import { CELLS, restField, type Daylight, type Stroke } from './dune';
import { MEASURE, STEP, VERTEX, VIEW } from './shader';

const REGIONS = 8;
/** 손끝의 넓이와 세기 */
const HAND = { width: 0.28, force: 2.2 };
/** 무너진 자리가 되돌아오는 빠르기. 1분쯤이면 거의 돌아온다 */
const WIND = 0.00004;

interface Program { use: () => void; at: (name: string) => WebGLUniformLocation | null }
interface Layer { texture: WebGLTexture; frame: WebGLFramebuffer }

/** GPU 위의 모래밭. 쌓고, 흘리고, 재고, 그린다 */
export class Sand {
  private readonly gl: WebGL2RenderingContext;
  private readonly step: Program;
  private readonly gauge: Program;
  private readonly view: Program;
  private front: Layer;
  private behind: Layer;
  private readonly rest: Layer;
  private readonly bands: Layer;
  private readonly bytes = new Uint8Array(REGIONS * 4);

  /** 이 기기에서 그릴 수 없으면 던진다 */
  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl || !(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'))) throw new Error('WebGL2 없음');
    this.gl = gl;
    this.step = this.program(STEP);
    this.gauge = this.program(MEASURE);
    this.view = this.program(VIEW);
    const field = restField();
    this.front = this.layer(CELLS, CELLS, field);
    this.behind = this.layer(CELLS, CELLS, null);
    this.rest = this.layer(CELLS, CELLS, field);
    this.bands = this.layer(REGIONS, 1);
  }

  private program(fragment: string): Program {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? '셰이더를 쓸 수 없음');
    const places = new Map<string, WebGLUniformLocation | null>();
    return {
      use: () => gl.useProgram(program),
      at: (name) => {
        if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
        return places.get(name)!;
      },
    };
  }

  /** data를 주지 않으면 8비트, 주면(null 포함) 16비트 소수 */
  private layer(width: number, height: number, data?: Float32Array | null): Layer {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (data === undefined) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.FLOAT, data);
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('모래를 담을 수 없음');
    return { texture, frame };
  }

  private draw(target: Layer | null, width: number, height: number): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame ?? null);
    gl.viewport(0, 0, width, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private bindSand(): void {
    this.gl.activeTexture(this.gl.TEXTURE0);
    this.gl.bindTexture(this.gl.TEXTURE_2D, this.front.texture);
  }

  /** 모래를 steps걸음 흘린다. 손짓이 있으면 첫걸음마다 하나씩 쓴다 */
  flow(steps: number, strokes: readonly Stroke[] = []): void {
    const { gl, step } = this;
    step.use();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.rest.texture);
    gl.uniform1i(step.at('sand'), 0);
    gl.uniform1i(step.at('rest'), 1);
    gl.uniform1f(step.at('wind'), WIND);
    for (let i = 0; i < Math.max(steps, strokes.length); i++) {
      const s = strokes[i];
      gl.uniform4f(step.at('brush'), s?.x ?? 0, s?.z ?? 0, HAND.width, s ? HAND.force : 0);
      gl.uniform2f(step.at('push'), s?.dx ?? 0, s?.dz ?? 0);
      this.bindSand();
      this.draw(this.behind, CELLS, CELLS);
      [this.front, this.behind] = [this.behind, this.front];
    }
  }

  /** 왼쪽부터 여덟 구역에서 흐르는 모래의 양(0~0.25) */
  measure(): number[] {
    const { gl, gauge } = this;
    gauge.use();
    gl.uniform1i(gauge.at('sand'), 0);
    this.bindSand();
    this.draw(this.bands, REGIONS, 1);
    gl.readPixels(0, 0, REGIONS, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.bytes);
    return Array.from({ length: REGIONS }, (_, i) => this.bytes[i * 4]! / 255 / 4);
  }

  paint(light: Daylight, zoom: number, seconds: number): void {
    const { gl, view } = this;
    const { width, height } = this.canvas;
    view.use();
    gl.uniform1i(view.at('sand'), 0);
    gl.uniform2f(view.at('size'), width, height);
    gl.uniform1f(view.at('zoom'), zoom);
    gl.uniform1f(view.at('time'), seconds);
    gl.uniform1f(view.at('lean'), light.lean);
    gl.uniform1f(view.at('strength'), light.strength);
    this.bindSand();
    this.draw(null, width, height);
  }

  dispose(): void {
    const { gl } = this;
    for (const { texture, frame } of [this.front, this.behind, this.rest, this.bands]) {
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(frame);
    }
  }
}
