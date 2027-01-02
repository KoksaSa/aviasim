import {$,clamp,lerp,R2D} from './config.js';
import {S,inFlight,isMountain} from './state.js';
import {carrier,aimW,axWorld,axRight} from './carrier.js';
import {ttsPreload,ttsSynth,ttsReady,onTTSChange,ttsStatusText,ttsBriefStatus} from './tts.js';

let AC=null,master,eng1,eng2,eng1Gain,eng2Gain,engGain,whine,whineGain,fanGain,fanFilt,jetGain,jetFilt,rollFade=1,windGain,windFilt,stallGain,seaGain,strainGain;
let rumbleFilt,rumbleGain,sqFilt,sqNoiseGain,sqOsc1,sqOsc2,sq1Gain,sq2Gain,brakeGate;
let gndRolling=false,gndJoint=-1,sqOn=false,sqT=0,sqMul=1;
let howlFilt,howlGain,buffFilt,buffGain,rainFilt,rainGain;
let wiperMotorGain,wiperMotorOsc,wiperWhineOsc,wiperWhineGain,wiperGearFilt,wiperGearGain,wiperRubFilt,wiperRubGain,wiperSqFilt,wiperSqGain,wiperLastTurn=-1,wipersActive=false;
function noiseBuf(){const b=AC.createBuffer(1,AC.sampleRate*2,AC.sampleRate);const d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;return b;}
function initAudio(){
try{ttsPreload();}catch(e){}
if(AC){if(AC.state==='suspended')AC.resume();return;}
try{AC=new (window.AudioContext||window.webkitAudioContext)();}catch(e){return;}
master=AC.createGain();master.gain.value=S.muted?0:.8;master.connect(AC.destination);
const nb=noiseBuf();
/* Turbofan engine: fan blade-passage tones (two engines, slightly detuned), high-pressure turbine whine,
   fan air rush and low exhaust roar. */
eng1=AC.createOscillator();eng1.type='sine';eng1.frequency.value=900;
eng2=AC.createOscillator();eng2.type='sine';eng2.frequency.value=906;
/* Per-engine gains: eng1 = left, eng2 = right; S.engOut silences one of them. */
eng1Gain=AC.createGain();eng1Gain.gain.value=1;eng2Gain=AC.createGain();eng2Gain.gain.value=1;
engGain=AC.createGain();engGain.gain.value=0;
eng1.connect(eng1Gain);eng2.connect(eng2Gain);eng1Gain.connect(engGain);eng2Gain.connect(engGain);engGain.connect(master);eng1.start();eng2.start();
whine=AC.createOscillator();whine.type='sine';whine.frequency.value=2500;
whineGain=AC.createGain();whineGain.gain.value=0;whine.connect(whineGain);whineGain.connect(master);whine.start();
const fs=AC.createBufferSource();fs.buffer=nb;fs.loop=true;
fanFilt=AC.createBiquadFilter();fanFilt.type='bandpass';fanFilt.frequency.value=1400;fanFilt.Q.value=.55;
fanGain=AC.createGain();fanGain.gain.value=0;fs.connect(fanFilt);fanFilt.connect(fanGain);fanGain.connect(master);fs.start();
const js=AC.createBufferSource();js.buffer=nb;js.loop=true;
jetFilt=AC.createBiquadFilter();jetFilt.type='lowpass';jetFilt.frequency.value=420;jetFilt.Q.value=.7;
jetGain=AC.createGain();jetGain.gain.value=0;js.connect(jetFilt);jetFilt.connect(jetGain);jetGain.connect(master);js.start();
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
sqFilt=AC.createBiquadFilter();sqFilt.type='bandpass';sqFilt.frequency.value=1550;sqFilt.Q.value=4.2;
sqNoiseGain=AC.createGain();sqNoiseGain.gain.value=.48;bs.connect(sqFilt);sqFilt.connect(sqNoiseGain);sqNoiseGain.connect(brakeGate);bs.start();
sqOsc1=AC.createOscillator();sqOsc1.type='triangle';sqOsc1.frequency.value=720;
sq1Gain=AC.createGain();sq1Gain.gain.value=.045;sqOsc1.connect(sq1Gain);sq1Gain.connect(brakeGate);sqOsc1.start();
sqOsc2=AC.createOscillator();sqOsc2.type='sawtooth';sqOsc2.frequency.value=1120;
sq2Gain=AC.createGain();sq2Gain.gain.value=.018;sqOsc2.connect(sq2Gain);sq2Gain.connect(brakeGate);sqOsc2.start();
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
/* wipers: soft motor hum, brush/gear whirr and rubber-blade drag on glass; end-stop knocks are fired in updateWiperAudio */
wiperMotorGain=AC.createGain();wiperMotorGain.gain.value=0;wiperMotorGain.connect(master);
wiperMotorOsc=AC.createOscillator();wiperMotorOsc.type='triangle';wiperMotorOsc.frequency.value=64;
const wml=AC.createBiquadFilter();wml.type='lowpass';wml.frequency.value=250;wml.Q.value=.8;
wiperMotorOsc.connect(wml);wml.connect(wiperMotorGain);wiperMotorOsc.start();
wiperWhineOsc=AC.createOscillator();wiperWhineOsc.type='triangle';wiperWhineOsc.frequency.value=192;
wiperWhineGain=AC.createGain();wiperWhineGain.gain.value=.22;wiperWhineOsc.connect(wiperWhineGain);wiperWhineGain.connect(wiperMotorGain);wiperWhineOsc.start();
const wg=AC.createBufferSource();wg.buffer=nb;wg.loop=true;
wiperGearFilt=AC.createBiquadFilter();wiperGearFilt.type='bandpass';wiperGearFilt.frequency.value=560;wiperGearFilt.Q.value=1.5;
wiperGearGain=AC.createGain();wiperGearGain.gain.value=0;wg.connect(wiperGearFilt);wiperGearFilt.connect(wiperGearGain);wiperGearGain.connect(master);wg.start();
const wr=AC.createBufferSource();wr.buffer=nb;wr.loop=true;
wiperRubFilt=AC.createBiquadFilter();wiperRubFilt.type='bandpass';wiperRubFilt.frequency.value=1500;wiperRubFilt.Q.value=1.4;
wiperRubGain=AC.createGain();wiperRubGain.gain.value=0;wr.connect(wiperRubFilt);wiperRubFilt.connect(wiperRubGain);wiperRubGain.connect(master);wr.start();
const wq=AC.createBufferSource();wq.buffer=nb;wq.loop=true;
wiperSqFilt=AC.createBiquadFilter();wiperSqFilt.type='bandpass';wiperSqFilt.frequency.value=1900;wiperSqFilt.Q.value=5;
wiperSqGain=AC.createGain();wiperSqGain.gain.value=0;wq.connect(wiperSqFilt);wiperSqFilt.connect(wiperSqGain);wiperSqGain.connect(master);wq.start();}

