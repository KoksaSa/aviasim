/* Madeira (LPMA), runway 05: 2777 x 45 m, 58 m above the sea. The terrain is modelled after the look of the place,
   not surveyed. x = metres right of the centreline (ocean side), s = metres along the runway. */
import * as THREE from 'three';
import {C_A,axLoc} from './carrier.js';

const LEN=2777,SEA=-58;
const TX0=-4200,TX1=200,TS0=-5000,TS1=8000,TNX=88,TNS=260;
const hash=(a,b)=>{const v=Math.sin(a*127.1+b*311.7)*43758.5453;return v-Math.floor(v);};
const noise=(x,y)=>{const i=Math.floor(x),j=Math.floor(y),f=x-i,g=y-j,u=f*f*(3-2*f),v=g*g*(3-2*g);
return (hash(i,j)*(1-u)+hash(i+1,j)*u)*(1-v)+(hash(i,j+1)*(1-u)+hash(i+1,j+1)*u)*v;};
const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};

function height(x,s){
const near=s>-60&&s<LEN+60;
if(near&&x>-70&&x<45)return -1.5; /* under the runway */
const coast=(near?-70:-180)+(noise(s*.004,3)-.5)*220-(s<0?-s*.04:0);
/* Keep the sea bed far below the water plane: a shallow, parallel underwater shelf only a few
   metres under the sea z-fights with it at distance because of depth-buffer precision. */
if(x>coast)return SEA-120;
const d=coast-x,ridge=1-Math.abs(noise(s*.0022,x*.0012)*2-1);
/* Round the island off into the sea on its back and end sides so the terrain grid boundary
   always lies under water and no cut edge of the land mesh can be seen from the air. */
const back=1-ease((d-1800)/2000);
const ends=ease((s+4600)/1400)*(1-ease((s-6200)/1400));
const mask=back*ends;
const up=ease(d/160)*56+ease((d-260)/1900)*(330+420*ridge*ridge)+(noise(s*.012,x*.012)-.5)*26*ease(d/500);
return SEA+up*mask-120*(1-mask);}

/* ground height relative to the runway, from carrier-local coordinates (used for collisions) */
export function madeiraHeight(p){const dx=p.x-C_A.x,dz=p.z-C_A.z;
const s=dx*axLoc.x+dz*axLoc.z,x=-dx*axLoc.z+dz*axLoc.x;
if(s>-30&&s<LEN+30&&Math.abs(x)<30)return 0;
return Math.max(SEA,height(x,s));}

/* Height grid matching the rendered terrain mesh exactly (same vertices and triangle split). */
let gridH=null;
function vertexGrid(){
if(gridH)return gridH;
gridH=new Float32Array((TNX+1)*(TNS+1));
for(let j=0;j<=TNS;j++)for(let i=0;i<=TNX;i++){
const x=TX0+(TX1-TX0)*i/TNX,s=TS0+(TS1-TS0)*j/TNS;
gridH[j*(TNX+1)+i]=height(x,s);}
return gridH;}
function terrainMeshHeight(x,s){
if(x<TX0||x>TX1||s<TS0||s>TS1)return Math.max(SEA,height(x,s));
const fx=(x-TX0)/(TX1-TX0)*TNX,fs=(s-TS0)/(TS1-TS0)*TNS;
const ix=Math.min(TNX-1,Math.max(0,Math.floor(fx))),is=Math.min(TNS-1,Math.max(0,Math.floor(fs)));
const u=Math.min(1,Math.max(0,fx-ix)),v=Math.min(1,Math.max(0,fs-is)),g=vertexGrid(),w=TNX+1;
const h00=g[is*w+ix],h10=g[is*w+ix+1],h01=g[(is+1)*w+ix],h11=g[(is+1)*w+ix+1];
return u+v<=1?h00+(h10-h00)*u+(h01-h00)*v:h11+(h01-h11)*(1-u)+(h10-h11)*(1-v);}

/* Visible surface height (terrain mesh, runway deck and its shoulders) relative to the runway;
   used to rest crash wreckage on what the player actually sees instead of sinking it into slopes. */
export function madeiraSurfaceHeight(p){const dx=p.x-C_A.x,dz=p.z-C_A.z;
const s=dx*axLoc.x+dz*axLoc.z,x=-dx*axLoc.z+dz*axLoc.x;
if(s>-30&&s<LEN+30&&x>-52&&x<40)return .05; /* runway deck and its concrete shoulder slab */
return Math.max(SEA,terrainMeshHeight(x,s));}

