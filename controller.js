/* AZURA 217 — телефонный пульт.
   Отдельная страница: MQTT-брокер, калибровка deviceorientation и отправка наклона в игру. */

const BROKER = 'wss://broker.hivemq.com:8884/mqtt';
const MQTT_ESM = 'https://unpkg.com/mqtt@5.10.1/dist/mqtt.esm.js';
const ROOM_RE = /^[A-Z0-9]{6}$/;
const CAL_MS = 1500;
const TUNE_MS = 8000;
const SENSOR_WAIT_MS = 4000;
const PHONE_SEND_GATE_MS = 32; // ~30 Hz; the game extrapolates the remaining latency
const HEARTBEAT_MS = 1000;
const DEAD_MIN = 0.35;
const DEAD_MAX = 2;
const DEAD_FRACTION = 0.02;
const MIN_ENDPOINT = 2;
const MAX_ENDPOINT = 100;
/* Axis limits are magnitudes from neutral. pitch.neg = shaft away, pitch.pos = shaft toward the pilot;
   roll.neg = left, roll.pos = right. sign flips the raw phone axis if the mount is reversed. */
const PITCH_DEFAULT = {sign: 1, neg: 10, pos: 10};
const ROLL_DEFAULT = {sign: 1, neg: 70, pos: 70};
const PITCH_AXIS_KEY = 'azura217.controller.pitchAxis.v3';
const ROLL_AXIS_KEY = 'azura217.controller.rollAxis.v3';
const PITCH_LEGACY_KEY = 'azura217.controller.pitchRange.v1';
const ROLL_LEGACY_KEY = 'azura217.controller.rollRange.v1';

/* Four extreme stick positions. Each stage is captured separately so the response can be asymmetric. */
const ENDPOINT_STAGES = {
  pitchPush: {axis: 'pitch', title: 'Тангаж:<br><b>от себя</b>', lead: 'Доведи штурвал до упора от себя и удерживай до конца отсчёта. На шаг 8 секунд.'},
  pitchPull: {axis: 'pitch', title: 'Тангаж:<br><b>на себя</b>', lead: 'Доведи штурвал до упора на себя и удерживай до конца отсчёта. На шаг 8 секунд.'},
  rollLeft: {axis: 'roll', title: 'Крен:<br><b>влево</b>', lead: 'Доведи штурвал до упора влево и удерживай до конца отсчёта. На шаг 8 секунд.'},
  rollRight: {axis: 'roll', title: 'Крен:<br><b>вправо</b>', lead: 'Доведи штурвал до упора вправо и удерживай до конца отсчёта. На шаг 8 секунд.'},
};
const ENDPOINT_ORDER = ['pitchPush', 'pitchPull', 'rollLeft', 'rollRight'];

const PATTERNS = {
  hit: [80],
  damage: [40, 30, 40, 30, 80],
  warning: [200, 100, 200],
  stall: [30, 50, 30, 50, 30],
  engineOff: [500],
  success: [100, 50, 100],
  end: [300, 200, 500],
};

const $ = id => document.getElementById(id);
const el = {
  net: $('net'), netText: $('netText'),
  screens: {connect: $('scrConnect'), calibrate: $('scrCalibrate'), tune: $('scrTune'), ready: $('scrReady'), ended: $('scrEnded'), error: $('scrError')},
  roomCode: $('roomCode'), errorText: $('errorText'),
  btnConnect: $('btnConnect'), connectError: $('connectError'),
  calDial: $('calDial'), calCount: $('calCount'), calLead: $('calLead'), calError: $('calError'),
  btnCalRepeat: $('btnCalRepeat'), btnCalCancel: $('btnCalCancel'),
  tuneDial: $('tuneDial'), tuneCount: $('tuneCount'), tuneTitle: $('tuneTitle'), tuneLead: $('tuneLead'),
  tuneStep: $('tuneStep'), tuneValue: $('tuneValue'), tuneError: $('tuneError'),
  btnTuneRepeat: $('btnTuneRepeat'), btnTuneSkip: $('btnTuneSkip'),
  linkBadge: $('linkBadge'), linkText: $('linkText'),
  pitchFill: $('pitchFill'), pitchVal: $('pitchVal'), rollFill: $('rollFill'), rollVal: $('rollVal'),
  btnRecal: $('btnRecal'), btnSens: $('btnSens'), btnStop: $('btnStop'), sensInfo: $('sensInfo'),
  endMark: $('endMark'), endTitle: $('endTitle'), endText: $('endText'), btnAgain: $('btnAgain'),
};

