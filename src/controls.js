import {$,clamp,R2D,CHIPS,KEY_GROUPS,CLOUDSCAPE,AP_MODE_RU,V3} from './config.js';
import {S,isMountain,inFlight,spdBrkFaulted} from './state.js';
import {renderer,composer,bloom,gradePass,resizeRefl,skyUni} from './render.js';
import {helo,freighter,gulls,aimW,axWorld,axRight} from './carrier.js';
import {jet} from './aircraft.js';
import {say,radio,sndWave,sndGear,sndFlaps,sndYoke,sndSwitch,sndSwitchChannel,flashWave,stopSpeech,RADIO,setFreq} from './comms.js';
import {cockpitControlAt,cockpitSourcePos,setCockpitTogaPress} from './cockpit.js';

const chipEls={},codeChip={};

export function initKeyHints(){
const rail=$('keyrail');
CHIPS.forEach(c=>{const d=document.createElement('div');d.className='chip';d.innerHTML='<kbd>'+c.k+'</kbd><span>'+c.label+'</span>';
rail.appendChild(d);chipEls[c.id]=d;c.codes.forEach(code=>codeChip[code]=d);});
const more=document.createElement('div');more.className='chip more';more.innerHTML='<kbd>F1</kbd><span>все клавиши</span>';
more.addEventListener('click',()=>openKeys());rail.appendChild(more);
const grid=$('keysGrid');
KEY_GROUPS.forEach(([title,rows])=>{const g=document.createElement('div');g.className='kgroup';
const h=document.createElement('h3');h.textContent=title;g.appendChild(h);
const k=document.createElement('div');k.className='keys';
rows.forEach(([key,desc])=>{const a=document.createElement('kbd');a.textContent=key;const b=document.createElement('span');b.textContent=desc;k.appendChild(a);k.appendChild(b);});
g.appendChild(k);grid.appendChild(g);});
$('keysClose').addEventListener('click',closeKeys);
$('keysBtn').addEventListener('click',()=>{if($('keysModal').classList.contains('show'))closeKeys();else openKeys();});
}

function flashChip(id){const el=chipEls[id];if(!el)return;el.classList.remove('flash');void el.offsetWidth;el.classList.add('flash');setTimeout(()=>el.classList.remove('flash'),950);}
let yokeAudioRoll=0,yokeAudioPitch=0,yokeAudioExtreme=0;
function resetYokeAudio(){yokeAudioRoll=0;yokeAudioPitch=0;yokeAudioExtreme=0;}
function updateYokeAudio(pitch,roll,dt){
const follow=1-Math.exp(-7*Math.min(dt,.1));
yokeAudioRoll+=(roll-yokeAudioRoll)*follow;yokeAudioPitch+=(pitch-yokeAudioPitch)*follow;
const ar=Math.abs(yokeAudioRoll),ap=Math.abs(yokeAudioPitch),amount=Math.max(ar,ap);let extreme=0;
if(amount>=.9)extreme=ar>=ap?(yokeAudioRoll<0?1:2):(yokeAudioPitch<0?3:4);
if(extreme&&extreme!==yokeAudioExtreme){yokeAudioExtreme=extreme;sndYoke();}
else if(yokeAudioExtreme&&amount<=.1){yokeAudioExtreme=0;sndYoke();}}
function openKeys(){if(!S.started||S.paused)sndSwitch();$('keysModal').classList.add('show');if(S.started&&!S.paused)togglePause();}
function closeKeys(){$('keysModal').classList.remove('show');if(S.paused)togglePause();else sndSwitch();}
function pulseChips(){
CHIPS.forEach(c=>chipEls[c.id].classList.remove('pulse'));
if(!S.started||S.paused||S.crashed||S.onDeck||S.trapped)return;
const toAim=S.pos.clone().sub(aimW);const along=toAim.dot(axWorld);
if(along>0||along<-3500)return;
if(!S.gear){chipEls.gear.classList.add('pulse');return;}
if(S.flaps<2){chipEls.flap.classList.add('pulse');return;}
if(!isMountain()&&!S.hook){chipEls.hook.classList.add('pulse');return;}
if(!S.at){chipEls.at.classList.add('pulse');return;}
const hd=Math.hypot(toAim.x,toAim.z);
const gsErr=Math.atan2(S.pos.y-aimW.y,Math.max(hd,1))*R2D-3.5;
if(gsErr<-.7||gsErr>.8)chipEls.thr.classList.add('pulse');}

