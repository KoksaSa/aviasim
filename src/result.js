import {$,LB_KEY,REF,clamp} from './config.js';
import {S,MT_LEN,isMountain,missionDef} from './state.js';
import {syncPanel} from './controls.js';
import {pilotName} from './pilot.js';
import {courseResult} from './course.js';
import {checklistPenalty,checklistText} from './checklist.js';
import {gatePenalty,debriefText,renderDebrief} from './debrief.js';
import {RADIO,stopSpeech,say} from './comms.js';
import {vibratePhone} from './phone-link.js';

let BOARD=[],lbFilter='all',lbSort='score',lbNewId=null,lbBackup=null;
function loadBoard(){
try{const raw=localStorage.getItem(LB_KEY);
if(raw){const p=JSON.parse(raw);if(Array.isArray(p))BOARD=p.filter(r=>r&&typeof r.score==='number');}
}catch(e){BOARD=[];}
if(!BOARD.length)BOARD=REF.slice();
BOARD.forEach(r=>{if(!r.grade)r.grade=gradeWord(r.score);});}
function saveBoard(){try{localStorage.setItem(LB_KEY,JSON.stringify(BOARD.slice(0,60)));}catch(e){}}
function gradeWord(s){return s>=90?'ОТЛИЧНО':s>=75?'ХОРОШО':s>=60?'УДОВЛ.':s>=40?'ПЛОХО':'НЕУД.';}
function gradeCls(s){return s>=75?'g':s>=40?'m':'b';}
function addRecord(rec){BOARD.push(rec);BOARD.sort((a,b)=>b.score-a.score);BOARD=BOARD.slice(0,60);saveBoard();}
function bestOf(filter){const l=BOARD.filter(r=>filter==='mine'?r.src==='you':filter==='manual'?r.mode==='manual':true);
return l.length?l.reduce((a,b)=>b.score>a.score?b:a):null;}
function renderBoard(){
const body=$('lbBody');body.innerHTML='';
let list=BOARD.slice();
if(lbFilter==='mine')list=list.filter(r=>r.src==='you');
if(lbFilter==='manual')list=list.filter(r=>r.mode==='manual');
if(lbSort==='score')list.sort((a,b)=>b.score-a.score||a.sink-b.sink);
else if(lbSort==='sink')list.sort((a,b)=>a.sink-b.sink||b.score-a.score);
else list.sort((a,b)=>b.ts-a.ts);
list=list.slice(0,20);
if(!list.length){body.innerHTML='<tr><td colspan="9" class="lbEmpty">Пока нет записей в этой категории. Выполните посадку — она появится здесь.</td></tr>';return;}
list.forEach((r,i)=>{
const tr=document.createElement('tr');
tr.className=(r.src==='you'?'you ':'')+(r.id===lbNewId?'new':'');
const d=new Date(r.ts);
const ds=String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
tr.innerHTML='<td class="rk">'+(i+1)+'</td>'+
'<td>'+r.name+'<span class="badge '+(r.src==='you'?'you':'ref')+'">'+(r.src==='you'?(r.name.startsWith(pilotName()+' •')||r.name.startsWith('ВЫ •')?'ВЫ':'ИГРОК'):'ЭТАЛОН')+'</span><span class="badge '+(r.mode==='auto'?'auto':'man')+'">'+(r.mode==='auto'?'АП':'ВРУЧН.')+'</span></td>'+
'<td class="sc '+gradeCls(r.score)+'">'+r.score+'</td>'+
'<td>'+(r.wire===0?'ГОРЫ':'№'+r.wire)+'</td><td>'+r.sink.toFixed(2)+'</td>'+
'<td class="hideSm">'+Math.round(r.speed)+'</td><td class="hideSm">'+Math.abs(r.lat).toFixed(1)+' м</td>'+
'<td class="hideSm">'+Math.round(r.wind*1.94384)+' уз</td><td class="hideSm">'+ds+'</td>';
body.appendChild(tr);});}

