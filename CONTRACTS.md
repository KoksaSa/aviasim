# CONTRACTS.md — черновик (Фаза 1)

Статус: план, код ещё не переносился. Реальные экспорты фиксируются по мере выноса.

## Вход и ассеты
- Точка входа после рефакторинга: `index.html`; стили: `styles.css`; JS: `src/*.js`.
- Запуск только по HTTP(S): ES-модули и importmap. Сборки нет.
- Внешние ассеты: CDN `three@0.160.0` и шрифты jsDelivr; локальных путей, `fetch` и JSON-файлов нет.
- Importmap остаётся в `index.html`; ключи `three` и `three/addons/` не менять.

## Инварианты
- Импорт модуля без побочных эффектов: WebGL, DOM, listeners, canvas — только из `init*`.
- Зависимости направлены только вниз; циклы запрещены.
- Порядок инициализации задаёт `main.js` и повторяет исходный порядок.
- Порядок старта: render → carrier → terrain → aircraft → fx → state → hints → input/UI listeners → audio listeners → environment → leaderboard → canvases → post → final boot.
- Мутирующие bindings принадлежат одному владельцу. Исключения: `scenario` (setScenario), `waveT` (tickWave/resetWave), `mapTimer` (tickMap).
- `S`, `REPLAY`, `GFX`, `RADIO`, `BOARD` — общие объекты: поля менять можно, сами bindings не переприсваивать.
- Логика, порядок вычислений, константы, имена и DOM-id не меняются; найденные баги не чинятся.
- Исходная версия сохранена в git-коммите `before modularization`.

## План модулей (владелец → зависимости)

| Модуль | Планируемое содержимое | Импортирует |
|---|---|---|
| `src/config.js` | helpers; R2D…; MISSIONS/WEATHER/CHIPS/KEY_GROUPS; DRY_MASS… | three |
| `src/state.js` | S, REPLAY, GFX; scenario/isMountain/inFlight/missionDef; setScenario | config, three |
| `src/render.js` | renderer/scene/camera/lights; sky; ocean; post; canvas helpers | config, three |
| `src/aircraft.js` | buildAirliner, jet, blob | config, render |
| `src/carrier.js` | carrier, wires, escort, helo; updateCarrierFrame; course/ax* | config, state, render |
| `src/comms.js` | audio init/update/sfx and listeners; speech; RADIO; ticker; flash/wave; callouts | config, state, carrier |
| `src/controls.js` | readControls; pointer/touch and keys UI listeners; UI toggles; setCam; syncPanel; quality/details | config, state, render, carrier, aircraft, comms |
| `src/environment.js` | terrain, rain/snow, weather presets, applyEnvironment, updateWeatherFX | config, state, render, carrier, controls, comms |
| `src/fx.js` | particle pool; spawn/explosion/splash; wreckage; updateParticles | config, state, render, carrier, aircraft, environment |
| `src/result.js` | leaderboard and its listeners; gradeInfo; showResult; exportReport | config, state, controls, comms |
| `src/replay-cameras.js` | replay routines; updateCameras; updateReplayCamera | config, state, render, carrier, aircraft, fx, controls, comms, result |
| `src/flight.js` | resetFlight/startMission; systems/mission; physics; collisions; crash; updateG | config, state, render, carrier, controls, comms, environment, fx, aircraft, replay-cameras |
| `src/instruments.js` | PFD/ND/EICAS/MCP/standby canvases and draw | config, state, carrier, comms, flight |
| `src/cockpit.js` | cockpit overlay canvases and draw | config, state, carrier, comms |
| `src/hud.js` | HUD, map, meatball, phase, visuals, updateGrade/tickMap | config, state, render, carrier, flight, instruments, environment, fx |
| `src/events.js` | keyboard, sliders and UI buttons, result-hint buttons | feature modules |
| `src/main.js` | init orchestration, loop, resize/visibility, boot | all + events |

## Особые контракты
- `updateGrade` остаётся в `hud.js`: он использует `_tmp` (владелец `flight.js`) и `_pf` (владелец HUD), иначе получится цикл.
- `renderReflection` переносится в `hud.js`: ему нужны `blob`, `wake`, `rainLines`, `snowPoints`, `mist` из верхних слоёв; в `render.js` это дало бы цикл.
- `drawPFD` использует `_f` и `_r` из `flight.js`; это чтение/мутация объектов, не переприсваивание.
- Межмодульные присваивания заменяются только явными функциями: `setScenario`, `tickWave`, `resetWave`, `tickMap`.
- `events.js` регистрирует обработчики в исходном порядке; обработчики не срабатывают во время синхронной инициализации.
- Циклических импортов в таблице нет; проверка выполняется по графу импортов после каждого шага.

