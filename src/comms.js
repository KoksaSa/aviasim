import {$,clamp,lerp,R2D} from './config.js';
import {S,inFlight,isMountain} from './state.js';
import {carrier,aimW,axWorld,axRight} from './carrier.js';

let AC=null,master,eng1,eng2,engGain,whine,whineGain,fanGain,fanFilt,windGain,windFilt,stallGain,seaGain,strainGain;
let rumbleFilt,rumbleGain,sqFilt,sqNoiseGain,sqOsc1,sqOsc2,sq1Gain,sq2Gain,brakeGate;
let gndRolling=false,gndJoint=-1,sqOn=false,sqT=0,sqMul=1;
let howlFilt,howlGain,buffFilt,buffGain,rainFilt,rainGain;
let wiperMotorGain,wiperMotorOsc,wiperWhineOsc,wiperWhineGain,wiperRubFilt,wiperRubGain,wiperSqFilt,wiperSqGain,wiperLastTurn=-1,wipersActive=false;
function noiseBuf(){const b=AC.createBuffer(1,AC.sampleRate*2,AC.sampleRate);const d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;return b;}
function initAudio(){
if(AC){if(AC.state==='suspended')AC.resume();return;}
try{AC=new (window.AudioContext||window.webkitAudioContext)();}catch(e){return;}
master=AC.createGain();master.gain.value=S.muted?0:.8;master.connect(AC.destination);
const nb=noiseBuf();
eng1=AC.createOscillator();eng1.type='sawtooth';eng1.frequency.value=52;
eng2=AC.createOscillator();eng2.type='sawtooth';eng2.frequency.value=54.5;
const ef=AC.createBiquadFilter();ef.type='lowpass';ef.frequency.value=320;
engGain=AC.createGain();engGain.gain.value=0;
eng1.connect(ef);eng2.connect(ef);ef.connect(engGain);engGain.connect(master);eng1.start();eng2.start();
whine=AC.createOscillator();whine.type='sine';whine.frequency.value=500;
whineGain=AC.createGain();whineGain.gain.value=0;whine.connect(whineGain);whineGain.connect(master);whine.start();
const fs=AC.createBufferSource();fs.buffer=nb;fs.loop=true;
fanFilt=AC.createBiquadFilter();fanFilt.type='bandpass';fanFilt.frequency.value=900;fanFilt.Q.value=.6;
fanGain=AC.createGain();fanGain.gain.value=0;fs.connect(fanFilt);fanFilt.connect(fanGain);fanGain.connect(master);fs.start();
const ws=AC.createBufferSource();ws.buffer=nb;ws.loop=true;
windFilt=AC.createBiquadFilter();windFilt.type='lowpass';windFilt.frequency.value=400;
windGain=AC.createGain();windGain.gain.value=0;ws.connect(windFilt);windFilt.connect(windGain);windGain.connect(master);ws.start();
const ss=AC.createBufferSource();ss.buffer=nb;ss.loop=true;
const sf=AC.createBiquadFilter();sf.type='lowpass';sf.frequency.value=300;
seaGain=AC.createGain();seaGain.gain.value=.02;ss.connect(sf);sf.connect(seaGain);seaGain.connect(master);ss.start();
const st=AC.createBufferSource();st.buffer=nb;st.loop=true;
const stf=AC.createBiquadFilter();stf.type='bandpass';stf.frequency.value=260;stf.Q.value=1.4;
strainGain=AC.createGain();strainGain.gain.value=0;st.connect(stf);stf.connect(strainGain);strainGain.connect(master);st.start();
const so=AC.createOscillator();so.type='square';so.frequency.value=420;
stallGain=AC.createGain();stallGain.gain.value=0;so.connect(stallGain);stallGain.connect(master);so.start();
/* wheel rumble over slabs/plates: low-passed noise rolling with wheel speed */
const rs=AC.createBufferSource();rs.buffer=nb;rs.loop=true;
rumbleFilt=AC.createBiquadFilter();rumbleFilt.type='lowpass';rumbleFilt.frequency.value=90;rumbleFilt.Q.value=.7;
rumbleGain=AC.createGain();rumbleGain.gain.value=0;rs.connect(rumbleFilt);rumbleFilt.connect(rumbleGain);rumbleGain.connect(master);rs.start();
/* brake squeal: narrow-band noise + detuned saw/triangle, gated in stutters by updateGroundAudio */
brakeGate=AC.createGain();brakeGate.gain.value=0;brakeGate.connect(master);
const bs=AC.createBufferSource();bs.buffer=nb;bs.loop=true;
sqFilt=AC.createBiquadFilter();sqFilt.type='bandpass';sqFilt.frequency.value=2000;sqFilt.Q.value=14;
sqNoiseGain=AC.createGain();sqNoiseGain.gain.value=.34;bs.connect(sqFilt);sqFilt.connect(sqNoiseGain);sqNoiseGain.connect(brakeGate);bs.start();
sqOsc1=AC.createOscillator();sqOsc1.type='sawtooth';sqOsc1.frequency.value=1850;
sq1Gain=AC.createGain();sq1Gain.gain.value=.03;sqOsc1.connect(sq1Gain);sq1Gain.connect(brakeGate);sqOsc1.start();
sqOsc2=AC.createOscillator();sqOsc2.type='triangle';sqOsc2.frequency.value=2780;
sq2Gain=AC.createGain();sq2Gain.gain.value=.014;sqOsc2.connect(sq2Gain);sq2Gain.connect(brakeGate);sqOsc2.start();
/* weather ambience: resonant wind howl, low gust buffeting and rain hiss (driven by S.wind/S.turbulence/S.precip) */
const hs=AC.createBufferSource();hs.buffer=nb;hs.loop=true;
howlFilt=AC.createBiquadFilter();howlFilt.type='bandpass';howlFilt.frequency.value=350;howlFilt.Q.value=5.5;
howlGain=AC.createGain();howlGain.gain.value=0;hs.connect(howlFilt);howlFilt.connect(howlGain);howlGain.connect(master);hs.start();
const us=AC.createBufferSource();us.buffer=nb;us.loop=true;
buffFilt=AC.createBiquadFilter();buffFilt.type='lowpass';buffFilt.frequency.value=120;buffFilt.Q.value=.8;
buffGain=AC.createGain();buffGain.gain.value=0;us.connect(buffFilt);buffFilt.connect(buffGain);buffGain.connect(master);us.start();
const rn=AC.createBufferSource();rn.buffer=nb;rn.loop=true;
rainFilt=AC.createBiquadFilter();rainFilt.type='highpass';rainFilt.frequency.value=750;rainFilt.Q.value=.7;
const rainTilt=AC.createBiquadFilter();rainTilt.type='highshelf';rainTilt.frequency.value=4200;rainTilt.gain.value=-5;
rainGain=AC.createGain();rainGain.gain.value=0;rn.connect(rainFilt);rainFilt.connect(rainTilt);rainTilt.connect(rainGain);rainGain.connect(master);rn.start();
/* wipers: electric motor hum + gear whine and rubber-blade rub/squeak on glass, pulsed with the wiper stroke rate */
wiperMotorGain=AC.createGain();wiperMotorGain.gain.value=0;wiperMotorGain.connect(master);
wiperMotorOsc=AC.createOscillator();wiperMotorOsc.type='sawtooth';wiperMotorOsc.frequency.value=72;
const wml=AC.createBiquadFilter();wml.type='lowpass';wml.frequency.value=430;wml.Q.value=1.1;
wiperMotorOsc.connect(wml);wml.connect(wiperMotorGain);wiperMotorOsc.start();
wiperWhineOsc=AC.createOscillator();wiperWhineOsc.type='triangle';wiperWhineOsc.frequency.value=520;
wiperWhineGain=AC.createGain();wiperWhineGain.gain.value=.32;wiperWhineOsc.connect(wiperWhineGain);wiperWhineGain.connect(wiperMotorGain);wiperWhineOsc.start();
const wr=AC.createBufferSource();wr.buffer=nb;wr.loop=true;
wiperRubFilt=AC.createBiquadFilter();wiperRubFilt.type='bandpass';wiperRubFilt.frequency.value=1500;wiperRubFilt.Q.value=1.4;
wiperRubGain=AC.createGain();wiperRubGain.gain.value=0;wr.connect(wiperRubFilt);wiperRubFilt.connect(wiperRubGain);wiperRubGain.connect(master);wr.start();
const wq=AC.createBufferSource();wq.buffer=nb;wq.loop=true;
wiperSqFilt=AC.createBiquadFilter();wiperSqFilt.type='bandpass';wiperSqFilt.frequency.value=2500;wiperSqFilt.Q.value=11;
wiperSqGain=AC.createGain();wiperSqGain.gain.value=0;wq.connect(wiperSqFilt);wiperSqFilt.connect(wiperSqGain);wiperSqGain.connect(master);wq.start();}