function readControls(dt){
let pitch=0,roll=0,yaw=0;
if(S.keys['KeyW']||S.keys['ArrowUp'])pitch+=1;
if(S.keys['KeyS']||S.keys['ArrowDown'])pitch-=1;
if(S.keys['KeyA']||S.keys['ArrowLeft'])roll-=1;
if(S.keys['KeyD']||S.keys['ArrowRight'])roll+=1;
if(S.keys['KeyQ'])yaw-=1;if(S.keys['KeyE'])yaw+=1;
if(S.invert)pitch=-pitch;
if(S.joy&&S.joy.connected){pitch+=S.joy.pitch;roll+=S.joy.roll;yaw+=S.joy.yaw;}
if(S.stick.active){pitch+=S.stick.y;roll+=S.stick.x;}
/* The phone is a second, independent yoke channel: these values are zeroed smoothly when its link drops. */
if(S.phone&&S.phone.active){
const p=S.phone.pitch,w=S.phone.roll,ground=S.onDeck||(S.takeoff&&(S.takeoff.phase==='taxi'||S.takeoff.phase==='roll'));
pitch+=p*(.45+.35*p*p); /* fine around the centre */
if(ground)roll+=w;
else if(S.diff!=='real'&&!roll){ /* arcade: wheel angle sets the bank, full turn = 35 degrees */
const bank=-Math.asin(clamp(V3(1,0,0).applyQuaternion(S.quat).y,-1,1));
roll+=clamp((w*35*Math.PI/180-bank)*3,-1,1);}
else roll+=w*(.35+.35*w*w); /* realism: wheel angle sets the roll rate, about 20 deg/s at full turn */
}
if(S.keys['ShiftLeft']||S.keys['ShiftRight']){S.throttle=clamp(S.throttle+dt*.35,0,1);S.apThrI=S.throttle;if(S.at){S.at=false;syncPanel();}}
if(S.keys['ControlLeft']||S.keys['ControlRight']){S.throttle=clamp(S.throttle-dt*.35,0,1);S.apThrI=S.throttle;if(S.at){S.at=false;syncPanel();}}
S.brakes=!!S.keys['Space']||S.brakesTouch||S.joyBrake||(S.ap&&S.apMode==='ROLLOUT');
pitch=clamp(pitch,-1,1);roll=clamp(roll,-1,1);
/* Manual stick/yoke input disconnects the autopilot; A/T stays independent and is switched off only by throttle input. */
if(S.ap&&(Math.abs(pitch)>.05||Math.abs(roll)>.05||Math.abs(yaw)>.05))disconnectAP('Автопилот отключён — ручное управление');
/* On the runway/deck the aircraft is steered with the wheel keys (A/D, Q/E): the yoke does not animate and gives no sound. */
if(S.onDeck||S.trapped)resetYokeAudio();else updateYokeAudio(pitch,roll,dt);
return {pitch,roll,yaw:clamp(yaw,-1,1)};}

