extends Node3D
class_name GameWorld
## Мир игры: небо, океан, авианосец CVN-76 и горный аэродром (полоса 26),
## а также погода/освещение. Графика: Forward+, процедурное небо с облаками,
## шейдерный океан, PBR-материалы, тени, SSAO, bloom и ACES-тонмаппинг.

const U = preload("res://scripts/util.gd")

const COURSE := 259.0
const CARRIER_SPEED := 10.0
const DECK_Y := 18.0
const DECK_HALF_LEN := 165.0
const DECK_HALF_W := 39.0
const WIRES := [30.0, 42.0, 54.0, 66.0]      # расстояние от кормы, м
const AIM_WIRE := 54.0                         # 3-й трос
const GEAR_H := 1.55

const MT_Y := 240.0
const MT_CENTER := Vector3(0.0, 240.0, -7000.0)
const MT_LEN := 1800.0
const MT_HALF_W := 22.5
const MT_COURSE := 259.0
const MT_AIM_BACK := 700.0                    # цель на полосе (z=+700 в лок. координатах)

# --- окружение ---
var world_env: WorldEnvironment
var env: Environment
var sun: DirectionalLight3D
var sky_mat: ShaderMaterial
var ocean_mat: ShaderMaterial
var ocean: MeshInstance3D

# --- объекты ---
var carrier: Node3D
var carrier_pos := Vector3.ZERO
var carrier_fwd := Vector3.ZERO
var carrier_right := Vector3.ZERO
var mountain: Node3D
var mt_center_pos := MT_CENTER
var mt_fwd := Vector3.ZERO
var mt_right := Vector3.ZERO
var rain: GPUParticles3D
var snow: GPUParticles3D

# --- погода ---
var hour := 18.2
var wind_speed := 6.0
var wind_dir := 250.0
var visibility := 20000.0
var precip := 0.0
var precip_kind := "rain"
var turbulence := 0.15
var cloud_cover := 0.22
var weather_name := "clear"
var wet := 0.0
var lightning := 0.0
var sea_state := 1.0

var _n_main: FastNoiseLite
var _n_detail: FastNoiseLite
var _t := 0.0


func _ready() -> void:
	carrier_fwd = U.hdg_dir(COURSE)
	carrier_right = carrier_fwd.cross(Vector3.UP).normalized()
	mt_fwd = U.hdg_dir(MT_COURSE)
	mt_right = mt_fwd.cross(Vector3.UP).normalized()
	_n_main = FastNoiseLite.new()
	_n_main.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	_n_main.frequency = 0.0010
	_n_main.fractal_type = FastNoiseLite.FRACTAL_FBM
	_n_main.fractal_octaves = 4
	_n_main.fractal_gain = 0.5
	_n_main.seed = 217
	_n_detail = FastNoiseLite.new()
	_n_detail.noise_type = FastNoiseLite.TYPE_SIMPLEX
	_n_detail.frequency = 0.006
	_n_detail.fractal_octaves = 3
	_n_detail.seed = 76
	_build_environment()
	_build_ocean()
	_build_carrier()
	_build_mountain()
	_build_precipitation()
	apply_weather("clear")


func _process(delta: float) -> void:
	_t += delta
	if rain:
		rain.visible = precip > 0.02 and precip_kind == "rain"
		snow.visible = precip > 0.02 and precip_kind == "snow"
	if cloud_cover > 0.01:
		# медленно перегоняем облака в шейдере неба через время (TIME внутри шейдера)
		pass


## Двигаем авианосец (вызывается из main с учётом паузы).
func advance(delta: float) -> void:
	carrier_pos += carrier_fwd * CARRIER_SPEED * delta
	if carrier:
		carrier.position = carrier_pos


func wave_time() -> float:
	return _t


# ------------------------------------------------------------------ рамки/точки

func carrier_aim() -> Vector3:
	return carrier_pos - carrier_fwd * (DECK_HALF_LEN - AIM_WIRE) + Vector3.UP * DECK_Y

func mountain_aim() -> Vector3:
	return mt_center_pos - mt_fwd * MT_AIM_BACK + Vector3.UP * 1.0

func is_mountain(pos: Vector3) -> bool:
	return pos.distance_to(mt_center_pos) < 6000.0

## Глобальная высота рельефа (если вне острова — очень низко).
func ground_height(pos: Vector3) -> float:
	var lx := pos.x - mt_center_pos.x
	var lz := pos.z - mt_center_pos.z
	if abs(lx) > 4300.0 or abs(lz) > 4300.0:
		return -500.0
	return MT_Y + _mount_rel(lx, lz)

func ocean_height(pos: Vector3) -> float:
	var x := pos.x
	var z := pos.z
	var t := _t
	var h := sin(x * 0.021 + z * 0.013 + t * 0.85) * 1.05
	h += sin(-x * 0.017 + z * 0.028 + t * 1.05) * 0.75
	h += sin(x * 0.041 - z * 0.033 + t * 1.65) * 0.34
	h += sin(x * 0.075 + z * 0.061 + t * 2.30) * 0.16
	h += sin(x * 0.140 - z * 0.110 + t * 3.10) * 0.07
	return h * sea_state * 0.55

