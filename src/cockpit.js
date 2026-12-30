import {$,R2D,clamp,V3,G,hdgDir,FUEL_CAP} from './config.js';
import {GFX,S,isMountain,panelShake} from './state.js';
import {course} from './carrier.js';
import {skyUni} from './render.js';
import {RADIO,sndSwitch} from './comms.js';
import {eiC,mcpC,ndC,pfdC,stbC} from './instruments.js';
import {mbErr,mbLive} from './hud.js';

let ckC,cg2;
let CW=0,CH=0,CDPR=1;
const DUST=[];
const SMUDGE=[{x:.22,y:.30,r:.13},{x:.74,y:.22,r:.10},{x:.44,y:.52,r:.09}];
const GLASS_DROPS=[];
const GLASS_TRAIL=[];
let glassDropSpr=null;
let glassSide=0,glassDown=1;
const _gR=V3(),_gU=V3(),_gF=V3(),_gW=V3();
let yokeRoll=0,yokePitch=0;

function resizeCK(){CDPR=Math.min(devicePixelRatio,S.quality==='low'?1:S.quality==='medium'?1.25:2);CW=innerWidth;CH=innerHeight;
ckC.width=CW*CDPR;ckC.height=CH*CDPR;ckC.style.width=CW+'px';ckC.style.height=CH+'px';cg2.setTransform(CDPR,0,0,CDPR,0,0);GLASS_TRAIL.length=0;}
function rr(g,x,y,w,h,r){g.beginPath();g.roundRect(x,y,w,h,r);}
function screw(g,x,y){g.fillStyle='#2a3138';g.beginPath();g.arc(x,y,3,0,7);g.fill();g.strokeStyle='#0a0d11';g.lineWidth=1;g.beginPath();g.moveTo(x-2,y);g.lineTo(x+2,y);g.stroke();}
function makeGlassDropSprite(){
const c=document.createElement('canvas');c.width=c.height=96;const g=c.getContext('2d'),cx=48,cy=48;
/* Soft outer shadow + refracted body + bright specular bead: one crisp water-drop sprite. */
let gr=g.createRadialGradient(cx+4,cy+6,8,cx,cy,41);
gr.addColorStop(0,'rgba(3,10,18,.42)');gr.addColorStop(.58,'rgba(4,12,21,.25)');gr.addColorStop(.82,'rgba(5,15,25,.10)');gr.addColorStop(1,'rgba(5,15,25,0)');
g.fillStyle=gr;g.beginPath();g.arc(cx,cy,41,0,7);g.fill();
gr=g.createRadialGradient(cx-10,cy-12,2,cx+3,cy+3,32);
gr.addColorStop(0,'rgba(238,252,255,.68)');
gr.addColorStop(.26,'rgba(174,228,252,.36)');
gr.addColorStop(.60,'rgba(78,144,188,.24)');
gr.addColorStop(.85,'rgba(25,67,101,.38)');
gr.addColorStop(1,'rgba(7,23,38,.62)');
g.fillStyle=gr;g.beginPath();g.arc(cx,cy,30,0,7);g.fill();
/* Dark lower-right meniscus and cool bright upper-left rim. */
g.strokeStyle='rgba(5,20,34,.60)';g.lineWidth=3.4;g.beginPath();g.arc(cx,cy,29.1,Math.PI*.03,Math.PI*.97);g.stroke();
g.strokeStyle='rgba(222,248,255,.48)';g.lineWidth=2.2;g.beginPath();g.arc(cx,cy,28.8,Math.PI*1.04,Math.PI*1.72);g.stroke();
/* Caustic glow in the lower-right belly. */
gr=g.createRadialGradient(cx+10,cy+12,1,cx+10,cy+12,15);
gr.addColorStop(0,'rgba(194,244,255,.46)');gr.addColorStop(1,'rgba(194,244,255,0)');
g.fillStyle=gr;g.beginPath();g.arc(cx+10,cy+12,15,0,7);g.fill();
/* Specular glints. */
g.fillStyle='rgba(255,255,255,.95)';g.beginPath();g.ellipse(cx-11,cy-13,6.3,3.7,-.65,0,7);g.fill();
g.fillStyle='rgba(238,253,255,.58)';g.beginPath();g.ellipse(cx-17,cy-3,2.2,1.35,-.5,0,7);g.fill();
g.fillStyle='rgba(224,250,255,.48)';g.beginPath();g.ellipse(cx+8,cy+18,4.1,1.6,-.2,0,7);g.fill();
return c;
}
function placeGlassDrop(d,initial){
if(d.runner){
d.x=.05+Math.random()*.90;
d.y=initial?Math.random()*.88:-.07-Math.random()*.10;
d.r=2.0+Math.random()*2.4;
d.maxVy=.10+Math.random()*.20;
d.vy=d.maxVy*.45;
d.vx=(Math.random()-.5)*.022;
d.hold=Math.random()*.85;
d.slideT=0;d.nextHold=.10+Math.random()*.34;
d.dep=Math.random()*.08;
d.phase=Math.random()*6.283;
d.wob=(Math.random()-.5)*.018;
}else{
d.x=.025+Math.random()*.95;
d.y=.015+Math.random()*.95;
d.r=.65+Math.random()*1.85;
d.phase=Math.random()*6.283;
}
d.gone=false;d.respawn=0;d.appear=initial?1:0;
}
function addGlassTrail(x,y,r,life){
if(GLASS_TRAIL.length>150)GLASS_TRAIL.shift();
GLASS_TRAIL.push({x,y,r,life,maxLife:life});
}
/* Sliding drops follow the aircraft: crosswind/sideslip drags them across the glass,
   bank tilts effective gravity toward the low wing, and yaw rate throws them outward in a turn.
   Pitch rate speeds/slows the downhill run; on the ground only wind acts (omega is flight-only). */