const params = new URLSearchParams(location.hash.slice(1));
const room = (params.get('room') || '').trim().toUpperCase();
const roomOk = ROOM_RE.test(room);
const topic = 'game/' + room;

let state = 'idle'; // idle | connecting | calibrating | ready | ended
let endedByGame = false;
let sourceConnected = false;
let client = null;
let clientSeq = 0;
let connectTimer = 0;
let libPromise = null;

let orientationAttached = false;
let calTimer = 0;
let sensorTimer = 0;
let calStage = 'zero';
let calStart = 0;
let calSamples = 0;
let calSumSinB = 0, calSumCosB = 0, calSumSinG = 0, calSumCosG = 0;
let tuneStart = 0, tuneSamples = 0, tuneExtreme = 0;
let endpointTemp = {pitchPush: null, pitchPull: null, rollLeft: null, rollRight: null};
let beta0 = 0, gamma0 = 0;
let pitchAxis = {...PITCH_DEFAULT}, rollAxis = {...ROLL_DEFAULT};
let autoTunePending = true;
let smoothPitch = 0, smoothRoll = 0;
let heartbeatTimer = 0;

let sendTimer = 0;
let lastSend = 0;
let decoder = null;

function showScreen(name) {
  for (const [key, node] of Object.entries(el.screens)) node.hidden = key !== name;
}

function setNet(kind, text) {
  el.net.className = 'net' + (kind ? ' ' + kind : '');
  el.netText.textContent = text;
}

function showConnectError(text) {
  el.connectError.textContent = text;
  el.connectError.hidden = false;
}

function hideConnectError() {
  el.connectError.hidden = true;
  el.connectError.textContent = '';
}

function showCalError(text) {
  el.calError.textContent = text;
  el.calError.hidden = false;
  el.btnCalRepeat.hidden = false;
}

function hideCalError() {
  el.calError.hidden = true;
  el.calError.textContent = '';
  el.btnCalRepeat.hidden = true;
}

function showTuneError(text) {
  el.tuneError.textContent = text;
  el.tuneError.hidden = false;
  el.btnTuneRepeat.hidden = false;
}

function hideTuneError() {
  el.tuneError.hidden = true;
  el.tuneError.textContent = '';
  el.btnTuneRepeat.hidden = true;
}

function validAxisSetting(axis) {
  return !!axis
    && (axis.sign === 1 || axis.sign === -1)
    && Number.isFinite(axis.neg) && Number.isFinite(axis.pos)
    && axis.neg >= MIN_ENDPOINT && axis.pos >= MIN_ENDPOINT
    && axis.neg <= MAX_ENDPOINT && axis.pos <= MAX_ENDPOINT;
}

function loadAxisSetting(key, fallback, legacyKey) {
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (validAxisSetting(parsed)) return {value: {sign: parsed.sign, neg: parsed.neg, pos: parsed.pos}, stored: true};
    }
  } catch (err) { /* storage may be unavailable */ }
  try {
    const legacy = Number(localStorage.getItem(legacyKey));
    if (Number.isFinite(legacy) && legacy >= MIN_ENDPOINT && legacy <= MAX_ENDPOINT) {
      return {value: {sign: 1, neg: legacy, pos: legacy}, stored: false};
    }
  } catch (err) { /* old format is optional */ }
  return {value: {...fallback}, stored: false};
}

const storedPitchAxis = loadAxisSetting(PITCH_AXIS_KEY, PITCH_DEFAULT, PITCH_LEGACY_KEY);
const storedRollAxis = loadAxisSetting(ROLL_AXIS_KEY, ROLL_DEFAULT, ROLL_LEGACY_KEY);
pitchAxis = storedPitchAxis.value;
rollAxis = storedRollAxis.value;
autoTunePending = !(storedPitchAxis.stored && storedRollAxis.stored);

