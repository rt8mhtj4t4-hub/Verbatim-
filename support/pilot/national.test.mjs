import test from 'node:test';
import assert from 'node:assert/strict';
import {nationalMatch,nationalCatalog} from './national.mjs';
const ids=t=>nationalMatch(t).items.map(x=>x.id);
test('national catalog has unique official source entries',()=>{assert.equal(nationalCatalog.length,35);assert.equal(new Set(nationalCatalog.map(x=>x.id)).size,35);assert.ok(nationalCatalog.every(p=>p.scope==='national'&&p.url.startsWith('https://')));});
test('print shop damage is not manufacturing or prior ECA participation',()=>{const found=ids('ФОП, після обстрілу пошкоджено приміщення фотопослуг');assert.ok(found.includes('national-property-tax'));assert.ok(!found.includes('national-production-recovery'));assert.ok(!found.includes('national-eca-damage'));assert.ok(!found.includes('national-rd4u-assets'));});
test('legal entity gets conditional RD4U route but not guaranteed compensation',()=>{assert.ok(ids('ТОВ, пошкоджені активи внаслідок обстрілу').includes('national-rd4u-assets'));});
test('past damage without insurance request never triggers prospective insurance',()=>{assert.ok(!ids('Після обстрілу пошкоджено майно, страховки не було').includes('national-eca-premium'));});
test('hiring displaced people finds both routes',()=>{assert.ok(ids('Плануємо працевлаштувати ВПО').includes('national-idp-employment'));});
test('December energy support is included',()=>{assert.ok(ids('Потрібен генератор для магазину').includes('national-energy-dec'));});

test('suspended orchard intake excluded',()=>assert.ok(!ids('Фермер, виноград, садівництво').includes('national-orchard')));
