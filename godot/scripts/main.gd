extends Node3D
## AZURA 217 • SEA-LINER — главный контроллер: мир, самолёт, камеры, HUD, меню и рекорды.

const U := preload("res://scripts/util.gd")

const RECORDS_PATH := "user://aviasim_records.json"

const MISSION_LIST := [
	["carrier-long", "Маршал • дальний перехват (палуба CVN-76)"],
	["carrier-short", "Короткий заход • палуба CVN-76"],
	["mountain-long", "Горный аэродром 26 • дальний заход"],
	["mountain-short", "Горный аэродром 26 • короткий заход"],
	["random", "Случайная миссия"],
]

const WEATHER_LIST := [
	["clear", "Ясно • спокойное море"],
	["cloudy", "Облачно • умеренный ветер"],
	["rain", "Дождь • мокрая палуба"],
	["storm", "Гроза • шквалы и молнии"],
	["fog", "Туман • видимость 900 м"],
	["snow", "Снег • видимость 3,5 км"],
	["wind", "Штормовой ветер • болтанка"],
	["night", "Ясная ночь"],
]

const CAM_NAMES := ["ХВОСТ", "КАБИНА", "БАШНЯ"]

const C_BG := Color(0.02, 0.05, 0.09, 0.72)
const C_CYAN := Color(0.55, 0.88, 1.0)
const C_GREEN := Color(0.45, 1.0, 0.62)
const C_AMBER := Color(1.0, 0.82, 0.38)
const C_RED := Color(1.0, 0.45, 0.38)
const C_DIM := Color(0.72, 0.8, 0.9, 0.65)

var world: GameWorld
var ac: Aircraft
var cam: Camera3D

var hud: CanvasLayer
var inst_root: Control

# --- приборы HUD
var _phase: Label
var _mission_lbl: Label
var _cam_lbl: Label
var _ias: Label
var _aoa: Label
var _aoa_bar: ProgressBar
var _g: Label
var _alt: Label
var _vs: Label
var _gs: Label
var _thr_bar: ProgressBar
var _thr_lbl: Label
var _cfg: Label
var _wind: Label
var _wx: Label
var _warn: Label
var _hg: Label
var _msg_box: VBoxContainer
var _cross: Crosshair
var _gsi: GsIndicator
var _iflols: IfloLs

# --- экраны
var _briefing: Control
var _result: Control
var _pause_ov: Control
var _help_ov: Control
var _mopt: OptionButton
var _wopt: OptionButton
var _tslider: HSlider
var _tval: Label
var _rec_lbl: Label
var _res_title: Label
var _res_grade: Label
var _res_score: Label
var _res_new: Label
var _res_lso: Label
var _res_stats: Label

# --- состояние
var _cam_mode := 0
var _look_target := Vector3.ZERO
var _messages: Array[Dictionary] = []
var _orbit_t := 0.0
var _result_shown := false
var _record_flagged := false
var _storm_t := 4.0
var _records := {}

# --- служебные ключи командной строки (после «--»): --autostart=<миссия|quick:режим>,
#     --shot=<файл>,<секунды>, --cam=0..2, --time=<часы>, --speed=<масштаб времени>
var _autostart := ""
var _shot_path := ""
var _shot_delay := -1.0
var _cli_time := -1.0


func _ready() -> void:
	_load_records()

	world = GameWorld.new()
	world.name = "World"
	add_child(world)

	ac = Aircraft.new()
	ac.name = "Aircraft"
	ac.world = world
	ac.on_say = Callable(self, "_on_say")
	add_child(ac)

	cam = Camera3D.new()
	cam.name = "MainCamera"
	cam.fov = 74.0
	cam.near = 0.1
	cam.far = 60000.0
	cam.current = true
	add_child(cam)

	_build_hud()
	_show_briefing()
	_parse_cli()


func _parse_cli() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--autostart="):
			_autostart = a.substr(12)
		elif a.begins_with("--cam="):
			_cam_mode = clampi(int(a.substr(6)), 0, CAM_NAMES.size() - 1)
			ac.model_root.visible = _cam_mode != 1
			_cam_lbl.text = "КАМЕРА: " + CAM_NAMES[_cam_mode]
		elif a.begins_with("--shot="):
			var parts := a.substr(7).split(",")
			_shot_path = parts[0]
			_shot_delay = float(parts[1]) if parts.size() > 1 else 3.0
		elif a.begins_with("--speed="):
			Engine.time_scale = maxf(0.1, float(a.substr(8)))
		elif a.begins_with("--time="):
			_cli_time = float(a.substr(7))
	if _autostart != "":
		if _autostart.begins_with("quick:"):
			_quick(_autostart.substr(6))
		else:
			_start_mission(_autostart)
	if _cli_time >= 0.0:
		world.set_time(_cli_time)


func _capture(path: String) -> void:
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	if img:
		img.save_png(path)
		print("SHOT_SAVED ", path)
	get_tree().quit()


func _process(delta: float) -> void:
	_orbit_t += delta
	if world == null or ac == null:
		return
	if not ac.paused and ac.started:
		world.advance(delta)
	world.follow_precip(ac.global_position)

	# грозовые вспышки
	if world.weather_name == "storm" and not ac.paused and ac.started:
		_storm_t -= delta
		if _storm_t <= 0.0:
			_storm_t = randf_range(2.2, 6.5)
			world.lightning_flash()
	if world.lightning > 0.001:
		world.lightning = maxf(0.0, world.lightning - delta * 3.5)
		if world.env:
			world.env.adjustment_brightness = 1.0 + world.lightning * 0.5
	elif world.env and absf(world.env.adjustment_brightness - 1.0) > 0.0001:
		world.env.adjustment_brightness = 1.0

	_update_camera(delta)
	_update_messages(delta)

	if ac.started and not _briefing.visible:
		_update_hud()
		if ac.finished and not _result_shown:
			ac.result_timer -= delta
			if ac.result_timer <= 0.0:
				_show_result()

	if _shot_delay > 0.0:
		_shot_delay -= delta
		if _shot_delay <= 0.0:
			_shot_delay = -1.0
			_capture(_shot_path)


