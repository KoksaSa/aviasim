extends RefCounted
## Общие математические помощники игры.

const G := 9.81
const RHO0 := 1.225
const KT := 1.943844          # м/с -> узлы
const FT := 3.280840          # м -> футы
const DEG := PI / 180.0

## Направление по курсу (компас): 0° = север = -Z, 90° = восток = +X.
static func hdg_dir(deg: float) -> Vector3:
	var r := deg * DEG
	return Vector3(sin(r), 0.0, -cos(r))

static func dir_hdg(d: Vector3) -> float:
	return fposmod(rad_to_deg(atan2(d.x, -d.z)), 360.0)

static func wrap180(a: float) -> float:
	return fposmod(a + 180.0, 360.0) - 180.0

static func rng(a: float, b: float) -> float:
	return a + randf() * (b - a)

## Поворот вокруг вертикали так, чтобы локальная ось -Z смотрела на курс.
static func yaw_for_course(course_deg: float) -> float:
	return -course_deg * DEG
