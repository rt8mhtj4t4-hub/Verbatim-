import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
test('production HTTP contract works without external AI',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'support-smoke-'));
 const port=31379,base='http://127.0.0.1:'+port;
 const child=spawn(process.execPath,[new URL('../server.mjs',import.meta.url).pathname],{env:{...process.env,PORT:String(port),OPENAI_API_KEY:'',GEMINI_API_KEY:'',SUPPORT_LIVE_SEARCH:'false',SUPPORT_PILOT_DATA_DIR:dir},stdio:'ignore'});
 try{
 let ready=false;for(let i=0;i<60;i++){try{ready=(await fetch(base+'/health')).ok;if(ready)break;}catch{}await delay(50);}assert.ok(ready,'server did not start');
 const catalog=await (await fetch(base+'/api/programs')).json();assert.equal(catalog.programs.length,56);assert.equal(catalog.complete,false);
 const sources=await (await fetch(base+'/api/sources')).json();assert.equal(sources.regionalAudit.profiles,91);
 const request=async(description,region,consent=true)=>fetch(base+'/api/recommend',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({description,region,consent})});
 const r=await request('ФОП, після обстрілу пошкоджено приміщення фотопослуг','Одеса');assert.equal(r.status,200);
 const d=await r.json();assert.equal(d.aiAvailable,false);assert.equal(d.liveSearchEnabled,false);assert.ok(d.pilot.items.some(x=>x.id==='city-damage'));assert.ok(d.pilot.items.some(x=>x.id==='oblast-assessment'));assert.ok(d.nationalBase.items.some(x=>x.id==='national-property-tax'));assert.ok(!d.nationalBase.items.some(x=>/production|eca-damage|rd4u/.test(x.id)));
 const agri=await (await request('Агропідприємство знищено. Місто Одеса, юридична особа','Одеська область')).json();
 assert.equal(agri.region,'Одеса, Одеська область');assert.ok(agri.pilot.items.some(x=>x.id==='city-damage'));assert.ok(agri.pilot.items.some(x=>x.id==='oblast-agri-odeshchyna'));
 assert.ok(agri.nationalBase.items.some(x=>x.id==='national-agri-crop-loss'));assert.ok(agri.nationalBase.items.some(x=>x.id==='national-downtime'));
 const outside=await (await request('Пошкоджено майно після обстрілу','Київ')).json();assert.equal(outside.mode,'odesa-pilot');assert.equal(outside.found,false);
 assert.equal((await request('Пошкоджено майно після обстрілу','Одеса',false)).status,400);
 const html=await (await fetch(base)).text();assert.match(html,/Пілот: Одеса та Одеська область/);
 }finally{if(child.exitCode===null){child.kill();await once(child,'exit');}await rm(dir,{recursive:true,force:true});}
});

test('AI-selected programs control actual HTTP result, including semantic matches',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'support-ai-smoke-'));
 const mock=join(dir,'mock.mjs');
 await writeFile(mock,"globalThis.fetch=async url=>String(url).includes('?pageSize')?Response.json({models:[{name:'models/gemini-3.1-flash-lite',supportedGenerationMethods:['generateContent']}]}):Response.json({candidates:[{content:{parts:[{text:JSON.stringify({analysis:'Потрібне резервне живлення.',ids:['national-energy-dec'],questions:[]})}]}}]});");
 const port=31380,base='http://127.0.0.1:'+port;
 const child=spawn(process.execPath,['--import',mock,new URL('../server.mjs',import.meta.url).pathname],{env:{...process.env,PORT:String(port),OPENAI_API_KEY:'',GEMINI_API_KEY:'synthetic-test-only',SUPPORT_LIVE_SEARCH:'false',SUPPORT_PILOT_DATA_DIR:dir},stdio:'ignore'});
 try{
 let ready=false;for(let i=0;i<60;i++){try{ready=(await fetch(base+'/health')).ok;if(ready)break;}catch{}await delay(50);}assert.ok(ready);
 const r=await fetch(base+'/api/recommend',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({description:'У магазині постійно немає світла.',region:'Одеса',consent:true})});assert.equal(r.status,200);
 const d=await r.json();assert.equal(d.aiAvailable,true);assert.equal(d.analysis,'Потрібне резервне живлення.');assert.deepEqual(d.nationalBase.items.map(p=>p.id),['national-energy-dec']);assert.equal(d.pilot.items.length,0);
 const agri=await (await fetch(base+'/api/recommend',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({description:'Агропідприємство знищено. Місто Одеса, юридична особа',region:'Одеська область',consent:true})})).json();
 assert.ok(agri.pilot.items.some(p=>p.id==='city-damage'));assert.ok(agri.nationalBase.items.some(p=>p.id==='national-agri-crop-loss'));assert.ok(agri.nationalBase.items.some(p=>p.id==='national-downtime'));
 }finally{if(child.exitCode===null){child.kill();await once(child,'exit');}await rm(dir,{recursive:true,force:true});}
});

test('live official search retains sourced conditional measures and respects source allowlist',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'support-live-smoke-'));
 const mock=join(dir,'mock.mjs');
 await writeFile(mock,`globalThis.fetch=async url=>{
  if(String(url).endsWith('/chat/completions'))return Response.json({choices:[{message:{content:JSON.stringify({analysis:'Потрібно уточнити умови.',ids:[],questions:[]})}}]});
  const text='CHECK | Умовна підтримка | Потрібно уточнити строк | джерело\\nCHECK | Стороння пропозиція | Невідомо | джерело';
  return Response.json({status:'completed',output:[{type:'web_search_call',status:'completed'},{content:[{type:'output_text',text,annotations:[{type:'url_citation',start_index:8,url:'https://dcz.gov.ua/employer/standby'},{type:'url_citation',start_index:text.indexOf('Стороння'),url:'https://unofficial.example/offer'}]}]}]});
 }`);
 const port=31381,base='http://127.0.0.1:'+port;
 const child=spawn(process.execPath,['--import',mock,new URL('../server.mjs',import.meta.url).pathname],{env:{...process.env,PORT:String(port),OPENAI_API_KEY:'synthetic-test-only',GEMINI_API_KEY:'',SUPPORT_LIVE_SEARCH:'true',SUPPORT_LIVE_SEARCH_DAILY_LIMIT:'2',SUPPORT_PILOT_DATA_DIR:dir},stdio:'ignore'});
 try{
 let ready=false;for(let i=0;i<60;i++){try{ready=(await fetch(base+'/health')).ok;if(ready)break;}catch{}await delay(50);}assert.ok(ready);
 const request=async(description)=>await (await fetch(base+'/api/recommend',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({description,region:'Одеська область',consent:true})})).json();
 const d=await request('Агропідприємство знищено. Місто Одеса, юридична особа');
 assert.equal(d.liveSearchEnabled,true);assert.equal(d.national.status,'found');assert.equal(d.national.items.length,0);assert.deepEqual(d.national.conditionalItems.map(p=>p.title),['Умовна підтримка']);assert.ok(d.pilot.items.some(p=>p.id==='city-damage'));
 const limited=await request('Агропідприємство має збитки та потребує допомоги');
 assert.equal(limited.national.status,'limited');assert.equal(limited.local.status,'limited');
 }finally{if(child.exitCode===null){child.kill();await once(child,'exit');}await rm(dir,{recursive:true,force:true});}
});
