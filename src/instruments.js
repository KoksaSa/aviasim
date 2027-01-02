import {AP_MODE_RU,CL0,CLA,D2R,FUEL_CAP,G,R2D,RHO,WING,clamp,dirHdg,lerp,wrap180} from './config.js';
import {MT_LEN,MT_WIDTH,S,aircraftHeading,inFlight,isMountain,massNow,pressureAltFt,baroSet,spdBrkFaulted} from './state.js';
import {C_A,C_B,aimW,axLoc,axPerp,axRight,axWorld,carrier,course} from './carrier.js';
import {MT_PEAKS} from './environment.js';
import {RADIO} from './comms.js';
import {_f,_r} from './flight.js';

export let pfdC,pfdG,ndC,ndG,eiC,eiG,mcpC,mcpG,stbC,stbG;

export function initInstruments(){
pfdC=document.createElement('canvas');pfdC.width=pfdC.height=512;pfdG=pfdC.getContext('2d');
ndC=document.createElement('canvas');ndC.width=ndC.height=512;ndG=ndC.getContext('2d');
eiC=document.createElement('canvas');eiC.width=512;eiC.height=584;eiG=eiC.getContext('2d');
mcpC=document.createElement('canvas');mcpC.width=1024;mcpC.height=96;mcpG=mcpC.getContext('2d');
stbC=document.createElement('canvas');stbC.width=stbC.height=256;stbG=stbC.getContext('2d');
}

