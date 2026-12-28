/* Pilot name, so that several people can share one computer. */
const KEY='azura217_pilot';
export function pilotName(){try{return localStorage.getItem(KEY)||'Пилот';}catch(e){return 'Пилот';}}
function save(v){const n=v.replace(/[<>&"'•;,]/g,'').replace(/^[=+\-@\s]+/,'').trim().slice(0,18);
try{localStorage.setItem(KEY,n||'Пилот');}catch(e){}}

const inputs=[];
function field(anchor,event){if(!anchor)return;
const l=document.createElement('label');l.className='pilotField';l.textContent='Пилот: ';
const i=document.createElement('input');i.maxLength=18;i.value=pilotName();l.appendChild(i);anchor.before(l);inputs.push(i);
/* typing must not fly the aircraft or restart the flight */
for(const t of ['keydown','keyup','keypress'])i.addEventListener(t,e=>e.stopPropagation());
i.addEventListener('change',()=>{save(i.value);inputs.forEach(x=>x.value=pilotName());document.dispatchEvent(new CustomEvent(event));});}
field(document.getElementById('weatherBrief')?.previousElementSibling,'pilotchange');
field(document.getElementById('lbWrap'),'pilotrename');
