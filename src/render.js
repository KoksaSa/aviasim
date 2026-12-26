import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {V3,$,D2R} from './config.js';

export let renderer,scene,camera,hemi,sun,rim,amb;
export let glowTex,skyUni,sunGlow,sunCore,sunHalo,oceanUni,ocean,reflRT;
export let sky;
let oceanMat;
export let composer,bloom,gradePass,cloudPass;

const NOISE_GLSL=`
float hash21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),mix(hash21(i+vec2(0.,1.)),hash21(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vnoise(p);p=p*2.03+vec2(17.3,9.1);a*=.5;}return s;}
float hash31(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,45.164)))*43758.5453);}`;
const SKY_FN=`
vec3 skyGrad(vec3 d,vec3 zen,vec3 mid,vec3 low,vec3 hor,vec3 sunDir,vec3 sunCol,float night){
float t=clamp(d.y,0.,1.);
vec3 c=mix(hor,low,smoothstep(0.,.085,t));
c=mix(c,mid,smoothstep(.06,.30,t));
c=mix(c,zen,smoothstep(.26,.85,t));
float s=max(dot(d,sunDir),0.);
c+=sunCol*(pow(s,220.)*1.6+pow(s,22.)*.34+pow(s,5.)*.12);
float hg=exp(-abs(d.y)*9.)*pow(max(dot(normalize(vec3(d.x,0.001,d.z)),normalize(vec3(sunDir.x,0.001,sunDir.z))),0.),3.);
c+=sunCol*hg*.28*(1.-night);
return c;}`;

function makeGlow(){const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');
const r=g.createRadialGradient(32,32,1,32,32,31);r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.35,'rgba(255,255,255,.45)');r.addColorStop(1,'rgba(255,255,255,0)');
g.fillStyle=r;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);}
function sprite(color,scale,opacity=1,additive=true){const m=new THREE.SpriteMaterial({map:glowTex,color,transparent:true,opacity,blending:additive?THREE.AdditiveBlending:THREE.NormalBlending,depthWrite:false});const s=new THREE.Sprite(m);s.scale.setScalar(scale);return s;}
function canvasTex(w,h,fn){const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;}

const WAVES=[
{dx:1,dz:.28,amp:1.35,wl:300,spd:1.00},
{dx:.66,dz:-.75,amp:.85,wl:178,spd:1.04},
{dx:-.35,dz:.94,amp:.52,wl:104,spd:1.08},
{dx:.92,dz:-.39,amp:.30,wl:61,spd:1.14},
{dx:-.88,dz:-.47,amp:.17,wl:36,spd:1.22},
{dx:.20,dz:.98,amp:.09,wl:21,spd:1.30},
{dx:-.98,dz:.20,amp:.05,wl:12,spd:1.40}];
WAVES.forEach(w=>{const l=Math.hypot(w.dx,w.dz);w.dx/=l;w.dz/=l;w.k=2*Math.PI/w.wl;w.w=Math.sqrt(9.81*w.k)*w.spd;});
const AMP_SUM=WAVES.reduce((s,w)=>s+w.amp,0);
function seaHeight(x,z,t,sea){let y=0;for(const w of WAVES)y+=w.amp*sea*Math.sin(w.k*(w.dx*x+w.dz*z)-w.w*t);return y;}

const GW_ARGS=WAVES.map(w=>`vec2(${w.dx.toFixed(4)},${w.dz.toFixed(4)}),${w.amp.toFixed(3)},${w.wl.toFixed(1)},${w.spd.toFixed(2)}`).join('|').split('|');
const GW_CALLS=GW_ARGS.map(a=>`gwn(q,${a},uTime,s,tang,bin);`).join('\n');
const GV_CALLS=GW_ARGS.map(a=>`disp+=gerstner(p,${a},uTime,s,tang,bin);`).join('\n');
const WH_CALLS=WAVES.slice(0,4).map(w=>`h+=${w.amp.toFixed(3)}*s*sin(${w.k.toFixed(5)}*dot(vec2(${w.dx.toFixed(4)},${w.dz.toFixed(4)}),q)-${w.w.toFixed(5)}*t);`).join('\n');
const GERSTNER_V=`
vec3 gerstner(vec2 p,vec2 dir,float amp,float wl,float spd,float t,float s,inout vec3 tang,inout vec3 bin){
float k=6.2831853/wl;float w=sqrt(9.81*k)*spd;
float f=k*dot(dir,p)-w*t;float sf=sin(f),cf=cos(f);
float WA=k*amp*s;float chop=2.0;
tang+=vec3(-dir.x*dir.x*chop*WA*sf, dir.x*WA*cf, -dir.x*dir.y*chop*WA*sf);
bin +=vec3(-dir.x*dir.y*chop*WA*sf, dir.y*WA*cf, -dir.y*dir.y*chop*WA*sf);
return vec3(dir.x*amp*s*chop*cf, amp*s*sf, dir.y*amp*s*chop*cf);}`;

