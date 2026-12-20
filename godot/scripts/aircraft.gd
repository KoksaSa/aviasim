extends Node3D
class_name Aircraft
## Самолёт AZURA 217: процедурная PBR-модель и аркадно-реалистичная полётная модель.
## Реализует: тягу, подъёмную силу, сопротивление, перегрузки, ветер и турбулентность,
## шасси/закрылки/крюк/автотягу, посадку на палубу CVN-76 и горную полосу 26.

const U = preload("res://scripts/util.gd")

const G := 9.81
const MASS := 15000.0
const WING_S := 37.0
const GEAR_H := 1.55
const DECK_Y := 18.0
const DECK_HALF_LEN := 165.0
const DECK_HALF_W := 39.0
const WIRES := [30.0, 42.0, 54.0, 66.0]
const MT_HALF_W := 22.5
const MT_LEN := 1800.0
const TAN35 := 0.06118
const SIN35 := 0.06105
const COS35 := 0.99813
const STALL_AOA := 0.26

const MISSIONS := {
	"carrier-long": {"mode": "long", "name": "Маршал • дальний перехват", "min_d": 7000.0, "max_d": 9000.0, "min_lat": 900.0, "max_lat": 1700.0, "intercept": 3200.0, "speed": 92.0},
	"carrier-short": {"mode": "short", "name": "Боковой выход • ближний перехват", "min_d": 4000.0, "max_d": 5200.0, "min_lat": 450.0, "max_lat": 1000.0, "intercept": 2000.0, "speed": 68.0},
	"mountain-long": {"mode": "mountain", "name": "Долина • дальний выход", "min_d": 6800.0, "max_d": 8500.0, "min_lat": 900.0, "max_lat": 1600.0, "intercept": 3000.0, "speed": 80.0},
	"mountain-short": {"mode": "mountain", "name": "У полосы • ближний перехват", "min_d": 4000.0, "max_d": 5000.0, "min_lat": 450.0, "max_lat": 900.0, "intercept": 1900.0, "speed": 64.0}
}

var world: GameWorld = null
var on_say: Callable = Callable()

# --- конфигурация/состояние ---
var started := false
var paused := false
var input_enabled := true
var throttle := 0.3
var gear := false
var gear_pos := 0.0
var flaps := 0
var flap_pos := 0.0
var hook := false
var hook_pos := 0.0
var spd_brk := false
var brakes := false
var at := false
var invert := false
var diff := "arcade"
var velocity := Vector3.ZERO
var model_root: Node3D
var gear_node: Node3D
var hook_node: Node3D
var beacon: MeshInstance3D
var _gear_light: MeshInstance3D

# --- телеметрия ---
var aoa := 0.0
var g_load := 1.0
var g_sm := 1.0
var ias := 0.0
var tas := 0.0
var gs := 0.0
var vs := 0.0
var rad_alt := 0.0
var headwind := 0.0
var crosswind := 0.0
var stall := false
var overspeed := false
var bank_deg := 0.0
var pitch_deg := 0.0

# --- посадка/финал ---
var on_deck := false
var trapped := false
var trap_wire := -1
var deck_kind := ""          # "carrier" | "runway"
var deck_loc := Vector3.ZERO
var deck_speed := 0.0
var prev_deck_z := 0.0
var crashed := false
var crash_reason := ""
var crash_kind := ""
var finished := false
var success := false
var result_timer := 0.0
var touch := {}
var runout := 0.0
var bounces := 0
var max_g := 0.0
var min_g := 9.0
var max_bank := 0.0
var gs_sum := 0.0
var gs_samples := 0
var done_t := 0.0

# --- миссия ---
var flight_mode := "long"
var go_around := false
var mission_id := ""
var mission_mode := ""
var mission_name := ""
var mission_captured := false
var intercept_dist := 0.0
var course := 259.0
var _turb_t := 0.0
var _t := 0.0


func _ready() -> void:
	_build_model()


# ------------------------------------------------------------------ модель

