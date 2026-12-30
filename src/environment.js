import {madeiraHeight,madeiraSurfaceHeight} from './madeira.js';
import * as THREE from 'three';
import {$,D2R,clamp,lerp,V3,C_DAY,C_SET,C_NIGHT,WEATHER,CLOUDSCAPE} from './config.js';
import {S,isMountain,inFlight,MT_Y,MT_LEN,MT_WIDTH} from './state.js';
import {scene,camera,renderer,hemi,sun,rim,amb,skyUni,oceanUni,sunGlow,sunCore,sunHalo,glowTex,sprite,canvasTex} from './render.js';
import {course,carrier,C_A,axLoc,axPerp,deck,strip,winMat,edgeLights,floodCones,mastLight} from './carrier.js';
import {syncPanel} from './controls.js';
import {say,radio,flash,noiseBurst,blip} from './comms.js';

let mountainGroup;
let grassTex;
let mountainGroundMat;
let islandShape;
let coastN;
let coastRadius;
let landGeo;
let mountainBase;
let coastGeo;
let coastPos;
let coastCol;
let coastIdx;
let coastColor;
let coastSeg;
let coastBands;
let coastMesh;
let MT_PEAKS;
let MT_PEAK_MAPS;
let mountainRock;
let rwTex;
let runwayCenter;
let runwayAngle;
let runwayBase;
let runwayTop;
let mountainLights;
let rwReflMat;
let rwWashMats;
let airportMat;
let treeTrunkGeo;
let treeTrunkMat;
let pineMats;
let pineTiers;
let mist;
let cloudTex;
let clouds;
let RAIN_MAX;
let rainSeeds;
let rainPos;
let rainGeo;
let rainMat;
let rainLines;
let SNOW_MAX;
let snowSeeds;
let snowGeo;
let snowMat;
let snowPoints;
let flashEnvTimer;

const hash=(x,y)=>{const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s);};
const vnoise=(x,y)=>{const i=Math.floor(x),j=Math.floor(y),f=x-i,g=y-j,u=f*f*(3-2*f),v=g*g*(3-2*g);
return (hash(i,j)*(1-u)+hash(i+1,j)*u)*(1-v)+(hash(i,j+1)*(1-u)+hash(i+1,j+1)*u)*v;};
/* Ridged noise: knife-edge crest lines where the underlying value crosses 0.5. */
const ridged=(x,y)=>{const v=1-Math.abs(2*vnoise(x,y)-1);return v*v;};
function makeMountain(r,h,seed,baseDepth=12){
const seg=128,rings=40,pos=[],idx=[],step=seg+1;
for(let j=0;j<rings;j++){
const t=j/rings,prof=Math.pow(1-t,.72),pinch=Math.sin(Math.PI*t);
for(let i=0;i<=seg;i++){
const a=i/seg*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);
/* Continuous around the seam: every noise lookup uses cos/sin of the angle. */
const lobe=1+.15*Math.sin(a*3+seed)+.08*Math.sin(a*5+seed*.9)+.045*Math.sin(a*9-seed*1.4);
const r1=ridged(ca*1.55+seed,sa*1.55+t*1.15+seed*.45);
const r2=ridged(ca*3.8-seed*.6+t*.55,sa*3.8+seed*1.2-t*.75);
const n3=vnoise(ca*7.5+seed*2+t*1.5,sa*7.5-seed+t*5.5);
const spur=r1*.60+r2*.30+(n3-.5)*.12;
const rr=r*prof*lobe*(.80+.42*spur);
/* Spurs stand proud of gullies along their whole length (no radial stripes). */
const lift=(spur-.34)*h*.22*pinch+(vnoise(ca*6.2+seed*3-t*2,sa*6.2-seed*2+t*7.5)-.5)*h*.05*pinch;
const rawY=h*t+lift;
const foot=Math.min(1,t/.13),blend=foot*foot*(3-2*foot);
pos.push(ca*rr+h*.028*t*t*Math.sin(seed),-12+(rawY+12)*blend,sa*rr+h*.024*t*t*Math.cos(seed));}}
for(let j=0;j<rings-1;j++)for(let i=0;i<seg;i++){const a=j*step+i,b=a+step;idx.push(a,b,a+1,b,b+1,a+1);}
const top=pos.length/3;pos.push(h*.028*Math.sin(seed),h,h*.024*Math.cos(seed));
for(let i=0;i<seg;i++){const a=(rings-1)*step+i;idx.push(a,top,a+1);}
/* Continue the foot below the surrounding land and water so the open edge is never visible. */
const skirt=pos.length/3;
for(let i=0;i<=seg;i++){const k=i*3;pos.push(pos[k]*1.12,-baseDepth,pos[k+2]*1.12);}
for(let i=0;i<seg;i++){idx.push(skirt+i,i,skirt+i+1,i,i+1,skirt+i+1);}
const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setIndex(idx);geo.computeVertexNormals();
/* The duplicated angular seam must share its lighting normal. */
const normals=geo.attributes.normal,n=new THREE.Vector3(),v=new THREE.Vector3();
for(let j=0;j<=rings;j++){const first=j===rings?skirt:j*step,last=first+seg;n.fromBufferAttribute(normals,first).add(v.fromBufferAttribute(normals,last)).normalize();normals.setXYZ(first,n.x,n.y,n.z);normals.setXYZ(last,n.x,n.y,n.z);}
/* Smooth per-vertex shading with organic rock/forest/snow mottling — no face facets, no altitude bands. */
const p=geo.attributes.position,nn=geo.attributes.normal,col=new THREE.Float32BufferAttribute(p.count*3,3),c=new THREE.Color(),rockC=new THREE.Color(),snowC=new THREE.Color(0xeef3f6),trees=[];
for(let i=0;i<p.count;i++){
const cx=p.getX(i),cy=p.getY(i),cz=p.getZ(i),up=nn.getY(i),q=cy/h;
if(cy<-6){c.set(0x3d4b35);}
else{
const n=vnoise(cx*.012+seed*2,cz*.012-seed),m=vnoise(cx*.048-seed,cz*.048+seed*1.7),fv=vnoise(cx*.16+seed,cz*.16-seed)-.5,qq=clamp(q,0,1);
const vegMix=clamp((up-.50)*2.6+(n-.4)*1.4+(.24-qq)*2.4,0,1);
c.set(m<.34?0x3a5534:m<.68?0x506b42:0x6b784b).offsetHSL(0,0,fv*.10);
rockC.set(m<.25?0x55595b:m<.55?0x6e6e6a:m<.78?0x837d73:0x989184).offsetHSL(0,0,fv*.13);
c.lerp(rockC,1-vegMix);
if(h>530){
const sn=vnoise(cx*.021+seed*5,cz*.021-seed*3);
const snow=clamp((qq-(.66+(sn-.5)*.17))*5.5,0,1)*clamp((up-.2)*2.8+(sn-.5)*.9,0,1);
if(snow>0)c.lerp(snowC,snow);
}}
col.setXYZ(i,c.r,c.g,c.b);
if(q>.008&&q<.26+(vnoise(cx*.012+seed*2,cz*.012-seed)-.5)*.10&&up>.58&&vnoise(cx*.0105+seed,cz*.0105-seed)>.44&&hash(i,seed*3.7)<.42)trees.push(cx,cy,cz);
}
geo.setAttribute('color',col);geo.userData.trees=trees;
return geo;}

