/* Телефон как штурвал: QR-комната, MQTT-канал и отдельный источник ввода.
   Телефон отправляет {type:'input',pitch,roll,t}; игра отвечает {type:'vib',pattern}.
   Ввод телефона не заменяет клавиатуру: он суммируется с клавишами в readControls(). */

import {$,clamp} from './config.js';
import {S} from './state.js';

const BROKER='wss://broker.hivemq.com:8884/mqtt';
const MQTT_ESM='https://unpkg.com/mqtt@5.10.1/dist/mqtt.esm.js';
const QR_API='https://api.qrserver.com/v1/create-qr-code/?size=300x300&qzone=1&color=04101c&bgcolor=ffffff&data=';
const ROOM_CHARS='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const PHONE_TIMEOUT_MS=3000;
const STALE_INPUT_MS=300;
const STALE_FADE_MS=180;
const LOCAL_LATENCY_MS=40;
const MAX_EXTRAPOLATION_MS=60;
const VIB_COOLDOWN_MS=200;
const PATTERNS={
  hit:[80],
  damage:[40,30,40,30,80],
  warning:[200,100,200],
  stall:[30,50,30,50,30],
  engineOff:[500],
  success:[100,50,100],
  end:[300,200,500],
};

let dom=null,bound=false;
let room='',link='',topic='';
let client=null,clientSeq=0,connecting=false,mqttReady=false,brokerError='';
let connectTimer=0,hideTimer=0,copyTimer=0;
let libPromise=null;
let phoneConnected=false,phoneEverConnected=false,phoneReady=false;
let lastPhoneAt=0;
let packets=[];
let lastVib=Object.create(null);

function makeRoom(){
  const cryptoObj=globalThis.crypto;
  let out='';
  if(cryptoObj&&typeof cryptoObj.getRandomValues==='function'){
    const bytes=new Uint8Array(8);
    while(out.length<6){
      cryptoObj.getRandomValues(bytes);
      for(const b of bytes){
        if(b<252&&out.length<6)out+=ROOM_CHARS[b%ROOM_CHARS.length];
      }
    }
  }else{
    while(out.length<6)out+=ROOM_CHARS[Math.floor(Math.random()*ROOM_CHARS.length)];
  }
  return out;
}

function controllerLink(){
  const url=new URL('controller.html',location.href);
  url.hash='room='+room;
  return url.href;
}

function loadMqtt(){
  if(!libPromise){
    libPromise=import(MQTT_ESM).then(mod=>{
      /* mqtt@5.10.1 exposes only a default object; newer builds export connect as a named binding. */
      const lib=mod&&mod.connect?mod:mod&&mod.default;
      if(!lib||typeof lib.connect!=='function')throw new Error('MQTT.js: connect() недоступен');
      return lib;
    }).catch(err=>{libPromise=null;throw err;});
  }
  return libPromise;
}

function isCurrent(seq){return !!client&&seq===clientSeq;}

function publish(message){
  if(!client||!client.connected)return false;
  try{client.publish(topic,JSON.stringify(message),{qos:0});return true;}catch(err){return false;}
}

function closeBroker(notifyPhone=false,delayEnd=0){
  clearTimeout(connectTimer);connectTimer=0;
  const c=client;
  if(notifyPhone&&c&&c.connected){
    try{c.publish(topic,JSON.stringify({type:'bye'}),{qos:0});}catch(err){/* closing anyway */}
  }
  client=null;
  clientSeq++;
  mqttReady=false;
  connecting=false;
  if(!c)return;
  if(delayEnd>0)setTimeout(()=>{try{c.end(true);}catch(err){/* already closed */}},delayEnd);
  else{try{c.end(true);}catch(err){/* already closed */}}
}

function resetPhoneState(){
  phoneConnected=false;
  phoneEverConnected=false;
  phoneReady=false;
  lastPhoneAt=0;
  packets=[];
  lastVib=Object.create(null);
  S.phone.active=false;S.phone.pitch=0;S.phone.roll=0;
}

function setQrLoading(){
  if(!dom)return;
  if(!room){
    dom.qr.hidden=true;
    dom.qrFallback.hidden=true;
    return;
  }
  dom.qr.hidden=true;
  dom.qrFallback.hidden=false;
  dom.qrFallback.textContent='Готовим QR-код…';
}

