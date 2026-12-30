/* Moses Lake, Grant County Intl (KMWH). Runway ends from FAA data as published by AirNav (Dec 2026). */
import * as THREE from 'three';
import {$,D2R,R2D} from './config.js';
import {S,MT_Y,setField,isMountain} from './state.js';
import {scene} from './render.js';
import {sternW,axWorld,axRight,aimW,carrier} from './carrier.js';
import {mountainGroup} from './environment.js';
import {resetFlight} from './flight.js';
import {buildMadeira} from './madeira.js';

/* [name, name of far end, lat°, lat', lon°, lon', lat°, lat', lon°, lon', width m]; the first end of 32R is the origin */
const RWY=[['32R','14L',47,11.425585,119,18.590360,47,13.539455,119,19.590510,61],
['4','22',47,11.803915,119,19.975542,47,12.766397,119,18.018303,30],
['9','27',47,13.059987,119,19.012835,47,12.880398,119,18.210065,27],
['18','36',47,12.496772,119,19.790743,47,11.976743,119,20.040857,23],
['14R','32L',47,13.441488,119,19.807462,47,12.981838,119,19.589787,23]];
const HDG=342;
let group=null,papi=[],baseHdg=null; /* read lazily: the carrier is created later than this module */

/* metres along runway 32R and to the right of it */
function local(la,lam,lo,lom){
const n=((la+lam/60)-(47+11.425585/60))*111132,e=-((lo+lom/60)-(119+18.590360/60))*111320*Math.cos(47.2*D2R),h=HDG*D2R;
return [e*Math.sin(h)+n*Math.cos(h),e*Math.cos(h)-n*Math.sin(h)];}

function speckle(base,n,repeat){const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
g.fillStyle=base;g.fillRect(0,0,256,256);let r=11;const rnd2=()=>(r=(r*16807)%2147483647)/2147483647;
for(let i=0;i<n;i++){g.fillStyle=rnd2()<.5?'rgba(60,45,20,.13)':'rgba(255,240,200,.11)';const s=2+rnd2()*rnd2()*22;g.beginPath();g.arc(rnd2()*256,rnd2()*256,s,0,7);g.fill();}
const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repeat,repeat);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;}

function paint(len,w,a,b){
const c=document.createElement('canvas');c.width=256;c.height=2048;const g=c.getContext('2d'),m=2048/len,k=256/w;
g.fillStyle='#565a5d';g.fillRect(0,0,256,2048);
g.fillStyle='rgba(0,0,0,.12)';for(let y=0;y<2048;y+=14)g.fillRect(0,y,256,1);g.fillRect(64,0,1,2048);g.fillRect(192,0,1,2048);
for(const y of [2048-420*m,420*m])for(let i=0;i<240;i++){g.fillStyle='rgba(10,10,10,.10)';g.fillRect(128+(i%2?1:-1)*(3+(i*37)%11)*k-2,y+((i*97)%400-200)*m,3,18+(i*13)%40);}
g.fillStyle='#e8eaec';g.fillRect(4,0,4,2048);g.fillRect(248,0,4,2048);
for(let d=150;d<len-150;d+=60)g.fillRect(128-.45*k,2048-(d+30)*m,.9*k,30*m);
for(const [name,flip] of [[a,false],[b,true]]){g.save();if(flip){g.translate(256,2048);g.rotate(Math.PI);}
for(let i=0;i<6;i++)for(const s of [-1,1])g.fillRect(128+s*(12+i*18)-5,2048-36*m,10,30*m);
g.save();g.translate(128,2048-62*m);g.scale(1,Math.max(1,18*m/44));g.font='bold 56px sans-serif';g.textAlign='center';g.fillText(name,0,0);g.restore();
for(const s of [-1,1])g.fillRect(128+s*9*k-3*k,2048-345*m,6*k,45*m); /* aiming point */
g.restore();}
const t=new THREE.CanvasTexture(c);t.anisotropy=8;return t;}

