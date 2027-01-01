import {$,clamp,V3,G,hdgDir} from './config.js';
import {S,panelShake,spdBrkFaulted} from './state.js';
import {skyUni} from './render.js';
import {sndSwitch} from './comms.js';
import {eiC,ndC,pfdC} from './instruments.js';

let ckC,cg2;
let CW=0,CH=0,CDPR=1;
const DUST=[];
const SMUDGE=[{x:.22,y:.30,r:.13},{x:.74,y:.22,r:.10},{x:.44,y:.52,r:.09}];
const GLASS_DROPS=[];
const GLASS_TRAIL=[];
let glassDropSpr=null;
let glassSide=0,glassDown=1;
const _gR=V3(),_gU=V3(),_gF=V3(),_gW=V3();

function resizeCK(){CDPR=Math.min(devicePixelRatio,S.quality==='low'?1:S.quality==='medium'?1.25:2);CW=innerWidth;CH=innerHeight;
ckC.width=CW*CDPR;ckC.height=CH*CDPR;ckC.style.width=CW+'px';ckC.style.height=CH+'px';cg2.setTransform(CDPR,0,0,CDPR,0,0);GLASS_TRAIL.length=0;}
function rr(g,x,y,w,h,r){g.beginPath();g.roundRect(x,y,w,h,r);}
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

/* Reference cockpit panel (assets/cockpit-panel.jpg, 1916x536). It is drawn bottom-anchored across the
   full screen width, with a cut-out above the glareshield silhouette so the 3D view shows there.
   The four main displays stay live (PFD, ND, EICAS canvases and the DOM approach map over the right-hand
   systems display); the control wheel and thrust levers are transparent sprites animated over the picture. */
const PANEL_IMG_W=1916,PANEL_IMG_H=536;
const PANEL_SILHOUETTE=[[0,195],[50,176],[100,158],[150,141],[200,126],[250,112],[300,98],[350,85],[400,72],[450,60],[470,54],[500,53],[1400,53],[1450,59],[1500,72],[1550,84],[1600,97],[1650,111],[1700,125],[1750,141],[1800,157],[1850,174],[1900,193],[1916,196]];
const PANEL_SCREENS={pfd:[241,251,206,235],nd:[489,251,206,235],eicas:[849,251,206,235],sys:[1455,251,208,235]};
/* Control wheel: the reference picture had a static wheel, so the background behind it is cleaned and the
   wheel is drawn as two sprites: the horns/crossbar rotate about the hub and move with pitch, while the central
   column overlay stays upright in front (the wheel slides behind it). Inputs match the flight controls: keys,
   mouse/touch stick, phone gyro and joystick; on deck/trapped the wheel is neutral. Source-image coordinates. */
const YOKE_WHEEL={x:160,y:332,w:342,h:192},YOKE_COLUMN={x:284,y:381,w:88,h:143};
const YOKE_PIVOT_X=324,YOKE_PIVOT_Y=403;
let yokeWheelImg=null,yokeWheelReady=false,yokeColumnImg=null,yokeColumnReady=false,yokeRoll=0,yokePitch=0;
/* Thrust levers: the reference picture has the static handles removed; the pair is a transparent sprite moved
   by S.throttle. Source-image coordinates: at throttle 1 the sprite sits at the forward (TOGA) stop, and at idle
   it swings down and slightly wider toward the pilot, staying anchored at the pedestal slot. */
const LEVER_IMG={x:1254,y:246,w:114,h:172};
const LEVER_PIVOT_Y=416,LEVER_CX=1310.5,LEVER_SQUASH=.62,LEVER_WIDEN=.05;
const LEVER_HIT={x0:1250,x1:1372,y0:238,y1:424};
/* Speedbrake lever (left of pedestal, UP/ARM/EXTENDED detents) and flaps lever (right of pedestal,
   UP/15/30 detents). Their static pictures were inpainted out of the panel photo; these transparent
   sprites slide vertically along the gate with smooth S.spdBrkPos / S.flapLeverPos. */