function manualThrottle(v,announce){
S.throttle=clamp(v,0,1);S.apThrI=S.throttle;
if(S.at){S.at=false;if(announce)say('A/T отключена — ручная тяга');}
syncPanel();
}
export function initInput(){
const glC=$('gl');
let ctrlDrag=null,dragMoved=0;
const leverRange=()=>Math.max(110,Math.min(260,innerHeight*.28));
const cursorFor=hit=>!hit?'':hit.id==='toga'?'pointer':'ns-resize';
const clearTogaPress=()=>{setCockpitTogaPress(0,false);setCockpitTogaPress(1,false);};
const isLeverCursor=c=>c==='ns-resize'||c==='pointer';
glC.addEventListener('pointerdown',e=>{
if(!S.started||ctrlDrag)return;
/* Cockpit pedestal controls: thrust handles and the speedbrake/flaps levers drag vertically;
   the two TO/GA pushbuttons are pressed with a click (or tap). */
const hit=cockpitControlAt(e.clientX,e.clientY);
if(hit){
 e.preventDefault();
 if(hit.id==='toga'){setCockpitTogaPress(hit.index,true);goAround();ctrlDrag={id:'toga',index:hit.index,pointerId:e.pointerId};}
 else if(hit.id==='throttle')ctrlDrag={id:'throttle',pointerId:e.pointerId,y:e.clientY,start:S.throttle};
 else if(hit.id==='speedbrake'){ctrlDrag={id:'speedbrake',pointerId:e.pointerId,startIy:hit.iy,startPos:S.spdBrkLever||0};dragMoved=0;}
 else if(hit.id==='flaps'){ctrlDrag={id:'flaps',pointerId:e.pointerId,startIy:hit.iy,startPos:S.flaps||0};dragMoved=0;}
 try{glC.setPointerCapture(e.pointerId);}catch(_){}
 glC.style.cursor=cursorFor(hit);return;}
S.drag.active=true;S.drag.ox=e.clientX;S.drag.oy=e.clientY;try{glC.setPointerCapture(e.pointerId);}catch(_){}});
glC.addEventListener('pointermove',e=>{
if(ctrlDrag){if(e.pointerId!==ctrlDrag.pointerId)return;
 if(ctrlDrag.id==='throttle'){manualThrottle(ctrlDrag.start+(ctrlDrag.y-e.clientY)/leverRange(),true);return;}
 if(ctrlDrag.id==='toga')return;
 const sp=cockpitSourcePos(e.clientX,e.clientY);if(!sp)return;
 const dy=sp.iy-ctrlDrag.startIy;dragMoved=Math.max(dragMoved,Math.abs(dy));
 if(ctrlDrag.id==='speedbrake'){
  const mode=clamp(Math.round(ctrlDrag.startPos+dy/36),0,2);
  if(mode!==(S.spdBrkLever||0))setSpdBrkMode(mode);
 }else{
  const mode=clamp(Math.round(ctrlDrag.startPos+dy/56),0,2);
  if(mode!==(S.flaps||0))setFlapsState(mode,false,true);
 }
 return;}
if(!S.drag.active){
 if(S.started){const hit=cockpitControlAt(e.clientX,e.clientY),cur=cursorFor(hit);
  if(cur)glC.style.cursor=cur;else if(isLeverCursor(glC.style.cursor))glC.style.cursor='';}
 else if(isLeverCursor(glC.style.cursor))glC.style.cursor='';
 return;}
if(S.cam==='cockpit'){S.lookYaw=clamp(S.lookYaw-(e.clientX-S.drag.ox)*.0035,-1.15,1.15);
S.drag.ox=e.clientX;S.drag.oy=e.clientY;
}else{S.stick.active=true;S.stick.x=clamp((e.clientX-S.drag.ox)/80,-1,1);S.stick.y=clamp(-(e.clientY-S.drag.oy)/80,-1,1);}});
const dragEnd=e=>{
if(ctrlDrag&&(!e||e.pointerId===ctrlDrag.pointerId)){
 if(ctrlDrag.id==='toga')clearTogaPress();
 else if(ctrlDrag.id==='speedbrake'&&dragMoved<4)toggleSpdBrk();
 else if(ctrlDrag.id==='flaps'&&dragMoved<4)cycleFlaps();
 if(e&&glC.hasPointerCapture(e.pointerId))glC.releasePointerCapture(e.pointerId);
 ctrlDrag=null;glC.style.cursor='';return;}
S.drag.active=false;S.stick.active=false;S.stick.x=0;S.stick.y=0;};
glC.addEventListener('pointerup',dragEnd);glC.addEventListener('pointercancel',dragEnd);
glC.addEventListener('pointerleave',()=>{if(!ctrlDrag&&isLeverCursor(glC.style.cursor))glC.style.cursor='';});
glC.addEventListener('wheel',e=>{if(!S.started)return;e.preventDefault();
manualThrottle(S.throttle-Math.sign(e.deltaY)*.05,true);},{passive:false});
const stickEl=$('stick'),knob=$('knob');
stickEl.addEventListener('pointerdown',e=>{stickEl.setPointerCapture(e.pointerId);touchStick(e);});
stickEl.addEventListener('pointermove',e=>{if(e.buttons||e.pressure>0)touchStick(e);});
const tStickEnd=()=>{S.stick.active=false;S.stick.x=0;S.stick.y=0;knob.style.transform='translate(-50%,-50%)';};
stickEl.addEventListener('pointerup',tStickEnd);stickEl.addEventListener('pointercancel',tStickEnd);
function touchStick(e){const r=stickEl.getBoundingClientRect();
const dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2);
const m=Math.min(1,Math.hypot(dx,dy)/58),a=Math.atan2(dy,dx);
S.stick.active=true;S.stick.x=Math.cos(a)*m;S.stick.y=-Math.sin(a)*m;
knob.style.transform='translate(calc(-50% + '+Math.cos(a)*m*42+'px), calc(-50% + '+Math.sin(a)*m*42+'px))';}
const thrEl=$('touchThr');let thrTouch=false;
thrEl.addEventListener('pointerdown',e=>{thrTouch=true;thrEl.setPointerCapture(e.pointerId);setTouchThr(e);});
thrEl.addEventListener('pointermove',e=>{if(thrTouch)setTouchThr(e);});
thrEl.addEventListener('pointerup',()=>thrTouch=false);thrEl.addEventListener('pointercancel',()=>thrTouch=false);
function setTouchThr(e){const r=thrEl.getBoundingClientRect();S.throttle=clamp(1-(e.clientY-r.top)/r.height,0,1);S.apThrI=S.throttle;if(S.at)S.at=false;syncPanel();}
}

