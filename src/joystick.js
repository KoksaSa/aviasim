/* Joystick / gamepad support through the browser Gamepad API.
   The Logitech Extreme 3D Pro is treated as a generic four-axis joystick;
   axes can be remapped and inverted in the UI because Windows browsers do not
   expose DirectInput sticks in one consistent order. */
import {$,clamp} from './config.js';
import {S} from './state.js';
import {cycleCam,cycleFlaps,pttCall,syncPanel,toggleAT,toggleAP,toggleGear,toggleHook,togglePause,toggleSpdBrk} from './controls.js';
import {say} from './comms.js';

const STORE='azura217.joystick.v1';
const DEAD_RP=.08,DEAD_YAW=.12,THROTTLE_STEP=.008;

const ROLES=[
 {key:'roll',label:'КРЕН',invert:'invertRoll',dead:DEAD_RP},
 {key:'pitch',label:'ТАНГАЖ',invert:'invertPitch',dead:DEAD_RP},
 {key:'yaw',label:'РЫСКАНИЕ',invert:'invertYaw',dead:DEAD_YAW},
 {key:'throttle',label:'ТЯГА',invert:'invertThrottle',dead:0},
];
const BUTTON_ACTIONS=[
 ['gear','Шасси'],['flaps','Закрылки'],['hook','Крюк'],['spdBrk','Щиток / спойлеры'],['brake','Тормоз'],
 ['at','Автотяга'],['ap','Автопилот'],['ptt','Радио (PTT)'],['cam','Камера'],['pause','Пауза'],
];
const ACTION_FUNCS={gear:toggleGear,flaps:cycleFlaps,hook:toggleHook,spdBrk:toggleSpdBrk,at:toggleAT,ap:toggleAP,ptt:pttCall,cam:cycleCam,pause:togglePause};

function freshConfig(){
 const buttons={};for(const [id] of BUTTON_ACTIONS)buttons[id]=-1;
 return {roll:0,pitch:1,yaw:2,throttle:3,invertRoll:false,invertPitch:false,invertYaw:false,invertThrottle:true,buttons};
}
function loadConfig(){
 const out=freshConfig();
 try{
  const saved=JSON.parse(localStorage.getItem(STORE)||'null');
  if(saved&&typeof saved==='object'){
   for(const r of ROLES){const v=saved[r.key];if(Number.isInteger(v)&&v>=0&&v<32)out[r.key]=v;}
   for(const r of ROLES)if(typeof saved[r.invert]==='boolean')out[r.invert]=saved[r.invert];
   if(saved.buttons&&typeof saved.buttons==='object')for(const [id] of BUTTON_ACTIONS){
    const v=saved.buttons[id];if(Number.isInteger(v)&&v>=-1&&v<32)out.buttons[id]=v;}
  }
 }catch(e){/* storage is optional */}
 const used=new Set();
 for(const [id] of BUTTON_ACTIONS){const b=out.buttons[id];if(b<0||used.has(b))out.buttons[id]=-1;else used.add(b);}
 return out;
}
let cfg=loadConfig();
let cfgSaved=false;try{cfgSaved=localStorage.getItem(STORE)!==null;}catch(e){}
let dom=null,pad=null,padSignature='',lastButtons=[],lastThrottleRaw=null;
let axisRows=[],axisSelects={},buttonRows={},bindingAction=null;
let joyOpen=false,pausedByJoy=false,lastUi=0,padsSupported=false;

function saveConfig(){cfgSaved=true;try{localStorage.setItem(STORE,JSON.stringify(cfg));}catch(e){}}
function isExtremePad(p){return /logitech.*extreme.*3d/i.test(p&&p.id||'');}
/* Chrome exposes the stick's HID usages: X=0, Y=1, Rz(twist)=5, Slider(throttle)=6.
   The other entries in the 10-axis array are unused HID usages or the POV hat. */