func _mat(color: Color, metallic: float, rough: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.metallic = metallic
	m.roughness = rough
	return m


func _add_mesh(parent: Node3D, mesh: Mesh, mat: Material, pos: Vector3, rot := Vector3.ZERO, scl := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.rotation = rot
	mi.scale = scl
	parent.add_child(mi)
	return mi


func _build_model() -> void:
	model_root = Node3D.new()
	model_root.name = "AZURA217"
	add_child(model_root)

	var body := _mat(Color(0.46, 0.55, 0.66), 0.55, 0.34)
	var dark := _mat(Color(0.16, 0.18, 0.22), 0.5, 0.45)
	var accent := _mat(Color(0.12, 0.32, 0.45), 0.4, 0.4)
	var glass := _mat(Color(0.05, 0.12, 0.2), 0.85, 0.06)
	glass.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	glass.albedo_color = Color(0.08, 0.16, 0.26, 0.72)
	var metal := _mat(Color(0.62, 0.64, 0.68), 0.8, 0.3)
	var tire := _mat(Color(0.05, 0.05, 0.06), 0.0, 0.9)

	# фюзеляж
	var cap := CapsuleMesh.new()
	cap.radius = 0.72
	cap.height = 11.0
	_add_mesh(model_root, cap, body, Vector3(0, 0, 0), Vector3(-PI / 2.0, 0, 0))
	# нос
	var nose := CylinderMesh.new()
	nose.top_radius = 0.05
	nose.bottom_radius = 0.72
	nose.height = 2.6
	nose.radial_segments = 16
	_add_mesh(model_root, nose, body, Vector3(0, 0, -5.8), Vector3(-PI / 2.0, 0, 0))
	# фонарь кабины
	var canopy := SphereMesh.new()
	canopy.radius = 0.68
	canopy.height = 1.36
	canopy.radial_segments = 18
	canopy.rings = 10
	_add_mesh(model_root, canopy, glass, Vector3(0, 0.52, -2.6), Vector3.ZERO, Vector3(1.0, 0.72, 2.15))
	# носовая полоса-акцент
	var stripe := BoxMesh.new()
	stripe.size = Vector3(0.9, 0.06, 0.5)
	_add_mesh(model_root, stripe, accent, Vector3(0, 0.72, -1.0))

	# крылья (со стреловидностью)
	var wing := BoxMesh.new()
	wing.size = Vector3(5.2, 0.18, 2.6)
	_add_mesh(model_root, wing, body, Vector3(2.55, -0.18, 0.9), Vector3(0, -0.24, 0.04))
	_add_mesh(model_root, wing, body, Vector3(-2.55, -0.18, 0.9), Vector3(0, 0.24, -0.04))
	# корневые наплывы
	var lerx := BoxMesh.new()
	lerx.size = Vector3(1.6, 0.16, 3.0)
	_add_mesh(model_root, lerx, accent, Vector3(0.95, 0.1, -0.9), Vector3(0, -0.18, 0))
	_add_mesh(model_root, lerx, accent, Vector3(-0.95, 0.1, -0.9), Vector3(0, 0.18, 0))
	# законцовки крыла
	var tip := BoxMesh.new()
	tip.size = Vector3(0.12, 0.5, 1.4)
	_add_mesh(model_root, tip, accent, Vector3(5.1, 0.1, 1.5), Vector3(0, 0, 0.12))
	_add_mesh(model_root, tip, accent, Vector3(-5.1, 0.1, 1.5), Vector3(0, 0, -0.12))

	# хвостовое оперение
	var stab := BoxMesh.new()
	stab.size = Vector3(1.9, 0.12, 1.2)
	_add_mesh(model_root, stab, body, Vector3(1.0, 0.2, 4.8), Vector3(0, 0.16, 0))
	_add_mesh(model_root, stab, body, Vector3(-1.0, 0.2, 4.8), Vector3(0, -0.16, 0))
	var fin := BoxMesh.new()
	fin.size = Vector3(0.14, 2.0, 1.5)
	_add_mesh(model_root, fin, accent, Vector3(0, 1.15, 4.7), Vector3(0.26, 0, 0))
	var fin_top := BoxMesh.new()
	fin_top.size = Vector3(0.16, 0.1, 0.9)
	_add_mesh(model_root, fin_top, accent, Vector3(0, 2.1, 4.95), Vector3(0.26, 0, 0))

	# двигатели
	var eng := CylinderMesh.new()
	eng.top_radius = 0.46
	eng.bottom_radius = 0.5
	eng.height = 2.6
	eng.radial_segments = 14
	for sx in [-1.36, 1.36]:
		_add_mesh(model_root, eng, dark, Vector3(sx, -0.42, 1.3), Vector3(-PI / 2.0, 0, 0))
		var nozzle := CylinderMesh.new()
		nozzle.top_radius = 0.44
		nozzle.bottom_radius = 0.36
		nozzle.height = 0.5
		nozzle.radial_segments = 14
		_add_mesh(model_root, nozzle, metal, Vector3(sx, -0.42, 2.8), Vector3(-PI / 2.0, 0, 0))
		# сопло-эмиссия
		var glow := StandardMaterial3D.new()
		glow.albedo_color = Color(1.0, 0.55, 0.25)
		glow.emission_enabled = true
		glow.emission = Color(1.0, 0.5, 0.2)
		glow.emission_energy_multiplier = 0.6
		glow.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		var gl_mesh := CylinderMesh.new()
		gl_mesh.top_radius = 0.3
		gl_mesh.bottom_radius = 0.3
		gl_mesh.height = 0.06
		gl_mesh.radial_segments = 12
		_add_mesh(model_root, gl_mesh, glow, Vector3(sx, -0.42, 3.06), Vector3(-PI / 2.0, 0, 0))

	# шасси
	gear_node = Node3D.new()
	model_root.add_child(gear_node)
	var strut := CylinderMesh.new()
	strut.top_radius = 0.055
	strut.bottom_radius = 0.055
	strut.height = 0.95
	strut.radial_segments = 8
	var wheel := CylinderMesh.new()
	wheel.top_radius = 0.33
	wheel.bottom_radius = 0.33
	wheel.height = 0.17
	wheel.radial_segments = 14
	var legs := [Vector3(0, -0.95, -3.1), Vector3(-1.25, -0.95, 0.9), Vector3(1.25, -0.95, 0.9)]
	var wheels_y := [-1.22, -1.22, -1.22]
	for i in legs.size():
		_add_mesh(gear_node, strut, metal, legs[i])
		_add_mesh(gear_node, wheel, tire, Vector3(legs[i].x, wheels_y[i], legs[i].z), Vector3(0, 0, PI / 2.0))
	gear_node.visible = false

	# крюк
	hook_node = Node3D.new()
	model_root.add_child(hook_node)
	var hk := BoxMesh.new()
	hk.size = Vector3(0.14, 0.55, 0.55)
	var hk_mat := _mat(Color(0.85, 0.68, 0.25), 0.7, 0.35)
	_add_mesh(hook_node, hk, hk_mat, Vector3(0, -0.7, 4.3), Vector3(0.35, 0, 0))
	hook_node.visible = false

	# навигационные огни и маяк
	_add_mesh(model_root, _dot_mesh(0.1), _emissive(Color(1.0, 0.25, 0.25)), Vector3(-5.15, 0.1, 1.5))
	_add_mesh(model_root, _dot_mesh(0.1), _emissive(Color(0.25, 1.0, 0.4)), Vector3(5.15, 0.1, 1.5))
	_add_mesh(model_root, _dot_mesh(0.08), _emissive(Color(1.0, 0.95, 0.9)), Vector3(0, 2.15, 5.0))
	beacon = _add_mesh(model_root, _dot_mesh(0.11), _emissive(Color(1.0, 0.3, 0.25), 4.0), Vector3(0, 0.85, 0.4))


func _dot_mesh(r: float) -> SphereMesh:
	var sm := SphereMesh.new()
	sm.radius = r
	sm.height = r * 2.0
	sm.radial_segments = 8
	sm.rings = 4
	return sm


func _emissive(c: Color, energy := 3.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.emission_enabled = true
	m.emission = c
	m.emission_energy_multiplier = energy
	return m


# ------------------------------------------------------------------ управление конфигурацией

func toggle_gear() -> void:
	if not started or crashed or on_deck:
		return
	gear = not gear
	say(("Шасси выпущены" if gear else "Шасси убраны"), ("good" if gear else ""))

func cycle_flaps() -> void:
	if not started or crashed:
		return
	flaps = (flaps + 1) % 3
	say("Закрылки: " + ["убраны", "положение ПОЛ.", "посадочные"][flaps])

func toggle_hook() -> void:
	if not started or crashed:
		return
	hook = not hook
	say(("Посадочный крюк выпущен" if hook else "Крюк убран"), ("good" if hook else "warn"))

func toggle_at() -> void:
	if not started or crashed:
		return
	at = not at
	say(("A/T включена — автотяга держит AoA 8°" if at else "A/T выключена"), ("good" if at else ""))

func say(text: String, kind := "") -> void:
	if on_say.is_valid():
		on_say.call(text, kind)


# ------------------------------------------------------------------ сброс/миссии

func reset_flight(mode: String, mission: String = "") -> void:
	started = true
	paused = false
	crashed = false
	crash_reason = ""
	crash_kind = ""
	on_deck = false
	trapped = false
	trap_wire = -1
	deck_kind = ""
	finished = false
	success = false
	touch = {}
	runout = 0.0
	bounces = 0
	done_t = 0.0
	flight_mode = mode
	max_g = 0.0
	min_g = 9.0
	max_bank = 0.0
	gs_sum = 0.0
	gs_samples = 0
	mission_captured = false
	mission_id = ""
	mission_mode = ""
	mission_name = ""
	intercept_dist = 0.0
	spd_brk = false
	brakes = false
	go_around = false
	throttle = 0.28
	at = false
	gear = false
	flaps = 0
	hook = false
	velocity = Vector3.ZERO
	aoa = 0.0
	g_load = 1.0
	g_sm = 1.0
	stall = false
	overspeed = false
	_turb_t = 0.0
	_t = 0.0
	result_timer = 0.0
	if world == null:
		return

	if mission != "":
		setup_mission(mission)
		return

	# быстрые заходы без миссии
	var mountain := (mode == "mountain")
	var aim: Vector3
	var fwd: Vector3
	if mountain:
		aim = world.mountain_aim()
		fwd = world.mt_fwd
		course = world.MT_COURSE
	else:
		aim = world.carrier_aim()
		fwd = world.carrier_fwd
		course = world.COURSE
	var right := fwd.cross(Vector3.UP).normalized()
	var d := 8000.0
	if mode == "short":
		d = 3000.0
	elif mode == "mountain":
		d = 5000.0
	var pos := aim - fwd * d
	if mode == "long":
		pos.y = aim.y + d * TAN35 + 60.0
		global_position = pos
		rotation = Vector3(deg_to_rad(1.0), U.yaw_for_course(course), 0.0)
		velocity = fwd * 110.0
		if not mountain:
			velocity += fwd * world.CARRIER_SPEED
		throttle = 0.3
		gear = false
		flaps = 1
		hook = false
		at = false
	else:
		pos.y = aim.y + d * TAN35
		global_position = pos
		rotation = Vector3(deg_to_rad(2.0), U.yaw_for_course(course), 0.0)
		var spd := 65.0 if mountain else 62.0
		velocity = fwd * spd * COS35 + Vector3.DOWN * spd * SIN35
		if not mountain:
			velocity += fwd * world.CARRIER_SPEED
		throttle = 0.22
		gear = true
		flaps = 2
		hook = not mountain
		at = true
	gear_pos = 1.0 if gear else 0.0
	flap_pos = float(flaps)
	hook_pos = 1.0 if hook else 0.0
	if mountain:
		say("Горный аэродром, полоса 26. Заход по глиссаде 3.5°.", "ap")
	else:
		say("Заход на авианосец CVN-76. Курс 259°, глиссада 3.5°.", "ap")


func setup_mission(id: String) -> void:
	var keys := MISSIONS.keys()
	if id == "random" or not MISSIONS.has(id):
		id = keys[randi() % keys.size()]
	var m: Dictionary = MISSIONS[id]
	mission_id = id
	mission_mode = m["mode"]
	flight_mode = mission_mode
	mission_name = m["name"]
	var mountain := (mission_mode == "mountain")
	mission_captured = false
	var aim: Vector3
	var fwd: Vector3
	var right: Vector3
	if mountain:
		aim = world.mountain_aim()
		fwd = world.mt_fwd
		right = world.mt_right
		course = world.MT_COURSE
	else:
		aim = world.carrier_aim()
		fwd = world.carrier_fwd
		right = world.carrier_right
		course = world.COURSE
	var d: float = U.rng(m["min_d"], m["max_d"])
	var side := -1.0 if randf() < 0.5 else 1.0
	var lat: float = side * U.rng(m["min_lat"], m["max_lat"])
	intercept_dist = minf(m["intercept"], d - 1400.0)
	var pos := aim - fwd * d + right * lat
	pos.y = aim.y + d * TAN35 + U.rng(30.0, 180.0)
	if mountain:
		pos.y = maxf(pos.y, world.ground_height(pos) + 380.0)
	global_position = pos
	var target := aim - fwd * intercept_dist
	var delta := target - pos
	var hd := Vector2(delta.x, delta.z).length()
	var hdg := U.dir_hdg(delta)
	rotation = Vector3(deg_to_rad(2.0), U.yaw_for_course(hdg), 0.0)
	var spd: float = m["speed"]
	velocity = U.hdg_dir(hdg) * spd
	velocity.y = clampf(delta.y / maxf(hd / spd, 1.0), -4.0, 2.0)
	if not mountain:
		velocity += fwd * world.CARRIER_SPEED
	throttle = 0.24
	gear = true
	flaps = 2
	hook = not mountain
	at = true
	gear_pos = 1.0
	flap_pos = 2.0
	hook_pos = 1.0 if hook else 0.0
	say("МИССИЯ: %s. Точка перехвата отмечена на карте." % mission_name, "ap")


func mission_info() -> Dictionary:
	var mountain := (mission_mode == "mountain")
	var aim: Vector3
	var fwd: Vector3
	var right: Vector3
	if mountain:
		aim = world.mountain_aim()
		fwd = world.mt_fwd
		right = world.mt_right
	else:
		aim = world.carrier_aim()
		fwd = world.carrier_fwd
		right = world.carrier_right
	var target := aim - fwd * intercept_dist
	var delta := target - global_position
	var hd := Vector2(delta.x, delta.z).length()
	var to_aim := global_position - aim
	var along := to_aim.dot(fwd)
	var lat := to_aim.dot(right)
	var hd2 := maxf(Vector2(to_aim.x, to_aim.z).length(), 1.0)
	var gs_err := rad_to_deg(atan2(to_aim.y, hd2)) - 3.5
	return {"target": target, "delta": delta, "hd": hd, "hdg": U.dir_hdg(delta), "along": along, "lat": lat, "gs_err": gs_err, "aim": aim, "fwd": fwd}


func aim_point() -> Vector3:
	return world.mountain_aim() if mission_mode == "mountain" else world.carrier_aim()


func _update_mission() -> void:
	if mission_id == "" or mission_captured or crashed or on_deck or trapped:
		return
	var mi := mission_info()
	var fwd := -global_transform.basis.z
	var hdg_err := absf(U.wrap180(course - U.dir_hdg(fwd)))
	if mi["along"] < -700.0 and mi["along"] > -6000.0 and absf(mi["lat"]) < 45.0 and absf(mi["gs_err"]) < 0.55 and hdg_err < 14.0:
		mission_captured = true
		say("ГЛИССАДА ЗАХВАЧЕНА • Продолжайте посадку", "good")


func restart_mission() -> void:
	if mission_id != "":
		reset_flight(mission_mode, mission_id)
	else:
		reset_flight(flight_mode)


# ------------------------------------------------------------------ ввод и физика

func _unhandled_input(event: InputEvent) -> void:
	if not started or paused or crashed:
		return
	if event is InputEventKey and event.pressed and not event.echo:
		if not input_enabled:
			return
		match event.keycode:
			KEY_G: toggle_gear()
			KEY_F: cycle_flaps()
			KEY_H: toggle_hook()
			KEY_T: toggle_at()
			KEY_B:
				spd_brk = not spd_brk
				say(("Воздушный щиток выпущен" if spd_brk else "Щиток убран"))


func _process(delta: float) -> void:
	# визуал конфигурации
	gear_pos = lerpf(gear_pos, 1.0 if gear else 0.0, 1.0 - exp(-1.8 * delta))
	flap_pos = lerpf(flap_pos, float(flaps), 1.0 - exp(-2.0 * delta))
	hook_pos = lerpf(hook_pos, 1.0 if hook else 0.0, 1.0 - exp(-2.5 * delta))
	if gear_node:
		gear_node.visible = gear_pos > 0.05
		gear_node.position.y = lerpf(-0.55, 0.0, gear_pos)
	if hook_node:
		hook_node.visible = hook_pos > 0.05
		hook_node.position.y = lerpf(0.35, 0.0, hook_pos)
	_t += delta
	if beacon:
		beacon.visible = fmod(_t, 1.2) < 0.14


func _physics_process(delta: float) -> void:
	if not started or paused or world == null:
		return
	if crashed:
		return
	if on_deck or trapped:
		_deck_dynamics(delta)
		return
	_flight(delta)


func _flight(delta: float) -> void:
	_turb_t += delta
	# --- ввод
	var pit := 0.0
	var roll := 0.0
	var yaw := 0.0
	brakes = false
	if input_enabled:
		if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP):
			pit += 1.0
		if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN):
			pit -= 1.0
		if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT):
			roll -= 1.0
		if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
			roll += 1.0
		if Input.is_key_pressed(KEY_Q):
			yaw -= 1.0
		if Input.is_key_pressed(KEY_E):
			yaw += 1.0
		if Input.is_key_pressed(KEY_SHIFT):
			throttle = clampf(throttle + delta * 0.35, 0.0, 1.0)
			if at:
				at = false
		if Input.is_key_pressed(KEY_CTRL):
			throttle = clampf(throttle - delta * 0.35, 0.0, 1.0)
			if at:
				at = false
		if Input.is_key_pressed(KEY_SPACE):
			brakes = true
	if invert:
		pit = -pit

	# --- автотяга держит AoA ~8°: если угол атаки растёт (скорость падает) — добавляем тягу
	if at:
		var err := aoa - 0.14
		throttle = clampf(throttle + err * 1.1 * delta, 0.05, 0.95)

	var basis := global_transform.basis
	var fwd := -basis.z
	var up := basis.y
	var right := basis.x
	var wv := world.wind_vector()
	var v_air := velocity - wv
	var v_speed := v_air.length()

	# локальная скорость для AoA
	var local_v := basis.transposed() * v_air
	var vf := -local_v.z
	if v_speed > 1.0:
		aoa = atan2(-local_v.y, maxf(vf, 1.0))
	else:
		aoa = 0.0

	# управление по осям
	var auth := clampf(v_speed / 75.0, 0.25, 1.15)
	if absf(pit) > 0.01 or absf(roll) > 0.01 or absf(yaw) > 0.01:
		rotate_x(-pit * 1.15 * auth * delta)
		rotate_z(-roll * 2.55 * auth * delta)
		rotate_y(-yaw * 0.85 * auth * delta)
	# аркадная устойчивость по крену
	if diff == "arcade" and absf(roll) < 0.01:
		var roll_rad := asin(clampf(basis.x.y, -1.0, 1.0))
		rotate_z(-roll_rad * 0.9 * delta)
	# турбулентность
	if world.turbulence > 0.001:
		var tb: float = world.turbulence * (0.35 + v_speed * 0.004)
		rotate_x((randf() - 0.5) * tb * delta * 0.85)
		rotate_z((randf() - 0.5) * tb * delta * 1.25)
		rotate_y((randf() - 0.5) * tb * delta * 0.6)

	# --- аэродинамика
	var y := global_position.y
	var rho := 1.225 * exp(-y / 8500.0)
	var q := 0.5 * rho * v_speed * v_speed
	var fi := int(floor(flap_pos))
	var fj := mini(2, fi + 1)
	var ft := flap_pos - float(fi)
	var cl0: float = [0.04, 0.26, 0.58][fi] * (1.0 - ft) + [0.04, 0.26, 0.58][fj] * ft
	var cl := cl0 + 4.6 * aoa
	stall = aoa > STALL_AOA * 0.82 and v_speed > 15.0
	if aoa > STALL_AOA:
		var f: float = maxf(0.25, 1.0 - (aoa - STALL_AOA) * 5.0)
		cl = (cl0 + 4.6 * STALL_AOA) * f
		# срыв: самолёт клюёт носом
		rotate_x((aoa - STALL_AOA) * 1.6 * delta)
	cl = maxf(cl, -0.5)

	var lift_accel := cl * q * WING_S / MASS
	var cd := 0.026 + 0.05 * absf(cl) + 0.115 * cl * cl
	cd += (0.024 if gear_pos > 0.05 else 0.0) + (0.09 if spd_brk else 0.0) + 0.018 * flap_pos
	var drag_accel := cd * q * WING_S / MASS
	var thrust_accel := throttle * 8.6 * clampf(1.15 - v_speed / 700.0, 0.35, 1.15)

	var acc := fwd * thrust_accel + up * lift_accel + Vector3.DOWN * G
	if v_speed > 0.1:
		acc -= v_air / v_speed * drag_accel
	velocity += acc * delta
	global_position += velocity * delta

	# --- телеметрия
	var ias_local := v_speed * sqrt(rho / 1.225) * U.KT
	ias = ias_local
	tas = v_speed * U.KT
	gs = Vector2(velocity.x, velocity.z).length() * U.KT
	vs = velocity.y
	headwind = -wv.dot(fwd)
	crosswind = wv.dot(right)
	g_load = lift_accel / G
	g_sm = lerpf(g_sm, g_load, 1.0 - exp(-4.5 * delta))
	max_g = maxf(max_g, g_sm)
	min_g = minf(min_g, g_sm)
	bank_deg = rad_to_deg(asin(clampf(basis.x.y, -1.0, 1.0)))
	pitch_deg = rad_to_deg(asin(clampf(fwd.y, -1.0, 1.0)))
	max_bank = maxf(max_bank, absf(bank_deg))
	overspeed = ias > 330.0

	# расстояние до подстилающей поверхности
	_update_rad_alt()

	# --- накопление статистики глиссады
	var along := 99999.0
	if mission_id != "" or mission_mode != "":
		var aim := aim_point()
		var fwd_aim := world.mt_fwd if mission_mode == "mountain" else world.carrier_fwd
		along = (global_position - aim).dot(fwd_aim)
	if along < 0.0 and along > -6000.0:
		var aim2 := aim_point()
		var fwd_aim2 := world.mt_fwd if mission_mode == "mountain" else world.carrier_fwd
		var to_aim := global_position - aim2
		var hd2 := maxf(Vector2(to_aim.x, to_aim.z).length(), 1.0)
		var gs_err := rad_to_deg(atan2(to_aim.y, hd2)) - 3.5
		gs_sum += absf(gs_err)
		gs_samples += 1

	# --- перегрузка
	var g_limit := 5.5 if diff == "real" else 6.2
	if g_sm > g_limit:
		crash("Разрушение конструкции: перегрузка больше %.1f g" % g_limit, "air")
		return
	if ias > 425.0:
		crash("Превышение предельной скорости", "air")
		return

	# --- контакты
	_check_contacts(delta)
	if not crashed and not on_deck and not trapped:
		_update_mission()


