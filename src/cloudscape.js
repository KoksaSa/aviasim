/* cloudscape.js
   Визуализация неба, облаков, грозы и дымки на Canvas2D.
   Переиспользуемый модуль: камерой, временем суток, скоростью и циклом кадров управляет вызывающий код.
   Внешних зависимостей нет. */

export function createCloudscape(canvas, opts = {}) {

/* ============================ ОПЦИИ ============================ */
const O = Object.assign({
  horizonOffset: 0.5,   // доля высоты canvas, где проходит горизонт (0.5 совпадает с перспективой Three.js)
  attachInput: false,   // не поддерживается: ввод остаётся за вызывающим кодом
  showPanel: false,     // не поддерживается: DOM-панель в модуль не входит
  audio: false,         // false — AudioContext не создаётся; звук грома приходит через onBolt
  onBolt: null,         // (worldX, worldZ, dist, intensity) => void — один раз при рождении молнии
  onStormToggle: null,  // (bool) => void — при смене storm в setWeather
  sea: true,            // рисовать ли море внутри модуля (false — море рисует внешний рендерер)
  condensation: true,   // пелена и капли на «стекле»
  condensationDrops: true, // false — рисуется только пелена, капли приходят из внешнего кокпита
  vignette: true,       // виньетка
  grain: true,          // зерно плёнки
  scrims: true,         // верхняя/нижняя затемняющие полосы под UI
  autoexp: true,        // автоэкспозиция «глаза»
  shake: true,          // тряска картинки от турбулентности и молний
  mask: false,          // рисовать карту глубины/покрытия облаков для 3D-композитинга (getMaskCanvases)
  cloudBudget: 1,       // доля облаков в сцене; меньше — быстрее, но небо беднее
  sunAngles: null       // (hour) => {el, az} в радианах; null — формула демо
}, opts || {});

const ctx = canvas.getContext('2d');

/* ============================ БАЗА ============================ */
const clamp = (v,a,b)=> v<a?a:(v>b?b:v);
const lerp  = (a,b,t)=> a+(b-a)*t;
const rand  = (a,b)=> a+Math.random()*(b-a);
const smooth= t => t*t*(3-2*t);
const wrapPI= a => { a=(a+Math.PI)%(Math.PI*2); if(a<0)a+=Math.PI*2; return a-Math.PI; };
const mix3  = (a,b,t)=>[a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];
const css   = (c,a)=> 'rgba('+(clamp(c[0],0,255)|0)+','+(clamp(c[1],0,255)|0)+','+(clamp(c[2],0,255)|0)+','+(a===undefined?1:a)+')';

let W=0,H=0,DPR=1,horizonY=0,FOCAL=800,vignGrad=null,topScrim=null,botScrim=null;
const NEAR=30;

/* Маска облаков для внешнего 3D-композитинга: глубина (дальность облака) и покрытие.
   Глубина — серый цвет на непрозрачном холсте, покрытие — альфа на прозрачном. */
const MASK_FAR=34000;
let maskDepthCanvas=null,maskCovCanvas=null,maskDCtx=null,maskCCtx=null,maskW=0,maskH=0;

/* ============================ НАСТРОЙКИ ============================ */
const DEF = { hour:17.5, glow:.70, density:.60, cloudScale:1, deck:1550, haze:.55,
              speed:280, turb:.25, fov:70,
              storm:false, stormRate:.5, wind:0, windZ:0 };
const cfg = Object.assign({}, DEF);

/* подобранные параметры запотевания — зашиты в код */
const FOG = { attack:4.2, dry:0.62, veil:0.71, edgeBias:1.70, wisps:0.28,
              dropLife:9.0, drops:70, dropSize:1.00, runs:10, runSpeed:0.10 };

/* ============================ ПАЛИТРЫ ВРЕМЕНИ СУТОК ============================ */
const NIGHT={skyT:[3,7,22],skyM:[9,17,42],skyH:[24,38,70],haze:[44,60,92],sunCore:[235,242,255],sunGlow:[150,185,235],
  lit:[122,142,178],shade:[20,28,54],amb:[70,88,124],gFar:[42,58,86],gMid:[26,40,64],gNear:[14,26,46],gDeep:[7,15,30],
  veil:[168,182,212],ray:[190,215,255],stars:1,city:1,glowMul:.55};
const DAWN={skyT:[38,54,118],skyM:[124,108,168],skyH:[255,190,150],haze:[246,206,180],sunCore:[255,238,205],sunGlow:[255,172,112],
  lit:[255,228,206],shade:[118,108,158],amb:[234,204,204],gFar:[186,172,192],gMid:[100,112,142],gNear:[48,74,102],gDeep:[24,46,74],
  veil:[246,230,222],ray:[255,196,150],stars:.12,city:.6,glowMul:1};
const DAY={skyT:[14,70,148],skyM:[56,130,196],skyH:[186,222,246],haze:[206,228,244],sunCore:[255,255,248],sunGlow:[255,238,178],
  lit:[255,255,255],shade:[142,172,204],amb:[224,238,250],gFar:[148,188,212],gMid:[84,130,158],gNear:[42,90,118],gDeep:[24,62,90],
  veil:[255,255,255],ray:[255,244,210],stars:0,city:.12,glowMul:.8};
const SUNSET={skyT:[44,36,112],skyM:[186,88,122],skyH:[255,158,94],haze:[255,180,132],sunCore:[255,224,176],sunGlow:[255,142,84],
  lit:[255,198,152],shade:[98,76,142],amb:[244,172,152],gFar:[202,152,152],gMid:[112,92,122],gNear:[54,60,94],gDeep:[24,36,66],
  veil:[250,228,212],ray:[255,170,110],stars:.08,city:.8,glowMul:1.15};
const DUSK={skyT:[14,18,54],skyM:[56,48,108],skyH:[178,110,130],haze:[152,122,152],sunCore:[255,214,180],sunGlow:[255,150,112],
  lit:[192,162,182],shade:[54,50,98],amb:[130,118,152],gFar:[92,84,116],gMid:[52,54,88],gNear:[26,36,64],gDeep:[12,22,44],
  veil:[196,186,206],ray:[255,170,140],stars:.5,city:1,glowMul:.8};
const STOPS=[[0,NIGHT],[4.6,NIGHT],[6.3,DAWN],[8.6,DAY],[16.4,DAY],[18.35,SUNSET],[19.9,DUSK],[21.4,NIGHT],[24,NIGHT]];
const PC=['skyT','skyM','skyH','haze','sunCore','sunGlow','lit','shade','amb','gFar','gMid','gNear','gDeep','veil','ray'];
const PS=['stars','city','glowMul'];

function paletteAt(h){
  h=((h%24)+24)%24;
  let i=0; while(i<STOPS.length-2 && h>STOPS[i+1][0]) i++;
  const a=STOPS[i], b=STOPS[i+1];
  const t=smooth(clamp((h-a[0])/(b[0]-a[0]||1),0,1));
  const out={};
  for(const k of PC) out[k]=mix3(a[1][k],b[1][k],t);
  for(const k of PS) out[k]=lerp(a[1][k],b[1][k],t);
  return out;
}
function defSunAngles(h){
  return { el:Math.sin((h-6)/12*Math.PI)*0.62, az:(h-12)/12*0.8+0.22 };
}
const sunAngles = typeof O.sunAngles==='function' ? O.sunAngles : defSunAngles;

/* ============================ СПРАЙТЫ ОБЛАКОВ ============================ */
const SP={};
const PUFF_STEPS=6;
function mkC(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}

/* мягкая горизонтальная полоса — гребни волн, пена, блики */
function streakSprite(col,a){
  const c=mkC(256,64),p=c.getContext('2d');
  let g=p.createLinearGradient(0,0,0,64);
  g.addColorStop(0,css(col,0)); g.addColorStop(.5,css(col,a)); g.addColorStop(1,css(col,0));
  p.fillStyle=g; p.fillRect(0,0,256,64);
  p.globalCompositeOperation='destination-in';
  g=p.createLinearGradient(0,0,256,0);
  g.addColorStop(0,'rgba(0,0,0,0)'); g.addColorStop(.22,'rgba(0,0,0,1)');
  g.addColorStop(.78,'rgba(0,0,0,1)'); g.addColorStop(1,'rgba(0,0,0,0)');
  p.fillStyle=g; p.fillRect(0,0,256,64);
  p.globalCompositeOperation='source-over';
  return c;
}

const puffTex=(function(){
  const pockets=[];
  for(let i=0;i<8;i++) pockets.push({x:rand(30,98),y:rand(32,102),r:rand(10,20),dark:Math.random()<.62,al:rand(.06,.13)});
  return {pockets};
})();

function buildPuffStep(t,pal){
  const c=mkC(128,128), p=c.getContext('2d');
  const shCore=mix3(pal.lit,pal.shade,.50);
  const core=mix3(shCore,pal.lit,t);
  const edge=mix3(core,pal.amb,.55);
  const deep=mix3(core,pal.shade,.60);

  let g=p.createRadialGradient(64,60,0,64,64,64);
  g.addColorStop(0.00,css(core,1));
  g.addColorStop(0.45,css(core,1));
  g.addColorStop(0.62,css(mix3(core,edge,.35),.98));
  g.addColorStop(0.78,css(mix3(core,edge,.70),.86));
  g.addColorStop(0.90,css(edge,.46));
  g.addColorStop(0.97,css(edge,.12));
  g.addColorStop(1.00,css(edge,0));
  p.fillStyle=g; p.fillRect(0,0,128,128);

  p.globalCompositeOperation='source-atop';
  g=p.createLinearGradient(0,0,0,128);
  g.addColorStop(0.00,css(mix3(core,pal.sunGlow,.35),.34*(.35+.65*t)));
  g.addColorStop(0.42,css(core,0));
  g.addColorStop(0.72,css(deep,.16*(1-t*.35)));
  g.addColorStop(1.00,css(deep,.42*(1-t*.45)));
  p.fillStyle=g; p.fillRect(0,0,128,128);

  for(const k of puffTex.pockets){
    const col=k.dark?deep:mix3(core,pal.lit,.55);
    const al=k.al*(k.dark?.9:.7);
    g=p.createRadialGradient(k.x,k.y,0,k.x,k.y,k.r*1.4);
    g.addColorStop(0,css(col,al)); g.addColorStop(1,css(col,0));
    p.fillStyle=g; p.beginPath(); p.arc(k.x,k.y,k.r*1.4,0,7); p.fill();
  }
  p.globalCompositeOperation='source-over';
  return c;
}

function buildSprites(pal){
  SP.puffs=[];
  for(let i=0;i<PUFF_STEPS;i++) SP.puffs.push(buildPuffStep(i/(PUFF_STEPS-1),pal));
  SP.lit=SP.puffs[PUFF_STEPS-1];
  SP.shade=SP.puffs[0];

  /* тёмная палитра для грозовых туч */
  const sp=Object.assign({},pal,{
    lit:mix3(pal.lit,[46,54,74],.74),
    shade:mix3(pal.shade,[8,12,24],.62),
    amb:mix3(pal.amb,[34,42,62],.66),
    sunGlow:mix3(pal.sunGlow,[90,104,140],.55)
  });
  SP.puffsStorm=[];
  for(let i=0;i<PUFF_STEPS;i++) SP.puffsStorm.push(buildPuffStep(i/(PUFF_STEPS-1),sp));

  const B=mkC(128,128), b=B.getContext('2d');
  let g=b.createRadialGradient(64,64,0,64,64,64);
  const shCol=mix3(pal.shade,pal.amb,.25);
  g.addColorStop(0,css(shCol,.5)); g.addColorStop(.55,css(shCol,.22)); g.addColorStop(1,css(shCol,0));
  b.fillStyle=g; b.fillRect(0,0,128,128);
  SP.baseSh=B;

  const G=mkC(128,128), q=G.getContext('2d');
  g=q.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,css(pal.sunGlow,.85)); g.addColorStop(.4,css(pal.sunGlow,.32)); g.addColorStop(1,css(pal.sunGlow,0));
  q.fillStyle=g; q.fillRect(0,0,128,128);
  SP.glow=G;

  /* капля конденсата на «стекле»: мутное тело, светлая кромка, блик */
  const DR=mkC(64,64), dr=DR.getContext('2d');
  g=dr.createRadialGradient(32,32,0,32,32,30);
  g.addColorStop(0.00,css(mix3(pal.veil,[255,255,255],.5),.10));
  g.addColorStop(0.62,css(pal.veil,.16));
  g.addColorStop(0.82,css(mix3(pal.veil,[255,255,255],.65),.55));
  g.addColorStop(0.94,css(pal.veil,.28));
  g.addColorStop(1.00,css(pal.veil,0));
  dr.fillStyle=g; dr.beginPath(); dr.arc(32,32,30,0,7); dr.fill();
  g=dr.createRadialGradient(24,22,0,24,22,7);
  g.addColorStop(0,'rgba(255,255,255,.85)'); g.addColorStop(1,'rgba(255,255,255,0)');
  dr.fillStyle=g; dr.beginPath(); dr.arc(24,22,7,0,7); dr.fill();
  SP.drop=DR;

  const D=mkC(512,256), d=D.getContext('2d');
  g=d.createLinearGradient(0,0,0,256);
  /* Soft top edge: the far cloud deck is a strip at the horizon, and a hard lit upper row
     reads as a straight white line across the windscreen. */
  g.addColorStop(0,css(pal.lit,0)); g.addColorStop(.035,css(pal.lit,.55));
  g.addColorStop(.16,css(mix3(pal.lit,pal.amb,.4),.74));
  g.addColorStop(.40,css(pal.amb,.40)); g.addColorStop(.68,css(pal.amb,.16)); g.addColorStop(1,css(pal.amb,0));
  d.fillStyle=g; d.fillRect(0,0,512,256);
  for(let i=0;i<260;i++){
    const t=Math.pow(Math.random(),1.7), y=t*232, x=Math.random()*512;
    const rr=14+Math.random()*48*(.35+t), a=(.10+Math.random()*.5)*(1-t*.85);
    const col=t<.45?pal.lit:mix3(pal.amb,pal.shade,t*.7);
    for(let dx=-512;dx<=512;dx+=512){
      const cx=x+dx; if(cx+rr<-4||cx-rr>516) continue;
      g=d.createRadialGradient(cx,y,0,cx,y,rr);
      g.addColorStop(0,css(col,a)); g.addColorStop(.55,css(col,a*.55)); g.addColorStop(1,css(col,0));
      d.fillStyle=g; d.beginPath(); d.arc(cx,y,rr,0,7); d.fill();
    }
  }
  SP.deck=D;

  /* морская рябь: светлые и тёмные гребни, пена, солнечные блики */
  SP.swellLit=streakSprite(mix3(pal.lit,pal.skyH,.40),.55);
  SP.swellDark=streakSprite(mix3(pal.gDeep,[3,10,24],.55),.60);
  SP.foam=streakSprite(mix3(pal.lit,[255,255,255],.55),.85);
  SP.glint=streakSprite(mix3(pal.sunGlow,pal.lit,.30),.95);

  /* цвет дождевой завесы */
  SP.rainCol=mix3(mix3(pal.shade,pal.amb,.4),[30,40,58],.45);

  buildImpostors();
}