function applyPadProfile(){
 if(!pad||cfgSaved||!isExtremePad(pad))return;
 cfg.roll=0;cfg.pitch=1;cfg.yaw=5;cfg.throttle=6;
 cfg.invertRoll=false;cfg.invertPitch=false;cfg.invertYaw=false;cfg.invertThrottle=true;
 saveConfig();
}
function defaultConfig(){cfg=freshConfig();if(isExtremePad(pad)){cfg.yaw=5;cfg.throttle=6;}}
function resetThrottleTracking(){lastThrottleRaw=null;}
function cleanPadName(id){
 const raw=String(id||'Джойстик');
 const clean=raw.replace(/\s*\([^)]*Vendor:[^)]*\)\s*$/i,'').trim();
 return clean||raw;
}
function readPads(){
 if(!padsSupported)return[];
 try{return Array.from(navigator.getGamepads()||[]).filter(g=>g&&g.connected!==false&&Array.isArray(g.axes)&&Array.isArray(g.buttons));}
 catch(e){return[];}
}
function pickPad(){
 const pads=readPads();
 return pads.find(g=>/extreme\s*3d|logitech/i.test(g.id||''))||pads[0]||null;
}
function padSignatureOf(g){return g?g.index+'|'+(g.id||'')+'|'+g.axes.length+'|'+g.buttons.length:'';}
function readRawAxes(g){
 return Array.from(g.axes||[],v=>{const n=Number(v);return Number.isFinite(n)?clamp(n,-1,1):0;});
}
function readPressed(g){
 return Array.from(g.buttons||[],b=>typeof b==='number'?b>.5:!!(b&&(b.pressed||Number(b.value)>.5)));
}
function deadzone(v,dz){
 if(!dz||Math.abs(v)<dz)return 0;
 return Math.sign(v)*(Math.abs(v)-dz)/(1-dz);
}
function mappedAxis(raw,key,invert,dead){
 const v=raw[cfg[key]];
 if(!Number.isFinite(v))return 0;
 return deadzone(cfg[invert]?-v:v,dead);
}
function throttleValue(raw){
 const v=raw[cfg.throttle];
 if(!Number.isFinite(v))return 0;
 return clamp(cfg.invertThrottle?(1-v)/2:(v+1)/2,0,1);
}
function axisOptions(current){
 const n=Math.max(4,pad?pad.axes.length:4);
 const values=Array.from({length:n},(_,i)=>i);
 if(current>=0&&!values.includes(current))values.push(current);
 return values;
}