func _update_rad_alt() -> void:
	var p := global_position
	if world.is_mountain(p):
		rad_alt = maxf(0.0, p.y - world.ground_height(p))
		return
	var cloc := world.carrier.to_local(p)
	if absf(cloc.x) <= DECK_HALF_W and absf(cloc.z) <= DECK_HALF_LEN and p.y > DECK_Y:
		rad_alt = maxf(0.0, p.y - DECK_Y)
		return
	rad_alt = maxf(0.0, p.y - world.ocean_height(p))


func _check_contacts(delta: float) -> void:
	var p := global_position
	# 1) авианосец
	var cloc := world.carrier.to_local(p)
	if absf(cloc.x) <= DECK_HALF_W + 1.0 and absf(cloc.z) <= DECK_HALF_LEN + 1.0:
		var deck_top := DECK_Y + GEAR_H
		if cloc.y <= deck_top + 0.35 and velocity.y < 0.5:
			_touch_carrier(cloc)
			return
		if cloc.y < DECK_Y - 0.5 and p.y > 0.5:
			# пролетели под палубой/врезались в борт
			if absf(cloc.x) <= 40.0 and absf(cloc.z) <= 165.0:
				crash("Столкновение с бортом авианосца", "air")
				return
	# 2) горы/полоса
	if world.is_mountain(p):
		var mloc := world.mountain.to_local(p)
		var on_runway_xz: bool = absf(mloc.x) <= MT_HALF_W and absf(mloc.z) <= MT_LEN * 0.5
		if on_runway_xz and mloc.y <= GEAR_H + 0.45 and velocity.y < 0.8:
			_touch_runway(mloc)
			return
		var gh := world.ground_height(p)
		if gh > 1.0 and p.y <= gh + GEAR_H:
			crash("Столкновение с горным рельефом", "ground")
			return
		return
	# 3) вода
	if p.y <= world.ocean_height(p) + GEAR_H * 0.5:
		crash("Падение в воду", "water")