func _update_camera(delta: float) -> void:
	if cam == null:
		return
	if not ac.started or _briefing.visible:
		# медленный облёт авианосца в меню
		var c := world.carrier_pos + Vector3.UP * 22.0
		var ang := _orbit_t * 0.09 + 2.4
		var pos := c + Vector3(cos(ang) * 250.0, 42.0, sin(ang) * 250.0)
		cam.global_position = pos
		cam.look_at(c, Vector3.UP)
		return
	match _cam_mode:
		0:
			var fwd := -ac.global_transform.basis.z
			var desired := ac.global_position + ac.global_transform.basis * Vector3(0.0, 5.0, 23.0)
			var surf := world.ocean_height(desired)
			if world.is_mountain(desired):
				surf = maxf(surf, world.ground_height(desired))
			desired.y = maxf(desired.y, surf + 3.5)
			cam.global_position = cam.global_position.lerp(desired, 1.0 - exp(-5.0 * delta))
			_look_target = _look_target.lerp(ac.global_position + fwd * 45.0, 1.0 - exp(-9.0 * delta))
			cam.look_at(_look_target, Vector3.UP)
		1:
			cam.global_transform = ac.global_transform * Transform3D(Basis(), Vector3(0.0, 0.66, -2.4))
		2:
			var mountain := ac.mission_mode == "mountain" or (ac.mission_id == "" and ac.flight_mode == "mountain")
			var pos: Vector3
			if mountain:
				pos = world.mt_center_pos + world.mt_right * 95.0 + Vector3.UP * 14.0
			else:
				pos = world.carrier_pos + world.carrier_right * 48.0 + Vector3.UP * (GameWorld.DECK_Y + 16.0)
			cam.global_position = pos
			cam.look_at(ac.global_position, Vector3.UP)


func _update_messages(delta: float) -> void:
	var i := 0
	while i < _messages.size():
		var m: Dictionary = _messages[i]
		m["t"] = float(m["t"]) - delta
		var lbl: Label = m["lbl"]
		if float(m["t"]) <= 0.0:
			lbl.queue_free()
			_messages.remove_at(i)
			continue
		var a := clampf(float(m["t"]) / 0.8, 0.0, 1.0)
		lbl.modulate.a = a
		i += 1


# ------------------------------------------------------------------ ввод

func _unhandled_input(event: InputEvent) -> void:
	if not (event is InputEventKey) or not event.pressed or event.echo:
		return
	match event.keycode:
		KEY_ESCAPE:
			if _help_ov.visible:
				_help_ov.visible = false
			elif _briefing.visible:
				pass
			elif _result.visible:
				_show_briefing()
			else:
				_toggle_pause()
		KEY_F1:
			if not _briefing.visible:
				_help_ov.visible = not _help_ov.visible
		KEY_P:
			_toggle_pause()
		KEY_C:
			if ac.started and not _briefing.visible:
				_cam_mode = (_cam_mode + 1) % CAM_NAMES.size()
				ac.model_root.visible = _cam_mode != 1
				_cam_lbl.text = "КАМЕРА: " + CAM_NAMES[_cam_mode]
				if _cam_mode == 0:
					_look_target = ac.global_position - ac.global_transform.basis.z * 45.0
		KEY_R:
			if ac.started and not _briefing.visible:
				_retry()
		KEY_M:
			if ac.started and not _briefing.visible:
				_show_briefing()
		KEY_BRACKETLEFT:
			if ac.started and not _briefing.visible:
				_shift_time(-0.5)
		KEY_BRACKETRIGHT:
			if ac.started and not _briefing.visible:
				_shift_time(0.5)
		KEY_1, KEY_2, KEY_3, KEY_4, KEY_5, KEY_6, KEY_7, KEY_8:
			if ac.started and not _briefing.visible:
				var idx := int(event.keycode) - int(KEY_1)
				if idx >= 0 and idx < WEATHER_LIST.size():
					_apply_weather(WEATHER_LIST[idx][0])


func _toggle_pause() -> void:
	if not ac.started or ac.finished or _briefing.visible or _result.visible:
		return
	ac.paused = not ac.paused
	_pause_ov.visible = ac.paused


func _shift_time(dh: float) -> void:
	world.set_time(world.hour + dh)
	_tslider.set_value_no_signal(world.hour)
	_tval.text = _clock(world.hour)


func _apply_weather(key: String) -> void:
	world.apply_weather(key)
	_tslider.set_value_no_signal(world.hour)
	_tval.text = _clock(world.hour)
	for i in WEATHER_LIST.size():
		if WEATHER_LIST[i][0] == key:
			_wopt.select(i)
	_on_say("ПОГОДА: " + _weather_title(key), "ap")


func _weather_title(key: String) -> String:
	for i in WEATHER_LIST.size():
		if WEATHER_LIST[i][0] == key:
			return WEATHER_LIST[i][1]
	return key


func _clock(h: float) -> String:
	var hh := int(h) % 24
	var mm := int(fmod(h, 1.0) * 60.0)
	return "%02d:%02d" % [hh, mm]


# ------------------------------------------------------------------ сценарии

func _start_mission(id: String) -> void:
	_hide_screens()
	_result_shown = false
	_apply_briefing_env()
	inst_root.visible = true
	ac.model_root.visible = _cam_mode != 1
	ac.input_enabled = true
	ac.paused = false
	ac.reset_flight("long", id)
	_look_target = ac.global_position - ac.global_transform.basis.z * 45.0


func _quick(mode: String) -> void:
	_hide_screens()
	_result_shown = false
	_apply_briefing_env()
	inst_root.visible = true
	ac.model_root.visible = _cam_mode != 1
	ac.input_enabled = true
	ac.paused = false
	ac.reset_flight(mode)
	_look_target = ac.global_position - ac.global_transform.basis.z * 45.0


func _apply_briefing_env() -> void:
	var widx: int = clampi(_wopt.get_selected(), 0, WEATHER_LIST.size() - 1)
	world.apply_weather(WEATHER_LIST[widx][0])
	world.set_time(_tslider.value)


func _retry() -> void:
	_hide_screens()
	_result_shown = false
	_record_flagged = false
	inst_root.visible = true
	ac.model_root.visible = _cam_mode != 1
	ac.input_enabled = true
	ac.paused = false
	ac.restart_mission()
	_look_target = ac.global_position - ac.global_transform.basis.z * 45.0


