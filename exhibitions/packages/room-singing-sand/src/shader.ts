import { CELLS, EYE, FIELD, LOOK_AT, ROOM } from './dune';

const float = (n: number) => n.toFixed(4);
const vec3 = (v: readonly number[]) => `vec3(${v.map(float).join(', ')})`;

const COMMON = `#version 300 es
precision highp float;
precision highp sampler2D;
const float FIELD = ${float(FIELD)};
const float CELLS = ${float(CELLS)};
const float CELL = FIELD / CELLS;
out vec4 o;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
`;

export const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * 모래의 한 걸음. 칸마다 (높이의 큰 자리, 작은 자리, 흐르는 정도, 흐트러진 자국)을 담는다.
 * 이웃보다 너무 높으면 흘러내리고, 주고받는 양이 같아 모래는 늘지도 줄지도 않는다.
 */
export const STEP = `${COMMON}
uniform sampler2D sand, rest;
uniform vec4 brush;   // 손의 자리(x, z), 넓이, 세기
uniform vec2 push;    // 손이 가는 쪽
uniform float wind;   // 쉬는 모양으로 되돌아가는 빠르기

vec2 pack(float h) { float coarse = floor(h * 8.0) / 8.0; return vec2(coarse, h - coarse); }

/** 이 비탈에서 흘러내릴 몫. 흐르기 시작한 모래는 더 완만해져야 멈춘다. 그래서 작은 손짓이 큰 무너짐이 된다 */
float spill(float high, float low, float restSlope, float flow) {
  float still = max(0.625 * CELL, restSlope + 0.012 * CELL);
  return max(high - low - mix(still, 0.545 * CELL, smoothstep(0.03, 0.25, flow)), 0.0);
}

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(sand, here, 0);
  float h = s.r + s.g;
  float r = dot(texelFetch(rest, here, 0).rg, vec2(1.0));
  float change = 0.0, moved = 0.0;
  const ivec2 SIDES[4] = ivec2[4](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1));
  for (int i = 0; i < 4; i++) {
    ivec2 q = here + SIDES[i];
    if (any(lessThan(q, ivec2(0))) || any(greaterThanEqual(q, ivec2(int(CELLS))))) continue;
    vec3 n = texelFetch(sand, q, 0).rgb;
    float nh = n.r + n.g;
    float nr = dot(texelFetch(rest, q, 0).rg, vec2(1.0));
    float flow = max(s.b, n.b);
    float gives = spill(h, nh, r - nr, flow), takes = spill(nh, h, nr - r, flow);
    change += (takes - gives) * 0.2;
    moved += takes + gives;
  }
  if (brush.w > 0.0) {
    // 손끝의 모래를 파서 가는 쪽으로 민다
    vec2 p = (gl_FragCoord.xy / CELLS - 0.5) * FIELD - brush.xy;
    vec2 ahead = p - push * brush.z * 1.3;
    float k = 1.6 / (brush.z * brush.z);
    float dug = exp(-dot(p, p) * k), heaped = exp(-dot(ahead, ahead) * k);
    change -= min(brush.w * (dug - heaped) * 0.05, h * 0.2);
    moved += brush.w * dug * 0.02;
  }
  float flowing = max(s.b * 0.975, min(moved * 60.0, 1.0));
  h = mix(h + change, r, wind * (1.0 - flowing));
  o = vec4(pack(max(h, 0.0)), flowing, min(s.a * 0.9995 + moved, 4.0));
}`;

/** 모래밭을 세로 여덟 띠로 나눠 띠마다 흐르는 양을 잰다 */
export const MEASURE = `${COMMON}
uniform sampler2D sand;
void main() {
  float sum = 0.0;
  for (int i = 0; i < 12; i++)
    for (int j = 0; j < 16; j++)
      sum += textureLod(sand, vec2((gl_FragCoord.x - 0.5 + (float(i) + 0.5) / 12.0) / 8.0, (float(j) + 0.5) / 16.0), 0.0).b;
  o = vec4(sum / 192.0 * 4.0);
}`;

