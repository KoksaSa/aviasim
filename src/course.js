/* Training course: lessons open one after another; progress is kept separately for each pilot name. */
import {$} from './config.js';
import {S} from './state.js';
import {resetFlight} from './flight.js';
import {applyWeatherPreset} from './environment.js';
import {say} from './comms.js';
import {pilotName} from './pilot.js';

/* [title, flight mode, weather, failure, passing score] */
const L=[['Короткий финал на полосу','mountain-short','clear','none',60],['Взлёт','takeoff','clear','none',70],
['Заход по долине','mountain','clear','none',65],['Короткий финал на палубу','short','clear','none',60],
['Заход на палубу, 8 км','long','clear','none',70],['Ночная палуба','short','night','none',65],
['Отказ двигателя на взлёте','takeoff','clear','engine',60],['Палуба в грозу','long','storm','none',65]];
const KEY=()=>'azura217_course_'+pilotName();
const done=()=>{try{return Math.min(L.length,+localStorage.getItem(KEY())||0);}catch(e){return 0;}};
let active=null;

const box=document.createElement('details');box.className='course';
const anchor=document.querySelector('#briefing .places');if(anchor)anchor.before(box);

function render(){const d=done();
box.innerHTML='<summary>🎓 Курс обучения: пройдено '+d+' из '+L.length+'</summary>'+L.map((l,i)=>
'<button class="lesson'+(i<d?' ok':'')+'" data-i="'+i+'"'+(i>d?' disabled':'')+'>'+(i<d?'✔':i>d?'🔒':'▶')+' '+(i+1)+'. '+l[0]+' <i>от '+l[4]+' баллов</i></button>').join('');}

box.addEventListener('click',e=>{const b=e.target.closest('button.lesson');if(!b||b.disabled)return;
active=+b.dataset.i;const [,mode,wx,fail]=L[active];S.field=null;
if($('failSel'))$('failSel').value=fail;applyWeatherPreset(wx,true);resetFlight(mode);});
/* any other start leaves the course */
$('briefing').addEventListener('click',e=>{if(e.target.closest('button.mcard,#startMission'))active=null;},true);

export function courseResult(score,autopilot){
if(active===null)return;const l=L[active];
if(autopilot){say('Урок не засчитан: посадка на автопилоте','warn');return;}
if(score<l[4]){say('Урок «'+l[0]+'»: нужно '+l[4]+' баллов, получено '+score+'. R: повторить','warn');return;}
if(active===done()){try{localStorage.setItem(KEY(),String(active+1));}catch(e){}}
say('Урок «'+l[0]+'» пройден!','good');render();}

document.addEventListener('pilotchange',()=>{active=null;render();});
document.addEventListener('pilotrename',render);
render();