func _hide_screens() -> void:
	_briefing.visible = false
	_result.visible = false
	_pause_ov.visible = false
	_help_ov.visible = false
	_res_new.visible = false


func _show_briefing() -> void:
	_hide_screens()
	_result_shown = false
	inst_root.visible = false
	ac.paused = true
	ac.input_enabled = false
	_briefing.visible = true
	# синхронизировать меню с текущим окружением
	for i in WEATHER_LIST.size():
		if WEATHER_LIST[i][0] == world.weather_name:
			_wopt.select(i)
	_tslider.set_value_no_signal(world.hour)
	_tval.text = _clock(world.hour)
	_refresh_records()


func _show_result() -> void:
	_result_shown = true
	ac.paused = true
	ac.input_enabled = false
	ac.model_root.visible = true
	var st := ac.export_stats()

	var title := "ПОСАДКА ЗАВЕРШЕНА"
	if not ac.success:
		title = "КАТАСТРОФА"
	_res_title.text = title
	_res_title.add_theme_color_override("font_color", C_GREEN if ac.success else C_RED)

	_res_grade.text = st["grade"]
	var gcol := C_AMBER
	match st["cls"] as String:
		"great": gcol = C_GREEN
		"good": gcol = C_CYAN
		"mid": gcol = C_AMBER
		_: gcol = C_RED
	_res_grade.add_theme_color_override("font_color", gcol)
	_res_grade.add_theme_color_override("font_shadow_color", Color(gcol.r, gcol.g, gcol.b, 0.25))
	_res_grade.add_theme_constant_override("shadow_outline_size", 16)

	_res_score.text = "Оценка: %d / 100" % int(st["score"])
	_res_lso.text = str(st["lso"])

	var mountain: bool = st["mountain"]
	var lines: Array[String] = []
	lines.append("Скорость касания: %d уз   •   Снижение: %.1f м/с" % [roundi(float(st["sink"])), float(st["sink"])])
	if not mountain:
		var wire_txt := ("трос №%d" % int(st["wire"])) if bool(st["trapped"]) else "без зацепа"
		lines.append("Смещение от оси: %.1f м   •   %s" % [float(st["lat"]), wire_txt])
	else:
		lines.append("Боковое смещение: %.1f м   •   выкат: %d м" % [float(st["lat"]), roundi(float(st["runout"]))])
	lines.append("Средняя ошибка глиссады: %.2f°" % float(st["gs_rms"]))
	lines.append("Макс. перегрузка: %.1f G   •   макс. крен: %d°" % [float(st["max_g"]), roundi(float(st["max_bank"]))])
	lines.append("Погода: %s   •   %s" % [_weather_title(world.weather_name), _clock(world.hour)])
	_res_stats.text = "\n".join(lines)

	# рекорды
	var rkey := _record_key()
	var score := int(st["score"])
	var is_new := false
	if ac.success and score > 0:
		if not _records.has(rkey) or int(_records[rkey].get("score", 0)) < score:
			_records[rkey] = {"score": score, "grade": st["grade"]}
			_save_records()
			is_new = true
	_res_new.visible = is_new

	_pause_ov.visible = false
	_help_ov.visible = false
	_result.visible = true


func _record_key() -> String:
	if ac.mission_id != "":
		return ac.mission_id
	return "quick-" + (ac.flight_mode if ac.flight_mode != "" else "long")


func _load_records() -> void:
	_records = {}
	if not FileAccess.file_exists(RECORDS_PATH):
		return
	var f := FileAccess.open(RECORDS_PATH, FileAccess.READ)
	if f == null:
		return
	var parsed = JSON.parse_string(f.get_as_text())
	if parsed is Dictionary:
		_records = parsed


func _save_records() -> void:
	var f := FileAccess.open(RECORDS_PATH, FileAccess.WRITE)
	if f == null:
		return
	f.store_string(JSON.stringify(_records, "  "))


func _refresh_records() -> void:
	if _records.is_empty():
		_rec_lbl.text = "Рекордов пока нет — станьте первым!"
		return
	var parts: Array[String] = []
	var keys: Array = MISSION_LIST.map(func(m: Array) -> String: return m[0])
	keys.append_array(_records.keys())
	var seen := {}
	for id in keys:
		if seen.has(id) or not _records.has(id):
			continue
		seen[id] = true
		var r: Dictionary = _records[id]
		var name := _mission_title(id)
		parts.append("%s — %d (%s)" % [name, int(r.get("score", 0)), str(r.get("grade", ""))])
	_rec_lbl.text = "Рекорды: " + ("   •   ".join(parts) if parts.size() > 0 else "—")


## Короткое название миссии по её ключу.
func _mission_title(id: String) -> String:
	for m in MISSION_LIST:
		if m[0] == id:
			var t: String = m[1]
			var parts := t.split(" • ")
			return parts[0] if parts.size() > 0 else t
	if id.begins_with("quick-"):
		return "Быстрый заход • " + ("горы" if id.ends_with("mountain") else "палуба")
	return id.replace("-", " ").capitalize()


# ------------------------------------------------------------------ HUD

func _on_say(text: String, kind := "") -> void:
	var lbl := Label.new()
	lbl.text = text
	lbl.add_theme_font_size_override("font_size", 16)
	lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var col := Color(0.86, 0.92, 1.0)
	match kind:
		"good": col = C_GREEN
		"warn": col = C_RED
		"ap": col = C_CYAN
	lbl.add_theme_color_override("font_color", col)
	lbl.add_theme_color_override("font_outline_color", Color(0.0, 0.02, 0.05, 0.85))
	lbl.add_theme_constant_override("outline_size", 5)
	_msg_box.add_child(lbl)
	_messages.append({"lbl": lbl, "t": 5.5})
	while _messages.size() > 4:
		var old: Dictionary = _messages.pop_front()
		var ol: Label = old["lbl"]
		ol.queue_free()


func _mk_label(text: String, size: int, color: Color = Color(0.9, 0.95, 1.0)) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l


func _panel_style(bg: Color, border: Color) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_corner_radius_all(10)
	sb.set_border_width_all(1)
	sb.set_content_margin_all(10)
	return sb


