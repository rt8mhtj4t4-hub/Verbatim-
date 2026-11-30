import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {withAudioClip} from './openai.mjs';
const exec=promisify(execFile);
export const FREE_MODEL='local-terms-v1';
const groups=[['дснс','гсчс','державна служба україни з надзвичайних ситуацій','служба з надзвичайних ситуацій','государственная служба по чрезвычайным ситуациям'],['рятувальники','рятувальник','спасатели','спасатель'],['пожежа','пожежі','пожар','пожары'],['відшкодування','компенсація','возмещение','компенсация'],['збитки','шкода','ущерб']];
export function terms(s){const text=s.toLowerCase().normalize('NFKC');const words=text.match(/[\p{L}\p{N}]+/gu)||[];const tokens=new Set(words.filter(w=>w.length>=3));for(const [i,g] of groups.entries())if(g.some(w=>text.includes(w)))tokens.add('alias'+i);return [...tokens]}
export function freeVector(s){const v=Array(768).fill(0);for(const w of terms(s)){let h=2166136261;for(const c of w)h=Math.imul(h^c.codePointAt(0),16777619);v[(h>>>0)%v.length]+=1;}return v}
export function captionRows(j,duration,provider='youtube-captions'){
 const rows=[];let last='';
 for(const e of j.events||[]){
  const start=Number(e.tStartMs)/1000,end=Math.min(duration,start+Number(e.dDurationMs)/1000);
  const text=(e.segs||[]).map(s=>s.utf8||'').join('').replace(/\s+/g,' ').trim();
  if(!text||text===last||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||start>=duration||e.aAppend)continue;
  last=text;rows.push({start,end,text,speaker:'Спикер не определён',uncertain:true,provider,verified:false});
 }
 return rows.sort((a,b)=>a.start-b.start);
}
let captionCache=null;
export async function getCaptions(s){
 if(captionCache?.id===s.yt)return captionCache.rows;
 if(!/^[\w-]{11}$/.test(s.yt))throw Error('Invalid YouTube ID');
 const dir=await mkdtemp(join(tmpdir(),'verbatim-subs-'));
 try{
  await exec('yt-dlp',['--no-playlist','--no-config','--js-runtimes','node','--socket-timeout','12','--retries','1','--skip-download','--write-subs','--write-auto-subs','--sub-langs','uk,ru,uk-orig,ru-orig','--sub-format','json3','-o',join(dir,'source'),'https://www.youtube.com/watch?v='+s.yt],{timeout:90000,maxBuffer:1024*1024});
  let best=[];
  for(const name of (await readdir(dir)).filter(x=>x.endsWith('.json3'))){
   const rows=captionRows(JSON.parse(await readFile(join(dir,name),'utf8')),s.duration);
   if(rows.length>best.length)best=rows;
  }
  // Do not claim full coverage from sparse subtitles.
  if(!best.length||best[0].start>30||best.at(-1).end<s.duration-30||best.some((r,i)=>i>0&&r.start-best[i-1].end>120))best=[];
  captionCache={id:s.yt,rows:best};return best;
 }catch(e){console.log('VERBATIM_CAPTIONS_UNAVAILABLE '+String(e.message).split('\n')[0].slice(0,120));captionCache={id:s.yt,rows:[]};return []}
 finally{await rm(dir,{recursive:true,force:true})}
}
export function whisperRows(j,start,end){
 if(!Array.isArray(j.transcription))throw Error('Invalid local transcript');
 const rows=[];
 for(const x of j.transcription){
  const a=Number(x.offsets?.from)/1000,b=Number(x.offsets?.to)/1000,text=String(x.text||'').trim();
  if(!text)continue;
  if(!Number.isFinite(a)||!Number.isFinite(b)||a<0||b<=a||b>end-start+1)throw Error('Invalid local timestamp');
  rows.push({start:start+a,end:Math.min(end,start+b),text,speaker:'Спикер не определён',uncertain:true,verified:false,provider:'whisper.cpp-tiny'});
 }
 return rows.filter(r=>r.end>r.start);
}
export async function localTranscribe(s,start,end){
 return withAudioClip(s,start,end,async clip=>{
  const out=clip+'.local';
  try{
   await exec('/opt/whisper/whisper-cli',['-m','/opt/whisper/ggml-tiny-q5_1.bin','-f',clip,'-l','auto','-t','1','-bs','1','-bo','1','-oj','-of',out,'-nt'],{timeout:240000,maxBuffer:2*1024*1024});
   const rows=whisperRows(JSON.parse(await readFile(out+'.json','utf8')),start,end);
   console.log('VERBATIM_LOCAL_OK '+start+'-'+end+' rows='+rows.length);return rows;
  }finally{await rm(out+'.json',{force:true})}
 });
}
