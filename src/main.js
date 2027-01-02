import './intercept.js';
import './circuit.js';
import './trip.js';
import {CLOUDSCAPE,D2R,lerp} from './config.js';
import {GFX,MT_Y,REPLAY,S,initState,isMountain} from './state.js';
import {camera,composer,initPost,initRenderBase,initRenderWorld,ocean,oceanUni,renderer,skyUni} from './render.js';
import {carrier,initCarrier,updateCarrierFrame} from './carrier.js';
import {clouds,initEnvironment,initTerrain,randomWeather,updateWeatherFX} from './environment.js';
import {applyDetails,applyQuality,initInput,initKeyHints,pulseChips,setCam,syncPanel} from './controls.js';
import {calloutLogic,initAudioListeners,radioLogic,say,setFreq,tickWave,updateAudio} from './comms.js';
import {initLeaderboard,renderBoard} from './result.js';
import {updateCameras,updateReplay} from './replay-cameras.js';
import {stepPhysics,updateG} from './flight.js';
import {drawHUD,initHud,renderReflection,tickMap,updateGrade,updateMeatball,updatePhase,updateVisuals} from './hud.js';
import {initInstruments} from './instruments.js';
import {drawCockpit,initCockpit} from './cockpit.js';
import {initFxPool,updateParticles} from './fx.js';
import {initAircraft} from './aircraft.js';
import {initContrail,updateContrail} from './contrail.js';
import {initKeyboard,initResultHints,initUIEvents,initWindowEvents} from './events.js';
import {initPhoneLink,updatePhoneLink} from './phone-link.js';
import {initJoystick,updateJoystick} from './joystick.js';
import {initCloudscape,tickCloudscape} from './cloudscape-adapter.js';

function pickInitialQuality(){
 let saved=null;try{saved=localStorage.getItem('azura217.quality');}catch(e){}
 if(saved==='high'||saved==='medium'||saved==='low'){S.quality=saved;return;}
 let gpu='';
 try{const gl=renderer.getContext();const ext=gl.getExtension('WEBGL_debug_renderer_info');gpu=String(ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER));}catch(e){}
 const soft=/swiftshader|llvmpipe|software/i.test(gpu);
 const discrete=/nvidia|geforce|rtx|gtx|radeon rx|intel.*arc/i.test(gpu);
 const integrated=/intel|iris|uhd|radeon.*graphics|apple|mali|adreno/i.test(gpu)&&!discrete;
 S.quality=soft||integrated?'low':'high';
}

export function start(){
initRenderBase();
initRenderWorld();

initCarrier();
initTerrain();

/* ---------- aircraft ---------- */
initAircraft();
initContrail();

initFxPool();

/* ---------- state ---------- */
initState();
pickInitialQuality();

initKeyHints();
/* ---------- input ---------- */
initKeyboard();
initInput();
/* ---------- ui ---------- */
initUIEvents();
initPhoneLink();
initJoystick();

initAudioListeners();
initEnvironment();

/* ---------- physics ---------- */
/* ---------- leaderboard ---------- */
initLeaderboard();

/* ---------- result ---------- */
initResultHints();

/* ---------- instruments ---------- */
initInstruments();
/* ---------- cockpit overlay ---------- */
initCockpit();
initHud();
initPost();
if(CLOUDSCAPE)initCloudscape();
/* ---------- loop ---------- */
let last=performance.now(),acc=0;const FIXED=1/120;
let uiTimer=0,pulseTimer=0,shadowTimer=0;
function loop(now){
requestAnimationFrame(loop);
let dt=Math.min((now-last)/1000,.1);last=now;
updatePhoneLink(now);
updateJoystick(now);
if(S.started&&!S.paused&&!S.resultShown&&!REPLAY.active){
acc+=dt;let n=0;
while(acc>=FIXED&&n<10){stepPhysics(FIXED);acc-=FIXED;n++;}
calloutLogic();radioLogic(dt);
tickWave(dt);
if(S.goAround&&!S.circuit&&!S.trip&&(!S.takeoff||S.takeoff.phase==='done')&&S.pos.y>(isMountain()?MT_Y+600:650)){S.goAround=false;S.callouts={};S.radioFlags={};say('Набрали 600 м. Развернитесь для повторного захода.');}
}else{acc=0;updateCarrierFrame();if(!S.started||S.resultShown){S.gSm=lerp(S.gSm,1,1-Math.exp(-3*dt));S.gx=lerp(S.gx,0,1-Math.exp(-3*dt));}}
updateReplay(dt);
updateG(dt);
updateVisuals(dt);
updateParticles(dt);
oceanUni.uTime.value=now/1000;skyUni.uTime.value=now/1000;
clouds.forEach(c=>{c.position.x+=S.wind*.25*dt;if(c.position.x-carrier.pos.x>12000)c.position.x-=24000;else if(c.position.x-carrier.pos.x<-12000)c.position.x+=24000;});
shadowTimer-=dt;if(shadowTimer<=0&&S.quality!=='low'){renderer.shadowMap.needsUpdate=true;shadowTimer=.22;}
updateCameras(dt);updateWeatherFX(dt);updateContrail(dt);if(CLOUDSCAPE)tickCloudscape(dt);
ocean.position.set(Math.round(camera.position.x/8)*8,0,Math.round(camera.position.z/8)*8);
ocean.updateMatrixWorld();
renderReflection();
updateGrade();
composer.render();
if(S.cam==='cockpit')drawCockpit(dt);
drawHUD();updateMeatball();updatePhase();updateAudio(dt,GFX.grey);
tickMap(dt);
pulseTimer-=dt;if(pulseTimer<=0){pulseChips();pulseTimer=.4;}
uiTimer-=dt;if(uiTimer<=0){syncPanel();uiTimer=.25;}}
initWindowEvents();
randomWeather(true);
oceanUni.uSea.value=S.sea;oceanUni.uFoam.value=S.foam;oceanUni.uWindDir.value=S.windDir*D2R;
applyDetails();
document.body.classList.toggle('paneloff',!S.panelOn);
setFreq('APPROACH');applyQuality();
renderer.shadowMap.needsUpdate=true;
syncPanel();setCam('cockpit');renderBoard();
window.__booted=true;
requestAnimationFrame(loop);
}
