import * as THREE from 'three';
import {$,CL0,CLA,D2R,FLAP_CD,FUEL_CAP,G,MISSIONS,R2D,RHO,SIN35,TAN35,V3,WING,clamp,dirHdg,hdgDir,lerp,smooth,wrap180} from './config.js';
import {fieldFrame,showField,updatePapi} from './airport.js';
import {resetFailure,failureStep} from './failures.js';
import {resetTakeoff,startTakeoff,takeoffStep} from './takeoff.js';
import {resetDebrief,sampleDebrief} from './debrief.js';
import {GFX,MT_LEN,MT_WIDTH,MT_Y,REPLAY,S,airDensity,inFlight,isMountain,massNow,setAttitude,setScenario} from './state.js';
import {scene,seaHeight} from './render.js';
import {C_A,DECK_Y,GEAR_H,WIRES,aimW,axLen,axLoc,axPerp,axRight,axWorld,cToWorld,carrier,cg,course,escort,freighter,gulls,helo,iflols,radar,sternW,updateCarrierFrame,wToCarrier,wake,wires} from './carrier.js';
import {alignWind,applyWeatherPreset,mountainGround,mountainGroup,randomWeather,runwayAngle} from './environment.js';
import {autopilotConfig,disconnectAP,goAround,readControls,resetAutopilotConfig,resetYokeAudio,setCam,syncPanel} from './controls.js';
import {vibratePhone} from './phone-link.js';
import {RADIO,flash,flashWave,initAudio,radio,say,setFreq,sndG,sndGood,sndTouch,sndTrap,sndWave,stopSpeech} from './comms.js';
import {blob,jet} from './aircraft.js';
import {P_POOL,WRECKAGE,spawnP,touchSmoke} from './fx.js';
import {beginReplay,recordReplayFrame,resetCrashFade} from './replay-cameras.js';
import {clearContrail} from './contrail.js';

function surfaceUnder(){const loc=wToCarrier(S.pos);
if(isMountain())return {y:mountainGround(loc),gear:true};
const overDeck=Math.abs(loc.x)<39&&Math.abs(loc.z)<168;return overDeck?{y:DECK_Y,gear:true}:{y:seaHeight(S.pos.x,S.pos.z,S.time,S.sea),gear:false};}
function radioAltitude(){const s=surfaceUnder();return Math.max(0,S.pos.y-s.y-(s.gear?GEAR_H:0));}

function missionInfo(){
const target=aimW.clone().addScaledVector(axWorld,-S.interceptDist),delta=target.clone().sub(S.pos),hd=Math.hypot(delta.x,delta.z);
const toAim=S.pos.clone().sub(aimW),along=toAim.dot(axWorld),lat=toAim.dot(axRight),gsErr=Math.atan2(S.pos.y-aimW.y,Math.max(Math.hypot(toAim.x,toAim.z),1))*R2D-3.5;
return {target,delta,hd,hdg:dirHdg(delta),along,lat,gsErr};}
function setupMission(id){
const m=MISSIONS[id];
/* Point of entry is remembered so a replay can rebuild the exact same scene; a fresh
   run (restartFlight) clears S.missionParams to get a new random point. */
let d,side,lat;
if(S.missionParams&&S.missionParams.id===id){d=S.missionParams.d;side=S.missionParams.side;lat=S.missionParams.lat;}
else{d=lerp(m.minD,m.maxD,Math.random());side=Math.random()<.5?-1:1;lat=side*lerp(m.minLat,m.maxLat,Math.random());S.missionParams={id,d,side,lat};}
S.mission=id;S.missionCaptured=false;S.interceptDist=Math.min(m.intercept,d-1400);
S.pos.copy(sternW).addScaledVector(axWorld,-d).addScaledVector(axRight,lat);
S.pos.y=aimW.y+d*TAN35+lerp(30,180,Math.random());
if(isMountain())S.pos.y=Math.max(S.pos.y,mountainGround(wToCarrier(S.pos))+GEAR_H+320);
if(id==='mountain-above'||id==='carrier-above'){
/* Заход из-за облаков: старт высоко над облачной палубой (верх облаков ~2300 м в горах и
   ~2360 м над морем), затем снижение к точке перехвата, пробивание облаков и выход под ними.
   Погода задаётся облачной, иначе миссия теряет смысл. */
const carrierAbove=id==='carrier-above';
applyWeatherPreset('cloudy',true);
S.pos.y=carrierAbove?3000+lerp(0,350,Math.random()):Math.max(3850+lerp(0,400,Math.random()),mountainGround(wToCarrier(S.pos))+GEAR_H+900);
const t2=aimW.clone().addScaledVector(axWorld,-S.interceptDist),d2=t2.clone().sub(S.pos),hd2=Math.hypot(d2.x,d2.z),h2=dirHdg(d2);
const vh=m.speed,maxSink=carrierAbove?-42:-46;
const sink=clamp(d2.y/Math.max(hd2/vh,1),maxSink,-14);
/* Нос держим на 8° выше траектории: при крутом снижении из-за облаков иначе стартуем со срывом. */
const pitch=Math.atan2(sink,vh)*R2D+8;
setAttitude(h2,pitch,0);S.vel.copy(hdgDir(h2)).multiplyScalar(vh);S.vel.y=sink;
if(carrierAbove)S.vel.add(carrier.vel);
S.throttle=S.diff==='real'?.42:.28;S.apThrI=S.throttle;S.gear=false;S.flaps=1;S.hook=false;S.at=S.diff!=='real';S.trim=null;
if(carrierAbove){
setFreq('MARSHAL');
radio('МАРШАЛ','Азура двести семнадцатый, Маршал. Палуба закрыта облачностью. Высокий заход из-за облаков: снижайтесь к точке перехвата, ожидайте визуальный контакт под облаками. Курс посадки '+Math.round(course)+' градусов, глиссада три и пять.','217, Marshal, deck obscured by cloud. High approach: descend to the intercept point, expect visual below the deck.','atc');
radio('ЭКИПАЖ','Маршал, Азура двести семнадцатый, идем из-за облаков, снижаемся под облачную палубу.','Marshal, Azura 217, above the deck, descending below the cloud layer.','pilot');
say('МИССИЯ: '+m.name+'. Снижайтесь — палуба под облаками.','ap');
}else{
setFreq('TOWER');
radio('ВЫШКА','Азура двести семнадцатый, горный аэродром закрыт облачностью. Заход из-за облаков: снижайтесь к точке перехвата, выход под облаками. Полоса два шесть свободна.','217, Mountain Tower, airport obscured by cloud. Descend to the intercept point, expect visual below the deck. Runway 26 clear.','atc');
radio('ЭКИПАЖ','Вышка, Азура двести семнадцатый, идем из-за облаков, снижаемся под облачную палубу.','Mountain Tower, Azura 217, above the deck, descending below the cloud layer.','pilot');
say('МИССИЯ: '+m.name+'. Снижайтесь — аэродром под облаками.','ap');}
return;
}
const target=aimW.clone().addScaledVector(axWorld,-S.interceptDist),delta=target.clone().sub(S.pos),hd=Math.hypot(delta.x,delta.z),hdg=dirHdg(delta);
setAttitude(hdg,2,0);S.vel.copy(hdgDir(hdg)).multiplyScalar(m.speed);S.vel.y=clamp(delta.y/Math.max(hd/m.speed,1),-4,2);if(!isMountain())S.vel.add(carrier.vel);
S.throttle=S.diff==='real'?.36:.24;S.apThrI=S.throttle;S.gear=true;S.flaps=2;S.hook=!isMountain();S.at=S.diff!=='real';S.trim=null;
S.radioFlags={marshal:true,three:true,ball:true};S.radioCall=5;
setFreq(isMountain()?'TOWER':'MARSHAL');
radio(isMountain()?'ВЫШКА':'МАРШАЛ','Азура двести семнадцатый, миссия «'+m.name+'». Следуйте к точке перехвата, затем курс '+Math.round(course)+', глиссада три и пять.','217, proceed to the intercept point, then establish on the approach.','atc');
say('МИССИЯ: '+m.name+'. Точка перехвата отмечена на карте.','ap');}
function startMission(id){
const keys=Object.keys(MISSIONS);if(id==='random')id=keys[Math.floor(Math.random()*keys.length)];
const m=MISSIONS[id];if(!m)return;resetFlight(m.mode,id);}
function restartFlight(){
/* A fresh attempt gets a fresh preset, wind direction and time of day. */
randomWeather(true,true);
S.missionParams=null;
if(S.mission)startMission(S.mission);else resetFlight(S.mode);
}
/* Replay of the same scene: weather is left untouched and the mission entry point is
   restored from S.missionParams, so the pilot can retry under identical conditions. */
