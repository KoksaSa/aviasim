import {isMountain} from './state.js';
import {$,D2R} from './config.js';
import {S} from './state.js';
import {camera,composer,oceanUni,renderer,resizeRefl} from './render.js';
import {applyEnvironment,applyWeatherPreset,randomWeather} from './environment.js';
import {applyDetails,applyQuality,cycleCam,cycleFlaps,goAround,openKeys,pttCall,setCam,syncPanel,toggleAT,toggleAP,toggleEngine,toggleGear,toggleHook,togglePanel,togglePause,toggleRadio,toggleSpdBrk} from './controls.js';
import {RADIO,radio,say,sndFlaps,sndSwitch,sndSwitchChannel,stopSpeech,toggleMute} from './comms.js';
import {exportReport} from './result.js';
import {resetFlight,restartFlight,restartSameWeather,startMission} from './flight.js';
import {resizeHUD} from './hud.js';
import {resizeCK} from './cockpit.js';
import {resizeCloudscape} from './cloudscape-adapter.js';

function bindRange(id,fn){$(id).addEventListener('input',e=>fn(+e.target.value));}

export function initKeyboard(){
addEventListener('keydown',e=>{
if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','F1'].includes(e.code))e.preventDefault();
if(e.repeat)return;S.keys[e.code]=true;
if(e.code==='F1'){openKeys();return;}
if(e.code==='KeyK'){sndSwitch();S.railOn=!S.railOn;document.body.classList.toggle('railoff',!S.railOn);syncPanel();return;}
if(e.code==='KeyL'){togglePanel();return;}
if(!S.started)return;
switch(e.code){
case 'KeyG':toggleGear();break;case 'KeyF':cycleFlaps();break;case 'KeyH':toggleHook();break;case 'KeyT':toggleAT();break;case 'KeyJ':sndSwitchChannel();if((S.takeoff&&S.takeoff.phase==='roll')||(S.onDeck&&isMountain())){S.reverse=!S.reverse;S.throttle=S.reverse?.7:0;S.apThrI=S.throttle;S.at=false;say(S.reverse?'Реверс включён':'Реверс выключен');}break;case 'Comma':sndSwitch();S.baro=Math.max(960,S.baro-1);break;case 'Period':sndSwitch();S.baro=Math.min(1050,S.baro+1);break;case 'KeyZ':toggleAP();break;
case 'KeyB':toggleSpdBrk();break;
case 'KeyN':toggleEngine(1);break;case 'KeyX':toggleEngine(2);break;
case 'KeyV':pttCall();break;
case 'BracketLeft':case 'BracketRight':if(S.diff==='real')sndSwitch();break;
case 'KeyC':cycleCam();break;case 'KeyP':togglePause();break;case 'KeyR':sndSwitch();restartFlight();break;case 'KeyM':{const was=S.muted;toggleMute();if(was)sndSwitch();}break;
case 'Digit1':sndSwitch();setCam('cockpit');break;case 'Digit2':sndSwitch();setCam('chase');break;case 'Digit3':sndSwitch();setCam('wing');break;case 'Digit4':sndSwitch();setCam('lso');break;case 'Digit5':sndSwitch();setCam('flyby');break;}});
addEventListener('keyup',e=>{S.keys[e.code]=false;});
addEventListener('blur',()=>{S.keys={};});
}

