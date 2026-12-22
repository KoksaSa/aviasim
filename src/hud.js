import * as THREE from 'three';
import {$,D2R,R2D,V3,clamp,dirHdg,lerp} from './config.js';
import {GFX,MT_LEN,MT_WIDTH,MT_Y,S,isMountain,pressureAltFt} from './state.js';
import {camera,gradePass,ocean,oceanUni,reflRT,renderer,scene,seaHeight,skyUni} from './render.js';
import {C_A,C_B,DECK_Y,aimW,axLoc,axPerp,axRight,axWorld,bowL,bowR,cToWorld,carrier,course,escort,flag,freighter,gulls,hStrobe,helo,ifBall,ifDatumL,ifDatumR,ifWaveL,ifWaveR,iflols,rotor,tRotor,wToCarrier,wake} from './carrier.js';
import {MT_PEAKS,mist,mountainGround,rainLines,snowPoints} from './environment.js';
import {goAround} from './controls.js';
import {waveT} from './comms.js';
import {_tmp,missionInfo} from './flight.js';
import {drawEICAS,drawMCP,drawND,drawPFD,drawStandby} from './instruments.js';
import {spawnP} from './fx.js';
import {blob,jet} from './aircraft.js';

let hudC,hg,mapC,mg;

export function initHud(){
hudC=$('hud');hg=hudC.getContext('2d');
resizeHUD();
mapC=$('map');mg=mapC.getContext('2d');
}

const reflCam=new THREE.PerspectiveCamera();
const clipPlane=new THREE.Plane(V3(0,1,0),0);
const _rp=V3(),_cw=V3(),_rot=new THREE.Matrix4(),_nrm=V3(0,1,0),_view=V3(),_look=V3(),_tgt=V3();
let reflOK=true;
function renderReflection(){
if(S.quality!=='high'||!reflOK){oceanUni.uRefl.value=0;return;}
_rp.set(0,0,0);_cw.setFromMatrixPosition(camera.matrixWorld);
if(_cw.y<1.5){oceanUni.uRefl.value=0;return;}
_view.subVectors(_rp,_cw);
if(_view.dot(_nrm)>0){oceanUni.uRefl.value=0;return;}
_view.reflect(_nrm).negate().add(_rp);
_rot.extractRotation(camera.matrixWorld);
_look.set(0,0,-1).applyMatrix4(_rot).add(_cw);
_tgt.subVectors(_rp,_look).reflect(_nrm).negate().add(_rp);
reflCam.position.copy(_view);
reflCam.up.set(0,1,0).applyMatrix4(_rot).reflect(_nrm);
reflCam.lookAt(_tgt);
reflCam.near=camera.near;reflCam.far=camera.far;
reflCam.projectionMatrix.copy(camera.projectionMatrix);
reflCam.updateMatrixWorld();
reflCam.matrixWorldInverse.copy(reflCam.matrixWorld).invert();
const tm=oceanUni.uTexMat.value;
tm.set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1);
tm.multiply(reflCam.projectionMatrix);tm.multiply(reflCam.matrixWorldInverse);
oceanUni.uReflTex.value=reflRT.texture;oceanUni.uRefl.value=1;
const ov=ocean.visible,bv=blob.visible,wv=wake.visible,pv=rainLines.visible,sv=snowPoints.visible;
ocean.visible=false;blob.visible=false;wake.visible=false;rainLines.visible=false;snowPoints.visible=false;
const mv=mist.map(m=>m.visible);mist.forEach(m=>m.visible=false);
renderer.clippingPlanes=[clipPlane];
const prevRT=renderer.getRenderTarget(),prevShadow=renderer.shadowMap.autoUpdate;
renderer.shadowMap.autoUpdate=false;
try{renderer.setRenderTarget(reflRT);renderer.clear();renderer.render(scene,reflCam);}
catch(e){reflOK=false;oceanUni.uRefl.value=0;}
renderer.setRenderTarget(prevRT);
renderer.shadowMap.autoUpdate=prevShadow;renderer.clippingPlanes=[];
ocean.visible=ov;blob.visible=bv;wake.visible=wv;rainLines.visible=pv;snowPoints.visible=sv;
mist.forEach((m,i)=>m.visible=mv[i]);}