document.addEventListener('pilotchange',()=>{updateBriefRecord();renderBoard();});
document.addEventListener('pilotrename',()=>{const r=BOARD.find(x=>x.id===lbNewId);
if(r&&$('result').classList.contains('show')){r.name=pilotName()+' • AZ-217';saveBoard();}renderBoard();updateBriefRecord();});
function updateBriefRecord(){
const b=bestOf('all'),m=BOARD.filter(r=>r.src==='you'&&r.name.startsWith(pilotName()+' •')).sort((x,y)=>y.score-x.score)[0];
$('briefRecord').textContent=b?('🏆 Рекорд эскадрильи: '+b.score+'/100 • '+b.name+(m?('   |   Ваш лучший: '+m.score+'/100'):'   |   Ваших записей пока нет')):'';}

export function initLeaderboard(){
$('lbFilter').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{
lbFilter=b.dataset.f;$('lbFilter').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));renderBoard();}));
$('lbSort').addEventListener('change',e=>{lbSort=e.target.value;renderBoard();});
$('lbClear').addEventListener('click',()=>{
const mine=BOARD.filter(r=>r.src==='you');
if(!mine.length){say('Своих записей пока нет','warn');return;}
lbBackup=mine.slice();BOARD=BOARD.filter(r=>r.src!=='you');saveBoard();renderBoard();
$('lbUndo').classList.add('show');updateBriefRecord();});
$('lbUndoBtn').addEventListener('click',()=>{
if(!lbBackup)return;
BOARD=BOARD.concat(lbBackup);BOARD.sort((a,b)=>b.score-a.score);saveBoard();lbBackup=null;
$('lbUndo').classList.remove('show');renderBoard();updateBriefRecord();say('Записи восстановлены','good');});
$('lbCsv').addEventListener('click',()=>{
const rows=[['#','ЭКИПАЖ','ИСТОЧНИК','РЕЖИМ','ОЦЕНКА','ТРОС','VS м/с','УЗ','ОСЕВАЯ м','ВЕТЕР уз','ВОЛНЫ','ДАТА']];
BOARD.slice().sort((a,b)=>b.score-a.score).forEach((r,i)=>rows.push([i+1,r.name,r.src==='you'?'ВЫ':'ЭТАЛОН',r.mode==='auto'?'АП':'ВРУЧНУЮ',r.score,r.wire,r.sink.toFixed(2),Math.round(r.speed),Math.abs(r.lat).toFixed(1),Math.round(r.wind*1.94384),r.sea,new Date(r.ts).toLocaleString('ru-RU')]));
const csv='\uFEFF'+rows.map(r=>r.join(';')).join('\n');
const b=new Blob([csv],{type:'text/csv;charset=utf-8'});
const a=document.createElement('a');a.download='azura217-leaderboard.csv';a.href=URL.createObjectURL(b);a.click();
setTimeout(()=>URL.revokeObjectURL(a.href),3000);say('Табло выгружено в CSV','good');});
loadBoard();updateBriefRecord();
}