function makeMappingRows(){
 if(!dom)return;
 dom.map.textContent='';
 axisSelects={};
 for(const role of ROLES){
  const row=document.createElement('div');row.className='joy-map-row';
  const label=document.createElement('span');label.className='joy-map-label';label.textContent=role.label;
  const select=document.createElement('select');select.id='joyAxis'+role.key;select.setAttribute('aria-label','Ось для '+role.label.toLowerCase());
  const live=document.createElement('output');live.className='joy-map-live';live.textContent='0.00';
  const invLabel=document.createElement('label');invLabel.className='joy-inv';
  const inv=document.createElement('input');inv.type='checkbox';inv.id='joyInv'+role.key;
  invLabel.append(inv,document.createTextNode(' Инверсия'));
  select.addEventListener('change',()=>{cfg[role.key]=clamp(Math.round(Number(select.value)||0),0,31);resetThrottleTracking();saveConfig();});
  inv.addEventListener('change',()=>{cfg[role.invert]=inv.checked;resetThrottleTracking();saveConfig();});
  row.append(label,select,live,invLabel);dom.map.append(row);
  axisSelects[role.key]={select,inv,live};
 }
}
function updateMappingRows(){
 for(const role of ROLES){
  const parts=axisSelects[role.key];if(!parts)continue;
  const values=axisOptions(cfg[role.key]);
  parts.select.textContent='';
  for(const i of values){const o=document.createElement('option');o.value=String(i);o.textContent='Ось '+i;parts.select.append(o);}
  parts.select.value=String(cfg[role.key]);
  if(parts.select.value!==String(cfg[role.key]))parts.select.value=String(values[0]||0);
  parts.inv.checked=!!cfg[role.invert];
  parts.select.disabled=!pad;parts.inv.disabled=!pad;
 }
}
function makeButtonRows(){
 if(!dom)return;
 dom.buttonMap.textContent='';
 buttonRows={};
 for(const [id,label] of BUTTON_ACTIONS){
  const row=document.createElement('div');row.className='joy-btn-row';row.dataset.action=id;
  const name=document.createElement('span');name.className='joy-btn-label';name.textContent=label;
  const bound=document.createElement('span');bound.className='joy-bound';bound.textContent='—';
  const bind=document.createElement('button');bind.type='button';bind.className='hbtn joy-bind';bind.textContent='Назначить';bind.dataset.joyBind=id;
  const clear=document.createElement('button');clear.type='button';clear.className='hbtn joy-clear';clear.textContent='×';clear.title='Снять назначение';clear.setAttribute('aria-label','Снять назначение для '+label);
  bind.addEventListener('click',()=>toggleBinding(id));
  clear.addEventListener('click',()=>clearBinding(id));
  row.append(name,bound,bind,clear);dom.buttonMap.append(row);
  buttonRows[id]={row,bound,bind,clear};
 }
}
function refreshButtonRows(){
 for(const [id] of BUTTON_ACTIONS){
  const parts=buttonRows[id];if(!parts)continue;
  const assigned=cfg.buttons[id]>=0;
  parts.bound.textContent=assigned?'Кнопка '+cfg.buttons[id]:'—';
  parts.bind.disabled=!pad;
  parts.bind.textContent=bindingAction===id?'Ждём…':'Назначить';
  parts.row.classList.toggle('waiting',bindingAction===id);
  parts.clear.hidden=!assigned;
  parts.clear.disabled=!assigned;
 }
 updateBindHint();
}
function updateBindHint(){
 if(!dom?.bindHint)return;
 if(!bindingAction){dom.bindHint.hidden=true;dom.bindHint.textContent='';return;}
 const label=(BUTTON_ACTIONS.find(([id])=>id===bindingAction)||[])[1]||bindingAction;
 dom.bindHint.hidden=false;dom.bindHint.textContent='Нажми кнопку на джойстике для «'+label+'»… Нажми «Ждём…» ещё раз, чтобы отменить.';
}
function toggleBinding(id){
 if(!pad){return;}
 bindingAction=bindingAction===id?null:id;
 refreshButtonRows();
}
function clearBinding(id){
 if(cfg.buttons[id]===-1)return;
 cfg.buttons[id]=-1;if(bindingAction===id)bindingAction=null;
 saveConfig();refreshButtonRows();
}
function rebuildAxisBars(){
 if(!dom)return;
 dom.axes.textContent='';axisRows=[];
 const n=pad?pad.axes.length:0;
 if(!n){
  const empty=document.createElement('div');empty.className='joy-empty';empty.textContent='Оси появятся после подключения джойстика.';dom.axes.append(empty);return;
 }
 for(let i=0;i<n;i++){
  const row=document.createElement('div');row.className='joy-axis-row';
  const name=document.createElement('span');name.className='joy-axis-name';name.textContent='Ось '+i;
  const bar=document.createElement('div');bar.className='joy-axis-bar';const marker=document.createElement('i');
  bar.append(marker);
  const value=document.createElement('output');value.className='joy-axis-val';value.textContent='+0.00';
  row.append(name,bar,value);dom.axes.append(row);axisRows.push({marker,value});
 }
}
function refreshConnectionUI(){
 if(!dom)return;
 const name=pad?cleanPadName(pad.id):'';
 dom.topBtn.classList.toggle('connected',!!pad);
 dom.topBtn.title=padsSupported?(pad?'Джойстик: '+name:'Джойстик не подключён'):'Gamepad API недоступен';
 if(pad){
  const txt=name+' • оси: '+pad.axes.length+' • кнопки: '+pad.buttons.length;
  dom.briefStatus.textContent='Подключён: '+txt;
  dom.status.textContent='Подключён: '+txt;dom.status.className='joy-status on';
 }else if(!padsSupported){
  dom.briefStatus.textContent='Браузер не поддерживает Gamepad API.';
  dom.status.textContent='Браузер не поддерживает Gamepad API.';dom.status.className='joy-status off';
 }else{
  dom.briefStatus.textContent='Не найден — подключи джойстик и нажми на нём любую кнопку.';
  dom.status.textContent='Джойстик не найден. Подключи его и нажми любую кнопку на джойстике.';dom.status.className='joy-status off';
 }
 updateMappingRows();refreshButtonRows();
}
function openJoystick(){
 if(!dom)return;
 if(joyOpen)return;
 joyOpen=true;bindingAction=null;
 dom.modal.classList.add('show');
 if(S.started&&!S.paused&&!S.resultShown){pausedByJoy=true;togglePause();}
 refreshButtonRows();
}
function closeJoystick(){
 if(!dom||!joyOpen)return;
 bindingAction=null;joyOpen=false;dom.modal.classList.remove('show');
 if(pausedByJoy&&S.paused)togglePause();
 pausedByJoy=false;
 refreshButtonRows();
}
function resetJoystickConfig(){
 defaultConfig();bindingAction=null;resetThrottleTracking();saveConfig();
 updateMappingRows();refreshButtonRows();
}
function onGamepadChange(){
 // Polling runs every frame; this only makes an already-exposed pad show up immediately.
 const next=pickPad();
 if(next){
  const sig=padSignatureOf(next);
  if(sig!==padSignature){pad=next;padSignature=sig;lastButtons=readPressed(next);lastThrottleRaw=null;applyPadProfile();rebuildAxisBars();refreshConnectionUI();}
 }
}
function applyThrottle(raw,now){
 const idx=cfg.throttle;
 const value=raw[idx];
 if(!Number.isFinite(value)){S.joy.throttle=0;resetThrottleTracking();return;}
 const mapped=throttleValue(raw);S.joy.throttle=mapped;
 if(lastThrottleRaw===null){lastThrottleRaw=value;return;}
 if(Math.abs(value-lastThrottleRaw)<=THROTTLE_STEP)return;
 lastThrottleRaw=value;
 if(!S.started||S.paused||S.crashed||S.resultShown)return;
 S.throttle=mapped;S.apThrI=S.throttle;
 if(S.at){S.at=false;say('A/T отключена — ручная тяга');}
 if(now-lastUi>60){lastUi=now;syncPanel();}
}
function updateButtonActions(pressed,now){
 if(bindingAction){
  const idx=pressed.findIndex((v,i)=>v&&!lastButtons[i]);
  if(idx>=0){
   const old=Object.entries(cfg.buttons).find(([,b])=>b===idx);
   if(old&&old[0]!==bindingAction)cfg.buttons[old[0]]=-1;
   cfg.buttons[bindingAction]=idx;saveConfig();
   bindingAction=null;refreshButtonRows();
  }
  return;
 }
 if(joyOpen)return;
 for(let i=0;i<pressed.length;i++){
  if(!pressed[i]||lastButtons[i])continue;
  const entry=Object.entries(cfg.buttons).find(([,b])=>b===i);if(!entry)continue;
  const id=entry[0];
  if(!S.started||S.crashed||S.resultShown)continue;
  if(id==='pause'){togglePause();continue;}
  if(S.paused)continue;
  const fn=ACTION_FUNCS[id];if(fn)fn();
 }
}
function updateHeldBrake(pressed){
 const b=cfg.buttons.brake;
 S.joyBrake=!joyOpen&&!bindingAction&&b>=0&&!!pressed[b];
}
function updateAxisBars(raw,now){
 if(now-lastUi<60)return;
 lastUi=now;
 for(let i=0;i<axisRows.length;i++){
  const v=raw[i]||0;
  axisRows[i].marker.style.left=((v+1)*50).toFixed(1)+'%';
  axisRows[i].value.textContent=(v>=0?'+':'')+v.toFixed(2);
 }
 const out={roll:S.joy.roll,pitch:S.joy.pitch,yaw:S.joy.yaw,throttle:S.joy.throttle};
 for(const role of ROLES){
  const parts=axisSelects[role.key];if(!parts)continue;
  parts.live.textContent=role.key==='throttle'?Math.round(out.throttle*100)+'%':(out[role.key]>=0?'+':'')+out[role.key].toFixed(2);
 }
}
export function initJoystick(){
 dom={topBtn:$('joyTopBtn'),openBtn:$('joyOpenBtn'),briefStatus:$('joyBriefStatus'),modal:$('joyModal'),closeBtn:$('joyClose'),doneBtn:$('joyDone'),status:$('joyStatus'),bindHint:$('joyBindHint'),axes:$('joyAxes'),map:$('joyMap'),buttonMap:$('joyButtonMap'),resetBtn:$('joyReset')};
 if(!dom.topBtn||!dom.openBtn||!dom.modal)return;
 padsSupported=typeof navigator.getGamepads==='function';
 makeMappingRows();makeButtonRows();
 rebuildAxisBars();refreshConnectionUI();
 dom.topBtn.addEventListener('click',openJoystick);
 dom.openBtn.addEventListener('click',openJoystick);
 dom.closeBtn?.addEventListener('click',closeJoystick);
 dom.doneBtn?.addEventListener('click',closeJoystick);
 dom.resetBtn?.addEventListener('click',resetJoystickConfig);
 addEventListener('gamepadconnected',onGamepadChange);
 addEventListener('gamepaddisconnected',onGamepadChange);
 addEventListener('keydown',e=>{
  if(!joyOpen||e.code!=='Escape')return;
  e.preventDefault();
  if(bindingAction){bindingAction=null;refreshButtonRows();}else closeJoystick();
 },true);
}

