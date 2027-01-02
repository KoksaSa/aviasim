/* Take-off from the mountain runway: ground roll, V-speeds, rotation and clean-up in the climb. */
import * as THREE from 'three';
import {$,CL0,CLA,D2R,G,RHO,WING,V3,clamp} from './config.js';
import {S,MT_LEN,MT_WIDTH,MT_Y,airDensity,massNow,setAttitude,pressureAltFt} from './state.js';
import {GEAR_H,sternW,axWorld,axRight,course} from './carrier.js';
import {readControls,syncPanel} from './controls.js';
import {say,radio} from './comms.js';
import {scene} from './render.js';
import {courseResult} from './course.js';
import {routeStart,routeGuide,routeHide} from './taxiroute.js';
import {crashAir,resetFlight,thrustN} from './flight.js';

const KT=1.94384;
let box=null,apron=null;
/* short taxiway from the right-hand apron to the runway threshold */
function taxiway(on){
if(!apron&&on){
const m=new THREE.Mesh(new THREE.PlaneGeometry(16,42),new THREE.MeshStandardMaterial({color:0x4a5056,roughness:.95}));
const line=new THREE.Mesh(new THREE.PlaneGeometry(.6,42),new THREE.MeshBasicMaterial({color:0xffd23a}));line.position.z=.04;m.add(line);
m.rotation.x=-Math.PI/2;apron=new THREE.Group();apron.add(m);scene.add(apron);}
if(!apron)return;apron.visible=on;
if(on){apron.position.copy(sternW).addScaledVector(axWorld,40).addScaledVector(axRight,37);apron.position.y=MT_Y+.06;
apron.rotation.y=Math.atan2(axRight.x,axRight.z);}}
function ui(){
if(box)return box;
box=document.createElement('div');box.id='toBox';document.body.appendChild(box);
box.addEventListener('pointerdown',e=>{const id=e.target.id;
if(id==='toSkip')skipTaxi();else if(id==='toAgain')resetFlight('takeoff');else if(id==='toLand')resetFlight('mountain');});
return box;}
function show(html){const el=ui();if(el.dataset.h!==html){el.innerHTML=html;el.dataset.h=html;}
const rail=document.getElementById('keyrail'),top=Math.max(132,(rail?rail.getBoundingClientRect().bottom:0)+10);
if(el.style.top!==top+'px')el.style.top=top+'px';el.style.display='block';}

export function resetTakeoff(){S.takeoff=null;taxiway(false);routeHide();if(box)box.style.display='none';}

export function startTakeoff(){
const vs=Math.sqrt(2*massNow()*G/(RHO*WING*(CL0[1]+CLA*.22)))*KT,vr=Math.round(vs*1.1);
S.takeoff={phase:'taxi',s:40,lat:48,yaw:-Math.PI/2,wait:0,theta:0,v:0,v1:vr-8,vr,v2:vr+12,notes:[],rot:null,gearUp:false,flapsUp:false,ready:false};
S.gear=true;S.gearPos=1;S.flaps=1;S.hook=false;S.throttle=0;S.apThrI=0;S.at=false;S.n1=20;S.goAround=true;S.trim=.11;
taxiway(true);place();
if(S.field==='lpma'){S.takeoff.phase='roll';S.takeoff.lat=0;S.takeoff.yaw=0;taxiway(false);place();}
const run=S.takeoff;
if(S.gate&&S.field==='mwh'){run.routePending=true;routeStart(run).then(ok=>{run.routePending=false;if(ok){taxiway(false);place();}});}
/* ATIS before taxi, then the taxi clearance (Doc 4444 8.8.2: a line-up clearance says nothing about
   the taxiway). Madeira starts already lined up, so its taxi leg is skipped and only the ATIS is read. */
atis();
if(S.field!=='lpma'){const {ru,en}=rwy();
radio('ВЫШКА','Азура двести семнадцатый, руление к осевой полосы '+ru+'.','Azura 217, taxi to the centreline of runway '+en+'.','atc');
radio('ЭКИПАЖ','Руление к осевой полосы '+ru+', Азура двести семнадцатый.','Taxi to runway '+en+' centreline, Azura 217.','pilot');}
say('Руление: немного тяги (Shift), не быстрее 20 узлов. Выезжайте на осевую, разворачивайтесь вдоль полосы (E) и остановитесь; пробел — тормоз.','good');
if(S.field==='lpma')clear(S.takeoff);}
/* Say the runway the way the radio() substitution expects it, so subtitles and voice stay in step. */
const rwy=()=>S.field==='mwh'?{ru:'три два правая',en:'32R'}:S.field==='lpma'?{ru:'ноль пять',en:'05'}:{ru:'два шесть',en:'26'};
/* ATIS: wind, visibility and the assigned runway — the same data the landing calls quote. */
function atis(){const {ru,en}=rwy();
radio('ВЫШКА','Азура двести семнадцатый, информация D. Ветер '+S.windDir+' градусов, '+Math.round(S.wind*1.94)+' узлов, видимость '+(S.visibility/1000).toFixed(1)+' километров. Взлёт с полосы '+ru+'.','Azura 217, information D, wind '+S.windDir+' at '+Math.round(S.wind*1.94)+' knots, visibility '+(S.visibility/1000).toFixed(1)+' kilometres, departure runway '+en+'.','atc');}