function toggleMute(){S.muted=!S.muted;if(master)master.gain.setTargetAtTime(S.muted?0:.8,AC.currentTime,.05);
if(S.muted)stopSpeech();
$('sndBtn').classList.toggle('on',!S.muted);$('sndBtn').querySelector('span').textContent=S.muted?'ЗВУК ВЫКЛ':'ЗВУК ВКЛ';}

function updateAudio(dt,grey){
if(!AC)return;const t=AC.currentTime,active=S.started&&!S.paused&&!S.crashed&&!S.resultShown;
const n1=S.n1,n=clamp((n1-20)/80,0,1),V=S.tas/1.94384;
/* Mountain runway rollout: after touchdown the engines spool down and the turbofan sound fades away gradually.
   Adding significant thrust again during the rollout brings the engine sound back. */
if(active){
 const rollout=S.onDeck&&isMountain();
 const rollTarget=rollout?clamp((n-.45)/.25,0,1):1;
 const tau=rollTarget>rollFade?.35:2.2;
 rollFade+=(rollTarget-rollFade)*(1-Math.exp(-dt/tau));
}
const engOn=active?rollFade:0;
/* One engine out: its fan tone goes silent and the shared air streams thin out to a single-engine level. */
const engMix=S.engOut===3?.12:S.engOut?.62:1;
eng1Gain.gain.setTargetAtTime(S.engOut&1?0:1,t,.18);
eng2Gain.gain.setTargetAtTime(S.engOut&2?0:1,t,.18);
const fanF=520+n1*13;
eng1.frequency.setTargetAtTime(fanF,t,.08);eng2.frequency.setTargetAtTime(fanF*1.007,t,.08);
engGain.gain.setTargetAtTime(engOn*(.006+n*.028),t,.1);
whine.frequency.setTargetAtTime(1500+n1*34,t,.08);whineGain.gain.setTargetAtTime(engOn*(.002+n*.012)*engMix,t,.1);
fanFilt.frequency.setTargetAtTime(700+n1*17,t,.08);fanGain.gain.setTargetAtTime(engOn*(.012+n*.10)*engMix,t,.1);
jetFilt.frequency.setTargetAtTime(170+n1*5,t,.08);jetGain.gain.setTargetAtTime(engOn*(.018+n*.11)*engMix,t,.1);
windFilt.frequency.setTargetAtTime(300+V*6,t,.1);
const pl=S.precipLocal??S.precip;
windGain.gain.setTargetAtTime(active?clamp((V-25)/170,0,1)*.11+pl*.028:0,t,.1);
seaGain.gain.setTargetAtTime(active?.012+S.sea*.012+pl*.016:0,t,.2);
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
 blip(58,.16,'sine',.62*g*big,when);blip(132,.085,'sine',.29*g*big,when);
 noiseBurst(.16,680,80,.68*g*big,'lowpass',1.1,when);noiseBurst(.045,1300,380,.22*g*big,'lowpass',1.2,when);}