function togglePanel(){sndSwitch();S.panelOn=!S.panelOn;document.body.classList.toggle('paneloff',!S.panelOn);syncPanel();}
/* Gear indication is honest: while the legs are still moving the chip and panel say "выпускаются/убираются",
   and "выпущены" appears only when the gear is actually locked down (gearPos > .9). */
let gearReport={pending:0,auto:false};
function setGearState(on,auto=false){if(S.gear===on)return false;S.gear=on;sndSwitchChannel();sndGear(on);
gearReport.pending=on?1:-1;gearReport.auto=auto;
say((auto?'Автопилот: ':'')+(on?'шасси выпускаются':'шасси убираются'),on?'good':undefined);syncPanel();return true;}
function setFlapsState(n,auto=false,quiet=false){n=clamp(Math.round(n),0,2);if(S.flaps===n)return false;const prev=S.flaps;S.flaps=n;sndSwitchChannel();sndFlaps(n>prev);if(!quiet)say((auto?'Автопилот: ':'')+'закрылки — '+['убраны','положение ПОЛ.','посадочные'][n]);syncPanel();return true;}
function setHookState(on,auto=false){if(S.hook===on)return false;S.hook=on;sndSwitchChannel();say((auto?'Автопилот: ':'')+(on?'посадочный крюк выпущен':'крюк убран'),on?'good':'warn');syncPanel();return true;}
/* Speedbrake lever: 0 = DOWN, 1 = ARM (armed), 2 = EXTENDED (spoilers out). S.spdBrk remains the
   physical "spoilers extended" flag used by flight physics; only the lever's ARM detent leaves it false.
   In ARM the green ARMED lamp lights, or the amber DO NOT ARM lamp if the system is faulted. */
function setSpdBrkMode(mode,auto=false,quiet=false){
 mode=clamp(Math.round(mode),0,2);
 const prevLever=safeLever(),prevBrk=!!S.spdBrk;
 S.spdBrkLever=mode;S.spdBrk=mode===2;
 if(prevLever===mode&&prevBrk===S.spdBrk)return false;
 sndSwitchChannel();
 if(!quiet){
  const fault=spdBrkFaulted();
  let msg=(auto?'Автопилот: ':'');
  if(mode===0)msg+='щиток убран';
  else if(mode===1)msg+=fault?'спойлеры: система неисправна, взвести нельзя':'спойлеры взведены (ARM)';
  else msg+='воздушный щиток выпущен';
  say(msg,mode===1&&fault?'warn':undefined);
 }
 syncPanel();return true;
}
function safeLever(){const v=S.spdBrkLever;return Number.isFinite(v)?v:0;}
/* Legacy boolean entry used by the autopilot config; retracting also clears a directly-forced S.spdBrk. */
function setSpdBrkState(on,auto=false){
 if(on)return setSpdBrkMode(2,auto);
 const was=!!S.spdBrk,lever=safeLever();
 if(!was&&lever===0)return false;
 S.spdBrk=false;S.spdBrkLever=0;
 sndSwitchChannel();say((auto?'Автопилот: ':'')+(was?'щиток убран':'спойлеры убраны'));syncPanel();return true;
}
function toggleGear(){setGearState(!S.gear);}
function cycleFlaps(){setFlapsState((S.flaps+1)%3);}
function toggleHook(){setHookState(!S.hook);}
function toggleSpdBrk(){const lever=safeLever();setSpdBrkMode(S.spdBrk||lever===2?0:lever===0?1:2);}
/* Engine shutdown: side 1 = left, 2 = right. Pressing the same key again restores the engine. */
function toggleEngine(side){
sndSwitchChannel();
S.engOut^=side; /* bit 1 = left, bit 2 = right, so both can be shut down */
const nm=side===1?'ЛЕВЫЙ':'ПРАВЫЙ';
if(!(S.engOut&side))say('Двигатель '+nm+' запущен','good');
else if(S.engOut===3)say('ОБА ДВИГАТЕЛЯ ОСТАНОВЛЕНЫ. Скорость 160, ищите место для посадки','warn');
else say('Двигатель '+nm+' остановлен — жмите педаль '+(side===1?'E (правую)':'Q (левую)'),'warn');
syncPanel();}
function toggleAT(){sndSwitchChannel();S.at=!S.at;say(S.at?'A/T включена — автотяга держит 121 узел':'A/T выключена',S.at?'good':undefined);syncPanel();}
function disconnectAP(reason){
if(!S.ap&&S.apMode==='OFF')return false;
S.ap=false;S.apMode='OFF';say(reason||'Автопилот отключён');syncPanel();return true;}
function toggleAP(){
sndSwitchChannel();
if(S.onDeck||S.trapped||S.crashed){say('Автопилот недоступен на земле','warn');return;}
if(!S.ap){S.ap=true;S.apMode=S.goAround?'GA':'ARM';S.apThrI=clamp(S.throttle,.1,.9);
say('Автопилот включён — '+(AP_MODE_RU[S.apMode]||S.apMode),'good');}
else{S.ap=false;S.apMode='OFF';say('Автопилот отключён');}
syncPanel();}
/* Autopilot approach configuration (when the autopilot is on and still in the approach modes):
   <= 8 km: retract speedbrake and set flaps 1; <= 3.6 km: gear down, flaps landing, hook down on the carrier.
   Actions are queued 0.35 s apart so each switch gives its own click and mechanical sound. */