function restartSameWeather(){
if(S.mission)startMission(S.mission);else resetFlight(S.mode);
}
const APPR_TRIM=.14;
/* Approach trim: places the jet on the 3.5° glide line to the aim point at AoA 6.2° (flaps landing, gear down).
   Airspeed is solved from lift = weight·cos(3.5°) at that AoA, taking steady wind and carrier motion into account,
   so the FPM starts on the boresight instead of ~50 km/h fast at idle thrust. */
function stabilizedApproach(dist){
S.pos.copy(sternW).addScaledVector(axWorld,-dist);S.pos.y=aimW.y+dist*TAN35;
const w0=hdgDir(S.windDir).multiplyScalar(-S.wind),A0=carrier.vel.clone().sub(w0);
const vT=Math.sqrt(2*massNow()*G*Math.cos(3.5*D2R)/(airDensity()*WING*(CL0[2]+CLA*.108)));
const dirG=axWorld.clone().multiplyScalar(Math.cos(3.5*D2R));dirG.y=-SIN35;
const ad=A0.dot(dirG),vRel=-ad+Math.sqrt(Math.max(0,ad*ad-A0.lengthSq()+vT*vT));
const va=A0.addScaledVector(dirG,vRel);
/* Yaw follows the air-relative velocity (crab), so sideslip is zero: the FPM sits on the boresight line vertically and shows only crosswind drift horizontally. */
setAttitude(dirHdg(va),Math.atan2(va.y,Math.hypot(va.x,va.z))*R2D+6.2,0);
S.vel.copy(va).add(w0);S.omega.set(0,0,0);
S.throttle=S.diff==='real'?.35:APPR_TRIM;S.apThrI=S.throttle;S.gear=true;S.flaps=2;}

function resetFlight(mode,missionId=null){
REPLAY.active=false;REPLAY.frames.length=0;REPLAY.lastSample=-Infinity;S.trip=null;document.body.classList.remove('replay');resetCrashFade();
resetYokeAudio();resetAutopilotConfig();phoneStallLatched=false;phoneDangerLatched=false;clearContrail();
resetTakeoff();resetFailure();S.reverse=false;
const mtn=mode==='takeoff'||mode==='mountain'||mode==='mountain-short'||mode==='mountain-long'||mode==='mountain-above';
setScenario(mtn?'mountain':'carrier');S.mode=mode;S.mission=missionId;S.missionCaptured=false;S.interceptDist=0;S.started=true;S.paused=false;S.crashed=false;S.onDeck=false;S.trapped=false;S.trapWire=-1;S.touch=null;S.resultShown=false;S.finished=false;
S.bounces=0;S.runout=0;S.doneT=0;S.runwayYaw=0;S.runwaySlip=0;S.gsSamples=0;S.gsSum=0;resetDebrief();S.maxG=0;S.minG=9;S.maxBank=0;S.callouts={};S.goAround=false;S.circuit=null;
S.omega.set(0,0,0);S.brakes=false;S.spdBrk=false;S.spdBrkLever=0;S.spdBrkPos=0;S.spdBrkArmFault=false;S.flapLeverPos=S.flaps;S.engOut=0;S.stall=false;S.shake=0;S.lookYaw=0;S.trapCamDone=false;S.prevLocal=null;
S.gSm=1;S.gx=0;S.locT=0;S.gState='';
/* A/T is ON by default in every mission; the autopilot (AP) is a separate system and stays OFF until Z. */
S.at=S.diff!=='real';S.trim=null;S.baro=1013;S.ap=false;S.apMode='OFF';
S.apThrI=.2;S.fuel=FUEL_CAP;S.fuelUsed=0;
S.radioFlags={};S.radioCall=0;
RADIO.queue.length=0;stopSpeech();$('radioLog').innerHTML='';setFreq('APPROACH');
fieldFrame();carrier.pos.set(0,0,0);carrier.speed=isMountain()?0:10;updateCarrierFrame();
if(!isMountain())alignWind();
mountainGroup.visible=isMountain();cg.visible=!isMountain();escort.visible=!isMountain();wake.visible=!isMountain();
showField();
if(isMountain()){mountainGroup.add(iflols);iflols.position.set(C_A.x+axLoc.x*105-axPerp.x*42,MT_Y+3.2,C_A.z+axLoc.z*105-axPerp.z*42);iflols.rotation.y=runwayAngle;}
else{cg.add(iflols);iflols.position.set(-40,DECK_Y+3.2,62);iflols.rotation.y=0;}
helo.visible=S.details&&!isMountain();freighter.visible=S.details&&!isMountain();gulls.forEach(b=>b.s.visible=S.details&&!isMountain());
wires.forEach(w=>{w.mesh.visible=true;w.line.visible=false;});
jet.g.visible=true;blob.visible=true;
P_POOL.forEach(p=>{p.life=0;p.s.visible=false;});
WRECKAGE.forEach(d=>{scene.remove(d.mesh);d.mesh.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});});WRECKAGE.length=0;
$('callout').classList.remove('show');$('ticker').innerHTML='';$('gTag').classList.remove('show');
if(mode==='takeoff'){
startTakeoff();
}else if(mode==='mountain'){
stabilizedApproach(5000);S.hook=false;
radio('ВЫШКА','Азура двести семнадцатый, горный аэродром, полоса два шесть, ветер '+S.windDir+' градусов, '+Math.round(S.wind*1.94384)+' узлов. Полоса свободна.','217, Mountain Tower, runway 26, cleared to land.','atc');
radio('ЭКИПАЖ','Полоса два шесть, заход по глиссаде три и пять, шасси выпущено.','217, runway 26, established on final.','pilot');
}else if(mode==='mountain-short'){
stabilizedApproach(3000);S.hook=false;
setFreq('TOWER');
radio('ВЫШКА','Азура двести семнадцатый, горный аэродром, полоса два шесть, ветер '+S.windDir+' градусов, '+Math.round(S.wind*1.94384)+' узлов. Три километра, короткий финал, полоса свободна.','217, Mountain Tower, runway 26, three kilometres, short final, cleared to land.','atc');
radio('ЭКИПАЖ','Полоса два шесть, короткий финал, шасси выпущено.','217, runway 26, short final, gear down.','pilot');
}else if(mode==='mountain-long'){
S.pos.copy(sternW).addScaledVector(axWorld,-8000);S.pos.y=aimW.y+8000*TAN35+60;
S.pos.y=Math.max(S.pos.y,mountainGround(wToCarrier(S.pos))+GEAR_H+320);
setAttitude(course,1,0);
S.vel.copy(axWorld).multiplyScalar(110);
S.throttle=S.diff==='real'?.45:.3;S.apThrI=S.throttle;S.gear=false;S.flaps=1;S.hook=false;
setFreq('TOWER');
radio('ВЫШКА','Азура двести семнадцатый, горный аэродром, полоса два шесть. Заход с восьми километров, курс посадки '+Math.round(course)+' градусов. Полоса свободна.','217, Mountain Tower, runway 26, eight-kilometre approach, cleared to land.','atc');
radio('ЭКИПАЖ','Вышка, Азура двести семнадцатый, заход с восьми километров на полосу два шесть.','Mountain Tower, Azura 217, eight-kilometre approach, runway 26.','pilot');
}else if(mode==='mountain-above'){
setupMission('mountain-above');
}else if(mode==='carrier-above'){
setupMission('carrier-above');
}else if(mode==='short'){
stabilizedApproach(3000);S.hook=true;
setFreq('LSO');
radio('ПОСАДКА','Двести семнадцатый, короткий финал, шарик вижу. Ветер '+S.windDir+' градусов, '+Math.round(S.wind*1.94384)+' узлов. Палуба свободна.','217, short final, ball in sight, deck clear.','lso');
radio('ЭКИПАЖ','Двести семнадцатый, Сиа-Лайнер, шарик, остаток четыре и два.','217, Sea-Liner, ball, four point two.','pilot');
}else{
const far=mode==='far'?14000:8000;
S.pos.copy(sternW).addScaledVector(axWorld,-far);S.pos.y=aimW.y+far*TAN35+60;
setAttitude(course,1,0);
S.vel.copy(axWorld).multiplyScalar(110);S.vel.add(carrier.vel);
S.throttle=S.diff==='real'?.45:.3;S.apThrI=S.throttle;S.gear=false;S.flaps=1;S.hook=false;
setFreq('APPROACH');
radio('КРУГ','Азура двести семнадцатый, Круг, радиолокационный контакт. Ожидайте посадку на авианосец, курс посадки двести пятьдесят девять.','Azura 217, Approach, radar contact. Expect CVN-76, bearing 259.','atc');
radio('ЭКИПАЖ','Круг, Азура двести семнадцатый, ожидаю авианосец, двести пятьдесят девять.','Approach, Azura 217, expect carrier, 259.','pilot');
radio('КРУГ','Двести семнадцатый, снижайтесь и выдерживайте три тысячи, скорость сто восемьдесят. Давление '+S.qnh+' гектопаскаль.','217, descend and maintain three thousand, speed 180.','atc');
radio('ЭКИПАЖ','Снижаюсь три тысячи, сто восемьдесят, давление '+S.qnh+', двести семнадцатый.','Descend three thousand, 180, 217.','pilot');
}
if(missionId&&missionId!=='mountain-above'&&missionId!=='carrier-above')setupMission(missionId);
S.gearPos=S.gear?1:0;S.flapPos=S.flaps;S.flapLeverPos=S.flaps;S.spdBrkPos=S.spdBrkLever||0;S.hookPos=S.hook?1:0;
S.n1=20+S.throttle*80;S.egt=350+S.n1*3.4;S.fuelUsed=0;S.fuelFlow=0;S.vsSm=S.vel.y;S.radAlt=radioAltitude();
S.camPos.copy(S.pos).add(V3(30,10,40));S.flybyInit=false;
$('briefing').classList.remove('show');$('result').classList.remove('show');$('pauseOv').classList.remove('show');
setCam('cockpit');syncPanel();initAudio();}