function toggleMute(){S.muted=!S.muted;if(master)master.gain.setTargetAtTime(S.muted?0:.8,AC.currentTime,.05);
if(S.muted)stopSpeech();
$('sndBtn').classList.toggle('on',!S.muted);$('sndBtn').querySelector('span').textContent=S.muted?'ЗВУК ВЫКЛ':'ЗВУК ВКЛ';}

function updateAudio(dt,grey){
if(!AC)return;const t=AC.currentTime,active=S.started&&!S.paused&&!S.crashed&&!S.resultShown;
const n1=S.n1,V=S.tas/1.94384;
eng1.frequency.setTargetAtTime(40+n1*1.1,t,.08);eng2.frequency.setTargetAtTime(42+n1*1.13,t,.08);
engGain.gain.setTargetAtTime(active?.03+S.throttle*.07:0,t,.1);
whine.frequency.setTargetAtTime(300+n1*16,t,.08);whineGain.gain.setTargetAtTime(active?.006+S.throttle*.02:0,t,.1);
fanFilt.frequency.setTargetAtTime(600+n1*22,t,.08);fanGain.gain.setTargetAtTime(active?.02+S.throttle*.09:0,t,.1);
windFilt.frequency.setTargetAtTime(300+V*6,t,.1);
windGain.gain.setTargetAtTime(active?clamp((V-25)/170,0,1)*.14+S.precip*.035:0,t,.1);
seaGain.gain.setTargetAtTime(active?.012+S.sea*.012+S.precip*.016:0,t,.2);
stallGain.gain.setTargetAtTime(active&&S.stall&&Math.sin(S.time*24)>0?.06:0,t,.02);
strainGain.gain.setTargetAtTime(active?grey*.075:0,t,.15);
updateGroundAudio(dt,active);
updateWeatherAudio(dt,active);
updateWiperAudio(dt,active);
if(active&&grey>.06){
S.gBeat-=dt;
if(S.gBeat<=0){S.gBeat=lerp(.95,.40,grey);
blip(52,.13,'sine',.16*grey+.05);blip(44,.16,'sine',.12*grey+.03,.16);}}}
/* Wheel-on-ground sounds: slab rumble, main/nose gear thumps at runway joints and stuttering brake squeal.
   Brakes exist only on the mountain runway and on deck rollout (S.brakes from Space); squeal stops when wheels stop turning. */