function skipTaxi(){const t=S.takeoff;if(!t||t.phase!=='taxi')return;t.s=40;t.lat=0;t.yaw=0;t.v=0;S.throttle=0;ready();clear(t);}
/* Crew report "ready at the hold" — the tower answers with the clearance and the wind. */
function ready(){const {ru,en}=rwy();
radio('ЭКИПАЖ','Азура двести семнадцатый на осевой полосы '+ru+', к взлёту готов.','Azura 217 on the centreline of runway '+en+', ready.','pilot');}
function clear(t){t.phase='roll';routeHide();t.yaw=Math.max(-.1,Math.min(.1,t.yaw));taxiway(false);
const {ru,en}=rwy();
radio('ВЫШКА','Азура двести семнадцатый, ветер '+S.windDir+' градусов, '+Math.round(S.wind*1.94)+' узлов, полоса '+ru+', взлёт разрешаю.','Azura 217, wind '+S.windDir+' at '+Math.round(S.wind*1.94)+' knots, runway '+en+', cleared for take-off.','atc');
radio('ЭКИПАЖ','Взлёт разрешено, полоса '+ru+', Азура двести семнадцатый.','Cleared for take-off runway '+en+', Azura 217.','pilot');
say('Взлёт разрешён: полная тяга, на VR на себя.','good');}