func _bar_bg() -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(1.0, 1.0, 1.0, 0.12)
	sb.set_corner_radius_all(3)
	return sb


func _bar_fill(col: Color) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = col
	sb.set_corner_radius_all(3)
	return sb


func _mk_bar(col: Color, height: float) -> ProgressBar:
	var b := ProgressBar.new()
	b.show_percentage = false
	b.min_value = 0.0
	b.max_value = 1.0
	b.value = 0.0
	b.custom_minimum_size = Vector2(0.0, height)
	b.add_theme_stylebox_override("background", _bar_bg())
	b.add_theme_stylebox_override("fill", _bar_fill(col))
	b.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return b


func _mk_button(text: String, size: int = 18) -> Button:
	var b := Button.new()
	b.text = text
	b.add_theme_font_size_override("font_size", size)
	b.custom_minimum_size = Vector2(300.0, 46.0)
	var n := StyleBoxFlat.new()
	n.bg_color = Color(0.08, 0.22, 0.34, 0.95)
	n.border_color = Color(0.4, 0.8, 1.0, 0.55)
	n.set_border_width_all(1)
	n.set_corner_radius_all(8)
	n.set_content_margin_all(10)
	var h: StyleBoxFlat = n.duplicate()
	h.bg_color = Color(0.12, 0.32, 0.48, 0.98)
	h.border_color = Color(0.6, 0.9, 1.0, 0.9)
	var p: StyleBoxFlat = n.duplicate()
	p.bg_color = Color(0.05, 0.16, 0.26, 1.0)
	b.add_theme_stylebox_override("normal", n)
	b.add_theme_stylebox_override("hover", h)
	b.add_theme_stylebox_override("pressed", p)
	b.add_theme_stylebox_override("focus", h)
	b.add_theme_color_override("font_color", Color(0.88, 0.95, 1.0))
	b.add_theme_color_override("font_hover_color", Color(1.0, 1.0, 1.0))
	return b


func _build_hud() -> void:
	hud = CanvasLayer.new()
	hud.name = "HUD"
	hud.layer = 10
	add_child(hud)

	inst_root = Control.new()
	inst_root.name = "Instruments"
	inst_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	inst_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.add_child(inst_root)

	# --- верхняя строка
	var brand := _mk_label("AZURA 217 • SEA-LINER", 15, C_CYAN)
	brand.set_anchors_preset(Control.PRESET_TOP_LEFT)
	brand.offset_left = 16.0
	brand.offset_top = 10.0
	inst_root.add_child(brand)

	_mission_lbl = _mk_label("", 13, C_DIM)
	_mission_lbl.set_anchors_preset(Control.PRESET_TOP_LEFT)
	_mission_lbl.offset_left = 16.0
	_mission_lbl.offset_top = 32.0
	inst_root.add_child(_mission_lbl)

	_phase = _mk_label("ПОЛЁТ", 19, C_AMBER)
	_phase.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_phase.offset_left = -320.0
	_phase.offset_right = 320.0
	_phase.offset_top = 8.0
	_phase.offset_bottom = 34.0
	_phase.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_phase.add_theme_color_override("font_outline_color", Color(0.0, 0.02, 0.05, 0.85))
	_phase.add_theme_constant_override("outline_size", 6)
	inst_root.add_child(_phase)

	_cam_lbl = _mk_label("КАМЕРА: " + CAM_NAMES[0], 13, C_DIM)
	_cam_lbl.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	_cam_lbl.offset_left = -220.0
	_cam_lbl.offset_right = -16.0
	_cam_lbl.offset_top = 10.0
	_cam_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	inst_root.add_child(_cam_lbl)

	# --- лог сообщений
	_msg_box = VBoxContainer.new()
	_msg_box.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_msg_box.offset_left = -340.0
	_msg_box.offset_right = 340.0
	_msg_box.offset_top = 42.0
	_msg_box.offset_bottom = 150.0
	_msg_box.add_theme_constant_override("separation", 4)
	_msg_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	inst_root.add_child(_msg_box)

	# --- предупреждения
	_warn = _mk_label("", 24, C_RED)
	_warn.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_warn.offset_left = -320.0
	_warn.offset_right = 320.0
	_warn.offset_top = 150.0
	_warn.offset_bottom = 186.0
	_warn.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_warn.add_theme_color_override("font_outline_color", Color(0.0, 0.02, 0.05, 0.9))
	_warn.add_theme_constant_override("outline_size", 8)
	inst_root.add_child(_warn)

	# --- прицел
	_cross = Crosshair.new()
	_cross.set_anchors_preset(Control.PRESET_CENTER)
	_cross.offset_left = -60.0
	_cross.offset_right = 60.0
	_cross.offset_top = -60.0
	_cross.offset_bottom = 60.0
	_cross.mouse_filter = Control.MOUSE_FILTER_IGNORE
	inst_root.add_child(_cross)

	# --- левая панель: скорость, угол атаки, перегрузка
	var lp := PanelContainer.new()
	lp.add_theme_stylebox_override("panel", _panel_style(C_BG, Color(0.35, 0.75, 1.0, 0.25)))
	lp.set_anchors_preset(Control.PRESET_TOP_LEFT)
	lp.offset_left = 16.0
	lp.offset_top = 58.0
	lp.offset_right = 196.0
	lp.offset_bottom = 240.0
	inst_root.add_child(lp)
	var lv := VBoxContainer.new()
	lv.add_theme_constant_override("separation", 3)
	lp.add_child(lv)
	var ias_row := HBoxContainer.new()
	lv.add_child(ias_row)
	ias_row.add_child(_mk_label("IAS", 13, C_DIM))
	_ias = _mk_label("0", 34, Color(0.95, 0.98, 1.0))
	_ias.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_ias.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ias_row.add_child(_ias)
	ias_row.add_child(_mk_label(" уз", 13, C_DIM))
	var aoa_row := HBoxContainer.new()
	lv.add_child(aoa_row)
	aoa_row.add_child(_mk_label("УГОЛ АТАКИ", 12, C_DIM))
	_aoa = _mk_label("0°", 15, Color(0.9, 0.95, 1.0))
	_aoa.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_aoa.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	aoa_row.add_child(_aoa)
	_aoa_bar = _mk_bar(C_AMBER, 7.0)
	lv.add_child(_aoa_bar)
	_g = _mk_label("1.0 G", 15, Color(0.9, 0.95, 1.0))
	lv.add_child(_g)
	_hg = _mk_label("КУРС 000°", 13, C_DIM)
	lv.add_child(_hg)

	# --- правая панель: высота, вертикальная скорость, путевая
	var rp := PanelContainer.new()
	rp.add_theme_stylebox_override("panel", _panel_style(C_BG, Color(0.35, 0.75, 1.0, 0.25)))
	rp.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	rp.offset_left = -196.0
	rp.offset_top = 58.0
	rp.offset_right = -16.0
	rp.offset_bottom = 232.0
	inst_root.add_child(rp)
	var rv := VBoxContainer.new()
	rv.add_theme_constant_override("separation", 3)
	rp.add_child(rv)
	var alt_row := HBoxContainer.new()
	rv.add_child(alt_row)
	alt_row.add_child(_mk_label("ВЫСОТА", 12, C_DIM))
	_alt = _mk_label("0", 32, Color(0.95, 0.98, 1.0))
	_alt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_alt.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	alt_row.add_child(_alt)
	alt_row.add_child(_mk_label(" м", 13, C_DIM))
	_vs = _mk_label("ВС: 0.0 м/с", 14, Color(0.9, 0.95, 1.0))
	rv.add_child(_vs)
	_gs = _mk_label("ПУТЕВАЯ: 0 уз", 14, Color(0.9, 0.95, 1.0))
	rv.add_child(_gs)
	_wind = _mk_label("", 12, C_DIM)
	rv.add_child(_wind)

	# --- нижняя левая панель: конфигурация и погода
	var bp := PanelContainer.new()
	bp.add_theme_stylebox_override("panel", _panel_style(C_BG, Color(0.35, 0.75, 1.0, 0.25)))
	bp.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	bp.offset_left = 16.0
	bp.offset_top = -132.0
	bp.offset_right = 450.0
	bp.offset_bottom = -16.0
	inst_root.add_child(bp)
	var bv := VBoxContainer.new()
	bv.add_theme_constant_override("separation", 4)
	bp.add_child(bv)
	var thr_row := HBoxContainer.new()
	bv.add_child(thr_row)
	thr_row.add_child(_mk_label("ТЯГА", 12, C_DIM))
	_thr_bar = _mk_bar(C_GREEN, 8.0)
	_thr_bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_thr_bar.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	thr_row.add_child(_thr_bar)
	_thr_lbl = _mk_label("28%", 13, Color(0.9, 0.95, 1.0))
	_thr_lbl.custom_minimum_size = Vector2(44.0, 0.0)
	_thr_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	thr_row.add_child(_thr_lbl)
	_cfg = _mk_label("", 12, Color(0.82, 0.9, 1.0))
	_cfg.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	bv.add_child(_cfg)
	_wx = _mk_label("", 12, C_DIM)
	bv.add_child(_wx)

	# --- глиссада и курс
	_gsi = GsIndicator.new()
	_gsi.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_gsi.offset_left = -150.0
	_gsi.offset_right = 150.0
	_gsi.offset_top = -160.0
	_gsi.offset_bottom = -14.0
	_gsi.mouse_filter = Control.MOUSE_FILTER_IGNORE
	inst_root.add_child(_gsi)

	_iflols = IfloLs.new()
	_iflols.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_iflols.offset_left = -96.0
	_iflols.offset_right = -20.0
	_iflols.offset_top = -256.0
	_iflols.offset_bottom = -78.0
	_iflols.mouse_filter = Control.MOUSE_FILTER_IGNORE
	inst_root.add_child(_iflols)

	_build_briefing()
	_build_result()
	_build_pause()
	_build_help()