function genImpShape(){
  const R=126, Hc=R*rand(.24,.44), list=[];
  const shadeOf=oy=>clamp(1-oy/(Hc*1.05+12),0,1);
  for(let i=0;i<6;i++){
    const ox=rand(-.66,.66)*R, or=R*rand(.30,.52), fk=rand(.36,.50);
    list.push({ox,oy:or*fk,or,fk,st:rand(.9,1.18),shade:rand(.85,1)});
  }
  for(let i=0;i<3;i++){
    list.push({ox:rand(-.72,.72)*R,oy:R*rand(.02,.06),or:R*rand(.22,.40),
      fk:rand(.14,.22),st:rand(1,1.3),shade:1,faint:true});
  }
  for(let i=0;i<8;i++){
    const a=rand(0,Math.PI*2), rr=Math.sqrt(Math.random())*R*.8, hN=Math.pow(Math.random(),1.3);
    const or=R*rand(.26,.46)*(1-.18*hN), oy=or+hN*Math.max(0,Hc-or);
    list.push({ox:Math.cos(a)*rr,oy,or,fk:0,st:rand(.85,1.2),shade:shadeOf(oy)});
  }
  for(let i=0;i<16;i++){
    const a=rand(0,Math.PI*2), rr=Math.sqrt(Math.random())*R*1.02, hN=Math.pow(Math.random(),.7);
    const or=R*rand(.10,.24), oy=or+hN*Math.max(0,Hc-or*.4);
    list.push({ox:Math.cos(a)*rr,oy,or,fk:0,st:rand(.85,1.25),shade:shadeOf(oy)});
  }
  for(let i=0;i<6;i++){
    const or=R*rand(.08,.16);
    list.push({ox:rand(-.5,.5)*R,oy:Hc*rand(.75,1.05)+or,or,fk:0,st:rand(.9,1.2),shade:shadeOf(Hc)});
  }
  list.sort((a,b)=>a.oy-b.oy);
  return list;
}
const impShapes=[genImpShape(),genImpShape(),genImpShape()];
function buildImpostors(){
  const make=puffs=>impShapes.map(list=>{
    const BW=384,BH=168,baseY=150;
    const cvs=mkC(BW,BH), g=cvs.getContext('2d');
    g.globalAlpha=.35;
    g.drawImage(SP.baseSh,BW*.5-BW*.44,baseY-16,BW*.88,26);
    for(const p of list){
      const idx=Math.round(clamp(1-p.shade,0,1)*(PUFF_STEPS-1));
      const spr=puffs[idx];
      const x=BW*.5+p.ox, y=baseY-p.oy, rx=p.or*p.st, ry=p.or*(p.fk||1);
      g.globalAlpha=p.faint?.45:.92;
      g.drawImage(spr,x-rx,y-ry,rx*2,ry*2);
    }
    g.globalAlpha=1;
    return {cvs,bw:BW,bh:BH,baseY};
  });
  SP.imps=make(SP.puffs);
  SP.impsStorm=make(SP.puffsStorm);
}

function buildStaticSprites(){
  const M=mkC(96,96), m=M.getContext('2d');
  let g=m.createRadialGradient(44,42,4,48,48,44);
  g.addColorStop(0,'#f4f7ff'); g.addColorStop(.75,'#d9e2f4'); g.addColorStop(1,'#aebcd8');
  m.fillStyle=g; m.beginPath(); m.arc(48,48,42,0,7); m.fill();
  m.fillStyle='rgba(150,165,195,.5)';
  [[34,36,7],[58,30,5],[62,56,9],[40,62,6],[52,46,4],[28,52,4]].forEach(c=>{
    m.beginPath(); m.arc(c[0],c[1],c[2],0,7); m.fill();
  });
  m.globalCompositeOperation='source-atop';
  g=m.createRadialGradient(78,40,10,78,40,62);
  g.addColorStop(0,'rgba(20,28,52,0)'); g.addColorStop(.7,'rgba(20,28,52,.12)'); g.addColorStop(1,'rgba(20,28,52,.55)');
  m.fillStyle=g; m.fillRect(0,0,96,96);
  SP.moon=M;
  const MG=mkC(128,128), mg=MG.getContext('2d');
  g=mg.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'rgba(180,205,245,.55)'); g.addColorStop(.4,'rgba(160,190,235,.18)'); g.addColorStop(1,'rgba(160,190,235,0)');
  mg.fillStyle=g; mg.fillRect(0,0,128,128);
  SP.moonGlow=MG;

  const LG=mkC(64,64), l=LG.getContext('2d');
  g=l.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba(255,214,140,.9)'); g.addColorStop(.35,'rgba(255,190,110,.35)'); g.addColorStop(1,'rgba(255,180,100,0)');
  l.fillStyle=g; l.fillRect(0,0,64,64);
  SP.light=LG;

  /* холодно-голубое свечение молнии */
  const BG=mkC(128,128), bg=BG.getContext('2d');
  g=bg.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'rgba(200,220,255,.95)'); g.addColorStop(.35,'rgba(150,185,255,.38)'); g.addColorStop(1,'rgba(120,160,255,0)');
  bg.fillStyle=g; bg.fillRect(0,0,128,128);
  SP.boltGlow=BG;

  /* мягкое тёмное пятно — тени облаков и дождя на воде */
  const SH=mkC(128,128), sh2=SH.getContext('2d');
  g=sh2.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'rgba(0,0,10,.62)'); g.addColorStop(.6,'rgba(0,0,10,.30)'); g.addColorStop(1,'rgba(0,0,10,0)');
  sh2.fillStyle=g; sh2.fillRect(0,0,128,128);
  SP.shadow=SH;

  SP.grain=[];
  for(let t=0;t<3;t++){
    const G=mkC(144,144), p=G.getContext('2d'), id=p.createImageData(144,144), d=id.data;
    for(let i=0;i<d.length;i+=4){ const v=(Math.random()*255)|0; d[i]=d[i+1]=d[i+2]=v; d[i+3]=(Math.random()*26)|0; }
    p.putImageData(id,0,0);
    SP.grain.push(ctx.createPattern(G,'repeat'));
  }

  /* мягкое пятно покрытия облака для маски композитинга */
  const MB=mkC(64,64), mb=MB.getContext('2d');
  g=mb.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba(255,255,255,1)');
  g.addColorStop(.5,'rgba(255,255,255,.92)');
  g.addColorStop(.76,'rgba(255,255,255,.5)');
  g.addColorStop(.92,'rgba(255,255,255,.14)');
  g.addColorStop(1,'rgba(255,255,255,0)');
  mb.fillStyle=g; mb.fillRect(0,0,64,64);
  SP.maskBlob=MB;
}

/* ============================ КАМЕРА / ПРОЕКЦИЯ ============================ */
const cam={x:0,y:620,z:0,yaw:0,pitch:0,roll:0};
let cosY=1,sinY=0,curSpeed=280,fogLevel=0,fogSm=0,wet=0,haze=0;
let camInit=false,camJump=false;
let bolts=[],flash=0,shock=0,stormSm=0,boltTimer=1,sheetTimer=1.4;
let expo=1,expoT=1;
let lastHor=[150,160,175];   // цвет горизонта последнего кадра (sRGB 0..255) — для тумана внешней сцены
let lastVeil=[190,196,205];  // цвет пелены последнего кадра — для запотевания «стекла» во внешнем кокпите
let skyAway=0,skyToward=0,twilightK=0;
const MIN_BOTTOM=540,FAR_REF=24000;
const CLOUD_WORLD_R=30000,CULL_R=31500,DRAW_FAR=34000,FADE_W=6000,FADE_T=2.2;
const LOD_D0=7500,LOD_D1=9800,LOD_I0=17500,LOD_I1=21000;

