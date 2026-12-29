// 낱장을 셈하는 쪽들이 함께 읽는 것
#include "common.gdshaderinc"
#include "prints_common.gdshaderinc"
uniform sampler2D mind : filter_nearest, repeat_disable;  // 시계, 작은 사진으로 보이는 정도, 뒤집힌 각도, 깨어난 정도
uniform sampler2D move : filter_nearest, repeat_disable;  // 빠르기 x y z, 뒤집히는 빠르기
uniform sampler2D place : filter_nearest, repeat_disable; // 제자리에서 벗어난 만큼 x y z, 어느 사진의 조각인가
#include "flock.gdshaderinc"

float wrap(float a) {
	return mod(a + PI, 2.0 * PI) - PI;
}