export const VIEW = `${COMMON}
uniform sampler2D sand;
uniform vec2 size;
uniform float zoom, time, lean, strength;

const vec3 EYE = ${vec3(EYE)};
const vec3 LOOK_AT = ${vec3(LOOK_AT)};
const float RADIUS = ${float(ROOM.radius)};
const float HEIGHT = ${float(ROOM.height)};
const vec2 HOLE = vec2(-0.3, -1.7);
const float HOLE_RADIUS = 1.62;
const float SAND_TOP = 2.42;

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float cloudy(vec2 p) { return noise(p) * 0.5 + noise(p * 2.1 + 7.0) * 0.27 + noise(p * 4.3 + 3.0) * 0.14; }

vec4 at(vec2 p) { return textureLod(sand, p / FIELD + 0.5, 0.0); }
float height(vec2 p) { return dot(at(p).rg, vec2(1.0)); }

/** 천장의 구멍으로 해가 보이는 자리인지. 멀수록 가장자리가 번진다 */
float sunlit(vec3 p, vec3 sun) {
  float t = (HEIGHT - p.y) / sun.y;
  float blur = 0.015 + t * 0.012;
  return smoothstep(HOLE_RADIUS + blur, HOLE_RADIUS - blur, length((p + sun * t).xz - HOLE));
}
/** 언덕이 드리운 그늘 */
float shade(vec3 p, vec3 sun) {
  float lit = 1.0, t = 0.05;
  for (int i = 0; i < 26; i++) {
    vec3 q = p + sun * t;
    if (q.y > SAND_TOP) break;
    float gap = q.y - height(q.xz);
    if (gap < 0.0) return 0.0;
    lit = min(lit, gap / t * 14.0);
    t += max(0.05, gap * 0.7);
  }
  return clamp(lit, 0.0, 1.0);
}

/** 크기를 가늠하게 하는 사람 하나 */
const vec2 STAND = vec2(2.2, 2.15);
float person(vec3 p, float ground) {
  vec3 q = vec3(p.x - STAND.x, p.y - ground, p.z - STAND.y) / 0.34;
  float body = length(vec3(q.x, max(abs(q.y - 0.40) - 0.30, 0.0), q.z * 1.3)) - mix(0.115, 0.062, smoothstep(0.0, 0.8, q.y));
  float head = length(vec3(q.x, (q.y - 0.90) * 0.85, q.z)) - 0.058;
  return min(body, head) * 0.34;
}

void main() {
  vec2 u = (gl_FragCoord.xy * 2.0 - size) / size.y;
  vec3 ahead = normalize(LOOK_AT - EYE), right = normalize(cross(ahead, vec3(0, 1, 0))), up = cross(right, ahead);
  vec3 rd = normalize(ahead + (u.x * right + u.y * up) * zoom);
  vec3 sun = normalize(vec3(lean, 1.0, -0.36));

  // 둥근 벽이나 천장까지
  float a = dot(rd.xz, rd.xz), b = dot(EYE.xz, rd.xz), c0 = dot(EYE.xz, EYE.xz) - RADIUS * RADIUS;
  float wall = (-b + sqrt(b * b - a * c0)) / a;
  float ceiling = rd.y > 0.0 ? (HEIGHT - EYE.y) / rd.y : 1e5;
  float end = min(wall, ceiling);

  // 모래까지. 언덕보다 높은 곳은 건너뛴다
  int hit = 0;
  float t = rd.y < 0.0 ? (SAND_TOP - EYE.y) / rd.y : 1e5, before = t;
  float ground = height(STAND);
  for (int i = 0; i < 130; i++) {
    if (t > end) break;
    vec3 p = EYE + rd * t;
    float gap = p.y - height(p.xz);
    float near = person(p, ground);
    if (near < 0.004) { hit = 2; break; }
    if (gap < 0.0015 * t) { hit = 1; break; }
    before = t;
    t += min(max(gap * 0.42, 0.006), near * 0.8);
  }
  if (hit == 1) {
    float far = t;
    for (int i = 0; i < 6; i++) {
      float mid = (before + far) * 0.5;
      vec3 p = EYE + rd * mid;
      if (p.y < height(p.xz)) far = mid; else before = mid;
    }
    t = far;
  }

  // 해가 기울수록 붉고, 한가운데서 가장 희다
  vec3 light = mix(vec3(1.0, 0.78, 0.56), vec3(1.0, 0.60, 0.32), smoothstep(0.12, 0.42, abs(lean))) * 3.1 * strength;
  vec3 air = vec3(0.046, 0.045, 0.054) * (0.55 + 0.45 * strength);
  vec3 c;
  if (hit == 2) {
    c = vec3(0.010) + air * 0.08 + light * 0.03 * sunlit(EYE + rd * t, sun);
  } else if (hit == 1) {
    vec3 p = EYE + rd * t;
    vec4 s = at(p.xz);
    float e = CELL * 1.2;
    vec3 n = normalize(vec3(height(p.xz - vec2(e, 0)) - height(p.xz + vec2(e, 0)), 2.0 * e, height(p.xz - vec2(0, e)) - height(p.xz + vec2(0, e))));
    // 바람결. 가파른 비탈과 무너진 자리에는 없다
    vec2 w = p.xz * mat2(0.96, 0.28, -0.28, 0.96);
    float ripple = sin(w.y * 46.0 + cloudy(p.xz * 1.3) * 11.0 + sin(w.x * 3.0) * 0.8);
    float kept = smoothstep(0.20, 0.08, 1.0 - n.y) * (1.0 - clamp(s.b * 2.0 + s.a * 3.0, 0.0, 1.0)) * exp(-t * 0.07);
    n = normalize(n + vec3(0.03, 0.0, 0.17) * ripple * kept);
    vec2 grainAt = floor(p.xz * 420.0);
    float grain = hash(grainAt);
    n = normalize(n + vec3(grain - 0.5, 0.0, hash(grainAt + 9.0) - 0.5) * 0.16 * exp(-t * 0.12));
    // 흐르는 모래는 비탈을 따라 결이 진다
    float stream = noise(vec2(p.x * 34.0, p.z * 9.0 - time * 6.0)) * noise(vec2(p.x * 13.0 + 4.0, p.z * 4.0 - time * 3.4));
    vec3 albedo = mix(vec3(0.50, 0.31, 0.17), vec3(0.62, 0.41, 0.24), noise(p.xz * 60.0) * 0.5 + 0.25);
    albedo *= (0.86 + 0.28 * grain) * (1.0 + s.b * (stream * 3.4 - 0.35));
    float lit = sunlit(p + n * 0.01, sun);
    if (lit > 0.0) lit *= shade(p + n * 0.02, sun);
    float glint = step(0.9965, grain) * pow(max(dot(reflect(-sun, n), -rd), 0.0), 3.0) * 2.4;
    vec3 bounce = light * 0.034 * max(0.5 + 0.4 * n.x, 0.0);
    c = albedo * (light * lit * (max(dot(n, sun), 0.0) + glint) + air * (1.0 + 0.6 * n.y) + bounce);
  } else {
    vec3 p = EYE + rd * end;
    bool top = ceiling < wall;
    vec3 n = top ? vec3(0, -1, 0) : vec3(-p.x, 0.0, -p.z) / RADIUS;
    float around = atan(p.z, p.x), r = length(p.xz);
    // 콘크리트 판의 이음매
    vec2 k = top ? vec2(around * r, r) : vec2(around * RADIUS, p.y);
    vec2 panel = top ? vec2(0.3927 * r, 1.9) : vec2(0.3927 * RADIUS, 1.8);
    vec2 seam = abs(fract(k / panel + 0.5) - 0.5) * panel;
    float tone = (0.82 + 0.26 * cloudy(k * 1.1) + 0.10 * cloudy(k * vec2(9.0, 1.2))) * (1.0 - 0.35 * smoothstep(0.022, 0.006, min(seam.x, seam.y)));
    float lit = top ? 0.0 : sunlit(p + n * 0.01, sun);
    if (lit > 0.0) lit *= shade(p + n * 0.02, sun);
    vec3 glow = light * 0.046 * exp(-max(p.y - 0.6, 0.0) * 0.42);
    c = vec3(0.30, 0.275, 0.25) * tone * (light * lit * max(dot(n, sun), 0.0) + air + glow);
    if (top) c = mix(c, vec3(3.6, 3.1, 2.6) * (0.03 + 0.97 * strength), smoothstep(HOLE_RADIUS + 0.012, HOLE_RADIUS - 0.012, length(p.xz - HOLE)));
  }

  // 공기 속의 빛 기둥과 무너질 때 이는 먼지
  float reach = min(t, end), jitter = hash(gl_FragCoord.xy), beam = 0.0;
  for (int i = 0; i < 20; i++) {
    vec3 p = EYE + rd * ((float(i) + jitter) / 20.0 * reach);
    float haze = 0.65 + 0.7 * noise(p.xz * 1.4 + vec2(time * 0.05, p.y * 1.2 - time * 0.03));
    vec4 s = at(p.xz);
    beam += sunlit(p, sun) * (haze * 0.022 + 0.30 * s.b * exp(-max(p.y - s.r - s.g, 0.0) * 2.2));
  }
  c += light * beam * (reach / 20.0) * (0.35 + 1.5 * pow(max(dot(rd, sun), 0.0), 5.0));

  vec2 edge = u * vec2(size.y / size.x, 1.0);
  c *= 1.0 - 0.22 * dot(edge, edge);
  c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  o = vec4(c + (hash(gl_FragCoord.xy + 3.0) - 0.5) / 200.0, 1.0);
}`;