let pal=paletteAt(cfg.hour), sa=sunAngles(cfg.hour);

function toCam(wx,wy,wz){
  const dx=wx-cam.x,dy=wy-cam.y,dz=wz-cam.z;
  return {x:dx*cosY-dz*sinY, y:dy, z:dx*sinY+dz*cosY};
}
function projCam(p){ const k=FOCAL/p.z; return {x:W*.5+p.x*k, y:horizonY-p.y*k, k}; }
function project(wx,wy,wz){
  const p=toCam(wx,wy,wz); if(p.z<NEAR) return null;
  const k=FOCAL/p.z; return {x:W*.5+p.x*k, y:horizonY-p.y*k, s:k, z:p.z};
}
function domeProject(az,el){
  const rel=wrapPI(az-cam.yaw); if(Math.abs(rel)>1.25) return null;
  const x=W*.5+Math.tan(rel)*FOCAL, y=horizonY-Math.tan(el)*FOCAL/Math.cos(rel);
  if(x<-60||x>W+60||y<-60||y>H+60) return null;
  return {x,y};
}

/* ============================ МИР ============================ */
const groundObjs=[],clouds=[],cirrus=[],streaks=[];

function spawnGroundPos(){
  const dist=160+Math.sqrt(Math.random())*11840, ang=cam.yaw+rand(-1.15,1.15);
  return {x:cam.x+Math.sin(ang)*dist, z:cam.z+Math.cos(ang)*dist};
}
function makeGroundObj(){
  const p=spawnGroundPos(), r=Math.random();
  if(r<.58) return {type:'swell',x:p.x,z:p.z,w:rand(420,1500),h:rand(10,30),
                    dark:Math.random()<.5,ph:rand(0,6),tw:rand(.4,1.2)};
  if(r<.92) return {type:'glint',x:p.x,z:p.z,w:rand(26,120),ph:rand(0,6),tw:rand(1.2,3.2)};
  return {type:'foam',x:p.x,z:p.z,w:rand(90,320),ph:rand(0,6)};
}

function makeCloud(){
  const dist=400+(CLOUD_WORLD_R-400)*Math.sqrt(Math.random());
  const ang=Math.random()*Math.PI*2;
  const r=rand(420,1050), Hc=r*rand(.22,.42);
  const rel=rand(-430,370);
  const puffs=[];
  const shadeOf=oy=>clamp(1-oy/(Hc*1.05+10),0,1);

  const nBase=3+(Math.random()*3|0);
  for(let i=0;i<nBase;i++){
    const a=Math.random()*Math.PI*2, rr=Math.sqrt(Math.random())*r*.72;
    const or=r*rand(.34,.58), flatK=rand(.40,.52);
    puffs.push({ox:Math.cos(a)*rr, oy:or*flatK, oz:Math.sin(a)*rr*.85,
      or, flatK, stretchX:rand(.9,1.15), shade:1, isCore:true});
  }
  const nCore=4+(Math.random()*3|0);
  for(let i=0;i<nCore;i++){
    const a=Math.random()*Math.PI*2, rr=Math.sqrt(Math.random())*r*.78;
    const hN=Math.pow(Math.random(),1.35);
    const or=r*rand(.30,.50)*(1-.22*hN);
    const oy=or+hN*Math.max(0,Hc-or);
    puffs.push({ox:Math.cos(a)*rr, oy, oz:Math.sin(a)*rr*.85,
      or, flatK:0, stretchX:rand(.85,1.2), shade:shadeOf(oy), isCore:true});
  }
  const nDet=8+(Math.random()*7|0);
  for(let i=0;i<nDet;i++){
    const a=Math.random()*Math.PI*2, rr=Math.sqrt(Math.random())*r;
    const hN=Math.pow(Math.random(),.75);
    const or=r*rand(.12,.28);
    const oy=or+hN*Math.max(0,Hc-or*.4);
    puffs.push({ox:Math.cos(a)*rr, oy, oz:Math.sin(a)*rr*.85,
      or, flatK:0, stretchX:rand(.85,1.25), shade:shadeOf(oy), isCore:false});
  }
  puffs.sort((a,b)=>a.oy-b.oy);
  return {x:cam.x+Math.sin(ang)*dist, z:cam.z+Math.cos(ang)*dist,
          rel, r, Hc, puffs, fadeIn:0, imp:(Math.random()*3)|0, drift:rand(2,7),
          storm:Math.random()<.32, stormK:0,
          rainDepth:Math.random()<.45?1:rand(.5,.85), rainPhase:rand(0,6),
          flashAge:99, flashDur:0, flashSeed:0};
}
function cloudBase(c){ return Math.max(MIN_BOTTOM, cfg.deck+c.rel-(c.stormK||0)*350); }

function makeCirrus(){
  const dist=rand(12000,30000), ang=Math.random()*Math.PI*2;
  return {x:cam.x+Math.sin(ang)*dist, y:rand(4800,6800), z:cam.z+Math.cos(ang)*dist,
          r:rand(2600,5200), fadeIn:0, imp:(Math.random()*3)|0};
}
function targetCloudCount(){
  return Math.round((75+1080*cfg.density)*O.cloudBudget);
}
function setCloudBudget(v){ O.cloudBudget=clamp(+v||1,.15,1.5); }
function replenish(){
  if(O.sea){
    for(let i=groundObjs.length-1;i>=0;i--){
      const o=groundObjs[i],dx=o.x-cam.x,dz=o.z-cam.z;
      if(dx*dx+dz*dz>12500*12500){ groundObjs.splice(i,1); continue; }
      if(toCam(o.x,0,o.z).z<-2200) groundObjs.splice(i,1);
    }
    let g=0; while(groundObjs.length<240&&g++<25) groundObjs.push(makeGroundObj());
  }

  for(let i=clouds.length-1;i>=0;i--){
    const c=clouds[i],dx=c.x-cam.x,dz=c.z-cam.z;
    if(dx*dx+dz*dz>CULL_R*CULL_R){ clouds.splice(i,1); continue; }
    if(toCam(c.x,cloudBase(c),c.z).z<-9000) clouds.splice(i,1);
  }
  const tgt=targetCloudCount(); let g=0;
  while(clouds.length<tgt&&g++<80) clouds.push(makeCloud());
  if(clouds.length>tgt+20){
    for(let k=0;k<6&&clouds.length>tgt;k++){
      let mi=0,md=0;
      for(let i=0;i<clouds.length;i++){ const dx=clouds[i].x-cam.x,dz=clouds[i].z-cam.z,d2=dx*dx+dz*dz; if(d2>md){md=d2;mi=i;} }
      clouds.splice(mi,1);
    }
  }
  for(let i=cirrus.length-1;i>=0;i--){
    const c=cirrus[i],dx=c.x-cam.x,dz=c.z-cam.z;
    if(dx*dx+dz*dz>38000*38000||toCam(c.x,c.y,c.z).z<-12000) cirrus.splice(i,1);
  }
  while(cirrus.length<9) cirrus.push(makeCirrus());
}

const stars=[];
for(let i=0;i<260;i++) stars.push({az:rand(0,Math.PI*2),el:rand(.06,1.35),m:rand(.3,1),r:rand(.6,1.9),tw:rand(1,3),ph:rand(0,6)});
for(let i=0;i<150;i++){ const az=rand(0,Math.PI*2);
  stars.push({az,el:clamp(.5+.32*Math.sin(az*1.7+.6)+rand(-.09,.09),.05,1.4),m:rand(.15,.5),r:rand(.5,1.2),tw:rand(1,3),ph:rand(0,6)}); }
let shoot={t:-1,az:0,el:0,da:0,de:0};
for(let i=0;i<70;i++) streaks.push({x:rand(-800,800),y:rand(-500,500),z:rand(60,2200)});

/* капли конденсата: экранные доли, часть — стекающие ручейки */
const drops=[];
function buildDrops(){
  drops.length=0;
  const n=Math.round(FOG.drops), rn=Math.round(FOG.runs);
  for(let i=0;i<n;i++){
    const run=i<rn;
    drops.push({nx:Math.random(),ny:Math.random(),r:rand(2.2,7.5)*(run?1.5:1),
      run,vy:rand(.5,1.6),tw:rand(.5,1),off:rand(0,.3)});
  }
}

/* ============================ ГРОМ (ТОЛЬКО ПРИ opts.audio) ============================ */
let AC=null,noiseBuf=null;
function ensureAudio(){
  if(AC) return;
  try{
    const Ctor=window.AudioContext||window.webkitAudioContext;
    if(!Ctor) return;
    AC=new Ctor();
    const len=(AC.sampleRate*4)|0;
    noiseBuf=AC.createBuffer(1,len,AC.sampleRate);
    const d=noiseBuf.getChannelData(0); let v=0;
    for(let i=0;i<len;i++){ v=(v+(Math.random()*2-1)*.09)*.985; d[i]=Math.tanh(v*2.6); }
  }catch(e){ AC=null; }
}
function thunder(dist){
  if(!O.audio) return;
  ensureAudio(); if(!AC) return;
  if(AC.state==='suspended') AC.resume();
  const vol=clamp(.8-dist/15000,0,.8); if(vol<.05) return;
  const delay=Math.min(9,dist/340), t0=AC.currentTime+delay+.02;
  const src=AC.createBufferSource(); src.buffer=noiseBuf; src.playbackRate.value=rand(.7,1.05);
  const f=AC.createBiquadFilter(); f.type='lowpass';
  f.frequency.setValueAtTime(340,t0); f.frequency.exponentialRampToValueAtTime(65,t0+3);
  const g=AC.createGain(); const dur=rand(2.6,4);
  g.gain.setValueAtTime(.0001,t0);
  g.gain.exponentialRampToValueAtTime(vol,t0+.06+delay*.02);
  g.gain.exponentialRampToValueAtTime(.0001,t0+dur);
  src.connect(f); f.connect(g); g.connect(AC.destination);
  src.start(t0); src.stop(t0+dur+.1);
}

/* ============================ МОЛНИИ ============================ */
function spawnBolt(){
  const cands=[];
  for(const c of clouds){
    if(!c.storm||c.stormK<.5||c.fadeIn<.6) continue;
    const cp=toCam(c.x,cloudBase(c),c.z);
    if(cp.z<400||cp.z>17000) continue;
    const sx=W*.5+cp.x*FOCAL/cp.z;
    if(sx<-W*.3||sx>W*1.3) continue;
    cands.push(c);
  }
  if(!cands.length) return;
  const c=cands[(Math.random()*cands.length)|0];
  const sc=cfg.cloudScale*(1+c.stormK*.95);
  const bx=c.x+rand(-.4,.4)*c.r*sc, bz=c.z+rand(-.4,.4)*c.r*sc;
  const topY=cloudBase(c)+rand(20,120);
  const n=12+(Math.random()*5|0), pts=[];
  let jx=0,jz=0;
  for(let i=0;i<=n;i++){
    const t=i/n, env=Math.sin(t*Math.PI);
    jx+=rand(-1,1)*c.r*.16; jz+=rand(-1,1)*c.r*.16;
    pts.push({x:bx+jx*env, y:topY*(1-t), z:bz+jz*env});
  }
  pts[n].y=0;
  const branches=[], nb=2+(Math.random()*3|0);
  for(let b=0;b<nb;b++){
    const si=3+(Math.random()*Math.max(1,n-6)|0), p0=pts[si];
    const bp=[{x:p0.x,y:p0.y,z:p0.z}];
    let px=p0.x,py=p0.y,pz=p0.z;
    const steps=3+(Math.random()*3|0), dir=Math.random()<.5?-1:1;
    for(let i=1;i<=steps;i++){
      px+=dir*rand(20,90)+rand(-30,30); pz+=rand(-60,60); py-=rand(60,160);
      if(py<0)py=0;
      bp.push({x:px,y:py,z:pz});
      if(py===0)break;
    }
    branches.push(bp);
  }
  const dist=Math.hypot(c.x-cam.x,c.z-cam.z);
  const b={pts,branches,age:0,dur:rand(.3,.55),seed:rand(0,9),dist,cx:bx,cz:bz,topY,r:c.r*sc,_emitted:false};
  bolts.push(b);
  shock=Math.min(1.2,shock+clamp(1-dist/9000,0,1)*.7);
  if(O.audio) thunder(dist);
  if(!b._emitted){
    b._emitted=true;
    if(typeof O.onBolt==='function') O.onBolt(bx,bz,dist,clamp(1-dist/16000,0,1));
  }
}
function boltI(b){
  const t=b.age/b.dur; if(t>=1) return 0;
  const flick=.6+.4*Math.sin(b.age*70+b.seed*7);
  const restrike=b.age<.06?1:((Math.abs(b.age-.16)<.03||Math.abs(b.age-.30)<.02)?.85:.55);
  return clamp((1-t)*(1-t)*flick*restrike*1.6,0,1);
}

