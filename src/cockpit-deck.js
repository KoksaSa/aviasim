/* "Airliner" cockpit view: window posts, padded glareshield, mode panel, screen row, control wheel with hands, thrust levers. */
const lg=(g,x0,y0,x1,y1,...c)=>{const q=g.createLinearGradient(x0,y0,x1,y1);c.forEach((v,i)=>q.addColorStop(i/(c.length-1),v));return q;};
const poly=(g,p,fill,stroke)=>{g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fillStyle=fill;g.fill();if(stroke){g.strokeStyle=stroke;g.lineWidth=1.5;g.stroke();}};
const box=(g,x,y,w,h,r,fill,stroke)=>{g.beginPath();g.roundRect(x,y,w,h,r);g.fillStyle=fill;g.fill();if(stroke){g.strokeStyle=stroke;g.lineWidth=1;g.stroke();}};
const dot=(g,x,y,r,fill)=>{g.beginPath();g.arc(x,y,r,0,7);g.fillStyle=fill;g.fill();};
const text=(g,t,x,y,size,color='#c9d3da',align='center')=>{g.fillStyle=color;g.font='bold '+Math.round(size)+'px "Share Tech Mono",monospace';g.textAlign=align;g.fillText(t,x,y);};
const knob=(g,x,y,r)=>{dot(g,x+2,y+3,r,'rgba(0,0,0,.5)');dot(g,x,y,r,lg(g,x,y-r,x,y+r,'#d8dee2','#525b63'));dot(g,x,y,r*.62,'#2b3138');g.fillStyle='#e8eef2';g.fillRect(x-1,y-r*.62,2,r*.5);};

