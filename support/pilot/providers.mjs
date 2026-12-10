const BASE='https://generativelanguage.googleapis.com/v1beta';
const preferred=/^gemini-(?:[3-9](?:\.\d+)?|2\.5)-flash(?:-lite)?$/;
export function chooseGeminiModels(models,configured){
 const names=models.filter(m=>m.supportedGenerationMethods?.includes('generateContent')).map(m=>m.name.replace(/^models\//,'')).filter(n=>preferred.test(n));
 const ordered=names.sort((a,b)=>Number(b.includes('lite'))-Number(a.includes('lite'))||b.localeCompare(a,undefined,{numeric:true}));
 return [...new Set([configured,...ordered].filter(Boolean))].slice(0,3);
}
export async function providerError(provider,r){
 let raw;try{raw=await r.json()}catch{}
 const e=raw?.error||{},rawCode=[e.code,e.status,e.type].find(x=>typeof x==='string')||'';
 const code=typeof rawCode==='string'&&/^[a-zA-Z0-9_.-]{1,80}$/.test(rawCode)?rawCode:'';
 const err=new Error(provider+' HTTP '+r.status+(code?' '+code:''));
 err.status=r.status;err.code=code;return err;
}
let cache={key:null,time:0,models:[]};
export async function geminiGenerate({key,configured,instruction,data,fetcher=fetch}){
 const headers={'x-goog-api-key':key,'Content-Type':'application/json'};
 let models;
 if(cache.key===key&&Date.now()-cache.time<3600000)models=cache.models;
 else{
  const list=await fetcher(BASE+'/models?pageSize=100',{headers,signal:AbortSignal.timeout(8000)});
  if(!list.ok)throw await providerError('Gemini models',list);
  models=chooseGeminiModels((await list.json()).models||[],configured);
  cache={key,time:Date.now(),models};
 }
 if(!models.length)throw Error('Gemini: no supported stable flash model found');
 let last;
 for(const model of models){
  const r=await fetcher(BASE+'/models/'+encodeURIComponent(model)+':generateContent',{method:'POST',headers,body:JSON.stringify({systemInstruction:{parts:[{text:instruction}]},contents:[{role:'user',parts:[{text:data}]}],generationConfig:{responseMimeType:'application/json',maxOutputTokens:3000}}),signal:AbortSignal.timeout(15000)});
  if(!r.ok){last=await providerError('Gemini',r);if([404,429,503].includes(r.status))continue;throw last;}
  return JSON.parse((await r.json()).candidates?.[0]?.content?.parts?.filter(x=>!x.thought).map(x=>x.text||'').join('')||'');
 }
 throw last||Error('Gemini unavailable');
}
