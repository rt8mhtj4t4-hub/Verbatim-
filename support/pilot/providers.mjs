const BASE='https://generativelanguage.googleapis.com/v1beta';
const preferred=/^gemini-(?:(?:[2-9](?:\.\d+)?)-flash(?:-lite)?(?:-\d{3})?|flash(?:-lite)?-latest)$/;
export function chooseGeminiModels(models,configured){
 const names=models.filter(m=>m.supportedGenerationMethods?.includes('generateContent')).map(m=>m.name.replace(/^models\//,'')).filter(n=>preferred.test(n));
 const ordered=names.sort((a,b)=>Number(b.includes('lite'))-Number(a.includes('lite'))||b.localeCompare(a,undefined,{numeric:true}));
 const cfg=configured?.replace(/^models\//,'');
 return [...new Set([names.includes(cfg)?cfg:null,...ordered].filter(Boolean))].slice(0,5);
}
export async function providerError(provider,r){
 let raw;try{raw=await r.json()}catch{}
 const e=raw?.error||{},rawCode=[e.code,e.status,e.type].find(x=>typeof x==='string')||'';
 const code=typeof rawCode==='string'&&/^[a-zA-Z0-9_.-]{1,80}$/.test(rawCode)?rawCode:'';
 const err=new Error(provider+' HTTP '+r.status+(code?' '+code:''));
 err.status=r.status;err.code=code;return err;
}
export function createProviderGuard(now=Date.now){
 const blocked=new Map();
 return {available:name=>(blocked.get(name)||0)<=now(),success:name=>blocked.delete(name),failure(name,e){
 const delay=['credit_balance_exhausted','insufficient_quota','billing_hard_limit_reached'].includes(e.code)?86400000:[401,403].includes(e.status)?3600000:e.status===429?600000:e.status===404?300000:30000;
 blocked.set(name,now()+delay);
 }};
}
let cache={key:null,time:0,models:[],bad:new Set(),lastGood:null};
export async function geminiGenerate({key,configured,instruction,data,fetcher=fetch}){
 const headers={'x-goog-api-key':key,'Content-Type':'application/json'};
 if(cache.key!==key||Date.now()-cache.time>=300000){
  const list=await fetcher(BASE+'/models?pageSize=100',{headers,signal:AbortSignal.timeout(8000)});
  if(!list.ok)throw await providerError('Gemini models',list);
  const models=chooseGeminiModels((await list.json()).models||[],configured);
  cache={key,time:Date.now(),models,bad:new Set(),lastGood:cache.key===key&&models.includes(cache.lastGood)?cache.lastGood:null};
 }
 const models=[...new Set([cache.lastGood,...cache.models].filter(Boolean))].filter(m=>!cache.bad.has(m));
 if(!models.length){cache.time=0;throw Object.assign(Error('Gemini: no available stable flash model'),{status:404});}
 let last;
 for(const model of models.slice(0,3)){
  const r=await fetcher(BASE+'/models/'+encodeURIComponent(model)+':generateContent',{method:'POST',headers,body:JSON.stringify({systemInstruction:{parts:[{text:instruction}]},contents:[{role:'user',parts:[{text:data}]}],generationConfig:{responseMimeType:'application/json',maxOutputTokens:3000}}),signal:AbortSignal.timeout(15000)});
  if(!r.ok){last=await providerError('Gemini',r);if(r.status===404){cache.bad.add(model);continue;}throw last;}
  const value=JSON.parse((await r.json()).candidates?.[0]?.content?.parts?.filter(x=>!x.thought).map(x=>x.text||'').join('')||'');
  cache.lastGood=model;return value;
 }
 cache.time=0;throw last||Error('Gemini unavailable');
}
