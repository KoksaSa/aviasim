import * as THREE from 'three';

export const R2D=180/Math.PI,D2R=Math.PI/180,G=9.81,RHO=1.225;
export const TAN35=Math.tan(3.5*D2R),SIN35=Math.sin(3.5*D2R);
export const clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t;
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
export const $=id=>document.getElementById(id);
export const V3=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
export const hdgDir=h=>V3(Math.sin(h*D2R),0,-Math.cos(h*D2R));
export const dirHdg=d=>(Math.atan2(d.x,-d.z)*R2D+360)%360;
export const wrap180=a=>((a+540)%360)-180;

export const DRY_MASS=17800,WING=62,CL0=[.1,.5,.95],FLAP_CD=[0,.02,.05],CLA=4.8,FUEL_CAP=4200;
export const CK_EYE_X=-.5,CK_EYE_Y=3.9,CK_EYE_Z=-11.5;
export const AP_MODE_RU={OFF:'ОТКЛ',ARM:'ЗАХВАТ',LOC:'КУРС',APP:'ГЛИССАДА',FLARE:'ВЫРАВНИВАНИЕ',GA:'ВТОРОЙ КРУГ',HOLD:'ГОРИЗОНТ',ROLLOUT:'ПРОБЕГ'};

export const MISSIONS={
'carrier-long':{mode:'long',name:'МАРШАЛ • ДАЛЬНИЙ ПЕРЕХВАТ',minD:7000,maxD:9000,minLat:900,maxLat:1700,intercept:3200,speed:96},
'carrier-short':{mode:'short',name:'БОКОВОЙ ВЫХОД • БЛИЖНИЙ ПЕРЕХВАТ',minD:4000,maxD:5200,minLat:450,maxLat:1000,intercept:2000,speed:68},
'mountain-long':{mode:'mountain',name:'ДОЛИНА • ДАЛЬНИЙ ВЫХОД',minD:6800,maxD:8500,minLat:900,maxLat:1600,intercept:3000,speed:82},
'mountain-short':{mode:'mountain',name:'У ПОЛОСЫ • БЛИЖНИЙ ПЕРЕХВАТ',minD:4000,maxD:5000,minLat:450,maxLat:900,intercept:1900,speed:65},
'mountain-above':{mode:'mountain-above',name:'ИЗ-ЗА ОБЛАКОВ • ВЫСОКИЙ ЗАХОД',minD:12000,maxD:14000,minLat:0,maxLat:0,intercept:3200,speed:100},
'carrier-above':{mode:'carrier-above',name:'ИЗ-ЗА ОБЛАКОВ • ВЫСОКИЙ ЗАХОД',minD:12000,maxD:14000,minLat:0,maxLat:0,intercept:3000,speed:100}};

export const CHIPS=[
{id:'pitch',codes:['KeyW','KeyS','ArrowUp','ArrowDown'],k:'W/S',label:'тангаж'},
{id:'roll',codes:['KeyA','KeyD','ArrowLeft','ArrowRight'],k:'A/D',label:'крен'},
{id:'yaw',codes:['KeyQ','KeyE'],k:'Q/E',label:'руль'},
{id:'thr',codes:['ShiftLeft','ShiftRight','ControlLeft','ControlRight'],k:'⇧/Ctrl',label:'тяга'},
{id:'gear',codes:['KeyG'],k:'G',label:'шасси'},
{id:'flap',codes:['KeyF'],k:'F',label:'закрылки'},
{id:'hook',codes:['KeyH'],k:'H',label:'крюк'},
{id:'at',codes:['KeyT'],k:'T',label:'A/T'},
{id:'ap',codes:['KeyZ'],k:'Z',label:'АП'},
{id:'brk',codes:['KeyB'],k:'B',label:'спойлеры'},
{id:'eng',codes:['KeyN','KeyX'],k:'N/X',label:'двигатели'},
{id:'wheel',codes:['Space'],k:'␣',label:'тормоз'},
{id:'ptt',codes:['KeyV'],k:'V',label:'радио'},
{id:'cam',codes:['KeyC','Digit1','Digit2','Digit3','Digit4','Digit5'],k:'C',label:'камера'},
{id:'panel',codes:['KeyL'],k:'L',label:'панель'},
{id:'pause',codes:['KeyP'],k:'P',label:'пауза'},
{id:'reset',codes:['KeyR'],k:'R',label:'заново'},
{id:'mute',codes:['KeyM'],k:'M',label:'звук'}];