/* зарницы внутри облаков */
function spawnSheet(){
  const cands=[];
  for(const c of clouds){
    if(!c.storm||c.stormK<.35||c.fadeIn<.5) continue;
    const cp=toCam(c.x,cloudBase(c),c.z);
    if(cp.z<300||cp.z>18000) continue;
    const sx=W*.5+cp.x*FOCAL/cp.z;
    if(sx<-W*.4||sx>W*1.4) continue;
    cands.push(c);
  }
  if(!cands.length) return;
  const c=cands[(Math.random()*cands.length)|0];
  c.flashAge=0; c.flashDur=rand(.35,.7); c.flashSeed=rand(0,9);
  if(O.audio) thunder(Math.hypot(c.x-cam.x,c.z-cam.z)*1.15);
}
function sheetI(c){
  const t=c.flashAge/c.flashDur; if(t>=1) return 0;
  const flick=.55+.45*Math.sin(c.flashAge*55+c.flashSeed);
  return clamp(Math.pow(1-t,1.6)*flick*1.4,0,1);
}
function drawCloudFlashes(){
  const sc=cfg.cloudScale;
  ctx.save(); ctx.globalCompositeOperation='lighter';
  for(const c of clouds){
    if(c.flashAge>=c.flashDur||c.stormK<.2) continue;
    const I=sheetI(c); if(I<=.02) continue;
    const mk=1+c.stormK*.95, scm=sc*mk;
    const pr=project(c.x,cloudBase(c)+c.Hc*mk*.45*sc,c.z); if(!pr) continue;
    const R=c.r*scm*1.9*pr.s;
    ctx.globalAlpha=I*.30;
    ctx.drawImage(SP.boltGlow,pr.x-R,pr.y-R,R*2,R*2);
    const R2=R*.45;
    ctx.globalAlpha=I*.35;
    ctx.drawImage(SP.boltGlow,pr.x-R2,pr.y-R2*.9,R2*2,R2*2);
  }
  ctx.restore(); ctx.globalAlpha=1;
}

function projPath(pts){
  const out=[];
  for(const p of pts) out.push(project(p.x,p.y,p.z));
  return out;
}
function strokeSegs(pp,width,style){
  ctx.strokeStyle=style; ctx.lineWidth=width;
  ctx.beginPath(); let pen=false;
  for(const p of pp){
    if(!p){ pen=false; continue; }
    if(!pen){ ctx.moveTo(p.x,p.y); pen=true; } else ctx.lineTo(p.x,p.y);
  }
  ctx.stroke();
}
function drawBolts(){
  if(!bolts.length) return;
  ctx.save();
  ctx.globalCompositeOperation='lighter'; ctx.lineCap='round'; ctx.lineJoin='round';
  for(const b of bolts){
    const I=boltI(b); if(I<=.015) continue;
    const pp=projPath(b.pts);
    let first=null,last=null;
    for(const p of pp){ if(p){ if(!first)first=p; last=p; } }
    if(!first||!last) continue;
    const lw=clamp(5200/b.dist,.7,3.4);
    /* вспышка внутри тучи */
    const gr=Math.max(40,b.r*1.7*first.s);
    ctx.globalAlpha=.55*I;
    ctx.drawImage(SP.boltGlow,first.x-gr,first.y-gr,gr*2,gr*2);
    /* подсветка моря в точке удара */
    const gw=Math.max(26,520*last.s), gh=Math.max(6,gw*.20);
    ctx.globalAlpha=.5*I;
    ctx.drawImage(SP.boltGlow,last.x-gw,last.y-gh,gw*2,gh*2);
    ctx.globalAlpha=1;
    strokeSegs(pp,lw*7,css([110,150,255],.15*I));
    strokeSegs(pp,lw*3,css([165,195,255],.38*I));
    strokeSegs(pp,lw,css([255,255,255],.95*I));
    for(const br of b.branches){
      const bp=projPath(br);
      strokeSegs(bp,lw*3.5,css([140,175,255],.20*I));
      strokeSegs(bp,lw*.55,css([235,242,255],.8*I));
    }
  }
  ctx.restore(); ctx.globalAlpha=1;
}

/* ============================ ТЕНИ ОБЛАКОВ И ДОЖДЬ ============================ */
function drawShadows(pal,sa){
  if(sa.el<.04) return;
  const sy=Math.sin(sa.el), cE=Math.cos(sa.el);
  const ox=-Math.sin(sa.az)*cE/sy, oz=-Math.cos(sa.az)*cE/sy;
  const ol=Math.hypot(ox,oz)||1, nx=ox/ol, nz=oz/ol;
  const stretch=clamp(ol,0,3);
  const alphaK=(.2+.55*clamp(sa.el/.3,0,1))*(.35+.65*cfg.glow);
  const sc=cfg.cloudScale;
  for(const c of clouds){
    if(c.fadeIn<.06) continue;
    const mk=1+c.stormK*.95, scm=sc*mk;
    const by=cloudBase(c);
    const cx=c.x+ox*by, cz=c.z+oz*by;
    const dx=cx-cam.x, dz=cz-cam.z, d2=dx*dx+dz*dz;
    if(d2>15000*15000) continue;
    const dist=Math.sqrt(d2);
    const vis=clamp((15000-dist)/5000,0,1)*c.fadeIn*(1-haze*.55);
    if(vis<=.02) continue;
    const A=project(cx,0,cz); if(!A) continue;
    if(A.x<-W*.4||A.x>W*1.4) continue;
    const Lr=c.r*scm*(1+stretch*.7);
    let maj=c.r*scm*A.s*(1+stretch*.35), ang=0;
    const B=project(cx+nx*Lr,0,cz+nz*Lr);
    if(B){
      const vx=B.x-A.x, vy=B.y-A.y, l=Math.hypot(vx,vy);
      if(l>2){ maj=Math.max(maj,l*1.15); ang=Math.atan2(vy,vx); }
    }
    const minr=Math.max(1.5,c.r*scm*A.s*.9);
    if(maj<2||maj>W*2.5) continue;
    const a=.34*vis*alphaK*(.55+.45*c.stormK);
    ctx.save();
    ctx.translate(A.x,A.y); ctx.rotate(ang);
    ctx.globalAlpha=a;
    ctx.drawImage(SP.shadow,-maj,-minr,maj*2,minr*2);
    ctx.restore();
  }
  ctx.globalAlpha=1;
}

function drawRain(pal){
  const col=SP.rainCol;
  const sc=cfg.cloudScale;
  for(const c of clouds){
    if(c.stormK<.15||c.fadeIn<.05) continue;
    const mk=1+c.stormK*.95, scm=sc*mk;
    const by=cloudBase(c);
    const dx=c.x-cam.x, dz=c.z-cam.z, d2=dx*dx+dz*dz;
    if(d2>13000*13000) continue;
    const dist=Math.sqrt(d2);
    const vis=clamp((13000-dist)/4500,0,1)*c.fadeIn;
    if(vis<=.02) continue;
    const depth=by*c.rainDepth;
    const nS=4;
    for(let i=0;i<nS;i++){
      const fx=(i-(nS-1)/2)*.5+Math.sin(simT*.35+c.rainPhase+i*2.1)*.06;
      const wx=c.x+fx*c.r*scm*1.4, wz=c.z+Math.sin(c.rainPhase*3+i)*c.r*scm*.22;
      const top=project(wx,by,wz); if(!top) continue;
      const bot=project(wx,by-depth,wz); if(!bot) continue;
      const wTop=c.r*scm*.30*top.s, wBot=wTop*.55;
      if(Math.max(top.x,bot.x)+wTop<-40||Math.min(top.x,bot.x)-wTop>W+40) continue;
      const a=.14*c.stormK*vis;
      const g=ctx.createLinearGradient(0,top.y,0,bot.y);
      g.addColorStop(0,css(col,a));
      g.addColorStop(.7,css(col,a*.55));
      g.addColorStop(1,css(col,c.rainDepth>=.99?a*.25:0));
      ctx.fillStyle=g;
      ctx.beginPath();
      ctx.moveTo(top.x-wTop,top.y); ctx.lineTo(top.x+wTop,top.y);
      ctx.lineTo(bot.x+wBot,bot.y); ctx.lineTo(bot.x-wBot,bot.y);
      ctx.closePath(); ctx.fill();
      if(c.rainDepth>=.99){
        const pw=Math.max(10,c.r*scm*.9*bot.s);
        ctx.globalAlpha=.10*c.stormK*vis;
        ctx.drawImage(SP.shadow,bot.x-pw,bot.y-pw*.18,pw*2,pw*.36);
        ctx.globalAlpha=1;
      }
    }
  }
}

/* ============================ ОБНОВЛЕНИЕ МИРА ============================ */
let simT=0, frameDt=0, builtHour=-99, buildClock=0, lastBuild=0;