function saveAxisSettings() {
  try {
    localStorage.setItem(PITCH_AXIS_KEY, JSON.stringify(pitchAxis));
    localStorage.setItem(ROLL_AXIS_KEY, JSON.stringify(rollAxis));
  } catch (err) { /* storage may be unavailable */ }
}

function updateAxisInfo() {
  if (!el.sensInfo) return;
  el.sensInfo.textContent = 'Ход: тангаж −' + Math.round(pitchAxis.neg) + '°/+' + Math.round(pitchAxis.pos)
    + '° • крен −' + Math.round(rollAxis.neg) + '°/+' + Math.round(rollAxis.pos) + '°';
}

function sensorProblem() {
  if (!window.isSecureContext) return 'Страница должна быть открыта по HTTPS — иначе браузер не даёт доступ к датчику наклона.';
  if (typeof window.DeviceOrientationEvent === 'undefined') return 'Этот браузер не поддерживает датчик ориентации. Откройте пульт в Android Chrome.';
  return '';
}

function setBadge(online) {
  el.linkBadge.className = 'badge' + (online ? '' : ' off');
  el.linkText.textContent = online ? 'Связь есть' : 'Связь потеряна — переподключение';
}

function refreshNetworkUi() {
  if (state === 'ended') {
    setNet('', 'СЕССИЯ ЗАВЕРШЕНА');
    return;
  }
  if (sourceConnected) setNet('ok', 'СВЯЗЬ ЕСТЬ');
  else if (state === 'connecting' || state === 'calibrating' || state === 'ready') setNet('wait', 'ПЕРЕПОДКЛЮЧЕНИЕ');
  else setNet('', 'НЕТ СВЯЗИ');
  if (state === 'ready') setBadge(sourceConnected);
}

function loadMqtt() {
  if (!libPromise) {
    libPromise = import(MQTT_ESM).then(mod => {
      /* mqtt@5.10.1 exposes only a default object; newer builds export connect as a named binding. */
      const lib = mod && mod.connect ? mod : mod && mod.default;
      if (!lib || typeof lib.connect !== 'function') throw new Error('MQTT.js: connect() недоступен');
      return lib;
    }).catch(err => {
      libPromise = null;
      throw err;
    });
  }
  return libPromise;
}

function publish(message) {
  if (!client || !client.connected) return false;
  try {
    client.publish(topic, JSON.stringify(message), {qos: 0}, () => {});
    return true;
  } catch (err) {
    return false;
  }
}

function isCurrent(seq) {
  return seq === clientSeq && client !== null;
}

function endLocalClient(notifyPhone) {
  const c = client;
  client = null;
  clientSeq++;
  sourceConnected = false;
  clearTimeout(connectTimer);
  connectTimer = 0;
  if (!c) return;
  if (notifyPhone) {
    try {
      if (c.connected) c.publish(topic, JSON.stringify({type: 'bye'}), {qos: 0});
    } catch (err) { /* closing anyway */ }
  }
  if (notifyPhone) setTimeout(() => { try { c.end(true); } catch (err) { /* already closed */ } }, 160);
  else { try { c.end(true); } catch (err) { /* already closed */ } }
}

function stopHeartbeat() {
  clearInterval(heartbeatTimer);
  heartbeatTimer = 0;
}

/* hello-ack doubles as a keepalive while the phone is in calibration/tuning. */
function startHeartbeat() {
  if (heartbeatTimer) return;
  heartbeatTimer = setInterval(() => {
    if (state !== 'calibrating' || document.hidden || !client || !client.connected) return;
    publish({type: 'hello-ack'});
  }, HEARTBEAT_MS);
}

function stopStageTimers() {
  clearInterval(calTimer);
  calTimer = 0;
  clearTimeout(sensorTimer);
  sensorTimer = 0;
}

function stopLocalTimers() {
  stopStageTimers();
  clearInterval(sendTimer);
  sendTimer = 0;
  lastSend = 0;
  stopHeartbeat();
}