func _build_briefing() -> void:
	var ov := ColorRect.new()
	ov.color = Color(0.008, 0.025, 0.05, 0.52)
	ov.set_anchors_preset(Control.PRESET_FULL_RECT)
	hud.add_child(ov)
	_briefing = ov

	var cc := CenterContainer.new()
	cc.set_anchors_preset(Control.PRESET_FULL_RECT)
	ov.add_child(cc)

	var shell := PanelContainer.new()
	shell.add_theme_stylebox_override("panel", _panel_style(Color(0.015, 0.035, 0.07, 0.82), Color(0.35, 0.75, 1.0, 0.22)))
	cc.add_child(shell)

	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 9)
	shell.add_child(box)

	var title := _mk_label("AZURA 217 • SEA-LINER", 38, C_CYAN)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_color_override("font_shadow_color", Color(0.2, 0.6, 1.0, 0.35))
	title.add_theme_constant_override("shadow_outline_size", 18)
	box.add_child(title)

	var sub := _mk_label("Палубный истребитель • авианосец CVN-76 • горный аэродром «полоса 26»", 15, C_DIM)
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(sub)

	var gap := Control.new()
	gap.custom_minimum_size = Vector2(0.0, 8.0)
	box.add_child(gap)

	var mrow := HBoxContainer.new()
	mrow.add_theme_constant_override("separation", 10)
	box.add_child(mrow)
	var ml := _mk_label("Миссия", 14, C_DIM)
	ml.custom_minimum_size = Vector2(110.0, 0.0)
	mrow.add_child(ml)
	_mopt = OptionButton.new()
	_mopt.custom_minimum_size = Vector2(470.0, 36.0)
	_mopt.add_theme_font_size_override("font_size", 15)
	for i in MISSION_LIST.size():
		_mopt.add_item(MISSION_LIST[i][1], i)
		_mopt.set_item_metadata(i, MISSION_LIST[i][0])
	mrow.add_child(_mopt)

	var wrow := HBoxContainer.new()
	wrow.add_theme_constant_override("separation", 10)
	box.add_child(wrow)
	var wl := _mk_label("Погода", 14, C_DIM)
	wl.custom_minimum_size = Vector2(110.0, 0.0)
	wrow.add_child(wl)
	_wopt = OptionButton.new()
	_wopt.custom_minimum_size = Vector2(470.0, 36.0)
	_wopt.add_theme_font_size_override("font_size", 15)
	for i in WEATHER_LIST.size():
		_wopt.add_item(WEATHER_LIST[i][1], i)
	wrow.add_child(_wopt)
	_wopt.item_selected.connect(_on_weather_pick)

	var trow := HBoxContainer.new()
	trow.add_theme_constant_override("separation", 10)
	box.add_child(trow)
	var tl := _mk_label("Время суток", 14, C_DIM)
	tl.custom_minimum_size = Vector2(110.0, 0.0)
	trow.add_child(tl)
	_tslider = HSlider.new()
	_tslider.min_value = 0.0
	_tslider.max_value = 24.0
	_tslider.step = 0.25
	_tslider.value = 18.2
	_tslider.custom_minimum_size = Vector2(380.0, 24.0)
	_tslider.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	trow.add_child(_tslider)
	_tval = _mk_label("18:12", 15, Color(0.9, 0.95, 1.0))
	_tval.custom_minimum_size = Vector2(60.0, 0.0)
	trow.add_child(_tval)
	_tslider.value_changed.connect(_on_time_changed)

	var gap2 := Control.new()
	gap2.custom_minimum_size = Vector2(0.0, 6.0)
	box.add_child(gap2)

	var brow := HBoxContainer.new()
	brow.add_theme_constant_override("separation", 12)
	brow.alignment = BoxContainer.ALIGNMENT_CENTER
	box.add_child(brow)
	var start_btn := _mk_button("НАЧАТЬ МИССИЮ", 19)
	start_btn.custom_minimum_size = Vector2(320.0, 50.0)
	start_btn.pressed.connect(_on_start_pressed)
	brow.add_child(start_btn)

	var qrow := HBoxContainer.new()
	qrow.add_theme_constant_override("separation", 12)
	qrow.alignment = BoxContainer.ALIGNMENT_CENTER
	box.add_child(qrow)
	var q1 := _mk_button("Быстрый заход • палуба", 15)
	q1.custom_minimum_size = Vector2(230.0, 40.0)
	q1.pressed.connect(func() -> void: _quick("short"))
	qrow.add_child(q1)
	var q2 := _mk_button("Быстрый заход • горы", 15)
	q2.custom_minimum_size = Vector2(230.0, 40.0)
	q2.pressed.connect(func() -> void: _quick("mountain"))
	qrow.add_child(q2)

	var gap3 := Control.new()
	gap3.custom_minimum_size = Vector2(0.0, 6.0)
	box.add_child(gap3)

	_rec_lbl = _mk_label("", 13, C_AMBER)
	_rec_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_rec_lbl)

	var hint := _mk_label("F1 — управление   •   R — перезапуск захода   •   C — камера   •   1–8 — погода", 12, C_DIM)
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(hint)