const SB_SPR={x:1190,y:244,w:48,h:106},SB_DY=[0,40,72];
const FL_SPR={x:1382,y:286,w:42,h:74},FL_DY=[0,59,112];
const SB_HIT={x0:1186,x1:1246,y0:240,y1:428};
const FL_HIT={x0:1372,x1:1428,y0:282,y1:478};
const TOGA_BTN=[{x:1279,y:455},{x:1333,y:455}],TOGA_R=27;
const togaPress=[false,false];
let panelImg=null,panelReady=false,leverImg=null,leverReady=false;
let spdBrkImg=null,spdBrkReady=false,flapsImg=null,flapsReady=false;
function leverPose(){
const t=clamp(S.throttle||0,0,1);
return {ky:LEVER_SQUASH+(1-LEVER_SQUASH)*t,kx:1+LEVER_WIDEN*(1-t)};
}
function detentY(t,dy){t=clamp(t,0,2);return t<=1?dy[0]+(dy[1]-dy[0])*t:dy[1]+(dy[2]-dy[1])*(t-1);}
function drawLevers(g,p){
g.save();g.translate(0,p.py);g.scale(p.sx,p.sy);
if(spdBrkReady){
 const t=clamp(S.spdBrkPos??S.spdBrkLever??0,0,2);
 g.drawImage(spdBrkImg,SB_SPR.x,SB_SPR.y+detentY(t,SB_DY),SB_SPR.w,SB_SPR.h);
}
if(flapsReady){
 const t=clamp(S.flapLeverPos??S.flaps??0,0,2);
 g.drawImage(flapsImg,FL_SPR.x,FL_SPR.y+detentY(t,FL_DY),FL_SPR.w,FL_SPR.h);
}
/* TO/GA pushbuttons sit below the thrust levers; darken the pressed one (they carry no lamps). */
for(let i=0;i<2;i++)if(togaPress[i]){const b=TOGA_BTN[i];
 g.fillStyle='rgba(0,0,0,.38)';g.beginPath();g.arc(b.x,b.y,TOGA_R-6,0,7);g.fill();
 g.strokeStyle='rgba(190,210,225,.28)';g.lineWidth=1.4;g.beginPath();g.arc(b.x-1,b.y-1,TOGA_R-2,Math.PI*.9,Math.PI*1.8);g.stroke();}
g.restore();
if(!leverReady)return;
const {ky,kx}=leverPose();
g.save();
g.translate(p.sx*LEVER_CX,p.py+p.sy*LEVER_PIVOT_Y);
g.scale(p.sx*kx,p.sy*ky);
g.translate(-LEVER_CX,-LEVER_PIVOT_Y);
g.drawImage(leverImg,LEVER_IMG.x,LEVER_IMG.y,LEVER_IMG.w,LEVER_IMG.h);
g.restore();
}
/* Hit test in source-image coordinates. Returns the control under (x,y) for dragging/clicking. */
export function cockpitControlAt(x,y){
if(S.cam!=='cockpit'||CW<1||CH<1)return null;
const p=panelGeom(CW,CH),ix=x/p.sx,iy=(y-p.py)/p.sy;
for(let i=0;i<2;i++){const b=TOGA_BTN[i];if(Math.hypot(ix-b.x,iy-b.y)<=TOGA_R)return {id:'toga',index:i,ix,iy};}
const pose=leverPose(),top=LEVER_PIVOT_Y-(LEVER_PIVOT_Y-LEVER_IMG.y)*pose.ky-10;
if(ix>=LEVER_HIT.x0&&ix<=LEVER_HIT.x1&&iy>=top&&iy<=LEVER_HIT.y1)return {id:'throttle',ix,iy};
if(ix>=SB_HIT.x0&&ix<=SB_HIT.x1&&iy>=SB_HIT.y0&&iy<=SB_HIT.y1)return {id:'speedbrake',ix,iy};
if(ix>=FL_HIT.x0&&ix<=FL_HIT.x1&&iy>=FL_HIT.y0&&iy<=FL_HIT.y1)return {id:'flaps',ix,iy};
return null;
}
export function cockpitSourcePos(x,y){
if(S.cam!=='cockpit'||CW<1||CH<1)return null;
const p=panelGeom(CW,CH);return {ix:x/p.sx,iy:(y-p.py)/p.sy};
}
export function cockpitLeverHit(x,y){const h=cockpitControlAt(x,y);return !!h&&h.id==='throttle';}
export function setCockpitTogaPress(index,on){if(index>=0&&index<2)togaPress[index]=!!on;}
/* Cockpit annunciator lights. The reference picture has only painted lamps, so the landing-gear
   annunciator row is redrawn live (green = locked down, amber = in transit, dark = up) and a master
   annunciator panel is mounted on the blank plate between the ND and EICAS screens. */