function build(){
group=new THREE.Group();scene.add(group);
loadOsm(group);
scenery(group);
/* the group is in runway coordinates: x to the right of 32R, -z along it */
const flat=(geo,mat,x,s,y,yaw=0)=>{const o=new THREE.Mesh(geo,mat);o.rotation.x=-Math.PI/2;
const holder=new THREE.Group();holder.add(o);holder.position.set(x,y,-s);holder.rotation.y=-yaw;group.add(holder);return o;};
flat(new THREE.PlaneGeometry(26000,26000),std(0xffffff,{map:speckle('#8d8462',900,60)}),0,2000,-.6).renderOrder=-20;
RWY.forEach((r,i)=>{const p=local(r[2],r[3],r[4],r[5]),q=local(r[6],r[7],r[8],r[9]),ds=q[0]-p[0],dx=q[1]-p[1],len=Math.hypot(ds,dx);
/* mown grass around the runway, then the runway itself */
decal(flat(new THREE.PlaneGeometry(r[10]+90,len+120),std(0x6f7f45),(p[1]+q[1])/2,(p[0]+q[0])/2,0,Math.atan2(dx,ds)),-15);
decal(flat(new THREE.PlaneGeometry(r[10],len),new THREE.MeshStandardMaterial({map:paint(len,r[10],r[0],r[1]),roughness:.9}),(p[1]+q[1])/2,(p[0]+q[0])/2,0,Math.atan2(dx,ds)),-11+(RWY.length-i)*.1);});
const lamp=new THREE.BoxGeometry(.7,.5,.7),white=new THREE.MeshBasicMaterial({color:0xfff1d0});
for(let s=0;s<=4116;s+=60)for(const x of [-32,32]){const o=new THREE.Mesh(lamp,white);o.position.set(x,.25,-s);group.add(o);}
for(let s=-30;s>=-420;s-=30){const o=new THREE.Mesh(lamp,white);o.scale.set(5,1,1);o.position.set(0,.4,-s);group.add(o);} /* approach lights */
papi=[0,1,2,3].map(i=>{const o=new THREE.Mesh(new THREE.BoxGeometry(2.4,1.2,1.2),new THREE.MeshBasicMaterial({color:0xffffff}));o.position.set(-40-i*6,.8,-300);group.add(o);return o;});}

/* Taxiways, aprons, buildings and the tower from an OpenStreetMap export (assets/kmwh.geojson, ODbL). */
/* ground decals: drawn right after the soil, before every solid object */
const decal=(mesh,order)=>{mesh.material.depthTest=false;mesh.material.depthWrite=false;mesh.renderOrder=order;return mesh;};
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const std=(color,extra)=>new THREE.MeshStandardMaterial({color,roughness:1,side:THREE.DoubleSide,...extra});
function instances(target,geo,color,list){const m=new THREE.InstancedMesh(geo,std(color,{roughness:.8}),list.length),o=new THREE.Object3D();
list.forEach(([x,y,s,yaw,sx,sy,sz],i)=>{o.position.set(x,y,-s);o.rotation.set(0,yaw,0);o.scale.set(sx,sy,sz);o.updateMatrix();m.setMatrixAt(i,o.matrix);});
m.frustumCulled=false;target.add(m);return m;}
/* illustrative countryside (not from the map): irrigation circles, section roads, the lake, farms, town, hills */
function scenery(target){
const add=(geo,color,x,s,order)=>{const m=decal(new THREE.Mesh(geo,std(color)),order);m.rotation.x=-Math.PI/2;m.position.set(x,0,-s);target.add(m);return m;};
const clear=(x,s)=>Math.abs(x)<1700&&s>-2600&&s<6200;
const crops=[0x5f7f3a,0x759446,0xa89a55,0x8a6f45,0x4f6f38],circle=new THREE.CircleGeometry(380,40);
for(let x=-8800;x<=8800;x+=820)for(let s=-7200;s<=11200;s+=820)if(!clear(x,s)&&rnd()<.55)add(circle,crops[Math.floor(rnd()*crops.length)],x,s,-18);
for(let k=-9840;k<=9840;k+=1640){
for(const [a,b] of [[-7600,-2700],[6300,11600]])add(new THREE.PlaneGeometry(9,b-a),0x4a4a48,k+410,(a+b)/2,-17);
if(Math.abs(k+410)>1800)add(new THREE.PlaneGeometry(9,8900),0x4a4a48,k+410,1800,-17);}
for(const [x,s,rx,rs] of [[-4300,-1500,900,1900],[-5100,900,600,1500],[-3600,-3900,1100,800]]){const l=add(new THREE.CircleGeometry(1,48),0x2a678c,x,s,-16);l.material.roughness=.18;l.material.metalness=.45;l.scale.set(rx,rs,1);}
const houses=[],roofs=[],trees=[];
for(let i=0;i<420;i++){const x=-2600-rnd()*1900,s=-5200+rnd()*2600,w=10+rnd()*14,h=4+rnd()*5,yaw=rnd()<.5?0:Math.PI/2;
houses.push([x,h/2,s,yaw,w,h,w*.7]);roofs.push([x,h+1,s,yaw,w*1.05,2,w*.75]);}
for(let i=0;i<1400;i++){const x=(rnd()-.5)*15000,s=-6000+rnd()*16000;if(clear(x,s))continue;const h=6+rnd()*7;
for(let j=0;j<3;j++)trees.push([x+j*9+rnd()*5,h/2,s+rnd()*14,0,h*.35,h,h*.35]);}
const box=new THREE.BoxGeometry(1,1,1);
instances(target,box,0xd8d2c4,houses);instances(target,box,0x8a4b3a,roofs);
instances(target,new THREE.ConeGeometry(1,1,7),0x3f5a32,trees);
const hills=[];for(let i=0;i<46;i++){const a=i/46*Math.PI*2+rnd()*.1,r=10500+rnd()*1200,h=220+rnd()*380;
hills.push([Math.sin(a)*r,h/2-3,2000+Math.cos(a)*r,0,800+rnd()*900,h,800+rnd()*900]);}
instances(target,new THREE.ConeGeometry(1,1,9),0x8b7f63,hills);}
/* stored airliners parked on the OpenStreetMap aprons */
function parked(target,spots){
const tube=new THREE.CylinderGeometry(1.9,1.9,30,10).rotateX(Math.PI/2),nose=new THREE.ConeGeometry(1.9,5,10).rotateX(-Math.PI/2);
const at=(y,ds,sx=1,sy=1,sz=1)=>spots.map(([x,s])=>[x,y,s+ds,0,sx,sy,sz]);
instances(target,tube,0xeef1f4,at(4,0));instances(target,nose,0xeef1f4,at(4,17.5));
instances(target,new THREE.BoxGeometry(32,.4,4.5),0xc9cfd5,at(3.4,-1));
instances(target,new THREE.BoxGeometry(12,.35,3),0xc9cfd5,at(4.4,-13.5));
instances(target,new THREE.BoxGeometry(.5,7,4),0x1f6f8f,at(8.5,-13.5));}
const inside=([x,s],ring)=>{let c=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [a,b]=ring[i],[d,e]=ring[j];
if((b>s)!==(e>s)&&x<(d-a)*(s-b)/(e-b)+a)c=!c;}return c;};

