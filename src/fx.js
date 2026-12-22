import * as THREE from 'three';
import {V3} from './config.js';
import {S,isMountain} from './state.js';
import {scene,sprite,seaHeight} from './render.js';
import {jet} from './aircraft.js';
import {mountainGround} from './environment.js';
import {wToCarrier} from './carrier.js';

export const P_POOL=[];
let pIdx=0;

function spawnP(pos,vel,color,size,life,grav=0,grow=0,base=1,add=true){
const p=P_POOL[pIdx++%P_POOL.length];p.s.visible=true;p.s.position.copy(pos);p.vel.copy(vel);
p.s.material.color.set(color);p.s.material.blending=add?THREE.AdditiveBlending:THREE.NormalBlending;
p.s.scale.setScalar(size);p.life=life;p.max=life;p.grav=grav;p.grow=grow;p.base=base;p.s.material.opacity=base;return p;}
export const WRECKAGE=[];
function spawnWreckage(pos){
const palette=[0xf1f3f4,0x17a892,0x26323b,0x9aa6b0];
const shapes=[[3.8,.22,1.3],[2.8,.26,1.0],[1.6,.7,1.1],[2.2,.35,.8],[1.1,1.3,.7],[1.4,.28,.6],[.7,.7,.7],[2.6,.18,.9],[1.3,.4,.5],[.9,.8,.55],[1.8,.22,.7],[.65,.65,.65]];
for(let i=0;i<shapes.length;i++){
const mesh=new THREE.Mesh(new THREE.BoxGeometry(...shapes[i]),new THREE.MeshStandardMaterial({color:palette[i%palette.length],roughness:.62,metalness:.28,side:THREE.DoubleSide}));
const local=V3((Math.random()-.5)*17,(Math.random()-.5)*2,(Math.random()-.5)*19).applyQuaternion(jet.g.quaternion);
mesh.position.copy(pos).add(local);mesh.quaternion.copy(jet.g.quaternion);
mesh.rotateX((Math.random()-.5)*.8);mesh.rotateY((Math.random()-.5)*.8);mesh.rotateZ((Math.random()-.5)*.8);
mesh.castShadow=true;scene.add(mesh);
const vel=V3((Math.random()-.5)*66,(Math.random()*44)+13,(Math.random()-.5)*66);
const outward=mesh.position.clone().sub(pos);if(outward.lengthSq()>1)vel.addScaledVector(outward.normalize(),18+Math.random()*28);
/* Debris and its smoke stay in the scene until resetFlight disposes them. */
WRECKAGE.push({mesh,vel,spin:V3((Math.random()-.5)*7,(Math.random()-.5)*8,(Math.random()-.5)*7),life:Infinity,max:Infinity,
smoking:i<7,smokeTimer:Math.random()*.3});
}
}
function explosion(pos,withDebris=false){
if(withDebris)spawnWreckage(pos);
/* White-hot flash, expanding fireball, sparks and a slower smoke column. */
spawnP(pos,V3(),0xffffff,78,.16,0,240,1);
spawnP(pos,V3(),0xfff2cc,58,.28,0,190,.96);
for(let i=0;i<62;i++){
const a=Math.random()*Math.PI*2,e=(Math.random()-.5)*1.5,speed=18+Math.random()*48;
const v=V3(Math.cos(a)*Math.cos(e)*speed,Math.sin(e)*speed+8,Math.sin(a)*Math.cos(e)*speed);
const color=[0xfff0a0,0xffb347,0xff7a35,0xff4757][i%4];
spawnP(pos,v,color,5+Math.random()*11,.38+Math.random()*.5,-12,12,1);
}
for(let i=0;i<30;i++){
const a=Math.random()*Math.PI*2,r=5+Math.random()*16;
spawnP(pos,V3(Math.cos(a)*r,5+Math.random()*19,Math.sin(a)*r),i%3?0xff7a35:0xffd06a,9+Math.random()*14,.55+Math.random()*.65,-5,18,.82);
}
for(let i=0;i<34;i++){
const a=Math.random()*Math.PI*2,e=(Math.random()-.5)*1.2,speed=25+Math.random()*72;
spawnP(pos,V3(Math.cos(a)*Math.cos(e)*speed,Math.sin(e)*speed+12,Math.sin(a)*Math.cos(e)*speed),i%4?0xffc45c:0xfff2cc,1.8+Math.random()*3,.45+Math.random()*.55,8,-.4,.95);
}
for(let i=0;i<38;i++){
const a=Math.random()*Math.PI*2,r=Math.random()*7;
spawnP(pos,V3(Math.cos(a)*r,9+Math.random()*22,Math.sin(a)*r),i%4?0x343b42:0x59616a,7+Math.random()*13,2.5+Math.random()*2,-1.8,13,.58,false);
}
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
const floor=isMountain()?mountainGround(wToCarrier(d.mesh.position)):seaHeight(d.mesh.position.x,d.mesh.position.z,S.time,S.sea);
if(d.mesh.position.y<floor+.5){d.mesh.position.y=floor+.5;d.vel.multiplyScalar(.28);d.spin.multiplyScalar(.45);}
if(d.smoking){d.smokeTimer-=dt;if(d.smokeTimer<=0){d.smokeTimer=.2+Math.random()*.22;
const p=d.mesh.position.clone().add(V3(0,.45,0));
const v=V3((Math.random()-.5)*1.8,2.4+Math.random()*2.2,(Math.random()-.5)*1.8).addScaledVector(d.vel,.035);
spawnP(p,v,i%2?0x43484d:0x55595d,2.2+Math.random()*1.5,3+Math.random()*1.5,-.65,1.3+Math.random()*.8,.34,false);}}
}}

export function initFxPool(){
 for(let i=0;i<240;i++){const s=sprite(0xffffff,1,0);s.visible=false;scene.add(s);P_POOL.push({s,life:0,max:1,vel:V3(),grav:0,grow:0,base:1});}
}

export {spawnP,explosion,splash,touchSmoke,updateParticles};
