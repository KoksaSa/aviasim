/* contrail.js
   Two soft white ribbons behind the engines. They live in world space (not parented to the jet),
   so the trail stays in the sky while the aircraft flies away and reads well from the LSO deck
   and flyby cameras. Length/width grow with altitude: a short exhaust plume low down, a long
   persistent contrail in cold air above the cloud deck. */

import * as THREE from 'three';
import {V3,clamp,lerp,smooth} from './config.js';
import {S,REPLAY} from './state.js';
import {scene,camera} from './render.js';

const MAX=320, INTERVAL=.12;
/* Local engine exhaust points: engine groups sit at x=±4.8, y=-1.4; nozzle is at z=+0.72 from the model origin. */
const ENGINE_POINTS=[V3(-4.8,-1.4,.72),V3(4.8,-1.4,.72)];
let trails=[],clock=0,lastEmit=-1e9,wasReplay=false;

const _p=V3(),_prev=V3(),_next=V3(),_dir=V3(),_view=V3(),_side=V3();

function makeTrail(){
const geo=new THREE.BufferGeometry();
const pos=new Float32Array(MAX*2*3),alpha=new Float32Array(MAX*2),side=new Float32Array(MAX*2);
for(let i=0;i<MAX;i++){side[i*2]=-1;side[i*2+1]=1;}
geo.setAttribute('position',new THREE.BufferAttribute(pos,3).setUsage(THREE.DynamicDrawUsage));
geo.setAttribute('aAlpha',new THREE.BufferAttribute(alpha,1).setUsage(THREE.DynamicDrawUsage));
geo.setAttribute('aSide',new THREE.BufferAttribute(side,1));
const idx=new Uint16Array((MAX-1)*6);
for(let i=0;i<MAX-1;i++){const a=i*2,o=i*6;idx[o]=a;idx[o+1]=a+1;idx[o+2]=a+2;idx[o+3]=a+1;idx[o+4]=a+3;idx[o+5]=a+2;}
geo.setIndex(new THREE.BufferAttribute(idx,1));geo.setDrawRange(0,0);
const mat=new THREE.ShaderMaterial({
uniforms:{uColor:{value:new THREE.Color(0xf7fbff)}},
vertexShader:`attribute float aAlpha;attribute float aSide;varying float vA;varying float vS;
void main(){vA=aAlpha;vS=aSide;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
fragmentShader:`uniform vec3 uColor;varying float vA;varying float vS;
void main(){float edge=1.0-smoothstep(0.35,1.0,abs(vS));if(vA*edge<=.002)discard;gl_FragColor=vec4(uColor,vA*edge);}`,
transparent:true,depthWrite:false,depthTest:true,side:THREE.DoubleSide,blending:THREE.NormalBlending
});
const mesh=new THREE.Mesh(geo,mat);mesh.frustumCulled=false;mesh.renderOrder=5;mesh.visible=false;scene.add(mesh);
return {geo,pos,alpha,mesh,samples:[]};
}

export function initContrail(){
trails=ENGINE_POINTS.map(()=>makeTrail());
clock=0;lastEmit=-1e9;wasReplay=false;
}

export function clearContrail(){
for(const tr of trails){tr.samples.length=0;tr.geo.setDrawRange(0,0);tr.mesh.visible=false;}
clock=0;lastEmit=-1e9;
}

function rebuild(tr){
const s=tr.samples,n=s.length;
if(n<2){tr.mesh.visible=false;tr.geo.setDrawRange(0,0);return;}
const px=camera.position.x,py=camera.position.y,pz=camera.position.z;
/* The cloudscape layer is not real 3D geometry, so hide the ribbon when the line of sight
   between the camera and the trail crosses the cloud layer: you cannot see a high contrail
   from the LSO deck through an overcast, and you cannot see a low trail from above the deck. */
const slabLow=S.cloudDeck-350,slabHigh=S.cloudDeck+500;
const camBelow=S.cloudCover>.35&&py<slabLow,camAbove=S.cloudCover>.35&&py>slabHigh;
for(let i=0;i<n;i++){
const a=s[Math.max(0,i-1)],b=s[Math.min(n-1,i+1)],p=s[i];
_dir.set(b.x-a.x,b.y-a.y,b.z-a.z);_view.set(px-p.x,py-p.y,pz-p.z);
_side.crossVectors(_dir,_view);
const l=_side.length();
if(l>1e-6)_side.multiplyScalar(1/l);else _side.set(1,0,0);
const age=Math.max(0,clock-p.t),k=clamp(1-age/p.life,0,1);
const half=p.w0+p.wg*age;
const hidden=(camBelow&&p.y>slabLow)||(camAbove&&p.y<slabHigh);
const al=hidden?0:p.alpha*Math.pow(k,1.15);
const o=i*6,v=i*2;
tr.pos[o]=p.x+_side.x*half;tr.pos[o+1]=p.y+_side.y*half;tr.pos[o+2]=p.z+_side.z*half;
tr.pos[o+3]=p.x-_side.x*half;tr.pos[o+4]=p.y-_side.y*half;tr.pos[o+5]=p.z-_side.z*half;
tr.alpha[v]=al;tr.alpha[v+1]=al;
}
tr.geo.attributes.position.needsUpdate=true;tr.geo.attributes.aAlpha.needsUpdate=true;
tr.geo.setDrawRange(0,(n-1)*6);tr.mesh.visible=true;
}

export function updateContrail(dt){
if(!trails.length)return;
/* A replay rebuilds the aircraft path from recorded frames. Start a fresh trail there and
   let it grow along the replay; the cinema flyby then sees the same white contrail. */
if(REPLAY.active!==wasReplay){wasReplay=REPLAY.active;clearContrail();}
if(!S.paused)clock+=dt;
const alt=S.pos.y;
const high=smooth(800,3200,alt);
const life=lerp(3.0,32,high),alpha=lerp(.05,.70,high);
const w0=lerp(.45,1.4,high),wg=lerp(.24,.32,high);
const flying=(REPLAY.active&&!REPLAY.impact)||(S.started&&!REPLAY.active&&!S.onDeck&&!S.trapped&&!S.crashed&&!S.resultShown);
const moving=!S.paused&&flying&&S.vel.length()>30;
if(moving&&clock-lastEmit>=INTERVAL){
lastEmit=clock;
for(let e=0;e<trails.length;e++){
const tr=trails[e];
/* A teleport (mission restart/replay switch) must not connect the two flight paths with a streak. */
const last=tr.samples[tr.samples.length-1];
const local=ENGINE_POINTS[e];
_p.copy(local).applyQuaternion(S.quat).add(S.pos);
if(last&&Math.hypot(_p.x-last.x,_p.y-last.y,_p.z-last.z)>180){tr.samples.length=0;}
tr.samples.push({x:_p.x,y:_p.y,z:_p.z,t:clock,life,alpha,w0,wg});
if(tr.samples.length>MAX)tr.samples.shift();
}
}
for(const tr of trails){
const list=tr.samples;
let w=0;
for(let i=0;i<list.length;i++){
const p=list[i],age=clock-p.t;
if(age<p.life||i===list.length-1)list[w++]=p;
}
list.length=w;
rebuild(tr);
}
}