async function loadOsm(target){
let data;
try{const r=await fetch('assets/kmwh.geojson');if(!r.ok)throw new Error(r.status);data=await r.json();}
catch(err){console.warn('KMWH: нет assets/kmwh.geojson, аэродром без рулёжек и зданий',err);return;}
/* [right of 32R, metres along it] */
const xy=([lon,lat])=>{const n=(lat-(47+11.425585/60))*111132,e=(lon+(119+18.590360/60))*111320*Math.cos(47.2*D2R),h=HDG*D2R;
return [e*Math.cos(h)-n*Math.sin(h),e*Math.sin(h)+n*Math.cos(h)];};
const taxi=[],line=[],spots=[],blue=[];
const ribbon=(out,a,b,w,y)=>{const dx=b[0]-a[0],ds=b[1]-a[1],l=Math.hypot(dx,ds);if(l<.01)return;
const ux=dx/l,us=ds/l,e=w*.35,px=-us*w/2,ps=ux*w/2,p=[a[0]-ux*e,a[1]-us*e],q=[b[0]+ux*e,b[1]+us*e];
for(const [x,s] of [[p[0]+px,p[1]+ps],[p[0]-px,p[1]-ps],[q[0]+px,q[1]+ps],[q[0]+px,q[1]+ps],[p[0]-px,p[1]-ps],[q[0]-px,q[1]-ps]])out.push(x,y,-s);};
const shape=rings=>{const path=r=>r.map(c=>new THREE.Vector2(...xy(c)));const s=new THREE.Shape(path(rings[0]));
rings.slice(1).forEach(r=>s.holes.push(new THREE.Path(path(r))));return s;};
const mat=(color,extra)=>new THREE.MeshStandardMaterial({color,roughness:.92,side:THREE.DoubleSide,...extra});
const apronMat=mat(0x77797a),roofs=[0x8f4a3c,0x3f6073,0x7d8388,0x5c6e55].map(c=>mat(c,{roughness:.6})),hangarMat=mat(0xb9bec2),terminalMat=mat(0xc9b89a);
for(const f of data.features){
const kind=f.properties.aeroway,g=f.geometry;
if(kind==='taxiway'&&g.type==='LineString')for(let i=1;i<g.coordinates.length;i++){
const a=xy(g.coordinates[i-1]),b=xy(g.coordinates[i]);ribbon(taxi,a,b,18,-.13);ribbon(line,a,b,.5,-.11);
const d=Math.hypot(b[0]-a[0],b[1]-a[1]);for(let u=0;u<d;u+=30)for(const e of [-10,10])blue.push([a[0]+(b[0]-a[0])*u/d-(b[1]-a[1])/d*e,.25,a[1]+(b[1]-a[1])*u/d+(b[0]-a[0])/d*e,0,.45,.5,.45]);}
const polys=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];
for(const rings of polys){
if(kind==='apron'){const m=new THREE.Mesh(new THREE.ShapeGeometry(shape(rings)).rotateX(-Math.PI/2),apronMat);target.add(decal(m,-14));
/* sample a grid inside the apron for parking spots */
const pts=rings[0].map(xy),xs=pts.map(p=>p[0]),ss=pts.map(p=>p[1]);
for(let x=Math.min(...xs)+30;x<Math.max(...xs)-30;x+=58)for(let s=Math.min(...ss)+30;s<Math.max(...ss)-30;s+=72)
if(spots.length<90&&rnd()<.45&&[[x,s],[x-22,s],[x+22,s],[x,s-22],[x,s+22]].every(q=>inside(q,pts)))spots.push([x,s]);}
else if(kind==='hangar'||kind==='terminal')target.add(new THREE.Mesh(new THREE.ExtrudeGeometry(shape(rings),{depth:kind==='hangar'?11:8,bevelEnabled:false}).rotateX(-Math.PI/2),kind==='hangar'?[roofs[target.children.length%roofs.length],hangarMat]:[roofs[0],terminalMat]));}
if(kind==='tower'&&g.type==='Point'){const [x,s]=xy(g.coordinates);
const shaft=new THREE.Mesh(new THREE.CylinderGeometry(3,4,30,12),terminalMat);shaft.position.set(x,15,-s);
const cab=new THREE.Mesh(new THREE.CylinderGeometry(7,5,6,8),mat(0x2b4a5e,{metalness:.5,roughness:.25}));cab.position.set(x,33,-s);target.add(shaft,cab);}}
for(const [pts,color] of [[taxi,0x55595c],[line,0xd9b52a]]){const geo=new THREE.BufferGeometry();
geo.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));geo.computeVertexNormals();
target.add(decal(new THREE.Mesh(geo,mat(color)),color===0x55595c?-13:-12));}
if(spots.length)parked(target,spots);
instances(target,new THREE.BoxGeometry(1,1,1),0x2f7bff,blue).material=new THREE.MeshBasicMaterial({color:0x3f8cff});}

