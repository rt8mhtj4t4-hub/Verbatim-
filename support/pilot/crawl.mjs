import {readFile,writeFile,mkdir,rename,mkdtemp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {links,approvedHost,saveRegistry} from './registry.mjs';
const exec=promisify(execFile);
const relevant=/підтрим|підприєм|бізнес|грант|компенсац|відшкодуван|економіч|економік|розпоряджен|рішення|програм|відновлен|фінансов|конкурс|документ|норматив|pidtrym|biznes|grant|program|econom|ekonom|rishenn|rozpor|compens/i;
const business=/підприєм|бізнес|господарююч|господарювання|мікропідприєм/i;
const measure=/грант|компенсац|відшкодуван|фінансов.{0,24}допомог|пільгов.{0,16}кредит|підтримк|фінансуван/i;
const docType=u=>/\.(pdf|docx|doc)$/i.exec(new URL(u).pathname)?.[1].toLowerCase();
const hash=b=>createHash('sha256').update(b).digest('hex');
function canonical(url){const u=new URL(url);u.hash='';return u.href;}
function plain(html){return html.replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<\/(?:p|div|li|tr|h[1-6])>/gi,'\n').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/[ \t]+/g,' ').replace(/\n\s*\n/g,'\n').trim();}
export function chooseLinks(html,url,hosts){
 return links(html,url).filter(x=>hosts.has(new URL(x.url).hostname)&&approvedHost(x.url)&&!/\.(?:jpg|png|jpeg|gif|mp4|zip|rar|svg|css|js|xlsx?)$/i.test(new URL(x.url).pathname)&& (docType(x.url)||relevant.test(x.label+' '+x.url)));
}
async function download(url,hosts){
 let target=url;
 for(let redirects=0;redirects<=3;redirects++){
  if(!approvedHost(target)||!hosts.has(new URL(target).hostname))throw Error('unapproved redirect or host');
  const r=await fetch(target,{redirect:'manual',signal:AbortSignal.timeout(18000),headers:{'User-Agent':'DE-JURE-Support/1.0 public document indexing'}});
  if(r.status>=300&&r.status<400){const loc=r.headers.get('location');await r.body?.cancel();if(!loc)throw Error('redirect missing location');target=new URL(loc,target).href;continue;}
  if(!r.ok)throw Error('HTTP '+r.status);
  const reader=r.body.getReader();const chunks=[];let n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>12000000)throw Error('document exceeds 12 MB');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
  return {url:target,buffer:Buffer.concat(chunks),type:r.headers.get('content-type')||''};
 }
 throw Error('redirect limit');
}
async function extract(downloaded){
 const {url,buffer,type}=downloaded,ext=docType(url)||(type.includes('application/pdf')?'pdf':type.includes('wordprocessingml')?'docx':type.includes('msword')?'doc':null);
 if(!ext){if(!/html|text\//i.test(type))throw Error('unsupported media '+type);return {kind:'html',text:plain(buffer.toString('utf8')),html:buffer.toString('utf8')};}
 const dir=await mkdtemp(join(tmpdir(),'dj-support-'));try{
 const file=join(dir,'document.'+ext);await writeFile(file,buffer);
 let result;
 if(ext==='pdf')result=await exec('pdftotext',['-layout',file,'-'],{timeout:25000,maxBuffer:4000000});
 else if(ext==='docx'){result=await exec('unzip',['-p',file,'word/document.xml'],{timeout:15000,maxBuffer:4000000});result.stdout=result.stdout.replace(/<\/w:p>/g,'\n').replace(/<[^>]+>/g,'');}
 else result=await exec('antiword',[file],{timeout:15000,maxBuffer:4000000});
 const text=result.stdout.trim();if(text.length<100)throw Error('empty text; OCR or manual review required');
 return {kind:ext,text};
 }finally{await rm(dir,{recursive:true,force:true});}
}
export async function crawl(registry,output,{maxPerSource=15,concurrency=1,downloadPage=download,extractPage=extract}={}){
 const sources=[...registry.sources,...registry.communities.filter(x=>x.state==='discovered').map(x=>({id:'community-'+x.id,name:x.name,scope:'community',communityId:x.id,url:x.officialSite}))];
 const state={generatedAt:new Date().toISOString(),sources:[],documents:[]};
 await mkdir(join(output,'documents'),{recursive:true});
 const scanSource=async source=>{
  const starts=[source.url,...(source.entrypoints||[])].filter(approvedHost);
  const hosts=new Set(starts.flatMap(u=>{const h=new URL(u).hostname;return [h,h.startsWith('www.')?h.slice(4):'www.'+h]}));
  const queue=starts.map(url=>({url,depth:0,label:source.name,priority:100})),seen=new Set(),errors=[];
  let attempted=0,read=0,matched=0;
  while(queue.length&&attempted<maxPerSource){
   queue.sort((a,b)=>(b.priority||0)-(a.priority||0));const item=queue.shift(),url=canonical(item.url);if(seen.has(url))continue;seen.add(url);attempted++;
   try{
    const d=await downloadPage(url,hosts),x=await extractPage(d);read++;
    if(business.test(x.text)&&measure.test(x.text)){
     const id=hash(Buffer.from(source.id+'\n'+d.url)),checksum=hash(d.buffer);
     const doc={id,checksum,url:d.url,source:source.name,sourceId:source.id,scope:source.scope,communityId:source.communityId||null,title:item.label,kind:x.kind,status:'unreviewed-evidence',fetchedAt:new Date().toISOString(),text:x.text.slice(0,1500000)};
     const target=join(output,'documents',id+'.json');await writeFile(target+'.tmp',JSON.stringify(doc));await rename(target+'.tmp',target);
     state.documents.push(Object.fromEntries(Object.entries(doc).filter(([k])=>k!=='text')));matched++;
    }
    if(x.html&&item.depth<3){const next=chooseLinks(x.html,d.url,hosts);next.sort((a,b)=>Number(!!docType(b.url))-Number(!!docType(a.url)));for(const link of next)if(!seen.has(canonical(link.url)))queue.push({...link,depth:item.depth+1,priority:(docType(link.url)?30:0)+(/підприєм|бізнес|грант|компенсац|pidtrym|biznes/i.test(link.label+' '+link.url)?50:0)+(/програм|рішення|розпоряджен|program|rishenn/i.test(link.label+' '+link.url)?20:0)-item.depth});}
   }catch(e){errors.push({url,error:String(e.message||e)});}
  }
  state.sources.push({id:source.id,name:source.name,attempted,read,matched,pending:queue.length,errors,complete:false});
 };
 for(let i=0;i<sources.length;i+=concurrency){await Promise.all(sources.slice(i,i+concurrency).map(scanSource));await saveRegistry(join(output,'crawl-state.json'),state);}
 return state;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [registryPath,output]=process.argv.slice(2);if(!registryPath||!output)throw Error('Usage: node crawl.mjs registry.json dedicated-output-dir');
 const registry=JSON.parse(await readFile(registryPath,'utf8'));const state=await crawl(registry,resolve(output),{maxPerSource:Math.min(100,Math.max(1,Number(process.env.SUPPORT_CRAWL_MAX_PER_SOURCE)||15)),concurrency:Math.min(8,Math.max(1,Number(process.env.SUPPORT_CRAWL_CONCURRENCY)||1))});console.log(JSON.stringify({sources:state.sources.length,documents:state.documents.length,errors:state.sources.reduce((a,s)=>a+s.errors.length,0)}));
}