function updateGlassPhysics(){
_gR.set(1,0,0).applyQuaternion(S.quat);_gU.set(0,1,0).applyQuaternion(S.quat);_gF.set(0,0,-1).applyQuaternion(S.quat);
_gW.copy(hdgDir(S.windDir)).multiplyScalar(-S.wind);
const gust=S.wind*.10+S.turbulence*4.2,t=S.time;
_gW.x+=(Math.sin(t*.71)+Math.sin(t*1.93+1.4)*.45+Math.sin(t*4.17)*.16)*gust;
_gW.z+=(Math.cos(t*.53)+Math.sin(t*1.47+2.1)*.5+Math.cos(t*3.71)*.18)*gust;
const vax=S.vel.x-_gW.x,vay=S.vel.y-_gW.y,vaz=S.vel.z-_gW.z;
const vR=vax*_gR.x+vay*_gR.y+vaz*_gR.z,vF=vax*_gF.x+vay*_gF.y+vaz*_gF.z;
const air=S.onDeck||S.trapped||S.crashed?0:1;
const windSide=-clamp(vR/Math.max(Math.abs(vF),12),-1.6,1.6)*1.35;
glassSide=clamp(windSide-_gR.y*.95+air*S.omega.y*vF/G*.75,-1.7,1.7);
glassDown=clamp(_gU.y+air*S.omega.x*.35,.35,1.5);
}
/* Пелена на стекле: cloudscape сообщает, что камера внутри облака (S.glassFog 0..1) и цвет пелены (S.glassVeil).
   Рисуется до капель, чтобы бегущие капли читались поверх тумана. Вызывается внутри клипа «стекла». */
