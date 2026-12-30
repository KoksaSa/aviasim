/* Missions that join the centreline from the side (90°) or from the downwind leg (180°). */
import {S,MT_Y,isMountain,setAttitude} from './state.js';
import {aimW,axWorld,axRight} from './carrier.js';
import {resetFlight} from './flight.js';
import {say,radio,RADIO,stopSpeech} from './comms.js';
import {syncPanel} from './controls.js';

const FIELDS={carrier:['Авианосец','long',null],kmwh:['Мозес-Лейк','mountain-long','mwh'],valley:['Горный аэродром','mountain-long',null]};
const KINDS={l90:'90° слева',r90:'90° справа',d180:'180° встречным'};
let current=null,lastTime=0;

/* put the aircraft on the base or downwind leg and let the pattern guidance lead it in */
function place(c){
const valley=c.field==='valley',far=valley?12000:6500,feet=valley?4300:1500,right=c.kind==='r90',rnd=()=>Math.random()-.5;
const along=c.kind==='d180'?rnd()*1000:-far+rnd()*600,lat=c.kind==='d180'?(Math.random()<.5?-1:1)*(2200+rnd()*300):(right?1:-1)*(4200+rnd()*900);
S.pos.copy(aimW).addScaledVector(axWorld,along).addScaledVector(axRight,lat);S.pos.y=aimW.y+feet/3.28084;
const dir=c.kind==='d180'?axWorld.clone().negate():axRight.clone().multiplyScalar(right?-1:1);
dir.setY(0).normalize();
setAttitude((Math.atan2(dir.x,-dir.z)*180/Math.PI+360)%360,4,0);
S.vel.copy(dir).multiplyScalar(90);S.omega.set(0,0,0);
S.gear=false;S.gearPos=0;S.flaps=1;S.at=false;S.throttle=S.diff==='real'?.45:.28;S.apThrI=S.throttle;S.n1=20+80*S.throttle;
syncPanel();
/* drop the straight-in chatter queued by the restart and talk about this intercept */
RADIO.queue.length=0;stopSpeech();
const who=c.field==='carrier'?'ПОСАДКА':'ВЫШКА',side=c.kind==='d180'?'на обратном курсе':c.kind==='r90'?'справа от оси':'слева от оси';
radio('ЭКИПАЖ',(c.field==='carrier'?'Посадка':'Вышка')+', Азура двести семнадцатый, '+side+', прошу заход.','Azura 217, request approach.','pilot');
radio(who,'Двести семнадцатый, выходите на посадочный, доложите на финале.','217, report established.','atc');
/* the pattern module clears itself when a flight restarts, so hand over a moment later */
setTimeout(()=>{if(current!==c)return;
S.circuit={leg:c.kind==='d180'?2:3,mirror:lat>0};S.goAround=true;
say('Выход на осевую: следуйте курсу в окне подсказок. Шасси, закрылки'+(c.field==='carrier'?' и крюк':'')+' до финала.','good');},450);}

function launch(c){current=c;const [,mode,field]=FIELDS[c.field];S.field=field;resetFlight(mode);place(c);lastTime=S.time;}

const box=document.createElement('details');box.className='intercepts';
box.innerHTML='<summary>🧭 Выход на осевую: сбоку и встречным курсом</summary>'+Object.entries(FIELDS).map(([f,[name]])=>
'<div class="irow"><b>'+name+'</b>'+Object.entries(KINDS).map(([k,n])=>'<button data-f="'+f+'" data-k="'+k+'">'+n+'</button>').join('')+'</div>').join('');
document.querySelector('#briefing .missionLaunch')?.before(box);
box.addEventListener('click',e=>{const b=e.target.closest('button');if(b)launch({field:b.dataset.f,kind:b.dataset.k});});

/* R repeats the same intercept; any other start card leaves it */
document.getElementById('briefing').addEventListener('click',e=>{if(e.target.closest('button.mcard,button.lesson,#startMission'))current=null;},true);
addEventListener('keydown',e=>{if(e.code==='KeyR'&&current&&!e.repeat&&!/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))setTimeout(()=>launch(current),60);});