func wind_vector() -> Vector3:
	return -U.hdg_dir(wind_dir) * wind_speed


# ------------------------------------------------------------------ окружение

func _build_environment() -> void:
	world_env = WorldEnvironment.new()
	env = Environment.new()
	var sky := Sky.new()
	sky_mat = ShaderMaterial.new()
	sky_mat.shader = load("res://shaders/sky.gdshader")
	sky.sky_material = sky_mat
	sky.radiance_size = Sky.RADIANCE_SIZE_256
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.95
	env.ambient_light_sky_contribution = 1.0
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 1.0
	env.glow_enabled = true
	env.glow_intensity = 0.75
	env.glow_strength = 0.95
	env.glow_bloom = 0.1
	env.glow_hdr_threshold = 0.95
	env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SOFTLIGHT
	env.ssao_enabled = true
	env.ssao_radius = 1.6
	env.ssao_intensity = 2.2
	env.ssr_enabled = false
	env.fog_enabled = true
	env.fog_sun_scatter = 0.25
	env.fog_aerial_perspective = 0.35
	env.fog_sky_affect = 0.25
	env.adjustment_enabled = true
	env.adjustment_contrast = 1.05
	env.adjustment_saturation = 1.12
	world_env.environment = env
	add_child(world_env)

	sun = DirectionalLight3D.new()
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 900.0
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.shadow_bias = 0.05
	sun.shadow_normal_bias = 1.6
	sun.light_angular_distance = 0.7
	sun.light_specular = 0.6
	add_child(sun)


func _build_ocean() -> void:
	ocean_mat = ShaderMaterial.new()
	ocean_mat.shader = load("res://shaders/ocean.gdshader")
	ocean = MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(30000.0, 30000.0)
	pm.subdivide_width = 180
	pm.subdivide_depth = 180
	ocean.mesh = pm
	ocean.material_override = ocean_mat
	ocean.position = Vector3(0.0, 0.0, 0.0)
	ocean.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	ocean.extra_cull_margin = 100.0
	add_child(ocean)


# ------------------------------------------------------------------ погода

const WEATHER_PRESETS := {
	"clear": {"hour": 18.2, "cloud": 0.20, "precip": 0.0, "kind": "rain", "vis": 20000.0, "wind": 6.0, "dir": 250.0, "turb": 0.15, "sea": 1.0, "wet": 0.0, "name": "Ясно • спокойное море"},
	"cloudy": {"hour": 14.0, "cloud": 0.62, "precip": 0.0, "kind": "rain", "vis": 16000.0, "wind": 10.0, "dir": 240.0, "turb": 0.30, "sea": 1.2, "wet": 0.0, "name": "Облачно • умеренный ветер"},
	"rain": {"hour": 13.0, "cloud": 0.88, "precip": 0.65, "kind": "rain", "vis": 6000.0, "wind": 12.0, "dir": 250.0, "turb": 0.35, "sea": 1.35, "wet": 1.0, "name": "Дождь • мокрая палуба"},
	"storm": {"hour": 15.0, "cloud": 1.0, "precip": 1.0, "kind": "rain", "vis": 4000.0, "wind": 22.0, "dir": 260.0, "turb": 0.80, "sea": 2.0, "wet": 1.0, "name": "Гроза • шквалы и молнии"},
	"fog": {"hour": 9.5, "cloud": 0.35, "precip": 0.0, "kind": "rain", "vis": 900.0, "wind": 3.0, "dir": 250.0, "turb": 0.10, "sea": 0.8, "wet": 0.3, "name": "Туман • видимость 900 м"},
	"snow": {"hour": 11.0, "cloud": 0.85, "precip": 0.55, "kind": "snow", "vis": 3500.0, "wind": 8.0, "dir": 250.0, "turb": 0.30, "sea": 1.2, "wet": 0.5, "name": "Снег • видимость 3,5 км"},
	"wind": {"hour": 12.5, "cloud": 0.45, "precip": 0.0, "kind": "rain", "vis": 18000.0, "wind": 24.0, "dir": 180.0, "turb": 0.90, "sea": 2.0, "wet": 0.0, "name": "Штормовой ветер • сильная болтанка"},
	"night": {"hour": 1.0, "cloud": 0.10, "precip": 0.0, "kind": "rain", "vis": 20000.0, "wind": 6.0, "dir": 250.0, "turb": 0.10, "sea": 1.0, "wet": 0.0, "name": "Ясная ночь"}
}

