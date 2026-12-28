/* Taxi from the East Ramp to runway 32R along the real OpenStreetMap taxiways. */
import * as THREE from 'three';
import {D2R} from './config.js';
import {S,MT_Y} from './state.js';
import {scene} from './render.js';
import {sternW,axWorld,axRight} from './carrier.js';

let cache=null,line=null;
/* [right of runway 32R, metres along it] */
const xy=([lon,lat])=>{const n=(lat-(47+11.425585/60))*111132,e=(lon+(119+18.590360/60))*111320*Math.cos(47.2*D2R),h=342*D2R;
return [e*Math.cos(h)-n*Math.sin(h),e*Math.sin(h)+n*Math.cos(h)];};
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

async function path(){
if(cache)return cache;
const data=await (await fetch('assets/kmwh.geojson')).json(),nodes=new Map();
const node=c=>{const k=c.join();if(!nodes.has(k))nodes.set(k,{p:xy(c),edges:[],d:Infinity,prev:null,done:false});return nodes.get(k);};
for(const f of data.features){const kind=f.properties.aeroway;if((kind!=='taxiway'&&kind!=='runway')||f.geometry.type!=='LineString')continue;
const c=f.geometry.coordinates,w=kind==='runway'?4:1; /* runways only where there is no other way */
for(let i=1;i<c.length;i++){const a=node(c[i-1]),b=node(c[i]),l=gap(a.p,b.p)*w;a.edges.push([b,l]);b.edges.push([a,l]);}}
const all=[...nodes.values()],nearest=(list,p)=>list.reduce((m,n)=>gap(n.p,p)<gap(m.p,p)?n:m);
const goal=nearest(all,[0,150]);goal.d=0;
for(;;){let u=null;for(const n of all)if(!n.done&&n.d<Infinity&&(!u||n.d<u.d))u=n;if(!u)break;u.done=true;
for(const [v,l] of u.edges)if(u.d+l<v.d){v.d=u.d+l;v.prev=u;}}
let n=nearest(all.filter(x=>x.done),xy([-119.3040,47.1975]));const out=[];for(;n;n=n.prev)out.push(n.p);
out.push([0,230]); /* finish lined up on the centreline */
return cache=out;}

function draw(pts){
if(line){scene.remove(line);line.geometry.dispose();}
const v=[],y=MT_Y+.2,at=([x,s])=>sternW.clone().addScaledVector(axWorld,s).addScaledVector(axRight,x);
for(let i=1;i<pts.length;i++){const a=at(pts[i-1]),b=at(pts[i]),d=b.clone().sub(a);if(d.lengthSq()<.01)continue;
const side=new THREE.Vector3(-d.z,0,d.x).normalize().multiplyScalar(.8);
for(const q of [a.clone().add(side),a.clone().sub(side),b.clone().add(side),b.clone().add(side),a.clone().sub(side),b.clone().sub(side)])v.push(q.x,y,q.z);}
const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));
line=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:0x3dff8a,side:THREE.DoubleSide}));line.frustumCulled=false;scene.add(line);}

export function routeHide(){if(line)line.visible=false;}

export async function routeStart(t){
try{const p=await path();if(S.takeoff!==t||t.phase!=='taxi')return false;
t.route=p;t.i=0;t.s=p[0][1];t.lat=p[0][0];t.yaw=Math.atan2(p[1][0]-p[0][0],p[1][1]-p[0][1]);draw(p);return true;}
catch(e){console.warn('Маршрут руления не построен',e);return false;}}

/* guidance text for the taxi panel */
export function routeGuide(t){
const p=t.route,me=[t.lat,t.s];
let best=t.i,off=Infinity;
for(let i=t.i;i<Math.min(p.length-1,t.i+8);i++){const [a,b]=[p[i],p[i+1]],dx=b[0]-a[0],ds=b[1]-a[1];
const k=Math.max(0,Math.min(1,((me[0]-a[0])*dx+(me[1]-a[1])*ds)/(dx*dx+ds*ds||1))),d=gap(me,[a[0]+dx*k,a[1]+ds*k]);
if(d<off){off=d;best=i;}}
t.i=best;
let j=best+1,left=gap(me,p[j]);while(j<p.length-1&&left<35){left+=gap(p[j],p[j+1]);j++;}
let rest=gap(me,p[best+1]);for(let i=best+1;i<p.length-1;i++)rest+=gap(p[i],p[i+1]);
const rel=((Math.atan2(p[j][0]-me[0],p[j][1]-me[1])-t.yaw)/D2R+540)%360-180;
if(off>45&&!t.strayed){t.strayed=true;t.notes.push('Сошли с рулёжной дорожки.');}
return (off>25?'Вернитесь на зелёную линию • ':'')+(Math.abs(rel)<12?'▲ прямо':rel>0?'вправо ▶ (E)':'◀ влево (Q)')+'<br>до полосы '+Math.round(rest/10)*10+' м';}