const AP_PREP_DIST=8000,AP_LAND_DIST=3600,AP_STEP_DELAY=.35;
let apCfgStage=0,apCfgQueue=[];
function resetAutopilotConfig(){apCfgStage=0;apCfgQueue.length=0;gearReport.pending=0;}
function apEnqueue(fn,tag){apCfgQueue.push({fn,tag,t:apCfgQueue.length?AP_STEP_DELAY:0});}
function apPending(tag){return !!tag&&apCfgQueue.some(q=>q.tag===tag);}
function autopilotConfig(dt){
if(!S.ap||!(S.apMode==='ARM'||S.apMode==='LOC'||S.apMode==='APP')||!inFlight()||S.onDeck||S.trapped||S.crashed){apCfgQueue.length=0;return;}
const along=S.pos.clone().sub(aimW).dot(axWorld);
if(along>=0)return;
const dist=-along;
if(!(apCfgStage&1)&&dist<=AP_PREP_DIST){apCfgStage|=1;
if(S.spdBrk&&!apPending('spdBrk'))apEnqueue(()=>setSpdBrkState(false,true),'spdBrk');
if(S.flaps<1)apEnqueue(()=>setFlapsState(1,true),'flaps1');}
if(!(apCfgStage&2)&&dist<=AP_LAND_DIST){apCfgStage|=2;
if(S.spdBrk&&!apPending('spdBrk'))apEnqueue(()=>setSpdBrkState(false,true),'spdBrk');
if(!S.gear)apEnqueue(()=>setGearState(true,true),'gear');
if(S.flaps!==2)apEnqueue(()=>setFlapsState(2,true),'flaps2');
if(!isMountain()&&!S.hook)apEnqueue(()=>setHookState(true,true),'hook');}
if(apCfgQueue.length){apCfgQueue[0].t-=dt;if(apCfgQueue[0].t<=0)apCfgQueue.shift().fn();}}
function setCam(c){S.cam=c;$('camSel').value=c;$('qCam').value=c;S.flybyInit=false;
document.body.classList.toggle('cockpit',c==='cockpit');
$('ck').style.display=c==='cockpit'?'block':'none';
$('gl').style.cursor='';
jet.g.visible=c!=='cockpit';jet.fus.visible=c!=='wing';
if(c!=='cockpit')S.lookYaw=0;}
function cycleCam(){const a=['cockpit','chase','wing','lso','flyby'];sndSwitch();setCam(a[(a.indexOf(S.cam)+1)%a.length]);say('Камера: '+$('camSel').selectedOptions[0].text);}
function togglePause(){if(!S.started||S.crashed||S.resultShown)return;sndSwitch();S.paused=!S.paused;$('pauseOv').classList.toggle('show',S.paused);if(S.paused)stopSpeech();}
function goAround(){if(S.onDeck||S.trapped||S.crashed)return;S.goAround=true;S.throttle=1;S.apThrI=1;S.at=false;resetAutopilotConfig();
if(S.spdBrk||safeLever()===2){S.spdBrk=false;S.spdBrkLever=0;}
if(S.ap){S.apMode='GA';say('Автопилот: уход на второй круг','warn');}
if(S.flaps===2)setFlapsState(1,false,true);
radio('ЭКИПАЖ','Двести семнадцатый, ухожу на второй круг, набираю высоту.','217, going around, climbing.','pilot');
radio(isMountain()?'ВЫШКА':'ПОСАДКА','Двести семнадцатый, понял, набирайте '+(isMountain()&&!S.field?'четыре тысячи триста':'тысяча двести')+' футов, заходите по кругу.','217, climb and join the pattern.','atc');
sndWave();flashWave();syncPanel();}
function applyQuality(){
const q=S.quality;
document.body.classList.remove('q-high','q-medium','q-low');document.body.classList.add('q-'+q);
const pr=q==='high'?Math.min(devicePixelRatio,1.6):q==='medium'?Math.min(devicePixelRatio,1):Math.min(devicePixelRatio,.5);
renderer.setPixelRatio(pr);composer.setPixelRatio(pr);
bloom.enabled=q!=='low';bloom.strength=q==='high'?.52:.34;
gradePass.uniforms.uShaft.value=CLOUDSCAPE?0:(q==='high'?.40:q==='medium'?.18:0);
gradePass.uniforms.uCA.value=q==='low'?0:.0015;
renderer.setSize(innerWidth,innerHeight);composer.setSize(innerWidth,innerHeight);
resizeRefl();renderer.shadowMap.needsUpdate=true;}
function applyDetails(){
helo.visible=S.details&&!isMountain();freighter.visible=S.details&&!isMountain();
gulls.forEach(g=>g.s.visible=S.details&&!isMountain());
skyUni.uAurora.value=S.details?1:0;}

