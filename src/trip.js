/* Cross-country flight: mountain airfield -> Moses Lake. Route points, NAV autopilot, controller dialogue. */
import * as THREE from 'three';
import {S,MT_Y,setAttitude} from './state.js';
import {scene} from './render.js';
import {aimW,axWorld,axRight,updateCarrierFrame} from './carrier.js';
import {fieldFrame,showField} from './airport.js';
import {resetFlight} from './flight.js';
import {resetTakeoff} from './takeoff.js';
import {radio,setFreq} from './comms.js';
import {resetDebrief} from './debrief.js';

/* [name, metres along the runway from the aim point, right of it, height ft, speed kt] */
const DEP=[['ГОРА-1',9000,0,6000,220],['ПЕРЕВАЛ',22000,3500,10000,250],['РУБЕЖ',38000,0,10000,250]];
const ARR=[['КОЛУМБИЯ',-34000,4500,8000,250],['ЭФРАТА',-20000,0,4500,210],['ФИНАЛ',-10000,0,2300,170]];
let trip=null,panel=null,land=null,last=0;

const say=(who,ru,back)=>{radio(who,'Двести семнадцатый, '+ru,'217.','atc');if(back)radio('ЭКИПАЖ',back+', двести семнадцатый.','217.','pilot');};
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const clearStick=()=>{S.stick.active=false;S.stick.x=0;S.stick.y=0;};

export function startTrip(){
 stop();
 S.field=null;S.gate=false;
 resetFlight('takeoff');
 last=S.time;
 trip={legs:DEP,i:0,nav:false,arrived:false,pi:0,ti:.5,climbed:false};
 S.trip=trip;
}

function stop(){
 const t=trip;trip=null;
 if(S.trip===t)S.trip=null;
 clearStick();
 if(panel)panel.style.display='none';
 if(land)land.visible=false;
}

/* behind a cloud layer the scene is swapped for the destination */
function swap(){
const veil=document.createElement('div');veil.style.cssText='position:fixed;inset:0;z-index:40;background:#dfe6ec;opacity:0;transition:opacity 1.2s;display:flex;align-items:center;justify-content:center;font:20px sans-serif;color:#31424f';
veil.textContent='Облачный слой • участок маршрута пропущен';document.body.appendChild(veil);requestAnimationFrame(()=>veil.style.opacity=1);
const t=trip;t.swapping=true;
setTimeout(()=>{if(trip!==t||S.trip!==t){veil.remove();return;}
const v=Math.hypot(S.vel.x,S.vel.z),h=S.pos.y-aimW.y;
S.field='mwh';S.mode='mountain-short';fieldFrame();updateCarrierFrame();showField();
S.pos.copy(aimW).addScaledVector(axWorld,-46000);S.pos.y=aimW.y+h;
S.vel.copy(axWorld).setY(0).normalize().multiplyScalar(v);setAttitude((Math.atan2(S.vel.x,-S.vel.z)*180/Math.PI+360)%360,3,0);S.omega.set(0,0,0);
if(!land){land=new THREE.Mesh(new THREE.PlaneGeometry(260000,260000).rotateX(-Math.PI/2),new THREE.MeshStandardMaterial({color:0x8d8462,roughness:1}));land.renderOrder=-30;scene.add(land);}
land.position.set(aimW.x,MT_Y-6,aimW.z);land.visible=true;
t.legs=ARR;t.i=0;t.arrived=true;t.swapping=false;t.pi=0;t.ti=S.throttle;
setFreq('APPROACH');
say('ПОДХОД','Мозес-Лейк подход, радар опознал. Снижайтесь восемь тысяч футов, курс на точку Колумбия.','Снижаюсь восемь тысяч');
veil.style.opacity=0;setTimeout(()=>veil.remove(),1300);},1600);}

function reached(){const t=trip,n=t.legs[++t.i];
if(!t.arrived&&!n){say('КОНТРОЛЬ','переходите на связь с Мозес-Лейк подход, всего доброго.','Перехожу на подход');swap();return;}
if(!n){stop();S.takeoff=null;S.radioFlags={};S.callouts={};resetDebrief();setFreq('TOWER');
say('ВЫШКА','Мозес-Лейк вышка, полоса три два правая, посадку разрешаю. Доложите шасси.','Посадку разрешили, полоса три два правая');return;}
const words={10000:'десять тысяч',4500:'четыре тысячи пятьсот',2300:'две тысячи триста'}[n[3]];
if(words)say(t.arrived?'ПОДХОД':'КОНТРОЛЬ',(n[3]>t.legs[t.i-1][3]?'набирайте ':'снижайтесь ')+words+' футов, следуйте на следующую точку.',(n[3]>t.legs[t.i-1][3]?'Набираю ':'Снижаюсь ')+words);}