function setRoomDom(){
  if(!dom)return;
  if(!room){
    dom.room.textContent='------';
    dom.link.removeAttribute('href');
    dom.link.textContent='';
    dom.qr.removeAttribute('src');
    setQrLoading();
    return;
  }
  dom.room.textContent=room;
  dom.link.href=link;
  dom.link.textContent=link;
  dom.qr.dataset.room=room;
  setQrLoading();
  dom.qr.src=QR_API+encodeURIComponent(link);
}

function snapshot(){
  if(!room)return 'none';
  if(phoneConnected)return 'linked';
  if(brokerError)return phoneEverConnected?'disconnected':'error';
  if(phoneEverConnected)return 'disconnected';
  if(!mqttReady)return 'connecting';
  return 'waiting';
}

function updatePhoneUi(){
  if(!dom)return;
  const state=snapshot();
  const labels={
    linked:'Телефон подключён ✓',
    disconnected:'Телефон отключён',
    waiting:'Ожидаем телефон…',
    connecting:'Подключение к брокеру…',
    error:'Нет связи с брокером',
    none:'Сеанс не запущен',
  };
  const chipLabels={
    linked:'Телефон подключён ✓',
    disconnected:'Телефон отключён',
    waiting:'Телефон не подключён',
    connecting:'Телефон: подключение…',
    error:'Телефон: нет связи',
    none:'',
  };
  if(dom.chip){
    dom.chip.hidden=!room;
    dom.chip.dataset.state=state;
    dom.chipText.textContent=chipLabels[state]||'';
    dom.chip.title=state==='linked'?'Телефон подключён — открыть подключение':'Открыть подключение телефона';
  }
  if(dom.topBtn)dom.topBtn.classList.toggle('on',state==='linked');
  dom.statusWrap.dataset.state=state;
  dom.status.textContent=labels[state]||labels.none;
  dom.retry.hidden=!brokerError;
  dom.end.hidden=!room;
  dom.link.textContent=link||'';
  if(link)dom.link.href=link;
}

function scheduleHideOverlay(){
  if(!dom||!phoneConnected)return;
  clearTimeout(hideTimer);
  hideTimer=setTimeout(()=>{
    hideTimer=0;
    if(phoneConnected)closePhonePanel();
  },550);
}

function touchPhone(now=performance.now()){
  lastPhoneAt=now;
  if(phoneConnected)return;
  phoneConnected=true;
  phoneEverConnected=true;
  updatePhoneUi();
  if(dom&&dom.modal.classList.contains('show'))scheduleHideOverlay();
}

function disconnectPhone(){
  if(!phoneConnected&&!phoneReady&&!packets.length)return;
  phoneConnected=false;
  phoneReady=false;
  packets=[];
  updatePhoneUi();
}

function handleMessage(message){
  if(!message||typeof message!=='object')return;
  const now=performance.now();
  switch(message.type){
    case 'hello-ack':
      touchPhone(now);
      break;
    case 'ready':
      packets=[];
      phoneReady=true;
      touchPhone(now);
      break;
    case 'input':{
/* the phone clock restarted: drop the old history */
if(packets.length&&Number(message.t)<packets[packets.length-1].tRemote)packets=[];
      const pitch=Number(message.pitch),roll=Number(message.roll);
      if(!Number.isFinite(pitch)||!Number.isFinite(roll))return;
      phoneReady=true;
      touchPhone(now);
      const t=Number(message.t);
      packets.push({
        pitch:clamp(pitch,-1,1),
        roll:clamp(roll,-1,1),
        tRemote:Number.isFinite(t)?t:null,
        receivedAt:now,
      });
      while(packets.length>5)packets.shift();
      break;
    }
    case 'bye':
      disconnectPhone();
      break;
  }
}

function bindClient(c,seq){
  c.on('connect',()=>{
    if(!isCurrent(seq))return;
    mqttReady=true;
    connecting=false;
    brokerError='';
    clearTimeout(connectTimer);connectTimer=0;
    updatePhoneUi();
    c.subscribe(topic,{qos:0},err=>{
      if(!isCurrent(seq))return;
      if(err){
        failBroker('subscribe');
        return;
      }
      publish({type:'hello'});
    });
  });
  c.on('reconnect',()=>{
    if(!isCurrent(seq))return;
    mqttReady=false;
    connecting=true;
    updatePhoneUi();
  });
  c.on('close',()=>{
    if(!isCurrent(seq))return;
    mqttReady=false;
    connecting=true;
    updatePhoneUi();
  });
  c.on('offline',()=>{
    if(!isCurrent(seq))return;
    mqttReady=false;
    connecting=true;
    updatePhoneUi();
  });
  c.on('error',()=>{
    /* mqtt.js reconnects by itself; the initial timer below catches a failed first connection. */
  });
  c.on('message',(receivedTopic,payload)=>{
    if(!isCurrent(seq)||receivedTopic!==topic)return;
    let text;
    try{
      text=typeof payload==='string'?payload:new TextDecoder().decode(payload);
    }catch(err){return;}
    let message;
    try{message=JSON.parse(text);}catch(err){return;}
    handleMessage(message);
  });
}

