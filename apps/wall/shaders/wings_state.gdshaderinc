// 나비 떼를 셈하는 세 쪽이 함께 읽는 것
#include "common.gdshaderinc"
#include "wings_common.gdshaderinc"
uniform sampler2D mind : filter_nearest, repeat_disable;  // 놀란 정도, 머리가 향한 쪽, 날갯짓의 크기, 깨어난 정도
uniform sampler2D fly : filter_nearest, repeat_disable;   // 빠르기 x y z, 날갯짓의 박자
uniform sampler2D place : filter_nearest, repeat_disable; // 앉을 자리에서 벗어난 만큼 x y z, 어느 사진의 빛깔인가
#include "flock.gdshaderinc"