function sndWheelThump(g=.6,when=0,big=1){
 blip(58,.12,'sine',.24*g*big,when);noiseBurst(.12,560,85,.30*g*big,'lowpass',1.1,when);}
function updateGroundAudio(dt,active){
 if(!AC)return;
 const t=AC.currentTime,mt=isMountain();
 let v=0;
 if(active&&S.onDeck)v=Math.max(0,S.deckSpeed);
 else if(active&&S.trapped)v=Math.max(0,S.deckSpeed-carrier.speed);
 const rolling=active&&(S.onDeck||S.trapped)&&v>1.2;
 /* low rumble of tyres on concrete slabs (runway) or steel deck plates (carrier) */
 const rg=rolling?clamp(v/48,0,1)*(mt?.145:.095):0;
 rumbleFilt.frequency.setTargetAtTime(60+v*3.6,t,.08);
 const fl=rolling?.84+.16*Math.sin(S.time*27)+.07*Math.sin(S.time*53):1; // airframe buffet from wheel rotation
 rumbleGain.gain.setTargetAtTime(rg*fl,t,.06);
 /* concrete slab joints on the mountain runway: main gear hits, nose gear follows a wheelbase (~4.6 m) later */
 if(rolling&&mt){
  const j=Math.floor(S.deckS/28);
  if(gndRolling&&j!==gndJoint){
   gndJoint=j;
   const g=clamp(v/20,.25,1)*(.8+Math.random()*.35),gap=clamp(4.6/v,.03,.55);
   sndWheelThump(g,0,1);sndWheelThump(g*.7,gap,.9);
  }else if(!gndRolling)gndJoint=j;
 }else if(!rolling)gndJoint=-1;
 gndRolling=rolling;
 /* brake squeal: intermittent bursts while Space is held and the aircraft still rolls on wheels */
 const braking=rolling&&S.onDeck&&S.brakes&&v>2.2;
 if(braking){
  sqT-=dt;
  if(sqT<=0){
   if(sqOn){sqOn=false;sqT=.035+Math.random()*.12;}
   else{sqOn=true;sqT=.07+Math.random()*.30;sqMul=.9+Math.random()*.2;}
  }
 }else{sqOn=false;sqT=.03;}
 const amt=braking?clamp(v/7,0,1)*clamp(1.25-v/42,.35,1):0;
 brakeGate.gain.setTargetAtTime((braking&&sqOn)?amt:0,t,sqOn?.012:.028);
 if(braking&&sqOn){
  const f=1480+v*15+Math.sin(S.time*37)*35;
  sqOsc1.frequency.setTargetAtTime(f*sqMul,t,.015);
  sqOsc2.frequency.setTargetAtTime(f*sqMul*1.5,t,.015);
  sqFilt.frequency.setTargetAtTime(f*1.12,t,.02);
 }}