const _f=V3(),_u=V3(),_r=V3(),_va=V3(),_dir=V3(),_lift=V3(),_tmp=V3(),_q=new THREE.Quaternion();
function windVec(){const w=hdgDir(S.windDir).multiplyScalar(-S.wind);
const gust=S.wind*.10+S.turbulence*4.2,t=S.time;
w.x+=(Math.sin(t*.71)+Math.sin(t*1.93+1.4)*.45+Math.sin(t*4.17)*.16)*gust;
w.z+=(Math.cos(t*.53)+Math.sin(t*1.47+2.1)*.5+Math.cos(t*3.71)*.18)*gust;
w.y+=(Math.sin(t*1.13)+Math.sin(t*2.87+.7)*.35)*S.turbulence*2.3;
if(!isMountain())airwake(w,t);
return w;}
/* Ship airwake ("burble"): a downdraught and chop just behind the ramp, a weak updraught further out.
   Grows with the wind over the deck (natural wind plus 10 m/s of ship speed). */
function airwake(w,t){
const rel=S.pos.clone().sub(sternW),aft=-rel.dot(axWorld),side=rel.dot(axRight),h=S.pos.y-DECK_Y;
if(aft<-40||aft>480||Math.abs(side)>120||h>90||h<0)return;
const g=(x,c,s)=>Math.exp(-(((x-c)/s)**2));
const wod=Math.max(0,10-hdgDir(S.windDir).multiplyScalar(-S.wind).dot(axWorld));
const k=Math.min(1.4,wod/18)*g(side,0,45)*g(h,20,28)*(S.ap?.4:S.diff==='arcade'?.6:1);
w.y+=k*(-3.2*g(aft,120,90)+1.2*g(aft,340,80));
const chop=k*g(aft,110,150)*1.8;
w.y+=chop*Math.sin(t*5.3)*Math.sin(t*2.2+1);
w.addScaledVector(axRight,chop*Math.sin(t*3.9+.6));
w.addScaledVector(axWorld,chop*.8*Math.sin(t*4.6+2));}
function thrustN(t){const real=S.diff==='real';return ((real?4000:8000)+(real?58000:172000)*Math.pow(clamp(t,0,1),1.4))*clamp(airDensity()/RHO,.55,1)*(S.fuel>0?1:0);}
function updateSystems(dt){
const target=S.fuel>0&&S.engOut!==3?20+S.throttle*80:0,tau=target>S.n1?.72:1.25;
S.n1=lerp(S.n1,target,1-Math.exp(-dt/tau));S.egt=lerp(S.egt,310+S.n1*4.1,1-Math.exp(-dt*.8));
/* Twin-engine flow: about 0.58 kg/s at approach N1 (~44%) and 3.2 kg/s at takeoff N1 (100%). One engine out halves the flow. */
S.fuelFlow=S.fuel>0?(0.07+1.5*Math.pow(S.n1/100,2.5))*(2-((S.engOut&1)+(S.engOut>>1)))+(S.antiIce?.06:0):0;
S.fuel=Math.max(0,S.fuel-S.fuelFlow*dt);S.fuelUsed=FUEL_CAP-S.fuel;
const w=windVec(),rho=airDensity(),tas=S.vel.clone().sub(w).length();
S.tas=tas*1.94384;S.ias=tas*Math.sqrt(rho/RHO)*1.94384;S.gs=Math.hypot(S.vel.x,S.vel.z)*1.94384;
S.vsSm=lerp(S.vsSm,S.vel.y,1-Math.exp(-dt*3));S.radAlt=radioAltitude();
S.headwind=-w.dot(axWorld);S.crosswind=w.dot(axRight);
}
function updateMission(){
if(!S.mission||S.missionCaptured||S.crashed||S.onDeck||S.trapped)return;
const mi=missionInfo(),f=_f.set(0,0,-1).applyQuaternion(S.quat),hdgErr=Math.abs(wrap180(course-dirHdg(f)));
if(mi.along<-700&&mi.along>-6000&&Math.abs(mi.lat)<45&&Math.abs(mi.gsErr)<.55&&hdgErr<14){
S.missionCaptured=true;S.radioFlags.roger=false;
radio(isMountain()?'ВЫШКА':'ПОСАДКА',isMountain()?'Двести семнадцатый, глиссаду и осевую заняли. Продолжайте к полосе два шесть, перед порогом выравнивание.':'Двести семнадцатый, глиссаду и осевую заняли. Продолжайте к палубе, без выравнивания.','217, established on final, continue.','atc');
say('ГЛИССАДА ЗАХВАЧЕНА • Продолжайте посадку','good');}}
/* ===== Autopilot (AP): localizer/glideslope capture, flare on the mountain runway, no flare on the carrier,
   automatic go-around near minimums, climb/level-off and runway rollout. A/T remains a separate AoA throttle loop. ===== */