func _on_weather_pick(idx: int) -> void:
	var key: String = WEATHER_LIST[idx][0]
	var preset: Dictionary = GameWorld.WEATHER_PRESETS.get(key, {})
	if preset.has("hour"):
		_tslider.set_value_no_signal(float(preset["hour"]))
		_tval.text = _clock(float(preset["hour"]))


func _on_time_changed(v: float) -> void:
	_tval.text = _clock(v)


func _on_start_pressed() -> void:
	var idx: int = _mopt.get_selected()
	var id := "carrier-long"
	if idx >= 0 and idx < MISSION_LIST.size():
		id = MISSION_LIST[idx][0]
	_start_mission(id)


func _build_result() -> void:
	var ov := ColorRect.new()
	ov.color = Color(0.008, 0.02, 0.045, 0.78)
	ov.set_anchors_preset(Control.PRESET_FULL_RECT)
	ov.visible = false
	hud.add_child(ov)
	_result = ov

	var cc := CenterContainer.new()
	cc.set_anchors_preset(Control.PRESET_FULL_RECT)
	ov.add_child(cc)

	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", _panel_style(Color(0.02, 0.05, 0.09, 0.94), Color(0.35, 0.75, 1.0, 0.35)))
	cc.add_child(panel)

	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 6)
	box.custom_minimum_size = Vector2(560.0, 0.0)
	panel.add_child(box)

	_res_title = _mk_label("ПОСАДКА ЗАВЕРШЕНА", 26, C_GREEN)
	_res_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_res_title)

	_res_grade = _mk_label("ОТЛИЧНО", 52, C_GREEN)
	_res_grade.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_res_grade.add_theme_color_override("font_shadow_color", Color(0.4, 1.0, 0.6, 0.25))
	_res_grade.add_theme_constant_override("shadow_outline_size", 16)
	box.add_child(_res_grade)

	_res_score = _mk_label("Оценка: 0 / 100", 22, Color(0.92, 0.96, 1.0))
	_res_score.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_res_score)

	_res_new = _mk_label("★ НОВЫЙ РЕКОРД ★", 18, C_AMBER)
	_res_new.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_res_new.visible = false
	box.add_child(_res_new)

	_res_lso = _mk_label("", 16, C_CYAN)
	_res_lso.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_res_lso.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_res_lso.custom_minimum_size = Vector2(520.0, 0.0)
	box.add_child(_res_lso)

	var gap := Control.new()
	gap.custom_minimum_size = Vector2(0.0, 6.0)
	box.add_child(gap)

	_res_stats = _mk_label("", 15, Color(0.85, 0.92, 1.0))
	_res_stats.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_res_stats)

	var gap2 := Control.new()
	gap2.custom_minimum_size = Vector2(0.0, 8.0)
	box.add_child(gap2)

	var brow := HBoxContainer.new()
	brow.alignment = BoxContainer.ALIGNMENT_CENTER
	brow.add_theme_constant_override("separation", 14)
	box.add_child(brow)
	var rb := _mk_button("ПОВТОРИТЬ ЗАХОД  (R)", 17)
	rb.custom_minimum_size = Vector2(250.0, 46.0)
	rb.pressed.connect(_retry)
	brow.add_child(rb)
	var mb := _mk_button("В МЕНЮ  (M)", 17)
	mb.custom_minimum_size = Vector2(220.0, 46.0)
	mb.pressed.connect(_show_briefing)
	brow.add_child(mb)

	var hint := _mk_label("C — сменить камеру", 12, C_DIM)
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(hint)


