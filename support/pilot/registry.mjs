import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
const seed=JSON.parse(await readFile(new URL('./odesa-sources.json',import.meta.url),'utf8'));
const clean=s=>s.replace(/<[^>]+>/g,' ').replace(/&(?:nbsp|#160);/gi,' ').replace(/&amp;/gi,'&').replace(/&#39;|&apos;/gi,"'").replace(/\s+/g,' ').trim();
export function links(html,base,{includeHttp=false}={}){
 const out=[];
 for(const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi)){
  try{const u=new URL((m[1]||m[2]||m[3]).replace(/&amp;/gi,'&'),base);u.hash='';if((u.protocol==='https:'||includeHttp&&u.protocol==='http:')&&!u.username&&!u.password&&!u.port)out.push({url:u.href,label:clean(m[4])});}catch{}
 }
 return out;
}
export function profiles(html,base){
 return [...new Map(links(html,base).filter(x=>{const u=new URL(x.url);return u.hostname==='decentralization.gov.ua'&&/^\/newgromada\/\d+\/?$/.test(u.pathname)}).map(x=>[new URL(x.url).pathname.split('/')[2],{id:new URL(x.url).pathname.split('/')[2],url:x.url,name:x.label}])).values()];
}
export function profileSite(html,base){
 const candidates=links(html,base,{includeHttp:true}).filter(x=>/офіційний\s+сайт/i.test(x.label));
 if(!candidates.length)return null;const u=new URL(candidates[0].url);u.protocol='https:';return u.href;
}
export function approvedHost(url){
 try{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(['gov.ua','rada.info','gromada.org.ua'].some(s=>u.hostname===s||u.hostname.endsWith('.'+s))||['vdalnikotg.od.ua','kurisovska.gr.org.ua','teplytska-gromada.org.ua',...(seed.communityOverrides||[]).map(x=>new URL(x.url).hostname)].includes(u.hostname.replace(/^www\./,'')));}catch{return false;}
}
async function get(url){
 if(!approvedHost(url))throw Error('host not approved');
 const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{'User-Agent':'DE-JURE-Support/1.0 source-directory research'}});
 if(!r.ok)throw Error('HTTP '+r.status);
 const reader=r.body.getReader(),decoder=new TextDecoder();let html='',n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>3000000)throw Error('page exceeds limit');html+=decoder.decode(value,{stream:true})}return html+decoder.decode()}finally{await reader.cancel().catch(()=>{})}
}
export async function buildRegistry(fetchPage=get){
 const ids=new Map(),errors=[];
 try{const url=seed.communityDirectory.fullListUrl;for(const item of profiles(await fetchPage(url),url))ids.set(item.id,item);}catch(e){errors.push({url:seed.communityDirectory.fullListUrl,error:String(e.message||e)});}
 for(let p=1;ids.size<seed.expectedCommunities&&p<=seed.communityDirectory.paginationPages;p++){
  const url=seed.communityDirectory.url+(p===1?'':'?page='+p);
  try{for(const item of profiles(await fetchPage(url),url))if(!ids.has(item.id)||item.name.length>ids.get(item.id).name.length)ids.set(item.id,item);}
  catch(e){errors.push({url,error:String(e.message||e)});}
 }
 const entries=[...ids.values()],communities=[];
 // Limit concurrency; failed profiles are tracked rather than silently skipped.
 for(let i=0;i<entries.length;i+=5){
  communities.push(...await Promise.all(entries.slice(i,i+5).map(async p=>{
   const override=(seed.communityOverrides||[]).find(x=>x.name.replace(/[’ʼ]/g,"'")===p.name.replace(/[’ʼ]/g,"'"));
   if(override)return {...p,officialSite:override.url,state:approvedHost(override.url)?'discovered':'domain-review-required',provenance:override.evidence,reachability:override.reachability||'not-crawled'};
   try{const html=await fetchPage(p.url),site=profileSite(html,p.url);return {...p,officialSite:site,state:site?(approvedHost(site)?'discovered':'domain-review-required'):'missing-site'};}
   catch(e){return {...p,state:'profile-unavailable',error:String(e.message||e)};}
  })));
 }
 const covered=communities.filter(x=>x.state==='discovered').length;
 return {schemaVersion:1,generatedAt:new Date().toISOString(),region:seed.region,expectedCommunities:seed.expectedCommunities,discoveredProfiles:communities.length,approvedCommunitySites:covered,coverageComplete:communities.length===seed.expectedCommunities&&covered===seed.expectedCommunities&&errors.length===0,errors,communities,sources:seed.sources};
}
export async function saveRegistry(path,registry){
 await mkdir(dirname(path),{recursive:true});const temp=path+'.tmp';await writeFile(temp,JSON.stringify(registry,null,2)+'\n');await rename(temp,path);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const output=process.argv[2];if(!output)throw Error('Usage: node registry.mjs /dedicated/support/registry.json');
 const registry=await buildRegistry();await saveRegistry(resolve(output),registry);
 console.log(JSON.stringify({profiles:registry.discoveredProfiles,expected:registry.expectedCommunities,approved:registry.approvedCommunitySites,complete:registry.coverageComplete,errors:registry.errors.length}));
}