func _touch_carrier(cloc: Vector3) -> void:
	var sink := -velocity.y
	var roll_abs := absf(bank_deg)
	if not gear:
		crash("Посадка без выпущенного шасси", "air")
		return
	if roll_abs > 14.0:
		crash("Задели палубу крылом (крен %.0f°)" % roll_abs, "air")
		return
	if sink > 6.5:
		crash("Жёсткое касание палубы (%.1f м/с)" % sink, "air")
		return
	var ground_spd := velocity.dot(world.carrier_fwd) - world.CARRIER_SPEED
	on_deck = true
	deck_kind = "carrier"
	deck_loc = Vector3(cloc.x, DECK_Y + GEAR_H, cloc.z)
	deck_speed = maxf(0.0, ground_spd)
	prev_deck_z = cloc.z
	bounces += 1
	touch = {"sink": sink, "speed": ias_local_for_touch(), "lat": cloc.x, "z": cloc.z, "g": g_sm}
	# выравниваем самолёт по оси палубы
	rotation = Vector3(0.0, world.carrier.rotation.y, 0.0)
	global_position = world.carrier.global_transform * deck_loc
	velocity = world.carrier_fwd * (deck_speed + world.CARRIER_SPEED)
	aoa = 8.0 * U.DEG
	throttle = 0.0
	at = false
	say("КАСАНИЕ ПАЛУБЫ • %.1f м/с" % sink, "good")


