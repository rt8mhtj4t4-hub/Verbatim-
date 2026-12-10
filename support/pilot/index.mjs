import {readFile,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {saveRegistry,approvedHost} from './registry.mjs';
const topicPatterns={
 damage:/пошкоджен|знищен|збитк|обстріл|руйнуван/iu,relocation:/переміщен|релокац/iu,rent:/оренд/iu,certification:/сертифікац/iu,energy:/альтернативн.{0,40}енерг|генератор|енергозабезпеч|енергонезалеж/iu,veteran:/ветеран|бойових дій/iu,investment:/інвестиц|кредит|бізнес.план/iu,microgrant:/мікрогрант|власн[ау] справ/iu,tax:/податков.{0,35}пільг|звільнен.{0,35}подат/iu,employment:/робоч.{0,12}місц|працевлаштуван|зайнят/iu};
const measure=/грант|компенсац|відшкодуван|безповоротн|поворотн.{0,25}допомог|пільгов.{0,25}кредит|фінансов.{0,25}допомог|звільнен.{0,25}подат/iu;
const business=/підприєм|бізнес|суб’єкт.{0,25}господар|суб'єкт.{0,25}господар|мікропідприєм/iu;
const date=/\b(?:0?[1-9]|[12]\d|3[01])[./](?:0?[1-9]|1[012])[./]20\d{2}\b|(?:[1-9]|[12]\d|3[01])\s+(?:січня|лютого|березня|квітня|травня|червня|липня|серпня|вересня|жовтня|листопада|грудня)\s+20\d{2}/giu;
const money=/(?:до\s+)?\d[\d\s]*(?:[,.]\d+)?\s*(?:тис\.?|млн\.?)?\s*(?:грн|гривень|гривні)/giu;
const unique=a=>[...new Set(a)];
export function extractCandidates(doc){
 if(!approvedHost(doc.url)||!['community','district','oblast','city'].includes(doc.scope)||typeof doc.text!=='string')return [];
 const result=[],seen=new Set(),pages=doc.text.split('\f');
 for(let p=0;p<pages.length;p++){
  const clean=pages[p].replace(/\s+/g,' ').trim();
  // Extract bounded evidence windows around an actual support term; never infer entitlement.
  for(const m of clean.matchAll(new RegExp(measure.source,'giu'))){
   const start=Math.max(0,m.index-220),end=Math.min(clean.length,m.index+360);
   const excerpt=clean.slice(start,end).trim();if(!business.test(excerpt))continue;
   const topics=Object.entries(topicPatterns).filter(([,r])=>r.test(excerpt)).map(([k])=>k);if(!topics.length)continue;
   const normalized=excerpt.toLowerCase().replace(/\s+/g,' ');if(seen.has(normalized))continue;seen.add(normalized);
   const id=createHash('sha256').update(doc.id+'\n'+normalized).digest('hex');
   result.push({id,documentId:doc.id,documentChecksum:doc.checksum,sourceId:doc.sourceId,source:doc.source,scope:doc.scope,communityId:doc.communityId||null,url:doc.kind==='pdf'?doc.url.split('#')[0]+'#page='+(p+1):doc.url,topics,evidence:excerpt,amountMentions:unique(excerpt.match(money)||[]),dateMentions:unique(excerpt.match(date)||[]),status:'unreviewed',eligibility:null,applicationDeadline:null,contact:null,extractedAt:new Date().toISOString()});
   if(result.length>=100)return result;
  }
 }
 return result;
}
export async function buildIndex(dir){
 const manifest=JSON.parse(await readFile(join(dir,'crawl-state.json'),'utf8')),candidates=[],errors=[];
 // Only index current crawl results, not obsolete leftovers.
 for(const meta of manifest.documents){try{const d=JSON.parse(await readFile(join(dir,'documents',meta.id+'.json'),'utf8'));if(d.id!==meta.id||d.checksum!==meta.checksum)throw Error('checksum metadata mismatch');candidates.push(...extractCandidates(d));}catch(e){errors.push({id:meta.id,error:String(e.message||e)});}}
 const out={version:1,generatedAt:new Date().toISOString(),documentCount:manifest.documents.length,candidates:[...new Map(candidates.map(c=>[c.id,c])).values()],errors};
 await saveRegistry(join(dir,'candidate-index.json'),out);return out;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const dir=process.argv[2];if(!dir)throw Error('Usage: node index.mjs dedicated-data-dir');const out=await buildIndex(resolve(dir));console.log(JSON.stringify({documents:out.documentCount,candidates:out.candidates.length,errors:out.errors.length}));}
