// 현 — 벽 위아래로 팽팽하게 맨 줄 수백 가닥. 한 가닥의 떨림을 배음으로 나눠 적어 둔다
const int HEAD = 3;        // 앞 세 줄은 현마다의 상태: (열린 높이, 열린 만큼, 바깥 사진, 바라는 사진) (당겨진 만큼, 손 높이, 잡혀 있나, 남은 힘) (깨어남, 번쩍임, 비틀림, 비틀리는 빠르기)
const int TONES = 20;      // 그 뒤로 배음이 하나씩: (옆으로, 옆 빠르기, 앞뒤로, 앞뒤 빠르기)
const float OVER = .04;    // 현의 양 끝은 벽에서 이만큼 벗어난 곳에 묶여 있다
const float KEEP = .64;    // 손끝에 걸린 현들은 이만큼으로 촘촘하게 모인다
const float TWIST = .10;   // 사진이 바뀌는 자리에서 현이 이 길이에 걸쳐 반 바퀴 돈다
uniform float pitch = .0067;
uniform float corner = 0.0; // 맨 왼쪽 현의 자리
uniform float aspect = 1.777;

float home(int i) {
	return corner + (float(i) + .5) * pitch;
}

// 벽의 높이(0~1)를 현의 길이(0~1)로
float along(float y) {
	return (y + OVER) / (1.0 + 2.0 * OVER);
}

// 왼쪽은 굵고 느린 현, 오른쪽은 가늘고 빠른 현. 1초에 몇 번 떠는가
float tune(float x) {
	return 2.1 * exp2(1.2 * clamp(x / aspect, 0.0, 1.0));
}

// 배음은 줄의 뻣뻣함 때문에 조금씩 높아진다
float overtone(int k) {
	float n = float(k);
	return n * sqrt(1.0 + .0004 * n * n);
}

// 그 높이에서 다음 사진이 얼마나 돌아 나왔나
float rolled(vec4 open, float y) {
	return smoothstep(0.0, TWIST, open.y - abs(y - open.x));
}
