export const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * 눈은 원점에 있고 -z를 본다. 아래 지구의 중심은 (0, -(R+gap), -back), 위 지구는 그것을 화면 축으로 180도 돌린 것이다.
 * 위쪽을 따로 계산하지 않고 시선을 돌려 같은 식을 쓴다. 그래서 두 지구는 언제나 서로를 마주 본다.
 */
export const FRAGMENT = `#version 300 es
precision highp float;
out vec4 color;

uniform vec2 size;      // 화면 크기(픽셀)
uniform float gap, back, lights, dawn, shade;
uniform float turn;     // 고개를 옆으로 돌린 각
uniform float zoom;     // 화면 세로 절반이 덮는 각의 탄젠트
uniform mat3 earth;     // 화면의 방향 -> 지구 위의 방향(북극이 z)
uniform sampler2D cityMap, landMap;
const int WAVES = 12;
uniform int waves;            // 지금 번지는 물결의 수
uniform vec4 wave[WAVES];     // 불빛이 내려앉은 곳(지구 위의 방향)과 그 뒤로 흐른 초
uniform vec2 waveOf[WAVES];   // 어느 지구인지(-1 아래, 1 위)와 세기
uniform vec3 touch;           // 손끝의 자리와 세기

const float R = 3.0;
const float PI = 3.14159265;
const float KM = 6371.0 / R;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

/** 가까이서 보면 위성 그림의 칸이 뭉개진다. 그림의 밝기만큼 점을 흩어 도시 불빛으로 바꾼다 */
float sparks(vec2 km, float cell, mat2 toFoot, float density) {
  vec2 id = floor(km / cell);  // 칸 크기가 같으면 점의 자리도 같아야 배율이 바뀔 때 튀지 않는다
  vec2 spot = (id + 0.2 + 0.6 * vec2(hash(id), hash(id + 71.7))) * cell;
  vec2 d = toFoot * (km - spot);
  float size = pow(hash(id + 13.1), 5.0);
  return step(1.0 - density, hash(id + 37.3)) * (0.25 + 2.6 * size) * exp(-dot(d, d) * 0.9);
}

/** 땅에 닿은 시선의 색 */
vec3 ground(vec3 rd, float t, vec3 n, float facing, float pixel, float side) {
  vec3 e = earth * n;
  float lat = asin(clamp(e.z, -1.0, 1.0));
  float lon = atan(e.y, e.x);
  vec2 uv = vec2(lon / (2.0 * PI) + 0.5, lat / PI + 0.5);

  // 한 픽셀이 덮는 땅(km). 비스듬히 볼수록 앞뒤로 길어진다
  float across = t * pixel * KM;
  float along = across / max(facing, 0.06);
  float lod = log2(max(1.0, sqrt(across * along) / 9.8));
  float city = textureLod(cityMap, uv, lod).r;
  vec3 land = textureLod(landMap, uv, max(0.0, lod - 1.0)).rgb;
  land *= land;

  float glow = city * city;
  float near = smoothstep(9.0, 2.5, sqrt(across * along));
  if (near > 0.0 && city > 0.01) {
    float c = cos(lat);
    vec3 v = earth * rd;
    vec3 east = vec3(-sin(lon), cos(lon), 0.0);
    vec3 north = vec3(-sin(lat) * cos(lon), -sin(lat) * sin(lon), c);
    vec2 dir = normalize(vec2(dot(v, east), dot(v, north)) + 1e-6);
    mat2 toFoot = mat2(dir.x / along, -dir.y / across, dir.y / along, dir.x / across);
    vec2 km = vec2(lon * c, lat) * 6371.0;
    float level = log2(sqrt(across * along) * 5.0);
    float cell = exp2(floor(level));
    float density = clamp(city * 1.5, 0.0, 0.92);
    float dots = mix(sparks(km, cell, toFoot, density), sparks(km, cell * 2.0, toFoot, density), fract(level));
    glow = mix(glow, glow * 0.28 + city * dots * 1.5, near);
  }
  vec3 lamp = mix(vec3(1.0, 0.56, 0.24), vec3(1.0, 0.80, 0.56), smoothstep(0.2, 0.9, city));
  // 내려앉은 불빛은 둘레의 도시로 번져 나간다
  float lift = 0.0, seat = 0.0;
  for (int i = 0; i < waves; i++) {
    if (waveOf[i].x != side) continue;
    float away = length(e - wave[i].xyz);
    float age = wave[i].w;
    float ring = (away - age * 0.075) / (0.010 + age * 0.009);
    lift += waveOf[i].y * exp(-ring * ring) * exp(-age * 0.55);
    float seatSize = away / max(0.0012, 1.3 * across / 6371.0);
    seat += waveOf[i].y * exp(-seatSize * seatSize) * exp(-age * 0.35);
  }
  glow *= 1.0 + 6.0 * min(lift, 1.6);
  vec3 fresh = vec3(1.0, 0.66, 0.34) * (min(lift, 1.6) * 0.006 + min(seat, 2.0) * 1.6) * (0.25 + 0.75 * lights);
  return fresh + lamp * glow * 2.6 * lights + land * vec3(0.010, 0.015, 0.028) * (0.25 + 0.75 * lights) + vec3(0.0006, 0.0011, 0.0026);
}

/** 별. 위쪽 도시의 불빛이 물러난 자리에 남는다 */
float stars(vec3 rd, float pixel) {
  vec2 p = vec2(atan(rd.x, -rd.z), asin(rd.y)) * 95.0;
  vec2 id = floor(p);
  vec2 d = fract(p) - 0.25 - 0.5 * vec2(hash(id), hash(id + 9.2));
  // 픽셀보다 작아지면 고개를 돌릴 때 깜박인다. 한 픽셀 아래로는 줄이지 않고 그만큼 어둡게 한다
  float size = max(0.07, 85.0 * pixel);
  return step(0.955, hash(id + 3.7)) * pow(hash(id + 5.1), 3.0) * exp(-dot(d, d) / (size * size)) * 1.4 * min(1.0, 0.012 / (size * size));
}

/** 한쪽 지구와 그 위의 공기. alpha는 이 픽셀을 땅이 얼마나 덮는지 */
vec4 world(vec3 rd, vec3 sun, float pixel, float side, float near) {
  vec3 q = vec3(0.0, R + gap, back);                    // 지구 중심에서 눈까지
  float b = dot(q, rd);
  float h = 2.0 * R * gap + gap * gap + back * back;     // |q|^2 - R^2. 빼지 않고 구해야 가까이서도 떨리지 않는다
  float k = b * b - h;
  float s = max(dot(rd, sun), 0.0);
  vec3 cool = vec3(0.08, 0.24, 0.74);
  vec3 warm = vec3(1.0, 0.44, 0.15);

  // 시선이 땅을 비껴간 거리. 음수면 땅에 닿는다
  float miss = b < 0.0 ? -k / (sqrt(max(R * R - k, 0.0)) + R) : h / (2.0 * R);
  float cover = b < 0.0 ? clamp(0.5 - miss / max(-b * pixel, 1e-6), 0.0, 1.0) : 0.0;

  float high = max(miss, 0.0);
  float thin = exp(-high * 34.0);
  float wide = exp(-high * 8.0);
  vec3 air = cool * (thin * 0.75 + wide * 0.10) * (0.10 + 0.90 * pow(s, 7.0));
  air += mix(warm, vec3(1.0, 0.72, 0.40), pow(s, 120.0)) * (thin * pow(s, 22.0) * 1.7 + wide * pow(s, 60.0) * 0.40);
  if (cover == 0.0) return vec4(air, 0.0);

  float t = h / (-b + sqrt(max(k, 0.0)));
  vec3 n = normalize(q + rd * t);
  float facing = clamp(dot(n, -rd), 0.0, 1.0);
  // 낮게 있을수록 공기의 빛은 지평선에 바짝 붙는다
  float rim = pow(1.0 - facing, mix(34.0, 5.0, smoothstep(0.0, 2.0, h)));
  vec3 c = ground(rd, t, n, facing, pixel, side) * (1.0 + near);
  c += rim * (cool * 0.26 * (0.10 + 0.90 * pow(s, 7.0)) + warm * (pow(s, 26.0) * 0.95 + 0.10 * dawn));
  // 새벽이 오면 땅은 지평선 가까이만 하늘빛을 받는다
  float down = max(asin(-rd.y) - acos(R / (R + gap)), 0.0);
  c += dawn * (vec3(0.11, 0.060, 0.062) * exp(-down * 13.0) + vec3(0.0016, 0.0028, 0.0080));
  return vec4(mix(air, c, cover), cover);
}

/** 위쪽 지구가 물러난 뒤의 새벽하늘 */
vec3 morning(vec3 rd, vec3 sun) {
  float up = max(asin(rd.y) + acos(R / (R + gap)), 0.0);
  float s = max(dot(rd, sun), 0.0);
  vec3 c = vec3(0.006, 0.014, 0.044);
  c += vec3(0.030, 0.085, 0.235) * exp(-up * 3.6);
  c += vec3(0.46, 0.20, 0.17) * exp(-up * 9.0) * (0.25 + 0.75 * pow(s, 4.0));
  c += vec3(1.0, 0.42, 0.13) * exp(-up * 26.0) * (0.45 + 1.3 * pow(s, 14.0));
  c += vec3(1.0, 0.50, 0.20) * pow(s, 90.0) * 0.28;
  return c;
}

void main() {
  vec2 p = (gl_FragCoord.xy * 2.0 - size) / size.y;
  float pixel = 2.0 * zoom / size.y;
  vec3 rd = normalize(vec3(p * zoom, -1.0));
  rd.xz = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * rd.xz;
  vec3 sun = normalize(vec3(0.0, 0.022 * dawn, -1.0));

  // 손끝 둘레의 도시는 조금 밝아진다
  vec2 reach = p - touch.xy;
  float near = touch.z * 1.6 * exp(-dot(reach, reach) * 26.0);
  vec4 below = world(rd, sun, pixel, -1.0, near);
  vec4 above = world(vec3(-rd.x, -rd.y, rd.z), vec3(0.0, -sun.y, sun.z), pixel, 1.0, near);

  float s = dot(rd, sun);
  float open = (1.0 - below.a) * (1.0 - above.a * (1.0 - dawn));
  // 해: 지름을 조금 키우고 가장자리를 풀어 놓는다
  float disc = smoothstep(0.99990, 0.99998, s) * 5.0;
  float halo = pow(max(s, 0.0), 5200.0) * 1.8;
  vec3 light = vec3(1.0, 0.86, 0.66) * (disc + halo) + vec3(1.0, 0.56, 0.25) * pow(max(s, 0.0), 700.0) * 0.34;

  // 멀어진 공기부터 겹치고, 그 위에 위쪽 땅, 아래쪽 땅 순서로 덮는다
  vec3 c = mix(above.rgb + below.rgb * (1.0 - below.a), above.rgb, above.a);
  c = mix(c, morning(rd, sun), dawn);
  c = mix(c, below.rgb, below.a);
  c += open * light;
  c += open * stars(rd, pixel) * vec3(0.86, 0.91, 1.0) * mix(1.0, smoothstep(0.08, 0.40, rd.y), dawn);
  // 눈부심은 땅 위로도 번진다
  c += vec3(1.0, 0.50, 0.22) * pow(max(s, 0.0), 80.0) * 0.07;

  c = 1.0 - exp(-c * 1.35 * shade);
  c = pow(c, vec3(1.0 / 2.2));
  // 어두운 하늘에 띠가 지지 않게 아주 약한 잡티를 섞는다
  c += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  color = vec4(c, 1.0);
}`;


/** 날아가는 불빛과 별이 된 불빛. 점마다 자리(x, y), 지름, 밝기, 흰 정도 */
export const LIGHT_VERTEX = `#version 300 es
layout(location = 0) in vec4 light;
layout(location = 1) in float pale;
uniform vec2 size;
out vec2 tone;
void main() {
  gl_Position = vec4(light.x * size.y / size.x, light.y, 0.0, 1.0);
  gl_PointSize = max(2.0, light.z * size.y);
  tone = vec2(light.w, pale);
}`;

export const LIGHT_FRAGMENT = `#version 300 es
precision highp float;
in vec2 tone;
out vec4 color;
void main() {
  vec2 d = gl_PointCoord * 2.0 - 1.0;
  float r = dot(d, d);
  float core = exp(-r * 22.0), halo = exp(-r * 4.5) * (1.0 - r);
  vec3 warm = mix(vec3(1.0, 0.55, 0.22), vec3(0.72, 0.80, 1.0), tone.y);
  color = vec4(max(vec3(0.0), (vec3(1.0, 0.92, 0.80) * core + warm * halo * 0.38) * tone.x), 0.0);
}`;
