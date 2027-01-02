/* Approach telemetry, stabilised-approach gates and debrief charts. */
import {R2D,TAN35} from './config.js';
import {S,isMountain} from './state.js';
import {aimW,axWorld,axRight} from './carrier.js';

const GATES=[{ft:1000,v:[110,150],gs:.7,lat:3},{ft:500,v:[112,135],gs:.6,lat:2.5},{ft:200,v:[112,130],gs:.6,lat:2}];
const ISSUE_ORDER=['gear','flaps','hook','speedHigh','speedLow','gsHigh','gsLow','sink','latRight','latLeft'];
let data=[],gates={},issues={},last=0,prevH=null;

export function resetDebrief(){data=[];gates={};issues={};last=0;prevH=null;}
export function noteIssue(key,text,score=0){const cur=issues[key];if(!cur||score>cur.score)issues[key]={key,text,score};}
const issueList=()=>Object.values(issues).sort((a,b)=>ISSUE_ORDER.indexOf(a.key)-ISSUE_ORDER.indexOf(b.key));

export function sampleDebrief(){
if(S.onDeck||S.trapped||S.crashed)return;
const t=S.pos.clone().sub(aimW),d=-t.dot(axWorld),h=(S.pos.y-aimW.y)*3.28084;
if(d<=30||d>15000){prevH=h;return;}
const gs=Math.atan2(S.pos.y-aimW.y,d)*R2D-3.5,lat=t.dot(axRight),vs=S.vs*196.85,gsFt=(S.pos.y-aimW.y-d*TAN35)*3.28084;
for(const g of GATES)if(prevH!==null&&prevH>g.ft&&h<=g.ft){
const bad=[];
if(!S.gear)bad.push('шасси');
if(S.flaps!==2)bad.push('закрылки');
if(!isMountain()&&!S.hook)bad.push('крюк');
if(S.ias<g.v[0])bad.push('скорость '+Math.round(S.ias)+' уз ('+Math.round(S.ias-121)+' к 121)');
if(S.ias>g.v[1])bad.push('скорость '+Math.round(S.ias)+' уз (+'+Math.round(S.ias-121)+' к 121)');
if(gs>g.gs)bad.push('выше глиссады на '+gs.toFixed(1)+'° ('+Math.round(Math.abs(gsFt))+' фт)');
if(gs<-g.gs)bad.push('ниже глиссады на '+Math.abs(gs).toFixed(1)+'° ('+Math.round(Math.abs(gsFt))+' фт)');
if(Math.abs(Math.atan2(lat,d)*R2D)>g.lat)bad.push((lat>0?'правее оси на ':'левее оси на ')+Math.round(Math.abs(lat))+' м');
if(vs<-1200)bad.push('снижение '+Math.round(-vs)+' фт/мин');
gates[g.ft]={d,bad};}
prevH=h;
if(S.time-last<.2)return;last=S.time;
data.push({d,ias:S.ias,vs,gs,lat});if(data.length>1500)data.shift();}

/* 8 points per failed gate; the autopilot is not graded */
export const gatePenalty=()=>S.ap?0:8*Object.values(gates).filter(g=>g.bad.length).length;

export const debriefText=()=>{
const out=[],list=issueList();
if(list.length){out.push('ОТЧЁТ ПО ПОЛЁТУ — ЧТО БЫЛО НЕ ТАК:');for(const i of list)out.push('  • '+i.text);}
else out.push(GATES.some(g=>gates[g.ft]?.bad.length)?'ОТЧЁТ ПО ПОЛЁТУ: пороговых нарушений нет; отклонения на рубежах ниже.':'ОТЧЁТ ПО ПОЛЁТУ: замечаний нет.');
for(const g of GATES){const r=gates[g.ft];if(r)out.push('Рубеж '+g.ft+' фт: '+(r.bad.join(', ')||'стабилен'));}
return out;};

const CHARTS=[['Скорость, уз','ias',[118,125],90,180],['Вертикальная, фт/мин','vs',[-900,-600],-2000,500],
['Отклонение от глиссады, °','gs',[-.3,.3],-2,2],['Отклонение от оси, м','lat',[-5,5],-80,80]];

export function renderDebrief(anchor){
let box=document.getElementById('resDebrief');
if(!box){box=document.createElement('div');box.id='resDebrief';anchor.after(box);}
box.innerHTML='';
const title=text=>{const e=document.createElement('div');e.className='reportTitle';e.textContent=text;box.appendChild(e);};
title('ОТЧЁТ ПО ПОЛЁТУ • ЧТО БЫЛО НЕ ТАК');
const report=document.createElement('div');report.className='gates';
const il=issueList(),gateFailed=GATES.some(g=>gates[g.ft]?.bad.length);
if(il.length){for(const it of il){const e=document.createElement('div');e.className='bad';e.textContent='✖ '+it.text;report.appendChild(e);}}
else{const e=document.createElement('div');e.className=gateFailed?'bad':'good';e.textContent=gateFailed?'Нарушений порогов отбоя не было; отклонения на рубежах — ниже.':'✔ Замечаний нет — заход стабилен.';report.appendChild(e);}
box.appendChild(report);
title('КОНТРОЛЬ ПО РУБЕЖАМ');
const list=document.createElement('div');list.className='gates';
for(const g of GATES){const r=gates[g.ft];if(!r)continue;const e=document.createElement('div');e.className=r.bad.length?'bad':'good';
e.textContent=(r.bad.length?'✖ ':'✔ ')+g.ft+' фт: '+(r.bad.join(', ')||'заход стабилен');list.appendChild(e);}
box.appendChild(list);
if(data.length<5){const note=document.createElement('div');note.className='reportNote';note.textContent='Заход слишком короткий: графиков нет.';box.appendChild(note);return;}
const grid=document.createElement('div');grid.className='charts';box.appendChild(grid);
const far=Math.max(...data.map(p=>p.d));
for(const [title,key,band,lo,hi] of CHARTS){
const c=document.createElement('canvas');c.width=440;c.height=130;grid.appendChild(c);
const g=c.getContext('2d'),X=d=>8+(1-d/far)*424,Y=v=>24+(1-(Math.max(lo,Math.min(hi,v))-lo)/(hi-lo))*88;
g.fillStyle='#07131f';g.fillRect(0,0,440,130);
g.fillStyle='rgba(61,220,132,.18)';g.fillRect(8,Y(band[1]),424,Y(band[0])-Y(band[1]));
g.strokeStyle='rgba(255,179,71,.55)';g.font='10px sans-serif';
for(const q of GATES){const r=gates[q.ft];if(!r)continue;g.beginPath();g.moveTo(X(r.d),20);g.lineTo(X(r.d),114);g.stroke();g.fillStyle='#ffb347';g.fillText(q.ft,X(r.d)+2,122);}
g.strokeStyle='#5ec8ff';g.lineWidth=2;g.beginPath();data.forEach((p,i)=>i?g.lineTo(X(p.d),Y(p[key])):g.moveTo(X(p.d),Y(p[key])));g.stroke();
g.fillStyle='#e6f4fb';g.font='bold 12px sans-serif';g.fillText(title,8,15);
g.fillStyle='#8fb8cf';g.font='10px sans-serif';g.textAlign='right';g.fillText((far/1000).toFixed(1)+' км → касание',432,15);}}