function update(dt){
  if(!(dt>0)) dt=0;
  simT+=dt; frameDt=dt;
  cosY=Math.cos(cam.yaw); sinY=Math.sin(cam.yaw);

  /* резкий скачок камеры — мир облаков и бликов пересобираем под новую точку */
  if(camJump){
    camJump=false;
    fogLevel=0; fogSm=0; wet=0;
    clouds.length=0; cirrus.length=0; groundObjs.length=0;
    const tgt0=targetCloudCount();
    for(let i=0;i<tgt0;i++){ const c=makeCloud(); c.fadeIn=1; clouds.push(c); }
    for(let i=0;i<9;i++){ const c=makeCirrus(); c.fadeIn=1; cirrus.push(c); }
    if(O.sea){ for(let i=0;i<240;i++) groundObjs.push(makeGroundObj()); }
  }

  pal=paletteAt(cfg.hour);
  sa=sunAngles(cfg.hour);

  buildClock+=dt*1000;
  let dh=Math.abs(cfg.hour-builtHour); dh=Math.min(dh,24-dh);
  if(dh>.035&&buildClock-lastBuild>120){ buildSprites(pal); builtHour=cfg.hour; lastBuild=buildClock; }

  const fs=dt/FADE_T, sc=cfg.cloudScale;
  stormSm+=((cfg.storm?1:0)-stormSm)*Math.min(1,dt*.7);
  for(const c of clouds){
    c.x+=(c.drift+cfg.wind)*dt;
    c.z+=cfg.windZ*dt;
    if(c.fadeIn<1) c.fadeIn=Math.min(1,c.fadeIn+fs);
    c.stormK+=(((cfg.storm&&c.storm)?1:0)-c.stormK)*Math.min(1,dt*.9);
    c.flashAge+=dt;
  }
  for(const c of cirrus){ c.x+=(7+cfg.wind*.5)*dt; c.z+=cfg.windZ*.3*dt; if(c.fadeIn<1) c.fadeIn=Math.min(1,c.fadeIn+fs*.6); }

  let f=0;
  if(cfg.density>.001) for(const c of clouds){
    if(c.fadeIn<=.3) continue;
    const scm=sc*(1+c.stormK*.95);
    const by=cloudBase(c);
    /* пелена — только когда камера реально ВНУТРИ облака по высоте: над палубой облаков
       (и под ней) стекло остаётся чистым, иначе вид сверху замыливается закатной пеленой */
    if(cam.y>by+c.Hc*scm+c.r*scm*.12||cam.y<by-c.r*scm*.15) continue;
    const dx=c.x-cam.x,dz=c.z-cam.z,reach=c.r*scm*2.6;
    if(dx*dx+dz*dz>reach*reach||Math.abs(by-cam.y)>c.r*scm*1.6) continue;
    for(const p of c.puffs){
      const px=c.x+p.ox*scm-cam.x, py=by+p.oy*scm-cam.y, pz=c.z+p.oz*scm-cam.z;
      const d2=px*px+py*py+pz*pz, fr=p.or*scm*.78;
      if(d2<fr*fr){ const v=1-Math.sqrt(d2)/fr; if(v>f)f=v; }
    }
  }
  fogLevel=clamp(f,0,1);

  /* пелена: быстрый набор, медленное высыхание */
  if(fogLevel>fogSm) fogSm+=(fogLevel-fogSm)*Math.min(1,dt*FOG.attack);
  else fogSm=Math.max(fogLevel,fogSm-dt*FOG.dry*(.35+fogSm));

  /* капли живут дольше пелены — отдельная «мокрость» стекла */
  if(fogSm>wet) wet=fogSm;
  else wet=Math.max(fogSm,wet-dt/Math.max(.5,FOG.dropLife));

  if(O.condensationDrops&&wet>.35){
    for(const d of drops){
      if(!d.run) continue;
      d.ny+=d.vy*FOG.runSpeed*dt*(.4+wet);
      if(d.ny>1.08){ d.ny=-.06; d.nx=Math.random(); }
    }
  }

  /* гроза: разряды в море, зарницы в облаках, вспышка и тряска */
  if(cfg.storm&&stormSm>.3&&cfg.density>.001){
    boltTimer-=dt;
    if(boltTimer<=0){
      spawnBolt();
      if(Math.random()<.22) spawnBolt();
      boltTimer=rand(.5,2.4)/(.15+cfg.stormRate*1.7);
    }
    sheetTimer-=dt;
    if(sheetTimer<=0){
      spawnSheet();
      if(Math.random()<.28) spawnSheet();
      sheetTimer=rand(.35,1.5)/(.2+cfg.stormRate*1.9);
    }
  }
  for(let i=bolts.length-1;i>=0;i--){
    bolts[i].age+=dt;
    if(bolts[i].age>bolts[i].dur) bolts.splice(i,1);
  }
  flash=0;
  for(const b of bolts){
    const I=boltI(b); if(I<=0) continue;
    const prox=clamp(1-b.dist/16000,0,1);
    flash=Math.max(flash,I*(.3+.7*prox));
  }
  for(const c of clouds){
    if(c.flashAge<c.flashDur){
      const I=sheetI(c);
      if(I>0){
        const d=Math.hypot(c.x-cam.x,c.z-cam.z);
        flash=Math.max(flash,I*.3*clamp(1-d/16000,0,1));
      }
    }
  }
  shock*=Math.exp(-dt*3.2);

  for(const p of streaks){
    p.z-=curSpeed*dt*1.15;
    if(p.z<50){ p.z=rand(900,2200);
      const th=Math.tan(cfg.fov*Math.PI/360), tw=th*W/H;
      p.x=rand(-1,1)*p.z*tw*1.05; p.y=rand(-1,1)*p.z*th*1.05; }
  }
  if(shoot.t<0&&pal.stars>.5&&Math.random()<dt/18)
    shoot={t:.7,az:cam.yaw+rand(-.6,.6),el:rand(.3,.9),da:rand(-.5,.5),de:rand(-.35,-.1)};
  if(shoot.t>0){ shoot.t-=dt; shoot.az+=shoot.da*dt; shoot.el+=shoot.de*dt; }

  replenish();
}

/* ============================ МОРЕ (опционально, opts.sea) ============================ */
function drawSea(pal,sa,nightF,sunPr,moonPr){
  const sunUp=sa.el>-.03;
  const lightAz=sunUp?sa.az:sa.az+Math.PI;
  const lp=sunPr||moonPr;
  const low=1-clamp(sa.el/.62,0,1);
  const glStr=clamp((sunUp?(.3+.7*low):.45)*cfg.glow*(1-haze*.4),0,1);

  /* солнечная / лунная дорожка на воде */
  if(lp&&glStr>.03&&lp.x>-W*.15&&lp.x<W*1.15){
    const x0=lp.x;
    const gw=W*.22, gh=Math.max(6,H*.02);
    ctx.globalCompositeOperation='lighter';
    ctx.globalAlpha=.30*glStr;
    ctx.drawImage(SP.glow,x0-gw,horizonY-gh,gw*2,gh*2);
    const topY=horizonY+1, botY=H*1.06;
    const wTop=Math.max(10,W*.010), wBot=W*(.10+.10*low);
    const cg=ctx.createLinearGradient(0,topY,0,botY);
    cg.addColorStop(0,css(pal.sunGlow,.26*glStr));
    cg.addColorStop(.45,css(pal.sunGlow,.10*glStr));
    cg.addColorStop(1,css(pal.sunGlow,0));
    ctx.globalAlpha=1; ctx.fillStyle=cg;
    ctx.beginPath(); ctx.moveTo(x0-wTop,topY); ctx.lineTo(x0+wTop,topY);
    ctx.lineTo(x0+wBot,botY); ctx.lineTo(x0-wBot,botY); ctx.closePath(); ctx.fill();
    ctx.globalCompositeOperation='source-over';
  }

  const arr=[];
  for(const o of groundObjs){ const dx=o.x-cam.x,dz=o.z-cam.z; arr.push({o,d2:dx*dx+dz*dz}); }
  arr.sort((a,b)=>b.d2-a.d2);
  const altVis=1-haze*.5;
  for(const it of arr){
    const o=it.o,dist=Math.sqrt(it.d2);
    const vis=clamp((12000-dist)/4000,0,1)*altVis; if(vis<=.01) continue;
    if(o.type==='swell'){
      const pr=project(o.x,Math.sin(simT*.9+o.ph)*1.6,o.z); if(!pr) continue;
      const w=Math.min(o.w*pr.s*(.92+.08*Math.sin(simT*.6+o.ph)),W*2.5), h=Math.max(1.5,o.h*pr.s);
      if(pr.x+w<-40||pr.x-w>W+40||pr.y+h<-40||pr.y-h>H+40) continue;
      const tw=.75+.25*Math.sin(simT*o.tw+o.ph);
      ctx.globalAlpha=(o.dark?.16:.11*(1-nightF*.45))*vis*tw*(1+cfg.turb*.25);
      ctx.drawImage(o.dark?SP.swellDark:SP.swellLit,pr.x-w*.5,pr.y-h*.5,w,h);
    }else if(o.type==='glint'){
      const pr=project(o.x,0,o.z); if(!pr) continue;
      const rel=wrapPI(Math.atan2(o.x-cam.x,o.z-cam.z)-lightAz);
      const focus=lp?Math.exp(-rel*rel*16):0;
      const t=.5+.5*Math.sin(simT*o.tw*2.4+o.ph);
      const a=(.04+.9*focus*glStr)*t*t*vis; if(a<.02) continue;
      const w=Math.max(2,o.w*pr.s*(.5+.7*t)), h=Math.max(1,w*.10);
      if(pr.x+w<-20||pr.x-w>W+20) continue;
      ctx.globalCompositeOperation='lighter';
      ctx.globalAlpha=Math.min(.85,a);
      ctx.drawImage(SP.glint,pr.x-w*.5,pr.y-h*.5,w,h);
      ctx.globalCompositeOperation='source-over';
    }else{
      const pr=project(o.x,.5,o.z); if(!pr) continue;
      const w=o.w*pr.s, h=Math.max(1,w*.12);
      if(pr.x+w<-40||pr.x-w>W+40) continue;
      const a=(.08+.30*cfg.turb)*vis*(.7+.3*Math.sin(simT*1.3+o.ph));
      if(a<.02) continue;
      ctx.globalAlpha=a;
      ctx.drawImage(SP.foam,pr.x-w*.5,pr.y-h*.5,w,h);
    }
  }
  ctx.globalAlpha=1;
}