function removeOrientation() {
  if (!orientationAttached) return;
  window.removeEventListener('deviceorientation', onOrientation, false);
  orientationAttached = false;
}

function attachOrientation() {
  if (orientationAttached) return;
  window.addEventListener('deviceorientation', onOrientation, false);
  orientationAttached = true;
}

function angleDelta(value, zero) {
  return ((value - zero + 540) % 360) - 180;
}

function axisDead(axis) {
  return Math.max(DEAD_MIN, Math.min(DEAD_MAX, (axis.neg + axis.pos) * DEAD_FRACTION));
}

/* The dead zone scales with travel: a ±10° pitch shaft must not lose 20% of its range. */
function normalizeAxis(delta, axis) {
  const dead = axisDead(axis);
  if (Math.abs(delta) < dead) return 0;
  if (delta > 0) return Math.min(1, (delta - dead) / Math.max(0.1, axis.pos - dead));
  return -Math.min(1, (-delta - dead) / Math.max(0.1, axis.neg - dead));
}

function updateAxes(pitch, roll) {
  for (const [fill, out, value] of [[el.pitchFill, el.pitchVal, pitch], [el.rollFill, el.rollVal, roll]]) {
    const v = Math.max(-1, Math.min(1, value));
    const width = Math.abs(v) * 50;
    fill.style.width = width + '%';
    fill.style.left = (v < 0 ? 50 - width : 50) + '%';
    out.textContent = (v >= 0 ? '+' : '') + v.toFixed(2);
  }
}

/* Orientation is used as the "up" vector in the phone's own frame. Unlike the raw beta/gamma angles it has
   no gimbal lock when the phone stands upright on a yoke. */
const HUB_KEY = 'azura217.controller.hub.v1';
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const DEG = 180 / Math.PI;
function upVector(beta, gamma) {
  const b = beta / DEG, g = gamma / DEG;
  return [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];
}
/* hub = axis the wheel turns around, in phone coordinates; learned from the full left and right positions */
let hub = [0, 0, 1], u0 = [0, 1, 0], zeroSum = [0, 0, 0];
try { const h = JSON.parse(localStorage.getItem(HUB_KEY)); if (Array.isArray(h) && h.length === 3) hub = unit(h); } catch (err) { /* default */ }
/* pitch: change of the angle between "up" and the hub axis; it does not change when the wheel is turned */
const pitchAngle = u => (Math.asin(Math.max(-1, Math.min(1, dot(u, hub)))) - Math.asin(Math.max(-1, Math.min(1, dot(u0, hub))))) * DEG;
/* roll: rotation around the hub axis */
function rollAngle(u) {
  const a = unit(sub3(u0, hub.map(x => x * dot(u0, hub)))), b = unit(sub3(u, hub.map(x => x * dot(u, hub))));
  return Math.atan2(dot(cross(a, b), hub), dot(a, b)) * DEG;
}
let tuneVec = null;

function onOrientation(event) {
  if (event.beta === null || event.gamma === null) return;
  const beta = Number(event.beta);
  const gamma = Number(event.gamma);
  if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return;
  const u = upVector(beta, gamma);
  if (state === 'calibrating') {
    const now = performance.now();
    if (calStage === 'zero') {
      if (!calStart) {
        calStart = now;
        calSamples = 0;
        zeroSum = [0, 0, 0];
        hideCalError();
        el.calLead.textContent = 'Поставьте штурвал в нейтраль и не двигайте 1,5 секунды.';
        clearTimeout(sensorTimer);
        sensorTimer = 0;
      }
      calSamples++;
      zeroSum = [zeroSum[0] + u[0], zeroSum[1] + u[1], zeroSum[2] + u[2]];
      return;
    }
    if (!tuneStart) {
      tuneStart = now;
      tuneSamples = 0;
      tuneExtreme = 0;
      tuneVec = u;
      hideTuneError();
      clearTimeout(sensorTimer);
      sensorTimer = 0;
    }
    const value = Math.acos(Math.max(-1, Math.min(1, dot(u, u0)))) * DEG;
    if (value > tuneExtreme) { tuneExtreme = value; tuneVec = u; }
    tuneSamples++;
    return;
  }
  if (state !== 'ready') return;
  const pitch = normalizeAxis(pitchAxis.sign * pitchAngle(u), pitchAxis);
  const roll = normalizeAxis(rollAxis.sign * rollAngle(u), rollAxis);
  /* smooth hand tremor strongly, follow real movements quickly */
  smoothPitch += (pitch - smoothPitch) * Math.min(0.85, 0.2 + Math.abs(pitch - smoothPitch) * 3);
  smoothRoll += (roll - smoothRoll) * Math.min(0.85, 0.2 + Math.abs(roll - smoothRoll) * 3);
  updateAxes(smoothPitch, smoothRoll);
}