function taxi(t,dt){
const ctl=readControls(dt),T=thrustN((S.n1-20)/80);
const a=T/massNow()-.25-(S.keys.Space||S.brakes?3:0);
t.v=Math.max(0,t.v+a*dt);if(S.throttle<.05&&t.v<.6)t.v=0;
t.yaw+=clamp(ctl.yaw+ctl.roll,-1,1)*.4*clamp(t.v/5,0,1)*dt;t.yaw=Math.atan2(Math.sin(t.yaw),Math.cos(t.yaw));
t.s+=t.v*Math.cos(t.yaw)*dt;t.lat+=t.v*Math.sin(t.yaw)*dt;
place();S.gs=t.v*KT;S.vs=0;S.radAlt=0;S.gload=1;
/* Leaving the paved surface while taxiing. The corridor is measured from the centreline, so a loaded
   route (t.route) must not be judged by it: the East Ramp stands ~663 m off the centreline and the
   taxiways run far outside 62 m, which would blow the aircraft up on the first frame. routeStart only
   resolves after a fetch, so until it lands the aircraft is on the apron and is simply held there. */
if(t.routePending&&!t.route){
 /* The gate route is fetched asynchronously; hold the aircraft on the apron until it arrives. */
 if(t.v>0){t.v=0;t.s=40;t.lat=48;t.yaw=-Math.PI/2;place();}
 }else if(!t.route&&(t.s<0||Math.abs(t.lat)>62)){crashAir('Самолёт выкатился с рулёжной дорожки','ground');return;}
if(t.v*KT>20&&!t.fast){t.fast=true;t.notes.push('Превышена скорость руления (20 узлов).');say('Слишком быстро для руления','warn');}
const lined=Math.abs(t.lat)<4&&Math.abs(t.yaw)<.12&&t.v<2;
t.wait=lined?t.wait+dt:0;
const rn=rwy().en;
let hint;
if(lined)hint='Доложите «готов» — ждите разрешения';
else if(t.routePending&&!t.route)hint='Загрузка маршрута руления…';
else if(t.route)hint=routeGuide(t);
else if(Math.abs(t.lat)>=4)hint='До осевой '+Math.round(Math.abs(t.lat))+' м. Выйдите на осевую, развернитесь вдоль ВПП '+rn+' и остановитесь.';
else if(Math.abs(t.yaw)>=.12)hint='Вы на осевой. Развернитесь вдоль ВПП '+rn+' и остановитесь.';
else hint='Остановитесь на осевой ВПП '+rn+'.';
show('<b>РУЛЕНИЕ</b><br><i>'+hint+'</i><br><small>'+Math.round(t.v*KT)+' уз</small><div><button id="toSkip">Сразу на полосу</button></div>');
/* Lined up and stopped: the crew reports ready once, then the tower clears for take-off. */
if(t.wait>2&&!t.ready){t.ready=true;ready();t.clearWait=1.6;}
else if(t.ready&&t.clearWait!==undefined){t.clearWait-=dt;if(t.clearWait<=0){delete t.clearWait;clear(t);}}
/* A premature full-throttle take-off is only possible when already on the runway, not from an apron or taxiway. */
else if(S.throttle>.6&&t.s>=0&&t.s<=MT_LEN&&Math.abs(t.lat)<=MT_WIDTH/2&&Math.abs(t.yaw)<.25){t.notes.push('Взлёт без разрешения.');say('Вы начали взлёт без разрешения','warn');t.phase='roll';taxiway(false);}}

function place(){const t=S.takeoff;
S.pos.copy(sternW).addScaledVector(axWorld,t.s).addScaledVector(axRight,t.lat);S.pos.y=MT_Y+GEAR_H;
setAttitude(course+t.yaw/D2R,t.theta/D2R,0);
S.vel.copy(axWorld).multiplyScalar(Math.cos(t.yaw)).addScaledVector(axRight,Math.sin(t.yaw)).setY(0).multiplyScalar(t.v);S.omega.set(0,0,0);}