/* Collision height field sampled from the actual mountain meshes. makeMountain() adds an angular
   ridge and a radius modulation (the visible base reaches ~1.5·r), so the old r-cone left the
   outer slopes without collision; at the runway end a ~130 m mountain had zero height. Each peak
   is rasterized once into a local height grid, and the collision follows the terrain that is drawn. */
const PEAK_MAP_N=192;
function buildMountainMap(geometry,r){
const pos=geometry.attributes.position.array,idx=geometry.index?geometry.index.array:null;
const R=r*1.85,N=PEAK_MAP_N,cell=2*R/N,data=new Float32Array(N*N).fill(-1e9);
const triCount=idx?idx.length/3:pos.length/9;
for(let t=0;t<triCount;t++){
const ia=idx?idx[t*3]*3:t*9,ib=idx?idx[t*3+1]*3:t*9+3,ic=idx?idx[t*3+2]*3:t*9+6;
const ax=pos[ia],ay=pos[ia+1],az=pos[ia+2],bx=pos[ib],by=pos[ib+1],bz=pos[ib+2],cx=pos[ic],cy=pos[ic+1],cz=pos[ic+2];
const i0=Math.max(0,Math.floor((Math.min(ax,bx,cx)+R)/cell)),i1=Math.min(N-1,Math.floor((Math.max(ax,bx,cx)+R)/cell));
const j0=Math.max(0,Math.floor((Math.min(az,bz,cz)+R)/cell)),j1=Math.min(N-1,Math.floor((Math.max(az,bz,cz)+R)/cell));
const den=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);if(Math.abs(den)<1e-9)continue;
for(let gj=j0;gj<=j1;gj++){const pz=-R+(gj+.5)*cell;for(let gi=i0;gi<=i1;gi++){
const px=-R+(gi+.5)*cell;
const w1=((bz-cz)*(px-cx)+(cx-bx)*(pz-cz))/den,w2=((cz-az)*(px-cx)+(ax-cx)*(pz-cz))/den,w3=1-w1-w2;
if(w1>=-1e-3&&w2>=-1e-3&&w3>=-1e-3){const y=w1*ay+w2*by+w3*cy,k=gj*N+gi;if(y>data[k])data[k]=y;}}}}
return {data,N,cell,R};}
function mountainGround(loc){
let h=MT_Y;
if(S?.field==='lpma')return h+madeiraHeight(loc);
if(S?.field==='mwh'||!MT_PEAK_MAPS)return h;
for(const mp of MT_PEAK_MAPS){
const dx=loc.x-mp.x,dz=loc.z-mp.z;
const mx=dx*mp.cos-dz*mp.sin,mz=dx*mp.sin+dz*mp.cos;
const gi=Math.floor((mx+mp.R)/mp.cell),gj=Math.floor((mz+mp.R)/mp.cell);
if(gi<0||gi>=mp.N||gj<0||gj>=mp.N)continue;
const y=mp.data[gj*mp.N+gi];
if(y>-1e8){const wy=MT_Y-3+y;if(wy>h)h=wy;}}
return h;}
/* Ground height for resting visuals: on Madeira it follows the rendered triangles and runway deck. */
function mountainGroundSurface(loc){
if(S?.field==='lpma')return MT_Y+madeiraSurfaceHeight(loc);
return mountainGround(loc);}