function updateStageUi() {
  if (state !== 'calibrating') return;
  if (calStage === 'zero') {
    if (!calStart) {
      el.calDial.style.setProperty('--p', 0);
      el.calCount.textContent = '…';
      el.calLead.textContent = 'Ищем датчик наклона…';
      return;
    }
    const elapsed = performance.now() - calStart;
    const progress = Math.min(1, elapsed / CAL_MS);
    el.calDial.style.setProperty('--p', (progress * 100).toFixed(1));
    el.calCount.textContent = Math.max(0, (CAL_MS - elapsed) / 1000).toFixed(1);
    if (progress >= 1) finishZeroCalibration();
    return;
  }
  if (!tuneStart) {
    el.tuneDial.style.setProperty('--p', 0);
    el.tuneCount.textContent = '…';
    return;
  }
  const elapsed = performance.now() - tuneStart;
  const progress = Math.min(1, elapsed / TUNE_MS);
  el.tuneDial.style.setProperty('--p', (progress * 100).toFixed(1));
  el.tuneCount.textContent = Math.max(0, (TUNE_MS - elapsed) / 1000).toFixed(1);
  el.tuneValue.textContent = 'Отклонение от центра: ' + Math.abs(Math.round(tuneExtreme)) + '°';
  if (progress >= 1) finishTuneStage();
}

function finishZeroCalibration() {
  if (state !== 'calibrating' || calStage !== 'zero' || !calSamples) return;
  stopStageTimers();
  u0 = unit(zeroSum);
  smoothPitch = 0;
  smoothRoll = 0;
  updateAxes(0, 0);
  if (autoTunePending) {
    startEndpointCalibration();
    return;
  }
  finishReady();
}

function finishTuneStage() {
  if (state !== 'calibrating' || calStage === 'zero') return;
  stopStageTimers();
  const stage = ENDPOINT_STAGES[calStage];
  if (!stage) return;
  if (!tuneSamples || Math.abs(tuneExtreme) < MIN_ENDPOINT) {
    showTuneError('Ход не зафиксирован. Доведи штурвал до упора и удерживай до конца отсчёта, затем нажми «Повторить».');
    return;
  }
  if (Math.abs(tuneExtreme) > MAX_ENDPOINT) {
    showTuneError('Слишком большой наклон для крайнего положения. Проверь закрепление телефона и повтори замер.');
    return;
  }
  const opposite = other => other && dot(sub3(tuneVec, u0), sub3(other, u0)) < 0;
  if (calStage === 'pitchPull' && !opposite(endpointTemp.pitchPush)) {
    showTuneError('Направления тангажа не различаются. Повтори замер «на себя».');
    return;
  }
  if (calStage === 'rollRight' && !opposite(endpointTemp.rollLeft)) {
    showTuneError('Направления крена не различаются. Повтори замер «вправо».');
    return;
  }
  endpointTemp[calStage] = tuneVec;
  const index = ENDPOINT_ORDER.indexOf(calStage);
  if (index < ENDPOINT_ORDER.length - 1) {
    enterStage(ENDPOINT_ORDER[index + 1]);
    return;
  }
  const {pitchPull, pitchPush, rollLeft, rollRight} = endpointTemp;
  const axis = cross(sub3(rollLeft, u0), sub3(rollRight, u0));
  hub = Math.hypot(...axis) > 0.02 ? unit(axis) : [0, 0, 1];
  if (hub[2] < 0) hub = hub.map(x => -x);
  const left = rollAngle(rollLeft), right = rollAngle(rollRight), pull = pitchAngle(pitchPull), push = pitchAngle(pitchPush);
  if (Math.abs(pull) < 2 || Math.abs(push) < 2 || Math.abs(left) < 10 || Math.abs(right) < 10) {
    showTuneError('Ход слишком мал. Начни настройку заново и доводи штурвал до упоров.');
    return;
  }
  pitchAxis = {sign: Math.sign(pull), neg: Math.abs(push), pos: Math.abs(pull)};
  rollAxis = {sign: Math.sign(right), neg: Math.abs(left), pos: Math.abs(right)};
  try { localStorage.setItem(HUB_KEY, JSON.stringify(hub)); } catch (err) { /* optional */ }
  saveAxisSettings();
  finishReady();
}

