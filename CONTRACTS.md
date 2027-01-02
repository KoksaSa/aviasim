# CONTRACTS.md — финал

Статус: Фаза 2 завершена, `index.html` — тонкая точка входа. Исходник сохранён в git-коммите `before modularization`.

## Запуск
- Только по HTTP(S), см. `README.md`; сборки и `npm install` нет.
- Внешние ассеты: CDN `three@0.160.0` и шрифты jsDelivr; локальных ассетов, `fetch` и JSON-файлов нет.
- Importmap остаётся в `index.html`; ключи `three` и `three/addons/` не менять.

## Инварианты
- Модули не имеют побочных эффектов при импорте: WebGL, DOM, listeners и canvas создаются только в `init*`.
- Зависимости направлены только вниз; циклических импортов нет.
- `main.js` вызывает init-функции в исходном порядке.
- Логика, порядок вычислений, константы, имена и DOM-id сохранены; баги не исправлялись.
- `S`, `REPLAY`, `GFX`, `RADIO`, `BOARD` — общие объекты; их поля можно менять, сами bindings не переприсваиваются.
- Мутирующие bindings принадлежат одному владельцу. Межмодульные исключения: `scenario` (`setScenario`), `waveT` (`tickWave`/`resetWave`), `mapTimer` (`tickMap`).

## Порядок старта
`renderBase → renderWorld → carrier → terrain → aircraft → fx → state → hints → keyboard → input → UI → audio listeners → environment → leaderboard → result hints → instruments → cockpit → hud → post → window events → final boot`.

## Зависимости
- `config` и `state` — нижний слой; `render` зависит только от `config`.
- Мир: `carrier → render,state`; `comms → carrier`; `controls → comms,render,carrier,aircraft`; `environment → controls,render,carrier`; `fx → environment,aircraft,carrier`; `contrail → state,render,config`.
- Игра и UI: `result → controls,comms`; `replay-cameras → result,controls,fx,aircraft`; `flight → replay-cameras,environment,controls,fx,contrail`; `instruments → flight,environment`; `hud → flight,instruments,environment,fx`; `cockpit → hud,instruments`; `events` — только потребитель API; `main` — композиционный корень.
- Проверено: 18 JS-модулей, 0 отсутствующих импортов, 0 циклов, 0 дублей top-level функций, `eslint no-undef` — без ошибок.

## Особые контракты
- `updateGrade` и `renderReflection` находятся в `hud.js`: иначе возникают циклы через `_tmp`, `_pf`, `blob`, `wake`, `mist` и погодные объекты.
- `cockpit.js` читает `mbLive`/`mbErr` из `hud.js` как live bindings; `hud.js` не импортирует cockpit.
- `pttCall` и `toggleRadio` находятся в `controls.js`, потому что используют `flashChip`/`syncPanel`; `comms.js` не импортирует controls.
- `events.js` регистрирует обработчики в исходном порядке; события не возникают во время синхронной инициализации.
- Автоматический отбой посадки захода и автоуход автопилота убраны; `calloutLogic` передаёт отклонения в `debrief.noteIssue` для отчёта. Ручной `goAround()` (кнопка TO/GA) сохранён.
- Недостижимая ветка `S.precipKind === 'none'` сохранена как в исходнике и не исправлялась.
- Каждый добавленный или изменённый звуковой эффект должен иметь актуальный предпрослушиваемый пример в `sounds.html`; синхронизировать каталог и описание эффекта в том же изменении.