const AP_APPROACH_MODES=new Set(['ARM','LOC','APP']);
const AP_FLARE_ALT=12,AP_GA_MTN_ALT=MT_Y+800,AP_GA_CARRIER_ALT=650;
/* Slow AoA estimate used as pitch feed-forward in the approach modes; it lags the fast AoA change caused by pitch
   itself (which would otherwise feed back) but follows the trim AoA as the aircraft slows down for the approach. */
let apAlphaFF=.14,apHoldAlt=0;
function apModeUpdate(st){
 if(!S.ap){if(S.apMode!=='OFF')S.apMode='OFF';apAlphaFF=.14;apHoldAlt=0;return;}
 if(S.apMode==='OFF'){S.apMode='ARM';apHoldAlt=0;}
 const mtn=isMountain(),gaAlt=mtn?AP_GA_MTN_ALT:AP_GA_CARRIER_ALT;
 if(S.goAround&&AP_APPROACH_MODES.has(S.apMode)){if(!apHoldAlt)apHoldAlt=Math.max(gaAlt,S.pos.y);S.apMode='GA';}
 if(S.apMode==='ARM'&&Math.abs(st.lat)<45){S.apMode='LOC';say('Автопилот: захват курса — LOC','good');}
 if(S.apMode==='LOC'&&Math.abs(st.hErr)<6){S.apMode='APP';say('Автопилот: глиссада захвачена — APP','good');}
 if(S.apMode==='APP'&&mtn&&st.ra<=AP_FLARE_ALT&&st.along>-420){S.apMode='FLARE';say('Автопилот: выравнивание','good');}
 if(AP_APPROACH_MODES.has(S.apMode)){
   const minAlong=mtn?-900:-1200;
   if(st.along>minAlong){
     const configured=S.gear&&S.flaps===2&&(mtn||(S.hook&&S.hookPos>.8));
     const latLim=mtn?16:9,lowLim=mtn?-6:-5,highLim=mtn?14:12;
     /* Sink deviation is measured against the glideslope sink at the current ground speed, so a fast but
        on-path approach is not mistaken for an excessive sink rate. */
     const nomSink=Math.abs(st.vAlong)*TAN35;
     const sinkBad=S.vs<-(nomSink+(mtn?2.5:2.8))||S.vs<-9;
     /* Carrier: no flare is flown, so the wings-level touchdown point is very sensitive to a small height error over
        the deck. From about 50 m altitude inward, an approach that is clearly above the biased glide line would
        touch long past the wires, and one far below it would land short or bounce; go around while there is still
        height to climb away. */
     const nearDeck=!mtn&&st.along>-800&&(st.hErr>0.5||st.hErr<-4.0);
     const bad=!configured||Math.abs(st.lat)>latLim||st.hErr<lowLim||st.hErr>highLim||S.ias<95||S.ias>180||sinkBad||nearDeck;
     if(bad){apHoldAlt=Math.max(gaAlt,S.pos.y);goAround();S.apMode='GA';}
   }
 }
}
/* Mountain terrain floor ahead of the aircraft (along and slightly ahead of the velocity vector). Flat valley/runway
   floor (MT_Y) is ignored so a normal approach can descend to the runway; real ridges raise the floor. */
