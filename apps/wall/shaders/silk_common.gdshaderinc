// 비단 띠를 적어 둔 그림(state)을 읽는 법. 첫 칸 = 흔들림(x, z, 빠르기 x, 빠르기 z), 둘째 칸 = 비틀림(각도, 각속도, 배부름, 들려 올라간 길이), 셋째 칸 = 밝기
// 칸마다 가로 한 점이 띠 한 장, 세로 한 점이 매듭 하나. 매듭 0은 천장 봉에 묶여 있다
uniform vec2 cells = vec2(60.0, 48.0);   // 띠 수, 매듭 수
uniform float pitch = 0.034;             // 띠와 띠 사이(벽 높이)
uniform float left = 0.0;                // 첫 띠의 왼쪽 끝
const float TOP = -0.05;                 // 봉의 높이와 띠 끝. 벽 밖에 있어 보이지 않는다
const float END = 1.09;

float seat(float i) {
	return left + (i + .5) * pitch;
}

// 띠마다 다른 수
float own(float i, float k) {
	return fract(sin(i * 12.9898 + k * 78.233) * 43758.5453);
}