let HW=0,HH=0,DPR=1;
function resizeHUD(){DPR=Math.min(devicePixelRatio,2);HW=innerWidth;HH=innerHeight;
hudC.width=HW*DPR;hudC.height=HH*DPR;hudC.style.width=HW+'px';hudC.style.height=HH+'px';hg.setTransform(DPR,0,0,DPR,0,0);}
const _pv=V3(),_pf=V3(),_hd=V3(),_hq=new THREE.Quaternion(),_hqi=new THREE.Quaternion(),_he=new THREE.Euler();
const HUD_FOV=70;
function proj(p){_pv.copy(p).project(camera);return{x:(_pv.x*.5+.5)*HW,y:(-_pv.y*.5+.5)*HH,ok:_pv.z<1};}
function camAhead(p){camera.getWorldDirection(_pf);return _tmp.copy(p).sub(camera.position).dot(_pf)>0;}
/* In the cockpit the HUD is fixed to the airframe boresight (nose tilted down by «Обзор вниз»),
   not to the free-look camera: dragging the mouse turns the view but does not slide the reticle across the glass. */
function hudProject(p){
 if(S.cam!=='cockpit')return camAhead(p)?proj(p):null;
 _he.set(-S.lookDown*D2R,0,0,'YXZ');_hq.setFromEuler(_he).premultiply(S.quat);_hqi.copy(_hq).invert();
 _hd.set(-.5,.95-S.gSm*.012,-11.5).applyQuaternion(S.quat).add(S.pos);
 _pv.copy(p).sub(_hd).applyQuaternion(_hqi);
 const depth=-_pv.z;if(depth<=1)return null;
 const t=Math.tan(HUD_FOV*.5*D2R),asp=HW/Math.max(1,HH);
 return{x:((_pv.x/(depth*t*asp))*.5+.5)*HW,y:((-_pv.y/(depth*t))*.5+.5)*HH};
}
function drawHUD(){
hg.clearRect(0,0,HW,HH);
if(!S.started||!S.hudOn)return;
const green='#3ddc84',amber='#ffb347',red='#ff4757';
const sc=clamp(Math.min(HW,HH)/800,.6,1.1),cx=HW/2,cy=HH/2,gTop=cy-58*sc;
hg.lineWidth=1.5*sc;hg.font=(13*sc)+'px "Share Tech Mono",monospace';hg.textBaseline='middle';
/* Fixed boresight cross in the middle of the combiner glass: the green flight-path marker sits on it at AoA 8° without drift. */
if(S.cam==='cockpit'&&!S.resultShown){
hg.save();hg.strokeStyle='rgba(61,220,132,.55)';hg.lineWidth=1.4*sc;hg.beginPath();
hg.moveTo(cx-13*sc,cy);hg.lineTo(cx-6*sc,cy);hg.moveTo(cx+6*sc,cy);hg.lineTo(cx+13*sc,cy);
hg.moveTo(cx,cy-13*sc);hg.lineTo(cx,cy-6*sc);hg.moveTo(cx,cy+6*sc);hg.lineTo(cx,cy+13*sc);hg.stroke();hg.restore();}
if(S.vel.length()>5&&!S.onDeck&&!S.trapped){
const fpw=S.pos.clone().addScaledVector(S.vel.clone().normalize(),2000);
const fp=hudProject(fpw);
if(fp){hg.strokeStyle=green;hg.shadowColor=green;hg.shadowBlur=7;
hg.beginPath();hg.arc(fp.x,fp.y,8*sc,0,7);
hg.moveTo(fp.x-20*sc,fp.y);hg.lineTo(fp.x-8*sc,fp.y);hg.moveTo(fp.x+8*sc,fp.y);hg.lineTo(fp.x+20*sc,fp.y);
hg.moveTo(fp.x,fp.y-8*sc);hg.lineTo(fp.x,fp.y-15*sc);hg.stroke();hg.shadowBlur=0;}}
const rwY=(isMountain()?MT_Y:DECK_Y)+.3,corners=isMountain()?[
cToWorld(V3(C_A.x-axPerp.x*MT_WIDTH/2,rwY,C_A.z-axPerp.z*MT_WIDTH/2)),cToWorld(V3(C_A.x+axPerp.x*MT_WIDTH/2,rwY,C_A.z+axPerp.z*MT_WIDTH/2)),
cToWorld(V3(C_A.x+axLoc.x*MT_LEN+axPerp.x*MT_WIDTH/2,rwY,C_A.z+axLoc.z*MT_LEN+axPerp.z*MT_WIDTH/2)),cToWorld(V3(C_A.x+axLoc.x*MT_LEN-axPerp.x*MT_WIDTH/2,rwY,C_A.z+axLoc.z*MT_LEN-axPerp.z*MT_WIDTH/2))]:[
cToWorld(V3(C_A.x,rwY,C_A.z)),cToWorld(V3(C_A.x+axPerp.x*26,rwY,C_A.z+axPerp.z*26)),cToWorld(V3(C_B.x+axPerp.x*26,rwY,C_B.z+axPerp.z*26)),cToWorld(V3(C_B.x,rwY,C_B.z))];
const ps=corners.map(hudProject);
if(ps.every(p=>p)){
hg.strokeStyle='rgba(61,220,132,.5)';hg.shadowColor=green;hg.shadowBlur=5;
hg.beginPath();hg.moveTo(ps[0].x,ps[0].y);ps.slice(1).forEach(p=>hg.lineTo(p.x,p.y));hg.closePath();hg.stroke();hg.shadowBlur=0;
const ap=hudProject(aimW);if(ap){hg.strokeStyle=amber;hg.beginPath();hg.arc(ap.x,ap.y,10*sc,0,7);hg.stroke();
hg.fillStyle=amber;hg.font=(11*sc)+'px "Share Tech Mono",monospace';hg.textAlign='left';hg.fillText(isMountain()?'ПОЛОСА 26':'ТРОС 3',ap.x+14*sc,ap.y);}}
hg.shadowColor=green;hg.shadowBlur=5;hg.fillStyle=S.stall||S.overspeed?red:green;
hg.textAlign='right';hg.font='bold '+(22*sc)+'px "Share Tech Mono",monospace';hg.fillText(Math.round(S.ias),cx-96*sc,cy-12*sc);
hg.font=(10*sc)+'px "Share Tech Mono",monospace';hg.fillText('IAS • УЗ',cx-96*sc,cy+9*sc);
hg.fillText('TAS '+Math.round(S.tas)+'  GS '+Math.round(S.gs),cx-96*sc,cy+28*sc);
hg.textAlign='left';hg.fillStyle=green;hg.font='bold '+(22*sc)+'px "Share Tech Mono",monospace';hg.fillText(Math.round(pressureAltFt()),cx+96*sc,cy-12*sc);
hg.font=(10*sc)+'px "Share Tech Mono",monospace';hg.fillText('ВЫСОТА • ФУТ',cx+96*sc,cy+9*sc);
hg.fillText((S.vsSm*196.85>=0?'+':'')+Math.round(S.vsSm*196.85)+' ФТ/МИН',cx+96*sc,cy+28*sc);
if(S.radAlt*3.28084<2500){hg.fillStyle=amber;hg.fillText('RA '+Math.round(S.radAlt*3.28084),cx+96*sc,cy+48*sc);}
hg.shadowBlur=0;hg.textAlign='center';hg.font='bold '+(16*sc)+'px "Share Tech Mono",monospace';
const toAim=S.pos.clone().sub(aimW),along=toAim.dot(axWorld);
if(S.mission&&!S.missionCaptured){const mi=missionInfo();hg.fillStyle=amber;
hg.fillText('ПЕРЕХВАТ • КУРС '+String(Math.round(mi.hdg)).padStart(3,'0')+'°  •  ТОЧКА '+(mi.hd/1000).toFixed(1)+' КМ  •  ВЫСОТА '+Math.round(mi.target.y*3.28084)+' ФТ',cx,gTop-74*sc);}
else if(along<0&&along>-6000){
const hd=Math.hypot(toAim.x,toAim.z);
const gsErr=Math.atan2(S.pos.y-aimW.y,Math.max(hd,1))*R2D-3.5;
hg.fillStyle=Math.abs(gsErr)<.4?green:amber;
hg.fillText('ГЛИССАДА '+(gsErr>0?'+':'')+gsErr.toFixed(1)+'°  •  '+(-along/1000).toFixed(1)+' км  •  КУРС '+Math.round(course)+'°',cx,gTop-74*sc);}
hg.fillStyle='#9fe4ff';hg.font=(10*sc)+'px "Share Tech Mono",monospace';
hg.fillText('ВЕТЕР '+String(S.windDir).padStart(3,'0')+'°/'+Math.round(S.wind*1.94384)+' УЗ  •  ВИДИМОСТЬ '+(S.visibility/1000).toFixed(1)+' КМ'+(S.precip>.04?'  •  '+(S.precipKind==='snow'?'СНЕГ':'ДОЖДЬ'):''),cx,gTop-54*sc);
if(S.stall&&Math.sin(S.time*10)>0){hg.fillStyle=red;hg.font='bold '+(22*sc)+'px "Share Tech Mono",monospace';hg.fillText('СВАЛИВАНИЕ — ОПУСТИТЕ НОС',cx,gTop-30*sc);}
if(S.overspeed&&Math.sin(S.time*10)>0){hg.fillStyle=red;hg.font='bold '+(20*sc)+'px "Share Tech Mono",monospace';hg.fillText('ПРЕВЫШЕНИЕ СКОРОСТИ',cx,gTop-30*sc);}
if(S.trapped){hg.fillStyle=green;hg.font='bold '+(18*sc)+'px "Share Tech Mono",monospace';hg.fillText('ЗАЦЕПЛЕНИЕ • '+(S.trapWire+1)+'-Й ТРОС',cx,gTop-30*sc);}
hg.shadowBlur=0;
$('vignette').classList.toggle('stall',S.stall);}