export function updateJoystick(now=performance.now()){
 if(!dom||!S.joy)return;
 const next=pickPad();
 const sig=padSignatureOf(next);
 if(sig!==padSignature){
  pad=next;padSignature=sig;lastButtons=next?readPressed(next):[];lastThrottleRaw=null;
  if(bindingAction&&!next){bindingAction=null;}
  applyPadProfile();rebuildAxisBars();refreshConnectionUI();
 }
 pad=next;
 if(!pad){
  S.joy.connected=false;S.joy.id='';S.joy.roll=0;S.joy.pitch=0;S.joy.yaw=0;S.joy.throttle=0;S.joyBrake=false;
  return;
 }
 S.joy.connected=true;S.joy.id=pad.id||'';
 const raw=readRawAxes(pad);
 if(pad.axes.length!==axisRows.length)rebuildAxisBars();
 S.joy.roll=mappedAxis(raw,'roll','invertRoll',DEAD_RP);
 S.joy.pitch=mappedAxis(raw,'pitch','invertPitch',DEAD_RP);
 S.joy.yaw=mappedAxis(raw,'yaw','invertYaw',DEAD_YAW);
 applyThrottle(raw,now);
 const pressed=readPressed(pad);
 updateButtonActions(pressed,now);
 updateHeldBrake(pressed);
 lastButtons=pressed;
 if(joyOpen)updateAxisBars(raw,now);
}
