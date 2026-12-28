import { CEILING, COLUMN, EDGE, HOLE, LEVELS, PIT, RIM, RISE, TREAD, WALL } from './well';

const float = (n: number) => n.toFixed(4);
/** 한꺼번에 퍼질 수 있는 소리의 수 */
export const SOUNDS = 16;

const COMMON = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec2 size;
uniform vec3 eye, ahead, right, up;
uniform float zoom;
out vec4 o;
vec3 gaze() {
  vec2 u = (gl_FragCoord.xy * 2.0 - size) / size.y;
  return normalize(ahead + zoom * (u.x * right + u.y * up));
}
`;

export const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * 우물의 모양을 화면 크기마다 한 번만 잰다. 보는 자리가 움직이지 않으므로 다시 잴 일이 없다.
 * 화소마다 (거리의 큰 자리, 작은 자리, 팔면체로 접은 면의 방향)을 담는다. 거리가 0이면 천장 밖이다.
 */
export const SHAPE = `${COMMON}
const float TREAD = ${float(TREAD)}, RISE = ${float(RISE)}, PIT = ${float(PIT)}, LEVELS = ${float(LEVELS)};
const float RIM = ${float(RIM)}, EDGE = ${float(EDGE)}, CEILING = ${float(CEILING)};
const float COLUMN = ${float(EDGE + COLUMN.out)}, THICK = ${float(COLUMN.half)};

