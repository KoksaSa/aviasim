/* Main-thread client for the neural radio voices in tts-worker.js.
   Synthesis runs in a worker so model loading and inference never stall the flight model. */
const ROLE_RU={pilot:'Дмитрий',atc:'Ирина'};
const state={
  available:typeof Worker!=='undefined',
  started:false,
  ready:{pilot:false,atc:false},
  progress:{pilot:0,atc:0},
  failed:{pilot:false,atc:false},
  status:{pilot:'idle',atc:'idle'},
  fatal:null
};
const listeners=new Set();
let worker=null,workerReady=false,outbox=[],nextId=1;
const pending=new Map();

function notify(){for(const fn of listeners)try{fn(state);}catch(e){}}
export function onTTSChange(fn){listeners.add(fn);return()=>listeners.delete(fn);}

function dropAll(error){
  const err=error instanceof Error?error:new Error(String(error));
  for(const [,p] of pending)p.reject(err);
  pending.clear();
  outbox=outbox.filter(m=>m.type!=='synth');
}

function post(msg){
  if(workerReady&&worker)worker.postMessage(msg);
  else outbox.push(msg);
}

function handle(d){
  switch(d.type){
  case 'ready':
    workerReady=true;
    {const q=outbox;outbox=[];for(const m of q)worker.postMessage(m);}
    break;
  case 'progress':{
    const role=d.role;
    if(state.ready[role])break;
    state.status[role]='download';
    state.progress[role]=d.total>0?Math.min(1,d.loaded/d.total):0;
    if(d.cached)state.progress[role]=.99;
    notify();
    break;}
  case 'status':{
    const role=d.role;
    if(state.ready[role])break;
    if(d.text==='session'){state.status[role]='session';state.progress[role]=.99;}
    notify();
    break;}
  case 'loaded':{
    const role=d.role;
    state.ready[role]=true;state.progress[role]=1;state.status[role]='ready';state.failed[role]=false;
    notify();
    break;}
  case 'failed':{
    const role=d.role;
    state.failed[role]=true;state.status[role]='failed';
    notify();
    break;}
  case 'done':{
    const p=pending.get(d.id);
    if(!p)break;
    pending.delete(d.id);
    if(d.error)p.reject(new Error(d.error));
    else p.resolve({pcm:d.pcm,sampleRate:d.sampleRate});
    break;}
  case 'fatal':
    state.fatal=d.error||'tts worker failed';
    state.available=false;
    dropAll(state.fatal);
    notify();
    break;
  }
}

function ensureWorker(){
  if(worker||!state.available)return;
  try{
    worker=new Worker(new URL('./tts-worker.js',import.meta.url));
  }catch(e){
    state.available=false;state.fatal=String(e&&e.message||e);notify();return;
  }
  worker.onmessage=e=>handle(e.data||{});
  worker.onerror=e=>{
    state.fatal=e.message||'tts worker error';
    state.available=false;
    dropAll(state.fatal);
    notify();
  };
}

export function ttsReady(role){return !!(state.available&&!state.fatal&&state.ready[role]&&!state.failed[role]);}

export function ttsPreload(){
  if(!state.available||state.fatal)return;
  ensureWorker();
  if(!worker)return;
  state.started=true;
  post({type:'preload'});
  notify();
}

export function ttsSynth(text,role){
  role=role==='pilot'?'pilot':'atc';
  return new Promise((resolve,reject)=>{
    if(!state.available||state.fatal||state.failed[role]){reject(new Error('neural voice unavailable'));return;}
    ensureWorker();
    if(!worker){reject(new Error('neural voice unavailable'));return;}
    const id=nextId++;
    pending.set(id,{resolve,reject});
    post({type:'synth',id,text,role});
  });
}

function roleParts(){
  const parts=[];
  for(const role of ['pilot','atc']){
    const name=ROLE_RU[role];
    if(state.ready[role])parts.push(name+' готов');
    else if(state.failed[role])parts.push(name+' — системный голос');
    else if(state.status[role]==='session')parts.push(name+' — запуск');
    else if(state.progress[role]>0)parts.push(name+' '+Math.round(state.progress[role]*100)+'%');
    else parts.push(name+' — загрузка');
  }
  return parts;
}

export function ttsStatusText(){
  if(!state.available||state.fatal||!state.started)return '';
  const p=state.ready.pilot,a=state.ready.atc;
  if(p&&a)return 'Голоса: нейроголоса (мужской и женский) загружены. V — запросить посадку.';
  if(state.failed.pilot&&state.failed.atc)return '';
  return 'Нейроголоса загружаются: '+roleParts().join(', ')+'. Пока звучит системный голос. V — запросить посадку.';
}

export function ttsBriefStatus(){
  if(!state.available||state.fatal||!state.started)return '';
  const p=state.ready.pilot,a=state.ready.atc;
  if(p&&a)return 'Голоса: нейроголоса Дмитрий и Ирина загружены.';
  if(state.failed.pilot&&state.failed.atc)return '';
  return 'Голоса: загрузка нейроголосов (один раз, ~126 МБ) — '+roleParts().join(', ')+'. Пока звучит системный голос, потом он сменится на естественный.';
}
