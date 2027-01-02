import * as THREE from 'three';
import {D2R,RHO,DRY_MASS,FUEL_CAP,MISSIONS,V3,clamp,dirHdg} from './config.js';

export let scenario='long';
export function setScenario(mode){scenario=mode;}
export const MT_Y=240;
export let MT_LEN=1800,MT_WIDTH=44;
/* the real airfield reuses the runway logic with its own size */
export function setField(id){MT_LEN=id==='mwh'?4116:id==='lpma'?2777:1800;MT_WIDTH=id==='mwh'?61:id==='lpma'?45:44;}
export const isMountain=()=>scenario==='mountain';

export const GFX={grey:0,black:0,red:0,blur:0,tunnel:1,label:'',color:'#3ddc84'};

export const REPLAY={frames:[],active:false,elapsed:0,duration:0,ok:false,lastSample:-Infinity,shotA:V3(),shotB:V3(),sideA:V3(),sideB:V3(),impact:false,wasDeck:false,lastTrap:-1};

export let S;
export function initState(){
 S={
 mode:'long',trip:null,started:false,paused:false,crashed:false,crashReason:'',crashKind:'',
 pos:V3(),vel:V3(),quat:new THREE.Quaternion(),omega:V3(),
 throttle:.3,gear:false,gearPos:0,flaps:0,flapPos:0,flapLeverPos:0,hook:false,hookPos:0,spdBrk:false,spdBrkLever:0,spdBrkPos:0,spdBrkArmFault:false,brakes:false,brakesTouch:false,joyBrake:false,engOut:0,
 at:true,ap:false,apMode:'OFF',diff:'arcade',invert:false,
 cam:'cockpit',hudOn:true,railOn:true,panelOn:!document.body.classList.contains('paneloff'),
 quality:'high',sea:1,foam:1,flare:.85,haze:1,details:true,gOn:true,gAmt:1.5,lookYaw:0,lookDown:6,
 wind:6,windDir:250,hour:18.2,qnh:1013,temp:18,baro:1013,trim:null,
 weather:'clear',visibility:20000,precip:0,precipLocal:0,precipKind:'rain',turbulence:.15,cloudCover:.25,cloudDeck:1550,wet:0,wipers:true,antiIce:true,lightning:0,nextLightning:8,
 aoa:0,beta:0,gload:1,gSm:1,gx:0,locT:0,gState:'',gBeat:0,vs:0,vsSm:0,ias:0,tas:0,gs:0,radAlt:0,stall:false,overspeed:false,
 n1:44,egt:420,fuel:FUEL_CAP,fuelUsed:0,fuelFlow:0,headwind:0,crosswind:0,
 onDeck:false,trapped:false,trapWire:-1,deckS:0,deckLat:0,deckSpeed:0,runwayYaw:0,runwaySlip:0,runout:0,doneT:0,
 touch:null,gsSamples:0,gsSum:0,maxG:0,minG:9,maxBank:0,bounces:0,
 time:0,shake:0,callouts:{},goAround:false,
 stick:{active:false,x:0,y:0},joy:{connected:false,id:'',roll:0,pitch:0,yaw:0,throttle:0},phone:{active:false,pitch:0,roll:0},keys:{},drag:{active:false,ox:0,oy:0},
 camPos:V3(6000,600,600),camLook:V3(),flybyInit:false,flybySide:V3(1,0,0),
 muted:false,resultShown:false,prevLocal:null,trapCamDone:false,
 apThrI:.2,
 glassFog:0,glassVeil:null,
 radioFlags:{},radioCall:0,finished:false};
}
export function setAttitude(hdg,pitch,roll){S.quat.setFromEuler(new THREE.Euler(pitch*D2R,-hdg*D2R,-roll*D2R,'YXZ'));}
export const missionDef=()=>S.mission?MISSIONS[S.mission]:null;
export const massNow=()=>DRY_MASS+S.fuel;
export const airDensity=()=>RHO*288.15/(273.15+(Number.isFinite(S.temp)?S.temp:15))*Math.exp(-Math.max(0,S.pos.y)/8500);
/* realism: the altimeter is only right when the pilot sets the current QNH (keys , and .) */
export const baroSet=()=>S.diff==='real'?S.baro:S.qnh;
export const pressureAltFt=()=>S.pos.y*3.28084+(baroSet()-S.qnh)*27;
export function inFlight(){return S.started&&!S.crashed&&!S.resultShown;}
/* Track for the map arrow when moving; aircraft heading when stationary, where track is undefined. */
export function aircraftHeading(){
 if(S.vel.lengthSq()>0.04)return dirHdg(S.vel);
 return dirHdg(V3(0,0,-1).applyQuaternion(S.quat));
}
/* Speedbrake lever can be armed unless the system is explicitly faulted or both engines are out
   (no hydraulic/electric power to pressurise the ground-spoiler arming circuit). */
export function spdBrkFaulted(){return !!S.spdBrkArmFault||S.engOut===3;}
/* Small 2D panel vibration while rolling on the mountain runway. Amplitude is linear in speed and exactly zero at rest,
   paused, crashed or outside the runway; both the cockpit canvas and HUD canvas use this same offset so the glass stays aligned. */
export function panelShake(){
 if(!isMountain()||!S.started||S.paused||S.crashed||S.resultShown||REPLAY.active||S.cam!=='cockpit')return null;
 const landingRoll=S.onDeck&&S.deckS>=0&&S.deckS<=MT_LEN&&Math.abs(S.deckLat)<=MT_WIDTH/2;
 const takeoffRoll=S.takeoff&&S.takeoff.phase==='roll'&&S.takeoff.s>=0&&S.takeoff.s<=MT_LEN&&Math.abs(S.takeoff.lat)<=MT_WIDTH/2;
 if(!landingRoll&&!takeoffRoll)return null;
 const k=clamp((takeoffRoll?S.takeoff.v:S.deckSpeed)/65,0,1);if(k<=0)return null;
 const t=S.time;
 return{x:(Math.sin(t*57)+.45*Math.sin(t*93+1.7))*1.1*k,
        y:(Math.sin(t*68+.6)+.5*Math.sin(t*121+2.1))*1.6*k,
        r:Math.sin(t*49+.3)*.0012*k};
}
