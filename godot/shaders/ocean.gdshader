shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley, specular_schlick_ggx;

// Океан: волны в вершинном шейдере, френелевские отражения, блики солнца, пена.

uniform vec3 deep_color : source_color = vec3(0.015, 0.100, 0.215);
uniform vec3 shallow_color : source_color = vec3(0.045, 0.265, 0.335);
uniform vec3 foam_color : source_color = vec3(0.86, 0.92, 0.97);
uniform vec3 sky_top : source_color = vec3(0.22, 0.42, 0.70);
uniform vec3 sky_horizon : source_color = vec3(0.70, 0.80, 0.90);
uniform vec3 sun_dir = vec3(0.3, 0.7, 0.2);
uniform vec3 sun_color : source_color = vec3(1.0, 0.93, 0.80);
uniform vec3 refl_cool : source_color = vec3(0.10, 0.26, 0.42);
uniform float sun_power = 1.0;
uniform float sea = 1.0;
uniform float foam = 1.0;
uniform float ambient = 1.0;

varying vec3 w_pos;
varying float w_height;

float wave_h(vec2 p, float t) {
	float h = 0.0;
	h += sin(dot(p, vec2(0.021, 0.013)) + t * 0.85) * 1.05;
	h += sin(dot(p, vec2(-0.017, 0.028)) + t * 1.05) * 0.75;
	h += sin(dot(p, vec2(0.041, -0.033)) + t * 1.65) * 0.34;
	h += sin(dot(p, vec2(0.075, 0.061)) + t * 2.30) * 0.16;
	h += sin(dot(p, vec2(0.140, -0.110)) + t * 3.10) * 0.07;
	return h;
}

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

void vertex() {
	vec3 wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float h = wave_h(wp.xz, TIME);
	VERTEX.y += h * sea * 0.55;
	w_pos = wp;
	w_height = h;
}

void fragment() {
	vec2 p = w_pos.xz;
	float t = TIME;
	// Нормаль через конечные разности
	float e = 7.0;
	float h0 = wave_h(p, t);
	float hx = wave_h(p + vec2(e, 0.0), t);
	float hz = wave_h(p + vec2(0.0, e), t);
	vec3 n = normalize(vec3((h0 - hx) * sea * 1.9 / e, 1.0, (h0 - hz) * sea * 1.9 / e));

	// мелкая рябь для масштаба
	n.x += (sin(p.x * 0.9 + t * 5.0) * 0.02 + sin(p.x * 2.3 - t * 7.0) * 0.012) * sea;
	n.z += (cos(p.y * 0.8 + t * 4.4) * 0.02 + cos(p.y * 2.1 + t * 6.2) * 0.012) * sea;
	n = normalize(n);

	vec3 V = normalize(CAMERA_POSITION_WORLD - w_pos);
	float ndv = max(dot(n, V), 0.0);
	float fres = 0.025 + 0.975 * pow(1.0 - ndv, 5.0);

	vec3 R = reflect(-V, n);
	vec3 refl = mix(sky_horizon, sky_top, pow(clamp(R.y, 0.0, 1.0), 0.55));
	// холодная составляющая отражения — чтобы вода оставалась синей даже на закате
	refl = mix(refl, refl_cool * (0.5 + 0.5 * ambient), 0.62);

	// вода: глубокий сине-зелёный с лёгким бирюзовым на гребнях
	vec3 deep = mix(deep_color, shallow_color, clamp(w_height * 0.26 + 0.38, 0.0, 1.0));
	deep *= 0.55 + 0.45 * ambient;
	vec3 col = mix(deep, refl, clamp(fres * 0.62, 0.0, 1.0));

	// Зеркальные блики солнца (узкие, без «залипания» всей воды)
	vec3 L = normalize(sun_dir);
	vec3 H = normalize(V + L);
	float spec = pow(max(dot(n, H), 0.0), 520.0);
	spec += pow(max(dot(R, L), 0.0), 90.0) * 0.10;
	col += sun_color * spec * sun_power * 2.2;

	// Пена только на самых высоких гребнях, мягкая
	float crest = smoothstep(1.05, 1.75, w_height);
	vec2 cp = floor(p * 0.22);
	float rnd = hash21(cp);
	float f = crest * foam * clamp(0.35 + 0.5 * sin(rnd * 6.283 + t * 1.8), 0.0, 1.0);
	f = clamp(f, 0.0, 0.75);
	col = mix(col, foam_color * (0.4 + 0.6 * ambient), f);

	ALBEDO = col;
	ROUGHNESS = mix(0.06, 0.38, f);
	METALLIC = 0.0;
	SPECULAR = 0.6;
	NORMAL = normalize((VIEW_MATRIX * vec4(n, 0.0)).xyz);
	EMISSION = sun_color * spec * sun_power * 1.1;
}
