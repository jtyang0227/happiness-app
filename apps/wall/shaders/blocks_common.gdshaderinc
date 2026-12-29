// 나무 조각 하나하나의 자리와 버릇. 움직임(blocks_heave·blocks_turn)과 그늘(blocks_shade), 그림(blocks·blocks_wall)이 함께 쓴다.
// 좌표는 벽 높이가 1(위가 0). z는 벽에서 앞으로 나온 만큼. 조각은 한 칸이 한 변인 정육면체이고, 쉴 때 앞면이 벽(z = 0)에 있다
#include "lots.gdshaderinc"
uniform vec2 cells = vec2(32.0, 18.0);
uniform vec2 pitch = vec2(.0555, .0555); // 한 조각이 맡은 자리
uniform float aspect = 1.777;
const vec3 SUN = vec3(-.4597, .5851, .6687); // 왼쪽 위에서 드는 빛(위가 +y)

// 제자리
vec2 home(ivec2 c) {
	return (vec2(c) + .5) * pitch;
}
// 바둑판의 어느 색인가. 옆 조각과 부딪히지 않게 번갈아 다른 높이로 뜬다
float odd(ivec2 c) {
	return float((c.x + c.y) & 1);
}
// b(굴러간 정도 0~1)에서 떠 있는 높이. 먼저 떠오르고, 다 돈 뒤에 내려앉는다
float lift(float b, float other) {
	return pitch.y * mix(2.1, 1.32, other) * smoothstep(0.0, .30, b) * (1.0 - smoothstep(.70, 1.0, b));
}
// b에서 돌아간 만큼(0~1이 90도). 끝에서 조금 지나쳤다가 돌아온다
float spun(float b) {
	float t = clamp((b - .15) / .63, 0.0, 1.0);
	float s = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
	return s + .035 * sin(3.14159 * clamp((b - .70) / .26, 0.0, 1.0));
}
