/* AZURA 217 — телефонный пульт.
   Отдельная страница: MQTT-брокер, калибровка deviceorientation и отправка наклона в игру. */

const BROKER = 'wss://broker.hivemq.com:8884/mqtt';
const MQTT_ESM = 'https://unpkg.com/mqtt@5.10.1/dist/mqtt.esm.js';
const ROOM_RE = /^[A-Z0-9]{6}$/;
const CAL_MS = 1500;
const TUNE_MS = 2500;
const SENSOR_WAIT_MS = 4000;
const PHONE_SEND_GATE_MS = 32; // ~30 Hz; the game extrapolates the remaining latency
const HEARTBEAT_MS = 1000;
const DEAD = 2;
/* Degrees from neutral for full deflection. Bigger = gentler. Roll is gentler by default. */
const PITCH_RANGE_DEFAULT = 30;
const ROLL_RANGE_DEFAULT = 45;
const MIN_RANGE = 8;
const MAX_RANGE = 70;
const MIN_TUNE_ANGLE = 6;
const RANGE_KEY_P = 'azura217.controller.pitchRange.v1';
const RANGE_KEY_R = 'azura217.controller.rollRange.v1';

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
let tuneStart = 0, tuneSamples = 0, tuneMax = 0;
let beta0 = 0, gamma0 = 0;
let pitchRange = PITCH_RANGE_DEFAULT, rollRange = ROLL_RANGE_DEFAULT;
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

function loadStoredRange(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return {value: fallback, stored: false};
    const value = Number(raw);
    if (Number.isFinite(value) && value >= MIN_RANGE && value <= MAX_RANGE) return {value, stored: true};
  } catch (err) { /* storage may be unavailable */ }
  return {value: fallback, stored: false};
}

const storedPitch = loadStoredRange(RANGE_KEY_P, PITCH_RANGE_DEFAULT);
const storedRoll = loadStoredRange(RANGE_KEY_R, ROLL_RANGE_DEFAULT);
pitchRange = storedPitch.value;
rollRange = storedRoll.value;
autoTunePending = !(storedPitch.stored && storedRoll.stored);

function saveRangeSettings() {
  try {
    localStorage.setItem(RANGE_KEY_P, String(Math.round(pitchRange * 10) / 10));
    localStorage.setItem(RANGE_KEY_R, String(Math.round(rollRange * 10) / 10));
  } catch (err) { /* storage may be unavailable */ }
}

function updateSensitivityInfo() {
  if (!el.sensInfo) return;
  el.sensInfo.textContent = 'Чувствительность: тангаж ' + Math.round(pitchRange) + '° • крен ' + Math.round(rollRange) + '° (больше — плавнее)';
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

function normalize(value, range) {
  if (Math.abs(value) < DEAD) return 0;
  const n = (Math.abs(value) - DEAD) / Math.max(1, range - DEAD);
  return Math.sign(value) * Math.min(1, n);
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

function onOrientation(event) {
  const beta = Number(event.beta);
  const gamma = Number(event.gamma);
  if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return;
  if (state === 'calibrating') {
    const now = performance.now();
    if (calStage === 'zero') {
      if (!calStart) {
        calStart = now;
        calSamples = 0;
        calSumSinB = calSumCosB = calSumSinG = calSumCosG = 0;
        hideCalError();
        el.calLead.textContent = 'Запоминаем нулевое положение. Держите телефон так, как вам удобно им управлять, и не двигайтесь.';
        clearTimeout(sensorTimer);
        sensorTimer = 0;
      }
      calSamples++;
      const b = beta * Math.PI / 180, g = gamma * Math.PI / 180;
      calSumSinB += Math.sin(b); calSumCosB += Math.cos(b);
      calSumSinG += Math.sin(g); calSumCosG += Math.cos(g);
      return;
    }
    if (!tuneStart) {
      tuneStart = now;
      tuneSamples = 0;
      tuneMax = 0;
      hideTuneError();
      clearTimeout(sensorTimer);
      sensorTimer = 0;
    }
    const value = calStage === 'pitch' ? angleDelta(beta, beta0) : angleDelta(gamma, gamma0);
    tuneMax = Math.max(tuneMax, Math.abs(value));
    tuneSamples++;
    return;
  }
  if (state !== 'ready') return;
  smoothPitch += (normalize(angleDelta(beta, beta0), pitchRange) - smoothPitch) * 0.5;
  smoothRoll += (normalize(angleDelta(gamma, gamma0), rollRange) - smoothRoll) * 0.5;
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
  el.tuneValue.textContent = 'Максимальный наклон: ' + Math.round(tuneMax) + '°';
  if (progress >= 1) finishTuneStage();
}

function finishZeroCalibration() {
  if (state !== 'calibrating' || calStage !== 'zero' || !calSamples) return;
  stopStageTimers();
  beta0 = Math.atan2(calSumSinB, calSumCosB) * 180 / Math.PI;
  gamma0 = Math.atan2(calSumSinG, calSumCosG) * 180 / Math.PI;
  smoothPitch = 0;
  smoothRoll = 0;
  updateAxes(0, 0);
  if (autoTunePending) {
    enterStage('pitch');
    return;
  }
  finishReady();
}

function finishTuneStage() {
  if (state !== 'calibrating' || calStage === 'zero') return;
  stopStageTimers();
  const axis = calStage;
  if (tuneSamples && tuneMax >= MIN_TUNE_ANGLE) {
    const measured = Math.min(MAX_RANGE, Math.max(MIN_RANGE, tuneMax));
    if (axis === 'pitch') pitchRange = measured;
    else rollRange = measured;
  }
  if (axis === 'pitch') {
    enterStage('roll');
    return;
  }
  saveRangeSettings();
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
  updateSensitivityInfo();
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
  tuneMax = 0;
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
    el.tuneDial.style.setProperty('--p', 0);
    el.tuneCount.textContent = '…';
    el.tuneValue.textContent = 'Максимальный наклон: 0°';
    if (stage === 'pitch') {
      el.tuneStep.textContent = 'ШАГ 1 ИЗ 2';
      el.tuneTitle.innerHTML = 'Чувствительность:<br><b>тангаж</b>';
      el.tuneLead.textContent = 'Наклони телефон вперёд и назад до положения, которое должно быть максимальным тангажом. Держи 2,5 секунды.';
    } else {
      el.tuneStep.textContent = 'ШАГ 2 ИЗ 2';
      el.tuneTitle.innerHTML = 'Чувствительность:<br><b>крен</b>';
      el.tuneLead.textContent = 'Теперь наклони телефон влево и вправо до положения, которое должно быть максимальным креном. Больше размах — плавнее отклик.';
    }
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

function startSensitivity() {
  if (state !== 'ready' && state !== 'calibrating') return;
  autoTunePending = false;
  enterStage('pitch');
}

function skipSensitivity() {
  if (state !== 'calibrating' || calStage === 'zero') return;
  autoTunePending = false;
  stopStageTimers();
  saveRangeSettings();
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
  startSensitivity();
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
  skipSensitivity();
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
updateSensitivityInfo();