function buildOceanGeometry(N,R,P){
const pos=new Float32Array((N+1)*(N+1)*3);let k=0;
for(let j=0;j<=N;j++){const v=(j/N)*2-1,z=Math.sign(v)*Math.pow(Math.abs(v),P)*R;
for(let i=0;i<=N;i++){const u=(i/N)*2-1,x=Math.sign(u)*Math.pow(Math.abs(u),P)*R;
pos[k++]=x;pos[k++]=0;pos[k++]=z;}}
const idx=new Uint32Array(N*N*6);let m=0;
for(let j=0;j<N;j++)for(let i=0;i<N;i++){const a=j*(N+1)+i,b=a+1,c=a+(N+1),d=c+1;
idx[m++]=a;idx[m++]=c;idx[m++]=b;idx[m++]=b;idx[m++]=c;idx[m++]=d;}
const g=new THREE.BufferGeometry();
g.setAttribute('position',new THREE.BufferAttribute(pos,3));
g.setIndex(new THREE.BufferAttribute(idx,1));g.computeBoundingSphere();return g;}

export function initRenderBase(){
try{renderer=new THREE.WebGLRenderer({canvas:$('gl'),antialias:true,powerPreference:'high-performance'});}
catch(e){$('fatal').classList.add('show');throw e;}
renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
renderer.setSize(innerWidth,innerHeight);
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.05;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate=false;
renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();$('fatalMsg').textContent='Контекст WebGL потерян. Перезагрузите страницу.';$('fatal').classList.add('show');});

scene=new THREE.Scene();
scene.fog=new THREE.FogExp2(0xd8a078,0.000066);
camera=new THREE.PerspectiveCamera(70,innerWidth/innerHeight,0.08,40000);
hemi=new THREE.HemisphereLight(0xcfe8ff,0x14536a,1.0);scene.add(hemi);
sun=new THREE.DirectionalLight(0xffd0a0,2.9);
sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
sun.shadow.camera.left=-900;sun.shadow.camera.right=900;sun.shadow.camera.top=900;sun.shadow.camera.bottom=-900;
sun.shadow.camera.near=100;sun.shadow.camera.far=12000;sun.shadow.bias=-0.0006;
scene.add(sun);scene.add(sun.target);
rim=new THREE.DirectionalLight(0x66d9ff,.5);rim.position.set(-600,300,700);scene.add(rim);
amb=new THREE.AmbientLight(0x405060,.3);scene.add(amb);
}

