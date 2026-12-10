import {readFile} from 'node:fs/promises';
const rows=JSON.parse(await readFile(new URL('./national-programs.json',import.meta.url),'utf8'));
const rx={
 startup:/відкри.{0,30}бізнес|откры.{0,30}бизнес|масштаб|започат|стартап|startup|розшир.{0,30}бізнес|расшир.{0,30}бизнес|власн[ау]\s+справ|сво[её]\s+дело/iu,
 energy:/генератор|енерго|энерго|акумулятор|аккумулятор|інвертор|инвертор|відключен|отключен|безперебійн/iu,
 credit:/кредит|позик|займ/iu, damage:/пошкод|повреж|зруйн|разруш|обстр[іе]л|знищ|уничтож|прил[іе]т|вибух|взрыв/iu,
 production:/виробнич.{0,20}(?:цех|підприєм|потуж)|(?:завод|фабрик|виробляємо|производим|производственн.{0,20}(?:цех|предприят|мощност)|переробн.{0,20}підприєм)/iu,
 equipment:/обладнан|оборудован|технік|техник/iu, agriculture:/фермер|аграр|сільськогосподар|сельскохозяй|посів|посев/iu,
 export:/експорт|экспорт|зовнішньоеконом|внешнеэконом/iu, exhibition:/виставк|выставк|ярмарк/iu,
 downtime:/прост[іо][йю]|зупинен.{0,30}робот|останов.{0,30}работ|не працюємо|не работаем/iu,
 hire:/працевлашт|найм|найня|наня|трудоустрой|прийня.{0,15}робот/iu, idp:/(?<![\p{L}])ВПО(?![\p{L}])|переселен|внутрішньо переміщ/iu,
 disability:/інвалід|инвалид/iu, unemployed:/безробіт|безработ/iu, property:/нерухом|недвижим|будівл|здани|приміщен|помещен|склад/iu,
 insurance:/страхув|страхов|застрах/iu, future:/майбут|будущ|нов[іы]х|надалі|плану|хочу|потрібно застрах/iu,
 legal:/(?<![\p{L}])(?:ТОВ|ООО|ПП|АТ|ПАТ|ПрАТ)(?![\p{L}])|юридичн|юридическ|компанія|компания/iu, fop:/(?<![\p{L}])(?:ФОП|ФЛП|ИП)(?![\p{L}])/iu,
 relocation:/релокац|переміщ|переміст|перемещ|переї|переез/iu,
 participation:/(?:брали|брав|брала|участвовали|участвовал|зареєстровані|зарегистрирован|сплатили|оплатили|вступили).{0,70}(?:ЕКА|ЭКА|ECA|програм)/iu,
 negativeParticipation:/(?:не|нет|без|ніколи|никогда)\s+(?:брали|брав|брала|участв|зареєстр|зарегистр|сплат|оплат|вступ|участ)/iu
};
const yes=(t,k)=>rx[k].test(t);
export function nationalMatch(t){
 const y=k=>yes(t,k),damage=y('damage'),production=y('production')&&!/(?:не\s+(?:виробнич|производствен)|тільки послуг|только услуг)/iu.test(t),legal=y('legal')&&!y('fop');
 const relevant={
 startup:y('startup'),energy:y('energy'),credit:y('credit'),'damage-credit':damage&&y('credit'),production:production&&(y('equipment')||y('startup')||/грант/iu.test(t)),'production-damage':damage&&production,
 'agri-equipment':y('agriculture')&&y('equipment'),equipment:y('equipment')&&/(?:українськ|украинск|комунальн|коммунальн|промислов|промышлен)/iu.test(t),
 'industrial-park':/індустріальн.{0,10}парк|индустриальн.{0,10}парк/iu.test(t),'large-investment':/значн.{0,15}інвестиц|крупн.{0,15}инвестиц|(?:1[2-9]|[2-9]\d)\s*млн\s*(?:євро|евро)/iu.test(t),
 'investment-insurance':y('insurance')&&y('future')&&/інвестиц|инвестиц/iu.test(t),export:y('export'),exhibition:y('exhibition'),downtime:damage&&y('downtime'),
 'energy-investment':y('energy')&&/енергетичн.{0,20}проєкт|энергетическ.{0,20}проект|електростанц|электростанц/iu.test(t),'idp-hire':y('hire')&&y('idp'),disability:y('disability')&&y('hire'),employment:y('unemployed')&&y('hire'),
 'property-damage':damage&&y('property'),'eca-damage':damage&&y('participation')&&!y('negativeParticipation'),insurance:y('insurance')&&y('future'),
 'rd4u-damage':damage&&legal,'rd4u-relocation':y('relocation')&&legal,agriculture:y('agriculture'),factoring:/факторинг|дебітор|дебитор/iu.test(t),leasing:/лізинг|лизинг/iu.test(t),orchard:/садівниц|садовод|виноград|ягід|ягод/iu.test(t),greenhouse:/теплиц|теплич/iu.test(t)
 };
 const active=rows.filter(p=>!['suspended','closed','superseded'].includes(p.status));
 const items=active.filter(p=>relevant[p.topic]).map(p=>({...p,status:'conditional'}));
 const guarded=new Set(['production','production-damage','eca-damage','insurance','investment-insurance','rd4u-damage','rd4u-relocation','agri-equipment','industrial-park','large-investment']);
 const pool=active.filter(p=>!guarded.has(p.topic)||relevant[p.topic]).map(p=>({...p,status:'conditional'}));
 return {items,pool,status:items.length?'found':'none',catalogCount:rows.length};
}
export const nationalCatalog=rows;