/* ============================ НЕБО ============================ */
function drawStars(pal){
  const starK=clamp(pal.stars*(1+skyAway*1.3),0,1);
  if(starK<.02) return;
  ctx.fillStyle='rgb(225,235,255)';
  for(const s of stars){
    const p=domeProject(s.az,s.el); if(!p) continue;
    const a=starK*s.m*(.6+.4*Math.sin(simT*s.tw+s.ph)); if(a<.02) continue;
    ctx.globalAlpha=a;
    ctx.fillRect(p.x-s.r*.5,p.y-s.r*.5,s.r,s.r);
    if(s.r>1.6){ ctx.globalAlpha=a*.5;
      ctx.fillRect(p.x-4,p.y-.4,8,.8); ctx.fillRect(p.x-.4,p.y-4,.8,8); }
  }
  ctx.globalAlpha=1;
  if(shoot.t>0){
    const p1=domeProject(shoot.az,shoot.el), p2=domeProject(shoot.az-shoot.da*.14,shoot.el-shoot.de*.14);
    if(p1&&p2){
      const g=ctx.createLinearGradient(p1.x,p1.y,p2.x,p2.y);
      const a=Math.min(1,shoot.t/.3)*starK;
      g.addColorStop(0,css([255,255,255],.9*a)); g.addColorStop(1,'rgba(255,255,255,0)');
      ctx.strokeStyle=g; ctx.lineWidth=1.6;
      ctx.beginPath(); ctx.moveTo(p1.x,p1.y); ctx.lineTo(p2.x,p2.y); ctx.stroke();
    }
  }
}
function drawMoon(pal,pr){
  if(!pr) return;
  ctx.globalAlpha=pal.stars*.9;
  ctx.drawImage(SP.moonGlow,pr.x-80,pr.y-80,160,160);
  ctx.drawImage(SP.moon,pr.x-26,pr.y-26,52,52);
  ctx.globalAlpha=1;
}
function sunScreen(sa){
  const ce=Math.cos(sa.el);
  return project(cam.x+Math.sin(sa.az)*ce*30000, cam.y+Math.sin(sa.el)*30000, cam.z+Math.cos(sa.az)*ce*30000);
}
function drawSunGlow(pal,sa,pr){
  if(!pr) return;
  const low=1-clamp(sa.el/.62,0,1);
  const R=(300+340*low)*(.6+.8*cfg.glow);
  const a0=clamp(.9*pal.glowMul*(.25+.75*cfg.glow),0,1)*(1-stormSm*.5);
  const g=ctx.createRadialGradient(pr.x,pr.y,0,pr.x,pr.y,R);
  g.addColorStop(0,css(pal.sunCore,.95*a0)); g.addColorStop(.06,css(pal.sunGlow,.7*a0));
  g.addColorStop(.16,css(pal.sunGlow,.4*a0)); g.addColorStop(.32,css(pal.sunGlow,.16*a0));
  g.addColorStop(.6,css(pal.sunGlow,.05*a0)); g.addColorStop(1,css(pal.sunGlow,0));
  ctx.fillStyle=g; ctx.beginPath(); ctx.arc(pr.x,pr.y,R,0,7); ctx.fill();

  if(sa.el>.02&&cfg.glow>.03){
    ctx.save(); ctx.globalCompositeOperation='lighter';
    const L=Math.max(W,H)*1.15, base=simT*.02;
    const ra=.10*cfg.glow*pal.glowMul*(1-fogSm*.6)*(1-stormSm*.55);
    const rg=ctx.createRadialGradient(pr.x,pr.y,0,pr.x,pr.y,L);
    rg.addColorStop(0,css(pal.ray,ra)); rg.addColorStop(.5,css(pal.ray,ra*.4)); rg.addColorStop(1,css(pal.ray,0));
    ctx.fillStyle=rg;
    for(let i=0;i<8;i++){
      const a=base+i*Math.PI/4+Math.sin(simT*.3+i*1.7)*.05;
      const hw=.035+.02*Math.sin(simT*.5+i*2.3);
      ctx.beginPath(); ctx.moveTo(pr.x,pr.y);
      ctx.lineTo(pr.x+Math.cos(a-hw)*L,pr.y+Math.sin(a-hw)*L);
      ctx.lineTo(pr.x+Math.cos(a+hw)*L,pr.y+Math.sin(a+hw)*L);
      ctx.closePath(); ctx.fill();
    }
    if(low>.35){
      const fw=R*2.4, fh=Math.max(3,R*.05);
      const fg=ctx.createLinearGradient(pr.x-fw,0,pr.x+fw,0);
      fg.addColorStop(0,css(pal.ray,0)); fg.addColorStop(.5,css(pal.ray,.3*cfg.glow*low)); fg.addColorStop(1,css(pal.ray,0));
      ctx.fillStyle=fg; ctx.fillRect(pr.x-fw,pr.y-fh,fw*2,fh*2);
    }
    ctx.restore();
  }
}
function drawSunCore(pal,pr){
  if(!pr) return;
  const R=46+50*(1-clamp(sa.el/.62,0,1));
  const g=ctx.createRadialGradient(pr.x,pr.y,0,pr.x,pr.y,R);
  g.addColorStop(0,css(pal.sunCore,1)); g.addColorStop(.55,css(pal.sunCore,1));
  g.addColorStop(.8,css(pal.sunCore,.9)); g.addColorStop(1,css(pal.sunCore,0));
  ctx.fillStyle=g; ctx.beginPath(); ctx.arc(pr.x,pr.y,R,0,7); ctx.fill();
}
function drawFarDeck(){
  const fy=horizonY-(cfg.deck-cam.y)*FOCAL/FAR_REF;
  let bh=Math.abs(fy-horizonY); if(bh<1.5) return; bh=Math.min(bh,460);
  const below=fy>horizonY, tileW=Math.max(W*1.35,700);
  let shift=(-cam.yaw*FOCAL*.85)%tileW; if(shift>0) shift-=tileW;
  ctx.save(); ctx.translate(0,horizonY); if(!below) ctx.scale(1,-1);
  ctx.globalAlpha=(below?.85:.55)*(1-skyAway*.3);
  for(let x=shift-tileW;x<W+tileW;x+=tileW) ctx.drawImage(SP.deck,x,0,tileW+2,bh);
  ctx.restore(); ctx.globalAlpha=1;
}
function drawCirrus(pal){
  for(const c of cirrus){
    if(c.fadeIn<=.01) continue;
    const pr=project(c.x,c.y,c.z); if(!pr) continue;
    const dx=c.x-cam.x,dz=c.z-cam.z,dist=Math.sqrt(dx*dx+dz*dz);
    const fade=clamp((38000-dist)/8000,0,1)*c.fadeIn;
    const w=c.r*3.4*pr.s, h=c.r*.30*pr.s;
    if(h<1||pr.x+w<-40||pr.x-w>W+40) continue;
    ctx.globalAlpha=.12*fade*(.5+pal.glowMul*.5)*(1-skyAway*.35);
    ctx.drawImage(SP.imps[c.imp].cvs,pr.x-w,pr.y-h*.5,w*2,h);
  }
  ctx.globalAlpha=1;
}

/* ============================ ОБЛАКА ============================ */
function drawClouds(pal,sunPr,moonPr){
  const arr=[];
  for(const c of clouds){
    if(c.fadeIn<=.001) continue;
    const by=cloudBase(c);
    const dx=c.x-cam.x,dy=by-cam.y,dz=c.z-cam.z,d2=dx*dx+dy*dy+dz*dz;
    if(d2>DRAW_FAR*DRAW_FAR) continue;
    arr.push({c,by,d2});
  }
  arr.sort((a,b)=>b.d2-a.d2);
  const sc=cfg.cloudScale;
  const sunUp=sa.el>-.03;
  const mel=-Math.sin((cfg.hour-6)/12*Math.PI)*.62*.85;
  const laz=sunUp?sa.az:sa.az+Math.PI, lel=sunUp?sa.el:Math.max(.2,mel);
  const lce=Math.cos(lel);
  let lw={x:Math.sin(laz)*lce,y:Math.sin(lel),z:Math.cos(laz)*lce};
  const ll=Math.hypot(lw.x,lw.y,lw.z)||1; lw.x/=ll; lw.y/=ll; lw.z/=ll;
  const lightStr=sunUp?1:.3;
  const lp=sunPr||moonPr, lpStr=sunUp?1:.3;

  for(const it of arr){
    const c=it.c, by=it.by, dist=Math.sqrt(it.d2);
    const base=clamp((DRAW_FAR-dist)/FADE_W,0,1)*c.fadeIn;
    if(base<=.004) continue;
    const mk=1+c.stormK*.95, scm=sc*mk, hc=c.Hc*mk, sk=c.stormK;
    const wImp=clamp((dist-LOD_I0)/(LOD_I1-LOD_I0),0,1), wPuff=1-wImp;
    const pr0=project(c.x,by,c.z);

    /* маска для 3D-композитинга: глубина (эллипс) и покрытие (мягкое пятно) */
    if(maskDCtx&&pr0){
      const prM=project(c.x,by+(hc*.45+c.r*.12)*scm,c.z);
      if(prM){
        const rx=Math.max(2,c.r*1.55*scm*prM.s);
        const ry=Math.max(2,(hc*.55+c.r*.5)*scm*prM.s);
        const dep=clamp(dist/MASK_FAR,0,1);
        const gv=(dep*255)|0;
        maskDCtx.fillStyle='rgb('+gv+','+gv+','+gv+')';
        maskDCtx.beginPath(); maskDCtx.ellipse(prM.x,prM.y,rx*1.12,ry*1.12,0,0,6.2832); maskDCtx.fill();
        maskCCtx.globalAlpha=clamp(base,0,1);
        maskCCtx.drawImage(SP.maskBlob,prM.x-rx,prM.y-ry,rx*2,ry*2);
        maskCCtx.globalAlpha=1;
      }
    }

    if(pr0&&cam.y<by+hc*sc*.7){
      const sw=c.r*2.5*scm*pr0.s, sh=sw*.16;
      if(sw>2&&pr0.x+sw*.5>-40&&pr0.x-sw*.5<W+40&&pr0.y+sh>-40&&pr0.y-sh<H+40){
        ctx.globalAlpha=.14*base*(1+sk*.6);
        ctx.drawImage(SP.baseSh,pr0.x-sw*.5,pr0.y-sh*.55,sw,sh);
      }
    }

    if(wImp>.01&&pr0){
      const impN=SP.imps[c.imp], impS=SP.impsStorm[c.imp];
      const w=c.r*2.9*scm*pr0.s, h=w*(impN.bh/impN.bw);
      const x=pr0.x-w*.5, y=pr0.y-h*(impN.baseY/impN.bh);
      if(x+w>=-40&&x<=W+40&&y+h>=-40&&y<=H+40){
        const aI=.64*base*wImp;
        if(sk<.98){ ctx.globalAlpha=aI*(1-sk); ctx.drawImage(impN.cvs,x,y,w,h); }
        if(sk>.02){ ctx.globalAlpha=aI*sk; ctx.drawImage(impS.cvs,x,y,w,h); }
      }
    }

    if(wPuff>.01){
      const wDet=1-clamp((dist-LOD_D0)/(LOD_D1-LOD_D0),0,1);
      const list=[];
      for(const p of c.puffs){
        if(!p.isCore&&wDet<=.004) continue;
        const wx=c.x+p.ox*scm, wy=by+p.oy*scm, wz=c.z+p.oz*scm;
        const dx=wx-cam.x,dy=wy-cam.y,dz=wz-cam.z;
        const cut=p.or*scm*.35;
        if(dx*dx+dy*dy+dz*dz<cut*cut) continue;
        const a=base*wPuff*(p.isCore?.95:.80*wDet);
        if(a<=.004) continue;
        const zc=dx*sinY+dz*cosY;
        if(zc<NEAR) continue;
        const k=FOCAL/zc;
        const sx=W*.5+(dx*cosY-dz*sinY)*k, sy=horizonY-dy*k;
        const rad=p.or*scm*k;
        if(rad<1.2||rad>4200) continue;
        const rx=rad*p.stretchX, ry=rad*(p.flatK||1);
        if(sx+rx<-30||sx-rx>W+30||sy+ry<-30||sy-ry>H+30) continue;

        const ol=Math.hypot(p.ox,p.oy,p.oz)||1;
        const facing=(p.ox*lw.x+p.oy*lw.y+p.oz*lw.z)/ol;
        const radN=Math.hypot(p.ox,p.oz)/(c.r||1);
        const ao=(1-clamp(p.oy/(c.Hc*.55+1),0,1))*(1-clamp(radN,0,1)*.55);
        const L=clamp(.16+(1-p.shade)*.60+facing*.26*lightStr+(p.isCore?0:.05)-ao*.24,0,1);
        list.push({p,sx,sy,rx,ry,a,idx:Math.round(L*(PUFF_STEPS-1)),zc,k:sk});
      }
      if(dist<LOD_I1) list.sort((A,B)=>B.zc-A.zc);
      for(const e of list){
        if(e.k<.98){ ctx.globalAlpha=e.a*(1-e.k); ctx.drawImage(SP.puffs[e.idx],e.sx-e.rx,e.sy-e.ry,e.rx*2,e.ry*2); }
        if(e.k>.02){ ctx.globalAlpha=e.a*e.k; ctx.drawImage(SP.puffsStorm[e.idx],e.sx-e.rx,e.sy-e.ry,e.rx*2,e.ry*2); }
      }

      if(lp&&dist<LOD_I1&&cfg.glow>.05){
        const pr=project(c.x,by+hc*.5*sc,c.z);
        if(pr){
          const prox=1-clamp(Math.hypot(pr.x-lp.x,pr.y-lp.y)/420,0,1);
          if(prox>.05){
            const rad=c.r*scm*1.15*pr.s;
            ctx.globalCompositeOperation='lighter';
            ctx.globalAlpha=.12*cfg.glow*prox*prox*base*lpStr*(1-sk*.7);
            ctx.drawImage(SP.glow,pr.x-rad,pr.y-rad,rad*2,rad*2);
            ctx.globalCompositeOperation='source-over';
          }
        }
      }
    }
  }
  ctx.globalAlpha=1;
}
function drawStreaks(pal){
  const a0=clamp((curSpeed-420)/480,0,1)*.45;
  if(a0<.02) return;
  ctx.lineCap='round';
  for(const p of streaks){
    if(p.z<NEAR+10) continue;
    const len=40+curSpeed*.05;
    const p1=projCam(p), p2=projCam({x:p.x,y:p.y,z:p.z+len});
    const a=a0*clamp(1-p.z/2200,0,1); if(a<.02) continue;
    ctx.strokeStyle=css(pal.lit,a);
    ctx.lineWidth=clamp(600/p.z,.6,2.2);
    ctx.beginPath(); ctx.moveTo(p2.x,p2.y); ctx.lineTo(p1.x,p1.y); ctx.stroke();
  }
}