const LAMP_PAL={
 green:{hi:'#d6ffe6',mid:'#38e085',lo:'#0b8a42',glow:'rgba(55,225,135,.95)',ink:'#04210f'},
 amber:{hi:'#fff2c8',mid:'#ffb52e',lo:'#bf6904',glow:'rgba(255,180,45,.95)',ink:'#2a1600'},
 red:{hi:'#ffd6da',mid:'#ff4b5c',lo:'#ad1022',glow:'rgba(255,70,90,.95)',ink:'#2a0307'},
 blue:{hi:'#dcf6ff',mid:'#4fcbff',lo:'#0b70b6',glow:'rgba(80,200,255,.95)',ink:'#04202e'}
};
export function annunciatorState(){
 const gp=clamp(S.gearPos||0,0,1),hp=clamp(S.hookPos||0,0,1);
 const gearDown=!!S.gear&&gp>=.9,gearUp=!S.gear&&gp<=.1,gearMoving=!gearDown&&!gearUp;
 const hookDown=!!S.hook&&hp>=.9,hookUp=!S.hook&&hp<=.1,hookMoving=!hookDown&&!hookUp;
 const flapMoving=Math.abs(clamp(S.flapPos||0,0,2)-(S.flaps||0))>.05;
 /* Flaps extended lamps: green at the reached detent; amber while the surfaces are still travelling. */
 const flaps=[null,S.flaps===1?(flapMoving?'amber':'green'):null,S.flaps===2?(flapMoving?'amber':'green'):null];
 const lever=S.spdBrkLever||0,fault=spdBrkFaulted();
 const armed=lever===1&&!fault,doNotArm=lever===1&&fault,extended=!!S.spdBrk;
 const ap=!S.ap?null:(S.apMode==='ARM'?'amber':'green');
 const warn=S.stall?'red':(S.overspeed?'amber':null);
 return {
  gear:{down:gearDown,moving:gearMoving,color:gearDown?'green':gearMoving?'amber':null},
  flaps,
  transit:flapMoving,
  speedbrake:{armed,doNotArm,extended},
  lamps:[
   {id:'at',label:'A/T',color:S.at?'green':null},
   {id:'ap',label:'АВТОПИЛОТ',color:ap},
   {id:'hook',label:'КРЮК',color:hookDown?'green':hookMoving?'amber':null},
   {id:'brake',label:'ТОРМОЗ',color:S.brakes?'green':null},
   {id:'antiIce',label:'ОБЛЕДЕН.',color:S.antiIce?'blue':null},
   {id:'engL',label:'ДВИГ Л',color:(S.engOut&1)?'red':null},
   {id:'engR',label:'ДВИГ ПР',color:(S.engOut&2)?'red':null},
   {id:'reverse',label:'РЕВЕРС',color:S.reverse?'amber':null},
   {id:'warn',label:'ВНИМАНИЕ',color:warn}
  ]
 };
}
function drawLamp(g,x,y,w,h,label,color,night,fs){
 const pal=color?LAMP_PAL[color]:null;
 g.save();
 g.beginPath();g.roundRect(x,y,w,h,2);g.fillStyle='#080b0f';g.fill();
 g.strokeStyle='#2d3741';g.lineWidth=.7;g.stroke();
 const ix=x+1.3,iy=y+1.3,iw=w-2.6,ih=h-2.6;
 g.beginPath();g.roundRect(ix,iy,iw,ih,1.5);
 if(pal){
  g.save();g.shadowColor=pal.glow;g.shadowBlur=4+night*7;
  const gr=g.createLinearGradient(0,iy,0,iy+ih);
  gr.addColorStop(0,pal.hi);gr.addColorStop(.48,pal.mid);gr.addColorStop(1,pal.lo);
  g.fillStyle=gr;g.fill();g.fill();
  g.restore();
  const gl=g.createLinearGradient(0,iy,0,iy+ih*.5);
  gl.addColorStop(0,'rgba(255,255,255,.40)');gl.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=gl;g.beginPath();g.roundRect(ix+1,iy+.6,iw-2,ih*.46,1.2);g.fill();
  g.fillStyle=pal.ink;
 }else{
  const gr=g.createLinearGradient(0,iy,0,iy+ih);
  gr.addColorStop(0,'#141b22');gr.addColorStop(1,'#090d11');
  g.fillStyle=gr;g.fill();
  g.strokeStyle='rgba(130,150,168,.16)';g.lineWidth=.5;g.stroke();
  g.fillStyle='#6c7c89';
 }
 /* Shrink long captions so every label stays inside its lens. */
 let f=fs;g.font='bold '+f+'px "Share Tech Mono",monospace';
 const maxW=w-4.5;
 while(f>5.2&&g.measureText(label).width>maxW){f-=.35;g.font='bold '+f+'px "Share Tech Mono",monospace';}
 g.textAlign='center';g.textBaseline='middle';
 g.fillText(label,x+w/2,y+h/2+.4);
 g.restore();
}
function drawAnnunciators(g,p,night){
 const st=annunciatorState();
 g.save();g.translate(0,p.py);g.scale(p.sx,p.sy);
 /* landing-gear annunciator row over the painted lamps */
 {const gx=1085,gy=256,gw=96,gh=34;
  g.save();g.beginPath();g.roundRect(gx,gy,gw,gh,2.2);
  const bg=g.createLinearGradient(0,gy,0,gy+gh);bg.addColorStop(0,'#20272e');bg.addColorStop(1,'#12181d');
  g.fillStyle=bg;g.fill();g.strokeStyle='#3a444e';g.lineWidth=.8;g.stroke();
  const labels=['НОС','ЛЕВ','ПР'],lw=(gw-6-4)/3;
  for(let i=0;i<3;i++)drawLamp(g,gx+2+i*(lw+2),gy+3,lw,gh-6,labels[i],st.gear.color,night,8);
  g.restore();}
 /* Master annunciator panel on the plate between ND and EICAS: dedicated speedbrake lights,
    LE flaps transit, green flap position lamps, then the remaining system lamps. */
 {const x0=696,y0=320,w=150,h=192,px=x0+4,py=y0+4,pw=w-8,ph=h-8;
  g.save();g.beginPath();g.roundRect(x0,y0,w,h,4);
  let gr=g.createLinearGradient(x0,y0,x0,y0+h);
  gr.addColorStop(0,'#252d36');gr.addColorStop(.5,'#1a2128');gr.addColorStop(1,'#12181e');
  g.fillStyle=gr;g.fill();g.strokeStyle='#3e4954';g.lineWidth=1;g.stroke();
  for(const [sx,sy] of [[x0+2.4,y0+2.4],[x0+w-2.4,y0+2.4],[x0+2.4,y0+h-2.4],[x0+w-2.4,y0+h-2.4]]){
   g.beginPath();g.arc(sx,sy,.9,0,7);g.fillStyle='#0a0e13';g.fill();g.strokeStyle='#46525e';g.lineWidth=.5;g.stroke();}
  g.beginPath();g.roundRect(px,py,pw,ph,2.5);
  gr=g.createLinearGradient(0,py,0,py+ph);
  gr.addColorStop(0,'#0b1117');gr.addColorStop(1,'#070a0e');
  g.fillStyle=gr;g.fill();g.strokeStyle='#2b3640';g.lineWidth=.7;g.stroke();
  g.save();g.beginPath();g.roundRect(px,py,pw,ph,2.5);g.clip();
  gr=g.createLinearGradient(px,py,px+pw,py+ph*.6);
  gr.addColorStop(0,'rgba(150,190,220,.08)');gr.addColorStop(.45,'rgba(150,190,220,0)');
  g.fillStyle=gr;g.fillRect(px,py,pw,ph);g.restore();
  g.font='bold 8px "Share Tech Mono",monospace';g.textAlign='center';g.textBaseline='middle';
  g.fillStyle='#8ea3b5';g.fillText('ANNUNCIATOR',x0+w/2,py+8);
  const sb=st.speedbrake;
  const rows=[
   {id:'sbArmed',label:'SPEEDBRAKE ARMED',color:sb.armed?'green':null},
   {id:'sbDoNotArm',label:'SPEEDBRAKE DO NOT ARM',color:sb.doNotArm?'amber':null},
   {id:'sbExtended',label:'SPEEDBRAKES EXTENDED',color:sb.extended?'amber':null},
   {id:'leTransit',label:'LE FLAPS TRANSIT',color:st.transit?'amber':null}
  ];
  let y=py+15;const rh=16.5,rgap=2;
  for(const L of rows){drawLamp(g,px+2,y,pw-4,rh,L.label,L.color,night,9.5);y+=rh+rgap;}
  y+=1;
  const fgap=2,fw=(pw-4-fgap*2)/3,fl=['FLAP UP','FLAP 15','FLAP 30'];
  for(let i=0;i<3;i++)drawLamp(g,px+2+i*(fw+fgap),y,fw,17,fl[i],st.flaps[i],night,8.2);
  y+=17+4;
  const gpad=2,ggap=2,cw=(pw-gpad*2-ggap)/2,rowsN=Math.ceil(st.lamps.length/2);
  const avail=py+ph-2-y,ch=(avail-ggap*(rowsN-1))/rowsN;
  for(let i=0;i<st.lamps.length;i++){
   const L=st.lamps[i],col=i%2,row=(i/2)|0;
   drawLamp(g,px+gpad+col*(cw+ggap),y+row*(ch+ggap),cw,ch,L.label,L.color,night,7.8);
  }
  g.restore();}
 g.restore();
}
function updateYoke(dt){
const grounded=S.onDeck||S.trapped;
const rollIn=grounded?0:clamp(((S.keys['KeyA']||S.keys['ArrowLeft'])?-1:0)+((S.keys['KeyD']||S.keys['ArrowRight'])?1:0)+S.stick.x+S.phone.roll+S.joy.roll,-1,1);
const pitchIn=grounded?0:clamp(((S.keys['KeyW']||S.keys['ArrowUp'])?1:0)+((S.keys['KeyS']||S.keys['ArrowDown'])?-1:0)+S.stick.y+S.phone.pitch+S.joy.pitch,-1,1);
const follow=1-Math.exp(-7*Math.min(dt||1/60,.1));
if(grounded){yokeRoll=0;yokePitch=0;}else{yokeRoll+=(rollIn-yokeRoll)*follow;yokePitch+=(pitchIn-yokePitch)*follow;}
}
function drawYoke(g,H,p,night,dt){
updateYoke(dt);
if(!yokeWheelReady&&!yokeColumnReady)return;
const dy=yokePitch*H*.014;
g.save();
g.translate(0,p.py);g.scale(p.sx,p.sy);
if(night>.02)g.filter='brightness('+(1-night*.30).toFixed(3)+')';
if(yokeWheelReady){g.save();g.translate(0,dy/p.sy);g.translate(YOKE_PIVOT_X,YOKE_PIVOT_Y);g.rotate(yokeRoll*.5);g.translate(-YOKE_PIVOT_X,-YOKE_PIVOT_Y);g.drawImage(yokeWheelImg,YOKE_WHEEL.x,YOKE_WHEEL.y,YOKE_WHEEL.w,YOKE_WHEEL.h);g.restore();}
if(yokeColumnReady)g.drawImage(yokeColumnImg,YOKE_COLUMN.x,YOKE_COLUMN.y,YOKE_COLUMN.w,YOKE_COLUMN.h);
g.restore();
}
function panelGeom(W,H){
const sx=W/PANEL_IMG_W,sy=Math.min(sx,.80*H/PANEL_IMG_H);
return {sx,sy,py:H-PANEL_IMG_H*sy};
}
function panelPath(g,p,W,H){
g.beginPath();g.moveTo(PANEL_SILHOUETTE[0][0]*p.sx,p.py+PANEL_SILHOUETTE[0][1]*p.sy);
for(let i=1;i<PANEL_SILHOUETTE.length;i++)g.lineTo(PANEL_SILHOUETTE[i][0]*p.sx,p.py+PANEL_SILHOUETTE[i][1]*p.sy);
g.lineTo(W,H);g.lineTo(0,H);g.closePath();
}
function panelRect(name,p){
const s=PANEL_SCREENS[name];return {x:s[0]*p.sx,y:p.py+s[1]*p.sy,w:s[2]*p.sx,h:s[3]*p.sy};
}
function drawPanelImage(g,W,H,p,night){
g.save();panelPath(g,p,W,H);g.clip();
if(panelReady){g.drawImage(panelImg,0,p.py,W,PANEL_IMG_H*p.sy);drawLevers(g,p);}
else{g.fillStyle='#10151b';g.fillRect(0,p.py,W,PANEL_IMG_H*p.sy);}
if(night>.02){g.fillStyle='rgba(6,10,20,'+(night*.34).toFixed(3)+')';g.fillRect(0,p.py,W,PANEL_IMG_H*p.sy);}
g.restore();
}
function drawLiveScreen(g,img,r){
g.save();g.beginPath();g.roundRect(r.x,r.y,r.w,r.h,Math.max(1.5,r.w*.018));
g.clip();
g.drawImage(img,r.x,r.y,r.w,r.h);
g.restore();
g.save();g.strokeStyle='rgba(0,0,0,.55)';g.lineWidth=Math.max(1,r.w*.008);g.beginPath();g.roundRect(r.x+.5,r.y+.5,r.w-1,r.h-1,Math.max(1.5,r.w*.018));g.stroke();g.restore();
}
/* Upper cockpit structure: windshield pillars (left, right) and the central overhead post with its
   small standby heading display, as in a classic airliner cockpit. Drawn over the glass/weather but
   behind the glareshield panel picture, so the lower ends vanish behind the panel silhouette.
   No wipers are added here: wiper blades remain the separate weather option (S.wipers). */