func apply_weather(preset: String) -> void:
	var p: Dictionary = WEATHER_PRESETS.get(preset, WEATHER_PRESETS["clear"])
	weather_name = preset
	hour = p["hour"]
	cloud_cover = p["cloud"]
	precip = p["precip"]
	precip_kind = p["kind"]
	visibility = p["vis"]
	wind_speed = p["wind"]
	wind_dir = p["dir"]
	turbulence = p["turb"]
	sea_state = p["sea"]
	wet = p["wet"]
	if precip_kind == "snow":
		snow.amount_ratio = clampf(precip, 0.0, 1.0)
		rain.amount_ratio = 0.0
	else:
		rain.amount_ratio = clampf(precip, 0.0, 1.0)
		snow.amount_ratio = 0.0
	if ocean_mat:
		ocean_mat.set_shader_parameter("sea", sea_state)
		ocean_mat.set_shader_parameter("foam", 0.55 + sea_state * 0.35)
	update_environment()


func set_time(h: float) -> void:
	hour = clampf(h, 0.0, 24.0)
	update_environment()


## Пересчёт освещения, цветов неба, океана и тумана под текущее время и погоду.
func update_environment() -> void:
	var elev := sin((hour - 6.0) / 12.0 * PI)          # -1..1
	var night := smoothstep(0.02, -0.28, elev)
	var day := smoothstep(0.04, 0.36, elev)
	var dusk := clampf(1.0 - night - day, 0.0, 1.0)

	var top_day := Color(0.10, 0.36, 0.75)
	var hor_day := Color(0.62, 0.78, 0.93)
	var top_dusk := Color(0.13, 0.19, 0.44)
	var hor_dusk := Color(0.98, 0.56, 0.32)
	var top_night := Color(0.008, 0.016, 0.050)
	var hor_night := Color(0.035, 0.060, 0.120)

	var top := top_day * day + top_dusk * dusk + top_night * night
	var hor := hor_day * day + hor_dusk * dusk + hor_night * night

	var grey_top := Color(0.34, 0.37, 0.42)
	var grey_hor := Color(0.56, 0.58, 0.61)
	var ov := clampf(cloud_cover * 0.85, 0.0, 0.85)
	top = top.lerp(grey_top * (0.25 + 0.75 * (day + dusk * 0.5)), ov)
	hor = hor.lerp(grey_hor * (0.25 + 0.75 * (day + dusk * 0.5)), ov)

	var fog_col := hor.lerp(Color(0.42, 0.50, 0.60) * (0.35 + 0.65 * day), clampf(cloud_cover * 0.5 + 0.30, 0.0, 0.8))
	var vis := clampf(visibility * (1.0 - cloud_cover * 0.35), 300.0, 30000.0)
	env.fog_density = clampf(3.0 / vis, 0.00008, 0.008)
	env.fog_light_color = fog_col
	env.fog_light_energy = 0.72 + 0.35 * day
	env.ambient_light_energy = 0.18 + 0.85 * (0.25 + 0.75 * day)

	# Солнце: высота и азимут
	var alt_deg := rad_to_deg(asin(clampf(elev, -1.0, 1.0)))
	var az_deg := 180.0 + (hour - 12.0) * 15.0
	var az := az_deg * U.DEG
	var alt := alt_deg * U.DEG
	var dir_to_sun := Vector3(sin(az) * cos(alt), sin(alt), -cos(az) * cos(alt))
	var dir_light := -dir_to_sun
	if dir_light.y > -0.05:
		# солнце у самого горизонта или под ним — светим «луной» сверху
		dir_light = Vector3(-0.35, -0.72, -0.6).normalized()
		dir_to_sun = -dir_light
	sun.look_at(sun.global_position + dir_light, Vector3.UP)

	var sun_day_col := Color(1.0, 0.96, 0.88)
	var sun_dusk_col := Color(1.0, 0.62, 0.34)
	var sun_night_col := Color(0.55, 0.66, 0.95)
	var sun_col := sun_day_col * day + sun_dusk_col * dusk + sun_night_col * night
	var sun_energy := 1.55 * day + 0.85 * dusk + 0.14 * night
	sun_energy *= 1.0 - clampf(cloud_cover * 0.45, 0.0, 0.6)
	sun.light_color = sun_col
	sun.light_energy = sun_energy

	# Небо
	sky_mat.set_shader_parameter("top_color", top)
	sky_mat.set_shader_parameter("horizon_color", hor)
	sky_mat.set_shader_parameter("ground_color", hor * 0.18)
	sky_mat.set_shader_parameter("cloud_cover", cloud_cover)
	sky_mat.set_shader_parameter("cloud_brightness", 0.35 + 0.65 * (day + dusk * 0.7))
	sky_mat.set_shader_parameter("star_amount", clampf(night * 1.4 - cloud_cover, 0.0, 1.0))
	sky_mat.set_shader_parameter("horizon_glow", dusk)
	sky_mat.set_shader_parameter("sky_exposure", 1.0)
	env.background_energy_multiplier = 0.55 + 0.55 * (day + dusk * 0.8) + 0.08 * night

	# Океан
	if ocean_mat:
		var water_light := 0.25 + 0.75 * (day + dusk * 0.7)
		ocean_mat.set_shader_parameter("deep_color", Color(0.015, 0.100, 0.215) * water_light)
		ocean_mat.set_shader_parameter("shallow_color", Color(0.045, 0.265, 0.335) * water_light)
		ocean_mat.set_shader_parameter("sky_top", top)
		ocean_mat.set_shader_parameter("sky_horizon", hor)
		# холодное отражение: сине-бирюзовая дымка вместо чистого заката
		ocean_mat.set_shader_parameter("refl_cool", Color(0.12, 0.30, 0.48) * (0.35 + 0.65 * (day + dusk * 0.8)))
		ocean_mat.set_shader_parameter("sun_dir", dir_to_sun)
		ocean_mat.set_shader_parameter("sun_color", sun_col)
		ocean_mat.set_shader_parameter("sun_power", clampf(sun_energy / 1.4, 0.05, 1.2))
		ocean_mat.set_shader_parameter("ambient", 0.45 + 0.55 * day)

	# Мокрые поверхности становятся более глянцевыми
	if terrain_mat:
		terrain_mat.roughness = 0.92 - wet * 0.5
	if runway_mat:
		runway_mat.roughness = 0.82 - wet * 0.55