## Фактические экспорты
- `config.js`: R2D, D2R, G, RHO, TAN35, SIN35, clamp, lerp, smooth, $, V3, hdgDir, dirHdg, wrap180, DRY_MASS, WING, CL0, FLAP_CD, CLA, CK_EYE_X, CK_EYE_Y, CK_EYE_Z, MISSIONS, CHIPS, KEY_GROUPS, C_DAY, C_SET, C_NIGHT, WEATHER, LB_KEY, CLOUDSCAPE, REF.
- `state.js`: scenario (live), setScenario, MT_Y, MT_LEN, MT_WIDTH, isMountain, GFX, REPLAY, S (live, initState), setAttitude, missionDef, massNow, airDensity, pressureAltFt, inFlight, aircraftHeading, panelShake.
- `render.js`: initRenderBase, initRenderWorld, initPost, renderer, scene, camera, hemi, sun, rim, amb, skyUni, oceanUni, ocean, reflRT, sunGlow, sunCore, sunHalo, glowTex, sprite, canvasTex, seaHeight, GERSTNER_V, resizeRefl, composer, bloom, gradePass, cloudPass, sky.
- `aircraft.js`: initAircraft, jet, blob. `carrier.js`: initCarrier, DECK_Y, GEAR_H, C_A, C_B, axLen, axLoc, axPerp, WIRES, carrier, cg, deck, strip, waterline, island, winMat, radar, mastLight, flag, wires, edgeLights, floodCones, iflols, ifDatumL, ifDatumR, ifBall, ifWaveL, ifWaveR, wake, bowL, bowR, escort, helo, rotor, tRotor, hStrobe, gulls, freighter, axWorld, axRight, aimW, sternW, course, cToWorld, wToCarrier, updateCarrierFrame.
- `comms.js`: initAudio, initAudioListeners, toggleMute, updateAudio, blip, noiseBurst, sndTouch, sndTrap, sndGear, sndFlaps, sndYoke, sndSwitch, sndExplosion, sndSplash, sndGood, sndWave, sndG, RADIO, stopSpeech, setFreq, radio, radioLogic, flash, waveT (live), flashWave, calloutLogic, say, tickWave, resetWave. `debrief.js`: resetDebrief, sampleDebrief, gatePenalty, debriefText, noteIssue, renderDebrief.
- `controls.js`: initKeyHints, initInput, readControls, resetYokeAudio, resetAutopilotConfig, autopilotConfig, flashChip, openKeys, closeKeys, pulseChips, pttCall, toggleRadio, togglePanel, toggleGear, cycleFlaps, toggleHook, toggleSpdBrk, toggleAT, toggleEngine, setCam, cycleCam, togglePause, goAround, applyQuality, applyDetails, syncPanel.
- `environment.js`: initTerrain, initEnvironment, mountainGroup, MT_PEAKS, mountainGround, runwayAngle, mist, clouds, rainLines, snowPoints, updateWeatherFX, applyWeatherPreset, randomWeather, applyEnvironment. `fx.js`: initFxPool, spawnP, explosion, splash, touchSmoke, updateParticles, P_POOL, WRECKAGE.
- `result.js`: initLeaderboard, loadBoard, renderBoard, updateBriefRecord, showResult, exportReport. `replay-cameras.js`: recordReplayFrame, beginReplay, updateReplay, updateCameras.
- `flight.js`: radioAltitude, missionInfo, setupMission, startMission, restartFlight, restartSameWeather, APPR_TRIM, stabilizedApproach, resetFlight, _f, _u, _r, _va, _dir, _lift, _tmp, _q, windVec, thrustN, updateSystems, updateMission, stepPhysics, deckDynamics, runwayDynamics, placeOnDeck, trapStart, finishTrap, checkCollisions, checkMountainCollisions, crash, lastVeil, lastCkBlur, updateG.
- `instruments.js`: initInstruments, drawPFD, drawND, drawEICAS, drawMCP, drawStandby, pfdC, ndC, eiC, mcpC, stbC (live canvases). `cockpit.js`: initCockpit, resizeCK, drawCockpit.
- `hud.js`: initHud, tickMap, resizeHUD, renderReflection, drawHUD, updateMeatball, updatePhase, updateVisuals, updateGrade, mbLive, mbErr (live). `events.js`: initKeyboard, initUIEvents, initResultHints, initWindowEvents. `main.js`: start.
- `trip.js`: startTrip — перелёт «горный аэродром → Мозес-Лейк»; ведёт `S.trip`, сам добавляет кнопку на брифинг, панель маршрута и NAV-автопилот. `resetFlight` сбрасывает `S.trip`, поэтому старт любой другой миссии автоматически останавливает перелёт. `S.trip` также подавляет обычные подсказки/радио захода, пока активен перелёт; HUD показывает фазу «ПЕРЕЛЁТ», а `hud.js`/`instruments.js` рисуют по `S.trip.legs`/`trip.i` оставшиеся точки маршрута и указатель следующей точки.
- `cloudscape.js`: createCloudscape — Canvas2D-небо/облака/гроза (без DOM, ввода, цикла и аудио). `cloudscape-adapter.js`: initCloudscape, resizeCloudscape, tickCloudscape, disposeCloudscape — рисует cloudscape в offscreen-canvas и ставит его фоном сцены; море/объекты/отражения остаются на Three.js. Флаг `CLOUDSCAPE` в `config.js` отключает старые облака/дымку/молнии в `environment.js`; `hud.js` подставляет сферу `sky` только в отражение воды.
- `contrail.js`: initContrail, updateContrail, clearContrail — два мировых белых следа (ленты) за двигателями для внешних камер (LSO, пролёт); длина/ширина зависят от высоты, слой облаков скрывает след при пересечении линии обзора, реплей строит след заново.
