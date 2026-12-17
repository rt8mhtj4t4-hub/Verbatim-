import {readFile} from 'node:fs/promises';
import {loadReviewed,loadCommunityRegistry} from './store.mjs';
export const regionalCatalog=JSON.parse(await readFile(new URL('./programs.json',import.meta.url),'utf8'));
const seed=regionalCatalog;
const rx={
 agriculture:/фермер|агро|аграр|сільськогосподар|сельскохозяй|посів|посев|врожай|урожай/iu,
 damage:/пошкод|повреж|знищ|уничтож|зруйн|разруш|обстр[іе]л|атак|прил[іе]т|вибух|взрыв|оцінк.{0,12}збит|оценк.{0,12}ущерб/iu,
 relocation:/релокац|переміщ|переміст|перемещ|перемест|переї|переез|переех|евакуац|евакую|эвакуац/iu,
 rent:/оренд|аренд/iu,
 exhibition:/виставк|выставк|ярмарк|ярмарок|exhibit/iu,
 certification:/сертифік|сертифик/iu,
 investment:/інвестиц|инвестиц|бізнес.план|бизнес.план|кредит/iu,
 microgrant:/мікрогрант|микрогрант|власн[ау]\s+справ|сво[её]\s+дело/iu,
 veteran:/ветеран|учасник.{0,12}бойов|участник.{0,12}боев|убд/iu,
 energy:/генератор|енергет|энергет|сонячн|солнечн|безперебійн|бесперебойн|електропостач|электроснабж/iu
};
const normalizePlace=s=>s.toLowerCase().replace(/територіальна громада|територіальна|громада|міська|сільська|селищна|\s*,\s*одеська область/gu,'').trim();
const city=/^(?:м\.?\s*)?(?:одеса|одесса)(?:\s*,\s*(?:одеська|одесская)\s+област[ьі])?$/iu;
const cityText=/(?:^|[^\p{L}])(?:в|у|місто|місті|міста|город|городе|города|м\.|г\.)\s*одес(?:а|са|і|сі|се|е|у|су|и|си)(?![\p{L}])/iu;
const broadOblast=/^(?:одеська|одесская)\s+област[ьи]$/iu;
const oblast=/одеськ|одесск|одещин|одес[аіс]/iu;
export function matchPilot(description,region='',today=new Date().toISOString().slice(0,10),programs=seed,communities=[]){
 const place=normalizePlace(region);
 const foundCommunities=region?communities.filter(c=>normalizePlace(c.name||'')===place):[];
 const community=foundCommunities.length===1?foundCommunities[0]:null;
 const isCity=city.test(region.trim())||((!region||broadOblast.test(region.trim()))&&cityText.test(description));
 const isOblast=!!community||isCity||oblast.test(region)||(!region&&oblast.test(description));
 if(!isOblast)return {items:[],scope:'outside-or-unknown',questions:[]};
 const tags=new Set(Object.entries(rx).filter(([,r])=>r.test(description)).map(([k])=>k));
 if(tags.has('rent')&&tags.has('relocation'))tags.add('relocation-rent');
 const eligible=programs.filter(p=>!['closed','suspended','superseded'].includes(p.status)&&(!p.deadline||p.deadline>=today)&&(!p.programEnd||p.programEnd>=today)&&(p.scope==='oblast'||p.scope==='city'&&isCity||p.scope==='community'&&((community&&p.communityId===community.id)||(isCity&&p.communityId==='4360'))));
 const toItem=p=>({id:p.id,title:p.title,summary:p.summary,url:p.url,source:p.source,status:'conditional',evidenceType:p.evidenceType,conditions:p.conditions||[],legalBasis:p.legalBasis||null,contact:p.contact||null});
 const items=eligible.filter(p=>tags.has(p.topic)).map(toItem);
 const pool=[...eligible.filter(p=>tags.has(p.topic)),...eligible.filter(p=>!tags.has(p.topic))].slice(0,60).map(toItem);
 const questions=[];
 if(!isCity&&tags.has('damage'))questions.push('У якій саме громаді Одеської області зареєстрований бізнес і знаходиться пошкоджене майно?');
 if(isCity&&tags.has('damage'))questions.push('Чи зареєстрований бізнес в Одесі, кому належить пошкоджене майно та які витрати на відновлення вже понесені?');
 return {scope:isCity?'city':community?'community':'oblast',resolvedRegion:isCity?'Одеса, Одеська область':community?community.name:'Одеська область',items,questions,pool};
}

export async function matchPersistent(description,region){const [reviewed,communities]=await Promise.all([loadReviewed(),loadCommunityRegistry()]);return matchPilot(description,region,undefined,[...seed,...reviewed],communities);}
