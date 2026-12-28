/* Abnormal situations chosen on the start screen. */
import {$} from './config.js';
import {S,MT_Y} from './state.js';
import {say} from './comms.js';
import {syncPanel} from './controls.js';

let f=null;
export function resetFailure(){
let kind=$('failSel')?.value||'none';
if(kind==='random')kind=['engine','gear','pitot'][Math.floor(Math.random()*3)];
f={kind,t:0,on:false,ext:0,ias:0,y:0,delay:15+Math.random()*25};}

export function failureStep(dt){
if(!f||f.kind==='none'||S.crashed||S.trapped)return;
f.t+=dt;const to=S.takeoff;
if(f.kind==='engine'&&!f.on){
/* on take-off: just after V1, otherwise at a random moment in flight */
if(to?to.phase!=='done'&&S.ias>to.v1+3:f.t>f.delay&&!S.onDeck){f.on=true;const side=Math.random()<.5?1:2;S.engOut|=side;
say('ОТКАЗ '+(side===1?'ЛЕВОГО':'ПРАВОГО')+' ДВИГАТЕЛЯ. Педаль '+(side===1?'E':'Q')+', выдерживайте скорость.','warn');syncPanel();}}
if(f.kind==='gear'){
if(!f.on&&f.t>.5&&!to){f.on=true;S.gear=false;} /* starts retracted and will not come down */
if(f.on&&S.gear&&f.ext<6){S.gear=false;if(!f.told){f.told=true;say('ШАССИ НЕ ВЫХОДИТ. Уйдите выше и держите U 6 секунд: аварийный выпуск.','warn');}}
if(f.on&&f.ext<6&&S.keys['KeyU']){f.ext+=dt;if(f.ext>=6){S.gear=true;say('Аварийный выпуск: три зелёных.','good');syncPanel();}}}
if(f.kind==='pitot'){
if(!f.on&&f.t>f.delay&&S.ias>90){f.on=true;f.ias=S.ias;f.y=S.pos.y;
say('Приборная скорость под вопросом. Держите тангаж и тягу, смотрите GS и AoA.','warn');}
/* a blocked pitot tube behaves like an altimeter */
if(f.on)S.ias=Math.max(0,f.ias+(S.pos.y-f.y)*.25);}}