## Фактические экспорты
- `config.js`: R2D, D2R, G, RHO, TAN35, SIN35, clamp, lerp, smooth, $, V3, hdgDir, dirHdg, wrap180, DRY_MASS, WING, CL0, FLAP_CD, CLA, MISSIONS, CHIPS, KEY_GROUPS, C_DAY, C_SET, C_NIGHT, WEATHER, LB_KEY, REF.
- `state.js`: scenario (live), setScenario, MT_Y, MT_LEN, MT_WIDTH, isMountain, GFX, REPLAY, S (live, initState), setAttitude, missionDef, massNow, airDensity, pressureAltFt, inFlight.
- `render.js`: initRenderBase, initRenderWorld, initPost, renderer, scene, camera, hemi, sun, rim, amb, skyUni, oceanUni, ocean, reflRT, sunGlow, sunCore, sunHalo, glowTex, sprite, canvasTex, seaHeight, GERSTNER_V, resizeRefl, composer, bloom, gradePass.
- `aircraft.js`: jet, blob (live), initAircraft.
- `carrier.js`: initCarrier, DECK_Y, GEAR_H, C_A, C_B, axLen, axLoc, axPerp, WIRES, carrier, cg, deck, strip, waterline, island, winMat, radar, mastLight, flag, wires, edgeLights, floodCones, iflols, ifDatumL, ifDatumR, ifBall, ifWaveL, ifWaveR, wake, bowL, bowR, escort, helo, rotor, tRotor, hStrobe, gulls, freighter, axWorld, axRight, aimW, sternW, course, cToWorld, wToCarrier, updateCarrierFrame.
- `comms.js`: initAudio, initAudioListeners, toggleMute, updateAudio, blip, noiseBurst, sndTouch, sndTrap, sndExplosion, sndSplash, sndGood, sndWave, sndG, RADIO, stopSpeech, setFreq, toggleRadio, radio, pttCall, radioLogic, flash, waveT (live), flashWave, calloutLogic, say, tickWave, resetWave.
- `controls.js`: initKeyHints, initInput, readControls, flashChip, openKeys, closeKeys, pulseChips, togglePanel, toggleGear, cycleFlaps, toggleHook, toggleAT, setCam, cycleCam, togglePause, goAround, applyQuality, applyDetails, syncPanel.
- `environment.js`: initTerrain, initEnvironment, mountainGroup, MT_PEAKS, mountainGround, runwayAngle, mist, clouds, rainLines, snowPoints, updateWeatherFX, applyWeatherPreset, randomWeather, applyEnvironment.
- `fx.js`: initFxPool, spawnP, explosion, splash, touchSmoke, updateParticles, P_POOL, WRECKAGE.
- `result.js`: initLeaderboard, loadBoard, renderBoard, updateBriefRecord, showResult, exportReport.
- `replay-cameras.js`: recordReplayFrame, beginReplay, updateReplay, updateCameras.
- `flight.js`: radioAltitude, missionInfo, setupMission, startMission, restartFlight, APPR_TRIM, stabilizedApproach, resetFlight, _f, _u, _r, _va, _dir, _lift, _tmp, _q, windVec, thrustN, updateSystems, updateMission, stepPhysics, deckDynamics, runwayDynamics, placeOnDeck, trapStart, finishTrap, checkCollisions, checkMountainCollisions, crash, lastVeil, lastCkBlur, updateG.
- `instruments.js`: initInstruments, drawPFD, drawND, drawEICAS, drawMCP, drawStandby, pfdC, ndC, eiC, mcpC, stbC (live canvases).
- `hud.js`: initHud, tickMap, resizeHUD, renderReflection, drawHUD, updateMeatball, updatePhase, updateVisuals, updateGrade, mbLive, mbErr (live).
- `cockpit.js`: initCockpit, resizeCK, drawCockpit.
- `styles.css` / `index.html`: статическая разметка, importmap, `<link rel="stylesheet">`; модуль пока inline.
