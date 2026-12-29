// Project checks. Run from the project folder: node tools/check.mjs
import {readFileSync,readdirSync,copyFileSync,mkdtempSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const src={},problems=[],fail=m=>problems.push(m);
for(const f of readdirSync('src').filter(f=>f.endsWith('.js')))src[f]=readFileSync(join('src',f),'utf8');
const html=readFileSync('index.html','utf8'),all=Object.values(src).join('\n');
const code=t=>t.replace(/`(?:[^`\\]|\\.)*`/g,'``').replace(/\/\*[\s\S]*?\*\//g,'').replace(/(^|[^:])\/\/.*$/gm,'$1');

// 1. syntax
const tmp=mkdtempSync(join(tmpdir(),'chk'));
for(const f in src){const to=join(tmp,f.replace('.js','.mjs'));copyFileSync(join('src',f),to);
try{execFileSync(process.execPath,['--check',to],{stdio:'pipe'});}catch(e){fail('синтаксис: '+f+' '+String(e.stderr).split('\n')[4]);}}

// 2. every named import exists
const exportsOf=t=>{const n=new Set();
for(const m of t.matchAll(/export\s*\{([^}]*)\}/g))m[1].split(',').forEach(x=>n.add(x.trim().split(' as ').pop()));
for(const m of t.matchAll(/export\s+(?:async\s+)?(?:function|class)\s+([\w$]+)/g))n.add(m[1]);
for(const m of t.matchAll(/export\s+(?:const|let|var)\s+([^;\n]+)/g))for(const x of m[1].matchAll(/(?:^|,)\s*([A-Za-z_$][\w$]*)\s*(?==|,|$)/g))n.add(x[1]);
return n;};
for(const f in src)for(const m of code(src[f]).matchAll(/import\s*\{([^}]*)\}\s*from\s*'\.\/([\w-]+\.js)'/g))
for(const x of m[1].split(',').map(s=>s.trim().split(' as ')[0]).filter(Boolean))
if(!src[m[2]]||!exportsOf(src[m[2]]).has(x))fail(f+': нет экспорта '+x+' в '+m[2]);

// 3. names from state.js and config.js used without an import
for(const lib of ['state.js','config.js'])for(const name of exportsOf(src[lib]))if(name.length>1||name==='S')
for(const f in src){if(f===lib)continue;const t=code(src[f]).replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g,"''");
const used=new RegExp('(?<![\\w$.])'+name.replace('$','\\$')+'(?![\\w$])\\s*[.(\\[]').test(t);
const known=new RegExp('(import\\s*\\{[^}]*(?<![\\w$])'+name.replace('$','\\$')+'(?![\\w$]))|((const|let|var|function)\\s+'+name.replace('$','\\$')+'(?![\\w$]))').test(t);
if(used&&!known)fail(f+': '+name+' используется без импорта');}

// 4. element ids used by the code exist in the page or are created by the code
for(const m of code(all).matchAll(/(?:\$|getElementById)\(\s*'([\w-]+)'\s*\)/g)){const id=m[1];
if(!html.includes('id="'+id+'"')&&!new RegExp("\\.id\\s*=\\s*'"+id+"'|id=\"?"+id+"\\b").test(all))fail('нет элемента #'+id);}

// 5. the airport file is in place
if(!existsSync('assets/kmwh.geojson'))fail('нет assets/kmwh.geojson');

// 6. behaviour that must not silently break
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const fnSrc=(src['flight.js'].match(/function thrustN\(t\)\{[\s\S]*?\}\r?\n/)||[])[0];
if(!fnSrc)fail('не найдена thrustN в flight.js');else{
const thrust=(diff,x)=>new Function('S','clamp','airDensity','RHO','x',fnSrc+';return thrustN(x);')({diff,fuel:100,pos:{y:0}},clamp,()=>1.225,1.225,x);
const W=22000*9.81,drag=(v,cd0)=>{const q=.5*1.19*v*v,cl=W/(q*62);return q*62*(cd0+.05*cl*cl);};
const climb=(T,v,cd0)=>(T-drag(v,cd0))/W*v*197;
if(climb(thrust('real',1)/2,72,.044)<200)fail('реализм: на одном двигателе после взлёта нет набора');
if(climb(thrust('real',1),82,.044)>5000)fail('реализм: набор как у истребителя');
if(thrust('real',.35)<13000)fail('реализм: тяги на глиссаде не хватает');
if(!(thrust('arcade',1)>thrust('real',1)*2))fail('аркада должна остаться мощнее');}
const has=(f,s,why)=>{if(!src[f].includes(s))fail(f+': '+why);};
has('instruments.js','clamp(gsErr*2.2','планка глиссады должна идти вниз, когда самолёт выше');
has('instruments.js','cx-clamp(','ромб курса должен идти влево, когда самолёт правее оси');
has('hud.js','f.rotation.x=fd','закрылки должны отклоняться вниз');

// 7. the deploy script takes the files the game loads at run time
const build=readFileSync('build.ps1','utf8');
for(const f of ['assets','controller.html','controller.js'])if(existsSync(f)&&!build.includes("'"+f+"'"))fail('build.ps1 не копирует '+f);

const uniq=[...new Set(problems)];
console.log(uniq.length?uniq.join('\n')+'\nПроблем: '+uniq.length:'Всё в порядке');
process.exit(uniq.length?1:0);