/* called by resetFlight, before the carrier frame is updated */
const HEADING={mwh:HDG,lpma:45};
const current=()=>isMountain()&&HEADING[S.field]?S.field:null;
export function fieldFrame(){
const id=current(),h=id?HEADING[id]:0;
setField(id);if(baseHdg===null)baseHdg=carrier.heading;
carrier.heading=baseHdg+(id?h-259:0);
if(id&&!S.windManual&&!(Math.abs(((S.windDir-h+540)%360)-180)<30))S.windDir=(h-5+360)%360;}

const built={};
/* called after the frame is updated */
export function showField(){
const id=current();
document.body.classList.toggle('mwh',id==='mwh');
if(id&&!built[id]){if(id==='mwh'){build();built.mwh={group,papi};}else{built.lpma=buildMadeira(paint);scene.add(built.lpma.group);}}
for(const k in built)built[k].group.visible=k===id;
if(!id)return;
({group,papi}=built[id]);
mountainGroup.visible=false;
group.position.copy(sternW);group.position.y=MT_Y;group.rotation.y=Math.atan2(-axWorld.x,-axWorld.z);}

/* PAPI: two white and two red on the 3.5° glide path used by the simulator */
export function updatePapi(){
if(!group?.visible)return;
const t=S.pos.clone().sub(aimW),d=Math.max(1,-t.dot(axWorld)),a=Math.atan2(t.y,d)*R2D;
papi.forEach((o,i)=>o.material.color.set(a>[4,3.67,3.33,3][i]?0xffffff:0xff2a1e));}

/* which field a start card belongs to */
$('briefing').addEventListener('click',e=>{const b=e.target.closest('button.mcard,#startMission');if(!b)return;
S.field=b.dataset.field||null;S.gate=!!b.dataset.gate;if(b.dataset.start)resetFlight(b.dataset.start);},true);
