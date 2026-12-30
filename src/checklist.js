/* Before take-off and before landing checklists: items tick themselves from the aircraft state. Key Y hides. */
import {S,inFlight,isMountain,baroSet} from './state.js';
import {aimW,axWorld} from './carrier.js';
import {sndSwitch} from './comms.js';

let box=null,hidden=false,lastTime=0,prevH=null,takeoffDone=null,missed=[];
const qnhOk=()=>baroSet()===S.qnh;

const TAKEOFF=()=>[
['Закрылки взлётные (F)',S.flaps===1],
['Спойлеры убраны (B)',!S.spdBrk],
['Реверс выключен (J)',!S.reverse],
['Давление '+S.qnh+' ( , . )',qnhOk()],
...(S.diff==='real'?[['Триммер взлётный ( [ ] )',S.trim!==null&&S.trim>.09&&S.trim<.13]]:[])];

const LANDING=()=>[
['Шасси выпущены (G)',S.gear],
['Закрылки посадочные (F)',S.flaps===2],
...(isMountain()?[]:[['Крюк выпущен (H)',S.hook]]),
['Спойлеры убраны (B)',!S.spdBrk],
['Давление '+S.qnh+' ( , . )',qnhOk()]];

/* gear, flaps and hook are already graded by the 500 ft gate, so only the rest costs extra points */
export const checklistPenalty=()=>S.ap?0:5*missed.length;
export const checklistText=()=>missed.map(n=>'Чек-лист перед посадкой, пропущено: '+n);

function render(title,items){
if(!box){box=document.createElement('div');box.id='checkBox';document.body.appendChild(box);}
const html='<b>'+title+'</b>'+items.map(([n,ok])=>'<div class="'+(ok?'ok':'no')+'">'+(ok?'✔ ':'○ ')+n+'</div>').join('')+'<small>Y: скрыть</small>';
if(box.dataset.h!==html){box.innerHTML=html;box.dataset.h=html;}
box.style.display='block';}

function tick(){
if(S.time<lastTime){prevH=null;takeoffDone=null;missed=[];}
lastTime=S.time;
if(!inFlight()||S.crashed||S.onDeck||S.trapped){if(box)box.style.display='none';return;}
const to=S.takeoff;
if(to&&to.phase!=='done'){
if(to.phase==='roll'&&takeoffDone!==to){takeoffDone=to;
for(const [n,ok] of TAKEOFF())if(!ok)to.notes.push('Чек-лист перед взлётом: '+n+'.');}
if(!hidden&&to.phase==='taxi')render('ПЕРЕД ВЗЛЁТОМ',TAKEOFF());else if(box)box.style.display='none';
return;}
const t=S.pos.clone().sub(aimW),d=-t.dot(axWorld),h=(S.pos.y-aimW.y)*3.28084;
if(prevH!==null&&prevH>500&&h<=500&&d>0&&d<6000)
missed=LANDING().filter(([n,ok])=>!ok&&/Спойлеры|Давление/.test(n)).map(([n])=>n);
prevH=h;
if(!hidden&&!S.goAround&&d>0&&d<7000&&h<2000)render('ПЕРЕД ПОСАДКОЙ',LANDING());else if(box)box.style.display='none';}

addEventListener('keydown',e=>{if(e.code==='KeyY'&&!e.repeat&&!/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)){sndSwitch();hidden=!hidden;if(box)box.style.display='none';}});
setInterval(()=>{if(!S.paused)tick();},250);