function syncPanel(){
$('thrVal').textContent=Math.round(S.throttle*100)+'% РУД • '+S.n1.toFixed(1)+'% N1';
$('thrSlider').value=Math.round(S.throttle*100);$('qThr').value=Math.round(S.throttle*100);
$('thrFill').style.height=(S.throttle*100)+'%';
$('seaVal').textContent=S.sea.toFixed(2);$('seaSlider').value=S.sea;$('qSea').value=S.sea;
$('foamVal').textContent=S.foam.toFixed(2);$('foamSlider').value=S.foam;$('qFoam').value=S.foam;
$('flareVal').textContent=S.flare.toFixed(2);$('flareSlider').value=S.flare;$('qFlare').value=S.flare;
$('gAmtVal').textContent=S.gAmt.toFixed(2);$('gAmtSlider').value=S.gAmt;
$('hazeVal').textContent=S.haze.toFixed(2);$('hazeSlider').value=S.haze;
$('lookVal').textContent=S.lookDown.toFixed(0)+'°';$('lookSlider').value=S.lookDown;
const gearOut=S.gear&&S.gearPos>=.9,hookOut=S.hook&&S.hookPos>=.9;
[['gearBtn',gearOut],['qGear',gearOut],['tGear',gearOut],['hookBtn',hookOut],['qHook',hookOut],['tHook',hookOut],['atBtn',S.at],['qAt',S.at],['apBtn',S.ap],['qAp',S.ap],['tAp',S.ap],['detailBtn',S.details],['qDetail',S.details],['gBtn',S.gOn],['qG',S.gOn]].forEach(([id,on])=>$(id).classList.toggle('on',on));
const apModeTxt=AP_MODE_RU[S.apMode]||S.apMode||'ОТКЛ';
$('apModeVal').textContent=apModeTxt;$('apModeVal').classList.toggle('live',S.ap);
if(gearReport.pending===1&&S.gear&&S.gearPos>=.9){gearReport.pending=0;say((gearReport.auto?'Автопилот: ':'')+'шасси выпущены','good');}
else if(gearReport.pending===-1&&!S.gear&&S.gearPos<=.1){gearReport.pending=0;say((gearReport.auto?'Автопилот: ':'')+'шасси убраны');}
const sbLever=safeLever(),sbOn=!!S.spdBrk||sbLever===1;
$('spdBrkBtn').classList.toggle('on',sbOn);$('spdBrkBtn').classList.toggle('amber',!!S.spdBrk||(sbLever===1&&spdBrkFaulted()));
$('spdBrkBtn').textContent='СПОЙЛЕР B'+(sbLever===1?(spdBrkFaulted()?' • НЕВЗВОД':' • ARM'):S.spdBrk?' • ВЫП':'');
$('brkBtn').classList.toggle('on',S.brakes);$('brkBtn').classList.toggle('red',S.brakes);
[['engLBtn',!!(S.engOut&1)],['engRBtn',!!(S.engOut&2)]].forEach(([id,on])=>{const el=$(id);if(el){el.classList.toggle('on',on);el.classList.toggle('red',on);}});
$('invBtn').classList.toggle('on',S.invert);$('invBtn').classList.toggle('amber',S.invert);
$('hudBtn').classList.toggle('on',S.hudOn);$('railBtn').classList.toggle('on',S.railOn);
$('keysBtn').classList.toggle('on',S.railOn);
$('radioBtn').classList.toggle('on',RADIO.on);$('radioTopBtn').classList.toggle('on',RADIO.on);
$('voiceBtn').classList.toggle('on',RADIO.voice);
$('panelBtn').classList.toggle('on',S.panelOn);$('panelToggle').classList.toggle('on',S.panelOn);
$('panelToggle').textContent=S.panelOn?'◀':'☰';
$('hideBtn').textContent=S.panelOn?'◀ СКРЫТЬ ПАНЕЛЬ — L':'▶ ПОКАЗАТЬ ПАНЕЛЬ — L';
$('qualSel').value=S.quality;$('camSel').value=S.cam;$('qCam').value=S.cam;
$('flapSeg').querySelectorAll('button').forEach(b=>b.classList.toggle('on',+b.dataset.f===S.flaps));
$('qFlap').querySelectorAll('button').forEach(b=>b.classList.toggle('on',+b.dataset.f===S.flaps));
const hh=Math.floor(S.hour),mm=Math.round((S.hour-hh)*60);
$('timeVal').textContent=hh+':'+String(mm).padStart(2,'0');
$('windSlider').value=S.wind;$('windDirSlider').value=S.windDir;$('timeSlider').value=S.hour;
$('windVal').textContent=Math.round(S.wind*1.94384)+' уз';$('windDirVal').textContent=S.windDir+'°';
$('weatherSel').value=S.weather;$('visSlider').value=S.visibility;$('cloudSlider').value=S.cloudCover;$('precipSlider').value=S.precip;$('turbSlider').value=S.turbulence;
$('visVal').textContent=S.visibility<1000?S.visibility+' м':(S.visibility/1000).toFixed(1)+' км';$('cloudVal').textContent=Math.round(S.cloudCover*100)+'%';$('precipVal').textContent=Math.round(S.precip*100)+'%';
$('turbVal').textContent=S.turbulence<.1?'НЕТ':S.turbulence<.35?'СЛАБАЯ':S.turbulence<.75?'УМЕРЕННАЯ':'СИЛЬНАЯ';
$('wiperBtn').classList.toggle('on',S.wipers);$('antiIceBtn').classList.toggle('on',S.antiIce);
const precipName=S.precip<.05?'':S.precipKind==='snow'?' SN':' RA';
$('metar').querySelector('b').textContent=isMountain()?(S.field?(S.field==='lpma'?'METAR LPMA • RWY 05':'METAR KMWH • RWY 32R'):'METAR ГОРНЫЙ • RWY 26'):'METAR CVN-76';
$('metarText').textContent=(isMountain()?(S.field?S.field==='lpma'?'LPMA':'KMWH':'MTN26'):'CVN76')+' '+String(Math.round(S.hour*100)).padStart(4,'0')+'Z '+String(S.windDir).padStart(3,'0')+String(Math.round(S.wind*1.94384)).padStart(2,'0')+'KT '+Math.round(S.visibility)+'M'+precipName+' '+S.temp+'°C Q'+S.qnh;
[['gear',gearOut],['flap',S.flaps>0],['hook',hookOut],['at',S.at],['ap',S.ap],['brk',sbOn],['wheel',S.brakes],['eng',S.engOut!==0]].forEach(([id,on])=>{const el=chipEls[id];if(el)el.classList.toggle('on',!!on);});
$('radio').classList.toggle('idle',!S.started||S.crashed||S.resultShown);}

