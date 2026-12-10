import test from 'node:test';
import assert from 'node:assert/strict';
import {extractCandidates} from './index.mjs';
import {validateReviewed} from './store.mjs';
import {matchPilot} from './match.mjs';
const doc={id:'doc-1',checksum:'v1',sourceId:'odesa-ova',source:'Одеська ОВА',scope:'oblast',kind:'pdf',url:'https://oda.od.gov.ua/program.pdf',text:'Вступ.\fСуб’єктам малого підприємництва передбачено компенсацію витрат на оцінку збитків після обстрілів. Обсяг фінансування 500 000 грн. Строк 01.12.2026.'};
test('extract money and date mentions with page provenance but no automatic eligibility',()=>{
 const items=extractCandidates(doc);assert.ok(items.length>0);
 const c=items[0];assert.equal(c.url,doc.url+'#page=2');assert.ok(c.topics.includes('damage'));assert.ok(c.amountMentions.length);assert.ok(c.dateMentions.length);assert.equal(c.status,'unreviewed');assert.equal(c.applicationDeadline,null);assert.equal(c.eligibility,null);
});
test('open program requires independent legal and application evidence',()=>{
 const c=extractCandidates(doc)[0],p={title:'Компенсація оцінки',summary:'Умови перевіряються',topic:'damage',url:c.url,scope:c.scope,source:c.source,status:'open',reviewedAt:'2026-12-10',conditions:['МСП']};
 assert.throws(()=>validateReviewed(p,c),/open status/);
 const x=validateReviewed({...p,status:'needs-current-verification'},c);assert.equal(x.documentChecksum,'v1');
 assert.throws(()=>validateReviewed({...p,url:'https://omr.gov.ua/other',status:'needs-current-verification'},c),/source mismatch/);
});
test('community-specific program cannot leak to another community or whole oblast',()=>{
 const p={id:'x',scope:'community',communityId:'42',topic:'damage',status:'needs-current-verification',title:'Місцева програма',url:'https://example.gov.ua/program'};
 const communities=[{id:'42',name:'Тестова територіальна громада'},{id:'43',name:'Інша територіальна громада'}];
 assert.equal(matchPilot('Пошкоджено майно','Тестова громада',undefined,[p],communities).items.length,1);
 assert.equal(matchPilot('Пошкоджено майно','Інша громада',undefined,[p],communities).items.length,0);
 assert.equal(matchPilot('Пошкоджено майно','Одеська область',undefined,[p],communities).items.length,0);
});
