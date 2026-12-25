import * as THREE from 'three';
import {$,clamp,lerp,V3,R2D,D2R,CK_EYE_X,CK_EYE_Y,CK_EYE_Z} from './config.js';
import {S,REPLAY,GFX,isMountain,MT_Y,MT_LEN,MT_WIDTH} from './state.js';
import {camera} from './render.js';
import {carrier,wires,DECK_Y,axPerp,axLoc,C_A,axRight,updateCarrierFrame,wToCarrier,cToWorld} from './carrier.js';
import {jet,blob} from './aircraft.js';
import {touchSmoke,splash,explosion} from './fx.js';
import {setCam} from './controls.js';
import {RADIO,stopSpeech,flash,sndExplosion,sndSplash,sndTouch,sndTrap,resetWave} from './comms.js';
import {showResult} from './result.js';

function recordReplayFrame(force=false){
if(!S.started||REPLAY.active||S.resultShown)return;
if(!force&&S.time-REPLAY.lastSample<1/30)return;
REPLAY.lastSample=S.time;
REPLAY.frames.push({t:S.time,p:S.pos.clone(),q:S.quat.clone(),v:S.vel.clone(),c:carrier.pos.clone(),gear:S.gearPos,flap:S.flapPos,hook:S.hookPos,deck:S.onDeck||S.trapped,trap:S.trapped?S.trapWire:-1});
while(REPLAY.frames.length&&REPLAY.frames[0].t<S.time-7)REPLAY.frames.shift();}
function replayShot(frame,pos,side,sign){
const d=frame.v.clone();if(d.lengthSq()<.1)d.set(0,0,-1).applyQuaternion(frame.q);d.normalize();
side.set(-d.z,0,d.x);if(side.lengthSq()<.01)side.copy(axRight);else side.normalize();side.multiplyScalar(sign);
pos.copy(frame.p).addScaledVector(d,78).addScaledVector(side,62).add(V3(0,14,0));pos.y=Math.max(3,pos.y);}
function beginReplay(ok){
recordReplayFrame(true);
if(REPLAY.frames.length<2){showResult(ok);return;}
REPLAY.active=true;REPLAY.ok=ok;REPLAY.elapsed=0;REPLAY.impact=false;REPLAY.lastTrap=-1;
const frames=REPLAY.frames,first=frames[0],last=frames[frames.length-1];
REPLAY.duration=Math.max(.8,last.t-first.t);REPLAY.index=0;REPLAY.wasDeck=first.deck;
replayShot(frames[Math.floor((frames.length-1)*.38)],REPLAY.shotA,REPLAY.sideA,1);
replayShot(last,REPLAY.shotB,REPLAY.sideB,-1);
S.gload=1;S.gSm=1;S.gx=0;S.shake=0;S.paused=false;
GFX.grey=GFX.black=GFX.red=GFX.blur=0;$('gVeil').style.opacity=0;$('ck').style.filter='none';
RADIO.queue.length=0;stopSpeech();$('ticker').innerHTML='';$('callout').classList.remove('show');
resetWave();
setCam('flyby');jet.g.visible=true;blob.visible=false;S.camLook.copy(first.p);
document.body.classList.add('replay');}
function updateReplay(dt){
if(!REPLAY.active||S.paused)return;
REPLAY.elapsed+=dt;
const frames=REPLAY.frames,first=frames[0],last=frames[frames.length-1],play=Math.min(REPLAY.elapsed,REPLAY.duration),target=first.t+play;
while(REPLAY.index<frames.length-2&&frames[REPLAY.index+1].t<target)REPLAY.index++;
const a=frames[REPLAY.index],b=frames[Math.min(REPLAY.index+1,frames.length-1)],mix=clamp((target-a.t)/Math.max(.0001,b.t-a.t),0,1);
S.pos.lerpVectors(a.p,b.p,mix);S.quat.slerpQuaternions(a.q,b.q,mix);S.vel.lerpVectors(a.v,b.v,mix);
carrier.pos.lerpVectors(a.c,b.c,mix);updateCarrierFrame();
S.gearPos=lerp(a.gear,b.gear,mix);S.flapPos=lerp(a.flap,b.flap,mix);S.hookPos=lerp(a.hook,b.hook,mix);
const near=mix<.5?a:b,trap=near.trap;
wires.forEach((w,i)=>{const engaged=i===trap;w.mesh.visible=!engaged;w.line.visible=engaged;});
if(trap>=0){const w=wires[trap],hookW=S.pos.clone().add(V3(0,0,5).applyQuaternion(S.quat)).add(V3(0,-1.6,0)),hl=wToCarrier(hookW);
w.line.geometry.setFromPoints([V3(w.p.x-axPerp.x*12.5,DECK_Y+.32,w.p.z-axPerp.z*12.5),V3(hl.x,Math.max(hl.y,DECK_Y+.2),hl.z),V3(w.p.x+axPerp.x*12.5,DECK_Y+.32,w.p.z+axPerp.z*12.5)]);}
if(near.deck&&!REPLAY.wasDeck){touchSmoke(S.pos);sndTouch();}
if(trap>=0&&REPLAY.lastTrap<0)sndTrap();
REPLAY.wasDeck=near.deck;REPLAY.lastTrap=trap;
if(REPLAY.elapsed>=REPLAY.duration&&!REPLAY.impact){REPLAY.impact=true;
if(!REPLAY.ok){jet.g.visible=false;blob.visible=false;flash('#ff4757',.4);
if(S.crashKind==='water'){splash(S.pos);sndSplash();}else{explosion(S.pos,true);sndExplosion();}}}
if(REPLAY.elapsed>=REPLAY.duration+.9){
REPLAY.active=false;document.body.classList.remove('replay');
S.pos.copy(last.p);S.quat.copy(last.q);S.vel.copy(last.v);carrier.pos.copy(last.c);updateCarrierFrame();
wires.forEach(w=>{w.mesh.visible=true;w.line.visible=false;});
if(!REPLAY.ok){jet.g.visible=false;blob.visible=false;}
showResult(REPLAY.ok);}}
function updateReplayCamera(dt){
const second=REPLAY.elapsed/REPLAY.duration>=.45,local=second?(REPLAY.elapsed/REPLAY.duration-.45)/.55:REPLAY.elapsed/REPLAY.duration/.45;
_cp.copy(second?REPLAY.shotB:REPLAY.shotA).addScaledVector(second?REPLAY.sideB:REPLAY.sideA,(clamp(local,0,1)-.5)*10);
camera.position.copy(_cp);S.camLook.lerp(S.pos,1-Math.exp(-12*dt));camera.lookAt(S.camLook);
const fov=clamp(2*Math.atan(24/Math.max(_cp.distanceTo(S.pos),15))*R2D,16,62);
camera.fov=lerp(camera.fov,fov,1-Math.exp(-8*dt));camera.updateProjectionMatrix();camera.updateMatrixWorld();}