export function drawDeck(g,W,H,d){
const u=H/900,top=H*.585;
/* window posts and overhead rail */
const post=(a,b,c,e)=>{poly(g,[[a,0],[b,0],[e,top+10],[c,top+10]],lg(g,a,0,b+30*u,0,'#1b1e23','#4a4744','#0d0f12'),'#000');
g.strokeStyle='rgba(255,205,150,.35)';g.lineWidth=2;g.beginPath();g.moveTo(b-4*u,0);g.lineTo(e-4*u,top);g.stroke();
for(let i=1;i<6;i++)dot(g,a+(c-a)*i/6+14*u,top*i/6,3*u,'#777c80');};
post(W*.135,W*.168,W*.215,W*.25);post(W*.752,W*.778,W*.718,W*.75);post(W*.975,W*1.02,W*.89,W*.93);
poly(g,[[0,0],[W*.16,0],[W*.235,top],[0,top+60*u]],'rgba(14,16,20,.55)');
box(g,W*.742,H*.075,W*.045,42*u,6*u,'#15181c','#565d64');text(g,d.heading,W*.7645,H*.075+27*u,17*u,'#ffd9a0');
/* padded glareshield with a sunlit lip */
g.beginPath();g.moveTo(0,top+55*u);g.quadraticCurveTo(W*.14,top-6*u,W*.3,top);g.lineTo(W*.7,top);g.quadraticCurveTo(W*.86,top-6*u,W,top+55*u);g.lineTo(W,H);g.lineTo(0,H);g.closePath();
g.fillStyle=lg(g,0,top,0,H,'#4a3d33','#23262c','#191c21','#0e1013');g.fill();
g.strokeStyle='rgba(255,196,130,.75)';g.lineWidth=3*u;g.beginPath();g.moveTo(0,top+55*u);g.quadraticCurveTo(W*.14,top-6*u,W*.3,top);g.lineTo(W*.7,top);g.quadraticCurveTo(W*.86,top-6*u,W,top+55*u);g.stroke();
box(g,W*.15,top+9*u,W*.7,20*u,9*u,'rgba(0,0,0,.45)');
/* mode control panel with knobs */
const my=top+34*u,mh=52*u,mw=W*.36,mx=W/2-mw/2;
box(g,W*.17,my-4*u,W*.66,mh+8*u,7*u,lg(g,0,my,0,my+mh,'#3b4148','#20242a'),'#59626b');
g.drawImage(d.mcp,mx,my+8*u,mw,36*u);
for(let i=0;i<3;i++){knob(g,W*.19+i*W*.033,my+mh*.56,13*u);knob(g,W*.81-i*W*.033,my+mh*.56,13*u);
text(g,['BARO','MINS','FPV'][i],W*.19+i*W*.033,my+9*u,9*u,'#8f9aa3');text(g,['VHF','NAV','ADF'][i],W*.81-i*W*.033,my+9*u,9*u,'#8f9aa3');}
d.ann.forEach(([t,on,c],i)=>{const x=W*.29+i*W*.072,y=my+mh+9*u;box(g,x,y,W*.05,14*u,3,on?c:'#1b1f24','#3c434b');text(g,t,x+W*.025,y+11*u,9*u,on?'#06110c':'#5d6870');});
/* five displays in one row */
const gap=14*u,s=Math.min(H*.19,(W*.66-4*gap)/5),sy=my+mh+31*u,x0=W/2-(5*s+4*gap)/2;
const screen=(i,img)=>{const x=x0+i*(s+gap);box(g,x-7,sy-7,s+14,s+14,8,'#07090c','#4d565f');if(img)g.drawImage(img,x,sy,s,s);return x;};
screen(0,d.pfd);screen(1,d.nd);screen(2,d.eicas);const mapX=screen(3,null);screen(4,d.pfd);
const bs=document.body.style;[['--map-x',mapX-6],['--map-y',sy-6],['--map-s',s+12]].forEach(([k,v])=>{const p=Math.round(v)+'px';if(bs.getPropertyValue(k)!==p)bs.setProperty(k,p);});
/* standby horizon and AoA on the left, gear lights and IFLOLS ball on the right */
const lx=x0-s*.55-18*u;box(g,lx-5,sy-5,s*.5+10,s*.5+10,8,'#07090c','#4d565f');g.drawImage(d.stb,lx,sy,s*.5,s*.5);
box(g,lx,sy+s*.6,s*.5,s*.4,6,'#0b0e12','#4d565f');
const a=d.aoa,cx=lx+s*.25,cy=sy+s*.8,tri=(dy,dir,c)=>poly(g,[[cx-13*u,cy+dy],[cx+13*u,cy+dy],[cx,cy+dy+dir*14*u]],c);
if(d.gear){if(a>7.2)tri(-16*u,1,'#3ddc84');else if(a<5.2)tri(16*u,-1,'#ff4757');else{g.strokeStyle='#ffb347';g.lineWidth=3;g.beginPath();g.arc(cx,cy,9*u,0,7);g.stroke();}}
const rx=x0+5*s+4*gap+18*u;
box(g,rx,sy-5,30*u,s+10,7,'#07090c','#4d565f');for(let i=0;i<3;i++)dot(g,rx+15*u,sy+s*(.18+i*.17),7*u,d.gear?'#3ddc84':'#2b3238');text(g,'GEAR',rx+15*u,sy+s*.76,9*u,'#8f9aa3');
box(g,rx+38*u,sy-5,30*u,s+10,7,'#07090c','#4d565f');dot(g,rx+44*u,sy+s/2,3*u,'#3ddc84');dot(g,rx+62*u,sy+s/2,3*u,'#3ddc84');
if(d.ball!==null)dot(g,rx+53*u,sy+s/2-Math.max(-1,Math.min(1,d.ball))*s*.42,7*u,d.ball<-.6?'#ff4757':'#ffb347');
text(g,d.title,x0,sy+s+22*u,11*u,'#5f6d77','left');
/* thrust levers on the pedestal */
const tx=Math.min(W*.83,rx+90*u),tw=Math.min(W-tx-10,190*u),ty=H-150*u;
poly(g,[[tx,ty+20*u],[tx+tw,ty+20*u],[tx+tw+25*u,H],[tx-25*u,H]],lg(g,0,ty,0,H,'#353b42','#121418'),'#5a626a');
[.3,.52].forEach(k=>{const x=tx+tw*k,y=H-18*u-d.throttle*105*u;box(g,x-7*u,ty+28*u,14*u,120*u,7*u,'#050607','#4a525a');
g.strokeStyle=lg(g,x-6,0,x+6,0,'#596269','#dfe5e9','#596269');g.lineWidth=10*u;g.beginPath();g.moveTo(x,H);g.lineTo(x,y);g.stroke();
box(g,x-19*u,y-13*u,38*u,25*u,8*u,lg(g,0,y-13*u,0,y+12*u,'#f0eee8','#9c9a93'),'#3a3a36');});
const fy=H-22*u-d.flaps/2*100*u;box(g,tx+tw*.78-4*u,ty+30*u,8*u,115*u,4*u,'#050607');box(g,tx+tw*.78-15*u,fy-9*u,30*u,18*u,5*u,'#1fb3a0','#0a3a34');
text(g,'THRUST',tx+tw*.41,ty+17*u,10*u);text(g,'FLAP',tx+tw*.78,ty+17*u,10*u);
/* control wheel and the pilot's hands */
const hx=W/2,hy=H-52*u,w=165*u;
poly(g,[[hx-34*u,H],[hx-20*u,hy],[hx+20*u,hy],[hx+34*u,H]],lg(g,hx-30*u,0,hx+30*u,0,'#0c0e11','#59616a','#0a0c0f'));
g.save();g.translate(hx,hy);g.rotate(d.roll*.45);g.translate(0,d.pitch*9*u);
for(const k of [-1,1]){g.lineCap='round';
const arm=()=>{g.beginPath();g.moveTo(k*30*u,14*u);g.bezierCurveTo(k*w*.6,34*u,k*w*.95,30*u,k*w,-28*u);g.lineTo(k*w*.97,-52*u);};
arm();g.strokeStyle='#050607';g.lineWidth=36*u;g.stroke();arm();g.strokeStyle='#22272e';g.lineWidth=27*u;g.stroke();
box(g,k*w*.97-22*u,-88*u,44*u,44*u,10*u,lg(g,0,-88*u,0,-44*u,'#4b535c','#14171b'),'#000');dot(g,k*w*.97+k*8*u,-72*u,6*u,d.ap?'#3ddc84':'#c8323f');box(g,k*w*.97-k*14*u-5*u,-82*u,10*u,20*u,3,'#07080a');
/* sleeve, palm, thumb and fingers wrapped around the grip */
const px=k*w*.99,skin=lg(g,px-24*u,0,px+24*u,0,'#c68c6c','#e8b495','#a86f55');
poly(g,[[px+k*4*u,4*u],[px+k*40*u,-10*u],[px+k*118*u,150*u],[px+k*48*u,165*u]],lg(g,px,0,px+k*90*u,120*u,'#2a3140','#141821'));
box(g,px-19*u+k*8*u,-38*u,38*u,50*u,17*u,skin);
for(let i=0;i<4;i++)box(g,px-k*30*u-12*u,-42*u+i*12*u,26*u,10*u,5*u,skin,'rgba(90,50,35,.5)');
g.beginPath();g.moveTo(px+k*6*u,-30*u);g.lineTo(px-k*12*u,-54*u);g.strokeStyle='#dca586';g.lineWidth=13*u;g.stroke();}
box(g,-62*u,-34*u,124*u,62*u,9*u,lg(g,0,-34*u,0,28*u,'#3a424b','#12161b'),'#6a747e');
box(g,-48*u,-27*u,96*u,38*u,3,'#d5dadd');text(g,'LANDING',0,-16*u,10*u,'#1c242b');for(let i=0;i<3;i++){g.fillStyle='#59646d';g.fillRect(-40*u,-9*u+i*7*u,52*u,1.5);g.fillRect(24*u,-9*u+i*7*u,16*u,1.5);}
text(g,'AZ 217',0,23*u,11*u,'#b9c5cc');g.restore();}
