shader_type spatial;
render_mode unshaded, cull_back;
#include "res://shaders/room.gdshaderinc"

uniform vec3 paint : source_color = vec3(0.33, 0.33, 0.335);
varying vec3 wp;

void vertex() {
	wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec3 c = paint * mix(0.6, 1.0, smoothstep(0.15, 0.9, openness(wp.xz))) * house_light();
	if (wp.y < 0.0) c = mix(c, vec3(0.33) * house, 0.75);
	ALBEDO = in_air(c, wp, CAMERA_POSITION_WORLD);
}