export const KEY_GROUPS=[
['ПОЛЁТ',[['W / ↑','нос вверх'],['S / ↓','нос вниз'],['A / ←','крен влево'],['D / →','крен вправо'],['Q / E','руль направления'],['A/D, Q/E на полосе','руление влево / вправо'],['Shift','тяга больше'],['Ctrl','тяга меньше'],['колесо мыши','тяга ±5%'],['ручки тяги','в кабине: потянуть вверх / вниз']]],
['КОНФИГУРАЦИЯ',[['G','шасси'],['F','закрылки: УБР → ПОЛ. → ПОСАД.'],['H','посадочный крюк'],['N','остановить левый двигатель'],['X','остановить правый двигатель'],['T','A/T — автотяга, держит 121 уз'],['Z','автопилот: захват APP, выравнивание, уход на второй круг'],['B','спойлеры: УБР → ARM → ВЫПУСК'],['рычаги спойлеров/закрылков','в кабине: тянуть вверх / вниз или клик по детенту'],['Space','тормоз на палубе']]],
['ПЕРЕГРУЗКИ',[['+3.2 g','серая пелена'],['+4.2 g','туннельное зрение'],['+5.2 g','затемнение'],['+5.8 g долго','G-LOC — потеря сознания'],['−1.6 g','красная пелена'],['ползунок','сила эффекта / отключение']]],
['ВИД И ИНТЕРФЕЙС',[['L','скрыть / показать панель'],['C','следующая камера'],['1–5','кабина / внешняя / крыло / палуба / пролёт'],['K','полоса подсказок'],['drag мышью','осмотр в кабине'],['Обзор вниз','наклон взгляда']]],
['МОРЕ И СИСТЕМА',[['Волнение','высота волн'],['Пена','барашки и складки'],['Блики','лучи и вспышка'],['F1','эта карта'],['P / R / M','пауза / заново / звук']]]];

export const C_DAY={zen:0x1d5fa8,mid:0x4a9fd8,low:0x9fd4ea,hor:0xd8ecf4,sun:0xfff4e0,fog:0xbcd8e4,deep:0x04223a,shal:0x0f6f68};
export const C_SET={zen:0x141a3e,mid:0x6a3f7a,low:0xff7a4d,hor:0xffc46b,sun:0xffb36a,fog:0xd8a078,deep:0x082033,shal:0x1a6a63};
export const C_NIGHT={zen:0x03060f,mid:0x071228,low:0x0d2038,hor:0x16304a,sun:0x9fc0e0,fog:0x081422,deep:0x02080f,shal:0x061c26};

export const WEATHER={
clear:{wind:5,sea:.55,visibility:20000,precip:0,turbulence:.12,cloudCover:.2,haze:.65,temp:22},
cloudy:{wind:9,sea:1,visibility:12000,precip:0,turbulence:.3,cloudCover:.72,haze:1,temp:17},
rain:{wind:11,sea:1.25,visibility:6000,precip:.7,turbulence:.5,cloudCover:.9,haze:1.15,temp:14,kind:'rain',wet:1},
storm:{wind:17,sea:1.8,visibility:2500,precip:1,turbulence:1.2,cloudCover:1,haze:1.35,temp:16,kind:'rain',wet:1},
fog:{wind:3,sea:.45,visibility:900,precip:0,turbulence:.08,cloudCover:.5,haze:1,temp:12},
snow:{wind:8,sea:.85,visibility:3500,precip:.75,turbulence:.4,cloudCover:.88,haze:1.1,temp:-5,kind:'snow',wet:.55},
wind:{wind:22,sea:1.65,visibility:14000,precip:0,turbulence:1.05,cloudCover:.5,haze:.9,temp:15},
night:{wind:5,sea:.6,visibility:18000,precip:0,turbulence:.12,cloudCover:.18,haze:.7,temp:16,hour:22}};

export const LB_KEY='azura217.board.v1';

/* Небо рисует модуль cloudscape (Canvas2D-фон), море и объекты остаются на Three.js. */
export const CLOUDSCAPE=true;

export const REF=[
{id:'r1',ts:Date.UTC(2026,10,4,17,12),name:'CDR ORLOV',src:'ref',score:97,wire:3,sink:3.05,speed:121,lat:.6,mode:'manual',wind:8,sea:.8},
{id:'r2',ts:Date.UTC(2026,10,9,18,40),name:'LT SOKOLOV',src:'ref',score:91,wire:3,sink:3.35,speed:124,lat:1.4,mode:'manual',wind:12,sea:1.2},
{id:'r3',ts:Date.UTC(2026,10,14,7,25),name:'MAJ BELOV',src:'ref',score:84,wire:2,sink:3.80,speed:128,lat:2.6,mode:'manual',wind:14,sea:1.4},
{id:'r4',ts:Date.UTC(2026,10,21,19,5),name:'LT KRYLOV',src:'ref',score:76,wire:4,sink:4.10,speed:131,lat:3.4,mode:'manual',wind:10,sea:1.0},
{id:'r5',ts:Date.UTC(2026,11,2,6,50),name:'ENS ZORIN',src:'ref',score:63,wire:2,sink:4.55,speed:135,lat:5.1,mode:'manual',wind:16,sea:1.6}];
