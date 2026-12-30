/* cloudscape-adapter.js
   Связка cloudscape.js с симулятором: небо рисуется в offscreen-canvas и подаётся в Three.js как фон сцены.
   Дополнительно cloudscape отдаёт карту глубины/покрытия облаков, по которой пасс cloudPass (render.js)
   перекрывает облаками горы, самолёт и авианосец — облака больше не «просвечивают» сквозь рельеф.
   Море, авианосец, самолёт, горы и пост-обработка остаются на стороне Three.js. */

import * as THREE from 'three';
import {D2R,clamp} from './config.js';
import {S,isMountain} from './state.js';
import {scene,camera,sky,sunGlow,sunCore,sunHalo,composer,cloudPass,oceanUni,skyUni} from './render.js';
import {applyEnvironment} from './environment.js';
import {flash,noiseBurst,blip} from './comms.js';
import {createCloudscape} from './cloudscape.js';

let cs=null;
let bgCanvas=null;
let bgTex=null;
let maskDepthTex=null;
let maskCovTex=null;
let cloudDPR=0,cloudBudget=-1;
const cloudDprForQuality=()=>Math.min(devicePixelRatio||1,1.25)*(S.quality==='high'?1:S.quality==='medium'?.65:.4);
const cloudBudgetForQuality=()=>S.quality==='high'?1:S.quality==='medium'?.68:.32;

const _f=new THREE.Vector3();
const _e=new THREE.Euler();
const _hor=new THREE.Color();

/* Формула солнца симулятора (как в environment.js applyEnvironment), переведённая в конвенцию cloudscape.
   cloudscape-мир зеркален по X относительно Three.js (см. tickCloudscape), поэтому направление на солнце
   в нём: (sin az_c, cos az_c) = (-sin az_s, -cos az_s) → az_c = az_s + PI. */
function simSunAngles(hour){
  const elev=Math.sin((hour-5.5)/13.5*Math.PI)*72;
  const az=90+(hour-6)/13*180;
  return {el:elev*D2R, az:Math.PI+az*D2R};
}

export function initCloudscape(){
  if(cs) return;
  bgCanvas=document.createElement('canvas');
  bgCanvas.width=1024; bgCanvas.height=576;
  cs=createCloudscape(bgCanvas,{
    horizonOffset:0.5,
    attachInput:false,
    showPanel:false,
    audio:false,
    sea:false,           // море рисует Three.js
    condensation:false,  // пелену и капли на стекле рисует кокпит: cloudscape отдаёт уровень и цвет
    condensationDrops:false,
    vignette:false,      // виньетка есть в gradePass
    grain:false,         // зерно есть в gradePass
    scrims:false,        // UI-скримы не нужны
    autoexp:true,
    cloudBudget:cloudBudgetForQuality(),
    shake:false,         // тряску камеры даёт updateCameras
    mask:true,           // карта глубины/покрытия облаков для 3D-перекрытия
    sunAngles:simSunAngles,
    onBolt:(wx,wz,dist,intensity)=>{
      S.lightning=Math.max(S.lightning,0.35+intensity*0.65);
      applyEnvironment();
      flash('#d9eaff',0.48);
      const v=0.35+intensity*0.65;
      const delay=clamp(dist/340*1000,300,2500);
      setTimeout(()=>{
        noiseBurst(1.5*v,180,45,0.5*v);
        blip(42,1.1,'sine',0.35*v);
      },delay);
    },
    onStormToggle:null
  });
  bgTex=new THREE.CanvasTexture(bgCanvas);
  bgTex.colorSpace=THREE.SRGBColorSpace;
  bgTex.minFilter=THREE.LinearFilter;
  bgTex.magFilter=THREE.LinearFilter;
  bgTex.generateMipmaps=false;
  scene.background=bgTex;

  /* маски облаков → uniform-ы пасса композитинга */
  const m=cs.getMaskCanvases&&cs.getMaskCanvases();
  if(m&&cloudPass){
    maskDepthTex=new THREE.CanvasTexture(m.depth);
    maskCovTex=new THREE.CanvasTexture(m.coverage);
    for(const t of [maskDepthTex,maskCovTex]){
      t.colorSpace=THREE.NoColorSpace;
      t.minFilter=THREE.LinearFilter;
      t.magFilter=THREE.LinearFilter;
      t.wrapS=THREE.ClampToEdgeWrapping;
      t.wrapT=THREE.ClampToEdgeWrapping;
      t.generateMipmaps=false;
    }
    const u=cloudPass.uniforms;
    u.tCloud.value=bgTex;
    u.tMaskDepth.value=maskDepthTex;
    u.tMaskCov.value=maskCovTex;
    u.uMaskFar.value=m.far;
    cloudPass.enabled=true;
  }

  /* небо и солнце Three.js заменяет cloudscape */
  if(sky) sky.visible=false;
  if(sunGlow) sunGlow.visible=false;
  if(sunCore) sunCore.visible=false;
  if(sunHalo) sunHalo.visible=false;
  resizeCloudscape();
}