function updateWeatherFX(dt){
/* Local precipitation: rain/snow falls from the cloud deck downwards. Above the deck the
   camera-following rain volume must stay empty, otherwise it rains above the clouds. */
const below=CLOUDSCAPE?clamp((S.cloudDeck-S.pos.y)/150,0,1):1;
S.precipLocal=clamp(S.precip*below,0,1);
const active=S.precipLocal>.02,quality=S.quality==='low'?.4:S.quality==='medium'?.7:1;
rainLines.visible=active&&S.precipKind!=='snow';snowPoints.visible=active&&S.precipKind==='snow';
rainLines.position.copy(camera.position);snowPoints.position.copy(camera.position);
rainMat.opacity=S.precipLocal*.42;snowMat.opacity=S.precipLocal*.85;
const rn=Math.floor(RAIN_MAX*S.precipLocal*quality),sn=Math.floor(SNOW_MAX*S.precipLocal*quality);
rainGeo.setDrawRange(0,rn*2);snowGeo.setDrawRange(0,sn);
if(!S.paused){
const vx=-S.vel.x*dt,vz=-S.vel.z*dt;
for(let i=0;i<rn;i++){const j=i*3,k=i*6;let x=rainSeeds[j]+vx,y=rainSeeds[j+1]-(34+S.precip*22)*dt,z=rainSeeds[j+2]+vz;
if(y<-28){y=78;x=(Math.random()-.5)*160;z=(Math.random()-.5)*160;}if(x<-80)x+=160;else if(x>80)x-=160;if(z<-80)z+=160;else if(z>80)z-=160;
rainSeeds[j]=x;rainSeeds[j+1]=y;rainSeeds[j+2]=z;rainPos[k]=x;rainPos[k+1]=y;rainPos[k+2]=z;
rainPos[k+3]=x-S.vel.x*.022;rainPos[k+4]=y-2.1;rainPos[k+5]=z-S.vel.z*.022;}
rainGeo.attributes.position.needsUpdate=true;
for(let i=0;i<sn;i++){const j=i*3;snowSeeds[j]+=vx+Math.sin(S.time*1.7+i)*dt*.65;snowSeeds[j+1]-=(1.5+(i%7)*.12)*dt;snowSeeds[j+2]+=vz;
if(snowSeeds[j+1]<-30)snowSeeds[j+1]=65;if(snowSeeds[j]<-75)snowSeeds[j]+=150;else if(snowSeeds[j]>75)snowSeeds[j]-=150;if(snowSeeds[j+2]<-75)snowSeeds[j+2]+=150;else if(snowSeeds[j+2]>75)snowSeeds[j+2]-=150;}
snowGeo.attributes.position.needsUpdate=true;
if(!CLOUDSCAPE&&S.weather==='storm'&&inFlight()){S.nextLightning-=dt;if(S.nextLightning<=0){S.nextLightning=5+Math.random()*13;S.lightning=1;flash('#d9eaff',.48);applyEnvironment();
setTimeout(()=>{noiseBurst(1.5,180,45,.5);blip(42,1.1,'sine',.35);},450+Math.random()*900);}}}
if(S.lightning>0){S.lightning=Math.max(0,S.lightning-dt*2.6);flashEnvTimer-=dt;if(flashEnvTimer<=0){flashEnvTimer=.07;applyEnvironment();}}
}