func ias_local_for_touch() -> float:
	return ias


func _touch_runway(mloc: Vector3) -> void:
	var sink := -velocity.y
	var roll_abs := absf(bank_deg)
	if not gear:
		crash("Посадка без выпущенного шасси", "air")
		return
	if roll_abs > 12.0:
		crash("Задели полосу крылом (крен %.0f°)" % roll_abs, "air")
		return
	if sink > 5.0:
		crash("Разрушение шасси при касании быстрее 5 м/с (%.1f м/с)" % sink, "air")
		return
	var spd := velocity.dot(world.mt_fwd)
	on_deck = true
	deck_kind = "runway"
	deck_loc = Vector3(mloc.x, 0.12 + GEAR_H, mloc.z)
	deck_speed = maxf(0.0, spd)
	prev_deck_z = mloc.z
	touch = {"sink": sink, "speed": ias_local_for_touch(), "lat": mloc.x, "z": mloc.z, "g": g_sm}
	rotation = Vector3(0.0, world.mountain.rotation.y, 0.0)
	global_position = world.mountain.global_transform * deck_loc
	velocity = world.mt_fwd * deck_speed
	throttle = 0.0
	at = false
	say("КАСАНИЕ ПОЛОСЫ • %.1f м/с • выкат" % sink, "good")