function gradeInfo(){
if(!S.touch)return{score:0,grade:'НЕТ ОЦЕНКИ',cls:'bad',lso:'«Заход не завершён».'};
const mountain=isMountain(),wire=mountain?0:S.trapWire+1;
const gsRMS=S.gsSamples?Math.sqrt(S.gsSum/S.gsSamples):0;
let score=100-(mountain?0:Math.abs(wire-3)*9)-Math.max(0,S.touch.sink-(mountain?1.8:3.2))*7-Math.abs(S.touch.lat)*1.2-Math.abs(S.touch.speed-121)*.35-gsRMS*18-(S.touch.sink>(mountain?3.2:4.6)?8:0)-S.bounces*8;
score=Math.round(clamp(score-gatePenalty()-checklistPenalty(),0,100));
let grade,cls,lso;
if(score>=90){grade='ОТЛИЧНО';cls='good';lso=mountain?'«Точно в зоне касания, по осевой. Отличная посадка на горном аэродроме».':'«В глиссаде, по центру, у цели. Образцовый заход, двести семнадцатый».';}
else if(score>=75){grade='ХОРОШО';cls='good';lso='«Хороший заход. Небольшие отклонения — засчитано».';}
else if(score>=60){grade='УДОВЛЕТВОРИТЕЛЬНО';cls='mid';lso='«Приемлемо, но работайте над глиссадой и скоростью».';}
else if(score>=40){grade='ПЛОХО';cls='mid';lso='«Слабый заход. Разбор обязателен».';}
else{grade='НЕУДОВЛЕТВОРИТЕЛЬНО';cls='bad';lso=mountain?('«Опасный заход. Повторите заход на полосу '+(S.field?'32R':'26')+'».'):'«Опасный заход. Так на палубу не садятся».';}
return{score,grade,cls,lso,gsRMS,wire};}
function crashAdvice(reason){
const r=reason.toLowerCase();
if(r.includes('g-loc'))return '<b>Потеря сознания от перегрузки.</b>Blood уходит от головы: сначала серая пелена, потом туннель и темнота. Увидели «ТУННЕЛЬНОЕ ЗРЕНИЕ» — <b>немедленно отпустите штурвал</b> и разгрузите самолёт до 1 g.';
if(r.includes('перегрузка больше'))return '<b>Разрушение конструкции.</b> Тянуть штурвал на большой скорости нельзя: перегрузка растёт как квадрат скорости. Работайте плавно, следите за G-метром.';
if(r.includes('корму'))return 'Вы шли <b>ниже глиссады</b> и срезали корму. Держите «шарик» между зелёными: красный — <b>тягу добавить (Shift)</b> и нос вверх (W).';
if(r.includes('без выпущенного шасси'))return 'Шасси не выпущены. На финале <b>G</b> — три зелёных на EICAS. Выпустите шасси заранее, за 4 км.';
if(r.includes('вертикальная скорость')||r.includes('разрушение шасси'))return isMountain()?'<b>Разрушение шасси при касании быстрее 5 м/с.</b> Для горного аэродрома норма — <b>1–2 м/с</b>; выше 3 м/с посадка считается жёсткой. Перед касанием плавно выровняйте самолёт и уменьшите снижение.':'<b>Жёсткое касание</b> (больше 6.5 м/с). Норма для палубы — <b>3–4 м/с</b>: держите 3.5° и ~120 уз.';
if(r.includes('обрыв троса'))return 'Зацеп на <b>большой скорости</b>. Держите ~120 уз, закрылки ПОСАД. (F).';
if(r.includes('бортом')||r.includes('надстройкой'))return 'Ушли <b>в сторону от осевой</b>. Ромб локализатора — по центру: правее — крен влево (A).';
if(r.includes('океан')||r.includes('недолёт'))return '<b>Недолёт.</b> Не бросайте тягу рано: 3.5° и ~120 уз до касания, <b>без выравнивания</b>.';
if(r.includes('скатился'))return 'Потеряли скорость на палубе. После касания — <b>полная тяга</b> (Shift), трос сам остановит.';
if(r.includes('скорости'))return '<b>Превышение скорости.</b> Тягу убрать (Ctrl), щиток (B), до 120 уз к финалу.';
return isMountain()?('Повторите заход на <b>полосу '+(S.field?'32R':'26')+'</b>: держите глиссаду 3.5° и после касания тормозите <b>Пробелом</b>.'):'Держите <b>глиссаду 3.5°</b> и ~120 уз, крюк выпущен — и зацепите <b>3-й трос</b>.';}