function apTerrainFloor(){
 if(!isMountain())return -1e9;
 let maxG=MT_Y;
 for(let i=0;i<=8;i++){
  const tt=i*.55;
  const loc=wToCarrier({x:S.pos.x+S.vel.x*tt,y:S.pos.y,z:S.pos.z+S.vel.z*tt});
  const g=mountainGround(loc);
  if(g>maxG)maxG=g;
 }
 return maxG>MT_Y+15?maxG+60:-1e9;
}
function apGuidance(dt,st){
 const mtn=isMountain();
 let mode=S.apMode,gammaCmd=0,alphaRef=.14,bankCmd=0;
 if(mode==='ARM'||mode==='LOC'||mode==='APP'){
   /* Lateral path: fly a collision course to the mission intercept point until it is captured, then hold the
      runway/deck centreline with a damped cross-track controller (also used for all direct starts). */
   const targetAlong=(S.mission&&!S.missionCaptured)?-Math.max(S.interceptDist,500):0;
   let aLatCmd,bankMax;
   if(targetAlong<0&&st.along<targetAlong-150){
     const remain=Math.max(targetAlong-st.along,150);
     const vLatCmd=clamp(-st.lat*clamp(st.vAlong/remain,0,.3),-40,40);
     aLatCmd=clamp((vLatCmd-st.vLat)/1.2,-6.2,6.2);
     bankMax=34*D2R;
   }else{
     aLatCmd=clamp(-st.lat*.14-st.vLat*.7,-5,5);
     bankMax=(mode==='ARM'?30:24)*D2R;
   }
   bankCmd=clamp(Math.atan2(aLatCmd,G),-bankMax,bankMax);
   /* Vertical path: 3.5° glideslope; above it allow a steeper descent to rejoin (including the high cloud-deck starts).
      Descent is limited to a safe flight-path angle so a clean aircraft above the glide never dives or overspeeds. */
   apAlphaFF+=(clamp(st.aoa,-.16,.22)-apAlphaFF)*(1-Math.exp(-dt*.5));
   if(st.hErr<-2)apAlphaFF+=(APPR_TRIM-apAlphaFF)*(1-Math.exp(-dt*.35));
   alphaRef=apAlphaFF;
   const extraMax=st.hErr>80?10:6;
   const vyGlide=-st.vAlong*TAN35;
   /* Carrier: aim the last few hundred metres slightly below the nominal 3.5° line (about one metre over the deck),
      which puts the wings-level touchdown between the second and third wires with margin on both sides. */
   const pathBias=mtn?0:-1.4*smooth(-4000,-1200,st.along);
   const hErrCtl=st.hErr-pathBias;
   /* Glideslope law: vertical speed command from path error, converted to air-relative flight-path angle with airspeed. */
   const vyCmd=vyGlide-clamp(.12*hErrCtl,-4,extraMax)-clamp(.45*(st.vs-vyGlide),-3,3);
   gammaCmd=clamp(Math.asin(clamp(vyCmd/Math.max(st.V,20),-.45,.45)),-.125,.12);
 }else if(mode==='FLARE'){
   /* Mountain flare: gently reduce sink to ~0.5 m/s over the runway threshold; no flare is ever done on the carrier.
      The measured AoA is used directly here so pitch follows the flare command without the approach feed-forward lag. */
   alphaRef=clamp(st.aoa,-.16,.22);
   const vLatCmd=clamp(-st.lat*.12,-6,6);
   const aLatCmd=clamp((vLatCmd-st.vLat)/1.5,-2.5,2.5);
   const bankMax=6*D2R;
   bankCmd=clamp(Math.atan2(aLatCmd,G),-bankMax,bankMax);
   const sinkCmd=.42+.25*Math.max(0,st.ra);
   const vyCmd=-sinkCmd-clamp(.35*(st.vs+sinkCmd),-2,2);
   gammaCmd=clamp(Math.asin(clamp(vyCmd/Math.max(st.V,20),-.45,.45)),-.12,.1);
   S.throttle=clamp(.04+Math.max(0,st.ra)*.01,.04,.14);S.apThrI=S.throttle;
 }else if(mode==='GA'||mode==='HOLD'){
   const aLatCmd=clamp(-st.lat*.12-st.vLat*.65,-4.5,4.5);
   const bankMax=24*D2R;
   bankCmd=clamp(Math.atan2(aLatCmd,G),-bankMax,bankMax);
   if(!apHoldAlt)apHoldAlt=Math.max(mtn?AP_GA_MTN_ALT:AP_GA_CARRIER_ALT,S.pos.y);
   const targetAlt=apHoldAlt;
   if(mode==='GA'&&S.pos.y>=targetAlt-30){S.apMode='HOLD';mode='HOLD';S.apThrI=.5;say('Автопилот: горизонт, высота '+Math.round(targetAlt-MT_Y)+' м','good');}
   if(mode==='GA'){
     gammaCmd=mtn?.28:.20;alphaRef=.12;
     S.throttle=1;S.apThrI=1;
   }else{
     const vyCmd=clamp((targetAlt-S.pos.y)*.35-S.vs*.35,-5,7);
     gammaCmd=Math.atan2(vyCmd,Math.max(st.vAlong,25));alphaRef=.12;
     const err=(150-S.ias)/100;
     S.apThrI=clamp(S.apThrI+err*.55*dt,.05,.95);
     S.throttle=clamp(S.apThrI+err*.7,.04,1);
   }
 }else{
   bankCmd=0;gammaCmd=0;alphaRef=.12;
   if(mode==='ROLLOUT'){S.throttle=0;S.apThrI=0;}
 }
 /* Terrain avoidance: never let the AP descend into mountain relief ahead of the aircraft (approach, GA or hold). */
 if(mode!=='FLARE'&&mode!=='ROLLOUT'){
   const floor=apTerrainFloor();
   if(floor>-1e8){
     const vMin=(floor-S.pos.y)/3;
     gammaCmd=Math.max(gammaCmd,Math.asin(clamp(vMin/Math.max(st.V,25),-.12,.22)));
   }
 }
 const tz=clamp(2.6*(st.bank-bankCmd)-.35*S.omega.z,-st.maxR,st.maxR);
 let pitchCmd=gammaCmd+alphaRef;
 pitchCmd=Math.min(pitchCmd,st.gammaAir+.22);
 const tx=clamp(2.4*(pitchCmd-st.pitchNow)-.22*S.omega.x,-st.maxP,st.maxP);
 const ty=clamp(-G*Math.tan(st.bank)/Math.max(st.V,30)-S.beta*2.5*st.auth,-st.maxY,st.maxY);
 return {tx,ty,tz};
}
let phoneStallLatched=false,phoneDangerLatched=false;
/* Haptic "danger" is latched: a steady normal approach must stay silent. */
function checkPhoneDanger(){
if(!inFlight()||S.onDeck||S.trapped||S.crashed||(S.takeoff&&S.takeoff.phase!=='done')){phoneDangerLatched=false;return;}
const ra=S.radAlt,vs=S.vs;
const danger=(ra<45.72&&!S.gear&&vs<-.5)||(ra<121.92&&vs<-6.4)||(ra<182.88&&vs<-12);
if(danger&&!phoneDangerLatched)vibratePhone('warning');
phoneDangerLatched=danger;}
function stepPhysics(dt){
S.time+=dt;
carrier.pos.addScaledVector(hdgDir(carrier.heading),carrier.speed*dt);
escort.position.addScaledVector(hdgDir(200),7*dt);
updateCarrierFrame();radar.rotation.y+=dt*1.4;
recordReplayFrame();
if(S.crashed)return;
updateSystems(dt);
checkPhoneDanger();
updatePapi();
failureStep(dt);
if(takeoffStep(dt))return;
if(S.onDeck||S.trapped){deckDynamics(dt);return;}
if(S.ap)autopilotConfig(dt);
const ctl=readControls(dt);
_f.set(0,0,-1).applyQuaternion(S.quat);_u.set(0,1,0).applyQuaternion(S.quat);_r.set(1,0,0).applyQuaternion(S.quat);
const wv=windVec(),rho=airDensity();
_va.copy(S.vel).sub(wv);
const V=Math.max(_va.length(),.1);_dir.copy(_va).divideScalar(V);
const q=.5*rho*V*V;
S.aoa=Math.atan2(-_va.dot(_u),_va.dot(_f));S.beta=Math.atan2(_va.dot(_r),_va.dot(_f));
const auth=clamp(q/2600,.12,1.25),arcade=S.diff==='arcade';
const maxP=(arcade?.2:.16)*auth,maxR=(arcade?.5:.4)*auth,maxY=.12*auth;
const bank=-Math.asin(clamp(_r.y,-1,1));S.maxBank=Math.max(S.maxBank,Math.abs(bank*R2D));
let tx=ctl.pitch*maxP,ty=-ctl.yaw*maxY,tz=-ctl.roll*maxR;
ty+=-S.beta*1.6*auth;{/* arcade: trimmed automatically; realism: the pilot trims with [ and ] */
const auto=S.gear&&S.flaps===2?.108:.06;
if(arcade||S.trim===null)S.trim=auto;
else if(S.ap)S.trim=clamp(S.aoa,0,.18); /* autopilot leaves the jet in trim */
else S.trim=clamp(S.trim+((S.keys['BracketRight']?1:0)-(S.keys['BracketLeft']?1:0))*.018*dt,0,.18);
tx+=-(S.aoa-S.trim)*.25*auth;}ty+=-Math.sin(bank)*.25*auth;
if(arcade&&Math.abs(ctl.roll)<.05)tz+=bank*.5;
tx+=Math.sin(S.time*3.17)*S.turbulence*.010*auth;tz+=Math.sin(S.time*2.43+1.2)*S.turbulence*.025*auth;
/* One engine out: half the total thrust and a yaw/roll moment towards the dead engine (rudder needed to compensate). */
const T=thrustN((S.n1-20)/80)*(1-.5*((S.engOut&1)+(S.engOut>>1)));
if(S.engOut===1||S.engOut===2){const asym=.16*auth*clamp((S.diff==='real'?2.8:1)*T/(massNow()*G),0,1.2),side=S.engOut===1?1:-1,held=clamp(side*ctl.yaw*maxY,0,asym);
ty+=side*asym;tz+=side*(asym-held)*.55;}
const stallAoA=.26;S.stall=S.aoa>stallAoA*.8&&V>25;
if(S.stall!==phoneStallLatched){if(S.stall)vibratePhone('stall');phoneStallLatched=S.stall;}
if(S.aoa>stallAoA){const b=(S.aoa-stallAoA)*2;tx+=(Math.random()-.5)*b*.6;tz+=(Math.random()-.5)*b;}
/* Autopilot guidance owns the flight controls while engaged; A/T stays an independent AoA throttle loop except in
   AP modes that control thrust themselves (flare, go-around, hold, rollout). */
const apThr=S.ap&&(S.apMode==='FLARE'||S.apMode==='GA'||S.apMode==='HOLD'||S.apMode==='ROLLOUT');
if(S.ap){
 const toAimA=S.pos.clone().sub(aimW),alongA=toAimA.dot(axWorld),latA=toAimA.dot(axRight);
 _tmp.copy(S.vel).sub(carrier.vel);
 const apSt={along:alongA,lat:latA,vAlong:_tmp.dot(axWorld),vLat:_tmp.dot(axRight),vs:_tmp.y,
   hErr:S.pos.y-(aimW.y-alongA*TAN35),ra:radioAltitude(),
   gammaAir:Math.asin(clamp(_dir.y,-1,1)),pitchNow:Math.asin(clamp(_f.y,-1,1)),
   bank,V,auth,maxP,maxR,maxY,aoa:S.aoa};
 apModeUpdate(apSt);
 const ag=apGuidance(dt,apSt);tx=ag.tx;ty=ag.ty;tz=ag.tz;
}
const k=1-Math.exp(-4.5*dt);
S.omega.x=lerp(S.omega.x,tx,k);S.omega.y=lerp(S.omega.y,ty,k);S.omega.z=lerp(S.omega.z,tz,k);
_q.set(S.omega.x*dt/2,S.omega.y*dt/2,S.omega.z*dt/2,1);S.quat.multiply(_q).normalize();
/* Manual flight: A/T holds 121 kt and never pulls the engines to idle. With the autopilot the AoA loop stays. */
if(S.at&&S.ap&&!apThr){const err=S.aoa-.14;S.apThrI=clamp(S.apThrI+err*1.2*dt,.05,.95);S.throttle=clamp(S.apThrI+err*2.5,.05,.95);}
else if(S.at&&!S.ap&&!S.goAround){const err=121-S.ias;S.apThrI=clamp(S.apThrI+err*.004*dt,.1,.9);S.throttle=clamp(S.apThrI+err*.035,.1,.95);}
const fi=Math.floor(S.flapPos),fj=Math.min(2,fi+1),ft=S.flapPos-fi,cl0=lerp(CL0[fi],CL0[fj],ft),flapCD=lerp(FLAP_CD[fi],FLAP_CD[fj],ft);
let CL=cl0+CLA*S.aoa-(S.spdBrk?.3:0);
if(S.aoa>stallAoA)CL=(cl0+CLA*stallAoA)*Math.max(arcade?.5:.3,1-(S.aoa-stallAoA)*3);
if(S.aoa<-.2)CL=Math.max(CL,-.8);
const hAbove=S.pos.y-surfaceUnder().y;
if(hAbove<14&&hAbove>0)CL*=1+.1*(1-hAbove/14);
const CD=.024+flapCD+S.gearPos*.025+(S.spdBrk?.07:0)+.05*CL*CL+Math.abs(S.beta)*.05+.006*((S.engOut&1)+(S.engOut>>1)); /* windmilling fans drag */
if(S.ap&&S.engOut===3)disconnectAP('Оба двигателя остановлены — планируйте вручную');
const L=q*WING*CL,D=q*WING*CD,m=massNow();
_lift.crossVectors(_r,_dir).normalize();
const acc=_tmp.set(0,-G,0);
acc.addScaledVector(_lift,L/m);acc.addScaledVector(_dir,-D/m);acc.addScaledVector(_f,T/m);
S.gload=clamp(L/(m*G),-4,9);S.maxG=Math.max(S.maxG,S.gload);S.minG=Math.min(S.minG,S.gload);
if(S.gload>6){crash('Разрушение конструкции: перегрузка больше 6 g','air');return;}
S.vel.addScaledVector(acc,dt);S.pos.addScaledVector(S.vel,dt);S.vs=S.vel.y;
S.overspeed=S.ias>330;if(S.ias>425){crash('Превышение предельной скорости','air');return;}
checkCollisions();if(!S.crashed)updateMission();
sampleDebrief();
const toAim=S.pos.clone().sub(aimW),along=toAim.dot(axWorld);
if(along<0&&along>-2200){
const hd=Math.hypot(toAim.x,toAim.z),gsErr=Math.atan2(S.pos.y-aimW.y,Math.max(hd,1))*R2D-3.5;
S.gsSum+=gsErr*gsErr;S.gsSamples++;}}
function deckDynamics(dt){
if(isMountain()){runwayDynamics(dt);return;}
readControls(dt);
if(S.trapped){
S.gx=30/G;
S.deckSpeed=Math.max(carrier.speed,S.deckSpeed-30*dt);
S.deckS+=(S.deckSpeed-carrier.speed*.99)*dt;
S.runout=S.deckS-WIRES[S.trapWire];
S.deckLat=lerp(S.deckLat,0,1-Math.exp(-4*dt));
if(S.runout>112){crash('Обрыв троса аэрофинишёра — зацеп на слишком большой скорости','deck');return;}
placeOnDeck();
const w=wires[S.trapWire];
const hookW=S.pos.clone().addScaledVector(_f.set(0,0,-1).applyQuaternion(S.quat),-5).add(V3(0,-1.6,0));
const hl=wToCarrier(hookW);
const e1=V3(w.p.x-axPerp.x*12.5,DECK_Y+.32,w.p.z-axPerp.z*12.5);
const e2=V3(w.p.x+axPerp.x*12.5,DECK_Y+.32,w.p.z+axPerp.z*12.5);
w.line.geometry.setFromPoints([e1,V3(hl.x,Math.max(hl.y,DECK_Y+.2),hl.z),e2]);
if(S.deckSpeed<=carrier.speed+.3){S.gx=0;if(!S.finished){S.doneT+=dt;if(S.doneT>1.4)finishTrap();}}
return;}
S.gx=0;
const thr=thrustN((S.n1-20)/80)*(1-.5*((S.engOut&1)+(S.engOut>>1)));
let acc=thr/massNow()-.6;
if(S.brakes)acc-=6;
S.deckSpeed=Math.max(0,S.deckSpeed+acc*dt);
const prevS=S.deckS;
S.deckS+=(S.deckSpeed-carrier.speed*.99)*dt;
S.deckLat=lerp(S.deckLat,0,1-Math.exp(-2.5*dt));
placeOnDeck();
if(S.hook&&S.hookPos>.8){
for(let i=0;i<WIRES.length;i++){
if(prevS<WIRES[i]&&S.deckS>=WIRES[i]&&Math.abs(S.deckLat)<10.5){trapStart(i);return;}}}
if(S.deckS>axLen-4){
if(S.deckSpeed>60){
S.onDeck=false;S.pos.y+=.6;
setAttitude(course,4,0);
S.vel.copy(axWorld).multiplyScalar(S.deckSpeed).add(carrier.vel);
S.bounces++;
radio('ПОСАДКА','Двести семнадцатый, болтер, болтер! Набирайте вдоль наклонной палубы!','217, bolter! Climb the angled deck.','warn');
sndWave();flashWave();S.radioFlags={};
}else crash('Не хватило скорости для схода с палубы — самолёт скатился в море','water');}
if(S.deckS<2&&S.deckSpeed<carrier.speed+2)crash('Самолёт скатился с кормы палубы','water');}
function runwayDynamics(dt){
const ctl=readControls(dt);
S.gx=0;
/* Snowy runway: lower grip makes the jet slide slightly through turns and after releasing the wheel. */
const snowy=S.precipKind==='snow'&&S.precip>=.02?clamp(S.precip/.75,0,1):0;
const thr=thrustN((S.n1-20)/80)*(1-.5*((S.engOut&1)+(S.engOut>>1)));
let acc=(S.reverse?-.4:1)*thr/massNow()-.45;
/* wet and snowy surfaces reduce braking; spoilers add drag and put weight on the wheels */
if(S.spdBrk)acc-=.8;
if(S.brakes)acc-=5.5*(1-.16*snowy)*(1-.35*(S.wet||0))*(S.spdBrk?1:.8);
if(S.reverse&&S.deckSpeed<15){S.reverse=false;S.throttle=0;}
S.deckSpeed=Math.max(0,S.deckSpeed+acc*dt);
const steer=clamp(ctl.yaw+ctl.roll,-1,1),turnAuthority=.055/(1+S.deckSpeed/100)*(1-.15*snowy);
const targetYaw=steer*turnAuthority,prevYaw=S.runwayYaw;
S.runwayYaw=lerp(S.runwayYaw,targetYaw,1-Math.exp(-2.2*(1-.38*snowy)*dt));
if(snowy>0){
/* Body-frame side slip: rotating the nose leaves momentum along the old path; weak lateral grip lets it fade slowly. */
const yawRate=(S.runwayYaw-prevYaw)/dt,grip=1.7*(1-.78*snowy);
S.runwaySlip=clamp(S.runwaySlip+(-S.deckSpeed*yawRate-grip*S.runwaySlip)*dt,-3.5,3.5);
}else S.runwaySlip=0;
S.deckS+=S.deckSpeed*Math.cos(S.runwayYaw)*dt;
S.deckLat+=(S.deckSpeed*Math.sin(S.runwayYaw)+S.runwaySlip*Math.cos(S.runwayYaw))*dt;
S.runout=Math.max(0,S.deckS-S.touch.s);
placeOnDeck();
/* Leaving the runway onto the flat airfield grass is normal taxiing, not an incident.
   Only real obstacles end the rollout: mountain slopes around the valley and the island shore. */
const gx=C_A.x+axLoc.x*S.deckS+axPerp.x*S.deckLat,gz=C_A.z+axLoc.z*S.deckS+axPerp.z*S.deckLat;
if(mountainGround({x:gx,z:gz})>MT_Y+1.5){crash('Столкновение с горным рельефом','deck');return;}
if(Math.hypot(gx,gz)>2950){crash('Выкат за пределы аэродрома — самолёт съехал в воду','water');return;}
if(S.deckSpeed<.25){S.deckSpeed=0;S.runwaySlip=0;S.gx=0;if(S.ap&&S.apMode==='ROLLOUT')disconnectAP('Автопилот отключён — пробег завершён');if(!S.finished){S.doneT+=dt;if(S.doneT>1.2){S.finished=true;sndGood();flash('#3ddc84',.15);say(S.field?'Полная остановка. Мозес-Лейк, полоса 32R.':'Полная остановка. Горный аэродром, полоса 26.','good');beginReplay(true);}}}}
function placeOnDeck(){
const lp=V3(C_A.x+axLoc.x*S.deckS+axPerp.x*S.deckLat,(isMountain()?MT_Y:DECK_Y)+GEAR_H,C_A.z+axLoc.z*S.deckS+axPerp.z*S.deckLat);
S.pos.copy(cToWorld(lp));
const target=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,-(course+(isMountain()?S.runwayYaw*R2D:0))*D2R,0,'YXZ'));
S.quat.slerp(target,.12);
S.vel.copy(hdgDir(course+(isMountain()?S.runwayYaw*R2D:0))).multiplyScalar(S.deckSpeed);
if(isMountain())S.vel.addScaledVector(axRight,S.runwaySlip);
S.vel.add(carrier.vel);
S.vs=0;S.aoa=0;S.stall=false;S.gload=1;}
function trapStart(i){
if(S.trapped)return;
if(S.ap)disconnectAP('Автопилот отключён — зацепление');S.trapped=true;S.onDeck=false;S.trapWire=i;S.throttle=0;S.apThrI=0;S.at=false;S.runout=0;S.doneT=0;
wires[i].mesh.visible=false;wires[i].line.visible=true;
S.shake=1.1;sndTrap();flash('#ffffff',.22);
if(!S.trapCamDone){setCam('flyby');S.trapCamDone=true;}
const words=['первый','второй','третий','четвёртый'];
radio('ПОСАДКА','Двести семнадцатый, зацеп! '+words[i]+' трос. Хороший заход.','217, trap! '+words[i]+' wire.','lso');
say('ЗАЦЕПЛЕНИЕ! '+(i+1)+'-й трос. Перегрузка '+(30/G).toFixed(1)+' g','good');
for(let j=0;j<10;j++)spawnP(S.pos.clone().add(V3(0,-1.5,0)),V3((Math.random()-.5)*8,2+Math.random()*3,(Math.random()-.5)*8),0x9aa4ae,2,.8,2,3,.5,false);
syncPanel();}
function finishTrap(){
if(S.finished)return;
S.finished=true;S.gx=0;
wires.forEach(w=>{w.mesh.visible=true;w.line.visible=false;});
sndGood();flash('#3ddc84',.15);
beginReplay(true);}
function checkCollisions(){
if(isMountain()){checkMountainCollisions();return;}
const loc=wToCarrier(S.pos),prevLoc=S.prevLocal||loc;S.prevLocal=loc.clone();
const dx=loc.x-C_A.x,dz=loc.z-C_A.z;
const s=dx*axLoc.x+dz*axLoc.z,lat=dx*axPerp.x+dz*axPerp.z;
const inStrip=s>=0&&s<=axLen&&Math.abs(lat)<=13.5;
if(prevLoc.z>165&&loc.z<=165&&loc.y<DECK_Y+1.5&&loc.x>-34&&loc.x<10&&!S.onDeck){crash('Удар в корму авианосца — глиссада была занижена','deck');return;}
if(loc.x>15&&loc.x<33&&loc.z>-48&&loc.z<-8&&loc.y>DECK_Y-1&&loc.y<DECK_Y+27){crash('Столкновение с надстройкой','deck');return;}
if(Math.abs(loc.x)<37&&Math.abs(loc.z)<166&&loc.y<DECK_Y-1.2&&loc.y>0){crash('Столкновение с бортом авианосца','deck');return;}
if(inStrip&&loc.y<=DECK_Y+GEAR_H+.06&&S.vel.y<=0&&!S.onDeck){
if(!S.gear||S.gearPos<.7){crash('Посадка на палубу без выпущенного шасси','deck');return;}
const sink=-S.vel.y;
if(sink>6.5){crash('Разрушение шасси: вертикальная скорость '+sink.toFixed(1)+' м/с при касании','deck');return;}
if(Math.abs(lat)>13){crash('Касание за краем палубы','water');return;}
if(sink>4.8&&S.bounces<1){S.bounces++;S.vel.y=sink*.3;S.pos.y=DECK_Y+GEAR_H+.1;
radio('ПОСАДКА','Двести семнадцатый, подскок! Держите тангаж, тягу!','217, you bounced!','warn');sndTouch();S.shake=.6;return;}
S.onDeck=true;S.deckS=s;S.deckLat=lat;S.deckSpeed=Math.max(20,S.vel.clone().sub(carrier.vel).length());
S.touch={sink,speed:S.vel.clone().sub(carrier.vel).length()*1.94384,lat,s};
RADIO.queue.length=0;stopSpeech(); /* cut any leftover approach radio so it does not play over the rollout */
if(S.ap)disconnectAP('Автопилот отключён — касание палубы');
sndTouch();touchSmoke(S.pos);S.shake=Math.min(1,sink/4);flash('#ffffff',.1);
say('Касание палубы: '+sink.toFixed(1)+' м/с, '+Math.round(S.touch.speed)+' уз');
if(S.hook&&S.hookPos>.8){
for(let i=0;i<WIRES.length;i++)if(Math.abs(s-WIRES[i])<2.6&&Math.abs(lat)<10.5){trapStart(i);return;}
if(s>WIRES[3]+2.6){S.throttle=1;S.apThrI=1;S.at=false;radio('ПОСАДКА','Двести семнадцатый, крюк пропустил тросы — болтер! Полная тяга!','217, hook skipped, bolter!','warn');sndWave();flashWave();syncPanel();}
}else{S.throttle=1;S.apThrI=1;S.at=false;radio('ПОСАДКА','Двести семнадцатый, крюк убран! Болтер, уходите на второй круг!','217, hook up! Bolter!','warn');sndWave();flashWave();syncPanel();}
placeOnDeck();return;}
if(S.pos.y<1.1){crash('Падение в океан — недолёт до палубы','water');return;}}
function checkMountainCollisions(){
const loc=wToCarrier(S.pos),dx=loc.x-C_A.x,dz=loc.z-C_A.z;
const s=dx*axLoc.x+dz*axLoc.z,lat=dx*axPerp.x+dz*axPerp.z;
const onRunway=s>=0&&s<=MT_LEN&&Math.abs(lat)<=MT_WIDTH/2;
if(onRunway&&loc.y<=MT_Y+GEAR_H+.06&&S.vel.y<=0){
if(!S.gear||S.gearPos<.7){crash('Посадка на горную полосу без выпущенного шасси','deck');return;}
const sink=-S.vel.y;
if(sink>5){crash('Разрушение шасси: вертикальная скорость '+sink.toFixed(1)+' м/с при касании','deck');return;}
if(sink>3.6&&S.bounces<1){S.bounces++;S.vel.y=sink*.18;S.pos.y=MT_Y+GEAR_H+.1;sndTouch();S.shake=.6;
radio('ВЫШКА','Азура двести семнадцатый, подскок. Плавно удерживайте направление и примите последующее касание.','217, bounced landing, maintain runway alignment.','warn');return;}
S.onDeck=true;S.trapWire=-1;S.deckS=s;S.deckLat=lat;S.deckSpeed=Math.max(0,S.vel.length());S.runwayYaw=0;S.runwaySlip=0;S.doneT=0;
S.touch={sink,speed:S.vel.length()*1.94384,lat,s};
RADIO.queue.length=0;stopSpeech(); /* cut any leftover approach radio so it does not play over the rollout */
/* Landing confirmed: the tower acknowledges and clears the runway right at touchdown. */
radio('ВЫШКА','Азура двести семнадцатый, посадка зафиксирована. Снижайте скорость, освобождайте полосу влево по ближайшей дорожке.','Azura 217, landing confirmed. Reduce speed, vacate the runway to the left via the nearest taxiway.','atc');
radio('ЭКИПАЖ','Вас понял, снижаю скорость, освобождаю влево. Азура двести семнадцатый.','Roger, reducing speed, vacating left. Azura 217.','pilot');
radio('ВЫШКА','Полоса свободна. Добро пожаловать, следуйте к терминалу, стоянка 4.','Runway is clear. Welcome, taxi to the terminal, stand 4.','atc');
if(S.ap){S.apMode='ROLLOUT';S.throttle=0;S.apThrI=0;say('Автопилот: пробег — автоматическое торможение','good');}
sndTouch();touchSmoke(S.pos);S.shake=Math.min(1,sink/4);flash('#ffffff',.1);
say('Касание полосы: '+sink.toFixed(1)+' м/с, '+Math.round(S.touch.speed)+' уз. Тормоз — Пробел.','good');
placeOnDeck();return;}
if(loc.y<=mountainGround(loc)+GEAR_H){crash('Столкновение с горным рельефом','deck');}}
function crash(reason,kind){
if(S.crashed)return;
S.crashed=true;S.finished=true;S.crashReason=reason;S.crashKind=kind;S.onDeck=false;S.trapped=false;S.shake=1.6;
phoneStallLatched=false;phoneDangerLatched=false;
vibratePhone(kind==='air'?'damage':'hit');
S.gx=0;
RADIO.queue.length=0;stopSpeech();
jet.g.visible=false;blob.visible=false;
wires.forEach(w=>{w.mesh.visible=true;w.line.visible=false;});
say('КАТАСТРОФА: '+reason,'bad');
beginReplay(false);}