/* ---------- cameras ---------- */
const _cp=V3(),_cl=V3(),_cf=V3(),_lookQ=new THREE.Quaternion(),_lookE=new THREE.Euler();
function updateCameras(dt){
if(REPLAY.active){updateReplayCamera(dt);return;}
const f=_cf.set(0,0,-1).applyQuaternion(S.quat);
let fov=70;
const lurch=Math.min(S.gx,3.2)*.55;
if(S.cam==='cockpit'){
_cp.copy(S.pos).add(V3(CK_EYE_X,CK_EYE_Y-S.gSm*.012,CK_EYE_Z-lurch).applyQuaternion(S.quat));
camera.position.copy(_cp);
_lookE.set(-S.lookDown*D2R+GFX.black*.05,-S.lookYaw,0,'YXZ');_lookQ.setFromEuler(_lookE);
camera.quaternion.copy(S.quat).multiply(_lookQ);fov=70+GFX.grey*4;
}else if(S.cam==='chase'){
_cp.copy(S.pos).add(V3(0,7,40).applyQuaternion(S.quat));
if(_cp.y<2.5)_cp.y=2.5;
_cl.copy(S.pos).addScaledVector(f,26);fov=55;
}else if(S.cam==='wing'){
_cp.copy(S.pos).add(V3(-1.5,.6,-1.5).applyQuaternion(S.quat));
camera.position.copy(_cp);
_lookE.set(-.14,1.15,0,'YXZ');_lookQ.setFromEuler(_lookE);
camera.quaternion.copy(S.quat).multiply(_lookQ);fov=75;
}else if(S.cam==='lso'){
_cp.copy(isMountain()?cToWorld(V3(C_A.x-axPerp.x*58-axLoc.x*65,MT_Y+3,C_A.z-axPerp.z*58-axLoc.z*65)):cToWorld(V3(-36,DECK_Y+2.6,74)));_cl.copy(S.pos);
const d=_cp.distanceTo(S.pos);fov=clamp(2*Math.atan(24/Math.max(d,20))*R2D,7,60);
}else{
const vn=S.vel.clone().normalize();
if(!S.flybyInit||S.pos.distanceTo(S.camPos)>200){
S.flybyInit=true;S.flybySide.set(-vn.z,0,vn.x).multiplyScalar(Math.random()<.5?1:-1);
S.camPos.copy(S.pos).addScaledVector(vn,120).addScaledVector(S.flybySide,60).add(V3(0,8,0));
if(S.camPos.y<3)S.camPos.y=3;}
_cp.copy(S.camPos);_cl.copy(S.pos);
const d=_cp.distanceTo(S.pos);fov=clamp(2*Math.atan(22/Math.max(d,15))*R2D,8,62);}
if(S.cam==='chase'||S.cam==='lso'||S.cam==='flyby'){
const k=S.cam==='flyby'?1:1-Math.exp(-6*dt);
if(S.cam!=='flyby')S.camPos.lerp(_cp,k);
S.camLook.lerp(_cl,1-Math.exp(-8*dt));
camera.position.copy(S.camPos);camera.lookAt(S.camLook);}
/* Runway roll rumble: a small speed-dependent shake that fades to zero at full stop. */
const onRunway=isMountain()&&S.onDeck&&S.deckS>=0&&S.deckS<=MT_LEN&&Math.abs(S.deckLat)<=MT_WIDTH/2;
const rollShake=onRunway&&!S.paused?clamp(S.deckSpeed/60,0,1)*.085:0;
const buffet=Math.max(0,Math.abs(S.gSm)-2.4)*.09+S.shake*.7+rollShake;
if(buffet>.002){
camera.position.x+=(Math.random()-.5)*buffet;
camera.position.y+=(Math.random()-.5)*buffet;
camera.position.z+=(Math.random()-.5)*buffet;}
if(S.shake>.0001)S.shake*=Math.exp(-3.2*dt);else S.shake=0;
camera.fov=lerp(camera.fov,fov,1-Math.exp(-5*dt));
camera.updateProjectionMatrix();camera.updateMatrixWorld();}


export {recordReplayFrame,beginReplay,updateReplay,updateCameras};