function drawGlassFog(g,W,panelTop){
const f=clamp(S.glassFog||0,0,1);
if(f<=.012)return;
const v=S.glassVeil||[190,196,205];
const rgb=Math.round(v[0])+','+Math.round(v[1])+','+Math.round(v[2]);
/* A brief, edge-weighted mist when the canopy passes through a cloud: keep the centre of the
   windscreen readable instead of washing the whole view out in an opaque white sheet. */
const k=f*f*(3-2*f),cx=W*.5,cy=panelTop*.45,R=Math.hypot(W,panelTop)*.66;
const gr=g.createRadialGradient(cx,cy,R*.06,cx,cy,R);
gr.addColorStop(0,'rgba('+rgb+','+(k*.05).toFixed(3)+')');
gr.addColorStop(.55,'rgba('+rgb+','+(k*.14).toFixed(3)+')');
gr.addColorStop(.82,'rgba('+rgb+','+(k*.28).toFixed(3)+')');
gr.addColorStop(1,'rgba('+rgb+','+(k*.38).toFixed(3)+')');
g.fillStyle=gr;g.fillRect(0,0,W,panelTop);
}
function drawGlassWeather(g,W,H,panelTop,frameDt=1/60){
const precip=S.precipLocal??S.precip;
if(precip<.02)return;
const snow=S.precipKind==='snow';
if(snow)GLASS_TRAIL.length=0;
const sc=clamp(Math.min(W/1280,panelTop/475),.65,1.35);
const count=Math.floor(GLASS_DROPS.length*clamp(precip,0,1));
const dt=S.paused?0:clamp(frameDt,0,.045);
if(!snow)updateGlassPhysics();
g.save();g.beginPath();g.rect(0,0,W,panelTop);g.clip();
let blades=[];
if(S.wipers){const swing=Math.sin(S.time*3.1)*.62;
blades=[{x:W*.27,a:-.28+swing},{x:W*.73,a:.28-swing}].map(b=>{const l=H*.46;return{...b,l,tx:b.x+Math.sin(b.a)*l,ty:panelTop-Math.cos(b.a)*l};});}
const clearR=17*sc;
const hitBlade=(px,py,extra=0)=>{
for(const b of blades){const dx=b.tx-b.x,dy=b.ty-panelTop,dd=dx*dx+dy*dy;if(dd<1)continue;
const t=clamp(((px-b.x)*dx+(py-panelTop)*dy)/dd,0,1),qx=px-(b.x+t*dx),qy=py-(panelTop+t*dy),rr=clearR+extra;
if(qx*qx+qy*qy<rr*rr)return b;}
return null;
};
/* Fading water beads left behind by sliding drops (and tiny smear beads pushed by the blades). */
for(let i=GLASS_TRAIL.length-1;i>=0;i--){const p=GLASS_TRAIL[i];p.life-=dt;
if(p.life<=0||hitBlade(p.x,p.y,p.r*sc*.5)){GLASS_TRAIL.splice(i,1);}}
for(let i=0;i<count;i++){
const d=GLASS_DROPS[i];
if(d.gone){if(dt>0){d.respawn-=dt;if(d.respawn<=0){placeGlassDrop(d,false);d.appear=0;}}continue;}
if(d.appear<1)d.appear=Math.min(1,d.appear+dt*1.8);
if(snow){
d.y+=(.032+d.r*.008)*dt;d.x+=(Math.sin(S.time*.9+d.phase)*.012)*dt;
if(d.y>1.03){d.y=-.04-Math.random()*.04;d.x=.03+Math.random()*.94;}
if(hitBlade(d.x*W,d.y*panelTop,d.r*sc*.7)){d.gone=true;d.respawn=.35+Math.random()*1.5;continue;}
continue;
}
if(d.runner){
if(d.hold>0){d.hold-=dt;}
else{
d.y+=d.vy*glassDown*dt;
d.x+=(d.vx+glassSide*(.055+d.r*.03)+Math.sin(S.time*2.3+d.phase)*d.wob)*dt;
d.vy=Math.min(d.maxVy,d.vy+dt*.03);
d.slideT+=d.vy*dt;
if(d.x<=.025){d.x=.025;if(glassSide<-.08){d.gone=true;d.respawn=.25+Math.random()*.8;}else d.vx=Math.abs(d.vx);}
else if(d.x>=.975){d.x=.975;if(glassSide>.08){d.gone=true;d.respawn=.25+Math.random()*.8;}else d.vx=-Math.abs(d.vx);}
if(d.slideT>d.nextHold){d.hold=.10+Math.random()*.55;d.slideT=0;d.nextHold=.11+Math.random()*.36;d.vy=d.maxVy*(.48+Math.random()*.22);}
if(d.y>.55&&d.y<.98&&Math.random()<dt*.22){d.hold=.18+Math.random()*.65;d.vy=d.maxVy*.5;}
}
}
if(d.gone)continue;
const px=d.x*W,py=d.y*panelTop;
if(d.runner&&py>panelTop+12){
d.gone=true;d.respawn=.15+Math.random()*.95;continue;
}
if(d.runner&&d.hold<=0&&py>-10&&py<panelTop+8){
d.dep-=dt;
if(d.dep<=0){d.dep=.034+Math.random()*.036;
addGlassTrail(px+(Math.random()-.5)*3.2*sc,py+(Math.random()-.5)*3.2*sc,d.r*(.20+.18*Math.random()),1.0+Math.random()*1.5);}
}
const hit=hitBlade(px,py,d.r*sc*.8);
if(hit){
if(d.runner&&Math.random()<.45)addGlassTrail(px+(Math.random()-.5)*10*sc,py+(Math.random()-.5)*8*sc,d.r*(.22+.18*Math.random()),.35+Math.random()*.4);
d.gone=true;d.respawn=.55+Math.random()*(d.runner?1.8:2.6);
}
}
/* Trails are drawn first so the sliding drop sits on top of its wet path. */
if(!snow){
for(const p of GLASS_TRAIL){
const a=Math.pow(clamp(p.life/p.maxLife,0,1),.62)*.78,sz=p.r*sc*3.2;
g.globalAlpha=a;g.drawImage(glassDropSpr,p.x-sz/2,p.y-sz/2,sz,sz);
}
g.globalAlpha=1;
}
for(let i=0;i<count;i++){
const d=GLASS_DROPS[i];
if(d.gone)continue;
const px=d.x*W,py=d.y*panelTop;
if(snow){
g.globalAlpha=(.35+.35*precip)*d.appear;g.fillStyle='#e8f4ff';g.beginPath();g.arc(px,py,Math.max(.6,d.r*sc*.78),0,7);g.fill();g.globalAlpha=1;continue;
}
const moving=d.runner&&d.hold<=0&&d.y>.003;
const R=d.r*sc*(.55+.45*d.appear),sz=R*3.2;
const sx=moving?.93:1,sy=moving?1.13:1;
g.globalAlpha=(d.runner?.96:.88)*d.appear;
g.drawImage(glassDropSpr,px-sz*sx/2,py-sz*sy/2,sz*sx,sz*sy);
}
g.globalAlpha=1;
/* Wiper blades: shadowed rubber squeegee on a metal arm with pivot cap and clip. */
if(S.wipers)for(const b of blades){
const dx=b.tx-b.x,dy=b.ty-panelTop,l=Math.hypot(dx,dy)||1,ux=dx/l,uy=dy/l,nx=-uy,ny=ux;
g.lineCap='round';
g.strokeStyle='rgba(0,0,0,.30)';g.lineWidth=12*sc;g.beginPath();g.moveTo(b.x+2.5*sc,panelTop+1);g.lineTo(b.tx+2.5*sc,b.ty+1);g.stroke();
g.strokeStyle='#0d141b';g.lineWidth=7.2*sc;g.beginPath();g.moveTo(b.x,panelTop);g.lineTo(b.tx,b.ty);g.stroke();
g.strokeStyle='rgba(120,158,184,.38)';g.lineWidth=1.7*sc;g.beginPath();g.moveTo(b.x+nx*2.2*sc,panelTop+ny*2.2*sc);g.lineTo(b.tx+nx*2.2*sc,b.ty+ny*2.2*sc);g.stroke();
/* thin arm and clip along the lower two-thirds */
const ax=b.x+ux*l*.66,ay=panelTop+uy*l*.66;
g.strokeStyle='#1c2731';g.lineWidth=3.2*sc;g.beginPath();g.moveTo(b.x,panelTop);g.lineTo(ax,ay);g.stroke();
g.strokeStyle='rgba(145,175,196,.42)';g.lineWidth=1*sc;g.beginPath();g.moveTo(b.x-nx*1.0*sc,panelTop-ny*1.0*sc);g.lineTo(ax-nx*1.0*sc,ay-ny*1.0*sc);g.stroke();
g.fillStyle='#0a1016';g.beginPath();g.moveTo(ax+nx*5*sc,ay+ny*5*sc);g.lineTo(ax+ux*5*sc,ay+uy*5*sc);g.lineTo(ax-nx*5*sc,ay-ny*5*sc);g.lineTo(ax-ux*5*sc,ay-uy*5*sc);g.closePath();g.fill();
g.fillStyle='#131c24';g.beginPath();g.arc(b.x,panelTop,5.2*sc,0,7);g.fill();
g.strokeStyle='rgba(130,160,180,.35)';g.lineWidth=1*sc;g.beginPath();g.arc(b.x,panelTop,5.2*sc,Math.PI,Math.PI*1.7);g.stroke();
}
g.lineCap='butt';g.restore();}
let pfdZoom=false;
addEventListener('keydown',e=>{if(e.code==='KeyI'&&!e.repeat&&!/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)){sndSwitch();pfdZoom=!pfdZoom;}});
function drawCockpit(frameDt=1/60){
const g=cg2,W=CW,H=CH;if(W<1||H<1)return;g.clearRect(0,0,W,H);
const shk=panelShake();
if(shk){const ps=clamp(Math.min(W,H)/900,.65,1.5);g.save();g.translate(W*.5+shk.x*ps,H*.5+shk.y*ps);g.rotate(shk.r);g.scale(1.01,1.01);g.translate(-W*.5,-H*.5);}
const touch=document.body.classList.contains('touch');
const panelTop=H*(touch?0.70:0.66),glaH=H*0.05;
const night=skyUni.uNight.value;
g.save();g.globalAlpha=.05;g.fillStyle='#bfe8ff';
g.beginPath();g.moveTo(W*.16,0);g.lineTo(W*.32,0);g.lineTo(W*.06,panelTop);g.lineTo(W*.0,panelTop);g.closePath();g.fill();
g.beginPath();g.moveTo(W*.70,0);g.lineTo(W*.79,0);g.lineTo(W*.56,panelTop);g.lineTo(W*.50,panelTop);g.closePath();g.fill();g.restore();
g.save();g.beginPath();g.rect(0,0,W,panelTop);g.clip();
SMUDGE.forEach(s=>{const gr=g.createRadialGradient(W*s.x,H*s.y,2,W*s.x,H*s.y,W*s.r);
gr.addColorStop(0,'rgba(255,240,220,.035)');gr.addColorStop(1,'rgba(255,240,220,0)');
g.fillStyle=gr;g.beginPath();g.arc(W*s.x,H*s.y,W*s.r,0,7);g.fill();});
DUST.forEach(d=>{g.fillStyle='rgba(255,246,232,'+(d.a*(1-night*.6))+')';
g.beginPath();g.arc(W*d.x,panelTop*d.y,d.r,0,7);g.fill();});
drawGlassFog(g,W,panelTop);
g.restore();
g.save();g.globalAlpha=.09*(1-night);
const warm=g.createLinearGradient(0,0,0,panelTop);warm.addColorStop(0,'rgba(255,190,130,.5)');warm.addColorStop(1,'rgba(255,190,130,0)');
g.fillStyle=warm;g.fillRect(0,0,W,panelTop);g.restore();
if(S.hudOn){
/* Combiner glass is centred on the HUD boresight (screen centre). */
const hs=clamp(Math.min(W,H)/800,.6,1.1),hw=300*hs,hh=58*hs,hx=W*.5-hw,hy=H*.5-hh;
g.save();g.strokeStyle='rgba(120,220,180,.13)';g.lineWidth=2;rr(g,hx,hy,hw*2,hh*2,10);g.stroke();
const hg2=g.createLinearGradient(hx,hy,hx,hy+hh*2);hg2.addColorStop(0,'rgba(120,255,200,.035)');hg2.addColorStop(.5,'rgba(120,255,200,.012)');hg2.addColorStop(1,'rgba(120,255,200,.03)');
g.fillStyle=hg2;rr(g,hx,hy,hw*2,hh*2,10);g.fill();
g.strokeStyle='rgba(120,220,180,.22)';g.lineWidth=1.5;g.beginPath();
g.moveTo(hx+8,hy+14);g.lineTo(hx+8,hy+8);g.lineTo(hx+14,hy+8);g.moveTo(hx+hw*2-14,hy+8);g.lineTo(hx+hw*2-8,hy+8);g.lineTo(hx+hw*2-8,hy+14);
g.moveTo(hx+8,hy+hh*2-14);g.lineTo(hx+8,hy+hh*2-8);g.lineTo(hx+14,hy+hh*2-8);g.moveTo(hx+hw*2-14,hy+hh*2-8);g.lineTo(hx+hw*2-8,hy+hh*2-8);g.lineTo(hx+hw*2-8,hy+hh*2-14);g.stroke();
g.restore();}
const frameG=g.createLinearGradient(0,0,0,panelTop);
frameG.addColorStop(0,'#0a0d12');frameG.addColorStop(.5,'#151a21');frameG.addColorStop(1,'#0c1015');
g.fillStyle=frameG;g.fillRect(0,0,W,H*.045);
g.beginPath();g.moveTo(0,0);g.lineTo(W*.075,0);g.lineTo(W*.026,panelTop);g.lineTo(0,panelTop);g.closePath();g.fill();
g.beginPath();g.moveTo(W,0);g.lineTo(W*.925,0);g.lineTo(W*.974,panelTop);g.lineTo(W,panelTop);g.closePath();g.fill();
g.fillStyle='#12161c';g.fillRect(W*.32,0,W*.36,H*.045);
g.fillStyle='#0a0d11';g.fillRect(W*.32,H*.043,W*.36,2);
for(let i=0;i<24;i++){const x=W*.335+i*(W*.33/24);
g.fillStyle=i%5===0?'#3ddc84':i%7===0?'#ffb347':'#2a3138';g.fillRect(x,H*.012,W*.005,H*.010);}
g.fillStyle='#4a5a68';g.font='9px "Share Tech Mono",monospace';g.textAlign='center';
g.fillText('OVERHEAD • LTS  ANTI-ICE  FUEL  ELEC',W*.5,H*.036);
/* Parked wiper arms are drawn only when the animated wipers are not sweeping the glass (drawGlassWeather). */
if((S.precipLocal??S.precip)>=.02&&!S.wipers){
g.strokeStyle='rgba(10,13,17,.85)';g.lineWidth=3.4;g.lineCap='round';
g.beginPath();g.moveTo(W*.31,panelTop-4);g.lineTo(W*.395,panelTop-H*.032);g.stroke();
g.beginPath();g.moveTo(W*.615,panelTop-4);g.lineTo(W*.70,panelTop-H*.032);g.stroke();
g.fillStyle='#0a0d11';g.beginPath();g.arc(W*.31,panelTop-4,3.4,0,7);g.fill();g.beginPath();g.arc(W*.615,panelTop-4,3.4,0,7);g.fill();}
g.lineCap='butt';
const gl=g.createLinearGradient(0,panelTop,0,panelTop+glaH);
gl.addColorStop(0,'#2b323b');gl.addColorStop(.18,'#1b2027');gl.addColorStop(1,'#0a0d11');
g.fillStyle=gl;g.fillRect(0,panelTop,W,glaH);
g.fillStyle='rgba(255,220,180,'+(0.12*(1-night))+')';g.fillRect(0,panelTop,W,3);
g.fillStyle='rgba(0,0,0,.5)';g.fillRect(0,panelTop+glaH-3,W,3);
const mw=W*.37,mh=H*.036;
g.drawImage(mcpC,W*.5-mw/2,panelTop+H*.007,mw,mh);
const ann=[['GEAR',S.gearPos>.9,'#3ddc84'],['FLAPS',S.flapPos>.05,'#3ddc84'],['HOOK',S.hookPos>.9,'#3ddc84'],['A/T',S.at,'#3ddc84'],['AP',S.ap,'#3ddc84'],['G-LIM',GFX.black>.12||GFX.red>.1,'#a06bff'],['STALL',S.stall,'#ff4757']];
ann.forEach(([t,on,c],i)=>{const x=W*.05+i*W*.034,y=panelTop+glaH*.44;
g.fillStyle=on?c:'#1a2028';rr(g,x,y-8,W*.028,16,3);g.fill();
g.strokeStyle='#0a0d11';g.lineWidth=1;rr(g,x,y-8,W*.028,16,3);g.stroke();
g.fillStyle=on?'#04121c':'#4a5a68';g.font='bold 8.5px "Share Tech Mono",monospace';g.textAlign='center';g.fillText(t,x+W*.014,y+1);});
const pf=g.createLinearGradient(0,panelTop+glaH,0,H);
pf.addColorStop(0,'#1b2027');pf.addColorStop(.35,'#141920');pf.addColorStop(1,'#080b0f');
g.fillStyle=pf;g.fillRect(0,panelTop+glaH,W,H-panelTop-glaH);
g.save();g.globalAlpha=.5*(1-night);
const spill=g.createRadialGradient(W*.5,panelTop+glaH,10,W*.5,panelTop+glaH,W*.55);
spill.addColorStop(0,'rgba(255,180,120,.16)');spill.addColorStop(1,'rgba(255,180,120,0)');
g.fillStyle=spill;g.fillRect(0,panelTop+glaH,W,H-panelTop-glaH);g.restore();
for(let i=0;i<16;i++)screw(g,W*.02+i*(W*.96/15),panelTop+glaH+8);
/* one row: standby | PFD | ND | EICAS | gear | IFLOLS | gauges | thrust, same top and height, kept clear of the map */
const rowL=W*.185,rowR=W-16,gap=14,UNITS=.42+1+1+4/3+1.5+1+1,FIXED=26+22+12+8*gap;
const s=Math.max(60,Math.min(H*.23,(rowR-rowL-FIXED)/UNITS)),sy=panelTop+glaH+H*.018;
const stS=s*.42,stX=rowL+Math.max(0,(rowR-rowL-UNITS*s-FIXED)/2),pfdX=stX+stS+gap,ndX=pfdX+s+gap,eiX=ndX+s+gap,eiW=s*4/3;
const lvX=eiX+eiW+gap,ifX=lvX+26+gap,gaX=ifX+22+gap,gaW=s*1.5,thX=gaX+gaW+gap,mapX=thX+s+gap;
/* the approach map is a DOM block: give it its place at the end of the row (see styles.css) */
const bs=document.body.style;[['--map-x',mapX],['--map-y',sy-6],['--map-s',s+12]].forEach(([k,v])=>{const px=Math.round(v)+'px';if(bs.getPropertyValue(k)!==px)bs.setProperty(k,px);});
function bezel(x,y,w,h){g.fillStyle='#04060a';rr(g,x-6,y-6,w+12,h+12,7);g.fill();
g.strokeStyle='#39424c';g.lineWidth=1.6;rr(g,x-6,y-6,w+12,h+12,7);g.stroke();
g.strokeStyle='rgba(0,0,0,.8)';g.lineWidth=3;rr(g,x-2,y-2,w+4,h+4,4);g.stroke();}
bezel(pfdX,sy,s,s);g.drawImage(pfdC,pfdX,sy,s,s);
bezel(ndX,sy,s,s);g.drawImage(ndC,ndX,sy,s,s);
bezel(eiX,sy,eiW,s);g.drawImage(eiC,eiX,sy,eiW,s);
g.fillStyle='#6f97ad';g.font='10px Play';g.textAlign='center';
g.fillText('PFD',pfdX+s/2,sy+s+16);g.fillText('ND',ndX+s/2,sy+s+16);g.fillText('EICAS • G',eiX+eiW/2,sy+s+16);
bezel(stX,sy,stS,stS);g.drawImage(stbC,stX,sy,stS,stS);
const ax=stX,ay=sy+s*.68;
g.fillStyle='#0a0e14';rr(g,ax,ay,stS,s*.32,5);g.fill();g.strokeStyle='#39424c';g.lineWidth=1.4;rr(g,ax,ay,stS,s*.32,5);g.stroke();
const aoaD=S.aoa*R2D;
g.strokeStyle='#8fb8cf';g.lineWidth=2;g.beginPath();g.moveTo(ax+stS*.30,ay+s*.05);g.lineTo(ax+stS*.30,ay+s*.26);g.stroke();
if(S.gear){
if(aoaD>7.2){g.fillStyle='#3ddc84';g.beginPath();g.moveTo(ax+stS*.62,ay+s*.14);g.lineTo(ax+stS*.48,ay+s*.06);g.lineTo(ax+stS*.76,ay+s*.06);g.closePath();g.fill();}
else if(aoaD<5.2){g.fillStyle='#ff4757';g.beginPath();g.moveTo(ax+stS*.62,ay+s*.17);g.lineTo(ax+stS*.48,ay+s*.25);g.lineTo(ax+stS*.76,ay+s*.25);g.closePath();g.fill();}
else{g.strokeStyle='#ffb347';g.lineWidth=3;g.beginPath();g.arc(ax+stS*.62,ay+s*.155,stS*.13,0,7);g.stroke();}}
g.fillStyle='#6f97ad';g.font='9px "Share Tech Mono",monospace';g.textAlign='center';g.fillText('AOA '+aoaD.toFixed(1),ax+stS/2,ay+s*.30);
g.fillStyle='#171c23';rr(g,lvX,sy,26,s,5);g.fill();g.strokeStyle='#39424c';g.lineWidth=1.3;rr(g,lvX,sy,26,s,5);g.stroke();
g.fillStyle='#8fb8cf';g.font='9px Play';g.textAlign='center';g.fillText('GEAR',lvX+13,sy+12);
const gy=sy+24+(S.gear?s*.4:0);
g.strokeStyle='#8fb8cf';g.lineWidth=3;g.beginPath();g.moveTo(lvX+13,sy+18);g.lineTo(lvX+13,gy);g.stroke();
g.fillStyle=S.gear?'#3ddc84':'#d8d8d8';g.beginPath();g.arc(lvX+13,gy,7,0,7);g.fill();
g.fillStyle='#8fb8cf';g.fillText('HOOK',lvX+13,sy+s-12);
const hy=sy+s-26-(S.hook?s*.22:0);
g.fillStyle=S.hook?'#3ddc84':'#d8d8d8';g.beginPath();g.arc(lvX+13,hy,6,0,7);g.fill();
/* enlarged PFD on demand (key I) */
if(pfdZoom){const z=Math.min(H*.46,W*.28),zx=W*.135,zy=panelTop-z-12;bezel(zx,zy,z,z);g.drawImage(pfdC,zx,zy,z,z);}
/* IFLOLS на панели приборов */
const ifW=22,ifH=s;
g.fillStyle='#171c23';rr(g,ifX,sy,ifW,ifH,5);g.fill();g.strokeStyle='#39424c';g.lineWidth=1.3;rr(g,ifX,sy,ifW,ifH,5);g.stroke();
g.fillStyle='#8fb8cf';g.font='9px Play';g.textAlign='center';g.fillText('IFLOLS',ifX+ifW/2,sy+12);
const ifTrackY=sy+20,ifTrackH=ifH-38;
g.fillStyle='#060b12';g.fillRect(ifX+4,ifTrackY,ifW-8,ifTrackH);
g.strokeStyle='#14283c';g.lineWidth=1;g.strokeRect(ifX+4,ifTrackY,ifW-8,ifTrackH);
const midY=ifTrackY+ifTrackH/2;
g.fillStyle='#3ddc84';g.fillRect(ifX-2,midY-2,4,4);g.fillRect(ifX+ifW-2,midY-2,4,4);
if(mbLive){
const ballY=midY-clamp(mbErr,-1.3,1.3)*ifTrackH*.38;
g.fillStyle=mbErr<-.75?'#ff2e44':'#ff9d2e';g.beginPath();g.arc(ifX+ifW/2,ballY,6,0,7);g.fill();
g.strokeStyle='#04121c';g.lineWidth=1.5;g.stroke();
}else{g.fillStyle='#3a4a58';g.beginPath();g.arc(ifX+ifW/2,midY,6,0,7);g.fill();}
/* Lower analog instrument cluster: fuel, N1 and vertical speed. */
const agX=gaX,agY=sy,agW=gaW,agH=s;
g.fillStyle='#10151b';rr(g,agX,agY,agW,agH,7);g.fill();g.strokeStyle='#39424c';g.lineWidth=1.4;g.stroke();
function miniGauge(x,label,value,min,max,unit,color){
const rad=Math.max(5,Math.min(W*.028,H*.052,agH*.36,agW/6-4)),cy=agY+agH*.47;
g.save();g.translate(x,cy);
const face=g.createRadialGradient(-rad*.28,-rad*.34,rad*.08,0,0,rad);face.addColorStop(0,'#26313a');face.addColorStop(.72,'#10161d');face.addColorStop(1,'#06090d');
g.fillStyle=face;g.beginPath();g.arc(0,0,rad,0,Math.PI*2);g.fill();g.strokeStyle='#65717b';g.lineWidth=2;g.stroke();
g.strokeStyle='rgba(190,210,220,.45)';g.lineWidth=1;g.beginPath();g.arc(0,0,rad-4,Math.PI*.78,Math.PI*2.22);g.stroke();
for(let i=0;i<=6;i++){const a=Math.PI*.78+i/6*Math.PI*1.44;g.strokeStyle='rgba(210,225,235,.65)';g.lineWidth=i%3===0?1.6:1;g.beginPath();g.moveTo(Math.cos(a)*(rad-5),Math.sin(a)*(rad-5));g.lineTo(Math.cos(a)*(rad-(i%3===0?10:8)),Math.sin(a)*(rad-(i%3===0?10:8)));g.stroke();}
const t=clamp((value-min)/(max-min),0,1),ang=Math.PI*.78+t*Math.PI*1.44;
g.strokeStyle='#080b0f';g.lineWidth=4;g.beginPath();g.moveTo(0,2);g.lineTo(Math.cos(ang)*(rad*.69),Math.sin(ang)*(rad*.69));g.stroke();
g.strokeStyle=color;g.lineWidth=2;g.beginPath();g.moveTo(0,1);g.lineTo(Math.cos(ang)*(rad*.7),Math.sin(ang)*(rad*.7));g.stroke();
g.fillStyle='#dbe8ee';g.beginPath();g.arc(0,0,3.2,0,Math.PI*2);g.fill();
g.fillStyle=color;g.font='bold '+Math.max(9,rad*.29)+'px "Share Tech Mono",monospace';g.textAlign='center';g.fillText(String(Math.round(value)),0,rad*.40);
g.fillStyle='#9bb0bb';g.font='bold '+Math.max(8,rad*.24)+'px "Share Tech Mono",monospace';g.fillText(label,0,-rad*.25);
g.fillStyle='#6f8794';g.font=Math.max(7,rad*.19)+'px "Share Tech Mono",monospace';g.fillText(unit,0,rad*.72);
g.restore();}
const agGap=agW/3;miniGauge(agX+agGap*.52,'FUEL',S.fuel,0,FUEL_CAP,'KG',S.fuel/FUEL_CAP<.15?'#ff4757':'#3ddc84');
miniGauge(agX+agGap*1.5,'N1',S.n1,0,100,'%',S.n1>95?'#ffb347':'#5ec8ff');
miniGauge(agX+agGap*2.48,'V/S',S.vsSm*196.85,-2000,2000,'FPM','#3ddc84');
g.fillStyle='#ffb347';g.font='bold '+Math.max(7,Math.min(9,agH*.1)).toFixed(1)+'px "Share Tech Mono",monospace';g.textAlign='center';
g.fillText(S.fuelFlow.toFixed(2)+' КГ/С',agX+agGap*.52,agY+agH-3);
const tqX=thX,tqY=sy,tqW=s,tqH=s;
const tqFace=g.createLinearGradient(tqX,tqY,tqX,tqY+tqH);tqFace.addColorStop(0,'#202830');tqFace.addColorStop(.12,'#121820');tqFace.addColorStop(1,'#080c11');
g.fillStyle='#05070a';rr(g,tqX-3,tqY-3,tqW+6,tqH+6,9);g.fill();g.fillStyle=tqFace;rr(g,tqX,tqY,tqW,tqH,7);g.fill();
g.strokeStyle='#52606b';g.lineWidth=1.4;g.stroke();g.strokeStyle='rgba(170,200,215,.12)';g.beginPath();g.moveTo(tqX+8,tqY+2);g.lineTo(tqX+tqW-8,tqY+2);g.stroke();
/* throttle quadrant: straight slots with detents, levers travel up and down */
{const u=tqW/200,fs=Math.max(7,Math.round(9*u))+'px \"Share Tech Mono\",monospace',y0=tqY+tqH*.27,y1=tqY+tqH*.84;
const text=(t,x,y,c='#a8bac4',al='center')=>{g.fillStyle=c;g.font='bold '+fs;g.textAlign=al;g.fillText(t,x,y);};
const slot=x=>{g.fillStyle='#020304';rr(g,x-3*u,y0-6*u,6*u,y1-y0+12*u,3*u);g.fill();g.strokeStyle='#46525c';g.lineWidth=1;g.stroke();};
const knob=(x,v,w,c)=>{const y=y1-(y1-y0)*clamp(v,0,1),h=15*u;
const gr=g.createLinearGradient(0,y-h/2,0,y+h/2);gr.addColorStop(0,'#eef2f4');gr.addColorStop(.3,c);gr.addColorStop(1,'#14191e');
g.fillStyle='rgba(0,0,0,.55)';rr(g,x-w/2+2*u,y-h/2+4*u,w,h,4*u);g.fill();g.fillStyle=gr;rr(g,x-w/2,y-h/2,w,h,4*u);g.fill();};
const at=k=>tqX+tqW*k;
text('THRUST',at(.22),tqY+tqH*.11);text('FLAPS',at(.60),tqY+tqH*.11);text('SPD BRK',at(.85),tqY+tqH*.11);
[.14,.30].forEach((k,i)=>{slot(at(k));knob(at(k),S.throttle,24*u,'#aab4ba');text(String(i+1),at(k),tqY+tqH*.19,'#6f8794');});
for(let k=0;k<=4;k++){const y=y1-(y1-y0)*k/4;g.fillStyle='#5e6b73';g.fillRect(at(.22)-3*u,y,6*u,1);}
text(Math.round(S.throttle*100)+' %',at(.22),tqY+tqH*.96,'#3ddc84');
slot(at(.60));['UP','HALF','FULL'].forEach((n,i)=>text(n,at(.60)-9*u,y1-(y1-y0)*(1-i/2)+3*u,S.flaps===i?'#3ddc84':'#6f8794','right'));
knob(at(.60),1-S.flapPos/2,20*u,'#19c8b4');
slot(at(.85));text('RET',at(.85)+13*u,y0+3*u,S.spdBrk?'#6f8794':'#3ddc84','left');text('EXT',at(.85)+13*u,y1+3*u,S.spdBrk?'#ffb347':'#6f8794','left');
knob(at(.85),S.spdBrk?0:1,20*u,'#8fa3ad');}
const yx=W*.093,yy=H*.985;
const grounded=S.onDeck||S.trapped;
const rollIn=grounded?0:clamp(((S.keys['KeyA']||S.keys['ArrowLeft'])?-1:0)+((S.keys['KeyD']||S.keys['ArrowRight'])?1:0)+S.stick.x+S.phone.roll+S.joy.roll,-1,1);
const pitchIn=grounded?0:clamp(((S.keys['KeyW']||S.keys['ArrowUp'])?1:0)+((S.keys['KeyS']||S.keys['ArrowDown'])?-1:0)+S.stick.y+S.phone.pitch+S.joy.pitch,-1,1);
const yokeFollow=1-Math.exp(-7*Math.min(frameDt,.1));
if(grounded){yokeRoll=0;yokePitch=0;}else{yokeRoll+=(rollIn-yokeRoll)*yokeFollow;yokePitch+=(pitchIn-yokePitch)*yokeFollow;}
/* airliner control wheel: the column stays upright, the ram's-horn wheel rolls about its hub */
{const w=Math.min(W*.056,H*.12),h=w*1.75; /* half width, wheel height */
const grad=(x0,y0,x1,y1,stops)=>{const gr=g.createLinearGradient(x0,y0,x1,y1);stops.forEach(([k,c])=>gr.addColorStop(k,c));return gr;};
g.save();g.translate(yx,yy+yokePitch*H*.014);
g.fillStyle=grad(-w*.2,0,w*.2,0,[[0,'#0b0e12'],[.35,'#4a545d'],[.55,'#2a323a'],[1,'#07090c']]);
g.beginPath();g.moveTo(-w*.2,H*.04);g.lineTo(-w*.11,-h*.5);g.lineTo(w*.11,-h*.5);g.lineTo(w*.2,H*.04);g.closePath();g.fill();
g.translate(0,-h*.52);g.rotate(yokeRoll*.5);
const horn=s=>{g.beginPath();g.moveTo(s*w*.1,w*.06);g.bezierCurveTo(s*w*.45,w*.16,s*w*.82,w*.2,s*w*.92,-w*.08);g.bezierCurveTo(s*w*1.02,-w*.36,s*w*.96,-w*.62,s*w*.8,-w*.76);};
g.lineCap='round';g.lineJoin='round';
for(const s of [-1,1]){
horn(s);g.strokeStyle='#040506';g.lineWidth=w*.27;g.stroke();
horn(s);g.strokeStyle='#1d232a';g.lineWidth=w*.21;g.stroke();
g.save();g.translate(-s*w*.025,-w*.02);horn(s);g.strokeStyle='rgba(150,165,178,.28)';g.lineWidth=w*.045;g.stroke();g.restore();
/* leather grip with finger ridges */
g.strokeStyle='rgba(0,0,0,.65)';g.lineWidth=1.5;for(let i=0;i<5;i++){const y=-w*(.08+i*.1),x=s*w*(.93+.035*Math.sin(i*.8));g.beginPath();g.moveTo(x-w*.09,y+s*w*.015);g.lineTo(x+w*.09,y-s*w*.015);g.stroke();}
/* switch pod on top of the horn: trim rocker and A/P disconnect */
g.save();g.translate(s*w*.8,-w*.8);g.rotate(-s*.5);
g.fillStyle=grad(0,-w*.12,0,w*.12,[[0,'#56616b'],[1,'#10141a']]);rr(g,-w*.15,-w*.11,w*.3,w*.23,w*.08);g.fill();g.strokeStyle='#05070a';g.lineWidth=1.5;g.stroke();
g.fillStyle='#05070a';rr(g,-s*w*.07-w*.035,-w*.075,w*.07,w*.14,w*.02);g.fill();
g.fillStyle=S.ap?'#3ddc84':'#c8323f';g.beginPath();g.arc(s*w*.065,-w*.02,w*.042,0,Math.PI*2);g.fill();g.restore();}
/* hub with chart clip and badge */
g.fillStyle=grad(0,-w*.3,0,w*.28,[[0,'#3b454f'],[.5,'#202830'],[1,'#0c1014']]);
g.beginPath();g.moveTo(-w*.42,-w*.27);g.lineTo(w*.42,-w*.27);g.lineTo(w*.34,w*.16);g.quadraticCurveTo(0,w*.34,-w*.34,w*.16);g.closePath();g.fill();g.strokeStyle='#69757f';g.lineWidth=1.2;g.stroke();
g.fillStyle='#cfd6da';rr(g,-w*.3,-w*.22,w*.6,w*.25,2);g.fill();
g.fillStyle='#48545e';for(let i=0;i<3;i++){g.fillRect(-w*.26,-w*.17+i*w*.065,w*.34,1.2);g.fillRect(w*.14,-w*.17+i*w*.065,w*.11,1.2);}
g.fillStyle='#8a949c';rr(g,-w*.12,-w*.26,w*.24,w*.06,2);g.fill();
g.fillStyle='#b9c5cc';g.font='bold '+Math.max(8,w*.13)+'px \"Share Tech Mono\",monospace';g.textAlign='center';g.fillText('AZ 217',0,w*.16);
g.restore();}
g.fillStyle='#5a7a8c';g.font='10px "Share Tech Mono",monospace';g.textAlign='left';
g.fillText('AZURA 217 • SEA-LINER • CAPT',W*.026,panelTop+glaH+20);
g.fillText(isMountain()?((S.field?'МОЗЕС-ЛЕЙК • RWY 32R':'ГОРНЫЙ АЭРОДРОМ • RWY 26')+' • КУРС '+Math.round(course)+'° • ТОРМОЗ — ПРОБЕЛ'):'CVN-76 • КУРС '+Math.round(course)+'° • ГЛИССАДА 3.5° • БЕЗ ВЫРАВНИВАНИЯ',W*.026,panelTop+glaH+34);
g.fillStyle='#3a4a58';g.font='9px "Share Tech Mono",monospace';g.textAlign='right';
g.fillText('COM1 '+RADIO.freq+' • RU',W*.976,panelTop+glaH+20);
drawGlassWeather(g,W,H,panelTop,frameDt);
const vg=g.createRadialGradient(W*.5,H*.55,H*.30,W*.5,H*.55,H*.95);
vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.42)');
g.fillStyle=vg;g.fillRect(0,0,W,H);
if(shk)g.restore();}


export function initCockpit(){
ckC=$('ck');cg2=ckC.getContext('2d');
resizeCK();
for(let i=0;i<26;i++)DUST.push({x:Math.random(),y:Math.random(),r:.6+Math.random()*1.8,a:.02+Math.random()*.05});
glassDropSpr=makeGlassDropSprite();
for(let i=0;i<120;i++){const d={runner:i%3===0};placeGlassDrop(d,true);GLASS_DROPS.push(d);}
}

export {resizeCK,drawCockpit};