function finishReady() {
  stopStageTimers();
  stopHeartbeat();
  autoTunePending = false;
  state = 'ready';
  smoothPitch = 0;
  smoothRoll = 0;
  updateAxes(0, 0);
  el.endMark.classList.remove('bye');
  showScreen('ready');
  refreshNetworkUi();
  setBadge(sourceConnected);
  updateAxisInfo();
  publish({type: 'ready'});
  startSending();
}

function armSensorTimeout() {
  clearTimeout(sensorTimer);
  sensorTimer = setTimeout(() => {
    if (state !== 'calibrating') return;
    if (calStage === 'zero') {
      if (calSamples) return;
      el.calLead.textContent = 'Датчик пока не отвечает. Держите телефон вертикально.';
      showCalError('Не удалось получить данные гироскопа. Проверьте, что страница открыта в Chrome на Android и что браузеру разрешён доступ к движению.');
    } else {
      if (tuneSamples) return;
      el.tuneLead.textContent = 'Датчик пока не отвечает. Держите телефон вертикально.';
      showTuneError('Не удалось получить данные гироскопа. Проверьте, что страница открыта в Chrome на Android и что браузеру разрешён доступ к движению.');
    }
  }, SENSOR_WAIT_MS);
}

function enterStage(stage) {
  if (state !== 'connecting' && state !== 'calibrating' && state !== 'ready') return;
  state = 'calibrating';
  calStage = stage;
  stopSending();
  stopStageTimers();
  hideCalError();
  hideTuneError();
  calStart = 0;
  calSamples = 0;
  tuneStart = 0;
  tuneSamples = 0;
  tuneExtreme = 0;
  smoothPitch = 0;
  smoothRoll = 0;
  updateAxes(0, 0);
  if (stage === 'zero') {
    calSumSinB = calSumCosB = calSumSinG = calSumCosG = 0;
    el.calDial.style.setProperty('--p', 0);
    el.calCount.textContent = '…';
    el.calLead.textContent = 'Ищем датчик наклона…';
    showScreen('calibrate');
  } else {
    const endpoint = ENDPOINT_STAGES[stage];
    if (!endpoint) return;
    el.tuneDial.style.setProperty('--p', 0);
    el.tuneCount.textContent = '…';
    el.tuneValue.textContent = 'Отклонение от центра: 0°';
    el.tuneStep.textContent = 'ШАГ ' + (ENDPOINT_ORDER.indexOf(stage) + 1) + ' ИЗ ' + ENDPOINT_ORDER.length;
    el.tuneTitle.innerHTML = endpoint.title;
    el.tuneLead.textContent = endpoint.lead;
    showScreen('tune');
  }
  attachOrientation();
  startHeartbeat();
  calTimer = setInterval(updateStageUi, 50);
  armSensorTimeout();
}

function beginCalibration(auto = false) {
  if (state !== 'connecting' && state !== 'calibrating' && state !== 'ready') return;
  autoTunePending = !!auto;
  enterStage('zero');
}

function startEndpointCalibration() {
  if (state !== 'ready' && state !== 'calibrating') return;
  endpointTemp = {pitchPush: null, pitchPull: null, rollLeft: null, rollRight: null};
  enterStage(ENDPOINT_ORDER[0]);
}