function canopyMix(a,b,t){return a+(b-a)*t;}
function silhouetteYAt(ix){
 const S0=PANEL_SILHOUETTE;
 if(ix<=S0[0][0])return S0[0][1];
 for(let i=1;i<S0.length;i++){if(ix<=S0[i][0]){const a=S0[i-1],b=S0[i];return a[1]+(b[1]-a[1])*(ix-a[0])/((b[0]-a[0])||1);}}
 return S0[S0.length-1][1];
}
function drawCanopyPost(g,W,p,def,night,sc){
 const yTop=-4;
 const tl={x:def.top[0]*W,y:yTop},tr={x:def.top[1]*W,y:yTop};
 const bl={x:def.bottom[0]*W},br={x:def.bottom[1]*W};
 const srcMid=(def.top[0]+def.top[1]+def.bottom[0]+def.bottom[1])/4*1916;
 const silY=silhouetteYAt(srcMid);
 const visY=p.py+silY*p.sy;
 const bottomY=p.py+(silY+88)*p.sy;
 bl.y=bottomY;br.y=bottomY;
 const dk=(r,g,b,a)=>{const k=1-night*.58;return 'rgba('+Math.round(r*k)+','+Math.round(g*k+night*5)+','+Math.round(b*k+night*11)+','+(a===undefined?1:a)+')';};
 const edgeY=y=>{const k=(y-yTop)/(bottomY-yTop);return {y,l:canopyMix(tl.x,bl.x,k),r:canopyMix(tr.x,br.x,k)};};
 const path=()=>{g.beginPath();g.moveTo(tl.x,tl.y);g.lineTo(tr.x,tr.y);g.lineTo(br.x,br.y);g.lineTo(bl.x,bl.y);g.closePath();};
 const band=(y0,y1,t0,t1)=>{const a=edgeY(y0),b=edgeY(y1);g.beginPath();
  g.moveTo(canopyMix(a.l,a.r,t0),a.y);g.lineTo(canopyMix(a.l,a.r,t1),a.y);
  g.lineTo(canopyMix(b.l,b.r,t1),b.y);g.lineTo(canopyMix(b.l,b.r,t0),b.y);g.closePath();};
 const eG=edgeY(visY*.58);
 const grad=g.createLinearGradient(eG.l,0,eG.r,0);
 grad.addColorStop(0,dk(5,8,11,.94));
 grad.addColorStop(.07,dk(22,26,30));
 grad.addColorStop(.22,dk(55,60,64));
 grad.addColorStop(.43,dk(86,89,88));
 grad.addColorStop(.58,dk(113,111,105));
 grad.addColorStop(.66,dk(136,128,116));
 grad.addColorStop(.76,dk(80,82,82));
 grad.addColorStop(.91,dk(28,33,38));
 grad.addColorStop(1,dk(5,8,11,.96));
 g.save();
 g.shadowColor='rgba(0,0,0,'+(.55-night*.12).toFixed(2)+')';g.shadowBlur=16*sc;g.shadowOffsetX=4*sc;g.shadowOffsetY=3*sc;
 path();g.fillStyle=grad;g.fill();
 g.restore();
 /* Recessed face channel, beveled edges and a soft warm ridge highlight. */
 g.save();path();g.clip();
 band(yTop,visY+40,def.channel[0],def.channel[1]);g.fillStyle='rgba(4,7,10,.34)';g.fill();
 band(yTop,visY+40,def.channel[0],def.channel[0]+.055);g.fillStyle='rgba(3,6,9,.42)';g.fill();
 band(yTop,visY+40,def.channel[1]-.04,def.channel[1]);g.fillStyle=dk(172,180,180,.20);g.fill();
 band(yTop,visY+40,.62,.70);g.fillStyle=dk(214,190,158,.20);g.fill();
 band(yTop,visY+40,0,.05);g.fillStyle='rgba(0,3,6,.56)';g.fill();
 band(yTop,visY+40,.95,1);g.fillStyle='rgba(0,3,6,.55)';g.fill();
 for(const t of def.seams){
  const y=visY*t,e=edgeY(y);
  g.strokeStyle=dk(0,0,0,.50);g.lineWidth=1.25*sc;g.beginPath();g.moveTo(e.l+1,e.y);g.lineTo(e.r-1,e.y);g.stroke();
  g.strokeStyle=dk(192,184,170,.24);g.lineWidth=.7*sc;g.beginPath();g.moveTo(e.l+1.5,e.y+1.3*sc);g.lineTo(e.r-1.5,e.y+1.3*sc);g.stroke();
 }
 /* Rivets/screws along the edges between seams. */
 const rivets=[.10,.27,.45,.65,.84];
 for(const f of rivets)for(const t of [def.channel[0]-.09,def.channel[1]+.09]){
  if(t<.04||t>.96)continue;const e=edgeY(visY*f),x=canopyMix(e.l,e.r,t),y=e.y+5*sc;
  g.fillStyle=dk(9,12,15,.75);g.beginPath();g.arc(x,y,1.5*sc,0,7);g.fill();
  g.strokeStyle=dk(175,170,160,.30);g.lineWidth=.6*sc;g.beginPath();g.arc(x-.3*sc,y-.3*sc,1.3*sc,Math.PI*.9,Math.PI*1.8);g.stroke();
 }
 /* Latch lever (speedbrake/flap style) on the left post and hinge slots on the others. */
 if(def.latch){
  const [f0,f1,t0,t1]=def.latch;
  band(visY*f0,visY*f1,t0,t1);g.fillStyle=dk(13,17,20,.96);g.fill();
  g.strokeStyle=dk(170,165,152,.42);g.lineWidth=.9*sc;g.stroke();
  const my=visY*(f0+f1)*.5,e2=edgeY(my),mx=canopyMix(e2.l,e2.r,(t0+t1)*.5);
  g.fillStyle=dk(95,96,90,.85);g.beginPath();g.arc(mx,e2.y,2.4*sc,0,7);g.fill();
  g.fillStyle=dk(12,15,18,.9);g.beginPath();g.arc(mx,e2.y,1.1*sc,0,7);g.fill();
 }else{
  band(visY*.47,visY*.55,.34,.62);g.fillStyle=dk(11,15,18,.88);g.fill();
  g.strokeStyle=dk(150,145,132,.32);g.lineWidth=.8*sc;g.stroke();
  const mi=canopyMix(visY*.47,visY*.55,.5)*0;
  const mx=edgeY((visY*.47+visY*.55)*.5);
  g.fillStyle=dk(88,90,86,.72);g.beginPath();g.arc(canopyMix(mx.l,mx.r,.48),mx.y,1.9*sc,0,7);g.fill();
 }
 g.restore();
 /* Edge strokes: dark outer rim, cool inner highlight and warm sunlit lip. */
 path();g.strokeStyle=dk(3,6,9,.90);g.lineWidth=1.5*sc;g.stroke();
 g.beginPath();g.moveTo(tr.x,tr.y);g.lineTo(br.x,br.y);
 g.strokeStyle=dk(218,188,150,.72*(def.light??.8));g.lineWidth=1.6*sc;g.stroke();
 g.beginPath();g.moveTo(tl.x+2.2*sc,tl.y);g.lineTo(bl.x+2.2*sc,bl.y);
 g.strokeStyle=dk(164,190,208,.30);g.lineWidth=1.0*sc;g.stroke();
 /* Base collar blending the post into the glareshield. */
 const cy0=visY-24*sc,cy1=visY+26*sc,e0=edgeY(cy0),e1=edgeY(cy1),pad0=(e0.r-e0.l)*.09,pad1=(e1.r-e1.l)*.18;
 g.beginPath();g.moveTo(e0.l-pad0,cy0);g.lineTo(e0.r+pad0,cy0);g.lineTo(e1.r+pad1,cy1);g.lineTo(e1.l-pad1,cy1);g.closePath();
 const cgr=g.createLinearGradient(e0.l-pad0,0,e0.r+pad0,0);
 cgr.addColorStop(0,dk(7,10,13,.96));cgr.addColorStop(.45,dk(66,70,72,.96));cgr.addColorStop(.72,dk(122,118,108,.94));cgr.addColorStop(1,dk(18,22,26,.96));
 g.fillStyle=cgr;g.fill();g.strokeStyle=dk(0,0,0,.65);g.lineWidth=1*sc;g.stroke();
 g.beginPath();g.moveTo(e0.l-pad0+2*sc,cy0+1.8*sc);g.lineTo(e0.r+pad0-2*sc,cy0+1.8*sc);
 g.strokeStyle=dk(200,190,174,.35);g.lineWidth=.8*sc;g.stroke();
}
function drawCanopyBox(g,W,p,night,sc){
 const panelTop=p.py+53*p.sy;
 const bw=Math.min(W*.084,panelTop*.62),bh=bw*.78;
 const x=.622*W,y=panelTop*.145;
 const dk=(r,g,b,a)=>{const k=1-night*.52;return 'rgba('+Math.round(r*k)+','+Math.round(g*k+night*8)+','+Math.round(b*k+night*14)+','+(a===undefined?1:a)+')';};
 /* Bracket tying the overhead unit to the central post. */
 g.beginPath();g.moveTo(.618*W,y+bh*.20);g.lineTo(x+bw*.55,y+bh*.12);g.lineTo(x+bw*.55,y+bh*.76);g.lineTo(.605*W,y+bh*.64);g.closePath();
 g.fillStyle=dk(15,19,22,.96);g.fill();g.strokeStyle=dk(0,0,0,.6);g.lineWidth=1*sc;g.stroke();
 g.save();
 g.shadowColor='rgba(0,0,0,.5)';g.shadowBlur=12*sc;g.shadowOffsetX=3*sc;g.shadowOffsetY=4*sc;
 rr(g,x,y,bw,bh,bw*.075);
 let gr=g.createLinearGradient(0,y,0,y+bh);
 gr.addColorStop(0,dk(60,63,64));gr.addColorStop(.12,dk(37,40,42));gr.addColorStop(.58,dk(22,25,28));gr.addColorStop(1,dk(9,12,15));
 g.fillStyle=gr;g.fill();
 g.restore();
 rr(g,x,y,bw,bh,bw*.075);
 gr=g.createLinearGradient(x,0,x+bw,0);
 gr.addColorStop(0,dk(160,182,200,.10));gr.addColorStop(.6,dk(0,0,0,0));gr.addColorStop(1,dk(214,174,132,.18));
 g.fillStyle=gr;g.fill();
 g.strokeStyle=dk(150,152,148,.38);g.lineWidth=1.1*sc;g.stroke();
 /* Recessed face plate and standby heading screen. */
 const px=x+bw*.095,py=y+bh*.13,pw=bw*.81,ph=bh*.68;
 rr(g,px,py,pw,ph,bw*.045);g.fillStyle='#050809';g.fill();
 g.strokeStyle='rgba(0,0,0,.8)';g.lineWidth=1.4*sc;g.stroke();
 const gpw=pw-4*sc,gph=ph-4*sc,gx=px+2*sc,gy=py+2*sc;
 rr(g,gx,gy,gpw,gph,bw*.028);
 const sgr=g.createLinearGradient(0,gy,0,gy+gph);
 sgr.addColorStop(0,'#0d1718');sgr.addColorStop(.5,'#071011');sgr.addColorStop(1,'#040809');
 g.fillStyle=sgr;g.fill();
 g.strokeStyle='rgba(95,125,120,.28)';g.lineWidth=.7*sc;g.stroke();
 /* Heading readout (magenta/white LED digits like a standby compass). */
 const q=S.quat;let hdg=0;
 if(q){const fx=-2*(q.x*q.z+q.w*q.y),fz=2*(q.x*q.x+q.y*q.y)-1;hdg=Math.round(((Math.atan2(fx,-fz)*180/Math.PI)+360)%360)%360;}
 const hd=String(hdg).padStart(3,'0');
 g.save();g.beginPath();rr(g,gx,gy,gpw,gph,bw*.028);g.clip();
 g.fillStyle='rgba(160,210,180,.55)';g.font='bold '+Math.max(5,bh*.105)+'px "Share Tech Mono",monospace';g.textAlign='left';g.textBaseline='top';
 g.fillText('HDG',gx+gpw*.11,gy+gph*.10);
 g.textAlign='right';g.fillText('STBY',gx+gpw*.89,gy+gph*.10);
 g.shadowColor='rgba(220,248,225,.85)';g.shadowBlur=5*sc;
 g.fillStyle='#e2efe4';g.font='bold '+Math.max(8,bh*.34)+'px "Share Tech Mono",monospace';g.textAlign='center';g.textBaseline='middle';
 g.fillText(hd,gx+gpw*.45,gy+gph*.57);
 g.fillStyle='#a9d4b8';g.font='bold '+Math.max(6,bh*.14)+'px "Share Tech Mono",monospace';g.textAlign='right';
 g.fillText('°',gx+gpw*.82,gy+gph*.48);
 g.shadowBlur=0;
 g.fillStyle='rgba(255,190,90,.85)';g.beginPath();g.arc(gx+gpw*.86,gy+gph*.72,1.3*sc,0,7);g.fill();
 g.fillStyle='rgba(130,170,150,.32)';g.beginPath();g.moveTo(gx+gpw*.1,gy+gph*.86);g.lineTo(gx+gpw*.7,gy);g.lineTo(gx+gpw*.86,gy);g.lineTo(gx+gpw*.18,gy+gph*.86);g.closePath();g.fill();
 g.restore();
 /* Small bezel screws. */
 for(const [sx,sy] of [[x+bw*.055,y+bh*.16],[x+bw*.945,y+bh*.16],[x+bw*.055,y+bh*.86],[x+bw*.945,y+bh*.86]]){
  g.fillStyle=dk(12,15,17,.9);g.beginPath();g.arc(sx,sy,1.6*sc,0,7);g.fill();
  g.strokeStyle='rgba(190,185,170,.32)';g.lineWidth=.7*sc;g.beginPath();g.arc(sx-.3*sc,sy-.3*sc,1.4*sc,Math.PI*.9,Math.PI*1.8);g.stroke();
 }
}
function drawCanopyFrame(g,W,H,p,night){
 const sc=clamp(Math.min(W,H)/900,.55,1.45);
 const posts=[
  {top:[.226,.271],bottom:[.284,.328],channel:[.25,.60],seams:[.15,.35,.56,.76,.92],latch:[.49,.62,.31,.64],light:.95},
  {top:[.595,.637],bottom:[.566,.608],channel:[.34,.60],seams:[.18,.40,.63,.84,.95],latch:null,light:.88},
  {top:[.925,1.015],bottom:[.884,.946],channel:[.30,.58],seams:[.22,.48,.72,.90],latch:null,light:.55}
 ];
 for(const def of posts)drawCanopyPost(g,W,p,def,night,sc);
 drawCanopyBox(g,W,p,night,sc);
}
function drawCockpit(frameDt=1/60){
const g=cg2,W=CW,H=CH;if(W<1||H<1)return;g.clearRect(0,0,W,H);
const shk=panelShake();
if(shk){const ps=clamp(Math.min(W,H)/900,.65,1.5);g.save();g.translate(W*.5+shk.x*ps,H*.5+shk.y*ps);g.rotate(shk.r);g.scale(1.01,1.01);g.translate(-W*.5,-H*.5);}
const touch=document.body.classList.contains('touch');
const p=panelGeom(W,H);
const panelTop=p.py+53*p.sy; /* glareshield crest in the screen centre */
const glassBottom=Math.min(H,p.py+(touch?185:190)*p.sy); /* glass ends at the windscreen side sills */
const night=skyUni.uNight.value;
g.save();g.globalAlpha=.05;g.fillStyle='#bfe8ff';
g.beginPath();g.moveTo(W*.16,0);g.lineTo(W*.32,0);g.lineTo(W*.06,glassBottom);g.lineTo(W*.0,glassBottom);g.closePath();g.fill();
g.beginPath();g.moveTo(W*.70,0);g.lineTo(W*.79,0);g.lineTo(W*.56,glassBottom);g.lineTo(W*.50,glassBottom);g.closePath();g.fill();g.restore();
g.save();g.beginPath();g.rect(0,0,W,glassBottom);g.clip();
SMUDGE.forEach(s=>{const gr=g.createRadialGradient(W*s.x,H*s.y,2,W*s.x,H*s.y,W*s.r);
gr.addColorStop(0,'rgba(255,240,220,.035)');gr.addColorStop(1,'rgba(255,240,220,0)');
g.fillStyle=gr;g.beginPath();g.arc(W*s.x,H*s.y,W*s.r,0,7);g.fill();});
DUST.forEach(d=>{g.fillStyle='rgba(255,246,232,'+(d.a*(1-night*.6))+')';
g.beginPath();g.arc(W*d.x,glassBottom*d.y,d.r,0,7);g.fill();});
drawGlassFog(g,W,glassBottom);
g.restore();
g.save();g.globalAlpha=.09*(1-night);
const warm=g.createLinearGradient(0,0,0,glassBottom);warm.addColorStop(0,'rgba(255,190,130,.5)');warm.addColorStop(1,'rgba(255,190,130,0)');
g.fillStyle=warm;g.fillRect(0,0,W,glassBottom);g.restore();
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
/* Rain, snow and wipers live on the windscreen; the panel is drawn over them below its silhouette. */
drawGlassWeather(g,W,H,glassBottom,frameDt);
/* Canopy pillars and central overhead post frame the windscreen; the panel picture covers their feet. */
drawCanopyFrame(g,W,H,p,night);
/* Reference panel picture with a subtle night tint, then the live instrument displays on top. */
drawPanelImage(g,W,H,p,night);
const pfdR=panelRect('pfd',p),ndR=panelRect('nd',p),eiR=panelRect('eicas',p),sysR=panelRect('sys',p);
drawLiveScreen(g,pfdC,pfdR);
drawLiveScreen(g,ndC,ndR);
drawLiveScreen(g,eiC,eiR);
drawAnnunciators(g,p,night);
drawYoke(g,H,p,night,frameDt);
/* the approach map is a DOM block: place it over the right-hand systems display (see styles.css) */
const bs=document.body.style;[['--map-x',sysR.x],['--map-y',sysR.y],['--map-w',sysR.w],['--map-h',sysR.h]].forEach(([k,v])=>{const px=Math.round(v*100)/100+'px';if(bs.getPropertyValue(k)!==px)bs.setProperty(k,px);});
/* enlarged PFD on demand (key I) */
if(pfdZoom){const z=Math.min(H*.46,W*.28),zx=W*.135,zy=Math.max(6,panelTop-z-12);g.fillStyle='#04060a';rr(g,zx-6,zy-6,z+12,z+12,7);g.fill();g.strokeStyle='#39424c';g.lineWidth=1.6;rr(g,zx-6,zy-6,z+12,z+12,7);g.stroke();g.drawImage(pfdC,zx,zy,z,z);}
const vg=g.createRadialGradient(W*.5,H*.55,H*.30,W*.5,H*.55,H*.95);
vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.42)');
g.fillStyle=vg;g.fillRect(0,0,W,H);
if(shk)g.restore();}


