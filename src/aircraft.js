import * as THREE from 'three';
import {sprite,canvasTex,scene} from './render.js';

export let jet,blob;

function buildAirliner(){
const g=new THREE.Group();
const white=new THREE.MeshStandardMaterial({color:0xf4f6f8,roughness:.32,metalness:.28,side:THREE.DoubleSide});
const teal=new THREE.MeshStandardMaterial({color:0x17a892,roughness:.38,metalness:.32});
const accent=new THREE.MeshStandardMaterial({color:0xffb347,roughness:.3,metalness:.38});
const dark=new THREE.MeshStandardMaterial({color:0x2a3138,roughness:.5,metalness:.6});
const metal=new THREE.MeshStandardMaterial({color:0x9aa6b0,roughness:.28,metalness:.85});
const panelLine=new THREE.MeshStandardMaterial({color:0x7d8b94,roughness:.55,metalness:.35});
const fuseTex=canvasTex(1024,512,(g,w,h)=>{
g.fillStyle='#f4f6f8';g.fillRect(0,0,w,h);
const grad=g.createLinearGradient(0,h*.34,0,h*.68);grad.addColorStop(0,'#20e0c4');grad.addColorStop(.48,'#087f91');grad.addColorStop(1,'#062b50');
g.fillStyle=grad;g.fillRect(0,h*.39,w,h*.29);
g.fillStyle='#ffb347';g.fillRect(0,h*.375,w,h*.025);
g.fillStyle='rgba(255,255,255,.92)';g.fillRect(0,h*.405,w,h*.012);
/* Framed passenger windows, door outlines and maintenance markings. */
for(let y=h*.16;y<h*.82;y+=h*.028){for(const x of [w*.225,w*.765]){
const win=g.createLinearGradient(0,y,0,y+13);win.addColorStop(0,'#27495c');win.addColorStop(.55,'#0e2638');win.addColorStop(1,'#071522');
g.fillStyle=win;g.beginPath();g.roundRect(x-1,y-1,9,13,4);g.fill();g.strokeStyle='rgba(226,240,246,.48)';g.lineWidth=1;g.stroke();
g.fillStyle='rgba(150,220,238,.28)';g.fillRect(x+1,y+1,2,7);}}
g.strokeStyle='rgba(28,52,66,.66)';g.lineWidth=2;
for(const x of [w*.135,w*.835]){g.beginPath();g.roundRect(x,h*.36,w*.055,h*.22,7);g.stroke();
g.fillStyle='rgba(26,54,70,.9)';g.beginPath();g.roundRect(x+w*.012,h*.385,w*.026,h*.045,4);g.fill();
g.strokeStyle='rgba(229,241,245,.56)';g.lineWidth=1.5;g.beginPath();g.roundRect(x+w*.015,h*.385,w*.023,h*.043,4);g.stroke();
g.fillStyle='rgba(35,52,64,.55)';g.fillRect(x+4,h*.385,4,7);g.fillRect(x+4,h*.535,4,7);
g.strokeStyle='rgba(28,52,66,.66)';g.lineWidth=2;
g.beginPath();g.moveTo(x+w*.055,h*.47);g.lineTo(x+w*.055+5,h*.47);g.stroke();
g.beginPath();g.roundRect(x+w*.09,h*.66,w*.035,h*.085,5);g.stroke();
g.beginPath();g.moveTo(x+w*.09+4,h*.70);g.lineTo(x+w*.125-4,h*.70);g.stroke();}
g.fillStyle='#f4f6f8';g.font='bold 22px Arial';
g.save();g.translate(w*.16,h*.72);g.rotate(Math.PI/2);g.textAlign='center';g.fillText('AZ-217',0,0);g.restore();
g.save();g.translate(w*.84,h*.72);g.rotate(-Math.PI/2);g.textAlign='center';g.fillText('AZ-217',0,0);g.restore();
g.fillStyle='rgba(21,40,58,.65)';g.font='bold 18px Arial';g.textAlign='left';
for(let x=w*.31;x<w*.70;x+=w*.035){g.fillRect(x,h*.145,8,2);g.fillRect(x,h*.83,8,2);}
g.beginPath();g.roundRect(w*.14,h*.055,w*.1,h*.03,4);g.fill();g.beginPath();g.roundRect(w*.76,h*.055,w*.1,h*.03,4);g.fill();
g.fillStyle='#f4f6f8';g.font='bold 58px Arial';
g.save();g.translate(w*.20,h*.30);g.rotate(Math.PI/2);g.textAlign='center';g.fillText('AZURA',0,0);g.restore();
g.save();g.translate(w*.80,h*.30);g.rotate(-Math.PI/2);g.textAlign='center';g.fillText('AZURA',0,0);g.restore();});
const fuseMat=new THREE.MeshStandardMaterial({map:fuseTex,roughness:.3,metalness:.32,side:THREE.DoubleSide});
const pts=[[.05,15],[.6,14],[1.1,12.6],[1.45,10.5],[1.5,7],[1.5,-6],[1.3,-10],[.8,-12.6],[.25,-14.6]].map(p=>new THREE.Vector2(p[0],p[1]));
const fus=new THREE.Mesh(new THREE.LatheGeometry(pts,26),fuseMat);fus.rotation.x=-Math.PI/2;g.add(fus);
const tailTex=canvasTex(256,256,(g,w,h)=>{const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#19c8b4');gr.addColorStop(1,'#0a3d62');g.fillStyle=gr;g.fillRect(0,0,w,h);
g.strokeStyle='#f4f6f8';g.lineWidth=14;g.beginPath();g.moveTo(20,170);g.quadraticCurveTo(90,110,150,150);g.quadraticCurveTo(200,180,240,130);g.stroke();
g.fillStyle='#ffb347';g.beginPath();g.arc(190,70,26,0,7);g.fill();});
const finShape=new THREE.Shape();
finShape.moveTo(-10.2,.45);finShape.lineTo(-15.0,.45);finShape.lineTo(-14.15,1.05);finShape.lineTo(-13.55,5.95);finShape.lineTo(-12.75,6.55);finShape.lineTo(-12.25,6.5);finShape.closePath();
const finGeo=new THREE.ExtrudeGeometry(finShape,{depth:.30,bevelEnabled:true,bevelThickness:.045,bevelSize:.06,bevelSegments:2});
const fin=new THREE.Mesh(finGeo,new THREE.MeshStandardMaterial({map:tailTex,roughness:.38,metalness:.18}));
fin.rotation.y=Math.PI/2;fin.position.x=-.15;g.add(fin);
/* Separate rudder panel and hinge line on the swept fin trailing edge. */
const rudder=new THREE.Mesh(new THREE.BoxGeometry(.08,4.35,.18),teal);rudder.position.set(0,3.25,14.18);rudder.rotation.x=-.11;g.add(rudder);
const rudderLine=new THREE.Mesh(new THREE.BoxGeometry(.10,4.45,.035),panelLine);rudderLine.position.set(0,3.25,14.03);g.add(rudderLine);
/* Small livery details catch the light and make the silhouette read clearly. */
const noseBand=new THREE.Mesh(new THREE.TorusGeometry(1.48,.075,8,40),accent);noseBand.position.set(0,0,-10.7);g.add(noseBand);
const cockpitMat=new THREE.MeshStandardMaterial({color:0x15344a,metalness:.55,roughness:.18,emissive:0x06121b});
for(let s of [-1,1]){for(let i=0;i<4;i++){const win=new THREE.Mesh(new THREE.BoxGeometry(.46,.065,.30),cockpitMat);win.position.set(s*.48,1.10,-10.15+i*.42);win.rotation.y=s*.16;g.add(win);}}
/* Small air-data probe, dorsal aerials and belly antenna complete the fuselage. */
const pitot=new THREE.Mesh(new THREE.CylinderGeometry(.035,.055,1.35,8),metal);pitot.rotation.x=-Math.PI/2;pitot.position.set(0,.02,-15.55);g.add(pitot);
const pitotTip=new THREE.Mesh(new THREE.ConeGeometry(.055,.20,8),metal);pitotTip.rotation.x=-Math.PI/2;pitotTip.position.set(0,.02,-16.30);g.add(pitotTip);
for(const [z,y,h] of [[-.2,1.47,.38],[4.2,.83,.28]]){const aerial=new THREE.Mesh(new THREE.BoxGeometry(.10,h,.42),dark);aerial.position.set(0,y,z);aerial.rotation.x=-.12;g.add(aerial);}
const bellyAerial=new THREE.Mesh(new THREE.BoxGeometry(.11,.42,.55),dark);bellyAerial.position.set(0,-1.34,5.6);bellyAerial.rotation.x=.16;g.add(bellyAerial);
const wingShape=new THREE.Shape();
wingShape.moveTo(0,-2.2);wingShape.lineTo(0,3.2);wingShape.lineTo(13,5.4);wingShape.lineTo(13,4.1);wingShape.closePath();
const wingGeo=new THREE.ExtrudeGeometry(wingShape,{depth:.24,bevelEnabled:false});wingGeo.rotateX(Math.PI/2);
const wingR=new THREE.Mesh(wingGeo,white);wingR.position.set(1.4,-.3,-.8);g.add(wingR);
const wingL=new THREE.Mesh(wingGeo,white);wingL.position.set(-1.4,-.3,-.8);wingL.scale.x=-1;g.add(wingL);
[-1,1].forEach(s=>{const stripe=new THREE.Mesh(new THREE.BoxGeometry(5.2,.045,.18),accent);stripe.position.set(s*10.4,-.275,2.65);g.add(stripe);
const tip=new THREE.Mesh(new THREE.BoxGeometry(1.15,.16,2.1),teal);tip.position.set(s*13.15,-.28,3.8);g.add(tip);
for(let k=0;k<2;k++){const seam=new THREE.Mesh(new THREE.BoxGeometry(.035,.018,2.35),panelLine);seam.position.set(s*(5.2+k*3.1),-.292,.9+k*1.05);g.add(seam);}});
[-1,1].forEach(s=>{const w2=new THREE.Mesh(new THREE.BoxGeometry(.2,2,1.2),teal);w2.position.set(s*14.4,.7,4.2);w2.rotation.z=s*-.25;g.add(w2);});
[-1,1].forEach(s=>{const st=new THREE.Mesh(new THREE.BoxGeometry(5,.16,2),white);st.position.set(s*2.7,.5,12.4);st.rotation.y=-s*.35;g.add(st);});
const engines=[];
[-1,1].forEach(s=>{
const eng=new THREE.Group();eng.position.set(s*4.8,-1.4,-1.8);
const nac=new THREE.Mesh(new THREE.CylinderGeometry(.95,.85,3,20),white);nac.rotation.x=Math.PI/2;eng.add(nac);
const inlet=new THREE.Mesh(new THREE.TorusGeometry(.92,.13,10,24),metal);inlet.position.z=-1.5;eng.add(inlet);
const fanTex=canvasTex(128,128,(g)=>{g.fillStyle='#0a0e12';g.fillRect(0,0,128,128);g.strokeStyle='#8a96a2';g.lineWidth=4;
for(let i=0;i<18;i++){const a=i/18*Math.PI*2;g.beginPath();g.moveTo(64+Math.cos(a)*10,64+Math.sin(a)*10);g.lineTo(64+Math.cos(a+.3)*58,64+Math.sin(a+.3)*58);g.stroke();}
g.fillStyle='#d8d8d8';g.beginPath();g.arc(64,64,9,0,7);g.fill();});
const fan=new THREE.Mesh(new THREE.CircleGeometry(.84,24),new THREE.MeshBasicMaterial({map:fanTex}));fan.position.z=-1.49;fan.rotation.y=Math.PI;eng.add(fan);
const exh=new THREE.Mesh(new THREE.ConeGeometry(.48,1.2,16),dark);exh.rotation.x=Math.PI/2;exh.position.z=2.0;eng.add(exh);
const nozzle=new THREE.Mesh(new THREE.TorusGeometry(.48,.07,8,18),metal);nozzle.position.z=2.52;eng.add(nozzle);
const pyl=new THREE.Mesh(new THREE.BoxGeometry(.34,1,2),white);pyl.position.set(0,.9,.2);eng.add(pyl);
g.add(eng);engines.push(fan);});
const flaps=[];
[-1,1].forEach(s=>{for(let k=0;k<2;k++){const f=new THREE.Group();f.position.set(s*(3+k*4.4),-.32,2.6+k*.5);
const p=new THREE.Mesh(new THREE.BoxGeometry(4,.1,1.1),white);p.position.z=.55;f.add(p);g.add(f);flaps.push(f);}});
const ailerons=[];
[-1,1].forEach(s=>{const a=new THREE.Group();a.position.set(s*12.4,-.28,4.6);const p=new THREE.Mesh(new THREE.BoxGeometry(2,.09,.7),dark);p.position.z=.35;a.add(p);g.add(a);ailerons.push(a);});
const spoilers=[];
[-1,1].forEach(s=>{for(let k=0;k<2;k++){const sp=new THREE.Group();sp.position.set(s*(4+k*3.6),-.27,1.2+k*.4);
const p=new THREE.Mesh(new THREE.BoxGeometry(3,.07,.9),dark);p.position.z=.45;sp.add(p);g.add(sp);spoilers.push(sp);}});
const elevators=[];
[-1,1].forEach(s=>{const el=new THREE.Group();el.position.set(s*2.7,.5,13.2);const p=new THREE.Mesh(new THREE.BoxGeometry(4.4,.09,.7),dark);p.position.z=.35;el.add(p);g.add(el);elevators.push(el);});
const gearN=new THREE.Group();gearN.position.set(0,-1.3,-10.5);
const strutN=new THREE.Mesh(new THREE.CylinderGeometry(.13,.13,1.4,8),metal);strutN.position.y=-.7;gearN.add(strutN);
[-.24,.24].forEach(x=>{const wh=new THREE.Mesh(new THREE.CylinderGeometry(.42,.42,.2,16),dark);wh.rotation.z=Math.PI/2;wh.position.set(x,-1.4,0);gearN.add(wh);
const hub=new THREE.Mesh(new THREE.CylinderGeometry(.19,.19,.22,12),metal);hub.rotation.z=Math.PI/2;hub.position.set(x*1.08,-1.4,0);gearN.add(hub);});
g.add(gearN);
const gearL=new THREE.Group(),gearR=new THREE.Group();
[[gearL,-1],[gearR,1]].forEach(([gg,s])=>{gg.position.set(s*1.8,-1.2,.9);
const st=new THREE.Mesh(new THREE.CylinderGeometry(.16,.16,1.6,8),metal);st.position.y=-.8;gg.add(st);
[-.36,.36].forEach(x=>{const wh=new THREE.Mesh(new THREE.CylinderGeometry(.52,.52,.26,18),dark);wh.rotation.z=Math.PI/2;wh.position.set(x,-1.6,0);gg.add(wh);
const hub=new THREE.Mesh(new THREE.CylinderGeometry(.23,.23,.28,14),metal);hub.rotation.z=Math.PI/2;hub.position.set(x*1.12,-1.6,0);gg.add(hub);});
const brace=new THREE.Mesh(new THREE.CylinderGeometry(.07,.07,1.05,8),metal);brace.position.set(s*.25,-.68,.22);brace.rotation.z=s*.48;gg.add(brace);g.add(gg);});
const hook=new THREE.Group();hook.position.set(0,-.6,10.5);
const arm=new THREE.Mesh(new THREE.CylinderGeometry(.08,.06,2.6,8),metal);arm.position.y=-1.3;hook.add(arm);
const tipH=new THREE.Mesh(new THREE.CylinderGeometry(.09,.02,.6,8),metal);tipH.position.set(0,-2.7,.12);tipH.rotation.x=.5;hook.add(tipH);
hook.rotation.x=-Math.PI/2;g.add(hook);
const navL=sprite(0xff3344,1.8,.9);navL.position.set(-14.5,.1,4.4);g.add(navL);
const navR=sprite(0x33ff66,1.8,.9);navR.position.set(14.5,.1,4.4);g.add(navR);
const strobeL=sprite(0xffffff,3,0);strobeL.position.set(-14.5,.1,4.6);g.add(strobeL);
const strobeR=sprite(0xffffff,3,0);strobeR.position.set(14.5,.1,4.6);g.add(strobeR);
const beaconT=sprite(0xff2233,2.4,0);beaconT.position.set(0,1.7,0);g.add(beaconT);
const landL=sprite(0xfff6d8,4,0);landL.position.set(-2.4,-.8,-3);g.add(landL);
const landR=sprite(0xfff6d8,4,0);landR.position.set(2.4,-.8,-3);g.add(landR);
const vapL=sprite(0xe8f4fa,4.2,0,false);vapL.position.set(-14.4,1.1,4.6);g.add(vapL);
const vapR=sprite(0xe8f4fa,4.2,0,false);vapR.position.set(14.4,1.1,4.6);g.add(vapR);
g.traverse(o=>{if(o.isMesh)o.castShadow=true;});
return {g,fus,engines,flaps,ailerons,spoilers,elevators,gearN,gearL,gearR,hook,strobeL,strobeR,beaconT,landL,landR,vapL,vapR};}

export function initAircraft(){
jet=buildAirliner();scene.add(jet.g);
blob=new THREE.Mesh(new THREE.CircleGeometry(13,24),new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:.22,depthWrite:false}));
blob.rotation.x=-Math.PI/2;blob.renderOrder=2;scene.add(blob);
}