# ------------------------------------------------------------------ океан и рельеф

var terrain_mat: StandardMaterial3D
var runway_mat: StandardMaterial3D
var _terrain_mesh: MeshInstance3D


func _mount_rel(lx: float, lz: float) -> float:
	# (lx, lz) — смещения от центра аэродрома по мировым осям X/Z
	var u := lx * mt_fwd.x + lz * mt_fwd.z
	var v := lx * mt_right.x + lz * mt_right.z
	var au := absf(u)
	var av := absf(v)
	var n := _n_main.get_noise_2d(lx, lz)            # -1..1
	var nd := _n_detail.get_noise_2d(lx, lz)
	var ridge := pow(clampf(1.0 - absf(n), 0.0, 1.0), 1.7)
	var rel := ridge * 400.0 + nd * 55.0 + 20.0
	var flat := maxf(smoothstep(1350.0, 1950.0, au), smoothstep(260.0, 760.0, av))
	rel = lerpf(0.0, rel, flat)
	var r := sqrt(lx * lx + lz * lz)
	var sea := smoothstep(3000.0, 4200.0, r)
	rel = lerpf(rel, -MT_Y - 90.0, sea)
	return rel


func _mount_color(h_abs: float) -> Color:
	if h_abs < 2.0:
		return Color(0.07, 0.14, 0.15)
	if h_abs < 14.0:
		return Color(0.55, 0.50, 0.37).lerp(Color(0.24, 0.36, 0.19), smoothstep(2.0, 14.0, h_abs))
	var grass := Color(0.24, 0.36, 0.19)
	var rock := Color(0.34, 0.32, 0.30)
	var snowc := Color(0.92, 0.94, 0.97)
	var c := grass
	if h_abs > 300.0:
		c = grass.lerp(rock, smoothstep(300.0, 430.0, h_abs))
	if h_abs > 490.0:
		c = c.lerp(snowc, smoothstep(490.0, 600.0, h_abs))
	return c


func _build_ocean_floor_ok() -> void:
	pass


func _build_terrain() -> void:
	var n := 150
	var size := 8000.0
	var half := size * 0.5
	var step := size / n
	var verts := PackedVector3Array()
	var normals := PackedVector3Array()
	var cols := PackedColorArray()
	var indices := PackedInt32Array()
	var base_x := mt_center_pos.x
	var base_z := mt_center_pos.z
	for iz in n + 1:
		for ix in n + 1:
			var lx := -half + ix * step
			var lz := -half + iz * step
			var h := _mount_rel(lx, lz)
			verts.append(Vector3(lx, h, lz))
			var e := step
			var hl := _mount_rel(lx - e, lz)
			var hr := _mount_rel(lx + e, lz)
			var hd := _mount_rel(lx, lz - e)
			var hu := _mount_rel(lx, lz + e)
			normals.append(Vector3(hl - hr, 2.0 * e, hd - hu).normalized())
			cols.append(_mount_color(MT_Y + h))
	for iz in n:
		for ix in n:
			var a := iz * (n + 1) + ix
			var b := a + 1
			var c := a + (n + 1)
			var d := c + 1
			indices.append(a); indices.append(c); indices.append(b)
			indices.append(b); indices.append(c); indices.append(d)
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	arrays[Mesh.ARRAY_NORMAL] = normals
	arrays[Mesh.ARRAY_COLOR] = cols
	arrays[Mesh.ARRAY_INDEX] = indices
	var am := ArrayMesh.new()
	am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	_terrain_mesh = MeshInstance3D.new()
	_terrain_mesh.mesh = am
	terrain_mat = StandardMaterial3D.new()
	terrain_mat.vertex_color_use_as_albedo = true
	terrain_mat.roughness = 0.92
	terrain_mat.metallic = 0.0
	terrain_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	terrain_mat.specular_mode = BaseMaterial3D.SPECULAR_SCHLICK_GGX
	_terrain_mesh.material_override = terrain_mat
	_terrain_mesh.position = mt_center_pos
	mountain.add_child(_terrain_mesh)