/* returns true while the aircraft is rolling on the runway, so normal flight physics is skipped */
export function takeoffStep(dt){
const t=S.takeoff;if(!t)return false;
if(t.phase==='taxi'){taxi(t,dt);return true;}
if(t.phase==='done'&&t.rto){S.vel.set(0,0,0);S.gs=0;S.throttle=0;return true;}
if(t.phase!=='roll'){climb(t);return false;}
const ctl=readControls(dt),rho=airDensity(),ias=S.ias;
const n=(S.engOut&1)+(S.engOut>>1),T=thrustN((S.n1-20)/80)*(1-.5*n);
/* the elevator only bites close to rotation speed */
const bite=clamp((ias-t.vr+30)/30,0,1);
t.theta=clamp(t.theta+(ctl.pitch*9*D2R*bite-(Math.abs(ctl.pitch)<.05?4*D2R:0))*dt,0,16*D2R);
if(t.theta>14*D2R){crashAir('Удар хвостом о полосу: слишком большой угол на разбеге','ground');return true;}
if(t.rot===null&&t.theta>3*D2R)t.rot=ias;
const air=Math.max(0,t.v+(S.headwind||0)),q=.5*rho*air*air,CL=CL0[1]+CLA*t.theta,L=q*WING*CL,D=q*WING*(.044+(S.spdBrk?.07:0)+.05*CL*CL),m=massNow();
const mu=S.keys.Space||S.brakes?.4*(1-.35*(S.wet||0))*(S.spdBrk?1.25:1):.025,a=((S.reverse?-.4:1)*T-D-mu*Math.max(0,m*G-L*(S.spdBrk?.3:1)))/m;
t.v=Math.max(0,t.v+a*dt);if(S.throttle<.3&&t.v<3)t.v=0;
/* steering and a slight pull from a dead engine */
const pull=n===1?(S.engOut===1?-1:1)*.035*(T/90000):0;
t.yaw=clamp(t.yaw+(clamp(ctl.yaw+ctl.roll,-1,1)*.09+pull)*dt*clamp(t.v/15,0,1),-.2,.2);
t.s+=t.v*Math.cos(t.yaw)*dt;t.lat+=t.v*Math.sin(t.yaw)*dt;
place();S.gs=t.v*KT;S.vs=0;S.vsSm=0;S.radAlt=0;S.gload=1;
if(Math.abs(t.lat)>(S.field?30:22)){crashAir('Выкатывание за боковую кромку полосы','ground');return true;}
if(t.s>MT_LEN){crashAir('Выкатывание за торец полосы','ground');return true;}
if(t.max===undefined||ias>t.max)t.max=ias;
const call=ias>=t.vr?'ROTATE — на себя':ias>=t.v1?'V1 — взлёт продолжаем':ias>80?'80 узлов, до V1 можно прервать':'Разбег';
show('<b>ВЗЛЁТ • ПОЛОСА '+(S.field?'32R':'26')+'</b><br>V1 '+t.v1+' • VR '+t.vr+' • V2 '+t.v2+'<br><i>'+call+'</i><br><small>осталось '+Math.round(MT_LEN-t.s)+' м</small>');
if(t.max>50&&t.v<1&&S.throttle<.3){t.phase='done';t.rto=true;S.reverse=false;
finish('ПРЕРВАННЫЙ ВЗЛЁТ',[t.max<=t.v1?'Остановились на полосе, решение принято до V1.':'Прервали после V1: так делать нельзя, полосы может не хватить.']);}
if(L>m*G&&t.v>20){t.phase='climb';
place();S.pos.y+=.4;S.vel.y=1.5;S.apThrI=S.throttle;
if(t.rot!==null&&t.rot<t.vr-8)t.notes.push('Ранний подъём носа ('+Math.round(t.rot)+' уз при VR '+t.vr+').');
if(t.rot!==null&&t.rot>t.vr+12)t.notes.push('Поздний подъём носа ('+Math.round(t.rot)+' уз).');
say('Отрыв. Положительная скороподъёмность — шасси убрать (G).','good');}
return true;}

function climb(t){
if(t.phase!=='climb')return;
const h=(S.pos.y-MT_Y-GEAR_H)*3.28084;
if(!S.gear&&!t.gearUp){t.gearUp=true;if(h>600)t.notes.push('Шасси убраны поздно.');}
if(S.flaps===0&&!t.flapsUp){t.flapsUp=true;if(h<600||S.ias<t.v2+15)t.notes.push('Закрылки убраны рано: ждите 600 футов и скорость '+(t.v2+15)+'.');}
const call=!t.gearUp?'Шасси убрать — G':!t.flapsUp?(h<600||S.ias<t.v2+15?'Держите скорость не ниже V2':'Закрылки убрать — F'):'Набор до 3000 футов';
show('<b>НАБОР ВЫСОТЫ</b><br>V2 '+t.v2+' • сейчас '+Math.round(S.ias)+' уз<br><i>'+call+'</i><br><small>'+'над полосой '+Math.round(h)+' из 3000 футов<br>высотомер (от уровня моря) '+Math.round(pressureAltFt())+'</small>');
if(h>=3000){t.phase='done';
if(!t.gearUp)t.notes.push('Шасси так и не убраны.');
if(!t.flapsUp)t.notes.push('Закрылки не убраны.');
courseResult(Math.max(0,100-t.notes.length*15));
finish('ВЗЛЁТ ВЫПОЛНЕН • '+Math.max(0,100-t.notes.length*15)+'/100',t.notes.length?t.notes:['Все действия по порядку.']);}}

function finish(title,lines){
S.goAround=false;S.reverse=false;
show('<b>'+title+'</b><br>'+lines.join('<br>')+'<div><button id="toAgain">Повторить взлёт</button><button id="toLand">Зайти на посадку</button></div>');
syncPanel();}
