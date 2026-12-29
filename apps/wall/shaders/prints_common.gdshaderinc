// 인화지 한 장 한 장의 자리와 버릇. 움직임(prints_mind·prints_move·prints_place·prints_pick)과 그림(prints·prints_sun·prints_wall)이 함께 쓴다.
// 좌표는 벽 높이가 1(위가 0). 앞으로 나온 만큼은 z, 벽 뒤의 어둠은 음수
#include "lots.gdshaderinc"
uniform vec2 cells = vec2(40.0, 30.0);
uniform vec2 pitch = vec2(.0444, .0333); // 한 장이 맡은 자리
uniform float aspect = 1.777;

// 제자리
vec2 home(ivec2 c) {
	return (vec2(c) + .5) * pitch;
}

// 한꺼번에 날아오른 뒤 다 내려앉을 때까지(초)
float span(vec3 lot) {
	return mix(3.3, 4.2, lot.z);
}
// 앞뒤로 다 인화된 장인가. 뒤집혀도 사진이 보인다
bool twofold(vec3 lot) {
	return lot.x < .5;
}
const float BACK = .27; // 시계가 이만큼 남으면 제자리로 돌아간다