# ------------------------------------------------------------------ авианосец

func _make_mat(color: Color, metallic := 0.0, rough := 0.6) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.metallic = metallic
	m.roughness = rough
	return m

func _add_box(parent: Node3D, pos: Vector3, size: Vector3, mat: Material, rot_y := 0.0) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	mi.rotation.y = rot_y
	parent.add_child(mi)
	return mi

func _add_cyl(parent: Node3D, pos: Vector3, r: float, h: float, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = r
	cm.bottom_radius = r
	cm.height = h
	cm.radial_segments = 12
	mi.mesh = cm
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi

func _light_dot(parent: Node3D, pos: Vector3, color: Color, radius := 0.28, energy := 3.0) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = radius
	sm.height = radius * 2.0
	sm.radial_segments = 8
	sm.rings = 4
	mi.mesh = sm
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.emission_enabled = true
	m.emission = color
	m.emission_energy_multiplier = energy
	mi.material_override = m
	mi.position = pos
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)
	return mi


func _build_carrier() -> void:
	carrier = Node3D.new()
	carrier.name = "CarrierCVN76"
	carrier.position = carrier_pos
	carrier.rotation.y = U.yaw_for_course(COURSE)
	add_child(carrier)

	var hull_mat := _make_mat(Color(0.22, 0.24, 0.27), 0.35, 0.55)
	var dark_mat := _make_mat(Color(0.10, 0.11, 0.13), 0.2, 0.7)
	var deck_side := _make_mat(Color(0.15, 0.16, 0.17), 0.1, 0.8)
	var white_mat := _make_mat(Color(0.82, 0.84, 0.86), 0.1, 0.6)

	# корпус
	_add_box(carrier, Vector3(0.0, 6.0, 0.0), Vector3(40.0, 22.0, 330.0), hull_mat)
	# носовая оконечность
	_add_box(carrier, Vector3(0.0, 5.0, -184.0), Vector3(28.0, 18.0, 38.0), hull_mat)
	# подпалубная надстройка (борта)
	_add_box(carrier, Vector3(0.0, 16.5, 0.0), Vector3(52.0, 3.0, 316.0), deck_side)

	# палуба (текстура с разметкой)
	var deck := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(DECK_HALF_W * 2.0, DECK_HALF_LEN * 2.0)
	deck.mesh = pm
	var dmat := StandardMaterial3D.new()
	dmat.albedo_texture = _deck_texture()
	dmat.roughness = 0.86
	dmat.metallic = 0.05
	deck.material_override = dmat
	deck.position = Vector3(0.0, DECK_Y + 0.02, 0.0)
	deck.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	carrier.add_child(deck)

	# остров (надстройка)
	_add_box(carrier, Vector3(31.0, 18.0 + 10.0, -40.0), Vector3(9.0, 20.0, 38.0), hull_mat)
	_add_box(carrier, Vector3(31.0, 18.0 + 22.0, -44.0), Vector3(7.0, 5.0, 18.0), dark_mat)
	_add_box(carrier, Vector3(31.0, 18.0 + 27.0, -50.0), Vector3(2.0, 9.0, 2.0), white_mat)
	_add_cyl(carrier, Vector3(31.0, 18.0 + 36.0, -50.0), 0.5, 12.0, white_mat)
	# мачта-решётка (упрощённо) и радар
	_add_box(carrier, Vector3(31.0, 18.0 + 30.0, -50.0), Vector3(6.0, 0.4, 0.4), white_mat)
	_add_box(carrier, Vector3(20.0, 18.0 + 12.0, 10.0), Vector3(4.0, 6.0, 14.0), hull_mat)

	# тросы аэрофинишёра
	var wire_mat := _make_mat(Color(0.72, 0.66, 0.48), 0.7, 0.4)
	for d in WIRES:
		var zl: float = DECK_HALF_LEN - float(d)
		_add_box(carrier, Vector3(0.0, DECK_Y + 0.18, zl), Vector3(64.0, 0.07, 0.14), wire_mat)

	# IFLOLS слева на палубе (локально x=-33, z=60)
	var if_pos := Vector3(-33.0, DECK_Y, 60.0)
	_add_cyl(carrier, if_pos + Vector3(0.0, 1.5, 0.0), 0.14, 3.0, dark_mat)
	_add_box(carrier, if_pos + Vector3(0.0, 3.3, 0.0), Vector3(3.6, 1.5, 0.6), dark_mat)
	var lens_cols := [Color(0.25, 1.0, 0.45), Color(0.25, 1.0, 0.45), Color(1.0, 0.78, 0.2), Color(0.25, 1.0, 0.45), Color(1.0, 0.3, 0.2)]
	for i in 5:
		_light_dot(carrier, if_pos + Vector3(-1.3 + i * 0.65, 3.3, 0.42), lens_cols[i], 0.22, 5.0)

	# огни палубы: красные по краям, белые по осевой
	for i in 9:
		var z := -150.0 + i * 37.0
		_light_dot(carrier, Vector3(-DECK_HALF_W + 1.5, DECK_Y + 0.6, z), Color(1.0, 0.32, 0.28), 0.22, 3.5)
		_light_dot(carrier, Vector3(DECK_HALF_W - 1.5, DECK_Y + 0.6, z), Color(0.35, 1.0, 0.5), 0.22, 3.5)
	for i in 4:
		_light_dot(carrier, Vector3(0.0, DECK_Y + 0.5, -140.0 + i * 90.0), Color(0.95, 0.97, 1.0), 0.2, 3.0)

	# самолёты на палубе (статические, для атмосферы) — простые силуэты
	var parked_mat := _make_mat(Color(0.40, 0.44, 0.50), 0.4, 0.45)
	_add_box(carrier, Vector3(20.0, DECK_Y + 1.3, 120.0), Vector3(2.0, 1.0, 9.0), parked_mat, -0.5)
	_add_box(carrier, Vector3(20.0, DECK_Y + 1.5, 120.0), Vector3(9.0, 0.25, 2.4), parked_mat, -0.5)
	_add_box(carrier, Vector3(23.0, DECK_Y + 1.3, 135.0), Vector3(2.0, 1.0, 9.0), parked_mat, 0.4)
	_add_box(carrier, Vector3(23.0, DECK_Y + 1.5, 135.0), Vector3(9.0, 0.25, 2.4), parked_mat, 0.4)


