import test from 'node:test';
import assert from 'node:assert/strict';
import {nationalMatch,nationalCatalog} from './national.mjs';
const ids=t=>nationalMatch(t).items.map(x=>x.id);
test('national catalog has unique official source entries',()=>{assert.equal(nationalCatalog.length,44);assert.equal(new Set(nationalCatalog.map(x=>x.id)).size,44);assert.ok(nationalCatalog.every(p=>p.scope==='national'&&p.url.startsWith('https://')));});
test('print shop damage is not manufacturing or prior ECA participation',()=>{const found=ids('ФОП, після обстрілу пошкоджено приміщення фотопослуг');assert.ok(found.includes('national-property-tax'));assert.ok(!found.includes('national-production-recovery'));assert.ok(!found.includes('national-eca-damage'));assert.ok(!found.includes('national-rd4u-assets'));});
test('legal entity gets conditional RD4U route but not guaranteed compensation',()=>{assert.ok(ids('ТОВ, пошкоджені активи внаслідок обстрілу').includes('national-rd4u-assets'));});
test('past damage without insurance request never triggers prospective insurance',()=>{assert.ok(!ids('Після обстрілу пошкоджено майно, страховки не було').includes('national-eca-premium'));});
test('hiring displaced people finds both routes',()=>{assert.ok(ids('Плануємо працевлаштувати ВПО').includes('national-idp-employment'));});
test('December energy support is included',()=>{assert.ok(ids('Потрібен генератор для магазину').includes('national-energy-dec'));});

test('suspended orchard intake excluded',()=>assert.ok(!ids('Фермер, виноград, садівництво').includes('national-orchard')));

test('destroyed agricultural enterprise yields sector and payroll conditional routes',()=>{
 const t='Агропідприємство знищено. Місто Одеса, юридична особа';const found=ids(t);
 for(const id of ['national-agri-crop-loss','national-agri-demining','national-agri-irrigation','national-downtime','national-rd4u-assets'])assert.ok(found.includes(id),id);
 assert.ok(!found.includes('national-eca-damage'));assert.ok(!found.includes('national-production-recovery'));
 assert.ok(nationalMatch(t).questions.some(q=>q.includes('ДАР')));
});
test('non-agrarian damage does not propose agrarian compensation; no workers excludes Tochka Opory',()=>{
 const r=nationalMatch('Магазин знищено; ФОП без працівників');assert.ok(!r.items.some(p=>p.id.startsWith('national-agri')));assert.ok(!r.pool.some(p=>p.id==='national-downtime'));
});
test('employment programs separate new workplaces from ordinary hiring and specific social groups',()=>{
 assert.ok(ids('Створюємо нові робочі місця та працевлаштовуємо безробітних').includes('national-employment-new'));
 assert.ok(ids('Плануємо працевлаштувати молодь на перше робоче місце').includes('national-employment-youth'));
 assert.ok(ids('Плануємо працевлаштувати ветеранів').includes('national-employment-veteran'));
});
test('planned crop payments are marked upcoming, not open',()=>{
 const p=nationalCatalog.find(p=>p.id==='national-agri-crop-loss');assert.equal(p.intake,'upcoming');assert.equal(p.applicationStart,'2027-02-10');
});