func _crash(reason: String, kind: String) -> void:
	crash(reason, kind)


func crash(reason: String, kind := "air") -> void:
	if crashed:
		return
	crashed = true
	finished = true
	success = false
	crash_reason = reason
	crash_kind = kind
	on_deck = false
	trapped = false
	result_timer = 1.3
	gear_pos = 0.0
	say("КАТАСТРОФА • " + reason, "warn")


func _deck_dynamics(delta: float) -> void:
	if crashed:
		return
	var is_carrier := deck_kind == "carrier"
	var frame: Node3D = world.carrier if is_carrier else world.mountain
	var yaw_in := 0.0
	if input_enabled:
		if Input.is_key_pressed(KEY_Q):
			yaw_in -= 1.0
		if Input.is_key_pressed(KEY_E):
			yaw_in += 1.0
	var yaw_speed := 0.0
	if trapped:
		# торможение тросом
		deck_speed = maxf(0.0, deck_speed - (14.0 + deck_speed * 0.75) * delta)
	else:
		var dec := 1.6 + (5.0 if brakes else 0.0)
		if Input.is_key_pressed(KEY_SPACE) and input_enabled:
			dec = 6.6
		# лёгкий накат от тяги при даче РУД (для взлёта с полосы)
		if is_carrier:
			dec += 2.2
		deck_speed = maxf(0.0, deck_speed - dec * delta)

	prev_deck_z = deck_loc.z
	deck_loc.z -= deck_speed * delta
	deck_loc.x = clampf(deck_loc.x + yaw_in * minf(deck_speed, 25.0) * 0.022 * delta, -DECK_HALF_W + 1.0 if is_carrier else -MT_HALF_W + 1.0, DECK_HALF_W - 1.0 if is_carrier else MT_HALF_W - 1.0)
	if is_carrier:
		deck_loc.y = DECK_Y + GEAR_H
		# захват троса крюком
		if hook and not trapped:
			for i in WIRES.size():
				var zl: float = DECK_HALF_LEN - float(WIRES[i])
				if prev_deck_z > zl and deck_loc.z <= zl:
					trapped = true
					trap_wire = i
					throttle = 0.0
					at = false
					say("ЗАЦЕП ТРОСА №%d" % (i + 1), "good")
					break
	else:
		deck_loc.y = 0.12 + GEAR_H

	global_position = frame.global_transform * deck_loc
	rotation = Vector3(0.0, frame.rotation.y, 0.0)

	# скорости для HUD
	var fwd: Vector3 = world.carrier_fwd if is_carrier else world.mt_fwd
	velocity = fwd * deck_speed
	if is_carrier:
		velocity += world.carrier_fwd * world.CARRIER_SPEED
	ias = (deck_speed + (world.CARRIER_SPEED if is_carrier else 0.0) + maxf(0.0, headwind)) * U.KT
	tas = velocity.length() * U.KT
	gs = Vector2(velocity.x, velocity.z).length() * U.KT
	vs = 0.0
	runout = maxf(0.0, (touch.get("z", 0.0)) - deck_loc.z) if touch.size() > 0 else 0.0
	aoa = 0.0
	g_load = 1.0
	g_sm = 1.0
	rad_alt = 0.0
	stall = false
	pitch_deg = 0.0
	bank_deg = 0.0
	max_g = maxf(max_g, 1.0)

	# сход за пределы
	if is_carrier:
		if deck_loc.z < -DECK_HALF_LEN + 1.0 or absf(deck_loc.x) > DECK_HALF_W + 1.0:
			crash("Сход за борт авианосца", "water")
			return
	else:
		if absf(deck_loc.z) > MT_LEN * 0.5 + 15.0:
			crash("Выкат за пределы полосы", "deck")
			return
		if absf(deck_loc.x) > MT_HALF_W + 4.0:
			crash("Сход с полосы на грунт", "deck")
			return

	# остановка — успех
	if deck_speed < 0.25:
		deck_speed = 0.0
		if not finished:
			done_t += delta
			if done_t > 0.9:
				finished = true
				success = true
				result_timer = 1.2
				say("ПОСАДКА ЗАВЕРШЕНА • Полная остановка", "good")