/* ---------- map / iflols / phase ---------- */
let mapTimer=0;
function drawMap(){
const W=336,H=336,mountain=isMountain();mg.clearRect(0,0,W,H);
const grad=mg.createLinearGradient(0,0,0,H);grad.addColorStop(0,mountain?'#243e38':'#0a3d62');grad.addColorStop(1,mountain?'#48634d':'#0e6b8f');
mg.fillStyle=grad;mg.fillRect(0,0,W,H);
const scale=W/12000,cx=W/2,cy=H/2;
const focus=V3((S.pos.x+carrier.pos.x)/2,0,(S.pos.z+carrier.pos.z)/2);
const mx=x=>cx+(x-focus.x)*scale,mz=z=>cy+(z-focus.z)*scale;
mg.save();mg.translate(mx(carrier.pos.x),mz(carrier.pos.z));mg.rotate(-carrier.heading*D2R);
if(mountain){
mg.fillStyle='#87938c';MT_PEAKS.forEach(([s,lat,r,h])=>{const x=C_A.x+axLoc.x*s+axPerp.x*lat,z=C_A.z+axLoc.z*s+axPerp.z*lat;mg.beginPath();mg.moveTo(x*scale,z*scale-8);mg.lineTo(x*scale-7,z*scale+6);mg.lineTo(x*scale+7,z*scale+6);mg.closePath();mg.fill();});
mg.strokeStyle='#edf1eb';mg.lineWidth=Math.max(2,MT_WIDTH*scale);mg.beginPath();mg.moveTo(C_A.x*scale,C_A.z*scale);mg.lineTo((C_A.x+axLoc.x*MT_LEN)*scale,(C_A.z+axLoc.z*MT_LEN)*scale);mg.stroke();
}else{
mg.fillStyle='#2b648c';mg.fillRect(-38*scale,-165*scale,76*scale,330*scale);
mg.strokeStyle='#ffb347';mg.lineWidth=1.5;mg.beginPath();mg.moveTo(C_A.x*scale,C_A.z*scale);mg.lineTo(C_B.x*scale,C_B.z*scale);mg.stroke();}mg.restore();
mg.strokeStyle='rgba(255,179,71,.6)';mg.lineWidth=1.5;mg.setLineDash([6,5]);
mg.beginPath();mg.moveTo(mx(aimW.x),mz(aimW.z));
const far=aimW.clone().addScaledVector(axWorld,-6000);
mg.lineTo(mx(far.x),mz(far.z));mg.stroke();mg.setLineDash([]);
if(S.mission&&!S.missionCaptured){const p=missionInfo().target,x=mx(p.x),y=mz(p.z);
mg.strokeStyle='#5ec8ff';mg.lineWidth=1.4;mg.setLineDash([4,4]);mg.beginPath();mg.moveTo(mx(S.pos.x),mz(S.pos.z));mg.lineTo(x,y);mg.stroke();mg.setLineDash([]);
mg.beginPath();mg.arc(x,y,8,0,7);mg.stroke();mg.beginPath();mg.moveTo(x-12,y);mg.lineTo(x+12,y);mg.moveTo(x,y-12);mg.lineTo(x,y+12);mg.stroke();
mg.fillStyle='#9fe4ff';mg.font='10px Play';mg.fillText('ПЕРЕХВАТ',x+12,y-8);}
if(S.details&&!mountain){mg.fillStyle='#9fe4ff';mg.beginPath();mg.arc(mx(helo.position.x),mz(helo.position.z),3,0,7);mg.fill();}
mg.save();mg.translate(mx(S.pos.x),mz(S.pos.z));mg.rotate(dirHdg(S.vel)*D2R);
mg.fillStyle=S.crashed?'#ff4757':'#3ddc84';mg.beginPath();mg.moveTo(0,-9);mg.lineTo(6,7);mg.lineTo(0,3);mg.lineTo(-6,7);mg.closePath();mg.fill();mg.restore();
mg.fillStyle='#d5e0dc';mg.font='10px Play';mg.fillText(mountain?'ГОРНЫЙ • RWY 26':'CVN-76',mx(carrier.pos.x)+12,mz(carrier.pos.z));
mg.fillText('N↑',W-26,16);
mg.strokeStyle='#6f97ad';mg.beginPath();mg.moveTo(W-70,H-14);mg.lineTo(W-14,H-14);mg.stroke();mg.fillText('2 км',W-64,H-20);}
export let mbLive=false,mbErr=0;
function updateMeatball(){
const toAim=S.pos.clone().sub(aimW),along=toAim.dot(axWorld),lat=Math.abs(toAim.dot(axRight));
const live=along<-40&&along>-5200&&lat<160&&!S.crashed&&!S.onDeck&&!S.trapped;
let gsErr=0;
if(live){
const hd=Math.hypot(toAim.x,toAim.z);
gsErr=Math.atan2(S.pos.y-aimW.y,Math.max(hd,1))*R2D-3.5;}
mbLive=live;mbErr=gsErr;
const night=skyUni.uNight.value;
ifBall.position.y=clamp(gsErr,-1.3,1.3)*1.25;
ifBall.material.color.set(gsErr<-.75?0xff2e44:0xff9d2e);
ifBall.material.opacity=live?(.55+night*.45):.12;
ifDatumL.material.opacity=ifDatumR.material.opacity=live?(.5+night*.5):.12;
const wf=waveT>0?(Math.sin(S.time*18)>0?.95:0):0;
ifWaveL.material.opacity=wf;ifWaveR.material.opacity=wf;}
function updatePhase(){
let ph;
if(!S.started)ph='БРИФИНГ';
else if(S.paused)ph='ПАУЗА';
else if(S.crashed)ph='КАТАСТРОФА';
else if(S.resultShown)ph='ПОСАДКА ✓';
else if(S.trapped)ph='ЗАЦЕПЛЕНИЕ';
else if(S.onDeck)ph=isMountain()?'ВЫКАТ • RWY 26':'ПАЛУБА';
else if(S.goAround)ph='ВТОРОЙ КРУГ';
else if(S.mission&&!S.missionCaptured)ph='ПЕРЕХВАТ ГЛИССАДЫ';
else{const toAim=S.pos.clone().sub(aimW),along=toAim.dot(axWorld),dist=Math.hypot(toAim.x,toAim.z);
ph=along<0&&dist<1500&&S.gear?'ФИНАЛ • 3.5°':dist<4000?'ЗАХОД':'ПОДЛЁТ';}
$('phase').textContent=ph;}