export function initCockpit(){
ckC=$('ck');cg2=ckC.getContext('2d');
resizeCK();
panelImg=new Image();panelImg.decoding='async';panelImg.onload=()=>{panelReady=true;};panelImg.src='assets/cockpit-panel.jpg';
leverImg=new Image();leverImg.decoding='async';leverImg.onload=()=>{leverReady=true;};leverImg.src='assets/cockpit-levers.png';
 spdBrkImg=new Image();spdBrkImg.decoding='async';spdBrkImg.onload=()=>{spdBrkReady=true;};spdBrkImg.src='assets/cockpit-speedbrake.png';
 flapsImg=new Image();flapsImg.decoding='async';flapsImg.onload=()=>{flapsReady=true;};flapsImg.src='assets/cockpit-flaps.png';
yokeWheelImg=new Image();yokeWheelImg.decoding='async';yokeWheelImg.onload=()=>{yokeWheelReady=true;};yokeWheelImg.src='assets/cockpit-yoke-wheel.png';
yokeColumnImg=new Image();yokeColumnImg.decoding='async';yokeColumnImg.onload=()=>{yokeColumnReady=true;};yokeColumnImg.src='assets/cockpit-yoke-column.png';
for(let i=0;i<26;i++)DUST.push({x:Math.random(),y:Math.random(),r:.6+Math.random()*1.8,a:.02+Math.random()*.05});
glassDropSpr=makeGlassDropSprite();
for(let i=0;i<120;i++){const d={runner:i%3===0};placeGlassDrop(d,true);GLASS_DROPS.push(d);}
}

export {resizeCK,drawCockpit};
