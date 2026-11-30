import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {createHash,timingSafeEqual} from 'node:crypto';
import {youtubeId,normalize} from './public/core.mjs';
const files={'/':['index.html','text/html; charset=utf-8'],'/app.mjs':['app.mjs','text/javascript; charset=utf-8'],'/core.mjs':['core.mjs','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/manifest.webmanifest':['manifest.webmanifest','application/manifest+json'],'/icon.svg':['icon.svg','image/svg+xml']};
const key=process.env.GEMINI_API_KEY||'',secret=process.env.VERBATIM_ACCESS_TOKEN||'',root='https://generativelanguage.googleapis.com/v1beta/';
const hash=x=>createHash('sha256').update(String(x)).digest();
const same=(a,b)=>timingSafeEqual(hash(a),hash(b));
const cookie=hash('verbatim-session:'+secret).toString('hex');
const authorized=req=>secret.length>=32&&(req.headers.cookie||'').split(';').some(x=>x.trim().startsWith('__Host-verbatim=')&&same(x.trim().slice('__Host-verbatim='.length),cookie));
const json=(res,status,body,headers={})=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8',...headers});res.end(JSON.stringify(body))};
const error=(res,status,message)=>json(res,status,{error:{message}});
async function body(req,limit=21*1024*1024){let n=0,parts=[];for await(const chunk of req){n+=chunk.length;if(n>limit)throw Error('Запрос слишком большой');parts.push(chunk)}return JSON.parse(Buffer.concat(parts).toString('utf8'))}
const counts={day:'',total:0,interactions:0};let active=false;
function validClip(p){if(!p)return true;const a=/^(\d+)s$/.exec(p.start_offset||''),b=/^(\d+)s$/.exec(p.end_offset||'');return p.type==='static'&&a&&b&&Number(b[1])>Number(a[1])&&Number(b[1])-Number(a[1])<=180&&Number(b[1])<=43200&&p.fps===0.5;}
function quota(interaction){const d=new Date().toISOString().slice(0,10);if(counts.day!==d){counts.day=d;counts.total=0;counts.interactions=0}if(counts.total>=100||(interaction&&counts.interactions>=8))return false;counts.total++;if(interaction)counts.interactions++;return true}
async function gemini(path,data){
 const models=path==='interactions'?[data.model,'gemini-3.5-flash-lite','gemini-4-hydrogen']:[null];
 let result;
 for(const model of models){
  const r=await fetch(root+path,{method:'POST',headers:{'x-goog-api-key':key,'Content-Type':'application/json'},body:JSON.stringify(model?{...data,model}:data),signal:AbortSignal.timeout(500000)});
  const j=await r.json();result={status:r.status,data:j};
  if(![404,500,502,503,504].includes(r.status))return result;
  if(model)console.log('Gemini model '+model+' HTTP '+r.status+'; trying fallback if available');
 }
 if(path==='interactions'&&[404,500,502,503,504].includes(result.status)){
  const parts=data.input.map(x=>x.type==='text'?{text:x.text}:x.uri?{fileData:{fileUri:x.uri},...(x.processing?.end_offset?{videoMetadata:{startOffset:x.processing.start_offset,endOffset:x.processing.end_offset}}:{})}:{inlineData:{mimeType:x.mime_type,data:x.data}});
  for(const model of ['gemini-3.5-flash-lite','gemini-4-hydrogen']){
   const r=await fetch(root+'models/'+model+':generateContent',{method:'POST',headers:{'x-goog-api-key':key,'Content-Type':'application/json'},body:JSON.stringify({contents:[{role:'user',parts}],generationConfig:{maxOutputTokens:data.generation_config?.max_output_tokens||16384,responseMimeType:'application/json'}}),signal:AbortSignal.timeout(500000)});
   const j=await r.json();
   if(r.ok){const raw=j.candidates?.[0]?.content?.parts?.filter(x=>!x.thought).map(x=>x.text||'').join('')||'';return {status:200,data:{status:'completed',output_text:raw}}}
   result={status:r.status,data:j};console.log('Gemini generateContent '+model+' HTTP '+r.status+' '+String(j.error?.message||'').replace(/AIza[\w-]{20,}/g,'[redacted]').slice(0,200));
   if(![404,500,502,503,504].includes(r.status))break;
  }
 }
 return result;
}
let trial=null;
const trialId=process.env.VERBATIM_TEST_VIDEO||'';
async function testVideo(){if(!key||!/^[\w-]{11}$/.test(trialId))return;
trial={id:trialId,status:'processing'};
try{
 const prompt='Transcribe audible speech verbatim in its original language, no invented content. Use start/end absolute seconds, label speakers consistently, mark unclear words. Return only JSON {"complete":false,"segments":[{"start":0,"end":2,"speaker":"Speaker 1","text":"speech","uncertain":false}]}. Transcribe the requested clip at absolute times 300 through 360 seconds of the original recording. If no audible speech return an empty segments array.';
 const result=await gemini('interactions',{model:'gemini-3.8-flash',store:false,input:[{type:'text',text:prompt},{type:'video',uri:'https://www.youtube.com/watch?v='+trialId,processing:{type:'static',start_offset:'300s',end_offset:'360s',fps:0.5}}],generation_config:{max_output_tokens:4096}});
 if(result.status!==200)throw Error('Gemini HTTP '+result.status+': '+String(result.data?.error?.message||'').replace(/AIza[\w-]{20,}/g,'[redacted]').slice(0,350));
 const j=result.data;const raw=j.output_text||j.steps?.filter(t=>t.type==='model_output').flatMap(t=>t.content||[]).filter(t=>t.type==='text').map(t=>t.text).join('')||'';
 const parsed=JSON.parse(raw.replace(/^\s*\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}\s*$/,''));
 const segments=normalize(parsed);if(segments.every(s=>s.start>=0&&s.end<=62)){for(const s of segments){s.start+=300;s.end+=300}}if(segments.some(s=>s.start<298||s.end>362))throw Error('Google returned timestamps outside requested test interval');
 trial={id:trialId,status:'partial',segments};
 console.log('VERBATIM_TEST_OK segments='+segments.length+' end='+segments.at(-1).end);
}catch(e){trial={id:trialId,status:'error',message:String(e.message).slice(0,500)};console.log('VERBATIM_TEST_ERROR '+trial.message)}
}
let loginWindow=0,loginCount=0;
const server=createServer(async(req,res)=>{
res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");res.setHeader('Cache-Control','no-store');
const u=new URL(req.url,'http://localhost');
try{
if(u.pathname==='/health'&&req.method==='GET')return json(res,200,{service:'verbatim',status:'ok'});
if(u.pathname==='/api/session'&&req.method==='GET')return json(res,200,{authorized:authorized(req),configured:!!key});
if(req.method==='POST'){
 if(req.headers.origin&&req.headers.origin!=='https://'+req.headers.host)return error(res,403,'Недопустимый источник');
 if(u.pathname==='/api/login'){
  if(Date.now()-loginWindow>60000){loginWindow=Date.now();loginCount=0}if(++loginCount>20)return error(res,429,'Слишком много попыток');
  const b=await body(req,4096);if(secret.length<32||!same(b.token||'',secret))return error(res,401,'Неверный код доступа');
  return json(res,200,{authorized:true,configured:!!key},{'Set-Cookie':'__Host-verbatim='+cookie+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000'});
 }
 if(u.pathname!=='/api/ai')return error(res,404,'Not found');
 if(!authorized(req))return error(res,401,'Откройте личную ссылку Verbatim');
 if(!key)return error(res,503,'Gemini не настроен на сервере');
 const b=await body(req);const interaction=b.path==='interactions';const embedding=b.path==='models/gemini-embedding-001:batchEmbedContents';
 if(!interaction&&!embedding)return error(res,400,'Недопустимая операция');
 const d=b.body;
 if(interaction){
  if(!d||d.model!=='gemini-3.8-flash'||d.store!==false||!Array.isArray(d.input)||d.input.length>2||d.input.length<1)return error(res,400,'Недопустимый запрос');
  for(const part of d.input){
   if(part.type==='text'){if(typeof part.text!=='string'||part.text.length>100000)return error(res,400,'Слишком длинный текст')}
   else if(['video','audio'].includes(part.type)){
    if(part.uri){const id=youtubeId(part.uri);if(!id||part.uri!=='https://www.youtube.com/watch?v='+id||part.type!=='video'||!validClip(part.processing))return error(res,400,'Недопустимая ссылка или диапазон')}
    else if(typeof part.data!=='string'||part.data.length>20971520||!String(part.mime_type).startsWith(part.type+'/'))return error(res,400,'Недопустимый файл');
   }else return error(res,400,'Недопустимый тип данных');
  }
  if(active)return error(res,429,'Уже выполняется запрос распознавания или ответа');
 }else if(!Array.isArray(d?.requests)||d.requests.length>20||d.requests.some(x=>x.model!=='models/gemini-embedding-001'||!Array.isArray(x.content?.parts)||x.content.parts.length!==1||typeof x.content.parts[0].text!=='string'||x.content.parts[0].text.length>4000))return error(res,400,'Недопустимый индекс');
 if(!quota(interaction))return error(res,429,'Дневной лимит Verbatim исчерпан');
 if(interaction)active=true;
 try{const result=await gemini(b.path,interaction?{model:d.model,store:false,input:d.input.map(x=>x.type==='text'?{type:'text',text:x.text}:x.uri?{type:'video',uri:x.uri,...(x.processing?{processing:{type:'static',start_offset:x.processing.start_offset,end_offset:x.processing.end_offset,fps:0.5}}:{})}:{type:x.type,mime_type:x.mime_type,data:x.data}),generation_config:{max_output_tokens:16384}}:d);return json(res,result.status,result.data)}finally{if(interaction)active=false}
}
if(req.method!=='GET')return error(res,405,'Method not allowed');
if(u.pathname==='/api/trial'){if(!authorized(req))return error(res,401,'Вход необходим');return json(res,200,{trial})}
if(u.pathname==='/api/title'){const id=u.searchParams.get('id');if(!/^[\w-]{11}$/.test(id||''))return error(res,400,'Invalid ID');let title=null;try{const r=await fetch('https://www.youtube.com/oembed?format=json&url='+encodeURIComponent('https://www.youtube.com/watch?v='+id),{redirect:'error',signal:AbortSignal.timeout(6000)});if(r.ok){const j=await r.json();title=typeof j.title==='string'?j.title.slice(0,500):null}}catch{}return json(res,200,{title})}
const f=files[u.pathname];if(!f)return error(res,404,'Not found');res.writeHead(200,{'Content-Type':f[1]});res.end(readFileSync(new URL('./public/'+f[0],import.meta.url)));
}catch(e){if(!res.headersSent)error(res,500,String(e.message||'Ошибка').replace(/AIza[\w-]{20,}/g,'[redacted]').slice(0,400));else res.end()}
});
server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>{if(trialId){active=true;testVideo().finally(()=>{active=false})}});
