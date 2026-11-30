import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const exec=promisify(execFile);
export const EMBEDDING_MODEL='text-embedding-3-small';
export const EMBEDDING_DIM=768;
const root='https://api.openai.com/v1/';
let cached=null,downloadFailedUntil=0;
async function request(path,body,key,fetcher=fetch){
 if(!key)throw Error('OpenAI API key not configured');
 const headers={Authorization:'Bearer '+key};
 if(!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body)}
 const r=await fetcher(root+path,{method:'POST',headers,body,signal:AbortSignal.timeout(120000)});
 if(!r.ok){let details='';try{const data=await r.json();const code=data?.error?.code||data?.error?.type;if(typeof code==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(code))details=' ('+code+')'}catch{}throw Error('OpenAI '+path+' HTTP '+r.status+details)}
 return r.json();
}
export function timedRows(data,start,end){
 if(!Array.isArray(data?.segments))throw Error('OpenAI did not return timed segments');
 if(!data.segments.length&&String(data.text||'').trim())throw Error('OpenAI returned text without timestamps');
 const duration=end-start;
 if(!Number.isFinite(data.duration)||Math.abs(data.duration-duration)>2)throw Error('OpenAI audio duration mismatch');
 let last=-1;
 return data.segments.map(s=>{
  if(!Number.isFinite(s.start)||!Number.isFinite(s.end)||s.start<0||s.end<=s.start||s.start<last||s.end>duration+0.5||typeof s.text!=='string'||!s.text.trim())throw Error('Invalid OpenAI timestamps');
  last=s.start;
  return {start:start+s.start,end:Math.min(end,start+s.end),speaker:'Спикер не определён',text:s.text,uncertain:(s.avg_logprob??0)<-0.8||(s.no_speech_prob??0)>0.5,provider:'openai-whisper',verified:false};
 }).filter(s=>s.end>s.start);
}
export async function transcribeAudio(bytes,start,end,key,fetcher=fetch){
 const form=new FormData();
 form.append('file',new Blob([bytes],{type:'audio/wav'}),'clip.wav');
 form.append('model','whisper-1');form.append('response_format','verbose_json');
 form.append('timestamp_granularities[]','segment');form.append('temperature','0');
 return timedRows(await request('audio/transcriptions',form,key,fetcher),start,end);
}
async function audioFor(id,duration){
 if(!/^[\w-]{11}$/.test(id))throw Error('Invalid YouTube ID');
 if(cached?.id===id){if(duration&&Math.abs(cached.duration-duration)>3)throw Error('YouTube duration mismatch');return cached;}
 if(Date.now()<downloadFailedUntil)throw Error('YouTube download temporarily unavailable');
 if(cached){await rm(cached.dir,{recursive:true,force:true});cached=null}
 const dir=await mkdtemp(join(tmpdir(),'verbatim-audio-')),file=join(dir,'source.audio');
 try{
  await exec('yt-dlp',['--no-playlist','--no-progress','--no-warnings','--no-config','--js-runtimes','node','--socket-timeout','15','--retries','1','--fragment-retries','1','--max-filesize','350M','-f','bestaudio[abr<=128]/bestaudio','-o',file,'https://www.youtube.com/watch?v='+id],{timeout:180000,maxBuffer:1024*1024});
  const size=(await stat(file)).size;
  if(size<=0||size>350*1024*1024)throw Error('Invalid audio size');
  const {stdout}=await exec('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',file],{timeout:15000});
  const actual=Number(stdout.trim());
  if(!Number.isFinite(actual)||actual<=0||actual>43200||(duration&&Math.abs(actual-duration)>3))throw Error('YouTube duration mismatch');
  cached={id,dir,file,duration:actual};return cached;
 }catch(e){await rm(dir,{recursive:true,force:true});downloadFailedUntil=Date.now()+300000;throw Error('YouTube audio unavailable or duration mismatch: '+String(e.stderr||e.message).replace(/https?:\/\/\S+/g,'[url]').slice(-350))}
}
export async function downloadedDuration(id){const a=await audioFor(id,null);return Math.ceil(a.duration)}
export async function withAudioClip(source,start,end,callback){
 const uploaded=!!source.mediaPath;
 const a=uploaded?{dir:await mkdtemp(join(tmpdir(),'verbatim-file-')),file:source.mediaPath}:await audioFor(source.yt,source.duration);
 const clip=join(a.dir,'clip.wav');
 try{
  await exec('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file,pipe','-y','-ss',String(start),'-i',a.file,'-t',String(end-start),'-vn','-ac','1','-ar','16000','-c:a','pcm_s16le',clip],{timeout:45000,maxBuffer:1024*1024});
  const bytes=await readFile(clip);
  if(bytes.length<44||bytes.length>12*1024*1024)throw Error('Invalid audio clip');
  return await callback(clip,bytes);
 }finally{if(uploaded)await rm(a.dir,{recursive:true,force:true});else await rm(clip,{force:true})}
}
export async function transcribeYouTube(source,start,end,key){return withAudioClip(source,start,end,(_clip,bytes)=>transcribeAudio(bytes,start,end,key))}
export async function embedOpenAI(input,key,fetcher=fetch){
 const j=await request('embeddings',{model:EMBEDDING_MODEL,input,dimensions:EMBEDDING_DIM},key,fetcher);
 if(!Array.isArray(j.data)||j.data.length!==input.length)throw Error('Incomplete OpenAI index');
 const sorted=[...j.data].sort((a,b)=>a.index-b.index);
 if(sorted.some((x,i)=>x.index!==i||!Array.isArray(x.embedding)||x.embedding.length!==EMBEDDING_DIM||x.embedding.some(v=>!Number.isFinite(v))))throw Error('Invalid OpenAI index');
 return sorted.map(x=>x.embedding);
}
export async function primaryOrFallback(primary,fallback,onError=()=>{}){
 try{return await primary()}catch(e){onError(e);return fallback()}
}