/* Weather ambience: wind howl (resonant band-passed noise) + low gust buffeting scale with wind speed and turbulence,
   rain hiss scales with precipitation intensity (liquid rain only; snow gives no hiss). */
function updateWeatherAudio(dt,active){
 if(!AC)return;
 const t=AC.currentTime,tm=S.time,W=Math.max(0,S.wind),tb=clamp(S.turbulence,0,2),on=active?1:0;
 // same gust pattern family as windVec(), so swells match the turbulence shaking the aircraft
 const g1=Math.sin(tm*.71)+.45*Math.sin(tm*1.93+1.4)+.16*Math.sin(tm*4.17);
 const g2=Math.sin(tm*.53+.8)+.5*Math.sin(tm*1.47+2.1)+.18*Math.sin(tm*3.71);
 const fl=1+clamp(tb*.42+.08,0,1)*.55*g1;
 const wAmt=clamp((W-2)/20,0,1);
 howlFilt.frequency.setTargetAtTime(clamp(170+W*23+g1*35,120,1500),t,.18);
 howlGain.gain.setTargetAtTime(on*wAmt*clamp(.55+.35*tb,.5,1.1)*fl*.9,t,.15);
 buffFilt.frequency.setTargetAtTime(85+W*3.2,t,.25);
 buffGain.gain.setTargetAtTime(on*clamp((W-3)/20,0,1)*(.4+.55*tb)*(1+.5*tb*g2)*.7,t,.15);
 const rp=Math.pow(on*(S.precipKind==='rain'?clamp(S.precip,0,1):0),1.15);
 const dr=1+.10*Math.sin(tm*43)+.07*Math.sin(tm*71+1.3)+.05*Math.sin(tm*29+.4);
 rainFilt.frequency.setTargetAtTime(750+S.precip*450,t,.2);
 rainGain.gain.setTargetAtTime(rp*dr*.085,t,.12);
}
/* Wipers: motor hum/whine + rubber rub and squeak on the glass, following the drawn stroke (same 3.1 rad/s phase as drawGlassWeather).
   Blades only actually sweep in precipitation with wipers switched on, so the sound runs only then; each stroke end gives a soft clunk/chirp. */