function showResult(ok){
if(S.resultShown)return;
S.resultShown=true;
vibratePhone(ok?'success':'end');
RADIO.queue.length=0;stopSpeech();
const gi=gradeInfo(),mountain=isMountain(),md=missionDef();
$('resSub').textContent=ok?'РАЗБОР ЗАХОДА • '+(md?md.name+' • ':'')+(mountain?(S.field?'МОЗЕС-ЛЕЙК • RWY 32R':'ГОРНЫЙ АЭРОДРОМ • RWY 26'):'CVN-76'):'ПРОИСШЕСТВИЕ • AZURA 217';
const rg=$('resGrade');
lbNewId=null;$('resRecordNote').classList.remove('show');
if(ok){rg.textContent=gi.grade+' • '+gi.score+'/100';rg.className=gi.cls;$('resLso').textContent=gi.lso;}
else{rg.textContent='КАТАСТРОФА';rg.className='bad';$('resLso').textContent=S.crashReason;}
const adv=$('resAdvice');adv.classList.add('show');
if(!ok){adv.classList.remove('good');$('resAdviceTitle').textContent='РАЗБОР ОШИБКИ • ЧТО ИСПРАВИТЬ';$('resAdviceText').innerHTML=crashAdvice(S.crashReason);}
else{adv.classList.add('good');$('resAdviceTitle').textContent='РАЗБОР • КАК ПОВТОРИТЬ ВРУЧНУЮ';
$('resAdviceText').innerHTML=mountain?'Держите <b>глиссаду 3.5°</b> и около <b>120 уз</b>, касайтесь в зоне разметки. После касания уберите тягу <b>Ctrl</b> и тормозите <b>Пробелом</b> до полной остановки.':'Шасси <b>G</b> и крюк <b>H</b> на 4 км, закрылки ПОСАД. <b>F</b>, <b>120 уз</b>, «шарик» между зелёных. <b>Не выравнивайте</b> — 3.5° до касания (3–4 м/с).';}
const st=$('resStats');st.innerHTML='';const items=[];
if(ok&&S.touch){
const sink=S.touch.sink,speed=S.touch.speed,lat=Math.abs(S.touch.lat),rms=gi.gsRMS;
const level=(good,acceptable)=>good?'good':acceptable?'mid':'bad';
items.push(
[mountain?'ПОЛОСА':'ТРОС',mountain?((S.field?'32R':'26')+' • '+MT_LEN+' м'):'№'+gi.wire+' из 4',mountain?(S.field?'Полоса 32R':'Полоса 26'):'Трос №3',mountain||gi.wire===3?'': 'Цельтесь в третий трос.',mountain?'':level(gi.wire===3,Math.abs(gi.wire-3)===1)],
['ВЕРТ. СКОРОСТЬ',sink.toFixed(2)+'<small> м/с</small>',mountain?'1–1,8 м/с':'3–4 м/с',
 sink>(mountain?1.8:4)?(mountain?'Плавнее выровняйте перед касанием.':'Уменьшите снижение до касания.') : !mountain&&sink<3?'Сохраняйте снижение до палубы.':'',level(mountain?sink<=1.8:sink>=3&&sink<=4,mountain?sink<=3.2:sink>=2.5&&sink<=4.6)],
['СКОРОСТЬ КАСАНИЯ',speed.toFixed(0)+'<small> уз</small>','118–125 уз',speed>125?'Плавно уменьшите тягу.':speed<118?'Добавьте тягу до касания.':'',level(speed>=118&&speed<=125,speed>=110&&speed<=132)],
['ОТ ОСЕВОЙ',lat.toFixed(1)+'<small> м</small>','0 м',lat>1?'Удерживайте ромб курса по центру.':'',level(lat<=1,lat<=3)],
['ГЛИССАДА RMS',S.gsSamples?rms.toFixed(2)+'<small> °</small>':'Нет данных','0°',S.gsSamples&&rms>.25?'Держите указатель глиссады по центру.':'',S.gsSamples?level(rms<=.25,rms<=.6):''],
['ПРОБЕГ',S.runout.toFixed(0)+'<small> м</small>',mountain?'В пределах полосы':'Менее 112 м',mountain?'Тормозите после касания.':S.runout>95?'Проверьте скорость касания.':'',level(mountain?S.touch.s+S.runout<=MT_LEN:S.runout<=95,mountain?S.touch.s+S.runout<=MT_LEN:S.runout<112)],
['МАКС. G',S.maxG.toFixed(1)+'<small> g</small>','Плавно, около 1 g',S.maxG>2?'Смягчите движения штурвала.':'',level(S.maxG<=2,S.maxG<=3)],
['МИН. G',(S.minG<9?S.minG:0).toFixed(1)+'<small> g</small>','Около 1 g',S.minG<.5?'Избегайте резкого отклонения штурвала от себя.':'',level(S.minG>=.5,S.minG>=0)]);
const prevBest=bestOf('all');
const rec={id:'u'+Date.now(),ts:Date.now(),name:pilotName()+' • AZ-217',src:'you',score:gi.score,grade:gi.grade,
wire:gi.wire,sink:S.touch.sink,speed:S.touch.speed,lat:S.touch.lat,mode:S.ap?'auto':'manual',wind:S.wind,sea:S.sea};
addRecord(rec);lbNewId=rec.id;
if(!prevBest||gi.score>prevBest.score)$('resRecordNote').classList.add('show');
lbFilter='all';$('lbFilter').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x.dataset.f==='all'));
lbSort='score';$('lbSort').value='score';
courseResult(gi.score,!!S.ap);
}else{
items.push(['ПРИЧИНА','<small style="font-size:12px">'+S.crashReason+'</small>'],
['МАКС. +G',S.maxG.toFixed(1)+'<small> g</small>'],['МИН. −G',(S.minG<9?S.minG:0).toFixed(1)+'<small> g</small>'],
['МАКС. КРЕН',S.maxBank.toFixed(0)+'<small> °</small>']);}
items.forEach(([k,v,target,hint,tone])=>{const d=document.createElement('div');d.className='stat '+(tone||'');d.innerHTML='<div class="k">'+k+'</div>'+(target?'<div class="stat-label">Факт</div>':'')+'<div class="v">'+v+'</div>'+(target?'<div class="stat-target">Цель '+target+'</div>':'')+(hint?'<div class="stat-hint">'+hint+'</div>':'');st.appendChild(d);});
renderDebrief(st);
$('lbUndo').classList.remove('show');
renderBoard();updateBriefRecord();
$('result').classList.add('show');syncPanel();
if(lbNewId)setTimeout(()=>{const el=$('lbBody').querySelector('tr.new');if(el)el.scrollIntoView({block:'nearest',behavior:'smooth'});},420);}
function exportReport(){
const gi=gradeInfo(),mountain=isMountain();const ok=S.touch&&!S.crashed;
const lines=['AZURA 217 • SEA-LINER — ОТЧЁТ О ЗАХОДЕ','=====================================',mountain?(S.field?'Мозес-Лейк KMWH • полоса 32R • высота 240 м':'Горный аэродром • полоса 26 • высота 240 м'):'Авианосец CVN-76 • открытый океан',
'Дата: '+new Date().toLocaleString('ru-RU'),'Режим: '+(S.diff==='arcade'?'Аркада':'Реализм'),
'Ветер: '+S.windDir+'° / '+Math.round(S.wind*1.94384)+' уз','Волнение моря: '+S.sea.toFixed(2),'Пена: '+S.foam.toFixed(2),'Время суток: '+$('timeVal').textContent,'',
ok?'РЕЗУЛЬТАТ: '+(mountain?'ПОСАДКА И ОСТАНОВКА':'ЗАЦЕПЛЕНИЕ')+' • '+gi.grade+' • '+gi.score+'/100':'РЕЗУЛЬТАТ: '+S.crashReason,
ok?(mountain?('Полоса: '+(S.field?'32R':'26')+' • длина '+MT_LEN+' м'):'Трос: №'+gi.wire):'',ok?'Вертикальная скорость: '+S.touch.sink.toFixed(2)+' м/с':'',
ok?'Скорость касания: '+S.touch.speed.toFixed(0)+' уз':'',ok?'Отклонение от осевой: '+Math.abs(S.touch.lat).toFixed(1)+' м':'',
ok?'Глиссада RMS: '+(gi.gsRMS||0).toFixed(2)+'°':'',ok?'Пробег: '+S.runout.toFixed(0)+' м':'',
'Макс. +G: '+S.maxG.toFixed(2),'Мин. −G: '+(S.minG<9?S.minG:0).toFixed(2),'Подскоков: '+S.bounces,...debriefText(),...checklistText(),'','СТЕНОГРАММА РАДИООБМЕНА:'];
[...$('radioLog').children].forEach(el=>{
const t=el.querySelector('.rt')?.textContent||'';const s=el.querySelector('.rs')?.textContent||'';
const e=el.querySelector('.re')?.textContent||'';lines.push('['+t+'] '+s+': '+e);});
lines.push('','ТАБЛО РЕКОРДОВ:');
BOARD.slice().sort((a,b)=>b.score-a.score).slice(0,10).forEach((r,i)=>lines.push((i+1)+'. '+r.name+' — '+r.score+'/100, трос '+r.wire+', VS '+r.sink.toFixed(2)+' м/с'));
lines.push('','— Конец отчёта —');
const b=new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'});
const a=document.createElement('a');a.download='azura217-debrief.txt';a.href=URL.createObjectURL(b);a.click();
setTimeout(()=>URL.revokeObjectURL(a.href),3000);}

export {loadBoard,renderBoard,updateBriefRecord,showResult,exportReport};
