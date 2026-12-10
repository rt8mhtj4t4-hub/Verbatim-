import test from 'node:test';
import assert from 'node:assert/strict';
import {profiles,profileSite,approvedHost,buildRegistry} from './registry.mjs';
const root='https://decentralization.gov.ua/areas/0482';
const profile='https://decentralization.gov.ua/newgromada/4360';
test('profile extraction deduplicates and ignores foreign domains',()=>{
 const html='<a href="/newgromada/4360">Одеса</a><a href="/newgromada/4360">Одеська</a><a href="https://example.com/newgromada/1">fake</a>';
 assert.deepEqual(profiles(html,root).map(x=>x.id),['4360']);
});
test('official link label is required; foreign domains are subject to review',()=>{
 assert.equal(profileSite('<a href="https://omr.gov.ua/">Офіційний сайт</a>',profile),'https://omr.gov.ua/');
 assert.equal(profileSite('<a href="https://example.com/">Інше</a>',profile),null);
 assert.equal(approvedHost('https://omr.gov.ua/'),true);
 assert.equal(approvedHost('https://gov.ua.evil.example/'),false);
 assert.equal(approvedHost('https://127.0.0.1/'),false);
});
test('partial discovery never claims complete coverage',async()=>{
 const r=await buildRegistry(async url=>url===profile?'<a href="https://omr.gov.ua/">Офіційний сайт</a>':'<a href="/newgromada/4360">Одеська територіальна громада</a>');
 assert.equal(r.discoveredProfiles,1);
 assert.equal(r.approvedCommunitySites,1);
 assert.equal(r.coverageComplete,false);
 assert.equal(r.expectedCommunities,91);
});
test('failed community profiles remain visible in audit',async()=>{
 const r=await buildRegistry(async url=>{if(url===profile)throw Error('HTTP 503');return '<a href="/newgromada/4360">Одеса</a>';});
 assert.equal(r.communities[0].state,'profile-unavailable');
 assert.equal(r.approvedCommunitySites,0);
 assert.equal(r.coverageComplete,false);
});

test('legacy HTTP official directory URL is retained as HTTPS candidate',()=>{
 assert.equal(profileSite('<a href="http://www.arciz-rada.gov.ua/">Офіційний сайт</a>',profile),'https://www.arciz-rada.gov.ua/');
 assert.equal(approvedHost('https://vdalnikotg.od.ua/'),true);
 assert.equal(approvedHost('https://unverified.od.ua/'),false);
});