function show(html){if(!panel){panel=document.createElement('div');panel.className='tripBox';
panel.addEventListener('pointerdown',e=>{if(e.target.id==='navBtn'){e.preventDefault();toggle();}});document.body.appendChild(panel);}
if(panel.dataset.h!==html){panel.innerHTML=html;panel.dataset.h=html;}
const rail=document.getElementById('keyrail'),top=Math.max(132,(rail?rail.getBoundingClientRect().bottom:0)+10);
if(panel.style.top!==top+'px')panel.style.top=top+'px';
panel.style.display='block';}
function toggle(){if(!trip||!trip.climbed)return;trip.nav=!trip.nav;trip.pi=0;trip.ti=S.throttle;if(!trip.nav)clearStick();}

function tick(){
if(!trip||S.paused)return;
const t=trip;
if(S.trip!==t||S.time<last||S.crashed){stop();return;}
const dt=Math.min(.2,S.time-last);last=S.time;
if(!t.climbed){ /* the take-off module flies the roll; take over once airborne */
const to=S.takeoff;
if(!to||to.phase!=='climb')return;
resetTakeoff();
t.climbed=true;S.goAround=false;t.pi=0;t.ti=S.throttle;
setFreq('APPROACH');
say('КОНТРОЛЬ','радар опознал. Набирайте десять тысяч футов по маршруту. Уберите шасси и закрылки.','Набираю десять тысяч');}
if(t.swapping)return;
const [name,along,right,feet,kt]=t.legs[t.i],r=S.pos.clone().sub(aimW),a=r.dot(axWorld),l=r.dot(axRight);
const goal=axWorld.clone().multiplyScalar(along-a).addScaledVector(axRight,right-l),dist=Math.hypot(goal.x,goal.z);
const h=(S.pos.y-aimW.y)*3.28084,hdg=Math.atan2(S.vel.x,-S.vel.z),brg=Math.atan2(goal.x,-goal.z),turn=wrap(brg-hdg);
if(t.nav){ /* fly through the normal physics: only the stick and the thrust lever are moved */
const bank=-Math.asin(Math.max(-1,Math.min(1,new THREE.Vector3(1,0,0).applyQuaternion(S.quat).y))),want=Math.max(-.45,Math.min(.45,turn*1.4));
S.stick.x=Math.max(-.7,Math.min(.7,(want-bank)*2.2));
const gamma=Math.asin(Math.max(-1,Math.min(1,S.vel.y/Math.max(40,S.vel.length())))),target=Math.max(-.07,Math.min(.11,(feet-h)/9000));
t.pi=Math.max(-.6,Math.min(.6,t.pi+(target-gamma)*dt*1.5));S.stick.y=Math.max(-.6,Math.min(.6,(target-gamma)*5+t.pi));
S.stick.active=true;
const err=kt-S.ias;S.at=false;t.ti=Math.max(.05,Math.min(.95,t.ti+err*.002*dt));S.throttle=Math.max(.05,Math.min(1,t.ti+err*.015));}
const list=t.legs.map((p,i)=>i<t.i?'✔ '+p[0]:i===t.i?'▶ '+p[0]:'○ '+p[0]).join('  ');
let gearHint='';
if(t.arrived){if(!S.gear)gearHint='<br><i>Выпустите шасси (G)</i>';else if(S.flaps<2)gearHint='<br><i>Закрылки ПОСАД. (F)</i>';}
else if(S.gear)gearHint='<br><i>Уберите шасси (G)</i>';
else if(S.flaps>0&&h>600&&S.ias>150)gearHint='<br><i>Закрылки 0 (F)</i>';
show('<b>'+(t.arrived?'ПРИБЫТИЕ • МОЗЕС-ЛЕЙК':'ВЫЛЕТ • ГОРНЫЙ АЭРОДРОМ')+'</b><br>'+list+'<br>'+name+': курс '+Math.round((brg*180/Math.PI+360)%360)+'° • '+Math.round(dist/1000)+' км<br>высота '+Math.round(h/100)*100+' / '+feet+' футов • скорость '+kt+' уз'+gearHint+'<br><button class="hbtn" id="navBtn" type="button">'+(t.nav?'NAV-автопилот ВКЛ (0)':'Включить NAV-автопилот (0)')+'</button>');
/* passed or close enough */
if(dist<1500||(Math.abs(turn)>1.7&&dist<5000))reached();}

addEventListener('keydown',e=>{if(e.code==='Digit0'&&!e.repeat&&!/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))toggle();});
setInterval(tick,60);

const btn=document.createElement('button');btn.type='button';btn.className='cta';btn.id='startTrip';btn.style.cssText='display:block;width:100%;margin:16px 0 0';
btn.textContent='✈ Перелёт: горный аэродром → Мозес-Лейк (10–15 минут)';
btn.title='Взлёт с горного аэродрома, маршрут через облачный слой, заход и посадка в Мозес-Лейк';
btn.addEventListener('click',startTrip);
document.querySelector('#briefing .missionLaunch')?.before(btn);
