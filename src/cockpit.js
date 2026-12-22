import {$,G,R2D,clamp} from './config.js';
import {GFX,S,isMountain} from './state.js';
import {course} from './carrier.js';
import {skyUni} from './render.js';
import {RADIO} from './comms.js';
import {eiC,mcpC,ndC,pfdC,stbC} from './instruments.js';
import {mbErr,mbLive} from './hud.js';

let ckC,cg2;
let CW=0,CH=0,CDPR=1;
const DUST=[];
const SMUDGE=[{x:.22,y:.30,r:.13},{x:.74,y:.22,r:.10},{x:.44,y:.52,r:.09}];
const GLASS_DROPS=[];
let yokeRoll=0,yokePitch=0;

function resizeCK(){CDPR=Math.min(devicePixelRatio,2);CW=innerWidth;CH=innerHeight;
ckC.width=CW*CDPR;ckC.height=CH*CDPR;ckC.style.width=CW+'px';ckC.style.height=CH+'px';cg2.setTransform(CDPR,0,0,CDPR,0,0);}
function rr(g,x,y,w,h,r){g.beginPath();g.roundRect(x,y,w,h,r);}
function screw(g,x,y){g.fillStyle='#2a3138';g.beginPath();g.arc(x,y,3,0,7);g.fill();g.strokeStyle='#0a0d11';g.lineWidth=1;g.beginPath();g.moveTo(x-2,y);g.lineTo(x+2,y);g.stroke();}
function drawGlassWeather(g,W,H,panelTop){
if(S.precip<.02)return;
g.save();g.beginPath();g.rect(0,0,W,panelTop);g.clip();
const snow=S.precipKind==='snow',count=Math.floor(GLASS_DROPS.length*S.precip);
let blades=[];
if(S.wipers){const swing=Math.sin(S.time*3.1)*.62;
blades=[{x:W*.27,a:-.28+swing},{x:W*.73,a:.28-swing}].map(b=>{const l=H*.46;return{...b,tx:b.x+Math.sin(b.a)*l,ty:panelTop-Math.cos(b.a)*l};});}
for(let i=0;i<count;i++){const d=GLASS_DROPS[i],x=d.x*W,y=(d.y*panelTop+S.time*d.v*(snow?.15:1))%panelTop;
let cleared=false;if(S.wipers)for(const b of blades){const dx=b.tx-b.x,dy=b.ty-panelTop,t=clamp(((x-b.x)*dx+(y-panelTop)*dy)/(dx*dx+dy*dy),0,1);
if(Math.hypot(x-b.x-t*dx,y-panelTop-t*dy)<15)cleared=true;}
if(cleared)continue;
g.strokeStyle=snow?'rgba(235,248,255,.55)':'rgba(190,225,245,'+(.12+S.precip*.22)+')';g.fillStyle=g.strokeStyle;g.lineWidth=d.r*.65;
if(snow){g.beginPath();g.arc(x,y,d.r,0,7);g.fill();}else{g.beginPath();g.moveTo(x,y);g.lineTo(x-S.vel.x*.018,y-8-d.r*4);g.stroke();g.beginPath();g.arc(x,y,d.r,0,7);g.fill();}}
if(S.wipers)for(const b of blades){g.strokeStyle='rgba(0,0,0,.38)';g.lineWidth=12;g.beginPath();g.moveTo(b.x,panelTop);g.lineTo(b.tx,b.ty);g.stroke();
g.strokeStyle='#111820';g.lineWidth=7;g.beginPath();g.moveTo(b.x,panelTop);g.lineTo(b.tx,b.ty);g.stroke();g.strokeStyle='#3c4752';g.lineWidth=1.5;g.stroke();}
g.restore();}
function drawCockpit(frameDt=1/60){
const g=cg2,W=CW,H=CH;g.clearRect(0,0,W,H);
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
g.restore();
g.save();g.globalAlpha=.09*(1-night);
const warm=g.createLinearGradient(0,0,0,panelTop);warm.addColorStop(0,'rgba(255,190,130,.5)');warm.addColorStop(1,'rgba(255,190,130,0)');
g.fillStyle=warm;g.fillRect(0,0,W,panelTop);g.restore();
if(S.hudOn){
/* Combiner glass is centred on the HUD boresight (screen centre), so the flight-path marker sits in the middle of it. */
const hs=clamp(Math.min(W,H)/800,.6,1.1),hw=196*hs,hh=58*hs,hx=W*.5-hw,hy=H*.5-hh;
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
if(!(S.wipers&&S.precip>=.02)){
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
const mw=W*.46,mh=H*.038;
g.drawImage(mcpC,W*.5-mw/2,panelTop+H*.006,mw,mh);
const ann=[['GEAR',S.gearPos>.9,'#3ddc84'],['HOOK',S.hookPos>.9,'#3ddc84'],['A/T',S.at,'#3ddc84'],['G-LIM',GFX.black>.12||GFX.red>.1,'#a06bff'],['STALL',S.stall,'#ff4757']];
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
const s=Math.min(H*.225,W*.16),sy=panelTop+glaH+H*.018;
const pfdX=W*.295-s/2,ndX=W*.295+s*.62,eiX=W*.295+s*1.72;
function bezel(x,y,w,h){g.fillStyle='#04060a';rr(g,x-6,y-6,w+12,h+12,7);g.fill();
g.strokeStyle='#39424c';g.lineWidth=1.6;rr(g,x-6,y-6,w+12,h+12,7);g.stroke();
g.strokeStyle='rgba(0,0,0,.8)';g.lineWidth=3;rr(g,x-2,y-2,w+4,h+4,4);g.stroke();}
bezel(pfdX,sy,s,s);g.drawImage(pfdC,pfdX,sy,s,s);
bezel(ndX,sy,s,s);g.drawImage(ndC,ndX,sy,s,s);
bezel(eiX,sy,s*.95,s*.72);g.drawImage(eiC,eiX,sy,s*.95,s*.72);
g.fillStyle='#6f97ad';g.font='10px Play';g.textAlign='center';
g.fillText('PFD',pfdX+s/2,sy+s+16);g.fillText('ND',ndX+s/2,sy+s+16);g.fillText('EICAS • G',eiX+s*.475,sy+s*.72+16);
const stS=s*.42;
bezel(pfdX-stS-16,sy,stS,stS);g.drawImage(stbC,pfdX-stS-16,sy,stS,stS);
const ax=pfdX-stS-16,ay=sy+stS+20;
g.fillStyle='#0a0e14';rr(g,ax,ay,stS,s*.32,5);g.fill();g.strokeStyle='#39424c';g.lineWidth=1.4;rr(g,ax,ay,stS,s*.32,5);g.stroke();
const aoaD=S.aoa*R2D;
g.strokeStyle='#8fb8cf';g.lineWidth=2;g.beginPath();g.moveTo(ax+stS*.30,ay+s*.05);g.lineTo(ax+stS*.30,ay+s*.26);g.stroke();
if(S.gear){
if(aoaD>8.8){g.fillStyle='#ffb347';g.beginPath();g.moveTo(ax+stS*.62,ay+s*.06);g.lineTo(ax+stS*.48,ay+s*.14);g.lineTo(ax+stS*.76,ay+s*.14);g.closePath();g.fill();}
else if(aoaD<7.2){g.fillStyle='#ffb347';g.beginPath();g.moveTo(ax+stS*.62,ay+s*.25);g.lineTo(ax+stS*.48,ay+s*.17);g.lineTo(ax+stS*.76,ay+s*.17);g.closePath();g.fill();}
else{g.strokeStyle='#3ddc84';g.lineWidth=3;g.beginPath();g.arc(ax+stS*.62,ay+s*.155,stS*.13,0,7);g.stroke();}}
g.fillStyle='#6f97ad';g.font='9px "Share Tech Mono",monospace';g.textAlign='center';g.fillText('AOA '+aoaD.toFixed(1),ax+stS/2,ay+s*.30);
const lvX=eiX+s*1.15;
g.fillStyle='#171c23';rr(g,lvX,sy,26,s*.70,5);g.fill();g.strokeStyle='#39424c';g.lineWidth=1.3;rr(g,lvX,sy,26,s*.70,5);g.stroke();
g.fillStyle='#8fb8cf';g.font='9px Play';g.textAlign='center';g.fillText('GEAR',lvX+13,sy+12);
const gy=sy+24+(S.gear?s*.28:0);
g.strokeStyle='#8fb8cf';g.lineWidth=3;g.beginPath();g.moveTo(lvX+13,sy+18);g.lineTo(lvX+13,gy);g.stroke();
g.fillStyle=S.gear?'#3ddc84':'#d8d8d8';g.beginPath();g.arc(lvX+13,gy,7,0,7);g.fill();
g.fillStyle='#8fb8cf';g.fillText('HOOK',lvX+13,sy+s*.70-12);
const hy=sy+s*.70-26-(S.hook?s*.16:0);
g.fillStyle=S.hook?'#3ddc84':'#d8d8d8';g.beginPath();g.arc(lvX+13,hy,6,0,7);g.fill();
/* IFLOLS на панели приборов */
const ifX=Math.min(lvX+42,W*.80-34),ifW=22,ifH=s*.70;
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
const agX=W*.565,agY=Math.max(H*.855,sy+s*.70+H*.012),agW=W*.215,agH=Math.max(48,Math.min(H*.13,H*.99-agY));
g.fillStyle='#10151b';rr(g,agX,agY,agW,agH,7);g.fill();g.strokeStyle='#39424c';g.lineWidth=1.4;g.stroke();
function miniGauge(x,label,value,min,max,unit,color){
const rad=Math.min(W*.028,H*.052,agH*.36),cy=agY+agH*.47;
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
const agGap=agW/3;miniGauge(agX+agGap*.52,'FUEL',S.fuel,0,4200,'KG',S.fuel<600?'#ff4757':'#3ddc84');
miniGauge(agX+agGap*1.5,'N1',S.n1,0,100,'%',S.n1>95?'#ffb347':'#5ec8ff');
miniGauge(agX+agGap*2.48,'V/S',S.vsSm*196.85,-2000,2000,'FPM','#3ddc84');
const tqX=W*.80,tqY=H*.855,tqW=W*.17,tqH=H*.14;
const tqFace=g.createLinearGradient(tqX,tqY,tqX,tqY+tqH);tqFace.addColorStop(0,'#202830');tqFace.addColorStop(.12,'#121820');tqFace.addColorStop(1,'#080c11');
g.fillStyle='#05070a';rr(g,tqX-3,tqY-3,tqW+6,tqH+6,9);g.fill();g.fillStyle=tqFace;rr(g,tqX,tqY,tqW,tqH,7);g.fill();
g.strokeStyle='#52606b';g.lineWidth=1.4;g.stroke();g.strokeStyle='rgba(170,200,215,.12)';g.beginPath();g.moveTo(tqX+8,tqY+2);g.lineTo(tqX+tqW-8,tqY+2);g.stroke();
g.fillStyle='#a8bac4';g.font='bold 9px "Share Tech Mono",monospace';g.textAlign='left';g.fillText('THRUST / ENGINE CONTROL',tqX+9,tqY+12);
g.fillStyle='#17222a';rr(g,tqX+8,tqY+20,tqW-16,tqH-27,4);g.fill();g.strokeStyle='#2d3b45';g.lineWidth=1;g.stroke();
for(let i=0;i<2;i++){const px=tqX+tqW*.34+i*tqW*.20,py=tqY+tqH*.91;
g.fillStyle='#8fa3ad';g.font='bold 8px "Share Tech Mono",monospace';g.textAlign='center';g.fillText('ENG '+(i+1),px,tqY+31);
g.strokeStyle='#5e6b73';g.lineWidth=1;for(let k=0;k<=4;k++){const yy=tqY+tqH*.83-k*tqH*.12;g.beginPath();g.moveTo(px-13,yy);g.lineTo(px-9,yy);g.stroke();}
g.save();g.translate(px,py);g.rotate(-.62+S.throttle*1.24);
const lever=g.createLinearGradient(-5,0,5,0);lever.addColorStop(0,'#10151a');lever.addColorStop(.35,'#9aa6ad');lever.addColorStop(.6,'#35414a');lever.addColorStop(1,'#090d11');
g.strokeStyle='#05070a';g.lineWidth=10;g.lineCap='round';g.beginPath();g.moveTo(0,0);g.lineTo(0,-tqH*.63);g.stroke();g.strokeStyle=lever;g.lineWidth=6;g.beginPath();g.moveTo(0,0);g.lineTo(0,-tqH*.63);g.stroke();
g.fillStyle='#070a0e';rr(g,-9,-tqH*.63-10,18,16,5);g.fill();g.fillStyle=lever;rr(g,-7,-tqH*.63-9,14,13,4);g.fill();g.strokeStyle='rgba(220,235,240,.42)';g.lineWidth=1;g.stroke();g.restore();}
const fx=tqX+tqW*.76,fy=tqY+tqH*.93;
g.save();g.translate(fx,fy);g.rotate(-.5+S.flapPos/2);
g.strokeStyle='#39424c';g.lineWidth=5;g.beginPath();g.moveTo(0,0);g.lineTo(0,-tqH*.56);g.stroke();
g.fillStyle='#19c8b4';rr(g,-6,-tqH*.56-8,12,11,3);g.fill();g.restore();
g.fillStyle='#a8bac4';g.font='bold 8px "Share Tech Mono",monospace';g.fillText('FLAP',fx,tqY+31);
const bx=tqX+tqW*.90,by=tqY+tqH*.93;
g.save();g.translate(bx,by);g.rotate(S.spdBrk?.5:-.35);
g.strokeStyle='#39424c';g.lineWidth=4;g.beginPath();g.moveTo(0,0);g.lineTo(0,-tqH*.44);g.stroke();
g.fillStyle=S.spdBrk?'#ffb347':'#8fb8cf';rr(g,-6,-tqH*.44-8,12,12,4);g.fill();g.restore();
g.fillStyle='#a8bac4';g.font='bold 8px "Share Tech Mono",monospace';g.fillText('SPD',bx,tqY+31);
const yx=W*.135,yy=H*.985;
const rollIn=clamp(((S.keys['KeyA']||S.keys['ArrowLeft'])?-1:0)+((S.keys['KeyD']||S.keys['ArrowRight'])?1:0)+S.stick.x,-1,1);
const pitchIn=clamp(((S.keys['KeyW']||S.keys['ArrowUp'])?1:0)+((S.keys['KeyS']||S.keys['ArrowDown'])?-1:0)+S.stick.y,-1,1);
const yokeFollow=1-Math.exp(-7*Math.min(frameDt,.1));
yokeRoll+=(rollIn-yokeRoll)*yokeFollow;yokePitch+=(pitchIn-yokePitch)*yokeFollow;
g.save();g.translate(yx,yy);g.rotate(yokeRoll*.42);g.translate(0,yokePitch*H*.012);
const stemW=Math.max(12,W*.012),stemTop=-H*.13,gripY=-H*.155,gripX=W*.052;
/* Pedestal and metal column */
const pedestal=g.createLinearGradient(-stemW,0,stemW,0);pedestal.addColorStop(0,'#080b10');pedestal.addColorStop(.28,'#58636e');pedestal.addColorStop(.52,'#202832');pedestal.addColorStop(.78,'#77838d');pedestal.addColorStop(1,'#0a0e14');
g.fillStyle=pedestal;rr(g,-stemW*.7,-H*.025,stemW*1.4,H*.035,5);g.fill();
g.strokeStyle='#080b10';g.lineWidth=stemW+5;g.lineCap='round';g.beginPath();g.moveTo(0,-H*.012);g.lineTo(0,stemTop);g.stroke();
g.strokeStyle=pedestal;g.lineWidth=stemW;g.beginPath();g.moveTo(0,-H*.012);g.lineTo(0,stemTop);g.stroke();
g.strokeStyle='rgba(210,230,240,.42)';g.lineWidth=1.5;g.beginPath();g.moveTo(-stemW*.22,-H*.02);g.lineTo(-stemW*.22,stemTop+4);g.stroke();
/* Sculpted yoke bar, curved grips, and padded hand rests */
const rim=g.createLinearGradient(0,gripY-H*.018,0,gripY+H*.027);rim.addColorStop(0,'#6d7780');rim.addColorStop(.2,'#262e37');rim.addColorStop(.55,'#11171e');rim.addColorStop(.82,'#343c45');rim.addColorStop(1,'#080b10');
g.strokeStyle='#05070a';g.lineWidth=Math.max(16,W*.019);g.lineCap='round';g.beginPath();g.moveTo(-gripX,gripY+H*.025);g.bezierCurveTo(-gripX-W*.008,gripY-H*.012,-gripX*.72,gripY-H*.028,-gripX*.48,gripY-H*.025);g.quadraticCurveTo(0,gripY-H*.015,gripX*.48,gripY-H*.025);g.bezierCurveTo(gripX*.72,gripY-H*.028,gripX+W*.008,gripY-H*.012,gripX,gripY+H*.025);g.stroke();
g.strokeStyle=rim;g.lineWidth=Math.max(10,W*.012);g.beginPath();g.moveTo(-gripX,gripY+H*.025);g.bezierCurveTo(-gripX-W*.008,gripY-H*.012,-gripX*.72,gripY-H*.028,-gripX*.48,gripY-H*.025);g.quadraticCurveTo(0,gripY-H*.015,gripX*.48,gripY-H*.025);g.bezierCurveTo(gripX*.72,gripY-H*.028,gripX+W*.008,gripY-H*.012,gripX,gripY+H*.025);g.stroke();g.lineCap='butt';
for(const side of [-1,1]){g.save();g.translate(side*gripX,gripY+H*.014);g.rotate(side*.20);g.fillStyle='#11161c';rr(g,-W*.012,-H*.018,W*.024,H*.045,Math.max(5,W*.009));g.fill();g.strokeStyle='#69747e';g.lineWidth=1.2;g.stroke();g.strokeStyle='rgba(220,230,238,.28)';g.lineWidth=1;for(let k=-1;k<=1;k++){g.beginPath();g.moveTo(-W*.008,k*H*.009);g.lineTo(W*.008,k*H*.009);g.stroke();}g.restore();}
/* Raised center hub with trim and distinct thumb buttons */
g.fillStyle='#090d12';rr(g,-W*.023,gripY-H*.017,W*.046,H*.045,Math.max(6,W*.01));g.fill();g.strokeStyle='#78838c';g.lineWidth=1.5;g.stroke();
const hub=g.createLinearGradient(0,gripY-H*.015,0,gripY+H*.025);hub.addColorStop(0,'#35414c');hub.addColorStop(1,'#10161d');g.fillStyle=hub;rr(g,-W*.019,gripY-H*.013,W*.038,H*.037,Math.max(5,W*.008));g.fill();
g.fillStyle='#3ddc84';g.shadowColor='#3ddc84';g.shadowBlur=6;g.beginPath();g.arc(-W*.009,gripY+H*.004,Math.max(2,W*.0028),0,Math.PI*2);g.fill();
g.fillStyle='#ff4757';g.shadowColor='#ff4757';g.beginPath();g.arc(W*.009,gripY+H*.004,Math.max(2,W*.0028),0,Math.PI*2);g.fill();g.shadowBlur=0;
g.fillStyle='#b9c5cc';g.font='bold '+Math.max(8,W*.007)+'px "Share Tech Mono",monospace';g.textAlign='center';g.fillText('AZ',0,gripY+H*.022);g.restore();
g.fillStyle='#5a7a8c';g.font='10px "Share Tech Mono",monospace';g.textAlign='left';
g.fillText('AZURA 217 • SEA-LINER • CAPT',W*.026,panelTop+glaH+20);
g.fillText(isMountain()?'ГОРНЫЙ АЭРОДРОМ • RWY 26 • КУРС '+Math.round(course)+'° • ТОРМОЗ — ПРОБЕЛ':'CVN-76 • КУРС '+Math.round(course)+'° • ГЛИССАДА 3.5° • БЕЗ ВЫРАВНИВАНИЯ',W*.026,panelTop+glaH+34);
g.fillStyle='#3a4a58';g.font='9px "Share Tech Mono",monospace';g.textAlign='right';
g.fillText('COM1 '+RADIO.freq+' • RU',W*.976,panelTop+glaH+20);
drawGlassWeather(g,W,H,panelTop);
const vg=g.createRadialGradient(W*.5,H*.55,H*.30,W*.5,H*.55,H*.95);
vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.42)');
g.fillStyle=vg;g.fillRect(0,0,W,H);}


export function initCockpit(){
ckC=$('ck');cg2=ckC.getContext('2d');
resizeCK();
for(let i=0;i<26;i++)DUST.push({x:Math.random(),y:Math.random(),r:.6+Math.random()*1.8,a:.02+Math.random()*.05});
for(let i=0;i<100;i++)GLASS_DROPS.push({x:Math.random(),y:Math.random(),r:.7+Math.random()*2.1,v:35+Math.random()*95});
}

export {resizeCK,drawCockpit};