export function initUIEvents(){
bindRange('thrSlider',v=>{S.throttle=v/100;S.apThrI=S.throttle;if(S.at){S.at=false;say('A/T отключена — ручная тяга');}syncPanel();});
bindRange('qThr',v=>{S.throttle=v/100;S.apThrI=S.throttle;if(S.at)S.at=false;syncPanel();});
bindRange('seaSlider',v=>{S.sea=v;oceanUni.uSea.value=v;syncPanel();});
bindRange('qSea',v=>{S.sea=v;oceanUni.uSea.value=v;syncPanel();});
bindRange('foamSlider',v=>{S.foam=v;oceanUni.uFoam.value=v;syncPanel();});
bindRange('qFoam',v=>{S.foam=v;oceanUni.uFoam.value=v;syncPanel();});
bindRange('flareSlider',v=>{S.flare=v;syncPanel();});
bindRange('qFlare',v=>{S.flare=v;syncPanel();});
bindRange('gAmtSlider',v=>{S.gAmt=v;syncPanel();});
bindRange('hazeSlider',v=>{S.haze=v;applyEnvironment();});
bindRange('lookSlider',v=>{S.lookDown=v;syncPanel();});
bindRange('timeSlider',v=>{S.hour=v;applyEnvironment();});
bindRange('windSlider',v=>{S.wind=v;S.weather='custom';syncPanel();});
bindRange('windDirSlider',v=>{S.windDir=v;S.windManual=true;oceanUni.uWindDir.value=v*D2R;S.weather='custom';syncPanel();});
bindRange('visSlider',v=>{S.visibility=v;S.weather='custom';applyEnvironment();});
bindRange('cloudSlider',v=>{S.cloudCover=v;S.weather='custom';applyEnvironment();});
bindRange('precipSlider',v=>{S.precip=v;S.weather='custom';if(v>0&&S.precipKind==='none')S.precipKind='rain';applyEnvironment();});
bindRange('turbSlider',v=>{S.turbulence=v;S.weather='custom';applyEnvironment();});
$('weatherSel').addEventListener('change',e=>applyWeatherPreset(e.target.value));
$('weatherBrief').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{applyWeatherPreset(b.dataset.weather);$('weatherBrief').querySelectorAll('button').forEach(o=>o.classList.toggle('sel',o===b));}));
$('wiperBtn').addEventListener('click',()=>{S.wipers=!S.wipers;syncPanel();});
$('antiIceBtn').addEventListener('click',()=>{S.antiIce=!S.antiIce;syncPanel();say('Противообледенительная система '+(S.antiIce?'включена':'выключена'));});
$('brkBtn').addEventListener('pointerdown',()=>{S.brakesTouch=true;syncPanel();});
addEventListener('pointerup',()=>{if(S.brakesTouch){S.brakesTouch=false;syncPanel();}});
$('spdBrkBtn').addEventListener('click',toggleSpdBrk);
$('atBtn').addEventListener('click',toggleAT);$('qAt').addEventListener('click',toggleAT);
$('apBtn').addEventListener('click',toggleAP);$('qAp').addEventListener('click',toggleAP);
$('gearBtn').addEventListener('click',toggleGear);$('qGear').addEventListener('click',toggleGear);
$('hookBtn').addEventListener('click',toggleHook);$('qHook').addEventListener('click',toggleHook);
$('engLBtn').addEventListener('click',()=>toggleEngine(1));$('engRBtn').addEventListener('click',()=>toggleEngine(2));
$('flapSeg').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{const next=+b.dataset.f;if(next===S.flaps)return;sndSwitchChannel();sndFlaps(next>S.flaps);S.flaps=next;syncPanel();}));
$('qFlap').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{const next=+b.dataset.f;if(next===S.flaps)return;sndSwitchChannel();sndFlaps(next>S.flaps);S.flaps=next;syncPanel();}));
$('camSel').addEventListener('change',e=>setCam(e.target.value));
$('qCam').addEventListener('change',e=>setCam(e.target.value));
$('hudBtn').addEventListener('click',()=>{S.hudOn=!S.hudOn;syncPanel();});
$('railBtn').addEventListener('click',()=>{S.railOn=!S.railOn;document.body.classList.toggle('railoff',!S.railOn);syncPanel();});
$('radioBtn').addEventListener('click',toggleRadio);$('radioTopBtn').addEventListener('click',toggleRadio);$('radioMute').addEventListener('click',toggleRadio);
$('voiceBtn').addEventListener('click',()=>{RADIO.voice=!RADIO.voice;if(!RADIO.voice)stopSpeech();syncPanel();say('Голос диспетчера '+(RADIO.voice?'включён':'выключен'));});
$('detailBtn').addEventListener('click',()=>{S.details=!S.details;applyDetails();syncPanel();});
$('qDetail').addEventListener('click',()=>{S.details=!S.details;applyDetails();syncPanel();});
$('gBtn').addEventListener('click',()=>{S.gOn=!S.gOn;syncPanel();say('Эффекты перегрузки '+(S.gOn?'включены':'выключены'),'g');});
$('qG').addEventListener('click',()=>{S.gOn=!S.gOn;syncPanel();});
$('pttBtn').addEventListener('click',pttCall);$('qPtt').addEventListener('click',pttCall);
$('panelBtn').addEventListener('click',togglePanel);$('panelToggle').addEventListener('click',togglePanel);$('hideBtn').addEventListener('click',togglePanel);
$('qualSel').addEventListener('change',e=>{S.quality=e.target.value;applyQuality();resizeHUD();resizeCK();resizeCloudscape();try{localStorage.setItem('azura217.quality',S.quality);}catch(err){}say('Графика: '+e.target.selectedOptions[0].text);});
$('diffSel').addEventListener('change',e=>{S.diff=e.target.value;say('Режим: '+(S.diff==='arcade'?'Аркада':'Реализм'));});
$('invBtn').addEventListener('click',()=>{S.invert=!S.invert;say(S.invert?'Инверсия: ↑ = нос вниз':'Инверсия: ↑ = нос вверх');syncPanel();});
$('rndBtn').addEventListener('click',()=>{randomWeather(false,true);
radio(isMountain()?'ВЫШКА':'ПОСАДКА','Двести семнадцатый, погода: ветер '+S.windDir+' градусов, '+Math.round(S.wind*1.94)+' узлов, видимость '+(S.visibility/1000).toFixed(1)+' километров.','217, weather update.','atc');});
$('togaBtn').addEventListener('click',goAround);
const mountainMode=()=>S.mode==='takeoff'||S.mode==='mountain'||S.mode==='mountain-short'||S.mode==='mountain-long'||S.mode==='mountain-above';
$('shortBtn').addEventListener('click',()=>resetFlight(mountainMode()?'mountain-short':'short'));
$('restartBtn').addEventListener('click',()=>resetFlight(mountainMode()?'mountain-long':'long'));
$('qRestart').addEventListener('click',restartFlight);
$('pauseBtn').addEventListener('click',togglePause);$('qPause').addEventListener('click',togglePause);
$('resumeBtn').addEventListener('click',togglePause);
$('startLong').addEventListener('click',()=>resetFlight('long'));
$('startShort').addEventListener('click',()=>resetFlight('short'));
$('startFar').addEventListener('click',()=>resetFlight('far'));
$('startTakeoff').addEventListener('click',()=>resetFlight('takeoff'));
$('startMountain').addEventListener('click',()=>resetFlight('mountain'));
$('startMountainLong').addEventListener('click',()=>resetFlight('mountain-long'));
$('startMountainShort').addEventListener('click',()=>resetFlight('mountain-short'));
$('startMountainAbove').addEventListener('click',()=>resetFlight('mountain-above'));
$('startCarrierAbove').addEventListener('click',()=>resetFlight('carrier-above'));
$('startMission').addEventListener('click',()=>startMission($('missionSel').value));
$('resShort').addEventListener('click',restartFlight);
$('resSameWeather').addEventListener('click',restartSameWeather);
$('resMission').addEventListener('click',()=>startMission($('resMissionSel').value));
$('helpBtn').addEventListener('click',()=>{$('help').classList.add('show');if(S.started&&!S.paused)togglePause();});
$('helpClose').addEventListener('click',()=>{$('help').classList.remove('show');if(S.paused)togglePause();});
$('tGear').addEventListener('click',toggleGear);$('tFlap').addEventListener('click',cycleFlaps);
$('tHook').addEventListener('click',toggleHook);$('tAp').addEventListener('click',toggleAP);$('tCam').addEventListener('click',cycleCam);
$('missionMenuBtn').addEventListener('click',()=>{
if(S.started&&!S.paused&&!S.crashed&&!S.resultShown)togglePause();
$('result').classList.remove('show');$('briefing').classList.add('show');
});
/* the result screen: go back to the mission picker */
$('resMissions').addEventListener('click',()=>{
$('result').classList.remove('show');$('briefing').classList.add('show');
});
$('resReport').addEventListener('click',exportReport);
}

