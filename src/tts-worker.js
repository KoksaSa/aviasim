/* Neural radio voices (Piper VITS, run locally in the browser with onnxruntime-web).
   The first time a voice is used its model (~63 MB) is downloaded from Hugging Face and cached
   in the browser Cache Storage, so later flights start from the local copy. */
const ORT_BASE='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/';
const PHONEMIZE='https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
const HF_BASE='https://huggingface.co/diffusionstudio/piper-voices/resolve/main/';
const VOICES={
  pilot:'ru/ru_RU/dmitri/medium/ru_RU-dmitri-medium.onnx',
  atc:'ru/ru_RU/irina/medium/ru_RU-irina-medium.onnx'
};
const CACHE_NAME='azura217-tts-v1';

let engineReady=false;
try{
  importScripts(ORT_BASE+'ort.min.js',PHONEMIZE+'.js');
  ort.env.wasm.wasmPaths=ORT_BASE;
  /* GitHub Pages is not cross-origin isolated, so WASM threads (SharedArrayBuffer) are unavailable. */
  ort.env.wasm.numThreads=1;
  engineReady=true;
  postMessage({type:'ready'});
}catch(e){
  postMessage({type:'fatal',error:String(e&&e.message||e)});
}

const models={};
const loading={};

/* Cache Storage is shared between flights and browser restarts; fall back to a plain fetch if it is blocked. */
async function fetchCached(url,role){
  let cache=null;
  try{cache=await caches.open(CACHE_NAME);}catch(e){}
  if(cache){
    try{
      const hit=await cache.match(url);
      if(hit){
        postMessage({type:'progress',role,loaded:1,total:1,cached:true});
        return await hit.arrayBuffer();
      }
    }catch(e){}
  }
  const res=await fetch(url);
  if(!res.ok)throw new Error('HTTP '+res.status);
  const total=+(res.headers.get('Content-Length')||0);
  if(!res.body){
    const ab=await res.arrayBuffer();
    if(cache){try{await cache.put(url,new Response(ab,{headers:{'Content-Type':'application/octet-stream'}}));}catch(e){}}
    return ab;
  }
  const reader=res.body.getReader();
  const chunks=[];
  let loaded=0,last=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    chunks.push(value);loaded+=value.length;
    if(loaded-last>1500000||loaded===total){
      last=loaded;
      postMessage({type:'progress',role,loaded,total:total||loaded,cached:false});
    }
  }
  const buf=new Uint8Array(loaded);
  let off=0;
  for(const c of chunks){buf.set(c,off);off+=c.length;}
  if(cache){
    try{await cache.put(url,new Response(buf,{headers:{'Content-Type':'application/octet-stream'}}));}catch(e){}
  }
  postMessage({type:'progress',role,loaded,total:total||loaded,cached:false});
  return buf.buffer;
}

function loadRole(role){
  if(models[role])return Promise.resolve(models[role]);
  if(loading[role])return loading[role];
  const base=HF_BASE+VOICES[role];
  const p=(async()=>{
    const jr=await fetch(base+'.json');
    if(!jr.ok)throw new Error('voice config HTTP '+jr.status);
    const json=await jr.json();
    const model=await fetchCached(base,role);
    postMessage({type:'status',role,text:'session'});
    const sess=await ort.InferenceSession.create(model,{executionProviders:['wasm']});
    models[role]={sess,json};
    postMessage({type:'loaded',role});
    return models[role];
  })();
  loading[role]=p;
  p.catch(err=>{
    loading[role]=null;
    postMessage({type:'failed',role,error:String(err&&err.message||err)});
  });
  return p;
}

function phonemize(text,lang){
  return new Promise((resolve,reject)=>{
    let ids=null;
    createPiperPhonemize({
      print:line=>{
        try{
          const j=JSON.parse(line);
          if(j&&j.phoneme_ids){ids=j.phoneme_ids;}
        }catch(e){}
      },
      printErr:line=>{
        if(/error|failed|unable/i.test(line))reject(new Error(line));
      },
      locateFile:f=>f.endsWith('.wasm')?PHONEMIZE+'.wasm':f.endsWith('.data')?PHONEMIZE+'.data':f
    }).then(mod=>{
      try{mod.callMain(['-l',lang,'--input',JSON.stringify([{text}]),'--espeak_data','/espeak-ng-data']);}catch(e){reject(e);return;}
      if(ids&&ids.length)resolve(ids);else reject(new Error('no phonemes'));
    }).catch(reject);
  });
}

function normalizePcm(data){
  let peak=0;
  for(let i=0;i<data.length;i++){const a=data[i]<0?-data[i]:data[i];if(a>peak)peak=a;}
  const gain=peak>1e-4?Math.min(.86/peak,4):1;
  const out=new Float32Array(data.length);
  for(let i=0;i<data.length;i++){
    const v=data[i]*gain;
    out[i]=v>1?1:v<-1?-1:v;
  }
  return out;
}

/* The pilot voice reads too fast at its native pace: stretch the phoneme durations for the pilot only. */
const PACE={pilot:1.22,atc:1};
async function synth(text,role){
  const {sess,json}=await loadRole(role);
  const ids=await phonemize(text,json.espeak.voice||'ru');
  const inf=json.inference||{};
  const feeds={
    input:new ort.Tensor('int64',ids,[1,ids.length]),
    input_lengths:new ort.Tensor('int64',[ids.length]),
    scales:new ort.Tensor('float32',[inf.noise_scale??.5,(inf.length_scale??1)*(PACE[role]||1),inf.noise_w??.333])
  };
  if(Object.keys(json.speaker_id_map||{}).length)feeds.sid=new ort.Tensor('int64',[0]);
  const out=await sess.run(feeds);
  const pcm=normalizePcm(out.output.data);
  return {pcm,sampleRate:json.audio.sample_rate||22050};
}

let preloading=false;
let chain=Promise.resolve();
function enqueue(task){
  const p=chain.then(task,task);
  chain=p.catch(()=>{});
  return p;
}

onmessage=e=>{
  const d=e.data||{};
  if(d.type==='preload'){
    if(!engineReady||preloading)return;
    preloading=true;
    /* Fetch and prepare both voices together so the waiting time is not doubled. */
    Promise.allSettled([loadRole('pilot'),loadRole('atc')]);
    return;
  }
  if(d.type==='synth'){
    const id=d.id;
    if(!engineReady){postMessage({type:'done',id,error:'engine not ready'});return;}
    enqueue(async()=>{
      const t0=performance.now();
      try{
        const {pcm,sampleRate}=await synth(String(d.text||''),d.role==='pilot'?'pilot':'atc');
        postMessage({type:'done',id,pcm,sampleRate,ms:Math.round(performance.now()-t0)},[pcm.buffer]);
      }catch(err){
        postMessage({type:'done',id,error:String(err&&err.message||err),ms:Math.round(performance.now()-t0)});
      }
    });
  }
};