# ------------------------------------------------------------------ оценка

func grade_info() -> Dictionary:
	var score := 100.0
	var wire := trap_wire + 1 if trapped else 0
	var md := 0.0
	if touch.size() > 0:
		md = float(touch.get("sink", 0.0))
	var ias_t: float = float(touch.get("speed", ias)) if touch.size() > 0 else ias
	var lat: float = float(touch.get("lat", 0.0)) if touch.size() > 0 else 0.0
	var gs_rms: float = gs_sum / maxf(float(gs_samples), 1.0) if gs_samples > 0 else 0.0
	var is_carrier: bool = deck_kind == "carrier" or (deck_kind == "" and mission_mode != "mountain")

	if not success:
		score = 0.0
	else:
		if is_carrier:
			score -= absf(md - 3.6) * 6.0
			score -= absf(ias_t - 120.0) * 0.22
			score -= absf(lat) * 1.4
			score -= gs_rms * 14.0
			if trapped:
				if wire != 3:
					score -= 6.0 * absf(float(wire - 3)) / 2.0 + 2.0
			else:
				score -= 10.0
		else:
			score -= absf(md - 1.5) * 9.0
			score -= absf(ias_t - 118.0) * 0.25
			score -= absf(lat) * 1.8
			score -= gs_rms * 16.0
		score = clampf(score, 0.0, 100.0)

	var grade := "ПЛОХО"
	var cls := "bad"
	if score >= 88.0:
		grade = "ОТЛИЧНО"
		cls = "great"
	elif score >= 71.0:
		grade = "ХОРОШО"
		cls = "good"
	elif score >= 55.0:
		grade = "УДОВЛЕТВОРИТЕЛЬНО"
		cls = "mid"

	var lso := ""
	if success:
		if is_carrier:
			if trapped and wire == 3:
				lso = "Точное касание, 3-й трос. Отличная работа!"
			elif trapped:
				lso = "Зацеплен %d-й трос. Рекомендуется 3-й." % wire
			else:
				lso = "Посадка без крюка — на палубе такое не прощают."
		else:
			lso = "Посадка на полосу 26. Уверенное торможение."
	else:
		lso = crash_reason

	return {"score": roundi(score), "grade": grade, "cls": cls, "lso": lso, "gs_rms": gs_rms, "wire": wire, "sink": md, "ias": ias_t, "lat": lat, "runout": runout, "trapped": trapped}


func export_stats() -> Dictionary:
	var gi := grade_info()
	return {"score": gi["score"], "grade": gi["grade"], "cls": gi["cls"], "lso": gi["lso"], "wire": gi["wire"], "sink": gi["sink"], "ias": gi["ias"], "lat": gi["lat"], "runout": gi["runout"], "gs_rms": gi["gs_rms"], "max_g": max_g, "min_g": min_g, "max_bank": max_bank, "mountain": deck_kind == "runway" or mission_mode == "mountain", "mission": mission_name if mission_name != "" else "", "trapped": trapped}
