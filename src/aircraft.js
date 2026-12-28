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
const fuseTex=canvasTex(1024,2048,(g,w,h)=>{
const Y=z=>h*(1-(z+15)/29.75),band=(u0,u1,c)=>{g.fillStyle=c;g.fillRect(w*u0,0,w*(u1-u0),h);};
g.fillStyle='#f4f6f8';g.fillRect(0,0,w,h);
band(.40,.60,'#aab4bd');
for(const [a,b] of [[.285,.355],[.645,.715]])band(a,b,'#0b8f8c');
for(const [a,b] of [[.355,.385],[.615,.645]])band(a,b,'#0a3d62');
for(const [a,b] of [[.272,.282],[.718,.728]])band(a,b,'#ffb347');
g.fillStyle='#12293b';
for(let z=-8.4;z<=8.4;z+=.75)for(const u of [.232,.768]){g.beginPath();g.roundRect(w*u-17,Y(z)-8,34,17,8);g.fill();}
g.strokeStyle='#7d8b94';g.lineWidth=3;
for(const z of [-10,9.6])for(const u of [.245,.755]){g.beginPath();g.roundRect(w*u-70,Y(z)-28,140,56,10);g.stroke();}
/* flight-deck glazing wraps over the nose */
g.fillStyle='#0d2233';
for(const m of [0,1])for(const [u0,u1,f0,f1,b0,b1] of [[.004,.082,-12.75,-12.7,-12.05,-12],[.09,.158,-12.68,-12.45,-11.98,-11.85],[.166,.215,-12.4,-12,-11.82,-11.65]]){
const X=u=>w*(m?1-u:u);g.beginPath();g.moveTo(X(u0),Y(f0));g.lineTo(X(u1),Y(f1));g.lineTo(X(u1),Y(b1));g.lineTo(X(u0),Y(b0));g.closePath();g.fill();}
g.fillStyle='#0a3d62';g.font='bold 92px Arial';g.textAlign='center';g.textBaseline='middle';
g.save();g.transform(0,1,1,0,w*.19,Y(-4.6));g.fillText('AZURA',0,0);g.restore();
g.save();g.transform(0,-1,-1,0,w*.81,Y(-4.6));g.fillText('AZURA',0,0);g.restore();
g.font='bold 48px Arial';
g.save();g.transform(0,1,1,0,w*.19,Y(7.2));g.fillText('AZ-217',0,0);g.restore();
g.save();g.transform(0,-1,-1,0,w*.81,Y(7.2));g.fillText('AZ-217',0,0);g.restore();});
const fuseMat=new THREE.MeshStandardMaterial({map:fuseTex,roughness:.3,metalness:.22,side:THREE.DoubleSide});
/* rounded nose, parallel cabin, upswept tail cone */
const pts=[[0,15],[.38,14.86],[.72,14.5],[1.02,13.9],[1.3,13],[1.45,12],[1.5,10.8],[1.5,7],[1.5,2],[1.5,-3],[1.5,-6],[1.38,-8.5],[1.12,-10.5],[.78,-12.4],[.42,-13.9],[.16,-14.65],[0,-14.75]].map(p=>new THREE.Vector2(p[0],p[1]));
const fusGeo=new THREE.LatheGeometry(pts,40);
{const p=fusGeo.attributes.position,uv=fusGeo.attributes.uv;
for(let i=0;i<p.count;i++){const y=p.getY(i);uv.setY(i,(15-y)/29.75); /* texture by length, not by ring number */
if(y<-6)p.setZ(i,p.getZ(i)+.75*Math.pow((-6-y)/8.75,1.4));}
fusGeo.computeVertexNormals();}
const fus=new THREE.Mesh(fusGeo,fuseMat);fus.rotation.x=-Math.PI/2;g.add(fus);
const tailTex=canvasTex(256,256,(g,w,h)=>{const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#19c8b4');gr.addColorStop(1,'#0a3d62');g.fillStyle=gr;g.fillRect(0,0,w,h);
g.strokeStyle='#f4f6f8';g.lineWidth=14;g.beginPath();g.moveTo(20,170);g.quadraticCurveTo(90,110,150,150);g.quadraticCurveTo(200,180,240,130);g.stroke();
g.fillStyle='#ffb347';g.beginPath();g.arc(190,70,26,0,7);g.fill();});
const finShape=new THREE.Shape();
finShape.moveTo(-10.2,.45);finShape.lineTo(-15.0,.45);finShape.lineTo(-14.15,1.05);finShape.lineTo(-13.55,5.95);finShape.lineTo(-12.75,6.55);finShape.lineTo(-12.25,6.5);finShape.closePath();
const finGeo=new THREE.ExtrudeGeometry(finShape,{depth:.30,bevelEnabled:true,bevelThickness:.045,bevelSize:.06,bevelSegments:2});
{const p=finGeo.attributes.position,uv=finGeo.attributes.uv;for(let i=0;i<p.count;i++)uv.setXY(i,(p.getX(i)+15)/4.8,(p.getY(i)-.45)/6.1);}
const fin=new THREE.Mesh(finGeo,new THREE.MeshStandardMaterial({map:tailTex,roughness:.38,metalness:.18}));
fin.rotation.y=Math.PI/2;fin.position.x=-.15;g.add(fin);
/* Separate rudder panel and hinge line on the swept fin trailing edge. */
const rudder=new THREE.Mesh(new THREE.BoxGeometry(.08,4.35,.18),teal);rudder.position.set(0,3.25,14.18);rudder.rotation.x=-.11;g.add(rudder);
const rudderLine=new THREE.Mesh(new THREE.BoxGeometry(.10,4.45,.035),panelLine);rudderLine.position.set(0,3.25,14.03);g.add(rudderLine);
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
const stShape=new THREE.Shape();stShape.moveTo(0,10.6);stShape.lineTo(0,13.3);stShape.lineTo(5,13.8);stShape.lineTo(5,12.7);stShape.closePath();
const stGeo=new THREE.ExtrudeGeometry(stShape,{depth:.16,bevelEnabled:true,bevelThickness:.04,bevelSize:.05,bevelSegments:2});stGeo.rotateX(Math.PI/2);
[-1,1].forEach(s=>{const st=new THREE.Mesh(stGeo,white);st.position.set(s*.4,.55,0);st.scale.x=s;g.add(st);});
const engines=[];
[-1,1].forEach(s=>{
const eng=new THREE.Group();eng.position.set(s*4.8,-1.4,-1.8);
const nac=new THREE.Mesh(new THREE.CylinderGeometry(.82,1,3,28,1,true),white);nac.material.side=THREE.DoubleSide;nac.rotation.x=Math.PI/2;eng.add(nac);
const ring=new THREE.Mesh(new THREE.CylinderGeometry(.985,1.012,.45,28,1,true),teal);ring.rotation.x=Math.PI/2;ring.position.z=-.75;eng.add(ring);
const spin=new THREE.Mesh(new THREE.ConeGeometry(.2,.45,16),metal);spin.rotation.x=-Math.PI/2;spin.position.z=-1.4;eng.add(spin);
const inlet=new THREE.Mesh(new THREE.TorusGeometry(1,.12,12,32),metal);inlet.position.z=-1.5;eng.add(inlet);
const fanTex=canvasTex(128,128,(g)=>{g.fillStyle='#0a0e12';g.fillRect(0,0,128,128);g.strokeStyle='#8a96a2';g.lineWidth=4;
for(let i=0;i<18;i++){const a=i/18*Math.PI*2;g.beginPath();g.moveTo(64+Math.cos(a)*10,64+Math.sin(a)*10);g.lineTo(64+Math.cos(a+.3)*58,64+Math.sin(a+.3)*58);g.stroke();}
g.fillStyle='#d8d8d8';g.beginPath();g.arc(64,64,9,0,7);g.fill();});
const fan=new THREE.Mesh(new THREE.CircleGeometry(.96,28),new THREE.MeshBasicMaterial({map:fanTex}));fan.position.z=-1.2;fan.rotation.y=Math.PI;eng.add(fan);
const exh=new THREE.Mesh(new THREE.ConeGeometry(.48,1.2,16),dark);exh.rotation.x=Math.PI/2;exh.position.z=2.0;eng.add(exh);
const nozzle=new THREE.Mesh(new THREE.TorusGeometry(.48,.07,8,18),metal);nozzle.position.z=2.52;eng.add(nozzle);
const pyl=new THREE.Mesh(new THREE.BoxGeometry(.34,1,2),white);pyl.position.set(0,.9,.2);eng.add(pyl);
g.add(eng);engines.push(fan);});
const flaps=[];
[-1,1].forEach(s=>{for(let k=0;k<2;k++){const f=new THREE.Group();f.position.set(s*(3+k*4.4),-.38,2.55+k*.74);f.rotation.order='YXZ';f.rotation.y=-s*.168;
const p=new THREE.Mesh(new THREE.BoxGeometry(4,.1,1.1),white);p.position.z=.55;f.add(p);g.add(f);flaps.push(f);}});
const ailerons=[];
[-1,1].forEach(s=>{const a=new THREE.Group();a.position.set(s*12.4,-.38,4.2);a.rotation.order='YXZ';a.rotation.y=-s*.168;const p=new THREE.Mesh(new THREE.BoxGeometry(2.4,.12,.7),white);p.position.z=.35;a.add(p);g.add(a);ailerons.push(a);});
const spoilers=[];
[-1,1].forEach(s=>{for(let k=0;k<2;k++){const sp=new THREE.Group();sp.position.set(s*(4+k*3.6),-.27,1.2+k*.4);
const p=new THREE.Mesh(new THREE.BoxGeometry(3,.07,.9),dark);p.position.z=.45;sp.add(p);g.add(sp);spoilers.push(sp);}});
const elevators=[];
[-1,1].forEach(s=>{const el=new THREE.Group();el.position.set(s*2.9,.47,13.42);el.rotation.order='YXZ';el.rotation.y=-s*.1;const p=new THREE.Mesh(new THREE.BoxGeometry(4.4,.1,.65),white);p.position.z=.35;el.add(p);g.add(el);elevators.push(el);});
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