const RES_HINTS=[
{k:'R',t:'повторить заход',fn:restartFlight},
{k:'L',t:'панель',fn:togglePanel},
{k:'C',t:'камера',fn:()=>{if(!S.started)resetFlight('short');cycleCam();}},
{k:'F1',t:'карта клавиш',fn:()=>{$('result').classList.remove('show');openKeys();}}];

export function initResultHints(){
const row=$('resHintRow');
RES_HINTS.forEach(h=>{const b=document.createElement('button');b.className='hbtn'+(h.ap?' ap':'');
b.innerHTML='<kbd>'+h.k+'</kbd><span>'+h.t+'</span>';
b.addEventListener('click',()=>{$('result').classList.remove('show');h.fn();});
row.appendChild(b);});
}

export function initWindowEvents(){
addEventListener('resize',()=>{
renderer.setSize(innerWidth,innerHeight);composer.setSize(innerWidth,innerHeight);
camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
resizeHUD();resizeCK();resizeRefl();resizeCloudscape();
if(innerWidth>=900&&!('ontouchstart' in window))document.body.classList.remove('touch');});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&S.started&&!S.paused&&!S.crashed&&!S.resultShown)togglePause();});
}

/* from the result screen back to the start screen */
document.getElementById('resMenu').addEventListener('click',()=>{document.getElementById('result').classList.remove('show');document.getElementById('briefing').classList.add('show');S.started=false;});