float block(vec2 q, float i) {
  vec2 d = vec2(PIT + i * TREAD - q.x, q.y - i * RISE);
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
// 단과 단을 잇는 층계. 단마다 반 칸씩 어긋나 마름모로 엇갈린다
float flight(float r, float along, float y, float i) {
  float q = abs(fract(along / 4.8 + 0.5 * mod(i, 2.0)) - 0.5) * 4.8;
  q = (floor(q / 0.4) + 0.5) * 0.4;
  float h = i * RISE + RISE * clamp(1.0 - (q - 0.35) / 2.0, 0.0, 1.0);
  return max(PIT + (i + 1.0) * TREAD - 0.72 - r, (y - h) * 0.72);
}
float map(vec3 p) {
  vec2 b = abs(p.xz);
  float r = max(b.x, b.y), along = b.x > b.y ? p.z : p.x;
  float level = floor(dot(vec2(r - PIT, p.y), vec2(TREAD, RISE)) / (TREAD * TREAD + RISE * RISE));
  float d = 1e3;
  for (float k = -1.0; k < 3.0; k++) d = min(d, block(vec2(r, p.y), clamp(level + k, 0.0, LEVELS)));
  if (d < 1.7) {
    float i = floor(p.y / RISE);
    d = min(d, flight(r, along, p.y, clamp(i, 0.0, LEVELS - 1.0)));
    d = min(d, flight(r, along, p.y, clamp(i - 1.0, 0.0, LEVELS - 1.0)));
  } else d -= 0.9;
  vec2 c = vec2(mod(along + ${float(COLUMN.every / 2)}, ${float(COLUMN.every)}) - ${float(COLUMN.every / 2)}, r - COLUMN);
  d = min(d, max(max(abs(c.x), abs(c.y)) - THICK, RIM - 1.0 - p.y));
  d = min(d, max(abs(r - COLUMN) - THICK, CEILING - 1.7 - p.y));
  d = min(d, EDGE + ${float(WALL)} - r);
  return min(d, max(CEILING - p.y, ${float(HOLE.radius)} - length(p.xz - vec2(0.0, ${float(HOLE.z)}))));
}
void main() {
  vec3 rd = gaze();
  float t = 0.1;
  for (int i = 0; i < 260; i++) {
    vec3 p = eye + rd * t;
    float d = map(p);
    if (d < 0.0008 * t || p.y > CEILING + 6.0) break;
    t += d * 0.82;
    if (t > 120.0) break;
  }
  vec3 p = eye + rd * t;
  if (t > 120.0 || p.y > CEILING + 5.0) { o = vec4(0.0); return; }
  vec2 e = vec2(0.02, 0.0);
  vec3 n = normalize(vec3(map(p + e.xyy) - map(p - e.xyy), map(p + e.yxy) - map(p - e.yxy), map(p + e.yyx) - map(p - e.yyx)));
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  vec2 q = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  float whole = floor(t * 8.0) / 8.0;
  o = vec4(whole, t - whole, q);
}`;

/**
 * 소리가 지나간 자리에 줄무늬를 남긴다. 흰 줄의 굵기가 소리의 크기다(필름에 소리를 새기던 방식).
 * from은 (난 자리, 앞자락까지의 거리), tone은 (크기, 줄 길이, 남은 밝기, 남은 윤곽선)이다.
 */
export const VIEW = `${COMMON}
uniform sampler2D shape;
uniform vec3 person;
uniform float time, stride;
uniform vec4 from[${SOUNDS}];
uniform vec4 tone[${SOUNDS}];

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec3 unfold(vec2 q) {
  vec3 n = vec3(q, 1.0 - abs(q.x) - abs(q.y));
  if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  return normalize(n);
}
float limb(vec2 p, vec2 a, vec2 b, float r1, float r2) {
  vec2 d = b - a;
  float h = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0);
  return length(p - a - d * h) - mix(r1, r2, h);
}
float silhouette(vec2 k) {
  float w = 0.16 * sin(stride * 3.14159);
  float legs = min(limb(k, vec2(0.06, 0.75), vec2(0.08 + w, 0.05), 0.11, 0.07), limb(k, vec2(-0.06, 0.75), vec2(-0.08 - w, 0.05), 0.11, 0.07));
  return min(length(k - vec2(0.0, 1.64)) - 0.13, min(limb(k, vec2(0.0, 1.35), vec2(0.0, 0.72), 0.20, 0.25), legs));
}

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec4 g = texelFetch(shape, at, 0);
  float t = g.r + g.g;
  vec3 rd = gaze(), n = unfold(g.ba);

  // 계단을 도는 사람. 보는 쪽으로 선 얇은 판에 그린다
  bool body = false;
  vec3 m = normalize(vec3(eye.x - person.x, 0.0, eye.z - person.z));
  float tm = dot(person - eye, m) / dot(rd, m);
  if (tm > 0.0 && (t <= 0.0 || tm < t + 0.6)) {
    vec3 q = eye + rd * tm - person;
    vec2 k = vec2(dot(q, normalize(cross(vec3(0.0, 1.0, 0.0), m))), q.y);
    if (abs(k.x) < 1.0 && k.y < 2.2 && silhouette(k) < 0.0) { body = true; t = tm; n = m; }
  }

  float v = 0.0;
  if (t > 0.0) {
    vec3 p = eye + rd * t;
    float px = 2.0 * zoom * t / size.y, slant = max(abs(dot(n, rd)), 0.12);

    // 모서리: 이웃 화소와 거리나 방향이 꺾이는 곳. 줄무늬가 사라진 뒤에도 얇게 남는다
    float corner = 0.0;
    if (!body) {
      ivec2 last = ivec2(size) - 1;
      int w = size.y > 700.0 ? 2 : 1;
      for (int k = 0; k < 4; k++) {
        ivec2 d = k == 0 ? ivec2(w, 0) : k == 1 ? ivec2(-w, 0) : k == 2 ? ivec2(0, w) : ivec2(0, -w);
        vec4 h = texelFetch(shape, clamp(at + d, ivec2(0), last), 0);
        float jump = h.r <= 0.0 ? 1.0 : smoothstep(0.02, 0.05, abs(h.r + h.g - t) / t - px * 2.0 / (slant * t));
        corner = max(corner, max(smoothstep(0.3, 0.9, length(h.ba - g.ba)), jump));
      }
      corner *= mix(1.0, 0.35, smoothstep(14.0, 46.0, t));
    }

    for (int i = 0; i < ${SOUNDS}; i++) {
      vec4 s = tone[i];
      if (s.z <= 0.0) continue;
      vec3 e = p - from[i].xyz;
      float d = length(e), behind = from[i].w - d;
      if (behind < 0.0) continue;
      vec3 w = e / max(d, 0.001);
      float face = 0.07 + 0.93 * pow(max(dot(n, -w), 0.0), 0.8);
      face = mix(face, 1.0, 0.5 * exp(-d * d * 0.5));
      float far = 1.0 + d * d / (900.0 * s.x * s.x), f = s.x * face / far;
      if (f < 0.004) continue;
      float root = sqrt(s.x), period = s.y * 2.4;
      float x = abs(fract(behind / period) - 0.5) * 2.0;
      float blur = length(w - n * dot(w, n)) * px / slant / period;
      float line = clamp((clamp(f * 1.3, 0.12, 0.8) - x) / max(blur * 2.0, 0.03) + 0.5, 0.0, 1.0);
      line = mix(line, 0.5, smoothstep(0.3, 0.8, blur));
      float lit = f * exp(-behind / (17.0 * root)) * s.z * mix(1.0, line * 1.7, 0.85 * exp(-behind / (5.5 * root)));
      lit += exp(-behind * behind / 0.16) * min(f * 2.1, 1.0) * s.z;
      lit += corner * min(s.x, 1.0) * 0.75 * s.w * smoothstep(0.0, 1.5, behind) / far;
      v = max(v, lit);
    }
    if (body) v *= 1.9;
  }

  // 중간 밝기를 필름 알갱이로 바꾼다
  float shot = floor(time * 18.0);
  float grain = hash(gl_FragCoord.xy + shot * 17.3) * 0.62 + hash(floor(gl_FragCoord.xy * 0.5) + shot * 7.1) * 0.38;
  float k = smoothstep(0.30, 0.70, v * 1.25 + (grain - 0.5) * 0.95 * smoothstep(0.0, 0.10, v));
  k = mix(k, v, 0.16);
  vec2 z = gl_FragCoord.xy / size - 0.5;
  k *= 1.0 - dot(z, z) * 0.5;
  k += (grain - 0.5) * 0.022 + 0.012;
  o = vec4(vec3(k) * vec3(1.0, 0.985, 0.955), 1.0);
}`;
