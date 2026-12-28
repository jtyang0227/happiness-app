import { SHAPE, SOUNDS, VERTEX, VIEW } from './shader';
import { cameraFor, rayThrough, spread, type Camera, type Sound, type Vec } from './well';

interface Program { use: () => void; at: (name: string) => WebGLUniformLocation | null }

/** 화면에 우물을 그린다. 모양은 크기가 바뀔 때만, 소리는 장마다 */
export class View {
  private readonly gl: WebGL2RenderingContext;
  private readonly shape: Program;
  private readonly view: Program;
  private readonly frame: WebGLFramebuffer;
  private texture: WebGLTexture | null = null;
  private camera: Camera = cameraFor(1);
  private readonly from = new Float32Array(SOUNDS * 4);
  private readonly tone = new Float32Array(SOUNDS * 4);

  /** 이 기기에서 그릴 수 없으면 던진다 */
  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl || !(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'))) throw new Error('WebGL2 없음');
    this.gl = gl;
    this.shape = this.program(SHAPE);
    this.view = this.program(VIEW);
    this.frame = gl.createFramebuffer();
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

  private look({ at }: Program): void {
    const { gl, camera } = this;
    gl.uniform2f(at('size'), this.canvas.width, this.canvas.height);
    gl.uniform3f(at('eye'), ...camera.eye);
    gl.uniform3f(at('ahead'), ...camera.ahead);
    gl.uniform3f(at('right'), ...camera.right);
    gl.uniform3f(at('up'), ...camera.up);
    gl.uniform1f(at('zoom'), camera.zoom);
  }

  resize(width: number, height: number): void {
    const { gl, canvas } = this;
    if (this.texture && canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    this.camera = cameraFor(width / height);
    gl.deleteTexture(this.texture);
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, width, height);
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    gl.viewport(0, 0, width, height);
    this.shape.use();
    this.look(this.shape);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** 누른 자리(가운데 0, 세로 -1~1)에 있는 벽. 천장 밖이면 null */
  touch(x: number, y: number): Vec | null {
    const { gl, camera } = this;
    const { width, height } = this.canvas;
    const px = Math.floor((x * height + width) / 2), py = Math.floor(((y + 1) * height) / 2);
    if (px < 0 || py < 0 || px >= width || py >= height) return null;
    const cell = new Float32Array(4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.readPixels(px, py, 1, 1, gl.RGBA, gl.FLOAT, cell);
    const distance = cell[0]! + cell[1]!;
    if (distance <= 0) return null;
    const ray = rayThrough(camera, x, y);
    // 소리는 벽의 바로 앞에서 난다
    const [a, b, c] = camera.eye.map((e, i) => e + ray[i]! * (distance - 0.08));
    return [a!, b!, c!];
  }

  paint(sounds: readonly (Sound | null)[], person: Vec, stride: number, now: number, calm: boolean): void {
    const { gl, view, from, tone } = this;
    for (let i = 0; i < SOUNDS; i++) {
      const s = sounds[i];
      const { reach, stay, edge } = s ? spread(s, now, calm) : { reach: 0, stay: 0, edge: 0 };
      from.set(s ? [...s.place, reach] : [0, 0, 0, 0], i * 4);
      tone.set(s ? [s.loud, s.wave, stay, edge] : [0, 1, 0, 0], i * 4);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    view.use();
    this.look(view);
    gl.uniform1i(view.at('shape'), 0);
    gl.uniform3f(view.at('person'), ...person);
    gl.uniform1f(view.at('stride'), stride);
    gl.uniform1f(view.at('time'), calm ? 0 : now % 600);
    gl.uniform4fv(view.at('from'), from);
    gl.uniform4fv(view.at('tone'), tone);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    this.gl.deleteTexture(this.texture);
    this.gl.deleteFramebuffer(this.frame);
  }
}