/* ---------- visuals ---------- */
let instTimer=0,sprayTimer=0,steamTimer=4,heloAng=0;
function updateVisuals(dt){
S.gearPos=lerp(S.gearPos,S.gear?1:0,1-Math.exp(-1.8*dt));
S.flapPos=lerp(S.flapPos,S.flaps,1-Math.exp(-2*dt));
S.hookPos=lerp(S.hookPos,S.hook?1:0,1-Math.exp(-2.5*dt));
jet.g.position.copy(S.pos);jet.g.quaternion.copy(S.quat);
const gp=S.gearPos;
jet.gearN.rotation.x=(1-gp)*-1.5;jet.gearN.visible=gp>.02;
jet.gearL.rotation.z=(1-gp)*1.5;jet.gearL.visible=gp>.02;
jet.gearR.rotation.z=(1-gp)*-1.5;jet.gearR.visible=gp>.02;
const fd=S.flapPos/2*.55;
jet.flaps.forEach((f,i)=>{f.rotation.x=-fd;f.position.z=2.6+(i%2)*.5+fd*1.1;});
const rollIn=clamp(((S.keys['KeyA']||S.keys['ArrowLeft'])?-1:0)+((S.keys['KeyD']||S.keys['ArrowRight'])?1:0)+S.stick.x,-1,1);
jet.ailerons[0].rotation.x=rollIn*.35;jet.ailerons[1].rotation.x=-rollIn*.35;
const pitchIn=clamp(((S.keys['KeyW']||S.keys['ArrowUp'])?1:0)+((S.keys['KeyS']||S.keys['ArrowDown'])?-1:0)+S.stick.y,-1,1);
jet.elevators.forEach(e=>e.rotation.x=-pitchIn*.3);
jet.spoilers.forEach(sp=>sp.rotation.x=S.spdBrk?-.9:0);
jet.hook.rotation.x=lerp(Math.PI/2,.5,S.hookPos);
jet.engines.forEach(f=>f.rotation.z+=dt*(8+S.throttle*60));
const night=skyUni.uNight.value;
jet.strobeL.material.opacity=(S.time%1.4<.05)?1:0;
jet.strobeR.material.opacity=(S.time%1.4<.05)?1:0;
jet.beaconT.material.opacity=(S.time%1<.12)?.9:0;
jet.landL.material.opacity=gp>.8?.9:0;jet.landR.material.opacity=gp>.8?.9:0;
const vap=S.details&&!S.crashed&&S.aoa>.15&&S.vel.length()>52;
jet.vapL.material.opacity=vap?clamp((S.aoa-.15)*4,0,.45):0;
jet.vapR.material.opacity=jet.vapL.material.opacity;
jet.vapL.scale.setScalar(3+S.aoa*16);jet.vapR.scale.setScalar(3+S.aoa*16);
bowL.material.opacity=.32+Math.sin(S.time*3)*.09+S.sea*.06;
bowR.material.opacity=.32+Math.cos(S.time*3.4)*.09+S.sea*.06;
escort.position.y=seaHeight(escort.position.x,escort.position.z,S.time,S.sea)*.55;
escort.rotation.z=Math.sin(S.time*.6)*.02*S.sea;
freighter.position.y=seaHeight(freighter.position.x,freighter.position.z,S.time,S.sea)*.3;
const fp=flag.geometry.attributes.position;
for(let i=0;i<fp.count;i++){const x=fp.getX(i);fp.setZ(i,Math.sin(x*1.6+S.time*7)*.35*(x+2.5)/5);}
fp.needsUpdate=true;
if(S.details){
heloAng+=dt*.11;
const hr=430,hx=carrier.pos.x+Math.cos(heloAng)*hr,hz=carrier.pos.z+Math.sin(heloAng)*hr;
helo.position.set(hx,96+Math.sin(S.time*.7)*4,hz);
helo.rotation.y=-heloAng+Math.PI/2;
helo.rotation.z=Math.sin(S.time*.9)*.05;
rotor.rotation.y+=dt*34;tRotor.rotation.x+=dt*46;
hStrobe.material.opacity=(S.time%1.1<.05)?1:0;
gulls.forEach((b,i)=>{const t=S.time*.22+b.ph;
const gx=carrier.pos.x+Math.cos(t)*b.r+220,gz=carrier.pos.z+Math.sin(t)*b.r-260;
b.s.position.set(gx,b.h+Math.sin(t*2.3+i)*7,gz);
const flap=.88+.16*Math.sin(S.time*5.5+i*1.3);
b.s.scale.set(11,5.5*flap,1);b.s.material.rotation=Math.sin(t*1.7+b.bank)*.22;
b.s.material.opacity=.78+.16*flap;});
steamTimer-=dt;
if(steamTimer<=0&&!S.crashed&&!isMountain()){steamTimer=6+Math.random()*5;
const side=Math.random()<.5?-14:14;
for(let i=0;i<10;i++){const p=cToWorld(V3(side+(Math.random()-.5)*3,DECK_Y+1,-120+i*7));
spawnP(p,V3((Math.random()-.5)*3,2.5+Math.random()*3,3+Math.random()*4),0xe6f0f6,3+Math.random()*3,1.5,-1.2,7,.42,false);}}
}
sprayTimer-=dt;
if(sprayTimer<=0&&S.sea>.55&&!isMountain()){sprayTimer=.16;
const bp=cToWorld(V3((Math.random()<.5?-30:30),1.2,-152));
bp.y=seaHeight(bp.x,bp.z,S.time,S.sea)+1;
spawnP(bp,V3((Math.random()-.5)*7,3+Math.random()*5*S.sea,4+Math.random()*4),0xe8f4fa,2.4+Math.random()*2.4,.85,14,4,.5,false);}
if(!S.crashed){
const loc=wToCarrier(S.pos);
let surfY=isMountain()?mountainGround(loc)+.1:seaHeight(S.pos.x,S.pos.z,S.time,S.sea)+.35;
if(!isMountain()&&Math.abs(loc.x)<40&&Math.abs(loc.z)<168)surfY=DECK_Y+.1;
const h=S.pos.y-surfY;
blob.visible=h<200&&h>0;
blob.position.set(S.pos.x,surfY+.05,S.pos.z);
blob.material.opacity=clamp(1-h/190,0,1)*.22;
blob.scale.setScalar(1+h*.003);}
instTimer-=dt;
if(instTimer<=0){instTimer=1/30;if(S.cam==='cockpit'){drawPFD();drawND();drawEICAS();drawMCP();drawStandby();}}}

/* ---------- post ---------- */
const _sunW=V3(),_sunP=V3();
function updateGrade(){
_sunW.copy(skyUni.uSunDir.value).multiplyScalar(15800);
camera.getWorldDirection(_pf);
const ahead=_tmp.copy(_sunW).sub(camera.position).dot(_pf)>0;
_sunP.copy(_sunW).project(camera);
const u=gradePass.uniforms;
u.uSun.value.set(_sunP.x*.5+.5,_sunP.y*.5+.5);
u.uSunVis.value=ahead&&_sunP.z<1?1:0;
u.uAspect.value=innerWidth/Math.max(1,innerHeight);
u.uFlare.value=S.flare*(1-skyUni.uNight.value);
u.uTime.value=S.time;
u.uGrey.value=GFX.grey;u.uBlack.value=GFX.black;u.uRed.value=GFX.red;u.uBlur.value=GFX.blur;}

export function tickMap(dt){mapTimer-=dt;if(mapTimer<=0){drawMap();mapTimer=.15;}}

export {resizeHUD,drawHUD,updateMeatball,updatePhase,updateVisuals,updateGrade,renderReflection};