export function initTerrain(){
mountainGroup = new THREE.Group();
mountainGroup.rotation.y=-carrier.heading*D2R;
mountainGroup.visible=false;
scene.add(mountainGroup);
grassTex = canvasTex(512,512,(g,w,h)=>{
g.fillStyle='#526c46';g.fillRect(0,0,w,h);
for(let i=0;i<18000;i++){const x=Math.random()*w,y=Math.random()*h,r=1+Math.random()*5;
g.fillStyle=['rgba(150,166,91,.12)','rgba(26,54,38,.22)','rgba(190,174,112,.10)','rgba(75,111,59,.25)'][i%4];
g.beginPath();g.ellipse(x,y,r*1.6,r*.65,Math.random()*Math.PI,0,Math.PI*2);g.fill();}
for(let i=0;i<1700;i++){const x=Math.random()*w,y=Math.random()*h;g.strokeStyle=Math.random()<.5?'rgba(181,190,115,.24)':'rgba(24,48,35,.28)';g.lineWidth=.7+Math.random();g.beginPath();g.moveTo(x,y);g.lineTo(x+(Math.random()-.5)*5,y-2-Math.random()*5);g.stroke();}
});
grassTex.wrapS=grassTex.wrapT=THREE.RepeatWrapping;
grassTex.repeat.set(18,18);
mountainGroundMat = new THREE.MeshStandardMaterial({color:0xffffff,map:grassTex,roughness:1});
islandShape = new THREE.Shape();
coastN = 96;
coastRadius = 3270;
for(let i=0;i<coastN;i++){const a=i/coastN*Math.PI*2,r=coastRadius*(1+.045*Math.sin(a*3+.4)+.028*Math.sin(a*7+1.2)+.016*Math.sin(a*11));
const px=Math.cos(a)*r,pz=Math.sin(a)*r;if(i===0)islandShape.moveTo(px,pz);else islandShape.lineTo(px,pz);}
islandShape.closePath();
landGeo = new THREE.ExtrudeGeometry(islandShape,{depth:24,bevelEnabled:false,curveSegments:2});
landGeo.rotateX(Math.PI/2);
mountainBase = new THREE.Mesh(landGeo,mountainGroundMat);
mountainBase.position.y=MT_Y;
mountainBase.receiveShadow=true;
mountainBase.castShadow=true;
mountainGroup.add(mountainBase);
coastGeo = new THREE.BufferGeometry();
coastPos = [];
coastCol = [];
coastIdx = [];
coastColor = new THREE.Color();
coastSeg = 160;
coastBands = [{r:1.0,y:MT_Y-.2,c:0x59644b},{r:1.035,y:MT_Y-38,c:0x6f6a4e},{r:1.075,y:MT_Y-125,c:0x82775b},{r:1.105,y:MT_Y-215,c:0x99876a},{r:1.12,y:3,c:0xb8a27a}];
for(let k=0;k<coastBands.length;k++)for(let i=0;i<=coastSeg;i++){
const a=i/coastSeg*Math.PI*2,b=coastBands[k],wav=1+.045*Math.sin(a*3+.4)+.028*Math.sin(a*7+1.2)+.016*Math.sin(a*11),r=coastRadius*b.r*wav;
coastPos.push(Math.cos(a)*r,b.y,Math.sin(a)*r);coastColor.set(b.c);coastColor.offsetHSL(.008*Math.sin(a*4+k),.025*Math.sin(a*9),.022*Math.sin(a*12+k));coastCol.push(coastColor.r,coastColor.g,coastColor.b);
if(k<coastBands.length-1&&i<coastSeg){const q=k*(coastSeg+1)+i,n=q+coastSeg+1;coastIdx.push(q,n,q+1,n,n+1,q+1);}}
coastGeo.setAttribute('position',new THREE.Float32BufferAttribute(coastPos,3));
coastGeo.setAttribute('color',new THREE.Float32BufferAttribute(coastCol,3));
coastGeo.setIndex(coastIdx);
coastGeo.computeVertexNormals();
coastMesh = new THREE.Mesh(coastGeo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96,side:THREE.DoubleSide}));
coastMesh.receiveShadow=true;
mountainGroup.add(coastMesh);
MT_PEAKS = [[-1800,-1100,760,720],[-900,950,650,570],[300,-1050,720,850],[1050,1300,800,980],[2100,-1080,700,760],[2600,1350,900,1100],[-2600,1200,850,900]];
MT_PEAK_MAPS = [];
mountainRock = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96,metalness:.02,emissive:0x14171c}); /* lifts the shaded sides */
MT_PEAKS.forEach(([s,lat,r,h],i)=>{const x=C_A.x+axLoc.x*s+axPerp.x*lat,z=C_A.z+axLoc.z*s+axPerp.z*lat,seed=i*1.73+.4;
const peak=new THREE.Group();peak.position.set(x,MT_Y-3,z);peak.rotation.y=i*.37;mountainGroup.add(peak);
const m=new THREE.Mesh(makeMountain(r,h,seed,MT_Y+12),mountainRock);m.castShadow=true;m.receiveShadow=true;peak.add(m);
{const tr=m.geometry.userData.trees,im=new THREE.InstancedMesh(new THREE.ConeGeometry(5,16,6),new THREE.MeshStandardMaterial({color:0x3c5c33,roughness:1,emissive:0x0c140a}),tr.length/3),o=new THREE.Object3D();
for(let k=0;k<tr.length/3;k++){o.position.set(tr[k*3],tr[k*3+1]+6,tr[k*3+2]);o.scale.setScalar(.7+hash(k,1)*.8);o.updateMatrix();im.setMatrixAt(k,o.matrix);}peak.add(im);}
MT_PEAK_MAPS.push(Object.assign(buildMountainMap(m.geometry,r),{x,z,cos:Math.cos(i*.37),sin:Math.sin(i*.37)}));
});
rwTex = canvasTex(512,4096,(g,w,h)=>{
g.fillStyle='#41484b';g.fillRect(0,0,w,h);
for(let i=0;i<9000;i++){g.fillStyle=Math.random()<.5?'rgba(255,255,255,.035)':'rgba(0,0,0,.06)';g.fillRect(Math.random()*w,Math.random()*h,3,3);}
g.fillStyle='#edf1eb';g.fillRect(14,0,8,h);g.fillRect(w-22,0,8,h);
for(let y=120;y<h;y+=180)g.fillRect(w/2-4,y,8,92);
for(let i=0;i<7;i++){g.fillRect(52+i*58,75,28,210);g.fillRect(52+i*58,h-285,28,210);}
g.font='bold 150px Arial';g.textAlign='center';g.fillText('26',w/2,455);
for(let y=650;y<h-400;y+=700){g.fillRect(65,y,70,20);g.fillRect(w-135,y,70,20);}});
runwayCenter = V3(C_A.x+axLoc.x*MT_LEN/2,MT_Y,C_A.z+axLoc.z*MT_LEN/2);
runwayAngle = -Math.atan2(axLoc.x,-axLoc.z);
runwayBase = new THREE.Mesh(new THREE.BoxGeometry(MT_WIDTH,1.2,MT_LEN),new THREE.MeshStandardMaterial({color:0x41484b,roughness:.9}));
runwayBase.position.copy(runwayCenter);
runwayBase.position.y-=.6;
runwayBase.rotation.y=runwayAngle;
runwayBase.receiveShadow=true;
mountainGroup.add(runwayBase);
runwayTop = new THREE.Mesh(new THREE.PlaneGeometry(MT_WIDTH,MT_LEN),new THREE.MeshStandardMaterial({map:rwTex,roughness:.86,metalness:.08}));
runwayTop.rotation.x=-Math.PI/2;
runwayTop.rotation.z=runwayAngle;
runwayTop.position.copy(runwayCenter);
runwayTop.position.y+=.08;
runwayTop.receiveShadow=true;
mountainGroup.add(runwayTop);
/* Night runway lighting: crisp lamp cores with a tight halo, denser edge lights,
   centreline/threshold/end rows, PAPI, approach lights and soft surface reflections. */