let lastVeil='',lastCkBlur=-1;
function updateG(dt){
S.gSm=lerp(S.gSm,S.gload,1-Math.exp(-5*dt));
const real=S.diff==='real';
const gp=Math.max(0,S.gSm),gn=Math.max(0,-S.gSm);
const t0=3,t1=real?3.7:4.2,t2=real?4.6:5.2,t3=real?5.3:5.8;
const amt=S.gOn?S.gAmt:0;
let grey=smooth(t0,t2,gp)*amt;
let black=smooth(t1,t3+0.6,gp)*amt;
const red=smooth(real?1.2:1.6,real?2.4:3.0,gn)*amt;
const pulse=.93+.07*Math.sin(S.time*7.5);
black=clamp(black*pulse,0,1);
grey=clamp(grey,0,1);
GFX.grey=grey;GFX.black=black;GFX.red=clamp(red,0,1);
GFX.blur=clamp(grey*.55+black*.85+GFX.red*.45+Math.min(S.gx,3)*.10,0,1.4)*amt;
GFX.tunnel=lerp(.95,.10,black);
if((black>.12||GFX.red>.1)&&!S.gState){S.gState='effect';sndG();}
else if(black<=.12&&GFX.red<=.1)S.gState='';
/* G-LOC */
if(inFlight()&&!S.onDeck&&!S.trapped&&gp>t3){S.locT+=dt;}else S.locT=Math.max(0,S.locT-dt*1.6);
if(S.locT>(real?1.7:2.4)){crash('G-LOC — потеря сознания от перегрузки '+gp.toFixed(1)+' g','air');return;}
/* veil */
const a=black*.94,ra=GFX.red*.55,dim=grey*.22+Math.min(S.gx,3)*.03;
const rIn=(1-black)*46+5,rOut=rIn+24+grey*10;
const bg='radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0) '+rIn.toFixed(1)+'%, rgba(0,0,0,'+a.toFixed(3)+') '+rOut.toFixed(1)+'%),'+
'radial-gradient(ellipse at 50% 52%, rgba(150,0,0,0) 34%, rgba(150,12,12,'+ra.toFixed(3)+') 100%),'+
'linear-gradient(rgba(6,8,12,'+dim.toFixed(3)+'),rgba(6,8,12,'+dim.toFixed(3)+'))';
if(bg!==lastVeil){lastVeil=bg;$('gVeil').style.background=bg;$('gVeil').style.opacity=(a>.002||ra>.002||dim>.002)?'1':'0';}
const cb=Math.round(GFX.blur*10)/10;
if(cb!==lastCkBlur){lastCkBlur=cb;$('ck').style.filter=cb>.05?'blur('+cb.toFixed(1)+'px)':'none';}
}

export {radioAltitude,missionInfo,setupMission,startMission,restartFlight,restartSameWeather,APPR_TRIM,stabilizedApproach,resetFlight,_f,_u,_r,_va,_dir,_lift,_tmp,_q,windVec,thrustN,updateSystems,updateMission,stepPhysics,deckDynamics,runwayDynamics,placeOnDeck,trapStart,finishTrap,checkCollisions,checkMountainCollisions,crash,lastVeil,lastCkBlur,updateG};

export {crash as crashAir};