function skipEndpointCalibration() {
  if (state !== 'calibrating' || calStage === 'zero') return;
  stopStageTimers();
  saveAxisSettings();
  finishReady();
}

function startSending() {
  if (sendTimer) return;
  sendTimer = setInterval(() => {
    if (state !== 'ready' || document.hidden || !client || !client.connected) return;
    const now = performance.now();
    if (now - lastSend < PHONE_SEND_GATE_MS - 1) return;
    lastSend = now;
    publish({
      type: 'input',
      pitch: Number(smoothPitch.toFixed(3)),
      roll: Number(smoothRoll.toFixed(3)),
      t: now,
    });
  }, 16);
}

function stopSending() {
  if (!sendTimer) return;
  clearInterval(sendTimer);
  sendTimer = 0;
  lastSend = 0;
}

function handleMessage(payload) {
  let text;
  try {
    if (typeof payload === 'string') text = payload;
    else {
      decoder ||= new TextDecoder();
      text = decoder.decode(payload);
    }
  } catch (err) { return; }
  let message;
  try { message = JSON.parse(text); } catch (err) { return; }
  if (!message || typeof message !== 'object') return;

  if (message.type === 'vib') {
    const pattern = PATTERNS[message.pattern];
    if (pattern && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(pattern); } catch (err) { /* vibration is optional */ }
    }
  } else if (message.type === 'hello') {
    if (state === 'calibrating' || state === 'ready') {
      publish({type: 'hello-ack'});
      if (state === 'ready') publish({type: 'ready'});
    }
  } else if (message.type === 'bye') {
    finishSession(true);
  }
}

function attachClient(c, seq) {
  c.on('connect', () => {
    if (!isCurrent(seq)) return;
    sourceConnected = true;
    clearTimeout(connectTimer);
    connectTimer = 0;
    refreshNetworkUi();
    c.subscribe(topic, {qos: 0}, err => {
      if (!isCurrent(seq)) return;
      if (err) {
        if (state === 'connecting') {
          failConnect('Не удалось подписаться на комнату. Проверьте интернет и попробуйте ещё раз.');
        } else {
          refreshNetworkUi();
        }
        return;
      }
      publish({type: 'hello-ack'});
      if (state === 'connecting') beginCalibration(autoTunePending);
      else if (state === 'ready') publish({type: 'ready'});
    });
  });
  c.on('reconnect', () => {
    if (!isCurrent(seq)) return;
    sourceConnected = false;
    refreshNetworkUi();
  });
  c.on('close', () => {
    if (!isCurrent(seq)) return;
    sourceConnected = false;
    refreshNetworkUi();
  });
  c.on('offline', () => {
    if (!isCurrent(seq)) return;
    sourceConnected = false;
    refreshNetworkUi();
  });
  c.on('error', () => {
    /* MQTT.js reconnects by itself; the connection timer handles a failed first attempt. */
  });
  c.on('message', (receivedTopic, payload) => {
    if (!isCurrent(seq) || receivedTopic !== topic) return;
    handleMessage(payload);
  });
}

async function startSession() {
  if (state === 'connecting' || state === 'calibrating' || state === 'ready') return;
  if (state === 'ended') {
    state = 'idle';
    endedByGame = false;
    showScreen('connect');
  }
  if (!roomOk) return;
  const sensorIssue = sensorProblem();
  if (sensorIssue) {
    showConnectError(sensorIssue);
    setNet('err', 'НЕТ ДАТЧИКА');
    return;
  }

  stopLocalTimers();
  removeOrientation();
  if (client) endLocalClient(false);
  sourceConnected = false;
  clientSeq++;
  const seq = clientSeq;
  state = 'connecting';
  endedByGame = false;
  hideConnectError();
  hideCalError();
  el.btnConnect.disabled = true;
  el.btnConnect.textContent = 'Подключение…';
  el.btnAgain.disabled = true;
  setNet('wait', 'ПОДКЛЮЧЕНИЕ');

  try {
    const lib = await loadMqtt();
    if (seq !== clientSeq || state !== 'connecting') return;
    const c = lib.connect(BROKER, {
      clientId: 'avph-' + Math.random().toString(36).slice(2, 11),
      clean: true,
      reconnectPeriod: 1500,
      connectTimeout: 8000,
      keepalive: 20,
      protocolVersion: 4,
      queueQoSZero: false,
    });
    client = c;
    attachClient(c, seq);
    connectTimer = setTimeout(() => {
      if (!isCurrent(seq) || state !== 'connecting' || sourceConnected) return;
      failConnect('Не удалось подключиться к брокеру. Проверьте интернет и попробуйте ещё раз.');
    }, 10000);
  } catch (err) {
    if (seq === clientSeq) failConnect('Не удалось загрузить MQTT.js. Проверьте интернет и попробуйте ещё раз.');
  }
}