function updateWiperAudio(dt,active){
 if(!AC)return;
 const t=AC.currentTime;
 const on=!!(active&&S.wipers&&S.precip>=.02);
 const ph=S.time*3.1,sw=Math.abs(Math.cos(ph))*Math.abs(Math.cos(ph)); // blade speed over the stroke: 0 at ends, 1 mid-stroke (squared=energy)
 const wet=clamp(S.precip,0,1);
 if(on&&!wipersActive){blip(96,.05,'sine',.07);noiseBurst(.05,800,240,.13,'lowpass',1.2);} // start click as the motor engages
 wipersActive=on;
 const k=Math.floor((ph-Math.PI/2)/Math.PI);
 if(!on)wiperLastTurn=-1;
 else{
  if(wiperLastTurn!==-1&&k!==wiperLastTurn){ // blade reaches the end of a stroke and reverses
   blip(90,.07,'sine',.085);noiseBurst(.055,900,260,.16,'lowpass',1.2);
   noiseBurst(.09,2400,1500,.075,'bandpass',5);}
  wiperLastTurn=k;}
 /* motor hum: slightly loaded by blade drag mid-stroke; gear whine rides on the same gain */
 wiperMotorOsc.frequency.setTargetAtTime(69+9*sw,t,.06);
 wiperWhineOsc.frequency.setTargetAtTime(505+55*sw,t,.06);
 wiperMotorGain.gain.setTargetAtTime(on?.020*(.72+.28*sw):0,t,.045);
 /* rubber blade drag: wide-band rub mid-stroke plus a narrow resonant squeak that chirps with blade speed */
 wiperRubFilt.frequency.setTargetAtTime(1250+520*sw+60*Math.sin(S.time*13.7),t,.04);
 wiperRubGain.gain.setTargetAtTime(on?.058*(.22+.78*sw)*(.7+.3*wet):0,t,.035);
 wiperSqFilt.frequency.setTargetAtTime(2250+520*sw+95*Math.sin(S.time*9.3)+60*Math.sin(S.time*17.1),t,.03);
 wiperSqGain.gain.setTargetAtTime(on?.036*sw*(.35+.65*wet):0,t,.03);
}
function blip(f,dur=.08,type='sine',g=.12,when=0){if(!AC)return;const t=AC.currentTime+when;
const o=AC.createOscillator(),gn=AC.createGain();o.type=type;o.frequency.value=f;
gn.gain.setValueAtTime(g,t);gn.gain.exponentialRampToValueAtTime(.001,t+dur);
o.connect(gn);gn.connect(master);o.start(t);o.stop(t+dur+.05);}
function noiseBurst(dur,f0,f1,g,type='lowpass',q=1,when=0){if(!AC)return;const t=AC.currentTime+when;
const s=AC.createBufferSource();s.buffer=noiseBuf();const f=AC.createBiquadFilter();f.type=type;f.Q.value=q;
f.frequency.setValueAtTime(f0,t);f.frequency.exponentialRampToValueAtTime(Math.max(40,f1),t+dur);
const gn=AC.createGain();gn.gain.setValueAtTime(g,t);gn.gain.exponentialRampToValueAtTime(.001,t+dur);
s.connect(f);f.connect(gn);gn.connect(master);s.start(t);s.stop(t+dur+.05);}
const sndTouch=()=>{noiseBurst(.25,500,140,.45);blip(60,.3,'sine',.4);};
const sndTrap=()=>{noiseBurst(.4,300,90,.6);blip(55,.4,'sine',.5);};
/* One short blast for aircraft destruction; no separate defeat tone. */
const sndExplosion=()=>{noiseBurst(.72,1800,95,.9);};
const sndSplash=()=>{
noiseBurst(.72,1250,170,.58,'lowpass');
noiseBurst(.38,2800,650,.16,'bandpass',.8);
blip(720,.09,'sine',.045,.10);blip(980,.08,'sine',.035,.19);blip(610,.11,'sine',.03,.27);
};
const sndGood=()=>{blip(523,.18,'sine',.13);blip(659,.18,'sine',.13,.14);blip(784,.34,'sine',.15,.28);};
const sndWave=()=>{for(let i=0;i<3;i++){blip(620,.14,'square',.07,i*.3);blip(440,.14,'square',.07,i*.3+.15);}};
const sndDing=()=>{blip(880,.25,'sine',.1);blip(1320,.3,'sine',.06,.05);};
const sndClick=()=>{noiseBurst(.05,2400,1400,.16,'bandpass',2.2);};
const sndSquelch=()=>{noiseBurst(.13,1800,900,.10,'bandpass',1.6);};
const sndG=()=>{blip(180,.5,'sine',.10);noiseBurst(.5,600,180,.10);};