function failBroker(kind){
  closeBroker(false);
  brokerError=kind||'connect';
  connecting=false;
  updatePhoneUi();
}

function connectBroker(){
  if(!room||connecting||client)return;
  connecting=true;
  brokerError='';
  const seq=++clientSeq;
  clearTimeout(connectTimer);connectTimer=0;
  updatePhoneUi();
  loadMqtt().then(lib=>{
    if(seq!==clientSeq||!room){
      connecting=false;
      return;
    }
    let c;
    try{
      c=lib.connect(BROKER,{
        clientId:'avgame-'+Math.random().toString(36).slice(2,11),
        clean:true,
        reconnectPeriod:1500,
        connectTimeout:8000,
        keepalive:20,
        protocolVersion:4,
        queueQoSZero:false,
      });
    }catch(err){
      failBroker('connect');
      return;
    }
    client=c;
    bindClient(c,seq);
    connectTimer=setTimeout(()=>{
      connectTimer=0;
      if(!isCurrent(seq)||mqttReady)return;
      failBroker('timeout');
    },10000);
  }).catch(()=>{
    if(seq!==clientSeq)return;
    connecting=false;
    brokerError='load';
    updatePhoneUi();
  });
}

function createRoom(){
  room=makeRoom();
  link=controllerLink();
  topic='game/'+room;
  resetPhoneState();
  brokerError='';
  mqttReady=false;
  connecting=false;
  setRoomDom();
  updatePhoneUi();
}

function openPhonePanel(){
  if(!dom)return;
  if(!room){
    clearTimeout(hideTimer);hideTimer=0;
    createRoom();
  }
  dom.modal.classList.add('show');
  document.body.classList.add('phoneopen');
  updatePhoneUi();
  if(!client&&!connecting)connectBroker();
  clearTimeout(copyTimer);copyTimer=0;
  dom.copy.textContent='Скопировать ссылку';
}

function closePhonePanel(){
  if(!dom)return;
  clearTimeout(hideTimer);hideTimer=0;
  dom.modal.classList.remove('show');
  document.body.classList.remove('phoneopen');
}

function endPhoneSession(){
  if(!room)return;
  closeBroker(true,180);
  clearTimeout(hideTimer);hideTimer=0;
  room='';link='';topic='';
  resetPhoneState();
  setRoomDom();
  closePhonePanel();
  updatePhoneUi();
}

async function copyLink(){
  if(!link)return;
  let ok=false;
  try{
    if(navigator.clipboard&&navigator.clipboard.writeText){
      await navigator.clipboard.writeText(link);
      ok=true;
    }
  }catch(err){/* clipboard may be unavailable on a local page */}
  if(!ok){
    try{
      const ta=document.createElement('textarea');
      ta.value=link;
      ta.setAttribute('readonly','');
      ta.style.position='fixed';ta.style.opacity='0';
      document.body.appendChild(ta);
      ta.select();
      ok=document.execCommand('copy');
      ta.remove();
    }catch(err){/* the link is still visible and clickable */}
  }
  dom.copy.textContent=ok?'Скопировано ✓':'Скопируйте ссылку вручную';
  clearTimeout(copyTimer);
  copyTimer=setTimeout(()=>{
    if(dom)dom.copy.textContent='Скопировать ссылку';
  },1800);
}

function onPageHide(event){
  if(event.persisted||!client||!client.connected)return;
  try{client.publish(topic,JSON.stringify({type:'bye'}),{qos:0});}catch(err){/* best effort */}
}

