import * as THREE from 'three';
import {V3} from './config.js';
import {S,isMountain} from './state.js';
import {scene,sprite,seaHeight} from './render.js';
import {jet} from './aircraft.js';
import {mountainGroundSurface} from './environment.js';
import {wToCarrier,DECK_Y} from './carrier.js';

export const P_POOL=[];
let pIdx=0;

function spawnP(pos,vel,color,size,life,grav=0,grow=0,base=1,add=true){
const p=P_POOL[pIdx++%P_POOL.length];p.s.visible=true;p.s.position.copy(pos);p.vel.copy(vel);
p.s.material.color.set(color);p.s.material.blending=add?THREE.AdditiveBlending:THREE.NormalBlending;
p.s.scale.setScalar(size);p.life=life;p.max=life;p.grav=grav;p.grow=grow;p.base=base;p.s.material.opacity=base;return p;}
export const WRECKAGE=[];
const _wreckM=new THREE.Matrix4(),_wreckP=V3();
/* Sample the actual geometry of a wreck piece (in its group-local frame) and a compact set of
   extreme points around it, so it can rest on the terrain without sinking into it. */
function wreckSamples(g){
const pts=[],v=new THREE.Vector3();
g.updateMatrixWorld(true);
g.traverse(m=>{
if(!m.isMesh||!m.geometry||!m.geometry.attributes||!m.geometry.attributes.position)return;
const pa=m.geometry.attributes.position,step=Math.max(1,Math.floor(pa.count/160));
for(let i=0;i<pa.count;i+=step){v.fromBufferAttribute(pa,i).applyMatrix4(m.matrixWorld);pts.push(v.x,v.y,v.z);}
/* Large flat panels (wings, stabilisers) have only corner vertices; add interior contacts so a
   terrain bump cannot poke through the middle of a wing that spans several terrain cells. */
const idx=m.geometry.index,triCount=idx?Math.floor(idx.length/3):Math.floor(pa.count/3),tstep=Math.max(1,Math.floor(triCount/600));
const va=new THREE.Vector3(),vb=new THREE.Vector3(),vc=new THREE.Vector3();
for(let t=0;t<triCount;t+=tstep){
const ia=idx?idx.getX(t*3):t*3,ib=idx?idx.getX(t*3+1):t*3+1,ic=idx?idx.getX(t*3+2):t*3+2;
va.fromBufferAttribute(pa,ia).applyMatrix4(m.matrixWorld);vb.fromBufferAttribute(pa,ib).applyMatrix4(m.matrixWorld);vc.fromBufferAttribute(pa,ic).applyMatrix4(m.matrixWorld);
const dab=va.distanceTo(vb),dbc=vb.distanceTo(vc),dca=vc.distanceTo(va);
if(Math.max(dab,dbc,dca)<2.5)continue;
v.copy(va).add(vb).add(vc).multiplyScalar(1/3);pts.push(v.x,v.y,v.z);
if(dab>2.5){v.copy(va).add(vb).multiplyScalar(.5);pts.push(v.x,v.y,v.z);}
if(dbc>2.5){v.copy(vb).add(vc).multiplyScalar(.5);pts.push(v.x,v.y,v.z);}
if(dca>2.5){v.copy(vc).add(va).multiplyScalar(.5);pts.push(v.x,v.y,v.z);}
}
});
let radius=0;
for(let i=0;i<pts.length;i+=3)radius=Math.max(radius,Math.hypot(pts[i],pts[i+1],pts[i+2]));
return {pts:new Float32Array(pts),radius};
}
/* The wreck is built from the aircraft's own parts: broken fuselage, wings, tail, engines and gear. */
function spawnWreckage(pos,water=false){
const q=jet.g.quaternion;
const scorch=o=>o.traverse(m=>{if(m.isMesh){m.geometry=m.geometry.clone();m.material=m.material.clone();m.material.side=THREE.DoubleSide;
if(m.material.color)m.material.color.multiplyScalar(.55);m.material.roughness=.85;m.castShadow=true;}});
/* cut the fuselage into three torn sections along the lathe axis */
const slice=(lo,hi)=>{const src=jet.fus.geometry,p=src.attributes.position,ix=src.index.array,keep=[];
for(let i=0;i<ix.length;i+=3){const a=ix[i],b=ix[i+1],c=ix[i+2],y=(p.getY(a)+p.getY(b)+p.getY(c))/3,
tear=1.2*Math.sin(7*Math.atan2(p.getZ(a),p.getX(a)));if(y>lo+tear&&y<=hi+tear)keep.push(a,b,c);}
const m=jet.fus.clone();m.visible=true;scorch(m);m.geometry.setIndex(keep);return m;};
const parts={nose:[slice(4.5,99)],body:[slice(-5,4.5)],tail:[slice(-99,-5)],wingL:[],wingR:[]},loose=[];
for(const child of jet.g.children){
if(child===jet.fus||child.isSprite)continue;
const gear=child===jet.gearN||child===jet.gearL||child===jet.gearR;
if(gear&&!child.visible)continue;
const c=child.clone(true);scorch(c);c.updateMatrixWorld(true);
const mid=new THREE.Box3().setFromObject(c).getCenter(new THREE.Vector3());
if(gear||jet.engines.some(f=>f.parent===child))loose.push([c]);
else (mid.z>9?parts.tail:mid.x<-1.3?parts.wingL:mid.x>1.3?parts.wingR:parts.body).push(c);}
const spread={nose:[0,-9],body:[0,0],tail:[0,9],wingL:[-9,1],wingR:[9,1]};
const add=(list,out,rest,fire)=>{if(!list.length)return;
const g=new THREE.Group();list.forEach(o=>g.add(o));g.updateMatrixWorld(true);
const mid=new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3());list.forEach(o=>o.position.sub(mid));
const sample=wreckSamples(g);
g.position.copy(mid).applyQuaternion(q).add(pos);g.quaternion.copy(q);scene.add(g);
const vel=S.vel.clone().multiplyScalar(.16);vel.y=7+Math.random()*9;
vel.add(V3(out[0]+(Math.random()-.5)*7,0,out[1]+(Math.random()-.5)*7).applyQuaternion(q));
const yaw=new THREE.Euler().setFromQuaternion(q,'YXZ').y+(Math.random()-.5)*1.4;
WRECKAGE.push({mesh:g,vel,spin:V3((Math.random()-.5)*2.5,(Math.random()-.5)*2.5,(Math.random()-.5)*3),life:Infinity,max:Infinity,
flat:new THREE.Quaternion().setFromEuler(new THREE.Euler((Math.random()-.5)*.12,yaw,(Math.random()-.5)*.16,'YXZ')),
pts:sample.pts,radius:sample.radius,
rest:water?-.2:rest,water,fire:fire&&!water,smokeTimer:Math.random()*.3,fireTimer:0});};
add(parts.nose,spread.nose,1.3,false);add(parts.body,spread.body,1.4,true);add(parts.tail,spread.tail,1.2,true);
add(parts.wingL,spread.wingL,.4,true);add(parts.wingR,spread.wingR,.4,false);
loose.forEach((l,i)=>add(l,[(i%2?1:-1)*(8+Math.random()*9),(Math.random()-.5)*16],.9,i<2));
}
function explosion(pos,withDebris=false){
if(withDebris)spawnWreckage(pos);
/* short flash, orange fireball, sparks and black smoke; sized so the wreck stays visible */
spawnP(pos,V3(),0xfff2cc,30,.14,0,70,.9);
for(let i=0;i<46;i++){
const a=Math.random()*Math.PI*2,e=Math.random()*1.3,speed=7+Math.random()*20;
spawnP(pos,V3(Math.cos(a)*Math.cos(e)*speed,Math.sin(e)*speed+4,Math.sin(a)*Math.cos(e)*speed),[0xffd06a,0xff9b30,0xe8541c,0xb83214][i%4],3+Math.random()*6,.4+Math.random()*.6,-7,7,.85);}
for(let i=0;i<34;i++){
const a=Math.random()*Math.PI*2,speed=25+Math.random()*55;
spawnP(pos,V3(Math.cos(a)*speed,8+Math.random()*34,Math.sin(a)*speed),i%4?0xffc45c:0xfff2cc,.6+Math.random()*1.1,.6+Math.random()*.8,26,-.2,1);}
for(let i=0;i<30;i++){
const a=Math.random()*Math.PI*2,r=Math.random()*9;
spawnP(pos.clone().add(V3(Math.cos(a)*r*.6,2,Math.sin(a)*r*.6)),V3(Math.cos(a)*r*.5,6+Math.random()*13,Math.sin(a)*r*.5),i%3?0x1d1f22:0x34383d,5+Math.random()*7,2.5+Math.random()*2.5,-1,5,.7,false);}
}
function splash(pos){
/* Broad foamy impact, arcing water jets and a fine droplet canopy. */
for(let i=0;i<58;i++){
const a=Math.random()*Math.PI*2,speed=9+Math.random()*24;
spawnP(pos,V3(Math.cos(a)*speed,13+Math.random()*25,Math.sin(a)*speed),i%4?0x7fe8d8:0xdff8ff,3.5+Math.random()*6,.75+Math.random()*.65,24,4,.9,false);
}
for(let i=0;i<26;i++){
const a=Math.random()*Math.PI*2,speed=18+Math.random()*33;
spawnP(pos,V3(Math.cos(a)*speed,7+Math.random()*17,Math.sin(a)*speed),i%3?0xb9f5ff:0xffffff,1.3+Math.random()*2.7,.9+Math.random()*.7,18,-.25,.9,false);
}
for(let i=0;i<22;i++){
const a=Math.random()*Math.PI*2,r=4+Math.random()*13;
spawnP(pos,V3(Math.cos(a)*r,2+Math.random()*7,Math.sin(a)*r),i%2?0x4abdb9:0xeaffff,5+Math.random()*9,.45+Math.random()*.35,4,12,.8,false);
}
spawnP(pos,V3(0,3,0),0xffffff,42,.35,0,105,.8,false);
}
function touchSmoke(pos){for(let i=0;i<14;i++){spawnP(pos.clone().add(V3((Math.random()-.5)*4,-1.6,0)),V3((Math.random()-.5)*6,1+Math.random()*2,(Math.random()-.5)*6),0xd8dce0,2+Math.random()*2,.9,1,5,.5,false);}}
function updateParticles(dt){for(const p of P_POOL){if(p.life<=0)continue;p.life-=dt;if(p.life<=0){p.s.visible=false;continue;}
p.vel.y-=p.grav*dt;p.s.position.addScaledVector(p.vel,dt);p.s.material.opacity=p.base*(p.life/p.max);p.s.scale.addScalar(p.grow*dt);}
for(let i=WRECKAGE.length-1;i>=0;i--){const d=WRECKAGE[i];d.life-=dt;if(d.life<=0){scene.remove(d.mesh);d.mesh.geometry.dispose();d.mesh.material.dispose();WRECKAGE.splice(i,1);continue;}
d.vel.y-=23*dt;d.mesh.position.addScaledVector(d.vel,dt);d.mesh.rotation.x+=d.spin.x*dt;d.mesh.rotation.y+=d.spin.y*dt;d.mesh.rotation.z+=d.spin.z*dt;
const pos=d.mesh.position,e=_wreckM.makeRotationFromQuaternion(d.mesh.quaternion).elements,pts=d.pts;
let minDy=Infinity;
for(let k=0;k<pts.length;k+=3){const dy=e[1]*pts[k]+e[5]*pts[k+1]+e[9]*pts[k+2];if(dy<minDy)minDy=dy;}
let hit=false,floorY;
if(isMountain()){
const centerLoc=wToCarrier(pos),centerG=mountainGroundSurface(centerLoc);
if(d.water){
/* Sea crashes keep their old partially-submerged floating pose. */
floorY=centerG+d.rest;if(pos.y<floorY)hit=true;
}else if(pos.y+minDy<centerG+d.radius*2+2){
/* Rest every sampled vertex on the terrain under its own footprint: wings and tail on a
   slope are supported by the uphill side instead of sinking into the mesh. */
let need=-Infinity;
for(let k=0;k<pts.length;k+=3){
const px=pts[k],py=pts[k+1],pz=pts[k+2];
const dx=e[0]*px+e[4]*py+e[8]*pz,dz=e[2]*px+e[6]*py+e[10]*pz,dy=e[1]*px+e[5]*py+e[9]*pz;
const loc=wToCarrier(_wreckP.set(pos.x+dx,0,pos.z+dz));
const req=mountainGroundSurface(loc)-dy;if(req>need)need=req;}
if(pos.y<need+.03){hit=true;floorY=need+.03;}}
}else{
const local=wToCarrier(pos);
const onDeck=Math.abs(local.x)<36&&Math.abs(local.z)<165&&pos.y>DECK_Y-4;
if(onDeck){
floorY=DECK_Y-minDy+.04;
if(pos.y<floorY)hit=true;
}else{
floorY=seaHeight(pos.x,pos.z,S.time,S.sea)+d.rest;
if(pos.y<floorY)hit=true;
}}
if(hit){d.mesh.position.y=floorY;d.vel.multiplyScalar(Math.exp(-5*dt));d.vel.y=Math.max(0,d.vel.y);d.spin.multiplyScalar(Math.exp(-9*dt));d.mesh.quaternion.slerp(d.flat,1-Math.exp(-4*dt));}
if(d.fire){d.fireTimer-=dt;if(d.fireTimer<=0){d.fireTimer=.07+Math.random()*.06;
spawnP(d.mesh.position.clone().add(V3((Math.random()-.5)*3,.3,(Math.random()-.5)*3)),V3((Math.random()-.5)*1.5,2+Math.random()*3,(Math.random()-.5)*1.5),[0xffd06a,0xff8a26,0xe8541c][Math.floor(Math.random()*3)],1.6+Math.random()*2.2,.35+Math.random()*.35,-3,1.5,.85);}
d.smokeTimer-=dt;if(d.smokeTimer<=0){d.smokeTimer=.28+Math.random()*.2;
spawnP(d.mesh.position.clone().add(V3(0,2.5,0)),V3((Math.random()-.5)*1.5+1.2,4+Math.random()*3,(Math.random()-.5)*1.5),0x202226,3+Math.random()*2,3.5+Math.random()*1.5,-.4,2.4,.55,false);}}
}}

export function initFxPool(){
 for(let i=0;i<340;i++){const s=sprite(0xffffff,1,0);s.visible=false;scene.add(s);P_POOL.push({s,life:0,max:1,vel:V3(),grav:0,grow:0,base:1});}
}

export {spawnWreckage,spawnP,explosion,splash,touchSmoke,updateParticles};