/* ---------- RADIO ---------- */
const RADIO={on:true,voice:true,queue:[],busy:false,timer:null,voices:{},freq:'APPROACH',ruOK:true};
function pickVoices(){try{
const all=speechSynthesis.getVoices();
const ru=all.filter(v=>/^ru/i.test(v.lang));
RADIO.ruOK=ru.length>0;
if(ru.length){RADIO.voices.atc=ru.find(v=>/yuri|pavel|dmitri|male|artem/i.test(v.name))||ru[0];
RADIO.voices.pilot=ru.find(v=>v!==RADIO.voices.atc)||ru[0];}
else{RADIO.voices.atc=null;RADIO.voices.pilot=null;}
$('radioHint').textContent=RADIO.ruOK?'Диспетчеры говорят по-русски только в полёте. V — запросить посадку.':'Русский голос в системе не найден — работают субтитры. V — запросить посадку.';
}catch(e){}}
try{pickVoices();speechSynthesis.onvoiceschanged=pickVoices;}catch(e){}
function stopSpeech(){try{speechSynthesis.cancel();}catch(e){}
if(RADIO.timer){clearTimeout(RADIO.timer);RADIO.timer=null;}
RADIO.busy=false;$('radio').classList.remove('rx','tx');$('radioState').textContent='STBY';}
function setFreq(f){RADIO.freq=f;document.querySelectorAll('#radioFreqs div').forEach(d=>d.classList.toggle('on',d.dataset.f===f));}
function toggleRadio(){RADIO.on=!RADIO.on;document.body.classList.toggle('radiooff',!RADIO.on);
if(!RADIO.on){stopSpeech();RADIO.queue.length=0;}
syncPanel();say('Радиообмен '+(RADIO.on?'включён':'выключен'));}
function missionClock(){const t=Math.max(0,S.time);const m=Math.floor(t/60),s=Math.floor(t%60);
return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');}
function radio(speaker,ru,en,cls){
if(!RADIO.on||!inFlight())return;
if(RADIO.queue.length>6)RADIO.queue.splice(0,RADIO.queue.length-6);
RADIO.queue.push({speaker,ru,en,cls:cls||'atc'});pumpRadio();}
function appendLine(item){
const log=$('radioLog');const d=document.createElement('div');d.className='rl '+item.cls;
d.innerHTML='<div class="rh"><span class="rt">'+missionClock()+'</span><span class="rs">'+item.speaker+'</span></div>'+
'<span class="re">'+item.ru+'</span><span class="rr">'+item.en+'</span>';
log.appendChild(d);while(log.children.length>36)log.removeChild(log.firstChild);
log.scrollTop=log.scrollHeight;}
function pumpRadio(){
if(!RADIO.on||RADIO.busy||!RADIO.queue.length)return;
if(!inFlight()){RADIO.queue.length=0;stopSpeech();return;}
if(S.paused){RADIO.timer=setTimeout(pumpRadio,400);return;}
const item=RADIO.queue.shift();RADIO.busy=true;
const isPilot=item.cls==='pilot';
const el=$('radio');el.classList.remove('rx','tx');el.classList.add(isPilot?'tx':'rx');
$('radioState').textContent=isPilot?'TX 217':'RX '+item.speaker;
appendLine(item);sndClick();
let done=false;
const finish=()=>{if(done)return;done=true;
if(RADIO.timer){clearTimeout(RADIO.timer);RADIO.timer=null;}
sndSquelch();el.classList.remove('rx','tx');$('radioState').textContent='STBY';
RADIO.busy=false;setTimeout(pumpRadio,220);};
const est=Math.max(1600,item.ru.length*62);
if(RADIO.voice&&!S.muted){
try{const u=new SpeechSynthesisUtterance(item.ru);
u.lang='ru-RU';u.rate=isPilot?1.12:1.0;u.pitch=isPilot?1.05:.85;u.volume=.95;
const v=isPilot?RADIO.voices.pilot:RADIO.voices.atc;if(v)u.voice=v;
u.onend=finish;u.onerror=finish;
speechSynthesis.speak(u);
RADIO.timer=setTimeout(finish,est+3000);}catch(e){RADIO.timer=setTimeout(finish,est);}}
else RADIO.timer=setTimeout(finish,est);}
function speakRu(txt){if(S.muted||!RADIO.voice||!inFlight())return;
try{const u=new SpeechSynthesisUtterance(txt);u.lang='ru-RU';u.rate=1.1;u.pitch=.8;u.volume=.9;
if(RADIO.voices.atc)u.voice=RADIO.voices.atc;speechSynthesis.speak(u);}catch(e){}}
function pttCall(){
if(!inFlight())return;
const btn=$('pttBtn');btn.classList.add('busy');setTimeout(()=>btn.classList.remove('busy'),900);
flashChip('ptt');
const toAim=S.pos.clone().sub(aimW);const along=toAim.dot(axWorld);
const dist=Math.max(0,-along);const nm=(dist/1852).toFixed(1);
const hd=Math.hypot(toAim.x,toAim.z);
const gsErr=Math.atan2(S.pos.y-aimW.y,Math.max(hd,1))*R2D-3.5;
const lat=toAim.dot(axRight);
const cfg=S.gear&&S.flaps===2&&S.hook;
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
function radioLogic(dt){
if(!inFlight()||!RADIO.on)return;
const F=S.radioFlags,mountain=isMountain(),controller=mountain?'ВЫШКА':'ПОСАДКА';
const toAim=S.pos.clone().sub(aimW);const along=toAim.dot(axWorld);
const dist=Math.max(0,-along);
const hd=Math.hypot(toAim.x,toAim.z);
const gsErr=Math.atan2(S.pos.y-aimW.y,Math.max(hd,1))*R2D-3.5;
const lat=toAim.dot(axRight);
const spdKn=S.ias;
if(dist<6200&&!F.marshal){F.marshal=true;setFreq('MARSHAL');
radio('КРУГ','Двести семнадцатый, работайте с Маршалом, сто восемнадцать и два.','217, contact Marshal 118.2.','atc');
radio('ЭКИПАЖ','Сто восемнадцать и два, двести семнадцатый.','118.2, 217.','pilot');
radio('МАРШАЛ','Двести семнадцатый, Маршал. Глиссада три и пять, снижайтесь. Доложите три мили.','217, Marshal, state 3.5, report three miles.','atc');}
if(dist<3400&&!F.three){F.three=true;setFreq(mountain?'APPROACH':'LSO');
radio('ЭКИПАЖ',mountain?'Вышка, двести семнадцатый, три мили. Шасси и закрылки посадочные.':'Маршал, двести семнадцатый, три мили. Шасси, закрылки посадочные, крюк выпущен.','Marshal, 217, three miles, configured.','pilot');
radio(controller,mountain?'Двести семнадцатый, принял. Ветер '+S.windDir+' градусов, '+Math.round(S.wind*1.94)+' узлов. Полоса два шесть свободна.':'Двести семнадцатый, офицер посадки, принял. Ветер '+S.windDir+' градусов, '+Math.round(S.wind*1.94)+' узлов. Палуба свободна.',mountain?'217, runway 26 is clear.':'217, LSO, roger, deck is clear.',mountain?'atc':'lso');}
if(dist<2600&&!F.ball){F.ball=true;
if(S.gear&&S.flaps===2&&(mountain||S.hook)){
if(mountain){radio('ВЫШКА','Двести семнадцатый, продолжайте по глиссаде. Перед порогом выравнивание, касание плавное.','217, continue approach, flare before the threshold.','atc');}
else{radio('ПОСАДКА','Двести семнадцатый, доложите шарик.','217, call the ball.','lso');
radio('ЭКИПАЖ','Двести семнадцатый, Сиа-Лайнер, шарик, остаток четыре и два.','217, Sea-Liner, ball, 4.2.','pilot');
radio('ПОСАДКА','Двести семнадцатый, шарик принял.','217, Roger ball.','lso');}}
else radio(controller,mountain?'Двести семнадцатый, выпустите шасси и установите посадочные закрылки.':'Двести семнадцатый, вы не в посадочной конфигурации. Шасси, закрылки, крюк — немедленно!','217, not configured!','warn');}
S.radioCall-=dt;
if(S.radioCall<=0&&dist<2200&&dist>60&&!S.onDeck&&!S.trapped){
if(gsErr<-0.85){radio(controller,mountain?'Двести семнадцатый, ниже глиссады! Добавьте тягу, выполните безопасный набор.':'Двести семнадцатый, вы низко! Тягу добавить, не срежьте корму!','217, you are low, power!','warn');S.radioCall=6;}
else if(gsErr>1.0){radio(controller,'Двести семнадцатый, вы высоко. Снижайтесь, убавьте тягу.','217, you are high.','warn');S.radioCall=6;}
else if(lat>26){radio(controller,'Двести семнадцатый, правее осевой — берите левее!','217, come left.','warn');S.radioCall=6;}
else if(lat<-26){radio(controller,'Двести семнадцатый, левее осевой — берите правее!','217, come right.','warn');S.radioCall=6;}
else if(spdKn>150){radio(controller,'Двести семнадцатый, скорость велика.','217, you are fast.','warn');S.radioCall=7;}
else if(spdKn<106){radio(controller,'Двести семнадцатый, тягу добавить, вы медленны.','217, power, you are slow.','warn');S.radioCall=6;}
else if(!F.roger&&dist<1400){F.roger=true;radio(controller,mountain?'Двести семнадцатый, в глиссаде, по осевой. Продолжайте.':'Двести семнадцатый, шарик, в глиссаде, по осевой. Продолжайте.','217, keep it coming.',mountain?'atc':'lso');S.radioCall=9;}}
if(dist<170&&!F.ramp){F.ramp=true;radio(controller,mountain?'Двести семнадцатый, порог полосы. Выравнивание, плавное касание.':'Двести семнадцатый, над кормой. Не выравнивайте!',mountain?'217, threshold, flare for a smooth touchdown.':'217, over the ramp, do not flare.',mountain?'atc':'lso');}}

function flash(color,op){const f=$('flash');f.style.background=color;f.style.transition='none';f.style.opacity=op;
requestAnimationFrame(()=>{f.style.transition='opacity .8s';f.style.opacity=0;});}
let waveT=0;
function flashWave(){waveT=3;
radio('ПОСАДКА','Двести семнадцатый, отбой посадки, отбой!','217, wave off!','warn');}

/* ---------- callouts ---------- */
function showCallout(txt,warn=false){
const c=$('callout');c.textContent=txt;c.className=warn?'warn show':'show';
clearTimeout(c._t);c._t=setTimeout(()=>c.classList.remove('show'),1500);}
function calloutLogic(){
if(!inFlight()||S.onDeck||S.trapped||S.goAround)return;
const radalt=S.radAlt*3.28084;
const toAim=S.pos.clone().sub(aimW);
const along=toAim.dot(axWorld);
if(along>200||along<-3500||Math.abs(toAim.dot(axRight))>150)return;
const list=[[500,'ПЯТЬСОТ','Пятьсот'],[200,'МИНИМУМЫ','Минимумы'],[100,'СТО','Сто'],[50,'ПЯТЬДЕСЯТ','Пятьдесят'],[40,'СОРОК','Сорок'],[30,'ТРИДЦАТЬ','Тридцать'],[20,'ДВАДЦАТЬ','Двадцать'],[10,'ДЕСЯТЬ','Десять']];
for(const [ft,txt,sp] of list){
if(radalt<ft&&!S.callouts[ft]){S.callouts[ft]=true;showCallout(txt);speakRu(sp);if(ft===500)sndDing();}}
if(radalt<400&&S.vs<-6.4&&!S.callouts.sink){S.callouts.sink=true;showCallout('СНИЖЕНИЕ!',true);speakRu('Снижение');}
if(radalt<150&&!S.gear&&!S.callouts.gear){S.callouts.gear=true;showCallout('ШАССИ!',true);speakRu('Шасси');}
if(!isMountain()&&radalt<150&&!S.hook&&!S.callouts.hook){S.callouts.hook=true;showCallout('КРЮК!',true);speakRu('Крюк');}}
function say(text,cls){
const t=$('ticker');const d=document.createElement('div');d.className='msg'+(cls?' '+cls:'');d.textContent=text;
t.appendChild(d);while(t.children.length>3)t.removeChild(t.firstChild);
setTimeout(()=>{d.classList.add('out');setTimeout(()=>d.remove(),400);},6000);}

export function tickWave(dt){if(waveT>0){waveT-=dt;if(waveT<=0)waveT=0;}}
export function resetWave(){waveT=0;}
export function initAudioListeners(){
addEventListener('pointerdown',()=>{if(AC&&AC.state==='suspended')AC.resume();},{passive:true});
$('sndBtn').addEventListener('click',toggleMute);
}

export {initAudio,toggleMute,updateAudio,blip,noiseBurst,sndTouch,sndTrap,sndExplosion,sndSplash,sndGood,sndWave,sndG,RADIO,stopSpeech,setFreq,toggleRadio,radio,pttCall,radioLogic,flash,waveT,flashWave,calloutLogic,say};