/* ============================ ЗАПОТЕВАНИЕ / ВОССТАНОВЛЕНИЕ ============================ */
function drawFog(pal){
  const f=fogSm;
  if(f<=.004&&wet<=.02) return;

  if(f>.004){
    const cx=W*.5, cy=H*.44, R=Math.hypot(W,H)*.62, V=FOG.veil;
    const g=ctx.createRadialGradient(cx,cy,0,cx,cy,R);
    g.addColorStop(0.00,css(pal.veil,Math.pow(f,FOG.edgeBias)*V*.92));
    g.addColorStop(0.45,css(pal.veil,Math.pow(f,1.25)*V));
    g.addColorStop(0.80,css(pal.veil,Math.min(.97,f*V*1.08)));
    g.addColorStop(1.00,css(pal.veil,Math.min(.98,f*V*1.12)));
    ctx.fillStyle=g; ctx.fillRect(-W,-H*2,W*3,H*4);

    for(let i=0;i<3;i++){
      const frac=(simT*.22+i/3)%1;
      const px=W*(.28+.22*i)+Math.sin(simT*.4+i*2.1)*W*.08;
      const py=H*(.3+.18*i);
      const rad=H*(.35+.5*frac);
      ctx.globalAlpha=f*FOG.wisps*(1-frac*.7);
      ctx.drawImage(SP.lit,px-rad,py-rad,rad*2,rad*2);
    }
    ctx.globalAlpha=1;
  }

  if(O.condensationDrops&&wet>.02){
    ctx.lineCap='round';
    for(const d of drops){
      const wd=clamp(wet-d.off,0,1); if(wd<=.02) continue;
      const x=d.nx*W, y=d.ny*H, r=d.r*FOG.dropSize*(.6+.5*wd);
      const a=Math.pow(wd,1.15)*d.tw*(d.run?.9:.75);
      if(a<.02) continue;
      if(d.run&&wd>.35){
        const tl=Math.min(Math.max(d.ny,0),.10+.10*d.tw)*H;
        if(tl>2){
          const tg=ctx.createLinearGradient(0,y-tl,0,y);
          tg.addColorStop(0,css(pal.veil,0));
          tg.addColorStop(1,css(mix3(pal.veil,[255,255,255],.4),a*.5));
          ctx.strokeStyle=tg; ctx.lineWidth=r*.9;
          ctx.beginPath(); ctx.moveTo(x,y-tl); ctx.lineTo(x,y); ctx.stroke();
        }
      }
      ctx.globalAlpha=a;
      ctx.drawImage(SP.drop,x-r,y-r,r*2,r*2);
    }
    ctx.globalAlpha=1;
  }
}

/* ============================ АВТОЭКСПОЗИЦИЯ ============================ */
function updateExpo(dt,pal,sa,sunPr){
  const lumBase=clamp((pal.skyM[0]*.3+pal.skyM[1]*.55+pal.skyM[2]*.15)/255,0,1)*.9+.06;
  let lum=lumBase*(1-stormSm*.3)*pal.glowMul*1.05;
  if(sunPr&&sa.el>-.03){
    const dc=Math.hypot(sunPr.x-W*.5,sunPr.y-H*.45)/Math.max(W,H);
    lum+=clamp(1-dc*1.15,0,1)*(.7+(1-clamp(sa.el/.62,0,1))*.5);
  }
  lum+=flash*1.4;
  lum*=1-skyAway*.35; /* отвёрнутая от солнца сторона темнее — глаз раскрывается */
  expoT=clamp(.5/Math.max(.08,lum),.55,1.75);
  const speed=expoT<expo?6:1.1;
  expo+=(expoT-expo)*Math.min(1,dt*speed);
}

/* ============================ РЕНДЕР ============================ */
function render(){
  const scale=DPR;
  ctx.setTransform(scale,0,0,scale,0,0);
  cosY=Math.cos(cam.yaw); sinY=Math.sin(cam.yaw);

  const nightF=1-clamp((sa.el+.05)/.18,0,1);
  haze=clamp(clamp((cam.y-150)/5200,0,1)*(.35+cfg.haze*.9),0,1);
  const fovEff=cfg.fov;
  FOCAL=(H*.5)/Math.tan(fovEff*Math.PI/360);
  const turbAmp=cfg.turb*(5+fogLevel*9)+shock*13;
  const shX=O.shake?turbAmp*(Math.sin(simT*12.3)+.6*Math.sin(simT*7.7+1.7))*.5:0;
  const shY=O.shake?turbAmp*(.8*Math.sin(simT*15.1+.6)+.5*Math.sin(simT*9.3))*.5:0;
  /* Внешняя тряска камеры (updateCameras) уже двигает и 3D-горизонт, и это небо.
     Отдельная турбулентная качка здесь рассинхронизировала бы их, поэтому только для O.shake. */
  horizonY=H*O.horizonOffset+Math.tan(cam.pitch)*FOCAL+(O.shake?cfg.turb*8*Math.sin(simT*2.3):0);

  /* подготовка маски облаков: очистка и те же экранные преобразования, что у основного холста */
  if(maskDCtx){
    maskDCtx.setTransform(1,0,0,1,0,0);
    maskDCtx.fillStyle='#fff';
    maskDCtx.fillRect(0,0,maskW,maskH);
    maskCCtx.setTransform(1,0,0,1,0,0);
    maskCCtx.clearRect(0,0,maskW,maskH);
    const sx=maskW/W, sy=maskH/H;
    for(const mc of [maskDCtx,maskCCtx]){
      mc.setTransform(sx,0,0,sy,0,0);
      mc.translate(W*.5+shX,H*.5+shY); mc.rotate(cam.roll); mc.translate(-W*.5,-H*.5);
    }
  }

  /* направленность неба: к солнцу теплее и светлее, от солнца — темнее и холоднее */
  const relSun=wrapPI(cam.yaw-sa.az);
  const toward=(Math.cos(relSun)+1)*.5;
  twilightK=Math.pow(1-clamp(Math.abs(sa.el)/.34,0,1),1.15);
  skyAway=twilightK*(1-toward);
  skyToward=twilightK*toward;
  const sideK=twilightK*Math.sin(relSun);
  const skyT=mix3(pal.skyT,[5,9,24],skyAway*.62);
  const skyM=mix3(mix3(pal.skyM,[18,24,56],skyAway*.58),pal.sunGlow,skyToward*.12);
  const skyH=mix3(mix3(pal.skyH,[46,58,96],skyAway*.66),pal.sunGlow,skyToward*.30);
  const hazeDir=mix3(pal.haze,[70,84,124],skyAway*.45);
  lastHor=mix3(skyH,hazeDir,clamp(cfg.haze*.55,0,.6));
  lastVeil=pal.veil;

  ctx.save();
  ctx.translate(W*.5+shX,H*.5+shY); ctx.rotate(cam.roll); ctx.translate(-W*.5,-H*.5);

  /* небо с запасом ниже горизонта — море ложится поверх, кромка без шва */
  const sky=ctx.createLinearGradient(0,-H*.7,0,horizonY);
  sky.addColorStop(0,css(skyT,1)); sky.addColorStop(.38,css(skyM,1));
  sky.addColorStop(.82,css(mix3(skyM,skyH,.72),1)); sky.addColorStop(1,css(skyH,1));
  ctx.fillStyle=sky; ctx.fillRect(-W,-H*2,W*3,H*5);

  /* боковой градиент: край кадра со стороны солнца светлее, противоположный темнее */
  if(Math.abs(sideK)>.02){
    const sunLeft=relSun>0;
    const hg=ctx.createLinearGradient(sunLeft?-W*.2:W*1.2,0,sunLeft?W*1.2:-W*.2,0);
    hg.addColorStop(0,css([10,16,38],0));
    hg.addColorStop(.5,css([10,16,38],Math.abs(sideK)*.16));
    hg.addColorStop(1,css([7,11,28],Math.abs(sideK)*.44));
    ctx.fillStyle=hg; ctx.fillRect(-W,-H*2,W*3,H*5);
  }
  /* тень Земли у горизонта и пояс Венеры над ней — на антисолнечной стороне */
  if(skyAway>.25){
    const eg=ctx.createLinearGradient(0,horizonY-H*.10,0,horizonY);
    eg.addColorStop(0,css([12,18,40],0));
    eg.addColorStop(1,css([12,18,40],(skyAway-.25)*.30));
    ctx.fillStyle=eg; ctx.fillRect(-W,horizonY-H*.10,W*3,H*.10);
  }
  if(skyAway>.18){
    const by=horizonY-H*.17;
    const bg=ctx.createLinearGradient(0,by-H*.11,0,by+H*.13);
    bg.addColorStop(0,css([255,146,168],0));
    bg.addColorStop(.5,css([255,146,168],(skyAway-.18)*.16));
    bg.addColorStop(1,css([255,146,168],0));
    ctx.fillStyle=bg; ctx.fillRect(-W,by-H*.11,W*3,H*.24);
  }

  drawStars(pal);
  const mel=-Math.sin((cfg.hour-6)/12*Math.PI)*.62*.85;
  const moonPr=(mel>0&&pal.stars>.05)?domeProject(sa.az+Math.PI,mel):null;
  drawMoon(pal,moonPr);
  const sunPr=sa.el>-.03?sunScreen(sa):null;
  drawSunGlow(pal,sa,sunPr);

  if(O.sea){
    const gg=ctx.createLinearGradient(0,horizonY,0,H*1.3);
    gg.addColorStop(0,css(mix3(pal.gFar,skyH,.45),1)); gg.addColorStop(.18,css(mix3(pal.gFar,pal.gMid,.6),1));
    gg.addColorStop(.45,css(pal.gMid,1)); gg.addColorStop(.75,css(pal.gNear,1)); gg.addColorStop(1,css(pal.gDeep,1));
    ctx.fillStyle=gg; ctx.fillRect(-W,horizonY,W*3,H*3);
    drawSea(pal,sa,nightF,sunPr,moonPr);
    drawShadows(pal,sa);
  }

  if(haze>.01){
    const hv=ctx.createLinearGradient(0,horizonY-H*.10,0,H*1.02);
    hv.addColorStop(0,css(hazeDir,0));
    hv.addColorStop(.08,css(hazeDir,.55*haze));
    hv.addColorStop(.24,css(hazeDir,.36*haze));
    hv.addColorStop(.58,css(hazeDir,.18*haze));
    hv.addColorStop(1,css(hazeDir,.05*haze));
    ctx.fillStyle=hv; ctx.fillRect(-W,horizonY-H*.10,W*3,H*3);
    const gl=ctx.createLinearGradient(0,horizonY-90,0,horizonY+60);
    gl.addColorStop(0,css(hazeDir,0)); gl.addColorStop(.6,css(hazeDir,.45*haze)); gl.addColorStop(1,css(hazeDir,0));
    ctx.fillStyle=gl; ctx.fillRect(-W,horizonY-90,W*3,150);
  }

  const cloudsOn=cfg.density>.001;
  if(cloudsOn) drawFarDeck();
  drawSunCore(pal,sunPr);
  if(cloudsOn){
    drawRain(pal);
    drawCirrus(pal);
    drawClouds(pal,sunPr,moonPr);
    drawCloudFlashes();
    drawBolts();
  }
  drawStreaks(pal);
  if(O.condensation) drawFog(pal);
  ctx.restore();

  /* грозовое затемнение и вспышка молнии поверх всей сцены */
  if(stormSm>.01){ ctx.fillStyle=css([8,12,22],.13*stormSm); ctx.fillRect(0,0,W,H); }
  if(flash>.01){ ctx.fillStyle=css([215,228,255],.30*flash); ctx.fillRect(0,0,W,H); }

  /* автоэкспозиция «глаза» */
  if(O.autoexp){
    updateExpo(frameDt,pal,sa,sunPr);
    if(expo<.985){
      ctx.fillStyle=css([0,0,0],(1-expo)*.62);
      ctx.fillRect(0,0,W,H);
    }else if(expo>1.015){
      ctx.globalCompositeOperation='lighter';
      ctx.fillStyle=css(mix3(pal.skyM,[235,242,255],.55),(expo-1)*.4);
      ctx.fillRect(0,0,W,H);
      ctx.globalCompositeOperation='source-over';
    }
  }

  if(O.scrims){
    ctx.fillStyle=topScrim; ctx.fillRect(0,0,W,130);
    ctx.fillStyle=botScrim; ctx.fillRect(0,H-90,W,90);
  }
  if(O.vignette){ ctx.fillStyle=vignGrad; ctx.fillRect(0,0,W,H); }
  if(O.grain){
    ctx.save();
    ctx.globalCompositeOperation='overlay'; ctx.globalAlpha=.55;
    ctx.translate((Math.random()*80)|0,(Math.random()*80)|0);
    ctx.fillStyle=SP.grain[(simT*24|0)%3];
    ctx.fillRect(-160,-160,W+320,H+320);
    ctx.restore();
  }
}

