import test from 'node:test';
import assert from 'node:assert/strict';
import {matchPilot} from './match.mjs';
import {chooseLinks} from './crawl.mjs';
const ids=r=>r.items.map(x=>x.id);
test('Odesa print shop damage finds municipal and oblast compensation routes, not sector grants',()=>{
 const r=matchPilot('В Одессе после обстрела повреждено помещение фотопечати','Одеса');
 assert.ok(ids(r).includes('city-damage'));assert.ok(ids(r).includes('oblast-assessment'));
 assert.equal(r.items.length,2);assert.ok(r.items.every(x=>x.status==='conditional'));
});
test('city and oblast not interchangeable',()=>{
 const r=matchPilot('Пошкоджене майно після обстрілу','Одеська область');
 assert.deepEqual(ids(r),['oblast-assessment']);assert.ok(r.questions.length);
});
test('explicit Odesa city in description refines oblast field, including Russian and Ukrainian variants',()=>{
 for(const description of ['Агропідприємство знищено. Місто Одеса, юридична особа','Агропредприятие уничтожено, город Одесса','Склад знищено в Одесі']){
  const r=matchPilot(description,'Одеська область','2026-12-17');
  assert.equal(r.scope,'city');assert.ok(ids(r).includes('city-damage'));assert.ok(ids(r).includes('oblast-assessment'));
 }
 assert.ok(!ids(matchPilot('Пошкодження в Одеській області','Одеська область','2026-12-17')).includes('city-damage'));
 assert.equal(matchPilot('Агропідприємство знищено. Місто Одеса','Київ').scope,'outside-or-unknown');
});
test('agricultural Odesa oblast route without city damage',()=>{
 const r=matchPilot('Агропідприємство знищено','Одеська область','2026-12-17');
 assert.ok(ids(r).includes('oblast-agri-odeshchyna'));assert.ok(!ids(r).includes('city-damage'));
});
test('expired contest never offered',()=>assert.ok(!ids(matchPilot('Потрібен інвестиційний кредит','Одеса','2026-12-10')).includes('oblast-investment-closed')));
test('relocation and rent have separate relevance',()=>{
 assert.ok(ids(matchPilot('Перемістили бізнес і орендуємо приміщення','Одеса')).includes('city-rent'));
 assert.ok(!ids(matchPilot('Пошкоджено майно','Одеса')).includes('city-rent'));
});
test('non-pilot geography excluded',()=>assert.deepEqual(ids(matchPilot('Обстріл пошкодив майно','Київ')),[]));
test('crawler follows PDF and support links only on approved host',()=>{
 const found=chooseLinks('<a href="/docs/a.pdf">Документ</a><a href="/program">Програма підтримки</a><a href="https://evil.example/a.pdf">Документ</a><a href="/image.jpg">Підтримка</a>','https://omr.gov.ua/',new Set(['omr.gov.ua']));
 assert.deepEqual(found.map(x=>x.url),['https://omr.gov.ua/docs/a.pdf','https://omr.gov.ua/program']);
});
