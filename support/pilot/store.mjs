import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {saveRegistry,approvedHost} from './registry.mjs';
export const dataDir=process.env.SUPPORT_PILOT_DATA_DIR||'/data/de-jure-support-pilot';
const clean=s=>typeof s==='string'&&s.trim().length>0;
const iso=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&!isNaN(Date.parse(s));
export function validateReviewed(p,c){
 if(!c||!clean(p.title)||!clean(p.summary)||!clean(p.topic)||!approvedHost(p.url)||p.url!==c.url||p.scope!==c.scope||p.source!==c.source||!['needs-current-verification','open','closed'].includes(p.status)||!iso(p.reviewedAt)||!Array.isArray(p.conditions)||!p.conditions.length||!p.conditions.every(clean))throw Error('invalid reviewed entry or source mismatch');
 if(p.scope==='community'&&(!c.communityId||p.communityId!==c.communityId))throw Error('community mismatch');
 if(p.scope==='district'&&p.sourceId!==c.sourceId)throw Error('district mismatch');
 if(p.deadline&&!iso(p.deadline))throw Error('invalid deadline');
 if(p.status==='open'&&(!clean(p.applicationEvidence)||!clean(p.contact)||!clean(p.legalBasis)||!p.deadline&&!p.rollingIntake))throw Error('open status requires application evidence, deadline or rolling intake, legal basis and contact');
 return {...p,id:'reviewed-'+c.id,candidateId:c.id,documentChecksum:c.documentChecksum,evidenceType:'reviewed-document'};
}
export async function loadReviewed(dir=dataDir){
 try{const data=JSON.parse(await readFile(join(dir,'reviewed-programs.json'),'utf8'));return Array.isArray(data.programs)?data.programs:[];}catch(e){if(e.code==='ENOENT')return [];throw e;}
}
export async function approveReviewed(dir,p){
 const index=JSON.parse(await readFile(join(dir,'candidate-index.json'),'utf8'));
 const c=index.candidates.find(x=>x.id===p.candidateId);const entry=validateReviewed(p,c);
 const old=await loadReviewed(dir);const programs=[...old.filter(x=>x.id!==entry.id),entry];
 await saveRegistry(join(dir,'reviewed-programs.json'),{version:1,updatedAt:new Date().toISOString(),programs});
 return entry;
}
export async function loadCommunityRegistry(dir=dataDir){
 try{const r=JSON.parse(await readFile(join(dir,'registry.json'),'utf8'));return Array.isArray(r.communities)?r.communities:[];}catch(e){if(e.code==='ENOENT')return [];throw e;}
}