function updateGroundAudio(dt,active){
 if(!AC)return;
 const t=AC.currentTime,mt=isMountain();
 let v=0;
 if(active&&S.onDeck)v=Math.max(0,S.deckSpeed);
 else if(active&&S.trapped)v=Math.max(0,S.deckSpeed-carrier.speed);
 const rolling=active&&(S.onDeck||S.trapped)&&v>1.2;
 /* low rumble of tyres on concrete slabs (runway) or steel deck plates (carrier) */
 const rg=rolling?clamp(v/48,0,1)*(mt?.26:.17):0;
 rumbleFilt.frequency.setTargetAtTime(70+v*5,t,.08);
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
 const amt=braking?clamp(v/7,0,1)*clamp(1.25-v/42,.35,1)*1.7:0;
 brakeGate.gain.setTargetAtTime((braking&&sqOn)?amt:0,t,sqOn?.012:.028);
 if(braking&&sqOn){
  const f=720+v*8+Math.sin(S.time*23)*24+Math.sin(S.time*41)*11;
  sqOsc1.frequency.setTargetAtTime(f*sqMul,t,.025);
  sqOsc2.frequency.setTargetAtTime(f*sqMul*1.56,t,.02);
  sqFilt.frequency.setTargetAtTime(1450+v*13+Math.sin(S.time*17)*90,t,.035);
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
 howlGain.gain.setTargetAtTime(on*wAmt*clamp(.55+.35*tb,.5,1.1)*fl*.68,t,.15);
 buffFilt.frequency.setTargetAtTime(85+W*3.2,t,.25);
 buffGain.gain.setTargetAtTime(on*clamp((W-3)/20,0,1)*(.4+.55*tb)*(1+.5*tb*g2)*.53,t,.15);
 const pp=S.precipLocal??S.precip;
 const rp=Math.pow(on*(S.precipKind==='rain'?clamp(pp,0,1):0),1.15);
 const dr=1+.10*Math.sin(tm*43)+.07*Math.sin(tm*71+1.3)+.05*Math.sin(tm*29+.4);
 rainFilt.frequency.setTargetAtTime(750+pp*450,t,.2);
 rainGain.gain.setTargetAtTime(rp*dr*.012,t,.12);
}
/* Wipers: soft motor hum + brush/gear whirr and rubber drag/squeak on glass, following the drawn stroke (same 3.1 rad/s phase as drawGlassWeather).
   Blades only actually sweep in precipitation with the wiper switch on; at each end of the stroke the linkage knocks softly against its stop. */
function updateWiperAudio(dt,active){
 if(!AC)return;
 const t=AC.currentTime;
 const pp=S.precipLocal??S.precip;
 const on=!!(active&&S.wipers&&pp>=.02); /* dry glass: the motor stays silent even with the switch on */
 const ph=S.time*3.1,spd=Math.abs(Math.cos(ph)),sw=spd*spd; // blade speed: 0 at stroke ends, 1 mid-stroke (squared=energy)
 const wet=clamp(pp,0,1);
 if(on&&!wipersActive){noiseBurst(.04,700,180,.15,'lowpass',.9);blip(102,.05,'sine',.07);} // relay click + arm slack take-up on start
 wipersActive=on;
 const k=Math.floor((ph-Math.PI/2)/Math.PI);
 if(!on)wiperLastTurn=-1;
 else{
  if(wiperLastTurn!==-1&&k!==wiperLastTurn){ // arm hits the end stop: low thud, short plastic/rubber clack, tiny settle tap
   const gv=.82+Math.random()*.36,fv=.92+Math.random()*.16;
   toneSweep(155*fv,72*fv,.085,'sine',.14*gv);
   noiseBurst(.055,1250*fv,430,.24*gv,'lowpass',1.15);
   noiseBurst(.024,2300*fv,1400,.085*gv,'bandpass',2.2,.005);
   noiseBurst(.045,760,260,.06*gv,'lowpass',1.1,.036);}
  wiperLastTurn=k;}
 /* motor hum: slightly loaded mid-stroke; gear mesh/brush whirr sits on top of it */
 wiperMotorOsc.frequency.setTargetAtTime(61+10*sw,t,.09);
 wiperWhineOsc.frequency.setTargetAtTime(184+38*sw,t,.08);
 wiperMotorGain.gain.setTargetAtTime(on?.052*(.68+.32*sw):0,t,.075);
 wiperGearFilt.frequency.setTargetAtTime(520+260*sw+40*Math.sin(S.time*11.3),t,.07);
 wiperGearGain.gain.setTargetAtTime(on?.036*(.75+.25*sw)*(.8+.2*wet):0,t,.07);
 /* rubber blade drag: wide-band rub mid-stroke plus a narrow resonant squeak that chirps with blade speed */
 wiperRubFilt.frequency.setTargetAtTime(780+430*sw+45*Math.sin(S.time*8.7),t,.08);
 wiperRubGain.gain.setTargetAtTime(on?.080*(.14+.86*sw)*(.38+.62*wet):0,t,.07);
 wiperSqFilt.frequency.setTargetAtTime(1650+360*sw+55*Math.sin(S.time*6.3),t,.07);
 wiperSqGain.gain.setTargetAtTime(on?.024*sw*(1-.78*wet):0,t,.06);
}
function blip(f,dur=.08,type='sine',g=.12,when=0){if(!AC)return;const t=AC.currentTime+when;
const o=AC.createOscillator(),gn=AC.createGain();o.type=type;o.frequency.value=f;
gn.gain.setValueAtTime(g,t);gn.gain.exponentialRampToValueAtTime(.001,t+dur);
o.connect(gn);gn.connect(master);o.start(t);o.stop(t+dur+.05);}
function toneSweep(f0,f1,dur,type='triangle',g=.08,when=0){if(!AC)return;const t=AC.currentTime+when,o=AC.createOscillator(),gn=AC.createGain();o.type=type;
o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(Math.max(20,f1),t+dur);
gn.gain.setValueAtTime(g,t);gn.gain.exponentialRampToValueAtTime(.001,t+dur);o.connect(gn);gn.connect(master);o.start(t);o.stop(t+dur+.03);}
function noiseBurst(dur,f0,f1,g,type='lowpass',q=1,when=0){if(!AC)return;const t=AC.currentTime+when;
const s=AC.createBufferSource();s.buffer=noiseBuf();const f=AC.createBiquadFilter();f.type=type;f.Q.value=q;
f.frequency.setValueAtTime(f0,t);f.frequency.exponentialRampToValueAtTime(Math.max(40,f1),t+dur);
const gn=AC.createGain();gn.gain.setValueAtTime(g,t);gn.gain.exponentialRampToValueAtTime(.001,t+dur);
s.connect(f);f.connect(gn);gn.connect(master);s.start(t);s.stop(t+dur+.05);}
const sndTouch=()=>{noiseBurst(.25,500,140,.45);blip(60,.3,'sine',.4);};
const sndTrap=()=>{noiseBurst(.4,300,90,.6);blip(55,.4,'sine',.5);};
const SWITCH_DELAY=.14;
/* Radio-style switch keying for gear and flaps: a tactile click, then a short channel-noise hiss. */
const sndSwitchChannel=()=>{
noiseBurst(.018,3200,1700,.30,'bandpass',2.4);
noiseBurst(.12,1800,1050,.16,'bandpass',.9,.006);
noiseBurst(.05,2800,1700,.065,'highpass',.7,.018);};
/* Gear: click/channel noise first, then the hydraulic motor run and lock clunk, both extending and retracting. */
const sndGear=(down=true,when=SWITCH_DELAY)=>{
if(down){
noiseBurst(.50,360,95,.36,'lowpass',1.2,when);toneSweep(74,112,.46,'triangle',.11,when);
noiseBurst(.07,760,320,.22,'lowpass',1.4,when+.45);}
else{
noiseBurst(.44,420,120,.32,'lowpass',1.2,when);toneSweep(104,78,.42,'triangle',.10,when);
noiseBurst(.065,860,360,.19,'lowpass',1.4,when+.42);}};
/* Flaps: click/channel noise first, then the electric flap motor run (rising pitch out, falling pitch up). */
const sndFlaps=(down=true,when=SWITCH_DELAY)=>{
const f0=down?180:250,f1=down?270:165;
noiseBurst(.36,560,280,.20,'bandpass',1.2,when);toneSweep(f0,f1,.35,'triangle',.085,when);
noiseBurst(.05,1700,700,.11,'bandpass',1.8,when+.35);};
const sndYoke=()=>{noiseBurst(.055,1900,900,.42,'bandpass',2);blip(92,.09,'sine',.31,.01);};
/* One short blast for aircraft destruction; no separate defeat tone. */
const sndExplosion=()=>{
/* Low, layered detonation with a restrained crack and a rolling tail. */
noiseBurst(1.05,190,38,.52,'lowpass',.85);
noiseBurst(.72,520,62,.24,'lowpass',1.1,.035);
noiseBurst(.16,2500,360,.14,'bandpass',.9,.018);
toneSweep(76,31,.92,'sine',.22,.025);
};
const sndSplash=()=>{
noiseBurst(.72,1250,170,.58,'lowpass');
noiseBurst(.38,2800,650,.16,'bandpass',.8);
blip(720,.09,'sine',.045,.10);blip(980,.08,'sine',.035,.19);blip(610,.11,'sine',.03,.27);
};
const sndGood=()=>{blip(523,.18,'sine',.13);blip(659,.18,'sine',.13,.14);blip(784,.34,'sine',.15,.28);};
const sndWave=()=>{for(let i=0;i<3;i++){blip(620,.14,'square',.07,i*.3);blip(440,.14,'square',.07,i*.3+.15);}};
const sndDing=()=>{blip(880,.25,'sine',.1);blip(1320,.3,'sine',.06,.05);};
/* Cockpit switch click for flaps, gear, hook and speedbrake. */
const sndSwitch=()=>{noiseBurst(.035,2200,1250,.24,'bandpass',2.2);};
/* Key-up carrier hiss: warm band-limited static before each radio voice line, no clicks. */
const RADIO_KEYUP_MS=160;
const sndRadioStatic=()=>{
noiseBurst(.15,1800,1050,.15,'bandpass',.9);
noiseBurst(.06,2800,1700,.06,'highpass',.7,.012);
};
const sndG=()=>{blip(180,.5,'sine',.10);noiseBurst(.5,600,180,.10);};
/* Quiet high-pitched whistle for the blackout before a crash replay: soft attack, steady tone, smooth tail. */
let crashWhistle=null;
function stopCrashWhistle(){
if(!crashWhistle)return;
const w=crashWhistle;crashWhistle=null;
try{w.o.stop();}catch(e){}
try{w.o.disconnect();}catch(e){}
try{w.g.disconnect();}catch(e){}
}
function sndCrashWhistle(dur=4){
if(!AC)return;
try{
stopCrashWhistle();
const t=AC.currentTime;
const o=AC.createOscillator();o.type='sine';o.frequency.setValueAtTime(3150,t);
const g=AC.createGain();
const tail=Math.min(1.1,Math.max(.25,dur*.28));
g.gain.setValueAtTime(.0001,t);
g.gain.exponentialRampToValueAtTime(.034,t+.14);
g.gain.setValueAtTime(.034,t+Math.max(.16,dur-tail));
g.gain.exponentialRampToValueAtTime(.0001,t+dur);
o.connect(g);g.connect(master);
crashWhistle={o,g};
o.onended=()=>{if(crashWhistle&&crashWhistle.o===o)crashWhistle=null;};
o.start(t);o.stop(t+dur+.03);
}catch(e){}}
function resetCrashWhistle(){stopCrashWhistle();}

/* ---------- RADIO ---------- */
const RADIO={on:true,voice:true,queue:[],busy:false,timer:null,pumpTimer:null,voices:{},freq:'APPROACH',ruOK:true,seq:0};
function updateBriefStatus(){
try{
let el=document.getElementById('ttsBrief');
if(!el){const lead=document.querySelector('#briefing .lead');if(!lead)return;
el=document.createElement('div');el.id='ttsBrief';
el.style.cssText='margin:8px 0 0;font-size:11px;line-height:1.5;letter-spacing:.4px;color:#8fb8cf';
lead.insertAdjacentElement('afterend',el);}
const txt=ttsBriefStatus();
el.textContent=txt;el.style.display=txt?'block':'none';
}catch(e){}}
function updateRadioHint(){
updateBriefStatus();
const tts=ttsStatusText();
$('radioHint').textContent=tts||(RADIO.ruOK?'Диспетчеры говорят по-русски только в полёте. V — запросить посадку.':'Русский голос в системе не найден — работают субтитры. V — запросить посадку.');}
function pickVoices(){try{
const all=speechSynthesis.getVoices();
const ru=all.filter(v=>/^ru/i.test(v.lang));
RADIO.ruOK=ru.length>0;
if(ru.length){
/* Crew (pilot) gets a male voice, controllers get a female one; fall back to another voice or pitch if only one is installed. */
const male=/pavel|yuri|yuriy|dmitr|artem|maksim|maxim|alexander|aleksandr|ivan|sergey|sergei|andrey|andrei|boris|anton|male|павел|юрий|дмитрий|артем|максим|александр|иван|сергей|андрей|борис|антон|муж/i;
const female=/irina|elena|alena|svetlana|anna|maria|mariya|oksana|tatyana|tatiana|natasha|natalia|milena|katya|daria|darya|yulia|julia|lyubov|female|google|ирина|елена|алена|светлана|анна|мария|оксана|татьяна|наталья|наташа|милена|катя|дария|юлия|любовь|жен/i;
const maleVoice=ru.find(v=>male.test(v.name)&&!female.test(v.name));
const femaleVoice=ru.find(v=>female.test(v.name)&&!male.test(v.name));
RADIO.voices.pilot=maleVoice||ru.find(v=>v!==femaleVoice)||ru[0];
RADIO.voices.atc=femaleVoice||ru.find(v=>v!==RADIO.voices.pilot)||ru[0];}
else{RADIO.voices.atc=null;RADIO.voices.pilot=null;}
updateRadioHint();
}catch(e){}}
try{pickVoices();speechSynthesis.onvoiceschanged=pickVoices;}catch(e){}
try{onTTSChange(updateRadioHint);}catch(e){}
/* Start downloading the neural voices as soon as the page opens, while the briefing is on screen. */
try{ttsPreload();}catch(e){}
/* Neural voice playback goes through the same master gain as the rest of the cockpit audio. */
let voiceNode=null,voiceKind=null,calloutBusy=false,calloutGen=0,calloutTimer=null;
const calloutQ=[];
function stopVoiceNode(){
const n=voiceNode;voiceNode=null;voiceKind=null;
if(n){try{n.stop();}catch(e){}}
}
function playPcm(pcm,sampleRate,kind,onEnd){
if(!AC||S.muted||!pcm||!pcm.length){if(onEnd)onEnd();return null;}
try{
if(AC.state==='suspended')AC.resume();
const buf=AC.createBuffer(1,pcm.length,sampleRate);
buf.copyToChannel(pcm,0);
const src=AC.createBufferSource();src.buffer=buf;
const g=AC.createGain();g.gain.value=.95;
src.connect(g);g.connect(master);
let ended=false;
const end=()=>{if(ended)return;ended=true;if(voiceNode===src){voiceNode=null;voiceKind=null;}if(onEnd)onEnd();};
src.onended=end;
voiceNode=src;voiceKind=kind;
src.start();
return src;
}catch(e){if(onEnd)onEnd();return null;}
}
function stopSpeech(){RADIO.seq++;calloutGen++;calloutQ.length=0;calloutBusy=false;
if(calloutTimer){clearTimeout(calloutTimer);calloutTimer=null;}
stopVoiceNode();
try{speechSynthesis.cancel();}catch(e){}
if(RADIO.timer){clearTimeout(RADIO.timer);RADIO.timer=null;}
if(RADIO.pumpTimer){clearTimeout(RADIO.pumpTimer);RADIO.pumpTimer=null;}
RADIO.busy=false;$('radio').classList.remove('rx','tx');$('radioState').textContent='STBY';}
function speechBusy(){try{return speechSynthesis.speaking||speechSynthesis.pending;}catch(e){return false;}}
function setFreq(f){RADIO.freq=f;document.querySelectorAll('#radioFreqs div').forEach(d=>d.classList.toggle('on',d.dataset.f===f));}
function missionClock(){const t=Math.max(0,S.time);const m=Math.floor(t/60),s=Math.floor(t%60);
return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');}
function radio(speaker,ru,en,cls){
if(!RADIO.on||!inFlight())return;
if(S.field==='mwh'){ru=ru.replace(/два шесть/g,'три два правая').replace(/горн(ый|ого) аэродром(а)?/gi,'Мозес-Лейк');en=en.replace(/runway 26/gi,'runway 32R');}
if(S.field==='lpma'){ru=ru.replace(/два шесть/g,'ноль пять').replace(/горн(ый|ого) аэродром(а)?/gi,'Мадейра');en=en.replace(/runway 26/gi,'runway 05');}
if(RADIO.queue.length>6)RADIO.queue.splice(0,RADIO.queue.length-6);
RADIO.queue.push({speaker,ru,en,cls:cls||'atc'});pumpRadio();}
function appendLine(item){
const log=$('radioLog');const d=document.createElement('div');d.className='rl '+item.cls;
d.innerHTML='<div class="rh"><span class="rt">'+missionClock()+'</span><span class="rs">'+item.speaker+'</span></div>'+
'<span class="re">'+item.ru+'</span><span class="rr">'+item.en+'</span>';
log.appendChild(d);while(log.children.length>36)log.removeChild(log.firstChild);
log.scrollTop=log.scrollHeight;}
function speakSystemCallout(txt){
try{const u=new SpeechSynthesisUtterance(txt);u.lang='ru-RU';u.rate=.92;u.pitch=.9;u.volume=.9;
if(RADIO.voices.pilot)u.voice=RADIO.voices.pilot;speechSynthesis.speak(u);}catch(e){}}
/* Crew callouts are short single words; queue them so they neither overlap the radio nor each other. */
function pumpCallouts(){
if(calloutBusy||calloutTimer||!calloutQ.length)return;
if(S.muted||!RADIO.voice||!inFlight()){calloutQ.length=0;return;}
if(RADIO.busy||voiceNode||speechBusy()){
calloutTimer=setTimeout(()=>{calloutTimer=null;pumpCallouts();},120);
return;}
const txt=calloutQ.shift();
if(!ttsReady('pilot')){speakSystemCallout(txt);return;}
calloutBusy=true;
const gen=calloutGen;
let calloutDone=false;
const done=()=>{if(calloutDone)return;calloutDone=true;
if(calloutTimer){clearTimeout(calloutTimer);calloutTimer=null;}
calloutBusy=false;
if(calloutGen===gen&&!S.muted&&RADIO.voice&&inFlight())pumpCallouts();};
ttsSynth(txt,'pilot').then(audio=>{
if(calloutGen!==gen)return;
if(!audio||!audio.pcm||!audio.pcm.length){calloutBusy=false;speakSystemCallout(txt);return;}
const durMs=Math.round(audio.pcm.length/audio.sampleRate*1000);
const src=playPcm(audio.pcm,audio.sampleRate,'callout',done);
if(src)calloutTimer=setTimeout(()=>{calloutTimer=null;done();},durMs+1500);
else done();
}).catch(()=>{
if(calloutGen!==gen)return;
calloutBusy=false;
speakSystemCallout(txt);
});}
function pumpRadio(){
if(!RADIO.on||RADIO.busy||!RADIO.queue.length)return;
if(!inFlight()){RADIO.queue.length=0;stopSpeech();return;}
if(S.paused){RADIO.timer=setTimeout(pumpRadio,400);return;}
const item=RADIO.queue.shift();RADIO.busy=true;const seq=RADIO.seq;
const isPilot=item.cls==='pilot',role=isPilot?'pilot':'atc';
const el=$('radio');el.classList.remove('rx','tx');el.classList.add(isPilot?'tx':'rx');
$('radioState').textContent=isPilot?'TX 217':'RX '+item.speaker;
appendLine(item);
let done=false,keyWait=0;
const finish=()=>{if(done||seq!==RADIO.seq)return;done=true;
if(RADIO.timer){clearTimeout(RADIO.timer);RADIO.timer=null;}
if(RADIO.pumpTimer){clearTimeout(RADIO.pumpTimer);RADIO.pumpTimer=null;}
el.classList.remove('rx','tx');$('radioState').textContent='STBY';
RADIO.busy=false;
pumpCallouts();
RADIO.pumpTimer=setTimeout(()=>{RADIO.pumpTimer=null;pumpRadio();},220);};
const est=Math.max(1600,item.ru.length*62);
const startSystemVoice=()=>{if(done||seq!==RADIO.seq)return;
if(RADIO.timer){clearTimeout(RADIO.timer);RADIO.timer=null;}
if(RADIO.voice&&!S.muted){
try{const u=new SpeechSynthesisUtterance(item.ru);
u.lang='ru-RU';u.rate=isPilot?.92:1.0;u.pitch=isPilot?.86:1.08;u.volume=.95;
const v=isPilot?RADIO.voices.pilot:RADIO.voices.atc;if(v)u.voice=v;
u.onend=finish;u.onerror=finish;
speechSynthesis.speak(u);
RADIO.timer=setTimeout(finish,est+3000);}catch(e){RADIO.timer=setTimeout(finish,est);}}
else RADIO.timer=setTimeout(finish,est);};
/* Never key the radio over a voice that is still sounding (previous cancelled line or a crew callout):
   wait until every voice output is idle, then play key-up static and start the line after it. */
const keyUp=(start)=>{if(done||seq!==RADIO.seq)return;
const busy=voiceNode||calloutBusy||(RADIO.voice&&!S.muted&&speechBusy());
if(busy&&keyWait<6000){keyWait+=60;RADIO.timer=setTimeout(()=>keyUp(start),60);return;}
if(RADIO.timer){clearTimeout(RADIO.timer);RADIO.timer=null;}
if(!S.muted)sndRadioStatic();
if(RADIO.voice&&!S.muted)RADIO.timer=setTimeout(start,RADIO_KEYUP_MS);else start();};
const systemPath=()=>keyUp(startSystemVoice);
if(RADIO.voice&&!S.muted&&ttsReady(role)){
/* Neural voice: synthesize first (1-3 s), then key up so the static leads straight into the speech. */
RADIO.timer=setTimeout(finish,est+16000);
ttsSynth(item.ru,role).then(audio=>{
if(done||seq!==RADIO.seq)return;
if(RADIO.timer){clearTimeout(RADIO.timer);RADIO.timer=null;}
if(!audio||!audio.pcm||!audio.pcm.length){systemPath();return;}
keyUp(()=>{
if(done||seq!==RADIO.seq)return;
const durMs=Math.round(audio.pcm.length/audio.sampleRate*1000);
const src=playPcm(audio.pcm,audio.sampleRate,'radio',finish);
if(src)RADIO.timer=setTimeout(finish,durMs+2500);else finish();
});
}).catch(()=>{
if(done||seq!==RADIO.seq)return;
if(RADIO.timer){clearTimeout(RADIO.timer);RADIO.timer=null;}
systemPath();
});
}else systemPath();}
function speakRu(txt){if(S.muted||!RADIO.voice||!inFlight())return;
if(ttsReady('pilot')){
if(calloutQ.length>3)calloutQ.shift();
calloutQ.push(txt);pumpCallouts();return;}
speakSystemCallout(txt);}
function radioLogic(dt){
if(!inFlight()||!RADIO.on||S.trip||(S.takeoff&&S.takeoff.phase!=='done')||S.onDeck||S.trapped||(S.callouts.wo&&!S.goAround))return;
const F=S.radioFlags,mountain=isMountain(),controller=mountain?'ВЫШКА':'ПОСАДКА';
const toAim=S.pos.clone().sub(aimW);const along=toAim.dot(axWorld);
const dist=Math.max(0,-along);
const hd=Math.hypot(toAim.x,toAim.z);
const gsErr=Math.atan2(S.pos.y-aimW.y,Math.max(hd,1))*R2D-3.5;
const lat=toAim.dot(axRight);
const spdKn=S.ias;
if(dist<6200&&!F.marshal){F.marshal=true;
if(!mountain){setFreq('MARSHAL');
radio('КРУГ','Двести семнадцатый, работайте с Маршалом, сто восемнадцать и два.','217, contact Marshal 118.2.','atc');
radio('ЭКИПАЖ','Сто восемнадцать и два, двести семнадцатый.','118.2, 217.','pilot');
radio('МАРШАЛ','Двести семнадцатый, Маршал. Глиссада три и пять, снижайтесь. Доложите три мили.','217, Marshal, state 3.5, report three miles.','atc');}}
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
if(S.radioCall<=0&&!S.callouts.wo&&dist<2200&&dist>60&&!S.onDeck&&!S.trapped){
if(gsErr<-0.85){radio(controller,mountain?'Двести семнадцатый, ниже глиссады! Добавьте тягу, выполните безопасный набор.':'Двести семнадцатый, вы низко! Тягу добавить, не срежьте корму!','217, you are low, power!','warn');S.radioCall=6;}
else if(gsErr>1.0){radio(controller,'Двести семнадцатый, вы высоко. Снижайтесь, убавьте тягу.','217, you are high.','warn');S.radioCall=6;}
else if(lat>26){radio(controller,'Двести семнадцатый, правее осевой — берите левее!','217, come left.','warn');S.radioCall=6;}
else if(lat<-26){radio(controller,'Двести семнадцатый, левее осевой — берите правее!','217, come right.','warn');S.radioCall=6;}
else if(spdKn>150){radio(controller,'Двести семнадцатый, скорость велика.','217, you are fast.','warn');S.radioCall=7;}
else if(spdKn<106){radio(controller,'Двести семнадцатый, тягу добавить, вы медленны.','217, power, you are slow.','warn');S.radioCall=6;}
else if(!F.roger&&dist<1400){F.roger=true;radio(controller,mountain?'Двести семнадцатый, в глиссаде, по осевой. Продолжайте.':'Двести семнадцатый, шарик, в глиссаде, по осевой. Продолжайте.','217, keep it coming.',mountain?'atc':'lso');S.radioCall=9;}}
if(dist<170&&!F.ramp){F.ramp=true;radio(controller,mountain?'Двести семнадцатый, порог полосы. Выравнивание, плавное касание.':'Двести семнадцатый, над кормой. Не выравнивайте!',mountain?'217, threshold, flare for a smooth touchdown.':'217, over the ramp, do not flare.',mountain?'atc':'lso');}}

function flash(color,op){const f=$('flash'),bolt=color==='#d9eaff';
/* lightning is seen through the windows: shorter, weaker, and it never covers the instrument panel */
f.style.clipPath=bolt&&S.cam==='cockpit'?'inset(0 0 34% 0)':'none';
f.style.background=color;f.style.transition='none';f.style.opacity=bolt?op*.45:op;
requestAnimationFrame(()=>{f.style.transition=bolt?'opacity .35s':'opacity .8s';f.style.opacity=0;});}
let waveT=0;
/* reasons for a wave-off: the tower names the cause in the radio call */
const WO_EN={'ШАССИ НЕ ВЫПУЩЕНО':'gear not down','ЗАКРЫЛКИ НЕ В ПОСАДОЧНОМ':'flaps not in landing setting','КРЮК НЕ ВЫПУЩЕН':'hook not down','СЛИШКОМ НИЗКО':'too low','СЛИШКОМ ВЫСОКО':'too high','ПРАВЕЕ ОСИ':'right of centreline','ЛЕВЕЕ ОСИ':'left of centreline','СКОРОСТЬ ВЕЛИКА':'too fast','СКОРОСТЬ МАЛА':'too slow','СЛИШКОМ БЫСТРОЕ СНИЖЕНИЕ':'sink rate'};
/* reason comes from the automatic wave-off; a bolter or the pilot's own go-around already made its call */
function flashWave(reason){waveT=3;
if(!reason)return;
const tower=isMountain()?'ВЫШКА':'ПОСАДКА',en=WO_EN[reason]||'';
radio(tower,'Двести семнадцатый, отбой посадки: '+reason.toLowerCase()+'. Уходите на второй круг.',en?'217, wave off, '+en+'.':'217, wave off!','warn');}

/* ---------- callouts ---------- */
function showCallout(txt,warn=false){
const c=$('callout');c.textContent=txt;c.className=warn?'warn show':'show';
clearTimeout(c._t);c._t=setTimeout(()=>c.classList.remove('show'),1500);}
function calloutLogic(){
if(!inFlight()||S.trip||(S.takeoff&&S.takeoff.phase!=='done')||S.onDeck||S.trapped||S.goAround)return;
const radalt=S.radAlt*3.28084;
const toAim=S.pos.clone().sub(aimW);
const along=toAim.dot(axWorld);
if(along>200||along<-3500||Math.abs(toAim.dot(axRight))>150)return;
/* unstable approach warnings and wave-off command (manual flight only, the autopilot has its own go-around) */
const airborne=along<-60&&!S.crashed&&!(S.mission&&!S.missionCaptured);
if(airborne&&radalt<600&&S.vs<-12&&!S.callouts.pull){S.callouts.pull=true;showCallout('ТЯНИ ВВЕРХ!',true);speakRu('Тяни вверх');}
if(airborne&&S.flaps===2&&S.ias>200&&!S.callouts.flapSpd){S.callouts.flapSpd=true;showCallout('СКОРОСТЬ! ЗАКРЫЛКИ',true);speakRu('Скорость');}
if(airborne&&!S.ap&&S.engOut!==3&&!S.callouts.wo&&(-along<1400||radalt<500)){
const hd=Math.max(1,Math.hypot(toAim.x,toAim.z)),gs=Math.atan2(S.pos.y-aimW.y,hd)*R2D-3.5;
const lat=toAim.dot(axRight);
const why=!S.gear?'ШАССИ НЕ ВЫПУЩЕНО':S.flaps!==2?'ЗАКРЫЛКИ НЕ В ПОСАДОЧНОМ':!isMountain()&&!S.hook?'КРЮК НЕ ВЫПУЩЕН':gs<-1.2?'СЛИШКОМ НИЗКО':gs>1.5?'СЛИШКОМ ВЫСОКО':Math.abs(lat)>Math.max(30,-along*.04)?(lat>0?'ПРАВЕЕ ОСИ':'ЛЕВЕЕ ОСИ'):S.ias>180?'СКОРОСТЬ ВЕЛИКА':S.ias<95?'СКОРОСТЬ МАЛА':S.vs<-9?'СЛИШКОМ БЫСТРОЕ СНИЖЕНИЕ':'';
/* the fault has to last, a single bump must not wave the pilot off */
if(!why)S.callouts.woT=undefined;
else{if(S.callouts.woT===undefined)S.callouts.woT=S.time;
if(S.time-S.callouts.woT>=(along>-300?.5:1)){S.callouts.wo=why;
RADIO.queue.length=0;stopSpeech();flashWave(why); /* the wave-off jumps the radio queue */
showCallout('УХОД: '+why,true);if(!RADIO.on)speakRu('Уходите на второй круг');}}}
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

export {initAudio,toggleMute,updateAudio,blip,noiseBurst,sndTouch,sndTrap,sndGear,sndFlaps,sndYoke,sndSwitch,sndSwitchChannel,sndExplosion,sndSplash,sndGood,sndWave,sndG,sndCrashWhistle,resetCrashWhistle,RADIO,stopSpeech,setFreq,radio,radioLogic,flash,waveT,flashWave,calloutLogic,say};