export function initRenderWorld(){
glowTex=makeGlow();
skyUni={uZen:{value:new THREE.Color(0x141a3e)},uMid:{value:new THREE.Color(0x6a3f7a)},uLow:{value:new THREE.Color(0xff7a4d)},uHor:{value:new THREE.Color(0xffc46b)},
uSunDir:{value:V3(0,1,0)},uSunCol:{value:new THREE.Color(0xffb36a)},uNight:{value:0},uFog:{value:new THREE.Color(0xd8a078)},uTime:{value:0},uAurora:{value:1}};
sky=new THREE.Mesh(new THREE.SphereGeometry(20000,64,32),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:skyUni,
vertexShader:`varying vec3 vW;void main(){vW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
fragmentShader:NOISE_GLSL+SKY_FN+`varying vec3 vW;uniform vec3 uZen,uMid,uLow,uHor,uSunDir,uSunCol,uFog;uniform float uNight,uTime,uAurora;
void main(){vec3 d=normalize(vW);
vec3 c=skyGrad(d,uZen,uMid,uLow,uHor,uSunDir,uSunCol,uNight);
float s=max(dot(d,uSunDir),0.);
c+=uSunCol*smoothstep(.99930,.99972,s)*6.;
if(d.y>.012){
  vec2 uv=d.xz/(d.y+.16);
  float w1=fbm(uv*.55+vec2(uTime*.003,0.));
  vec2 warp=vec2(fbm(uv*.9+w1+vec2(0.,uTime*.004)),fbm(uv*.9+w1+vec2(5.2,1.3)));
  float f=fbm(uv*1.25+warp*.7+vec2(uTime*.005,uTime*.002));
  float band=smoothstep(.50,.84,f)*smoothstep(.012,.16,d.y)*(1.-smoothstep(.40,.92,d.y));
  float lit=pow(max(dot(d,uSunDir),0.),2.);
  vec3 cc=mix(uSunCol*1.15,vec3(.96,.88,.94),.3)+lit*uSunCol*.35;
  c=mix(c,cc,band*.5*(1.-uNight*.85));
  float f2=fbm(uv*2.9+vec2(-uTime*.007,3.7));
  c=mix(c,cc*.8,smoothstep(.60,.95,f2)*.22*(1.-uNight));
  float cir=fbm(vec2(uv.x*3.4,uv.y*.55)+vec2(uTime*.012,9.3));
  c=mix(c,cc*1.05,smoothstep(.66,.96,cir)*.16*smoothstep(.10,.45,d.y)*(1.-uNight));}
if(uNight>.12&&d.y>.03&&uAurora>.5){
  vec2 auv=vec2(atan(d.z,d.x)*1.5,d.y*2.6);
  float a1=fbm(auv*vec2(1.0,1.9)+vec2(uTime*.035,uTime*.012));
  float a2=fbm(auv*vec2(2.3,3.1)-vec2(uTime*.05,0.));
  float ribbon=smoothstep(.52,.92,a1)*smoothstep(.30,.80,a2);
  float mask=smoothstep(.04,.28,d.y)*(1.-smoothstep(.42,.92,d.y));
  vec3 ac=mix(vec3(.10,.95,.55),vec3(.42,.30,.98),fbm(auv*.8+3.1));
  c+=ac*ribbon*mask*.30*uNight;
  c+=vec3(.55,1.,.8)*pow(ribbon,3.)*mask*.12*uNight;}
if(uNight>.02&&d.y>.02){vec3 g=floor(d*300.);float h=hash31(g);
float tw=.6+.4*sin(uTime*2.+h*40.);
c+=vec3(step(.9972,h)*uNight*smoothstep(.02,.22,d.y)*tw)*(.45+.55*hash31(g+1.));
vec3 md=normalize(-uSunDir+vec3(.25,.45,.1));float ms=max(dot(d,md),0.);
c+=vec3(.78,.85,.98)*(smoothstep(.99955,.99985,ms)*1.8+pow(ms,600.)*.55)*uNight;}
c=mix(uFog,c,smoothstep(-.06,.04,d.y));
gl_FragColor=vec4(c,1.);}`}));
scene.add(sky);
sunGlow=sprite(0xffcf8a,3400,.5);scene.add(sunGlow);
sunCore=sprite(0xfff4dc,950,.85);scene.add(sunCore);
sunHalo=sprite(0xff9a5c,7000,.16);scene.add(sunHalo);
oceanUni={
uTime:{value:0},uSea:{value:1},uFoam:{value:1},uWindDir:{value:250*D2R},
uSunDir:{value:V3(0,1,0)},uSunCol:{value:new THREE.Color(0xffb36a)},
uZen:{value:new THREE.Color(0x141a3e)},uMid:{value:new THREE.Color(0x6a3f7a)},uLow:{value:new THREE.Color(0xff7a4d)},uHor:{value:new THREE.Color(0xffc46b)},
uDeep:{value:new THREE.Color(0x04223a)},uShal:{value:new THREE.Color(0x0f6f68)},
uFog:{value:new THREE.Color(0xd8a078)},uFogD:{value:0.000066},uNight:{value:0},
uReflTex:{value:null},uTexMat:{value:new THREE.Matrix4()},uRefl:{value:0},
uCarrier:{value:V3()},uCarrierH:{value:0}};
oceanMat=new THREE.ShaderMaterial({uniforms:oceanUni,
vertexShader:GERSTNER_V+`
uniform float uTime,uSea;uniform mat4 uTexMat;
varying vec3 vW;varying float vCrest;varying vec4 vUv4;
void main(){
vec4 wp=modelMatrix*vec4(position,1.);
vec2 p=wp.xz;vec3 tang=vec3(1.,0.,0.),bin=vec3(0.,0.,1.);vec3 disp=vec3(0.);float s=uSea;
`+GV_CALLS+`
wp.xyz+=disp;vW=wp.xyz;
vCrest=clamp(disp.y/(${AMP_SUM.toFixed(3)}*s+.001),-1.,1.);
vUv4=uTexMat*wp;
gl_Position=projectionMatrix*viewMatrix*wp;}`,
fragmentShader:NOISE_GLSL+SKY_FN+`
uniform float uTime,uFogD,uNight,uRefl,uSea,uFoam,uCarrierH,uWindDir;
uniform vec3 uSunDir,uSunCol,uZen,uMid,uLow,uHor,uDeep,uShal,uFog,uCarrier;
uniform sampler2D uReflTex;
varying vec3 vW;varying float vCrest;varying vec4 vUv4;
void gwn(vec2 q,vec2 dir,float amp,float wl,float spd,float t,float s,inout vec3 tang,inout vec3 bin){
float k=6.2831853/wl;float w=sqrt(9.81*k)*spd;
float f=k*dot(dir,q)-w*t;float sf=sin(f),cf=cos(f);
float WA=k*amp*s;float chop=2.0;
tang+=vec3(-dir.x*dir.x*chop*WA*sf, dir.x*WA*cf, -dir.x*dir.y*chop*WA*sf);
bin +=vec3(-dir.x*dir.y*chop*WA*sf, dir.y*WA*cf, -dir.y*dir.y*chop*WA*sf);}
float waveH(vec2 q,float t,float s){float h=0.;
`+WH_CALLS+`
return h;}
void main(){
float dist=length(cameraPosition-vW);
vec2 q=vW.xz;float s=uSea;
vec3 tang=vec3(1.,0.,0.),bin=vec3(0.,0.,1.);
`+GW_CALLS+`
vec3 Ng=normalize(cross(bin,tang));
float jac=tang.x*bin.z-tang.z*bin.x;
float fade=1./(1.+dist*.00040);
float f2=fade*fade,f3=f2*fade;
vec2 wq=q+vec2(fbm(q*.02+uTime*.05),fbm(q*.02+vec2(9.1,3.3)-uTime*.05))*7.0;
float dx=(sin(wq.x*.55+uTime*2.0)*.55+sin(wq.x*.27-wq.y*.39+uTime*1.45)*.65+sin(wq.y*.77-uTime*2.5)*.4)*.155*fade
+(sin(wq.x*1.55+uTime*3.3)*.45+sin(wq.y*1.75-uTime*2.9)*.45)*.062*f2
+(sin(wq.x*3.7+uTime*5.0)*.4+sin(wq.y*4.1-uTime*4.5)*.4)*.026*f3;
float dz=(sin(wq.y*.52-uTime*1.85)*.55+sin(wq.y*.31+wq.x*.35+uTime*1.25)*.65+sin(wq.x*.73+uTime*2.3)*.4)*.155*fade
+(sin(wq.y*1.5-uTime*3.0)*.45+sin(wq.x*1.7-uTime*3.5)*.45)*.062*f2
+(sin(wq.y*3.9+uTime*4.7)*.4+sin(wq.x*3.5-uTime*5.3)*.4)*.026*f3;
dx+=(fbm(q*.115+uTime*.18)-.5)*.105*fade;
dz+=(fbm(q*.115+vec2(31.7,11.3)+uTime*.18)-.5)*.105*fade;
vec3 N=normalize(Ng+vec3(-dx,0.,-dz)*clamp(s,.25,2.));
vec3 V=normalize(cameraPosition-vW);
float ndv=max(dot(N,V),0.);
float rough=clamp(length(vec2(dx,dz))*2.6,0.,1.);
float fres=clamp(.02+.98*pow(1.-ndv,5.),0.,.88)*(1.-.30*rough)*.92;
/* self shadow of swell */
float shad=0.;
if(dist<1700.0&&uSunDir.y>0.03){
  vec2 sd=normalize(uSunDir.xz+vec2(1e-5));
  float tanE=uSunDir.y/max(length(uSunDir.xz),0.06);
  float h0=waveH(q,uTime,s);
  float o1=waveH(q+sd*11.0,uTime,s)-(h0+tanE*11.0);
  float o2=waveH(q+sd*34.0,uTime,s)-(h0+tanE*34.0);
  shad=clamp(max(o1*0.55,o2*0.30),0.,1.);
}
vec3 R=reflect(-V,N);R.y=abs(R.y);
vec3 skyR=skyGrad(R,uZen,uMid,uLow,uHor,uSunDir,uSunCol,uNight);
vec3 refl=skyR;
if(uRefl>.5&&vUv4.w>0.0){
  vec2 ruv=vUv4.xy/vUv4.w;
  if(ruv.x>.004&&ruv.x<.996&&ruv.y>.004&&ruv.y<.996){
    vec4 uv4=vUv4;
    uv4.xy+=N.xz*0.07*uv4.w*clamp(1.-dist/4500.,0.,1.);
    vec3 tex=texture2DProj(uReflTex,uv4).rgb;
    refl=mix(skyR,tex,.80*clamp(1.-dist/9000.,.25,1.));}}
float eddy=fbm(q*.00052+vec2(uTime*.003,0.));
float eddy2=fbm(q*.0026+vec2(-uTime*.006,7.7));
float csh=smoothstep(.44,.78,fbm(q*.00034+vec2(uTime*.0055,2.3)));
vec3 water=mix(uDeep,uShal,clamp(eddy*.7+vCrest*.34+eddy2*.3,0.,1.));
water*=mix(1.,.70,csh*.65*(1.-uNight*.7));
water*=mix(.84,1.06,clamp(vCrest*.5+.5,0.,1.));
vec3 sunH=normalize(vec3(uSunDir.x,0.0001,uSunDir.z));
float sss=pow(max(dot(V,-sunH),0.),3.)*clamp(vCrest*.5+.5,0.,1.);
water+=uShal*sss*1.25+uSunCol*sss*.24*(1.-uNight);
vec3 col=mix(water,refl,fres);
col*=1.-.34*shad*(1.-uNight*.8);
vec3 H=normalize(uSunDir+V);
float ndh=max(dot(N,H),0.);
float rf=clamp(dist/9000.,0.,1.);
float spec=pow(ndh,mix(1200.,140.,rf))*mix(13.,3.,rf)+pow(ndh,mix(90.,34.,rf))*.5+pow(ndh,20.)*.08;
vec2 vd=normalize(V.xz+vec2(1e-5)),sd2=normalize(uSunDir.xz+vec2(1e-5));
float align=pow(max(dot(vd,sd2),0.),5.);
col+=uSunCol*spec*(1.+align*2.6)*(1.-uNight*.92);
col+=uSunCol*pow(ndh,7.)*align*.10*(1.-uNight);
float glitter=smoothstep(.66,.95,fbm(q*.58+uTime*.8))*pow(ndh,36.)*fade;
col+=uSunCol*glitter*(1.6+align*3.4)*(1.-uNight);
/* wind streaks */
vec2 wd=vec2(sin(uWindDir),-cos(uWindDir));vec2 wp2=vec2(-wd.y,wd.x);
float al2=dot(q,wd),ac2=dot(q,wp2);
float streak=smoothstep(.60,.93,fbm(vec2(al2*.0055,ac2*.10)+vec2(uTime*.05,0.)));
/* foam from surface folding + crests */
float fold=smoothstep(.62,.14,jac);
float capN=fbm(q*.05+uTime*.22);
float foam=(fold*.85+smoothstep(.60,.94,capN)*smoothstep(.30,.92,vCrest)*.75)*clamp(s,0.,2.)*clamp(fade*1.7,0.,1.);
vec2 cl=q-uCarrier.xz;float ch=uCarrierH;
vec2 lc=vec2(cl.x*cos(ch)+cl.y*sin(ch),-cl.x*sin(ch)+cl.y*cos(ch));
float hull=length(lc/vec2(46.,182.));
float hullFoam=smoothstep(1.30,1.02,hull)*smoothstep(.88,1.02,hull)*(.5+.5*fbm(q*.25+uTime*.9));
foam=clamp(foam*uFoam+hullFoam*.3,0.,1.);
col=mix(col,vec3(.93,.97,.98),foam*.74);
col=mix(col,vec3(.88,.95,.97),streak*.15*uFoam*clamp(s,.2,2.)*fade);
vec3 farCol=uFog*.84+uDeep*.16;
col=mix(col,farCol,clamp(1.-exp(-dist*uFogD),0.,1.));
gl_FragColor=vec4(col,1.);}`});
ocean=new THREE.Mesh(buildOceanGeometry(240,30000,2.6),oceanMat);
ocean.frustumCulled=false;ocean.renderOrder=1;scene.add(ocean);

reflRT=new THREE.WebGLRenderTarget(2,2,{type:THREE.HalfFloatType,depthBuffer:true});
}

/* Композитинг облаков по глубине: небо cloudscape (уже лежит в кадре как фон сцены) перекрывает
   геометрию только там, где облако ближе неё. Пиксели чистого неба не трогаем — в них уже фон,
   дождь, снег и прочие полупрозрачные эффекты сцены. */
const CloudShader={
uniforms:{tDiffuse:{value:null},tCloud:{value:null},tDepth:{value:null},tMaskDepth:{value:null},tMaskCov:{value:null},
uNear:{value:.08},uFar:{value:40000},uMaskFar:{value:34000},uTanHalfFov:{value:Math.tan(35*Math.PI/180)},uAspect:{value:1}},
vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
fragmentShader:`uniform sampler2D tDiffuse,tCloud,tDepth,tMaskDepth,tMaskCov;
uniform float uNear,uFar,uMaskFar,uTanHalfFov,uAspect;varying vec2 vUv;
float linZ(float d){float z=d*2.0-1.0;return 2.0*uNear*uFar/(uFar+uNear-z*(uFar-uNear));}
void main(){
vec4 sc=texture2D(tDiffuse,vUv);
float d=texture2D(tDepth,vUv).x;
/* Clear depth is 1.0. Far geometry (30 km ocean at far=40000) also yields d~0.999999;
   the old 0.99999 threshold wrongly treated the sea as sky and clouds did not cover it. */
float geoK=1.0-step(0.9999999,d);
if(geoK<0.001){gl_FragColor=sc;return;}
float zs=linZ(d);
/* zs is depth along the camera axis, while the cloud mask stores ray distance.
   Convert for off-axis pixels, otherwise a cloud can be judged behind the geometry. */
vec2 ndc=vUv*2.0-1.0;
float rayK=length(vec3(ndc.x*uAspect*uTanHalfFov,ndc.y*uTanHalfFov,1.0));
float zsRay=zs*rayK;
float cov=texture2D(tMaskCov,vUv).a;
float zc=texture2D(tMaskDepth,vUv).r*uMaskFar;
float front=smoothstep(-0.6,0.6,(zsRay-zc)/max(zc*0.05,60.0));
float a=clamp(cov*front*geoK,0.0,1.0);
vec3 bg=texture2D(tCloud,vUv).rgb;
gl_FragColor=vec4(mix(sc.rgb,bg,a),sc.a);
}`};

export function initPost(){
/* буферы сцены получают текстуру глубины — по ней пасс облаков решает, облако перед горой или за ней */
const dt1=new THREE.DepthTexture(innerWidth,innerHeight);
const rt1=new THREE.WebGLRenderTarget(innerWidth,innerHeight,{type:THREE.HalfFloatType,depthTexture:dt1});
composer=new EffectComposer(renderer,rt1);
composer.renderTarget2.depthTexture=new THREE.DepthTexture(innerWidth,innerHeight);
composer.addPass(new RenderPass(scene,camera));
/* пасс облаков: небо/облака cloudscape перекрывают геометрию сцены по глубине (включается адаптером) */
cloudPass=new ShaderPass(CloudShader);
cloudPass.enabled=false;
composer.addPass(cloudPass);
bloom=new UnrealBloomPass(new THREE.Vector2(innerWidth,innerHeight),.52,.78,.72);
composer.addPass(bloom);
const GradeShader={
uniforms:{tDiffuse:{value:null},uSun:{value:new THREE.Vector2(.5,.5)},uSunVis:{value:0},uShaft:{value:.40},
uFlare:{value:.85},uAspect:{value:1},uTime:{value:0},uVig:{value:.34},uCA:{value:.0015},
uGrey:{value:0},uBlack:{value:0},uRed:{value:0},uBlur:{value:0}},
vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
fragmentShader:`uniform sampler2D tDiffuse;uniform vec2 uSun;
uniform float uSunVis,uShaft,uFlare,uAspect,uTime,uVig,uCA,uGrey,uBlack,uRed,uBlur;varying vec2 vUv;
vec3 ghost(vec2 uv,vec2 p,float rad,vec3 tint,float amt){
float r=length((uv-p)*vec2(uAspect,1.0));
float g=smoothstep(rad,0.0,r);g=g*g;
return tint*g*amt;}
void main(){vec2 uv=vUv;vec2 c=uv-0.5;float r2=dot(c,c);
vec2 off=c*(uCA+uBlur*0.004)*r2*4.0;
vec3 col;col.r=texture2D(tDiffuse,uv+off).r;col.g=texture2D(tDiffuse,uv).g;col.b=texture2D(tDiffuse,uv-off).b;
if(uBlur>0.004){
vec2 b=vec2(uBlur*0.0045)/vec2(uAspect,1.0);
vec3 s=texture2D(tDiffuse,uv+vec2(b.x,0.)).rgb+texture2D(tDiffuse,uv-vec2(b.x,0.)).rgb
+texture2D(tDiffuse,uv+vec2(0.,b.y)).rgb+texture2D(tDiffuse,uv-vec2(0.,b.y)).rgb;
col=mix(col,s*0.25,clamp(uBlur*0.75,0.,0.9));}
if(uShaft>0.001&&uSunVis>0.5){
vec2 dir=uSun-uv;float dl=length(dir);vec3 acc=vec3(0.);float w=1.0;
for(int i=0;i<12;i++){float t=float(i)/12.0;vec2 p=uv+dir*t*0.9;
vec3 s=texture2D(tDiffuse,p).rgb;float lum=max(max(s.r,s.g),s.b);
acc+=s*max(lum-1.0,0.0)*w;w*=0.87;}
acc/=12.0;col+=acc*uShaft*smoothstep(1.3,0.0,dl);}
if(uFlare>0.001&&uSunVis>0.5){
vec2 dv=uSun-vec2(0.5);
float edge=smoothstep(0.95,0.30,length(dv*vec2(uAspect,1.0)));
vec3 fl=vec3(0.0);
fl+=ghost(uv,vec2(0.5)+dv*(-0.35),0.055,vec3(0.30,0.72,1.00),0.30);
fl+=ghost(uv,vec2(0.5)+dv*0.30,0.032,vec3(1.00,0.52,0.22),0.26);
fl+=ghost(uv,vec2(0.5)+dv*0.62,0.075,vec3(0.22,1.00,0.68),0.16);
fl+=ghost(uv,vec2(0.5)+dv*1.25,0.100,vec3(1.00,0.80,0.35),0.14);
fl+=ghost(uv,vec2(0.5)+dv*1.75,0.042,vec3(0.78,0.34,1.00),0.20);
float hr=length((uv-uSun)*vec2(uAspect,1.0));
fl+=vec3(1.0,0.72,0.42)*smoothstep(0.205,0.175,hr)*smoothstep(0.130,0.160,hr)*0.32;
float st=exp(-abs(uv.y-uSun.y)*150.0)*exp(-abs(uv.x-uSun.x)*2.6);
fl+=vec3(0.32,0.74,1.0)*st*0.55;
col+=fl*uFlare*edge*(1.0-uBlack);}
float lum=dot(col,vec3(.299,.587,.114));
col=mix(col,vec3(lum)*0.72,uGrey);
float rr=length((uv-vec2(0.5,0.46))*vec2(uAspect,1.0));
float rad=mix(0.95,0.10,uBlack);
float tunnel=smoothstep(rad,rad*0.35,rr);
col*=mix(1.0,tunnel,uBlack);
col=mix(col,col*vec3(1.45,0.26,0.24)+vec3(0.10,0.0,0.0),uRed);
col*=1.0-uVig*smoothstep(0.12,0.9,r2*2.0);
float g=fract(sin(dot(uv*vec2(1234.5,6789.1)+uTime,vec2(12.9898,78.233)))*43758.5453);
col+=(g-0.5)*0.004;
gl_FragColor=vec4(col,1.);}`};
gradePass=new ShaderPass(GradeShader);
composer.addPass(gradePass);
composer.addPass(new OutputPass());
composer.setPixelRatio(Math.min(devicePixelRatio,1.6));
}

export function resizeRefl(){const pr=renderer.getPixelRatio();
reflRT.setSize(Math.max(2,Math.floor(innerWidth*pr*.5)),Math.max(2,Math.floor(innerHeight*pr*.5)));}

export {sprite,canvasTex,seaHeight,GERSTNER_V};