const rwGlowTex = canvasTex(128,128,(g,w,h)=>{
const gr=g.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);
gr.addColorStop(0,'rgba(255,255,255,1)');
gr.addColorStop(.055,'rgba(255,255,255,1)');
gr.addColorStop(.11,'rgba(255,255,255,.72)');
gr.addColorStop(.2,'rgba(255,255,255,.28)');
gr.addColorStop(.36,'rgba(255,255,255,.085)');
gr.addColorStop(.62,'rgba(255,255,255,.022)');
gr.addColorStop(1,'rgba(255,255,255,0)');
g.fillStyle=gr;g.fillRect(0,0,w,h);
});
const rwLight=(color,size,opacity)=>{
const l=new THREE.Sprite(new THREE.SpriteMaterial({map:rwGlowTex,color,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false}));
l.userData.light={col:new THREE.Color(color),size,opacity};
l.scale.setScalar(size);
return l;
};
const addRwLight=(s,lat,y,color,size,opacity)=>{
const l=rwLight(color,size,opacity);
l.position.set(C_A.x+axLoc.x*s+axPerp.x*lat,y,C_A.z+axLoc.z*s+axPerp.z*lat);
mountainGroup.add(l);mountainLights.push(l);
};
mountainLights = [];
for(let s=0;s<=MT_LEN;s+=60)for(const side of [-1,1])addRwLight(s,side*(MT_WIDTH/2+2),MT_Y+.55,0xffe3ad,5.0,.95);
for(let s=30;s<MT_LEN;s+=60)addRwLight(s,0,MT_Y+.45,0xfff4dc,3.4,.86);
for(let i=0;i<9;i++)addRwLight(2,-20+i*5,MT_Y+.52,0x39ff8a,4.8,.95);
for(let i=0;i<9;i++)addRwLight(MT_LEN-2,-20+i*5,MT_Y+.52,0xff382e,4.8,.95);
for(let i=0;i<4;i++)addRwLight(105,-36+i*3,MT_Y+.45,i<2?0xfff7e6:0xff3a2e,6.4,.98);
for(let s=-30;s>=-270;s-=30)addRwLight(s,0,MT_Y+.55,0xffd89e,4.4,.82);
for(const lat of [-10,-5,0,5,10])addRwLight(-300,lat,MT_Y+.55,0xffd89e,4.0,.78);
/* Soft warm reflection of the edge/centre rows on the runway surface and grass shoulder. */
const rwReflW=MT_WIDTH+16;
const rwReflTex=canvasTex(512,64,(g,w,h)=>{
g.fillStyle='#000';g.fillRect(0,0,w,h);
const glowLine=(cx,half,rgb,peak,broad)=>{
const gr=g.createLinearGradient(cx-half,0,cx+half,0);
gr.addColorStop(0,`rgba(${rgb},0)`);
gr.addColorStop(.28,`rgba(${rgb},${broad})`);
gr.addColorStop(.43,`rgba(${rgb},${peak*.45})`);
gr.addColorStop(.5,`rgba(${rgb},${peak})`);
gr.addColorStop(.57,`rgba(${rgb},${peak*.45})`);
gr.addColorStop(.72,`rgba(${rgb},${broad})`);
gr.addColorStop(1,`rgba(${rgb},0)`);
g.fillStyle=gr;g.fillRect(cx-half,0,half*2,h);
};
const toTexX=lat=>(lat+rwReflW/2)/rwReflW*w;
glowLine(toTexX(-(MT_WIDTH/2+2)),118,'255,206,142',.62,.065);
glowLine(toTexX(MT_WIDTH/2+2),118,'255,206,142',.62,.065);
glowLine(w/2,42,'255,234,196',.38,.035);
});
rwReflMat=new THREE.MeshBasicMaterial({map:rwReflTex,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,fog:false});
const rwRefl=new THREE.Mesh(new THREE.PlaneGeometry(rwReflW,MT_LEN),rwReflMat);
rwRefl.rotation.x=-Math.PI/2;rwRefl.rotation.z=runwayAngle;
rwRefl.position.set(runwayCenter.x,MT_Y+.13,runwayCenter.z);
rwRefl.renderOrder=2;mountainGroup.add(rwRefl);
const rwWashTex=rgb=>canvasTex(128,128,(g,w,h)=>{
const gr=g.createLinearGradient(0,0,0,h);
gr.addColorStop(0,`rgba(${rgb},0)`);
gr.addColorStop(.36,`rgba(${rgb},.16)`);
gr.addColorStop(.5,`rgba(${rgb},.85)`);
gr.addColorStop(.64,`rgba(${rgb},.16)`);
gr.addColorStop(1,`rgba(${rgb},0)`);
g.fillStyle=gr;g.fillRect(0,0,w,h);
g.globalCompositeOperation='destination-in';
const hm=g.createLinearGradient(0,0,w,0);
hm.addColorStop(0,'rgba(0,0,0,0)');
hm.addColorStop(.1,'rgba(0,0,0,.78)');
hm.addColorStop(.22,'rgba(0,0,0,1)');
hm.addColorStop(.78,'rgba(0,0,0,1)');
hm.addColorStop(.9,'rgba(0,0,0,.78)');
hm.addColorStop(1,'rgba(0,0,0,0)');
g.fillStyle=hm;g.fillRect(0,0,w,h);
});
rwWashMats=[];
const addRwWash=(s,tex,opacity)=>{
const mat=new THREE.MeshBasicMaterial({map:tex,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,fog:false});
mat.userData.washOpacity=opacity;
const mesh=new THREE.Mesh(new THREE.PlaneGeometry(MT_WIDTH+6,22),mat);
mesh.rotation.x=-Math.PI/2;mesh.rotation.z=runwayAngle;
mesh.position.set(C_A.x+axLoc.x*s,MT_Y+.135,C_A.z+axLoc.z*s);
mesh.renderOrder=2;mountainGroup.add(mesh);rwWashMats.push(mat);
};
addRwWash(3,rwWashTex('46,255,132'),.38);
addRwWash(MT_LEN-4,rwWashTex('255,52,40'),.36);
airportMat = new THREE.MeshStandardMaterial({color:0xb8c0bd,roughness:.8});
[[720,105,70,16,42],[790,115,34,24,30],[850,92,48,12,34]].forEach(([s,lat,w,h,d])=>{const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),airportMat);b.position.set(C_A.x+axLoc.x*s+axPerp.x*lat,MT_Y+h/2,C_A.z+axLoc.z*s+axPerp.z*lat);b.rotation.y=runwayAngle;b.castShadow=true;mountainGroup.add(b);});
treeTrunkGeo = new THREE.CylinderGeometry(.55,.9,5,6);
treeTrunkMat = new THREE.MeshStandardMaterial({color:0x514333,roughness:1});
pineMats = [0x244b36,0x31583b,0x3c6242,0x536743].map(color=>new THREE.MeshStandardMaterial({color,roughness:1}));
pineTiers = [new THREE.ConeGeometry(5.2,8,8),new THREE.ConeGeometry(4.3,7,8),new THREE.ConeGeometry(3.2,6,8)];
const treeCount=810,treeTrunkBatch=new THREE.InstancedMesh(treeTrunkGeo,treeTrunkMat,treeCount),pineBatches=pineTiers.map(geo=>new THREE.InstancedMesh(geo,new THREE.MeshStandardMaterial({color:0xffffff,roughness:1}),treeCount));
const treeDummy=new THREE.Object3D(),treeColor=new THREE.Color(),tierYs=[6,10.2,14.2];
for(let i=0,placed=0;placed<treeCount;i++){
const s=-850+Math.random()*3700,lat=(Math.random()<.5?-1:1)*(78+Math.random()*720),x=C_A.x+axLoc.x*s+axPerp.x*lat,z=C_A.z+axLoc.z*s+axPerp.z*lat;
if(s>650&&s<930&&Math.abs(lat)<225)continue;
const scale=.58+Math.random()*1.08,groundY=mountainGround(V3(x,MT_Y,z)),yaw=Math.random()*Math.PI;
treeDummy.position.set(x,groundY+2.5*scale,z);treeDummy.rotation.set(0,yaw,0);treeDummy.scale.setScalar(scale);treeDummy.updateMatrix();treeTrunkBatch.setMatrixAt(placed,treeDummy.matrix);
for(let j=0;j<3;j++){treeDummy.position.set(x,groundY+tierYs[j]*scale,z);treeDummy.rotation.set(0,yaw,0);treeDummy.scale.set(scale,scale*1.05,scale);treeDummy.updateMatrix();
pineBatches[j].setMatrixAt(placed,treeDummy.matrix);treeColor.set(pineMats[(i+j)%pineMats.length].color);pineBatches[j].setColorAt(placed,treeColor);}
placed++;}
treeTrunkBatch.instanceMatrix.needsUpdate=true;treeTrunkBatch.castShadow=true;treeTrunkBatch.receiveShadow=true;treeTrunkBatch.computeBoundingSphere();mountainGroup.add(treeTrunkBatch);
for(const batch of pineBatches){batch.instanceMatrix.needsUpdate=true;batch.castShadow=true;batch.receiveShadow=true;batch.computeBoundingSphere();mountainGroup.add(batch);}
for(let i=0;i<220;i++){
const s=-430+Math.random()*2700,side=Math.random()<.5?-1:1,lat=side*(MT_WIDTH*.5+24+Math.random()*115);
const x=C_A.x+axLoc.x*s+axPerp.x*lat,z=C_A.z+axLoc.z*s+axPerp.z*lat,r=.7+Math.random()*2.2;
const shrub=new THREE.Mesh(new THREE.IcosahedronGeometry(r,0),new THREE.MeshStandardMaterial({color:[0x344f36,0x597044,0x71694c][i%3],roughness:1}));
shrub.position.set(x,MT_Y+r*.35,z);shrub.scale.y=.48+Math.random()*.5;mountainGroup.add(shrub);
}
[[-7000,-5000,340,130],[8000,-6500,430,160],[-9000,5500,380,110]].forEach(([x,z,r,h])=>{
const m=new THREE.Mesh(makeMountain(r,h,x*.001+z*.002),mountainRock);m.position.set(x,-3,z);m.rotation.y=x*.0002;scene.add(m);
/* Irregular sloped shore: grass fades through sand into a pale wet edge. */
const shoreGeo=new THREE.BufferGeometry(),shorePos=[],shoreCol=[],shoreIdx=[],shoreC=new THREE.Color(),shoreSeg=96;
const shoreR=[.84,.93,1.02,1.10,1.16],shoreY=[5.2,3.8,2.1,.75,.15],shoreColors=[0x526c46,0x718052,0xb5a875,0xd1bd8b,0xe0ce9f];
for(let ring=0;ring<shoreR.length;ring++)for(let j=0;j<=shoreSeg;j++){
const a=j/shoreSeg*Math.PI*2,lobes=1+.052*Math.sin(a*5+x*.001)+.029*Math.sin(a*9+z*.001)+.014*Math.sin(a*15+x*.002),rr=r*shoreR[ring]*lobes;
shorePos.push(Math.cos(a)*rr,shoreY[ring]+.28*Math.sin(a*4+z*.003)*(ring===0?.8:.35),Math.sin(a)*rr);
shoreC.set(shoreColors[ring]);shoreC.offsetHSL(.008*Math.sin(a*3+ring),.035*Math.sin(a*7),.025*Math.sin(a*11+ring));shoreCol.push(shoreC.r,shoreC.g,shoreC.b);
if(ring<shoreR.length-1&&j<shoreSeg){const q=ring*(shoreSeg+1)+j,n=q+shoreSeg+1;shoreIdx.push(q,n,q+1,n,n+1,q+1);}}
shoreGeo.setAttribute('position',new THREE.Float32BufferAttribute(shorePos,3));shoreGeo.setAttribute('color',new THREE.Float32BufferAttribute(shoreCol,3));shoreGeo.setIndex(shoreIdx);shoreGeo.computeVertexNormals();
const shore=new THREE.Mesh(shoreGeo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.92,side:THREE.DoubleSide}));shore.position.set(x,-.1,z);shore.receiveShadow=true;scene.add(shore);
/* Broken foam line follows the uneven water edge. */
const foamPts=[];for(let j=0;j<=shoreSeg;j++){const a=j/shoreSeg*Math.PI*2,lobes=1+.052*Math.sin(a*5+x*.001)+.029*Math.sin(a*9+z*.001),rr=r*1.165*lobes;foamPts.push(V3(x+Math.cos(a)*rr,.28+.06*Math.sin(a*8),z+Math.sin(a)*rr));}
const foam=new THREE.Line(new THREE.BufferGeometry().setFromPoints(foamPts),new THREE.LineBasicMaterial({color:0xe6d7ae,transparent:true,opacity:.34}));scene.add(foam);
for(let i=0;i<18;i++){const a=i/18*Math.PI*2,rr=r*(.45+Math.random()*.42),p=new THREE.Mesh(new THREE.ConeGeometry(15+Math.random()*24,32+Math.random()*60,7),pineMats[i%pineMats.length]);p.position.set(x+Math.cos(a)*rr,12,z+Math.sin(a)*rr);scene.add(p);}
});
mist = [];
for(let i=0;i<10;i++){const s=sprite(0xffd9b8,1400,.09,false);
const a=Math.random()*Math.PI*2,d=7000+Math.random()*7000;
s.position.set(Math.cos(a)*d,25+Math.random()*45,Math.sin(a)*d);s.scale.set(1800,400,1);scene.add(s);mist.push(s);}
cloudTex = canvasTex(256,128,(g)=>{
for(let i=0;i<34;i++){const x=28+Math.random()*200,y=52+Math.random()*40,r=16+Math.random()*32;
const gr=g.createRadialGradient(x,y-r*.25,2,x,y,r);
gr.addColorStop(0,'rgba(255,255,255,.24)');gr.addColorStop(.55,'rgba(255,246,238,.12)');gr.addColorStop(1,'rgba(255,255,255,0)');
g.fillStyle=gr;g.beginPath();g.arc(x,y,r,0,7);g.fill();}});
clouds = [];
for(let i=0;i<36;i++){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:cloudTex,transparent:true,opacity:.6,depthWrite:false}));
const sc=600+Math.random()*1400;s.scale.set(sc,sc*.4,1);
s.position.set((Math.random()-.5)*22000,500+Math.random()*1700,(Math.random()-.5)*22000);scene.add(s);clouds.push(s);}
RAIN_MAX = 1400;
rainSeeds = new Float32Array(RAIN_MAX*3);
rainPos = new Float32Array(RAIN_MAX*6);
for(let i=0;i<RAIN_MAX;i++){rainSeeds[i*3]=(Math.random()-.5)*160;rainSeeds[i*3+1]=Math.random()*110-30;rainSeeds[i*3+2]=(Math.random()-.5)*160;}
rainGeo = new THREE.BufferGeometry();
rainGeo.setAttribute('position',new THREE.BufferAttribute(rainPos,3).setUsage(THREE.DynamicDrawUsage));
rainMat = new THREE.LineBasicMaterial({color:0xb9d9ef,transparent:true,opacity:0,depthWrite:false,blending:THREE.NormalBlending});
rainLines = new THREE.LineSegments(rainGeo,rainMat);
rainLines.frustumCulled=false;
rainLines.visible=false;
scene.add(rainLines);
SNOW_MAX = 900;
snowSeeds = new Float32Array(SNOW_MAX*3);
for(let i=0;i<SNOW_MAX*3;i++)snowSeeds[i]=(Math.random()-.5)*(i%3===1?100:150);
snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute('position',new THREE.BufferAttribute(snowSeeds,3).setUsage(THREE.DynamicDrawUsage));
snowMat = new THREE.PointsMaterial({map:glowTex,color:0xe8f4ff,size:.55,transparent:true,opacity:0,depthWrite:false,sizeAttenuation:true});
snowPoints = new THREE.Points(snowGeo,snowMat);
snowPoints.frustumCulled=false;
snowPoints.visible=false;
scene.add(snowPoints);
flashEnvTimer = 0;
}