func _build_pause() -> void:
	var ov := ColorRect.new()
	ov.color = Color(0.008, 0.02, 0.045, 0.55)
	ov.set_anchors_preset(Control.PRESET_FULL_RECT)
	ov.visible = false
	ov.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.add_child(ov)
	_pause_ov = ov

	var cc := CenterContainer.new()
	cc.set_anchors_preset(Control.PRESET_FULL_RECT)
	cc.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ov.add_child(cc)

	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 10)
	cc.add_child(box)

	var t := _mk_label("ПАУЗА", 44, C_CYAN)
	t.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(t)
	var s := _mk_label("Esc / P — продолжить полёт   •   M — в меню   •   R — перезапуск захода", 15, C_DIM)
	s.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(s)


func _build_help() -> void:
	var ov := ColorRect.new()
	ov.color = Color(0.008, 0.02, 0.045, 0.72)
	ov.set_anchors_preset(Control.PRESET_FULL_RECT)
	ov.visible = false
	ov.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.add_child(ov)
	_help_ov = ov

	var cc := CenterContainer.new()
	cc.set_anchors_preset(Control.PRESET_FULL_RECT)
	cc.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ov.add_child(cc)

	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", _panel_style(Color(0.02, 0.05, 0.09, 0.94), Color(0.35, 0.75, 1.0, 0.35)))
	cc.add_child(panel)

	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 4)
	panel.add_child(box)

	var t := _mk_label("УПРАВЛЕНИЕ", 24, C_CYAN)
	t.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(t)

	var text := "W / S  или  ↑ / ↓  —  тангаж (взять / опустить нос)\nA / D  или  ← / →  —  крен\nQ / E  —  руль направления\nShift / Ctrl  —  тяга (больше / меньше)\nT  —  автотяга (доводит угол атаки до глиссады)\nSpace  —  тормоза (пробег по палубе или полосе)\nG  —  шасси        F  —  закрылки        H  —  посадочный крюк\nB  —  воздушный щиток\nC  —  камера (хвост / кабина / башня)\n1–8  —  погода        [ / ]  —  время суток\nR  —  перезапуск захода        P / Esc  —  пауза\nM  —  меню        F1  —  эта справка"
	var l := _mk_label(text, 15, Color(0.88, 0.94, 1.0))
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(l)

	var hint := _mk_label("F1 — закрыть", 12, C_DIM)
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(hint)


func _approach_ref() -> Dictionary:
	var mountain := ac.mission_mode == "mountain" or (ac.mission_id == "" and ac.flight_mode == "mountain")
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
	var to_aim: Vector3 = ac.global_position - aim
	var along := to_aim.dot(fwd)
	var lat := to_aim.dot(right)
	var hd2 := maxf(Vector2(to_aim.x, to_aim.z).length(), 1.0)
	var gs_err := rad_to_deg(atan2(to_aim.y, hd2)) - 3.5
	return {"aim": aim, "fwd": fwd, "right": right, "along": along, "lat": lat, "gs_err": gs_err, "dist": to_aim.length()}


func _update_hud() -> void:
	# --- приборы
	_ias.text = "%d" % roundi(ac.ias)
	_aoa.text = "%.0f°" % rad_to_deg(ac.aoa)
	_aoa_bar.value = clampf(ac.aoa / 0.35, 0.0, 1.0)
	_aoa_bar.add_theme_stylebox_override("fill", _bar_fill(C_RED if ac.stall else (C_AMBER if ac.aoa > 0.16 else C_GREEN)))
	_g.text = "%.1f G" % ac.g_sm
	var fwd: Vector3 = -ac.global_transform.basis.z
	_hg.text = "КУРС %03.0f°" % U.dir_hdg(fwd)

	_alt.text = "%d" % roundi(ac.rad_alt)
	_vs.text = "ВС: %+.1f м/с" % ac.vs
	_gs.text = "ПУТЕВАЯ: %d уз" % roundi(ac.gs)
	_wind.text = "Ветер: встречный %d уз, боковой %d уз" % [roundi(ac.headwind * U.KT), roundi(ac.crosswind * U.KT)]

	_thr_bar.value = clampf(ac.throttle, 0.0, 1.0)
	_thr_lbl.text = "%d%%" % roundi(ac.throttle * 100.0)

	var gear_t := "ВЫПУЩЕНО" if ac.gear else "УБРАНО"
	var hook_t := "ВЫПУЩЕН" if ac.hook else "УБРАН"
	var brk_t := " ВЫПУЩЕН" if ac.spd_brk else ""
	_cfg.text = "ШАССИ: %s   •   ЗАКРЫЛКИ: %d   •   КРЮК: %s%s" % [gear_t, ac.flaps, hook_t, ("   •   ЩИТОК:" + brk_t) if ac.spd_brk else ""]

	var rest := ""
	if ac.at:
		rest = "   •   АВТОТЯГА: ВКЛ"
	if ac.brakes:
		rest += "   •   ТОРМОЗА"
	_wx.text = "%s   •   %s%s" % [_weather_title(world.weather_name), _clock(world.hour), rest]

	# --- глиссада / курс
	var ref := _approach_ref()
	var gs_err: float = ref["gs_err"]
	var lat: float = ref["lat"]
	_gsi.gs_err = gs_err
	_gsi.lat = lat
	_gsi.has_target = true
	_gsi.queue_redraw()
	_iflols.gs_err = gs_err
	_iflols.queue_redraw()

	# --- фаза
	var phase := "ПОЛЁТ"
	if ac.crashed:
		phase = "КАТАСТРОФА"
	elif ac.finished:
		phase = "ПОСАДКА ЗАВЕРШЕНА"
	elif ac.trapped:
		phase = "ЗАЦЕПЛЕН ЗА ТРОС №%d" % (ac.trap_wire + 1)
	elif ac.on_deck:
		phase = "ПРОБЕГ ПО ПОЛОСЕ" if ac.deck_kind == "runway" else "ПРОБЕГ ПО ПАЛУБЕ"
	elif ac.mission_id != "" and ac.mission_captured:
		phase = "ГЛИССАДА ЗАХВАЧЕНА • ПРОДОЛЖАЙТЕ ЗАХОД"
	elif ac.mission_id != "":
		phase = "ПЕРЕХВАТ ГЛИССАДЫ • ДО ТОЧКИ %.1f КМ" % (maxf(float(ref["dist"]), 0.0) / 1000.0)
	elif ac.gear and ac.rad_alt < 600.0:
		phase = "ЗАХОД НА ПОСАДКУ"
	_phase.text = phase
	_phase.add_theme_color_override("font_color", C_RED if ac.crashed else (C_GREEN if (ac.success or ac.trapped or ac.finished) else C_AMBER))

	# --- миссия
	var mname := ac.mission_name if ac.mission_name != "" else "Свободный заход"
	var endp := "Горный аэродром 26" if (ac.mission_mode == "mountain" or (ac.mission_id == "" and ac.flight_mode == "mountain")) else "Авианосец CVN-76"
	_mission_lbl.text = "МИССИЯ: %s   •   %s   •   курс %.0f°" % [mname, endp, ac.course]

	# --- предупреждения
	var warn := ""
	if ac.stall:
		warn = "СРЫВ ПОТОКА!"
	elif ac.overspeed:
		warn = "ПРЕВЫШЕНИЕ СКОРОСТИ!"
	elif absf(ac.bank_deg) > 45.0:
		warn = "КРЕН %d°" % roundi(absf(ac.bank_deg))
	_warn.text = warn
	_warn.visible = warn != ""
	_warn.modulate.a = 0.55 + 0.45 * absf(sin(_orbit_t * 9.0))