function failConnect(message) {
  if (state === 'ended') return;
  stopLocalTimers();
  if (client) endLocalClient(false);
  sourceConnected = false;
  state = 'idle';
  el.btnConnect.disabled = false;
  el.btnConnect.textContent = 'Подключиться';
  showConnectError(message);
  setNet('err', 'НЕТ СВЯЗИ');
  showScreen('connect');
}

function finishSession(fromGame) {
  if (state === 'ended') return;
  stopLocalTimers();
  removeOrientation();
  try { if (typeof navigator.vibrate === 'function') navigator.vibrate(0); } catch (err) { /* optional */ }
  state = 'ended';
  endedByGame = fromGame;
  el.btnAgain.hidden = fromGame;
  el.btnAgain.disabled = false;
  el.btnConnect.disabled = false;
  el.btnConnect.textContent = 'Подключиться';
  el.endMark.classList.toggle('bye', fromGame);
  el.endTitle.textContent = 'Сессия завершена';
  el.endText.textContent = fromGame
    ? 'Игра завершила подключение. Отсканируйте новый QR-код на компьютере.'
    : 'Подключение закрыто. Можно подключиться снова.';
  setNet('', 'СЕССИЯ ЗАВЕРШЕНА');
  hideConnectError();
  hideCalError();
  showScreen('ended');
  if (fromGame) {
    endLocalClient(false);
  } else {
    endLocalClient(true);
  }
}

function reconnectAfterEnd() {
  if (state !== 'ended' || endedByGame) return;
  state = 'idle';
  el.btnAgain.disabled = true;
  showScreen('connect');
  startSession();
}

el.btnConnect.addEventListener('click', () => {
  startSession();
});

el.btnAgain.addEventListener('click', reconnectAfterEnd);

el.btnRecal.addEventListener('click', () => {
  if (state !== 'ready') return;
  beginCalibration(false);
});

el.btnSens.addEventListener('click', () => {
  if (state !== 'ready') return;
  startEndpointCalibration();
});

el.btnStop.addEventListener('click', () => {
  finishSession(false);
});

el.btnCalCancel.addEventListener('click', () => {
  finishSession(false);
});

el.btnCalRepeat.addEventListener('click', () => {
  if (state !== 'calibrating' || calStage !== 'zero') return;
  enterStage('zero');
});

el.btnTuneRepeat.addEventListener('click', () => {
  if (state !== 'calibrating' || calStage === 'zero') return;
  enterStage(calStage);
});

el.btnTuneSkip.addEventListener('click', () => {
  skipEndpointCalibration();
});

document.addEventListener('visibilitychange', () => {
  /* Keep the MQTT session alive. Input sending is gated by document.hidden in startSending(). */
  if (state === 'ready' && !document.hidden) refreshNetworkUi();
});

if (!roomOk) {
  el.roomCode.textContent = '------';
  el.errorText.textContent = 'В ссылке нет корректного кода комнаты. Отсканируйте QR-код с экрана игры или откройте ссылку целиком.';
  setNet('err', 'НЕТ КОМНАТЫ');
  showScreen('error');
} else {
  el.roomCode.textContent = room;
  showScreen('connect');
  setNet('', 'НЕТ СВЯЗИ');
  refreshNetworkUi();
}
updateAxisInfo();
