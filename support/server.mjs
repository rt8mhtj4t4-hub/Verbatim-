import http from 'node:http';
import {readFile} from 'node:fs/promises';
const programs=[{"id":"recovery-grant","type":"Гранти","title":"Гранти на відновлення виробничих підприємств","amount":"До 16 млн грн","who":"Виробничі підприємства","need":"Пошкоджене обладнання або виробничі потужності","condition":"Перевірте вимоги до оцінки збитків, бізнес-плану, співфінансування та робочих місць.","url":"https://madeinukraine.gov.ua/recovery","source":"Зроблено в Україні","tags":["damage","production"]},{"id":"war-comp","type":"Компенсація","title":"Компенсація за пошкоджене або знищене майно","amount":"До 30 млн грн","who":"ФОП та юридичні особи за умовами програми","need":"Майно, пошкоджене внаслідок воєнних ризиків","condition":"Збитки з 01.01.2026; необхідна участь у програмі на дату пошкодження. Перевірте територіальні та інші обмеження постанови №1541.","url":"https://zakon.rada.gov.ua/laws/show/1541-2025-%D0%BF","source":"КМУ · постанова №1541","tags":["damage"]},{"id":"insurance","type":"Страхування","title":"Часткова компенсація страхових премій від воєнних ризиків","amount":"До 3 млн грн","who":"Підприємства, що відповідають умовам програми","need":"Захист майна від майбутніх воєнних ризиків","condition":"Перевірте вимоги до майна, договору страхування та участі в програмі.","url":"https://zakon.rada.gov.ua/laws/show/1541-2025-%D0%BF","source":"КМУ · постанова №1541","tags":["insurance"]},{"id":"credit","type":"Кредити","title":"Пільгове кредитування відновлення пошкодженого майна","amount":"До 150 млн грн","who":"Бізнес, який відповідає кредитним критеріям","need":"Відновлення майна та виробництва","condition":"Умови спеціального напряму програми 5–7–9: перевірте актуальну ставку, вимоги банку та чинні обмеження.","url":"https://www.rada.gov.ua/news/news_kom/275194.html","source":"Верховна Рада України","tags":["damage","production"]},{"id":"rd4u","type":"Репарації","title":"Міжнародний реєстр збитків — C3.1","amount":"Документування повного обсягу збитків","who":"Юридичні особи","need":"Пошкодження, знищення або втрата активів, пов’язані бізнес-збитки","condition":"Збитки внаслідок агресії РФ з 24.02.2022. Реєстр приймає заяви, але сам не виплачує компенсацію. Потрібні докази.","url":"https://rd4u.coe.int/en/c3.1-damage-destruction-or-loss-of-assets","source":"RD4U","tags":["damage","loss"]},{"id":"rd4u-other","type":"Репарації","title":"Реєстр збитків — релокація та інші економічні втрати","amount":"За підтвердженими збитками","who":"Юридичні особи","need":"Вимушена релокація та інші втрати","condition":"Оберіть належну категорію та перевірте правила подання; це реєстрація вимоги, не гарантія виплати.","url":"https://rd4u.coe.int/en/-/register-of-damage-for-ukraine-launches-final-four-claims-categories-for-legal-entities","source":"RD4U","tags":["relocation","loss"]},{"id":"frontline","type":"Пільги та зайнятість","title":"Пакет підтримки бізнесу на прифронтових територіях","amount":"Залежить від заходу","who":"Підприємства відповідних територій","need":"Збереження робочих місць, відновлення діяльності","condition":"Перевірте територію, вид підтримки та чинність відповідної програми.","url":"https://pulse.gov.ua/business-recovery","source":"Пульс · Зроблено в Україні","tags":["frontline","loss"]},{"id":"jobs","type":"Пільги та зайнятість","title":"Точка опори — підтримка трудових колективів","amount":"За умовами програми","who":"Підприємства у вимушеному простої","need":"Збереження працівників","condition":"Перевірте порядок надання допомоги та вимоги до роботодавця.","url":"https://sm.gov.ua/diyalnosti/agropromislovij-kompleks/derzhpidtrimka-2026-uryadom-zaprovadzheno-tri-programi-pidtrimki-biznesu-shho-postrazhdav-vid-vijni.html","source":"Сумська ОВА","tags":["loss","frontline"]}];
const sources=[...new Map(programs.map(p=>[p.url,{name:p.source,url:p.url}])).values()];
let snapshot={checkedAt:null,results:[],leads:[]}, inflight=null;
const clean=s=>s.replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/\s+/g,' ').trim();
async function inspect(s){
 try{
  const r=await fetch(s.url,{signal:AbortSignal.timeout(12000),redirect:'error',headers:{'User-Agent':'DE-JURE-Support/1.0 (public source monitoring)'}});
  if(!r.ok)return {...s,status:'unavailable',code:r.status,links:[]};
  const reader=r.body.getReader();let total=0;const decoder=new TextDecoder();let page='';
  try{while(total<500000){const {done,value}=await reader.read();if(done)break;total+=value.length;page+=decoder.decode(value,{stream:true});}}finally{await reader.cancel().catch(()=>{});}
  const links=[];
  for(const m of page.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
   const title=clean(m[2]);if(title.length<25||title.length>220||!/(грант|компенсац|відновлен|страхуван|релокац|підтримк|claims categor|economic losses|damage)/i.test(title))continue;
   let u;try{u=new URL(m[1].replace(/&amp;/g,'&'),s.url);}catch{continue;}
   if(u.protocol!=='https:'||u.origin!==new URL(s.url).origin||u.username||u.password)continue;
   u.hash='';if(u.href===s.url||links.some(x=>x.url===u.href))continue;
   links.push({title,url:u.href,source:s.name});if(links.length>=8)break;
  }
  return {...s,status:'reachable',code:r.status,links};
 }catch{return {...s,status:'unavailable',code:null,links:[]};}
}
function refresh(){
 if(inflight)return inflight;
 if(snapshot.checkedAt&&Date.now()-Date.parse(snapshot.checkedAt)<86400000)return Promise.resolve(snapshot);
 inflight=Promise.all(sources.map(inspect)).then(results=>{
 const leads=[...new Map(results.flatMap(x=>x.links).map(x=>[x.url,x])).values()].slice(0,40);
 snapshot={checkedAt:new Date().toISOString(),results:results.map(({links,...rest})=>rest),leads};return snapshot;
 }).finally(()=>{inflight=null;});return inflight;
}
const html=await readFile(new URL('./index.html',import.meta.url),'utf8');
const send=(res,status,body,contentType)=>{res.writeHead(status,{'Content-Type':contentType,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"});res.end(body);};
http.createServer(async(req,res)=>{
 if(req.method!=='GET'){send(res,405,'Method not allowed','text/plain');return;}
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/health'){send(res,200,'{"ok":true,"app":"de-jure-support"}','application/json');return;}
 if(path==='/api/programs'){send(res,200,JSON.stringify({reviewedAt:'2026-12-04',programs}),'application/json');return;}
 if(path==='/api/sources'){refresh().catch(()=>{});send(res,200,JSON.stringify({...snapshot,checking:!!inflight}),'application/json');return;}
 if(path==='/'){send(res,200,html,'text/html; charset=utf-8');return;}
 send(res,404,'Not found','text/plain');
}).listen(Number(process.env.PORT||3000),'0.0.0.0');
