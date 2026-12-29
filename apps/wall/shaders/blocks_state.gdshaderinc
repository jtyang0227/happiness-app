// 조각의 상태 두 장. 한 점이 조각 하나
#include "common.gdshaderinc"
#include "blocks_common.gdshaderinc"
#include "flock.gdshaderinc"
uniform sampler2D heave : filter_nearest, repeat_disable; // 높이, 빠르기, 느슨함(이음매가 보이는 정도), 깨어난 정도
uniform sampler2D turn : filter_nearest, repeat_disable;  // 앞에 보이는 사진, 구르는 쪽(0 오른쪽·1 왼쪽·2 위·3 아래), 굴러간 정도, 기다림(초)