# ------------------------------------------------------------------ отрисовка

class Crosshair extends Control:
	func _draw() -> void:
		var col := Color(0.6, 1.0, 0.8, 0.85)
		var c := size * 0.5
		draw_arc(c, 20.0, 0.0, TAU, 40, col, 1.6, true)
		draw_line(c + Vector2(26, 0), c + Vector2(38, 0), col, 1.6)
		draw_line(c + Vector2(-26, 0), c + Vector2(-38, 0), col, 1.6)
		draw_line(c + Vector2(0, 26), c + Vector2(0, 34), col, 1.6)
		draw_line(c + Vector2(0, -26), c + Vector2(0, -34), col, 1.6)
		draw_circle(c, 2.2, col)


class GsIndicator extends Control:
	var gs_err := 0.0
	var lat := 0.0
	var has_target := false

	func _zone(v: float) -> Color:
		if v < 0.35:
			return Color(0.4, 1.0, 0.55)
		if v < 0.72:
			return Color(1.0, 0.8, 0.3)
		return Color(1.0, 0.4, 0.3)

	func _draw() -> void:
		if not has_target:
			return
		var f := ThemeDB.fallback_font
		var cx := size.x * 0.5
		var top := 10.0
		var bot := 92.0
		var mid := (top + bot) * 0.5
		# глиссада (вертикальная шкала)
		draw_line(Vector2(cx - 60, top), Vector2(cx - 60, bot), Color(1, 1, 1, 0.22), 2.0)
		draw_line(Vector2(cx - 70, mid), Vector2(cx - 50, mid), Color(1, 1, 1, 0.55), 2.0)
		draw_line(Vector2(cx - 66, top + 10), Vector2(cx - 54, top + 10), Color(0.4, 1.0, 0.55, 0.6), 2.0)
		draw_line(Vector2(cx - 66, bot - 10), Vector2(cx - 54, bot - 10), Color(0.4, 1.0, 0.55, 0.6), 2.0)
		var gy := mid - clampf(gs_err / 1.2, -1.0, 1.0) * (mid - top - 8.0)
		draw_circle(Vector2(cx - 60, gy), 6.0, _zone(absf(gs_err)))
		# по центру (горизонтальная шкала)
		var ly := size.y - 22.0
		draw_line(Vector2(cx - 84, ly), Vector2(cx + 84, ly), Color(1, 1, 1, 0.22), 2.0)
		draw_line(Vector2(cx, ly - 10), Vector2(cx, ly + 10), Color(1, 1, 1, 0.55), 2.0)
		var lx := cx + clampf(lat / 45.0, -1.0, 1.0) * 80.0
		draw_circle(Vector2(lx, ly), 6.0, _zone(absf(lat) / 45.0))
		if f:
			draw_string(f, Vector2(cx - 44, top + 8), "ГЛИССАДА", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color(1, 1, 1, 0.5))
			draw_string(f, Vector2(cx + 92, ly + 4), "ОСЬ", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color(1, 1, 1, 0.5))
			var hint := "ВЫШЕ" if gs_err > 0.25 else ("НИЖЕ" if gs_err < -0.25 else "НА ГЛИССАДЕ")
			var hcol := Color(0.4, 1.0, 0.55, 0.85) if absf(gs_err) <= 0.25 else Color(1.0, 0.75, 0.4, 0.85)
			draw_string(f, Vector2(cx, top - 2), hint, HORIZONTAL_ALIGNMENT_CENTER, 0, 11, hcol)


class IfloLs extends Control:
	var gs_err := 0.0
	const COLS := [
		Color(0.3, 1.0, 0.5),
		Color(0.3, 1.0, 0.5),
		Color(1.0, 0.8, 0.25),
		Color(0.3, 1.0, 0.5),
		Color(1.0, 0.35, 0.25),
	]

	func _draw() -> void:
		var cx := size.x * 0.5
		var idx := 2 - clampi(roundi(gs_err / 0.45), -2, 2)
		for i in 5:
			var y := 16.0 + i * 42.0
			var on := i == idx
			var c: Color = COLS[i]
			if on:
				draw_circle(Vector2(cx, y), 21.0, Color(c.r, c.g, c.b, 0.22))
				draw_circle(Vector2(cx, y), 13.0, Color(c.r, c.g, c.b, 1.0))
				draw_arc(Vector2(cx, y), 15.5, 0.0, TAU, 28, Color(1, 1, 1, 0.85), 2.0, true)
			else:
				draw_circle(Vector2(cx, y), 12.0, Color(c.r, c.g, c.b, 0.16))
		var f := ThemeDB.fallback_font
		if f:
			draw_string(f, Vector2(0, 16.0 + 5 * 42.0 + 4.0), "IFLOLS", HORIZONTAL_ALIGNMENT_CENTER, size.x, 11, Color(1, 1, 1, 0.45))
