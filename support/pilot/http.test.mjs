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
 const catalog=await (await fetch(base+'/api/programs')).json();assert.equal(catalog.programs.length,46);assert.equal(catalog.complete,false);
 const sources=await (await fetch(base+'/api/sources')).json();assert.equal(sources.regionalAudit.profiles,91);
 const request=async(description,region,consent=true)=>fetch(base+'/api/recommend',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({description,region,consent})});
 const r=await request('ФОП, після обстрілу пошкоджено приміщення фотопослуг','Одеса');assert.equal(r.status,200);
 const d=await r.json();assert.equal(d.aiAvailable,false);assert.equal(d.liveSearchEnabled,false);assert.ok(d.pilot.items.some(x=>x.id==='city-damage'));assert.ok(d.pilot.items.some(x=>x.id==='oblast-assessment'));assert.ok(d.nationalBase.items.some(x=>x.id==='national-property-tax'));assert.ok(!d.nationalBase.items.some(x=>/production|eca-damage|rd4u/.test(x.id)));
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
 }finally{if(child.exitCode===null){child.kill();await once(child,'exit');}await rm(dir,{recursive:true,force:true});}
});