function pttCall(){
if(!inFlight())return;sndSwitch();
const btn=$('pttBtn');btn.classList.add('busy');setTimeout(()=>btn.classList.remove('busy'),900);
flashChip('ptt');
const toAim=S.pos.clone().sub(aimW);const along=toAim.dot(axWorld);
const dist=Math.max(0,-along);const nm=(dist/1852).toFixed(1);
const hd=Math.hypot(toAim.x,toAim.z);
const gsErr=Math.atan2(S.pos.y-aimW.y,Math.max(hd,1))*R2D-3.5;
const lat=toAim.dot(axRight);
const cfg=S.gear&&S.flaps===2&&S.hook;
if(isMountain()){
radio('ЭКИПАЖ','Вышка, Азура двести семнадцатый, '+nm+' миль, прошу разрешение на посадку.','Tower, Azura 217, '+nm+' miles, request landing.','pilot');
if(S.onDeck)radio('ВЫШКА','Двести семнадцатый, вы на полосе, освободите её.','217, vacate the runway.','atc');
else if(!S.gear||S.flaps!==2)radio('ВЫШКА','Двести семнадцатый, выпустите шасси и посадочные закрылки, затем доложите.','217, configure and report.','warn');
else if(Math.abs(gsErr)>1||Math.abs(lat)>60)radio('ВЫШКА','Двести семнадцатый, вы не на посадочном. Займите ось и глиссаду.','217, not established.','warn');
else{radio('ВЫШКА','Двести семнадцатый, ветер '+S.windDir+' градусов, '+Math.round(S.wind*1.94)+' узлов, полоса два шесть, посадку разрешаю.','217, runway 26, cleared to land.','atc');
radio('ЭКИПАЖ','Посадку разрешили, полоса два шесть, двести семнадцатый.','Cleared to land runway 26, 217.','pilot');}
return;}
radio('ЭКИПАЖ','Маршал, Азура двести семнадцатый, '+nm+' миль, прошу разрешение на посадку.','Marshal, Azura 217, '+nm+' miles, request recovery.','pilot');
if(S.onDeck||S.trapped){radio('ВЫШКА','Двести семнадцатый, вы на палубе, освободите зону посадки.','217, you are on deck, clear the wires.','atc');return;}
if(dist>5200){setFreq('MARSHAL');
radio('МАРШАЛ','Двести семнадцатый, Маршал, принял. Глиссада три и пять, высота '+Math.round(S.pos.y*3.28084)+' футов. Продолжайте заход, доложите три мили.','217, Marshal, roger. Continue approach, report three miles.','atc');}
else if(!cfg){setFreq('LSO');
radio('ПОСАДКА','Двести семнадцатый, отрицательно. Выпустите шасси, закрылки посадочные и крюк, затем доложите шарик.','217, negative. Configure gear, flaps, hook.','warn');}
else if(Math.abs(gsErr)>1.1||Math.abs(lat)>28){setFreq('LSO');
radio('ПОСАДКА','Двести семнадцатый, принял, но вы '+(gsErr>0?'выше':'ниже')+' глиссады и '+(lat>0?'правее':'левее')+' осевой. Исправьте и доложите шарик.','217, correct and call the ball.','warn');}
else{setFreq('LSO');
radio('ПОСАДКА','Двести семнадцатый, шарик принял. Ветер '+S.windDir+' градусов, '+Math.round(S.wind*1.94)+' узлов. Палуба свободна, разрешаю посадку.','217, Roger ball, deck is clear, cleared to land.','lso');
radio('ЭКИПАЖ','Двести семнадцатый, Сиа-Лайнер, шарик, остаток четыре и два.','217, Sea-Liner, ball, 4.2.','pilot');}}
function toggleRadio(){sndSwitch();RADIO.on=!RADIO.on;document.body.classList.toggle('radiooff',!RADIO.on);
if(!RADIO.on){stopSpeech();RADIO.queue.length=0;}
syncPanel();say('Радиообмен '+(RADIO.on?'включён':'выключен'));}
export {flashChip,openKeys,closeKeys,pulseChips,pttCall,toggleRadio,readControls,resetYokeAudio,resetAutopilotConfig,autopilotConfig,togglePanel,toggleGear,cycleFlaps,toggleHook,toggleSpdBrk,setSpdBrkMode,setFlapsState,toggleAT,toggleAP,toggleEngine,disconnectAP,setCam,cycleCam,togglePause,goAround,applyQuality,applyDetails,syncPanel};