/* ============================ РАЗМЕР ============================ */
function resize(width,height,dpr){
  W=Math.max(2,Math.floor(width));
  H=Math.max(2,Math.floor(height));
  DPR=clamp(+dpr||1,.5,4);
  canvas.width=Math.max(2,Math.floor(W*DPR));
  canvas.height=Math.max(2,Math.floor(H*DPR));
  horizonY=H*O.horizonOffset;
  vignGrad=ctx.createRadialGradient(W*.5,H*.5,Math.min(W,H)*.35,W*.5,H*.5,Math.max(W,H)*.75);
  vignGrad.addColorStop(0,'rgba(0,0,0,0)'); vignGrad.addColorStop(1,'rgba(0,10,25,.42)');
  topScrim=ctx.createLinearGradient(0,0,0,130);
  topScrim.addColorStop(0,'rgba(4,8,16,.42)'); topScrim.addColorStop(1,'rgba(4,8,16,0)');
  botScrim=ctx.createLinearGradient(0,H-90,0,H);
  botScrim.addColorStop(0,'rgba(4,8,16,0)'); botScrim.addColorStop(1,'rgba(4,8,16,.32)');
  if(O.mask){
    maskW=Math.max(2,Math.floor(W/2)); maskH=Math.max(2,Math.floor(H/2));
    if(!maskDepthCanvas){
      maskDepthCanvas=mkC(maskW,maskH); maskDCtx=maskDepthCanvas.getContext('2d');
      maskCovCanvas=mkC(maskW,maskH); maskCCtx=maskCovCanvas.getContext('2d');
    }else{
      maskDepthCanvas.width=maskW; maskDepthCanvas.height=maskH;
      maskCovCanvas.width=maskW; maskCovCanvas.height=maskH;
    }
  }
}

function getMaskCanvases(){
  return O.mask&&maskDepthCanvas?{depth:maskDepthCanvas,coverage:maskCovCanvas,far:MASK_FAR}:null;
}

/* Цвет горизонта последнего кадра в sRGB 0..255: по нему внешняя сцена красит туман,
   чтобы горы и море растворялись в том же небе, что рисует cloudscape. */
function getHorizonColor(){ return lastHor; }

/* Пелена на стекле: 0 — чисто, 1 — плотный туман в облаке. Внешний кокпит рисует её сам,
   поэтому cloudscape-пелена (opts.condensation) в симуляторе выключена, а уровень отдаётся наружу. */
function getFogLevel(){ return fogSm; }
function getVeilColor(){ return lastVeil; }

/* ============================ API УПРАВЛЕНИЯ ============================ */
function setCamera(c){
  if(!c) return;
  /* телепорт (смена миссии/камеры): если камера прыгнула больше чем на 400 м за кадр —
     облачный мир перестраиваем вокруг новой позиции, иначе облака остаются позади */
  if(typeof c.x==='number'&&typeof c.z==='number'&&typeof c.y==='number'){
    if(!camInit||Math.abs(c.x-cam.x)>400||Math.abs(c.z-cam.z)>400||Math.abs(c.y-cam.y)>400) camJump=true;
    camInit=true;
  }
  if(typeof c.x==='number'&&isFinite(c.x)) cam.x=c.x;
  if(typeof c.y==='number'&&isFinite(c.y)) cam.y=c.y;
  if(typeof c.z==='number'&&isFinite(c.z)) cam.z=c.z;
  if(typeof c.yaw==='number'&&isFinite(c.yaw)) cam.yaw=c.yaw;
  if(typeof c.pitch==='number'&&isFinite(c.pitch)) cam.pitch=c.pitch;
  if(typeof c.roll==='number'&&isFinite(c.roll)) cam.roll=c.roll;
}
function setSpeed(unitsPerSecond){
  if(typeof unitsPerSecond==='number'&&isFinite(unitsPerSecond)) curSpeed=Math.max(0,unitsPerSecond);
}
function setWeather(w){
  if(!w) return;
  if(typeof w.hour==='number'&&isFinite(w.hour)) cfg.hour=((w.hour%24)+24)%24;
  if(typeof w.glow==='number') cfg.glow=clamp(w.glow,0,1);
  if(typeof w.density==='number') cfg.density=clamp(w.density,0,1);
  if(typeof w.cloudScale==='number') cfg.cloudScale=clamp(w.cloudScale,.3,3);
  if(typeof w.deck==='number') cfg.deck=w.deck;
  if(typeof w.haze==='number') cfg.haze=clamp(w.haze,0,1);
  if(typeof w.turb==='number') cfg.turb=clamp(w.turb,0,2);
  if(typeof w.fov==='number') cfg.fov=clamp(w.fov,10,120);
  if(typeof w.stormRate==='number') cfg.stormRate=clamp(w.stormRate,0,1);
  if(typeof w.wind==='number'&&isFinite(w.wind)) cfg.wind=clamp(w.wind,-120,120);
  if(typeof w.windZ==='number'&&isFinite(w.windZ)) cfg.windZ=clamp(w.windZ,-120,120);
  if(typeof w.storm!=='undefined'){
    const next=!!w.storm;
    if(next!==cfg.storm){
      cfg.storm=next;
      if(typeof O.onStormToggle==='function') O.onStormToggle(next);
    }
  }
}
function dispose(){
  if(AC&&AC.close){ try{AC.close();}catch(e){} }
  AC=null; noiseBuf=null;
  bolts.length=0; clouds.length=0; cirrus.length=0; groundObjs.length=0; drops.length=0;
}

/* ============================ СТАРТ ============================ */
resize(canvas.width||1024, canvas.height||576, 1);
buildStaticSprites();
buildSprites(paletteAt(cfg.hour)); builtHour=cfg.hour;
buildDrops();
if(O.sea){ for(let i=0;i<240;i++) groundObjs.push(makeGroundObj()); }
{
  const tgt0=targetCloudCount();
  for(let i=0;i<tgt0;i++){ const c=makeCloud(); c.fadeIn=1; clouds.push(c); }
  for(let i=0;i<9;i++){ const c=makeCirrus(); c.fadeIn=1; cirrus.push(c); }
}

return { resize, setCamera, setWeather, setSpeed, setCloudBudget, update, render, dispose, getMaskCanvases, getHorizonColor, getFogLevel, getVeilColor };
}

/*
 * @function createCloudscape
 * @param {HTMLCanvasElement} canvas — целевой canvas (может быть offscreen, например для текстуры сцены).
 * @param {Object} [opts]
 * @param {number} [opts.horizonOffset=0.5] — доля высоты canvas, где проходит горизонт.
 * @param {boolean} [opts.attachInput=false] — не поддерживается (ввод остаётся у вызывающего кода).
 * @param {boolean} [opts.showPanel=false] — не поддерживается (DOM-панель в модуль не входит).
 * @param {boolean} [opts.audio=false] — создавать ли AudioContext для грома; false — только onBolt.
 * @param {Function} [opts.onBolt] — (worldX, worldZ, dist, intensity) вызывается один раз при рождении молнии.
 * @param {Function} [opts.onStormToggle] — (bool) вызывается при смене storm в setWeather.
 * @param {boolean} [opts.sea=true] — рисовать ли море внутри модуля.
 * @param {boolean} [opts.condensation=true] — пелена и капли на стекле.
 * @param {boolean} [opts.condensationDrops=true] — false: только пелена, капли рисует внешний кокпит.
 * @param {boolean} [opts.vignette=true] — виньетка.
 * @param {boolean} [opts.grain=true] — зерно плёнки.
 * @param {boolean} [opts.scrims=true] — верхняя/нижняя затемняющие полосы.
 * @param {boolean} [opts.autoexp=true] — автоэкспозиция «глаза».
 * @param {boolean} [opts.shake=true] — тряска картинки от турбулентности и молний.
 * @param {number} [opts.cloudBudget=1] — доля облаков в сцене (меньше — быстрее, небо беднее).
 * @param {Function} [opts.sunAngles] — (hour) => {el, az} в радианах; null — формула демо.
 * @returns {{
 *   resize(width:number, height:number, dpr:number):void,
 *   setCloudBudget(value:number):void,
 *   setCamera(cam:{x:number,y:number,z:number,yaw:number,pitch:number,roll:number}):void,
 *   setWeather(w:{hour?:number,glow?:number,density?:number,cloudScale?:number,deck?:number,haze?:number,storm?:boolean,stormRate?:number,turb?:number,fov?:number,wind?:number,windZ?:number}):void,
 *   setSpeed(unitsPerSecond:number):void,
 *   update(dt:number):void,
 *   render():void,
 *   dispose():void,
 *   getFogLevel():number,      // пелена на стекле 0..1 (для внешнего кокпита)
 *   getVeilColor():number[]    // цвет пелены sRGB 0..255
 * }}
 */