function drawPFD(){
const g=pfdG;g.clearRect(0,0,512,512);g.fillStyle='#080a0e';g.fillRect(0,0,512,512);
/* glass-screen finish: subtle instrument bezel, scan grid and edge lighting */
g.save();g.strokeStyle='rgba(94,200,255,.075)';g.lineWidth=1;
for(let y=64;y<512;y+=32){g.beginPath();g.moveTo(8,y+.5);g.lineTo(504,y+.5);g.stroke();}
g.restore();
const f=_f.set(0,0,-1).applyQuaternion(S.quat),r=_r.set(1,0,0).applyQuaternion(S.quat);
const pitch=Math.asin(clamp(f.y,-1,1))*R2D,bank=-Math.asin(clamp(r.y,-1,1))*R2D;
const cx=256,cy=235,px=6.2;
g.save();g.beginPath();g.rect(110,60,292,330);g.clip();
g.translate(cx,cy);g.rotate(-bank*D2R);g.translate(0,pitch*px);
const skyG=g.createLinearGradient(0,-420,0,0);skyG.addColorStop(0,'#0f4f92');skyG.addColorStop(.6,'#2a8fd8');skyG.addColorStop(1,'#8fdcff');
g.fillStyle=skyG;g.fillRect(-520,-720,1040,720);
const grG=g.createLinearGradient(0,0,0,420);grG.addColorStop(0,'#c08a44');grG.addColorStop(.5,'#8a5a26');grG.addColorStop(1,'#4a2e12');
g.fillStyle=grG;g.fillRect(-520,0,1040,720);
g.strokeStyle='#fff';g.lineWidth=2.6;g.beginPath();g.moveTo(-520,0);g.lineTo(520,0);g.stroke();
g.lineWidth=1.6;g.font='13px "Share Tech Mono",monospace';g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';
for(let a=-30;a<=30;a+=5){if(a===0)continue;const y=-a*px;const w=a%10===0?70:36;
g.beginPath();g.moveTo(-w,y);g.lineTo(w,y);g.stroke();
if(a%10===0){g.fillText(String(Math.abs(a)),-w-16,y);g.fillText(String(Math.abs(a)),w+16,y);}}
g.restore();
g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.arc(cx,cy,150,-Math.PI*.83,-Math.PI*.17);g.stroke();
[-30,-20,-10,0,10,20,30].forEach(a=>{const aa=(-90+a)*D2R;
g.beginPath();g.moveTo(cx+Math.cos(aa)*150,cy+Math.sin(aa)*150);g.lineTo(cx+Math.cos(aa)*(a===0?138:142),cy+Math.sin(aa)*(a===0?138:142));g.stroke();});
g.save();g.translate(cx,cy);g.rotate(-bank*D2R);
g.fillStyle='#ffb347';g.beginPath();g.moveTo(0,-150);g.lineTo(-8,-136);g.lineTo(8,-136);g.closePath();g.fill();g.restore();
g.strokeStyle='#ffb347';g.lineWidth=3;
g.beginPath();g.moveTo(cx-46,cy);g.lineTo(cx-16,cy);g.lineTo(cx-16,cy+10);g.moveTo(cx+46,cy);g.lineTo(cx+16,cy);g.lineTo(cx+16,cy+10);g.moveTo(cx,cy-6);g.lineTo(cx,cy+6);g.stroke();
const toAim=S.pos.clone().sub(aimW);const along=toAim.dot(axWorld);
/* ILS-style glideslope/localizer guidance is valid on the whole 8 km approach, not only inside 4 km. */
const gsOn=along<-30&&along>-8500;
if(gsOn){
const hd2=Math.hypot(toAim.x,toAim.z);
const gsErr=Math.atan2(S.pos.y-aimW.y,Math.max(hd2,1))*R2D-3.5;
g.strokeStyle='#ff4fd8';g.lineWidth=4;
const fp=clamp(gsErr*2.2,-14,14);
g.beginPath();g.moveTo(cx-70,cy+fp*px);g.lineTo(cx+70,cy+fp*px);g.stroke();
g.save();g.translate(cx-clamp(toAim.dot(axRight)*2.4,-96,96),cy);g.beginPath();g.moveTo(0,-60);g.lineTo(0,60);g.stroke();g.restore();}
const spdKn=S.ias,altFt=pressureAltFt();
const clMax=lerp(CL0[Math.floor(S.flapPos)],CL0[Math.ceil(S.flapPos)],S.flapPos%1)+CLA*.26;
const stallKn=Math.sqrt(2*massNow()*G/(RHO*WING*clMax))*1.94384;
g.fillStyle='rgba(8,12,18,.9)';g.fillRect(14,80,88,310);g.strokeStyle='#3a4a58';g.lineWidth=1.4;g.strokeRect(14,80,88,310);
g.save();g.beginPath();g.rect(14,80,88,310);g.clip();
const syFor=v=>cy+(spdKn-v)*3;
g.fillStyle='rgba(255,71,87,.48)';g.fillRect(88,syFor(stallKn),14,80+310-syFor(stallKn));
g.fillStyle='rgba(255,179,71,.35)';g.fillRect(88,syFor(stallKn*1.18),14,syFor(stallKn)-syFor(stallKn*1.18));
g.fillStyle='rgba(255,71,87,.42)';g.fillRect(88,80,14,Math.max(0,syFor(330)-80));
g.font='15px "Share Tech Mono",monospace';g.fillStyle='#e6f4fb';g.textAlign='right';
for(let v=Math.floor((spdKn-50)/10)*10;v<=spdKn+50;v+=10){if(v<0)continue;
const y=syFor(v);g.strokeStyle='#8fb8cf';g.beginPath();g.moveTo(88,y);g.lineTo(102,y);g.stroke();
if(v%20===0)g.fillText(String(v),84,y);}
const vy=syFor(121);
g.fillStyle='#ff4fd8';g.beginPath();g.moveTo(102,vy);g.lineTo(92,vy-6);g.lineTo(92,vy+6);g.closePath();g.fill();g.restore();
g.fillStyle='#8fb8cf';g.font='12px "Share Tech Mono",monospace';g.textAlign='left';g.fillText('IAS',20,98);
g.fillText('TAS '+Math.round(S.tas),20,374);g.fillText('GS '+Math.round(S.gs),20,389);
g.fillStyle='#080a0e';g.fillRect(14,cy-16,88,32);g.strokeStyle='#3ddc84';g.strokeRect(14,cy-16,88,32);
g.fillStyle='#3ddc84';g.font='bold 22px "Share Tech Mono",monospace';g.textAlign='right';g.fillText(String(Math.round(spdKn)),96,cy+2);
g.fillStyle='rgba(8,12,18,.9)';g.fillRect(410,80,88,310);g.strokeStyle='#3a4a58';g.strokeRect(410,80,88,310);
g.save();g.beginPath();g.rect(410,80,88,310);g.clip();
g.font='14px "Share Tech Mono",monospace';g.fillStyle='#e6f4fb';g.textAlign='left';
for(let v=Math.floor((altFt-450)/100)*100;v<=altFt+450;v+=100){
const y=cy+(altFt-v)*.34;g.strokeStyle='#8fb8cf';g.beginPath();g.moveTo(410,y);g.lineTo(422,y);g.stroke();
if(v%200===0)g.fillText(String(v),426,y);}
g.restore();
g.fillStyle='#080a0e';g.fillRect(410,cy-16,88,32);g.strokeStyle='#3ddc84';g.strokeRect(410,cy-16,88,32);
g.fillStyle='#3ddc84';g.font='bold 20px "Share Tech Mono",monospace';g.textAlign='left';g.fillText(String(Math.round(altFt)),416,cy+2);
g.fillStyle='#8fb8cf';g.font='12px "Share Tech Mono",monospace';g.textAlign='left';g.fillText('QNH '+baroSet(),416,98);
if(S.diff==='real'&&S.trim!==null){g.fillStyle='#ffb347';g.fillText('TRIM '+Math.round(Math.sqrt(2*massNow()*G/(RHO*WING*Math.max(.3,CL0[S.flaps]+CLA*S.trim)))*1.94384),416,116);}
g.fillText('VS '+(S.vsSm*196.85>0?'+':'')+Math.round(S.vsSm*196.85),410,412);
const vsY=cy-clamp(S.vsSm*196.85/2000,-1,1)*125;
g.strokeStyle='#8fb8cf';g.beginPath();g.moveTo(492,cy-125);g.lineTo(492,cy+125);g.stroke();
g.fillStyle='#3ddc84';g.beginPath();g.moveTo(486,vsY);g.lineTo(498,vsY-6);g.lineTo(498,vsY+6);g.closePath();g.fill();
g.strokeStyle='#e6f4fb';g.beginPath();g.moveTo(cx-58,382);g.lineTo(cx+58,382);g.stroke();
const slipX=cx+clamp(S.beta*R2D,-12,12)*4;
g.fillStyle='#e6f4fb';g.beginPath();g.arc(slipX,382,6,0,7);g.fill();
const radalt=S.radAlt*3.28084;
if(radalt<2500){g.fillStyle=radalt<100?'#ffb347':'#3ddc84';g.font='bold 22px "Share Tech Mono",monospace';g.textAlign='center';g.fillText('RA '+Math.round(radalt),cx,432);}
g.fillStyle='rgba(8,12,18,.9)';g.fillRect(150,452,212,44);g.strokeStyle='#3a4a58';g.strokeRect(150,452,212,44);
const hd=dirHdg(f);
g.save();g.beginPath();g.rect(150,452,212,44);g.clip();
g.font='13px "Share Tech Mono",monospace';g.fillStyle='#e6f4fb';g.textAlign='center';
for(let d=-30;d<=30;d+=5){let deg=Math.round(hd/5)*5+d;const dd=wrap180(deg-hd);const x=cx+dd*3.4;const dg=(deg+360)%360;
g.strokeStyle='#8fb8cf';g.beginPath();g.moveTo(x,478);g.lineTo(x,486);g.stroke();
if(dg%30===0){const lbl=dg===0?'N':dg===90?'E':dg===180?'S':dg===270?'W':String(dg/10).padStart(2,'0');g.fillText(lbl,x,466);}}
const cd=wrap180(course-hd),cx2=cx+cd*3.4;
g.fillStyle='#ff4fd8';g.beginPath();g.moveTo(cx2,486);g.lineTo(cx2-6,494);g.lineTo(cx2+6,494);g.closePath();g.fill();g.restore();
g.fillStyle='#3ddc84';g.font='bold 16px "Share Tech Mono",monospace';g.textAlign='center';g.fillText(String(Math.round(hd)).padStart(3,'0'),cx,446);
if(gsOn){
const hd2=Math.hypot(toAim.x,toAim.z);
const gsErr=Math.atan2(S.pos.y-aimW.y,Math.max(hd2,1))*R2D-3.5;
const gy=cy+clamp(gsErr,-1.2,1.2)*90;
g.fillStyle='#ff4fd8';g.beginPath();g.moveTo(398,gy);g.lineTo(390,gy-7);g.lineTo(390,gy+7);g.closePath();g.fill();
for(let i=-2;i<=2;i++){g.strokeStyle='#8fb8cf';g.beginPath();g.arc(394,cy+i*36,2,0,7);g.stroke();}
const lx=cx-clamp(toAim.dot(axRight),-40,40)*2.4;
g.fillStyle='#ff4fd8';g.beginPath();g.moveTo(lx,404);g.lineTo(lx-7,412);g.lineTo(lx+7,412);g.closePath();g.fill();
for(let i=-2;i<=2;i++){g.strokeStyle='#8fb8cf';g.beginPath();g.arc(cx+i*40,408,2,0,7);g.stroke();}}
g.font='bold 15px "Share Tech Mono",monospace';
if(S.goAround){
 /* Go-around FMA modes: green TO/GA (thrust) and GA lit on the main flight display. */
 g.save();g.shadowColor='rgba(61,220,132,.95)';g.shadowBlur=9;g.fillStyle='#5dff9f';
 g.textAlign='left';g.fillText('TO/GA',30,30);
 g.textAlign='center';g.fillText('GA',cx,30);
 g.restore();
 g.fillStyle=gsOn?'#3ddc84':'#8fb8cf';g.textAlign='right';g.fillText(gsOn?'G/S':'VNAV',482,30);
}else{
 g.textAlign='left';g.fillStyle=S.at?'#3ddc84':'#8fb8cf';g.fillText(S.at?'SPD':'—',30,30);
 g.fillStyle=S.ap?'#3ddc84':'#8fb8cf';g.textAlign='center';g.fillText(S.ap?'AP '+S.apMode:'HDG',cx,30);
 g.fillStyle=gsOn?'#3ddc84':'#8fb8cf';g.textAlign='right';g.fillText(gsOn?'G/S':'VNAV',482,30);
}
g.fillStyle='#8fb8cf';g.font='13px "Share Tech Mono",monospace';g.textAlign='left';
g.fillText('FLP '+['UP','HALF','FULL'][S.flaps],30,52);
const gearMoving=S.gearPos>.05&&S.gearPos<.95,hookMoving=S.hookPos>.05&&S.hookPos<.95;
g.fillStyle=gearMoving?'#ffb347':S.gearPos>.95?'#3ddc84':'#8fb8cf';g.fillText(gearMoving?'GEAR ••':S.gearPos>.95?'GEAR DN':'GEAR UP',120,52);
g.fillStyle=hookMoving?'#ffb347':S.hookPos>.95?'#3ddc84':'#8fb8cf';g.fillText(hookMoving?'HOOK ••':S.hookPos>.95?'HOOK DN':'HOOK UP',220,52);
const gcol=S.gSm>4.2?'#ff4757':S.gSm>3?'#ffb347':S.gSm<-.8?'#ff6b7a':'#3ddc84';
g.fillStyle=gcol;g.font='bold 15px "Share Tech Mono",monospace';g.textAlign='right';g.fillText('G '+S.gSm.toFixed(1),482,52);
if(S.stall&&Math.sin(S.time*10)>0){g.fillStyle='#ff4757';g.font='bold 26px "Share Tech Mono",monospace';g.textAlign='center';g.fillText('STALL',cx,120);}
if(S.overspeed&&Math.sin(S.time*10)>0){g.fillStyle='#ff4757';g.font='bold 22px "Share Tech Mono",monospace';g.textAlign='center';g.fillText('OVERSPEED',cx,150);}
const gl=g.createLinearGradient(0,0,512,512);gl.addColorStop(0,'rgba(255,255,255,.07)');gl.addColorStop(.35,'rgba(255,255,255,0)');
g.fillStyle=gl;g.fillRect(0,0,512,512);}
function drawND(){
const g=ndG;g.clearRect(0,0,512,512);g.fillStyle='#080a0e';g.fillRect(0,0,512,512);
g.save();g.strokeStyle='rgba(94,200,255,.07)';g.lineWidth=1;
for(let y=64;y<512;y+=32){g.beginPath();g.moveTo(8,y+.5);g.lineTo(504,y+.5);g.stroke();}
g.restore();
const cx=256,cy=282,scale=48/1852;
const mx=x=>cx+(x-S.pos.x)*scale,mz=z=>cy+(z-S.pos.z)*scale;
const trip=S.trip&&S.trip.climbed&&!S.trip.swapping?S.trip:null;
const tripPts=trip?trip.legs.slice(trip.i).map(L=>{const wx=aimW.x+axWorld.x*L[1]+axRight.x*L[2],wz=aimW.z+axWorld.z*L[1]+axRight.z*L[2];return {name:L[0],x:wx,z:wz,px:mx(wx),py:mz(wz),dist:Math.hypot(wx-S.pos.x,wz-S.pos.z)};}):[];
g.save();g.beginPath();g.arc(cx,cy,202,0,7);g.clip();
if(S.precip>.2){for(let i=0;i<7;i++){const a=i*2.4+S.time*.015,r=70+(i%3)*38,x=mx(carrier.pos.x)+Math.cos(a)*r,y=mz(carrier.pos.z)+Math.sin(a)*r;
g.fillStyle=S.weather==='storm'?'rgba(255,71,87,.12)':'rgba(61,220,132,.10)';g.beginPath();g.arc(x,y,24+(i%2)*16,0,7);g.fill();}}
g.strokeStyle='#1c3a52';g.lineWidth=1;
[1,2,3,4].forEach(r=>{g.beginPath();g.arc(cx,cy,r*48,0,7);g.stroke();});
g.fillStyle='#456a81';g.font='11px "Share Tech Mono",monospace';g.textAlign='center';
[1,2,3,4].forEach(r=>g.fillText(r+' NM',cx,cy-r*48-5));
g.save();g.translate(mx(carrier.pos.x),mz(carrier.pos.z));g.rotate(carrier.heading*D2R);
if(isMountain()){
g.strokeStyle='#d8e0dc';g.lineWidth=Math.max(2,MT_WIDTH*scale);g.beginPath();g.moveTo(C_A.x*scale,C_A.z*scale);g.lineTo((C_A.x+axLoc.x*MT_LEN)*scale,(C_A.z+axLoc.z*MT_LEN)*scale);g.stroke();
g.fillStyle='#91a39a';MT_PEAKS.forEach(([s,lat,r,h])=>{const x=C_A.x+axLoc.x*s+axPerp.x*lat,z=C_A.z+axLoc.z*s+axPerp.z*lat;g.beginPath();g.moveTo(x*scale,z*scale-5);g.lineTo(x*scale-5,z*scale+4);g.lineTo(x*scale+5,z*scale+4);g.closePath();g.fill();});
}else{
g.fillStyle='#2b648c';g.fillRect(-Math.max(1.5,38*scale),-165*scale,Math.max(3,76*scale),330*scale);
g.strokeStyle='#ffb347';g.lineWidth=1.5;g.beginPath();g.moveTo(C_A.x*scale,C_A.z*scale);g.lineTo(C_B.x*scale,C_B.z*scale);g.stroke();}g.restore();
g.strokeStyle='#ff4fd8';g.lineWidth=2;g.setLineDash([8,6]);g.beginPath();g.moveTo(mx(aimW.x),mz(aimW.z));
const far=aimW.clone().addScaledVector(axWorld,-7000);g.lineTo(mx(far.x),mz(far.z));g.stroke();g.setLineDash([]);g.restore();
g.fillStyle='#ff4fd8';g.font='11px "Share Tech Mono",monospace';g.textAlign='left';g.fillText('LOC',mx(aimW.x-axWorld.x*6000)+6,mz(aimW.z-axWorld.z*6000)+4);
if(tripPts.length){
 g.save();g.beginPath();g.arc(cx,cy,202,0,7);g.clip();
 g.strokeStyle='rgba(127,233,255,.95)';g.lineWidth=2;g.setLineDash([]);g.beginPath();g.moveTo(cx,cy);for(const p of tripPts)g.lineTo(p.px,p.py);g.stroke();
 tripPts.forEach((p,i)=>{g.fillStyle=i===0?'#ffcf7a':'#9feaff';g.beginPath();g.arc(p.px,p.py,i===0?4.5:3,0,7);g.fill();});
 g.restore();
 const n=tripPts[0],ang=Math.atan2(n.py-cy,n.px-cx),out=Math.hypot(n.px-cx,n.py-cy)>198;
 if(out){const ex=cx+Math.cos(ang)*188,ey=cy+Math.sin(ang)*188;
  g.save();g.translate(ex,ey);g.rotate(ang);g.fillStyle='#ffcf7a';g.beginPath();g.moveTo(11,0);g.lineTo(-4,-5);g.lineTo(-4,5);g.closePath();g.fill();g.restore();}
 const label=n.name+' '+Math.max(1,Math.round(n.dist/1000))+' км';
 const lr=out?140:Math.min(180,Math.hypot(n.px-cx,n.py-cy)+18),off=out?30:12;
 const lx=cx+Math.cos(ang)*lr-Math.sin(ang)*off,ly=cy+Math.sin(ang)*lr+Math.cos(ang)*off;
 g.save();g.font='13px "Share Tech Mono",monospace';g.textAlign='center';
 g.fillStyle='rgba(3,12,20,.85)';g.fillText(label,lx+1,ly+1);g.fillStyle='#ffe0a3';g.fillText(label,lx,ly);g.restore();
}
g.fillStyle='#ff4fd8';g.font='14px "Share Tech Mono",monospace';g.textAlign='left';g.fillText(isMountain()?(S.field?'KMWH 32R':'MTN26'):'CVN76',mx(carrier.pos.x)+10,mz(carrier.pos.z)-10);
g.save();g.translate(cx,cy);g.rotate(aircraftHeading()*D2R);
g.fillStyle='#fff';g.beginPath();g.moveTo(0,-14);g.lineTo(9,10);g.lineTo(0,5);g.lineTo(-9,10);g.closePath();g.fill();g.restore();
g.fillStyle='#3ddc84';g.font='bold 16px "Share Tech Mono",monospace';g.textAlign='left';g.fillText('GS '+Math.round(S.gs)+' KT',16,26);
g.fillStyle='#8fb8cf';g.font='13px "Share Tech Mono",monospace';g.fillText('TAS '+Math.round(S.tas)+'  IAS '+Math.round(S.ias),16,48);
g.fillText('TRK '+String(Math.round(aircraftHeading())).padStart(3,'0')+'°  N↑',16,70);
g.fillText('WIND '+String(S.windDir).padStart(3,'0')+'/'+Math.round(S.wind*1.94384)+' KT',16,92);
g.textAlign='right';g.fillText((isMountain()?(S.field?'KMWH 32R ':'MTN26 '):'CVN76 ')+(S.pos.distanceTo(carrier.pos)/1852).toFixed(1)+' NM',496,26);g.fillText('CRS '+Math.round(course)+'°',496,46);
g.fillText('HDW '+Math.round(S.headwind*1.94384)+'  XW '+Math.round(Math.abs(S.crosswind)*1.94384),496,68);
g.save();g.translate(452,110);g.rotate((S.windDir+180)*D2R);g.strokeStyle='#8fb8cf';g.lineWidth=2;g.beginPath();g.moveTo(0,14);g.lineTo(0,-14);g.moveTo(-5,-8);g.lineTo(0,-14);g.lineTo(5,-8);g.stroke();g.restore();
g.fillStyle='#8fb8cf';g.textAlign='center';g.fillText('MAP • 4 NM • QNH '+S.qnh,cx,496);
const gl=g.createLinearGradient(0,0,512,512);gl.addColorStop(0,'rgba(255,255,255,.06)');gl.addColorStop(.4,'rgba(255,255,255,0)');
g.fillStyle=gl;g.fillRect(0,0,512,512);}
function drawEICAS(){
const g=eiG,W=512,H=584;g.clearRect(0,0,W,H);g.fillStyle='#080a0e';g.fillRect(0,0,W,H);
/* Portrait centre display: the same engine/system data as before, re-laid out for the tall screen. */
g.save();g.strokeStyle='rgba(94,200,255,.055)';g.lineWidth=1;
for(let y=32;y<H;y+=32){g.beginPath();g.moveTo(8,y+.5);g.lineTo(W-8,y+.5);g.stroke();}
g.restore();
g.fillStyle='rgba(94,200,255,.06)';g.fillRect(0,0,W,2);
const n1=S.n1,n1Cmd=20+S.throttle*80;
g.fillStyle='#8fb8cf';g.font='bold 15px "Share Tech Mono",monospace';g.textAlign='left';g.fillText('EICAS • ДВИГАТЕЛИ',22,27);
g.fillStyle='#5ec8ff';g.textAlign='right';g.fillText('N1 %',490,27);
/* engines */
[128,384].forEach((cx,i)=>{
const out=!!(S.engOut&(i+1)),cy=120,r=62;
g.fillStyle=out?'#ff4757':'#8fb8cf';g.font='bold 16px "Share Tech Mono",monospace';g.textAlign='center';g.fillText('ENG '+(i+1),cx,48);
g.strokeStyle='#22303c';g.lineWidth=10;g.beginPath();g.arc(cx,cy,r,Math.PI*.75,Math.PI*2.25);g.stroke();
if(out){
/* Stopped engine: red OUT in place of the N1 reading, no arc, no EGT. */
g.strokeStyle='#3a4a58';g.lineWidth=2;g.beginPath();g.arc(cx,cy,r-9,Math.PI*.75,Math.PI*2.25);g.stroke();
g.fillStyle='#ff4757';g.font='bold 42px "Share Tech Mono",monospace';g.textAlign='center';g.fillText('OUT',cx,cy+12);
g.fillStyle='#ff6b7a';g.font='16px "Share Tech Mono",monospace';g.fillText('N1 0.0%',cx,cy+40);
g.fillStyle='#8fb8cf';g.font='15px "Share Tech Mono",monospace';g.fillText('EGT —',cx,cy+64);
}else{
g.strokeStyle=n1>95?'#ffb347':'#3ddc84';g.lineWidth=10;g.beginPath();g.arc(cx,cy,r,Math.PI*.75,Math.PI*.75+clamp(n1,0,100)/100*Math.PI*1.5);g.stroke();
const ca=Math.PI*.75+clamp(n1Cmd,0,100)/100*Math.PI*1.5;g.strokeStyle='#5ec8ff';g.lineWidth=4;g.beginPath();g.moveTo(cx+Math.cos(ca)*(r-8),cy+Math.sin(ca)*(r-8));g.lineTo(cx+Math.cos(ca)*(r+14),cy+Math.sin(ca)*(r+14));g.stroke();
g.strokeStyle='rgba(143,184,207,.55)';g.lineWidth=2;
for(let k=0;k<=4;k++){const a=Math.PI*.75+k/4*Math.PI*1.5;g.beginPath();g.moveTo(cx+Math.cos(a)*(r-3),cy+Math.sin(a)*(r-3));g.lineTo(cx+Math.cos(a)*(r-13),cy+Math.sin(a)*(r-13));g.stroke();}
g.fillStyle='#e6f4fb';g.font='bold 38px "Share Tech Mono",monospace';g.textAlign='center';g.fillText(n1.toFixed(1),cx,cy+10);
g.fillStyle='#8fb8cf';g.font='14px "Share Tech Mono",monospace';g.fillText('N1',cx,cy+30);
g.fillStyle=S.egt>750?'#ffb347':'#e6f4fb';g.font='16px "Share Tech Mono",monospace';g.fillText('EGT '+Math.round(S.egt)+'°C',cx,cy+58);}
});
g.strokeStyle='rgba(94,200,255,.14)';g.lineWidth=1;g.beginPath();g.moveTo(18,216);g.lineTo(494,216);g.stroke();
/* Prominent fuel block: large remaining quantity, bar, burned and flow. */
const fuelFrac=clamp(S.fuel/FUEL_CAP,0,1),fuelLow=fuelFrac<.15;
g.fillStyle='#8fb8cf';g.font='15px "Share Tech Mono",monospace';g.textAlign='left';g.fillText('ТОПЛИВО',22,246);
g.fillStyle=fuelLow?'#ff4757':'#3ddc84';g.font='bold 30px "Share Tech Mono",monospace';g.textAlign='right';g.fillText(Math.round(S.fuel)+' КГ',490,250);
g.fillStyle='#12283a';g.fillRect(22,262,468,14);
g.fillStyle=fuelLow?'#ff4757':'#3ddc84';g.fillRect(22,262,468*fuelFrac,14);
g.strokeStyle='#3a4a58';g.lineWidth=1;g.strokeRect(22,262,468,14);
g.fillStyle='#e6f4fb';g.font='bold 15px "Share Tech Mono",monospace';g.textAlign='left';g.fillText('ИЗРАСХОД. '+Math.round(S.fuelUsed)+' КГ',22,304);
g.textAlign='right';g.fillText('РАСХОД '+S.fuelFlow.toFixed(2)+' КГ/С',490,304);
g.strokeStyle='rgba(94,200,255,.14)';g.beginPath();g.moveTo(18,322);g.lineTo(494,322);g.stroke();
/* configuration + systems, two columns */
const rowY=[356,388,420,452];
g.textAlign='left';
g.fillStyle='#8fb8cf';g.font='15px "Share Tech Mono",monospace';g.fillText('ЗАКРЫЛКИ',22,rowY[0]);
g.fillStyle='#1c3a52';g.fillRect(136,rowY[0]-13,82,14);
g.fillStyle='#3ddc84';g.fillRect(136,rowY[0]-13,82*S.flapPos/2,14);
g.fillStyle='#e6f4fb';g.font='bold 15px "Share Tech Mono",monospace';g.fillText(['УБР','ПОЛ.','ПОСАД.'][S.flaps],226,rowY[0]);
g.fillStyle='#8fb8cf';g.font='15px "Share Tech Mono",monospace';g.fillText('GEAR',22,rowY[1]);
[S.gearPos>.9,S.gearPos>.9,S.gearPos>.9].forEach((dn,i)=>{g.fillStyle=dn?'#3ddc84':'#3a4a58';g.beginPath();g.arc(148+i*36,rowY[1]-5,9,0,7);g.fill();});
g.fillStyle='#8fb8cf';g.fillText('HOOK',22,rowY[2]);
g.fillStyle=S.hookPos>.9?'#3ddc84':'#3a4a58';g.font='bold 15px "Share Tech Mono",monospace';g.fillText(S.hookPos>.9?'DOWN':'UP',136,rowY[2]);
g.fillStyle='#8fb8cf';g.font='15px "Share Tech Mono",monospace';g.fillText('СПОЙЛЕРЫ',22,rowY[3]);
const sbFault=spdBrkFaulted(),sbArm=S.spdBrkLever===1&&!sbFault;
g.fillStyle=S.spdBrk?'#ffb347':S.spdBrkLever===1?(sbArm?'#3ddc84':'#ffb347'):'#3a4a58';g.font='bold 15px "Share Tech Mono",monospace';
g.fillText(S.spdBrk?'ВЫПУЩЕН':S.spdBrkLever===1?(sbArm?'ВЗВЕДЕН':'НЕВЗВОД'):'УБРАН',136,rowY[3]);
const rx=272;
g.fillStyle='#8fb8cf';g.font='15px "Share Tech Mono",monospace';g.fillText('А/T',rx,rowY[0]);
g.fillStyle=S.at?'#3ddc84':'#3a4a58';g.font='bold 15px "Share Tech Mono",monospace';g.fillText(S.at?'ARM':'OFF',rx+76,rowY[0]);
g.fillStyle='#8fb8cf';g.font='15px "Share Tech Mono",monospace';g.fillText('АП',rx,rowY[1]);
g.fillStyle=S.ap?'#3ddc84':'#3a4a58';g.font='bold 15px "Share Tech Mono",monospace';g.fillText(S.ap?(AP_MODE_RU[S.apMode]||S.apMode):'OFF',rx+76,rowY[1]);
g.fillStyle='#8fb8cf';g.font='15px "Share Tech Mono",monospace';g.fillText('ANTI-ICE',rx,rowY[2]);
g.fillStyle=S.antiIce?'#5ec8ff':'#3a4a58';g.font='bold 15px "Share Tech Mono",monospace';g.fillText(S.antiIce?'ON':'OFF',rx+100,rowY[2]);
g.fillStyle='#8fb8cf';g.font='15px "Share Tech Mono",monospace';g.fillText('COM',rx,rowY[3]);
g.fillStyle=RADIO.on&&inFlight()?'#5ec8ff':'#3a4a58';g.font='bold 15px "Share Tech Mono",monospace';g.fillText(RADIO.on&&inFlight()?'RU':'IDLE',rx+76,rowY[3]);
g.strokeStyle='rgba(94,200,255,.14)';g.lineWidth=1;g.beginPath();g.moveTo(18,478);g.lineTo(494,478);g.stroke();
/* G bar */
const gx0=22,gy0=528,gw=468,gh=16;
g.fillStyle='#8fb8cf';g.font='15px "Share Tech Mono",monospace';g.textAlign='left';g.fillText('НАГРУЗКА  G',22,510);
g.fillStyle='#8fb8cf';g.font='13px "Share Tech Mono",monospace';g.fillText('MAX '+S.maxG.toFixed(1)+'  MIN '+(S.minG<9?S.minG:0).toFixed(1),162,510);
g.fillStyle=S.gSm>4.6?'#ff4757':S.gSm>3?'#ffb347':S.gSm<-1?'#ff6b7a':'#3ddc84';g.font='bold 22px "Share Tech Mono",monospace';g.textAlign='right';g.fillText(S.gSm.toFixed(2)+' g',490,512);
g.fillStyle='#12283a';g.fillRect(gx0,gy0,gw,gh);
const map=v=>gx0+clamp((v+3)/10,0,1)*gw;
g.fillStyle='rgba(61,220,132,.22)';g.fillRect(map(-1),gy0,map(3)-map(-1),gh);
g.fillStyle='rgba(255,179,71,.25)';g.fillRect(map(3),gy0,map(4.6)-map(3),gh);
g.fillStyle='rgba(255,71,87,.28)';g.fillRect(map(4.6),gy0,gw-(map(4.6)-gx0),gh);
g.fillStyle='rgba(255,107,122,.25)';g.fillRect(gx0,gy0,map(-1)-gx0,gh);
g.strokeStyle='#3a4a58';g.lineWidth=1;g.strokeRect(gx0,gy0,gw,gh);
[-2,0,1,3,5,6].forEach(v=>{const x=map(v);g.strokeStyle='#4f7690';g.beginPath();g.moveTo(x,gy0+gh);g.lineTo(x,gy0+gh+4);g.stroke();
g.fillStyle='#6f97ad';g.font='11px "Share Tech Mono",monospace';g.textAlign='center';g.fillText(String(v),x,gy0+gh+16);});
const nx=map(S.gSm);
g.fillStyle=S.gSm>4.6?'#ff4757':S.gSm>3?'#ffb347':S.gSm<-1?'#ff6b7a':'#3ddc84';g.fillRect(nx-2,gy0-3,4,gh+6);
g.fillStyle='#8fb8cf';g.font='12px "Share Tech Mono",monospace';g.textAlign='left';g.fillText('AOA '+(S.aoa*R2D).toFixed(1)+'°  '+(S.beta*R2D).toFixed(1)+'° SLIP',22,568);
g.textAlign='right';g.fillText('QNH '+baroSet(),490,568);
const gl=g.createLinearGradient(0,0,512,H);gl.addColorStop(0,'rgba(255,255,255,.06)');gl.addColorStop(.4,'rgba(255,255,255,0)');
g.fillStyle=gl;g.fillRect(0,0,512,H);}
function drawMCP(){
const g=mcpG;g.clearRect(0,0,1024,96);g.fillStyle='#15191f';g.fillRect(0,0,1024,96);
const mcpShade=g.createLinearGradient(0,0,0,96);mcpShade.addColorStop(0,'rgba(94,200,255,.12)');mcpShade.addColorStop(.45,'rgba(94,200,255,0)');mcpShade.addColorStop(1,'rgba(0,0,0,.24)');g.fillStyle=mcpShade;g.fillRect(0,0,1024,96);
g.fillStyle='rgba(255,255,255,.05)';g.fillRect(0,0,1024,2);g.textBaseline='middle';
const toAim=S.pos.clone().sub(aimW),al=toAim.dot(axWorld),appOn=al<-30&&al>-8500&&!S.crashed&&!S.onDeck;
const AP_MCP={OFF:'OFF',ARM:'ARM',LOC:'LOC',APP:'APP',FLARE:'FLARE',GA:'GA',HOLD:'HOLD',ROLLOUT:'ROLL'};
const items=[['СКОР','121',S.at],['КУРС',String(Math.round(course)).padStart(3,'0'),false],['ГЛИССАДА','3.5°',false],['A/T',S.at?'ARM':'OFF',S.at],['АП',S.ap?(AP_MCP[S.apMode]||S.apMode):'OFF',S.ap],['APP',appOn?'ARM':'OFF',appOn],['G-LIM',S.diff==='real'?'5.3':'5.8',true]];
items.forEach(([k,v,on],i)=>{const x=24+i*140;
g.fillStyle='#8fb8cf';g.font='bold 25px "Share Tech Mono",monospace';g.textAlign='left';g.fillText(k,x,19);
const fs=i===2||i===4?34:44;
g.fillStyle=on?'#3ddc84':'#ffb347';g.font='bold '+fs+'px "Share Tech Mono",monospace';g.fillText(v,x,66);
g.strokeStyle='#2a3138';g.lineWidth=2;g.beginPath();g.arc(x+122,58,12,0,7);g.stroke();
g.fillStyle='#3a444e';g.beginPath();g.arc(x+122,58,7,0,7);g.fill();});}
function drawStandby(){
const g=stbG;g.clearRect(0,0,256,256);g.fillStyle='#080a0e';g.fillRect(0,0,256,256);
const f=_f.set(0,0,-1).applyQuaternion(S.quat),r=_r.set(1,0,0).applyQuaternion(S.quat);
const pitch=Math.asin(clamp(f.y,-1,1))*R2D,bank=-Math.asin(clamp(r.y,-1,1))*R2D;
g.save();g.beginPath();g.arc(128,128,110,0,7);g.clip();
g.translate(128,128);g.rotate(-bank*D2R);g.translate(0,pitch*3.2);
g.fillStyle='#2a8fd8';g.fillRect(-260,-400,520,400);g.fillStyle='#8a5a26';g.fillRect(-260,0,520,400);
g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.moveTo(-260,0);g.lineTo(260,0);g.stroke();
for(let a=-20;a<=20;a+=10){if(!a)continue;g.beginPath();g.moveTo(-26,-a*3.2);g.lineTo(26,-a*3.2);g.stroke();}
g.restore();
g.strokeStyle='#2a3138';g.lineWidth=6;g.beginPath();g.arc(128,128,110,0,7);g.stroke();
g.strokeStyle='rgba(94,200,255,.38)';g.lineWidth=1;g.beginPath();g.arc(128,128,105,0,7);g.stroke();
g.strokeStyle='#ffb347';g.lineWidth=3;
g.beginPath();g.moveTo(88,128);g.lineTo(112,128);g.lineTo(112,136);g.moveTo(168,128);g.lineTo(144,128);g.lineTo(144,136);g.stroke();
g.fillStyle='#8fb8cf';g.font='12px "Share Tech Mono",monospace';g.textAlign='center';g.fillText('STBY ATT',128,244);}


export {drawPFD,drawND,drawEICAS,drawMCP,drawStandby};