func _deck_texture() -> ImageTexture:
	var img := Image.create(512, 2048, false, Image.FORMAT_RGBA8)
	img.fill(Color(0.115, 0.12, 0.13))
	var rng := RandomNumberGenerator.new()
	rng.seed = 217
	for i in 9000:
		var x := rng.randi_range(0, 511)
		var y := rng.randi_range(0, 2047)
		var v := 0.10 + rng.randf() * 0.06
		img.set_pixel(x, y, Color(v, v * 1.02, v * 1.06))
	# зона посадки — чуть темнее
	img.fill_rect(Rect2i(128, 0, 256, 2048), Color(0.085, 0.09, 0.10, 0.75))
	# осевая пунктирная
	var y := 0
	while y < 2048:
		img.fill_rect(Rect2i(252, y, 8, 44), Color(0.86, 0.88, 0.90))
		y += 84
	# боковые белые линии
	img.fill_rect(Rect2i(120, 0, 6, 2048), Color(0.78, 0.80, 0.82))
	img.fill_rect(Rect2i(386, 0, 6, 2048), Color(0.78, 0.80, 0.82))
	# жёлтые линии у кормы (зона тросов)
	img.fill_rect(Rect2i(128, 1590, 256, 5), Color(0.95, 0.78, 0.25))
	img.fill_rect(Rect2i(128, 1900, 256, 5), Color(0.95, 0.78, 0.25))
	# поперечные тросы (z=135,123,111,99 -> v=(z+165)/330 -> y=v*2048)
	for d in WIRES:
		var zl: float = DECK_HALF_LEN - float(d)
		var v: float = (zl + DECK_HALF_LEN) / (DECK_HALF_LEN * 2.0)
		var py := int(v * 2048.0)
		img.fill_rect(Rect2i(128, py - 2, 256, 4), Color(0.78, 0.66, 0.42))
	# «76» у носа (v~0.08)
	_draw_digit(img, 232, 120, 26, 46, 7)
	_draw_digit(img, 266, 120, 26, 46, 6, Color(0.86, 0.88, 0.9))
	# тормозные полосы у кормы
	for i in 6:
		img.fill_rect(Rect2i(150 + i * 38, 1800, 16, 90), Color(0.82, 0.84, 0.86, 0.9))
	return ImageTexture.create_from_image(img)


func _draw_digit(img: Image, x: int, y: int, w: int, h: int, digit: int, col := Color(0.86, 0.88, 0.9)) -> void:
	var t := maxi(3, int(w * 0.22))
	# семисегментный стиль
	match digit:
		7:
			img.fill_rect(Rect2i(x, y, w, t), col)
			img.fill_rect(Rect2i(x + w - t, y, t, h), col)
		6:
			img.fill_rect(Rect2i(x, y, w, t), col)
			img.fill_rect(Rect2i(x, y, t, h), col)
			img.fill_rect(Rect2i(x, y + h - t, w, t), col)
			img.fill_rect(Rect2i(x + w - t, y + h / 2, t, h / 2), col)
			img.fill_rect(Rect2i(x, y + h / 2, w, t), col)


# ------------------------------------------------------------------ горный аэродром

