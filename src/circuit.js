/* Go-around and left-hand traffic pattern: guidance, radio calls and a fresh graded approach, no restart. */
import {S,inFlight,isMountain} from './state.js';
import {aimW,axWorld,axRight} from './carrier.js';
import {radio,say} from './comms.js';
import {resetDebrief} from './debrief.js';

let box=null,lastTime=0,wasDown=false;
const tower=()=>isMountain()?'ВЫШКА':'ПОСАДКА';
/* the mountain valley is narrow: climb above the ridges and fly a long final */
const plan=()=>{const valley=isMountain()&&!S.field,alt=valley?4300:1200,far=valley?12000:6500,side=S.field==='lpma'?2200:-2200, /* Madeira: stay over the ocean */
out=valley?5000:2500;
return {alt,far,legs:[['Набор по курсу посадки',out,0,'climb straight ahead','Набирайте '+alt+' футов по курсу посадки.'],
['Левый разворот',out,side,'turn left crosswind','Левый разворот, выходите на участок к обратному.'],
['Обратный курс',-far+1000,side,'left downwind','Вы на обратном, доложите траверз. Шасси и закрылки по готовности.'],
['Выход на финал',-far,0,'turn base and final','Разрешаю разворот на посадочный, займите ось.']]};};

function start(){S.circuit={leg:0};S.goAround=true;call(0);}
function call(i){const l=plan().legs[i];const ru=S.field==='lpma'?l[4].replace('Левый разворот','Правый разворот'):l[4];radio(tower(),'Двести семнадцатый. '+ru,'217, '+l[3]+'.','atc');say(l[4],'good');}
function stop(){S.circuit=null;if(box)box.style.display='none';}
function show(html){if(!box){box=document.createElement('div');box.id='circuitBox';document.body.appendChild(box);}
if(box.dataset.h!==html){box.innerHTML=html;box.dataset.h=html;}box.style.display='block';}

function tick(){
if(S.time<lastTime){stop();wasDown=false;}
lastTime=S.time;
const flying=inFlight()&&!S.crashed&&!S.onDeck&&!S.trapped&&!S.trip&&!(S.takeoff&&S.takeoff.phase!=='done');
if(!flying){if(S.onDeck)wasDown=true;stop();return;}
const t=S.pos.clone().sub(aimW),along=t.dot(axWorld),lat=t.dot(axRight),h=(S.pos.y-aimW.y)*3.28084;
if(!S.circuit){
/* go-around button, climbing away after a wave-off, or a bolter */
if(S.goAround||(S.callouts.wo&&S.vs>3)||(wasDown&&S.vs>1)){wasDown=false;start();}
return;}
S.goAround=true; /* keeps approach warnings quiet until established on final */
const p=plan(),c=S.circuit,mirror=c.mirror?-1:1,hdg=Math.atan2(S.vel.x,-S.vel.z)*180/Math.PI;
if(c.leg<p.legs.length){
const [name,x,y0]=p.legs[c.leg],y=y0*mirror,g=axWorld.clone().multiplyScalar(x-along).addScaledVector(axRight,y-lat),dist=Math.hypot(g.x,g.z);
const brg=(Math.atan2(g.x,-g.z)*180/Math.PI+360)%360,turn=((brg-hdg+540)%360)-180;
show('<b>КРУГ • '+name+'</b><br><i>курс '+Math.round(brg)+'° '+(Math.abs(turn)<8?'▲':turn>0?'вправо ▶':'◀ влево')+'</i><br>до точки '+(dist/1000).toFixed(1)+' км<br>высота над полосой '+Math.round(h/50)*50+' / '+p.alt+' футов'+(S.ap?'<br><i>отключите автопилот (Z)</i>':''));
if(dist<800&&(c.leg>0||h>p.alt-500)){c.leg++;if(c.leg<p.legs.length)call(c.leg);}
/* passed the first point while still low: keep climbing straight ahead */
return;}
const fwd=Math.abs(((Math.atan2(axWorld.x,-axWorld.z)*180/Math.PI-hdg+540)%360)-180);
show('<b>КРУГ • ФИНАЛ</b><br><i>'+(Math.abs(lat)>200?(lat>0?'ось левее':'ось правее'):'выходите на курс посадки')+'</i><br>до полосы '+(-along/1000).toFixed(1)+' км');
if(Math.abs(lat)<250&&fwd<20&&along<-1800){stop();S.goAround=false;S.callouts={};S.radioFlags={};resetDebrief();
radio(tower(),'Двести семнадцатый, вы на посадочном, продолжайте заход.','217, established, continue.','atc');
radio('ЭКИПАЖ','На посадочном, продолжаю, двести семнадцатый.','Established, 217.','pilot');say('Вы на финале. Заход оценивается заново.','good');}
else if(along>-1000&&Math.abs(lat)>400)c.leg=0;} /* overshot: go round once more */

setInterval(()=>{if(!S.paused)tick();},200);