export function buildMadeira(paint){
const group=new THREE.Group();
const std=(color,extra)=>new THREE.MeshStandardMaterial({color,roughness:.95,...extra});
/* terrain */
const X0=TX0,X1=TX1,S0=TS0,S1=TS1,nx=TNX,ns=TNS,pos=[],col=[],idx=[],c=new THREE.Color();
for(let j=0;j<=ns;j++)for(let i=0;i<=nx;i++){const x=X0+(X1-X0)*i/nx,s=S0+(S1-S0)*j/ns,y=height(x,s),n=noise(s*.02,x*.02);
pos.push(x,y,-s);
c.set(y<SEA+9?0x6b5c4c:y<120?(n>.5?0x5d8a3c:0x7a9446):y<340?0x3f6b33:y<520?0x5f6b45:0x8a8173).offsetHSL(0,0,(n-.5)*.1);col.push(c.r,c.g,c.b);}
for(let j=0;j<ns;j++)for(let i=0;i<nx;i++){const a=j*(nx+1)+i,b=a+nx+1;idx.push(a,a+1,b,b,a+1,b+1);}
const geo=new THREE.BufferGeometry();geo.setIndex(idx);
geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));geo.computeVertexNormals();
group.add(new THREE.Mesh(geo,std(0xffffff,{vertexColors:true,side:THREE.DoubleSide})));
/* Bias the water plane a few depth units behind the land so the shoreline is always won by the terrain. */
const sea=new THREE.Mesh(new THREE.PlaneGeometry(60000,60000).rotateX(-Math.PI/2),std(0x1d5f86,{roughness:.22,metalness:.4,polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:4}));sea.position.y=SEA;group.add(sea);
/* runway deck on pillars */
const slab=new THREE.Mesh(new THREE.BoxGeometry(92,3,LEN+60),std(0x8d9093));slab.position.set(-6,-1.7,-LEN/2);group.add(slab);
const rw=new THREE.Mesh(new THREE.PlaneGeometry(45,LEN).rotateX(-Math.PI/2),std(0xffffff,{map:paint(LEN,45,'05','23')}));rw.position.set(0,.05,-LEN/2);group.add(rw);
const pillar=new THREE.CylinderGeometry(2.6,2.6,1,10),pm=std(0xb8bab8),list=[];
for(let s=20;s<1100;s+=62)for(const x of [-42,-14,14,36])list.push([x,s]);
const pil=new THREE.InstancedMesh(pillar,pm,list.length),o=new THREE.Object3D();
list.forEach(([x,s],i)=>{o.position.set(x,(SEA-3.2)/2,-s);o.scale.set(1,-SEA-3.2,1);o.updateMatrix();pil.setMatrixAt(i,o.matrix);});pil.frustumCulled=false;group.add(pil);
/* white houses with red roofs on the lower slopes */
const spots=[];
for(let i=0;i<5200&&spots.length<1100;i++){const x=-180-hash(i,1)*1500,s=S0+hash(i,2)*(S1-S0),y=height(x,s);
if(y>SEA+14&&y<230&&noise(s*.006,x*.006)>.45)spots.push([x,y,s,hash(i,3)*3.14]);}
for(const [color,sx,sy,sz,up] of [[0xf1ede4,11,6,8,2.5],[0xb9503a,12,2.4,9,6.6]]){
const m=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),std(color),spots.length);
spots.forEach(([x,y,s,yaw],i)=>{o.position.set(x,y+up,-s);o.rotation.set(0,yaw,0);o.scale.set(sx,sy,sz);o.updateMatrix();m.setMatrixAt(i,o.matrix);});m.frustumCulled=false;group.add(m);}
/* Desertas islands on the horizon */
for(const [x,s,r,h] of [[9500,2000,900,380],[11000,5200,1400,470],[10200,-1800,600,250]]){
const isle=new THREE.Mesh(new THREE.ConeGeometry(r,h,9),std(0x6f6a5c));isle.position.set(x,SEA+h/2-4,-s);isle.scale.z=2.2;group.add(isle);}
const lamp=new THREE.BoxGeometry(.7,.5,.7),lm=new THREE.MeshBasicMaterial({color:0xfff1d0});
for(let s=0;s<=LEN;s+=60)for(const x of [-24,24]){const l=new THREE.Mesh(lamp,lm);l.position.set(x,.3,-s);group.add(l);}
const papi=[0,1,2,3].map(i=>{const p=new THREE.Mesh(new THREE.BoxGeometry(2.4,1.2,1.2),new THREE.MeshBasicMaterial({color:0xffffff}));p.position.set(-30-i*5,.8,-300);group.add(p);return p;});
return {group,papi};}