func _build_mountain() -> void:
	mountain = Node3D.new()
	mountain.name = "MountainAirfield"
	mountain.position = mt_center_pos
	mountain.rotation.y = U.yaw_for_course(MT_COURSE)
	add_child(mountain)
	_build_terrain()

	# полоса (текстура с разметкой)
	var runway := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(MT_HALF_W * 2.0, MT_LEN)
	runway.mesh = pm
	runway_mat = StandardMaterial3D.new()
	runway_mat.albedo_texture = _runway_texture()
	runway_mat.roughness = 0.82
	runway.material_override = runway_mat
	runway.position = Vector3(0.0, 0.12, 0.0)
	runway.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	mountain.add_child(runway)

	# боковые огни полосы
	for i in 16:
		var zc := -840.0 + i * 112.0
		_light_dot(mountain, Vector3(-MT_HALF_W - 1.0, 0.8, zc), Color(0.95, 0.95, 0.9), 0.25, 2.6)
		_light_dot(mountain, Vector3(MT_HALF_W + 1.0, 0.8, zc), Color(0.95, 0.95, 0.9), 0.25, 2.6)
	# торцевые огни
	for i in 5:
		var x := -18.0 + i * 9.0
		_light_dot(mountain, Vector3(x, 0.8, 900.0), Color(0.35, 1.0, 0.45), 0.26, 2.8)
		_light_dot(mountain, Vector3(x, 0.8, -900.0), Color(0.35, 1.0, 0.45), 0.26, 2.8)
	# PAPI (4 огня слева от полосы со стороны захода)
	var papi_cols := [Color(1.0, 0.25, 0.2), Color(1.0, 0.25, 0.2), Color(0.95, 0.97, 1.0), Color(0.95, 0.97, 1.0)]
	for i in 4:
		_light_dot(mountain, Vector3(-34.0, 1.0, 820.0 - i * 7.0), papi_cols[i], 0.3, 3.2)

	# вышка и ангар
	var build_mat := _make_mat(Color(0.42, 0.44, 0.46), 0.1, 0.7)
	_add_box(mountain, Vector3(-80.0, 7.5, -260.0), Vector3(10.0, 15.0, 10.0), build_mat)
	_add_box(mountain, Vector3(-80.0, 16.0, -260.0), Vector3(13.0, 2.0, 13.0), build_mat)
	_add_box(mountain, Vector3(-72.0, 3.5, 40.0), Vector3(22.0, 7.0, 34.0), build_mat)
	_light_dot(mountain, Vector3(-80.0, 20.0, -260.0), Color(1.0, 0.82, 0.35), 0.3, 4.5)
	_light_dot(mountain, Vector3(-80.0, 24.0, -260.0), Color(1.0, 0.32, 0.28), 0.3, 5.0)

	_build_trees()


func _build_trees() -> void:
	var trunk_mesh := CylinderMesh.new()
	trunk_mesh.top_radius = 0.22
	trunk_mesh.bottom_radius = 0.32
	trunk_mesh.height = 3.2
	trunk_mesh.radial_segments = 6
	var cone_mesh := CylinderMesh.new()
	cone_mesh.top_radius = 0.0
	cone_mesh.bottom_radius = 2.2
	cone_mesh.height = 7.0
	cone_mesh.radial_segments = 8
	var trunk_mat := _make_mat(Color(0.24, 0.17, 0.11), 0.0, 0.9)
	var crown_mat := _make_mat(Color(0.11, 0.24, 0.12), 0.0, 0.9)
	var rng := RandomNumberGenerator.new()
	rng.seed = 2600
	var trunk_xf: Array[Transform3D] = []
	var crown_xf: Array[Transform3D] = []
	var tries := 0
	while trunk_xf.size() < 220 and tries < 4000:
		tries += 1
		var lx := rng.randf_range(-2600.0, 2600.0)
		var lz := rng.randf_range(-2600.0, 2600.0)
		var rel := _mount_rel(lx, lz)
		var habs := MT_Y + rel
		if habs < 40.0 or habs > 330.0:
			continue
		var u := lx * mt_fwd.x + lz * mt_fwd.z
		var v := lx * mt_right.x + lz * mt_right.z
		if absf(u) < 1500.0 and absf(v) < 330.0:
			continue
		var s := rng.randf_range(0.8, 1.6)
		var rot := rng.randf_range(0.0, TAU)
		trunk_xf.append(Transform3D(Basis(Vector3.UP, rot).scaled(Vector3(s, s, s)), Vector3(lx, rel + 1.5 * s, lz)))
		crown_xf.append(Transform3D(Basis(Vector3.UP, rot).scaled(Vector3(s, s, s)), Vector3(lx, rel + 3.2 * s + 3.5 * s, lz)))
	# Многосеточные инстансы (2 MultiMesh)
	for pair in [[trunk_mesh, trunk_mat, trunk_xf], [cone_mesh, crown_mat, crown_xf]]:
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = pair[0]
		mm.instance_count = pair[2].size()
		for i in pair[2].size():
			mm.set_instance_transform(i, pair[2][i])
		var mmi := MultiMeshInstance3D.new()
		mmi.multimesh = mm
		mmi.material_override = pair[1]
		mountain.add_child(mmi)