function slopeFor(axis,useRemote){
  const n=packets.length;
  if(n<2)return 0;
  const times=[],values=[];
  for(const p of packets){
    const t=useRemote?p.tRemote:p.receivedAt;
    if(useRemote&&!Number.isFinite(t))return slopeFor(axis,false);
    times.push(t);
    values.push(p[axis]);
  }
  const span=times[n-1]-times[0];
  if(!(span>8))return 0;
  const base=times[0];
  const rel=times.map(t=>t-base);
  let mt=0,mv=0;
  for(let i=0;i<n;i++){mt+=rel[i];mv+=values[i];}
  mt/=n;mv/=n;
  let num=0,den=0;
  for(let i=0;i<n;i++){
    const dt=rel[i]-mt;
    num+=dt*(values[i]-mv);
    den+=dt*dt;
  }
  if(!(den>0))return 0;
  return clamp(num/den,-.003,.003);
}

/* Extrapolates the last three packets by the link latency and caps the lead at 100 ms.
   Phone performance.now() lives in another clock domain, so it is used only for slope;
   packet age is always measured with the game's own monotonic clock. */
function extrapolated(now,axis,useRemote){
  const latest=packets[packets.length-1];
  const age=Math.max(0,now-latest.receivedAt);
  const lead=Math.min(MAX_EXTRAPOLATION_MS,age+LOCAL_LATENCY_MS);
  const fade=age>STALE_INPUT_MS?Math.exp(-(age-STALE_INPUT_MS)/STALE_FADE_MS):1;
  return clamp(latest[axis]+slopeFor(axis,useRemote)*lead,-1,1)*fade;
}

export function updatePhoneLink(now){
  if(phoneConnected&&now-lastPhoneAt>PHONE_TIMEOUT_MS){
    phoneConnected=false;
    phoneReady=false;
    packets=[];
    updatePhoneUi();
  }
  if(!phoneConnected||!packets.length){
    S.phone.active=false;
    S.phone.pitch=0;
    S.phone.roll=0;
    return;
  }
  const latest=packets[packets.length-1];
  const useRemote=packets.every(p=>Number.isFinite(p.tRemote))&&packets[packets.length-1].tRemote>packets[0].tRemote;
  S.phone.active=true;
  S.phone.pitch=extrapolated(now,'pitch',useRemote);
  S.phone.roll=extrapolated(now,'roll',useRemote);
}

export function vibratePhone(pattern){
  const pulses=PATTERNS[pattern];
  if(!pulses||!phoneConnected||!client||!client.connected)return false;
  const now=performance.now();
  if(now-(lastVib[pattern]||-1e9)<VIB_COOLDOWN_MS)return false;
  if(!publish({type:'vib',pattern}))return false;
  lastVib[pattern]=now;
  return true;
}

export function initPhoneLink(){
  if(bound)return;
  if(!$('phoneModal'))return;
  dom={
    modal:$('phoneModal'),
    close:$('phoneClose'),
    topBtn:$('phoneTopBtn'),
    openBtn:$('phoneOpenBtn'),
    chip:$('phoneChip'),
    chipText:$('phoneChipText'),
    room:$('phoneRoom'),
    link:$('phoneLink'),
    qr:$('phoneQr'),
    qrFallback:$('phoneQrFallback'),
    copy:$('phoneCopy'),
    statusWrap:$('phoneStatusWrap'),
    status:$('phoneStatus'),
    retry:$('phoneRetry'),
    end:$('phoneEnd'),
    keyboard:$('phoneKeyboard'),
  };
  bound=true;

  dom.topBtn?.addEventListener('click',openPhonePanel);
  dom.openBtn?.addEventListener('click',openPhonePanel);
  dom.chip?.addEventListener('click',openPhonePanel);
  dom.close?.addEventListener('click',closePhonePanel);
  dom.keyboard?.addEventListener('click',closePhonePanel);
  dom.end?.addEventListener('click',endPhoneSession);
  dom.retry?.addEventListener('click',()=>{
    if(connecting)return;
    closeBroker(false);
    brokerError='';
    connectBroker();
  });
  dom.copy?.addEventListener('click',copyLink);
  dom.modal?.addEventListener('pointerdown',event=>{
    if(event.target===dom.modal)closePhonePanel();
  });
  dom.qr?.addEventListener('load',()=>{
    if(dom.qr.dataset.room!==room)return;
    dom.qr.hidden=false;
    dom.qrFallback.hidden=true;
  });
  dom.qr?.addEventListener('error',()=>{
    if(dom.qr.dataset.room!==room)return;
    dom.qr.hidden=true;
    dom.qrFallback.hidden=false;
    dom.qrFallback.textContent='QR-код не загрузился. Откройте ссылку ниже на телефоне.';
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&dom.modal.classList.contains('show'))closePhonePanel();
  });
  window.addEventListener('pagehide',onPageHide);

  updatePhoneUi();
}