export function resizeCloudscape(){
  if(!cs) return;
  cloudDPR=cloudDprForQuality();
  cs.resize(innerWidth,innerHeight,cloudDPR);
  if(bgTex) bgTex.needsUpdate=true;
  if(maskDepthTex) maskDepthTex.needsUpdate=true;
  if(maskCovTex) maskCovTex.needsUpdate=true;
}
function syncCloudQuality(){
  if(!cs) return;
  const budget=cloudBudgetForQuality();
  if(budget!==cloudBudget){cloudBudget=budget;cs.setCloudBudget(budget);}
  if(Math.abs(cloudDPR-cloudDprForQuality())>.002) resizeCloudscape();
}

export function tickCloudscape(dt){
  if(!cs) return;
  syncCloudQuality();
  const f=_f.set(0,0,-1).applyQuaternion(camera.quaternion);
  _e.setFromQuaternion(camera.quaternion,'YXZ');
  /* Мир cloudscape — зеркальный по X относительно Three.js: forward=(sin yaw, cos yaw), а «право» там
     получается обратным. Поэтому камеру зеркалим по X (x→-x, yaw→-yaw) — тогда облака при крене и
     развороте смещаются в ту же сторону и с той же скоростью, что горы и море. */
  cs.setCamera({
    x:-camera.position.x, y:camera.position.y, z:camera.position.z,
    yaw:-Math.atan2(f.x,f.z),
    pitch:clamp(Math.asin(clamp(f.y,-1,1)),-1.45,1.45),
    roll:_e.z
  });
  cs.setSpeed(S.vel.length());
  /* Дрейф облаков по ветру симулятора. Ветер дует «от windDir»: в Three это (-sin, +cos)*wind,
     а мир cloudscape зеркален по X, поэтому там (sin, cos)*wind. Скорость облаков — половина скорости ветра. */
  const wd=S.windDir*D2R, wk=S.wind*0.5;
  const deck=isMountain()?1500:1550;   // в горах палуба у вершин: облака цепляются за склоны, а не висят над хребтом
  S.cloudDeck=deck;                    // environment.js hides local rain/snow above this deck
  cs.setWeather({
    hour:S.hour,
    glow:clamp(S.flare/1.5,0,1),
    density:clamp(S.cloudCover,0,1),
    cloudScale:1,
    deck,
    haze:clamp((S.haze-0.3)/1.5,0,1)*clamp(1-(S.visibility-5000)/15000*0.7,0.3,1), /* clear day = clearer horizon */
    storm:S.weather==='storm',
    stormRate:0.5,
    turb:clamp(S.turbulence/1.5,0,1),
    fov:clamp(camera.fov,20,100),
    wind:wk*Math.sin(wd),
    windZ:wk*Math.cos(wd)
  });
  cs.update(dt);
  cs.render();
  /* запотевание стекла: уровень пелены в облаке и её цвет отдаём кокпиту (cockpit.js рисует на #ck) */
  S.glassFog=cs.getFogLevel?cs.getFogLevel():0;
  S.glassVeil=cs.getVeilColor?cs.getVeilColor():null;
  /* туман Three.js подмешиваем к цвету горизонта cloudscape — горы и море растворяются в новом небе,
     но сохраняют объём (базовый цвет тумана берём из skyUni.uFog, его выставляет applyEnvironment) */
  const h=cs.getHorizonColor?cs.getHorizonColor():null;
  if(h){
    _hor.setRGB(h[0]/255,h[1]/255,h[2]/255,THREE.SRGBColorSpace);
    scene.fog.color.copy(skyUni.uFog.value).lerp(_hor,0.55);
    oceanUni.uFog.value.copy(scene.fog.color);
  }
  if(bgTex) bgTex.needsUpdate=true;
  if(maskDepthTex) maskDepthTex.needsUpdate=true;
  if(maskCovTex) maskCovTex.needsUpdate=true;
  /* глубина текущего входного буфера композитора (буферы чередуются кадр от кадра) */
  if(cloudPass&&composer.readBuffer){
    cloudPass.uniforms.tDepth.value=composer.readBuffer.depthTexture||null;
    cloudPass.uniforms.uNear.value=camera.near;
    cloudPass.uniforms.uFar.value=camera.far;
    cloudPass.uniforms.uTanHalfFov.value=Math.tan(camera.fov*Math.PI/360);
    cloudPass.uniforms.uAspect.value=camera.aspect;
  }
}

export function disposeCloudscape(){
  if(cloudPass) cloudPass.enabled=false;
  if(cs){ cs.dispose(); cs=null; }
  if(scene.background===bgTex) scene.background=null;
  if(bgTex){ bgTex.dispose(); bgTex=null; }
  if(maskDepthTex){ maskDepthTex.dispose(); maskDepthTex=null; }
  if(maskCovTex){ maskCovTex.dispose(); maskCovTex=null; }
  if(sky) sky.visible=true;
  if(sunGlow) sunGlow.visible=true;
  if(sunCore) sunCore.visible=true;
  if(sunHalo) sunHalo.visible=true;
  bgCanvas=null;
}
