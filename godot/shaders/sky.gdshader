shader_type sky;
// Процедурное небо: градиент, солнце с ореолом, объёмные облака (fbm), звёзды ночью.

uniform vec3 top_color : source_color = vec3(0.10, 0.36, 0.75);
uniform vec3 horizon_color : source_color = vec3(0.62, 0.78, 0.93);
uniform vec3 ground_color : source_color = vec3(0.03, 0.06, 0.10);
uniform float cloud_cover = 0.25;
uniform float cloud_speed = 0.012;
uniform float cloud_brightness = 1.0;
uniform float star_amount = 0.0;
uniform float sun_glow = 1.0;
uniform float sky_exposure = 1.0;
uniform float horizon_glow = 0.0;

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash21(i);
	float b = hash21(i + vec2(1.0, 0.0));
	float c = hash21(i + vec2(0.0, 1.0));
	float d = hash21(i + vec2(1.0, 1.0));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
	float v = 0.0;
	float a = 0.5;
	for (int i = 0; i < 5; i++) {
		v += a * vnoise(p);
		p = p * 2.03 + vec2(17.1, 9.3);
		a *= 0.5;
	}
	return v;
}

void sky() {
	vec3 d = normalize(EYEDIR);
	float h = d.y;

	// Базовый градиент неба
	float t = clamp(h, 0.0, 1.0);
	vec3 col = mix(horizon_color, top_color, pow(t, 0.55));
	if (h < 0.0) {
		col = mix(horizon_color, ground_color, clamp(-h * 5.0, 0.0, 1.0));
	}

	// Тёплое свечение у горизонта (закат/рассвет)
	if (horizon_glow > 0.001) {
		float band = exp(-abs(h) * 9.0);
		col += vec3(1.0, 0.45, 0.18) * band * horizon_glow * 0.55;
	}

	// Солнце
	float sd = max(dot(d, LIGHT0_DIRECTION), 0.0);
	float sun_disc = smoothstep(0.9997, 0.99995, sd);
	float glow = pow(sd, 28.0) * 0.55 + pow(sd, 5.0) * 0.18;
	vec3 sun_col = LIGHT0_COLOR * LIGHT0_ENERGY;
	col += sun_col * (sun_disc * 16.0 + glow * sun_glow);

	// Облака
	if (cloud_cover > 0.001 && h > -0.03) {
		vec2 uv = d.xz / max(h + 0.13, 0.07) * 0.55;
		uv += vec2(TIME * cloud_speed, TIME * cloud_speed * 0.4);
		float n = fbm(uv * 1.55);
		float n2 = fbm(uv * 3.9 + 7.3);
		float c = n * 0.72 + n2 * 0.28;
		float mask = smoothstep(1.0 - cloud_cover - 0.06, 1.0 - cloud_cover + 0.26, c);
		mask *= smoothstep(-0.03, 0.12, h);
		float lit = smoothstep(0.30, 0.95, n2);
		vec3 shade = vec3(0.36, 0.40, 0.47) * cloud_brightness;
		vec3 bright = vec3(1.0, 0.98, 0.95) * cloud_brightness;
		vec3 cloud_col = mix(shade, bright, lit * 0.75);
		cloud_col *= 0.42 + 0.58 * clamp(dot(sun_col, vec3(0.333)) * 0.8 + vec3(0.55), 0.0, 1.2);
		cloud_col += sun_col * pow(sd, 9.0) * 0.4;
		col = mix(col, cloud_col, clamp(mask * 0.94, 0.0, 1.0));
	}

	// Звёзды
	if (star_amount > 0.001 && h > 0.0) {
		vec2 sp = d.xz / max(d.y, 0.05) * 95.0;
		vec2 cell = floor(sp);
		float rnd = hash21(cell);
		float star = step(0.992, rnd) * smoothstep(0.38, 0.0, length(fract(sp) - 0.5));
		star *= 0.6 + 0.4 * sin(TIME * 2.2 + rnd * 43.0);
		col += vec3(0.85, 0.92, 1.0) * star * star_amount * smoothstep(0.0, 0.22, h);
	}

	COLOR = col * sky_exposure;
}