func _runway_texture() -> ImageTexture:
	var img := Image.create(256, 2048, false, Image.FORMAT_RGBA8)
	img.fill(Color(0.095, 0.10, 0.105))
	var rng := RandomNumberGenerator.new()
	rng.seed = 26
	for i in 5000:
		var x := rng.randi_range(0, 255)
		var y := rng.randi_range(0, 2047)
		var v := 0.085 + rng.randf() * 0.05
		img.set_pixel(x, y, Color(v, v * 1.02, v * 1.05))
	# боковые линии
	img.fill_rect(Rect2i(12, 0, 4, 2048), Color(0.86, 0.88, 0.90))
	img.fill_rect(Rect2i(240, 0, 4, 2048), Color(0.86, 0.88, 0.90))
	# осевая пунктирная
	var y := 120
	while y < 1920:
		img.fill_rect(Rect2i(126, y, 5, 56), Color(0.86, 0.88, 0.90))
		y += 104
	# пороги «зебра»
	for end_y in [24, 1880]:
		for i in 6:
			img.fill_rect(Rect2i(40 + i * 32, int(end_y), 18, 144), Color(0.90, 0.92, 0.94))
	# номера полосы «26» у обоих порогов
	_draw_runway_digit(img, 82, 220, 28, 74, 2)
	_draw_runway_digit(img, 132, 220, 28, 74, 6)
	_draw_runway_digit(img, 82, 1754, 28, 74, 2)
	_draw_runway_digit(img, 132, 1754, 28, 74, 6)
	return ImageTexture.create_from_image(img)


func _draw_runway_digit(img: Image, x: int, y: int, w: int, h: int, digit: int) -> void:
	var col := Color(0.92, 0.94, 0.96)
	var t := maxi(4, int(w * 0.24))
	if digit == 2:
		img.fill_rect(Rect2i(x, y, w, t), col)
		img.fill_rect(Rect2i(x + w - t, y, t, h / 2), col)
		img.fill_rect(Rect2i(x, y + h / 2 - t / 2, w, t), col)
		img.fill_rect(Rect2i(x, y + h / 2, t, h / 2), col)
		img.fill_rect(Rect2i(x, y + h - t, w, t), col)
	elif digit == 6:
		img.fill_rect(Rect2i(x, y, w, t), col)
		img.fill_rect(Rect2i(x, y, t, h), col)
		img.fill_rect(Rect2i(x, y + h / 2 - t / 2, w, t), col)
		img.fill_rect(Rect2i(x, y + h - t, w, t), col)
		img.fill_rect(Rect2i(x + w - t, y + h / 2, t, h / 2), col)


# ------------------------------------------------------------------ осадки

func _build_precipitation() -> void:
	rain = _make_precip(900, 0.85, 30.0, 42.0, Vector2(0.05, 0.85), Color(0.62, 0.72, 0.85, 0.38), 0.0)
	snow = _make_precip(700, 4.5, 3.0, 5.5, Vector2(0.16, 0.16), Color(0.95, 0.97, 1.0, 0.85), 1.2)
	rain.position = Vector3(0.0, 40.0, 0.0)
	snow.position = Vector3(0.0, 40.0, 0.0)


func _make_precip(amount: int, lifetime: float, vmin: float, vmax: float, quad_size: Vector2, col: Color, gravity_y: float) -> GPUParticles3D:
	var p := GPUParticles3D.new()
	p.amount = amount
	p.lifetime = lifetime
	p.local_coords = false
	p.emitting = true
	p.visibility_aabb = AABB(Vector3(-40, -40, -40), Vector3(80, 80, 80))
	var mat := ParticleProcessMaterial.new()
	mat.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	mat.emission_box_extents = Vector3(28.0, 16.0, 28.0)
	mat.direction = Vector3(0.0, -1.0, 0.0)
	mat.spread = 6.0
	mat.initial_velocity_min = vmin
	mat.initial_velocity_max = vmax
	mat.gravity = Vector3(0.0, -gravity_y, 0.0)
	mat.particle_flag_align_y = true
	mat.scale_min = 0.7
	mat.scale_max = 1.3
	p.process_material = mat
	var quad := QuadMesh.new()
	quad.size = quad_size
	var qm := StandardMaterial3D.new()
	qm.albedo_color = col
	qm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	qm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	qm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	qm.billboard_keep_scale = true
	qm.cull_mode = BaseMaterial3D.CULL_DISABLED
	quad.material = qm
	p.draw_pass_1 = quad
	p.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(p)
	return p


## Перемещаем источник осадков вслед за самолётом/камерой.
func follow_precip(pos: Vector3) -> void:
	if rain:
		rain.global_position = pos + Vector3(0.0, 22.0, 0.0)
	if snow:
		snow.global_position = pos + Vector3(0.0, 22.0, 0.0)


## Позиция для источников «молний» (вспышка света в грозу).
func lightning_flash() -> float:
	lightning = 1.0
	return lightning