const tC=new THREE.Color(),tC2=new THREE.Color();
function mixEnv(a,b,t){const o={};for(const k in a)o[k]=tC.set(a[k]).lerp(tC2.set(b[k]),t).getHex();return o;}
/* A carrier turns into the wind to recover aircraft: keep the wind within a few degrees of the landing course. */
export function alignWind(){
if(isMountain()||S.windManual||!Number.isFinite(course))return;
if(Math.abs(((S.windDir-course+540)%360)-180)>8)S.windDir=(Math.round(course+(Math.random()-.5)*12)+360)%360;
oceanUni.uWindDir.value=S.windDir*D2R;}
function applyWeatherPreset(name,silent){
const p=WEATHER[name];if(!p)return;
S.weather=name;S.wind=p.wind;S.sea=p.sea;S.visibility=p.visibility;S.precip=p.precip;S.turbulence=p.turbulence;
S.cloudCover=p.cloudCover;S.haze=p.haze;S.temp=p.temp;S.qnh={clear:1018,rain:1004,storm:992,fog:1022,snow:1008,night:1015}[name]||1013;S.precipKind=p.kind||'rain';S.wet=p.wet||0;
if(p.hour!==undefined)S.hour=p.hour;S.nextLightning=4+Math.random()*8;
$('weatherSel').value=name;
S.windManual=false;alignWind();
oceanUni.uSea.value=S.sea;oceanUni.uWindDir.value=S.windDir*D2R;applyEnvironment();
if(silent)return;
const label=$('weatherSel').selectedOptions[0]?.textContent||name;say('Погода: '+label,'good');
if(name==='storm')radio('ВЫШКА','Внимание, гроза в районе посадки. Шквалы и сильная турбулентность.','Caution, thunderstorm and severe turbulence.','warn');}
function randomWeather(silent,hour){const keys=Object.keys(WEATHER);
S.windDir=Math.floor(Math.random()*360);if(hour)S.hour=Math.round((5.5+Math.random()*16)*10)/10;
applyWeatherPreset(keys[Math.floor(Math.random()*keys.length)],silent);}
function applyEnvironment(){
const elev=Math.sin((S.hour-5.5)/13.5*Math.PI)*72;
const az=90+(S.hour-6)/13*180;
const sd=V3(Math.sin(az*D2R)*Math.cos(elev*D2R),Math.sin(elev*D2R),-Math.cos(az*D2R)*Math.cos(elev*D2R)).normalize();
const night=clamp(-elev/8,0,1),setF=clamp(1-Math.abs(elev-12)/20,0,1);
let env=mixEnv(C_DAY,C_SET,setF);env=mixEnv(env,C_NIGHT,night);
const overcast=clamp(S.cloudCover*.58+S.precip*.16,0,.72);
env=mixEnv(env,{zen:0x263442,mid:0x43515d,low:0x69747c,hor:0x899299,sun:0xc8d5df,fog:0x6f7e88,deep:0x071a26,shal:0x244a50},overcast);
skyUni.uZen.value.set(env.zen);skyUni.uMid.value.set(env.mid);skyUni.uLow.value.set(env.low);skyUni.uHor.value.set(env.hor);
skyUni.uSunCol.value.set(env.sun);skyUni.uSunDir.value.copy(sd);skyUni.uNight.value=night;skyUni.uFog.value.set(env.fog);
oceanUni.uSunDir.value.copy(sd);oceanUni.uSunCol.value.set(env.sun);
oceanUni.uZen.value.set(env.zen);oceanUni.uMid.value.set(env.mid);oceanUni.uLow.value.set(env.low);oceanUni.uHor.value.set(env.hor);
oceanUni.uDeep.value.set(env.deep);oceanUni.uShal.value.set(env.shal);
oceanUni.uFog.value.set(env.fog);oceanUni.uNight.value=night;
scene.fog.color.set(env.fog);scene.fog.density=clamp(1.6/S.visibility*S.haze,.000035,.008);oceanUni.uFogD.value=scene.fog.density;
sun.position.copy(sd).multiplyScalar(5000);sun.target.position.copy(carrier.pos);
sun.color.set(env.sun);sun.intensity=(clamp(Math.sin(elev*D2R),0,1)*2.9+.05)*(1-S.cloudCover*.68)+S.lightning*3;
rim.intensity=lerp(.5,.2,night)+S.lightning*5;
hemi.color.set(env.hor);hemi.groundColor.set(0x14536a);hemi.intensity=lerp(1.0,.24,night)*(1-S.cloudCover*.22)+S.lightning*2;
amb.intensity=lerp(.3,.12,night);
renderer.toneMappingExposure=lerp(1.05,.94,night)+S.lightning*.25;
winMat.emissiveIntensity=.3+night*1.7;
edgeLights.forEach(s=>s.material.opacity=.16+night*.84);
floodCones.forEach(c=>c.material.opacity=night*.075);
mastLight.material.opacity=.3+night*.7;
const runwayOn=clamp(night*1.15,0,1);
mountainLights.forEach(l=>{const u=l.userData.light;l.visible=runwayOn>.002;if(!l.visible)return;l.material.opacity=u.opacity*(.04+runwayOn*.96);l.material.color.copy(u.col);const size=u.size*(.5+runwayOn*.5);l.scale.set(size,size,1);});
if(rwReflMat)rwReflMat.opacity=runwayOn*.62;
if(rwWashMats)rwWashMats.forEach(m=>{m.opacity=runwayOn*m.userData.washOpacity;});
sunGlow.position.copy(sd).multiplyScalar(16000);sunGlow.material.opacity=(1-night)*.5*(1-S.cloudCover*.8);sunGlow.material.color.set(env.sun);
sunCore.position.copy(sd).multiplyScalar(15800);sunCore.material.opacity=(1-night)*.85*(1-S.cloudCover*.9);
sunHalo.position.copy(sd).multiplyScalar(16200);sunHalo.material.opacity=(1-night)*.16*(1-S.cloudCover*.8);sunHalo.material.color.set(env.low);
clouds.forEach((c,i)=>{c.visible=!CLOUDSCAPE&&i<Math.round(S.cloudCover*clouds.length);c.material.opacity=lerp(.35+S.cloudCover*.55,.14+S.cloudCover*.3,night);c.material.color.set(S.cloudCover>.75?0x8b96a2:setF>.3?0xffd8c0:0xffffff);});
mist.forEach(m=>{m.visible=!CLOUDSCAPE;m.material.opacity=lerp(.09,.04,night)*S.haze*(1+(20000/S.visibility-1)*.25);m.material.color.set(env.hor);});
deck.material.roughness=lerp(.88,.24,S.wet);deck.material.metalness=lerp(.08,.38,S.wet);strip.material.roughness=lerp(.9,.2,S.wet);strip.material.metalness=S.wet*.3;
renderer.shadowMap.needsUpdate=true;syncPanel();}

export function initEnvironment(){applyEnvironment();}

export {mountainGroup,MT_PEAKS,mountainGround,mountainGroundSurface,runwayAngle,mist,clouds,rainLines,snowPoints,updateWeatherFX,applyWeatherPreset,randomWeather,applyEnvironment};
