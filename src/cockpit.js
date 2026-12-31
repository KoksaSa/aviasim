import {$,clamp,V3,G,hdgDir} from './config.js';
import {S,panelShake} from './state.js';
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
   Only the four main displays stay live: PFD, ND and EICAS canvases are composited into their screen
   rectangles (the reference control wheel is masked out so it stays in front), and the DOM approach map
   sits over the right-hand systems display. Everything else on the panel is the static picture. */
const PANEL_IMG_W=1916,PANEL_IMG_H=536;
const PANEL_SILHOUETTE=[[0,195],[50,176],[100,158],[150,141],[200,126],[250,112],[300,98],[350,85],[400,72],[450,60],[470,54],[500,53],[1400,53],[1450,59],[1500,72],[1550,84],[1600,97],[1650,111],[1700,125],[1750,141],[1800,157],[1850,174],[1900,193],[1916,196]];
const PANEL_SCREENS={pfd:[241,251,206,235],nd:[489,251,206,235],eicas:[849,251,206,235],sys:[1455,251,208,235]};
/* Parts of the PFD/ND covered by the reference control wheel. Source-image coordinates. */
const MASK_PFD=[[331,379],[322,384],[314,387],[308,390],[304,394],[298,400],[293,408],[290,416],[288,424],[286,432],[284,444],[284,452],[282,460],[276,468],[266,476],[257,482],[253,486],[408,486],[404,480],[396,474],[387,468],[381,460],[380,452],[379,444],[378,434],[378,426],[376,418],[373,411],[368,404],[362,398],[354,391],[345,386],[338,382]];
const MASK_ND=[[476,320],[486,320],[488,350],[488,372],[491,384],[494,396],[496,410],[497,425],[497,442],[496,455],[494,466],[491,477],[489,486],[476,486]];
let panelImg=null,panelReady=false;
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
if(panelReady)g.drawImage(panelImg,0,p.py,W,PANEL_IMG_H*p.sy);
else{g.fillStyle='#10151b';g.fillRect(0,p.py,W,PANEL_IMG_H*p.sy);}
if(night>.02){g.fillStyle='rgba(6,10,20,'+(night*.34).toFixed(3)+')';g.fillRect(0,p.py,W,PANEL_IMG_H*p.sy);}
g.restore();
}
function drawLiveScreen(g,img,r,p,mask){
g.save();g.beginPath();g.roundRect(r.x,r.y,r.w,r.h,Math.max(1.5,r.w*.018));
if(mask){for(let i=0;i<mask.length;i++){const m=mask[i],x=m[0]*p.sx,y=p.py+m[1]*p.sy;if(i)g.lineTo(x,y);else g.moveTo(x,y);}g.closePath();}
g.clip('evenodd');
g.drawImage(img,r.x,r.y,r.w,r.h);
g.restore();
g.save();g.strokeStyle='rgba(0,0,0,.55)';g.lineWidth=Math.max(1,r.w*.008);g.beginPath();g.roundRect(r.x+.5,r.y+.5,r.w-1,r.h-1,Math.max(1.5,r.w*.018));g.stroke();g.restore();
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
/* Reference panel picture with a subtle night tint, then the live instrument displays on top. */
drawPanelImage(g,W,H,p,night);
const pfdR=panelRect('pfd',p),ndR=panelRect('nd',p),eiR=panelRect('eicas',p),sysR=panelRect('sys',p);
drawLiveScreen(g,pfdC,pfdR,p,MASK_PFD);
drawLiveScreen(g,ndC,ndR,p,MASK_ND);
drawLiveScreen(g,eiC,eiR,p,null);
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
for(let i=0;i<26;i++)DUST.push({x:Math.random(),y:Math.random(),r:.6+Math.random()*1.8,a:.02+Math.random()*.05});
glassDropSpr=makeGlassDropSprite();
for(let i=0;i<120;i++){const d={runner:i%3===0};placeGlassDrop(d,true);GLASS_DROPS.push(d);}
}

export {resizeCK,drawCockpit};
