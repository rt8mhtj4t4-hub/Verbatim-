import test from 'node:test';import assert from 'node:assert/strict';import {chooseGeminiModels,geminiGenerate,providerError,createProviderGuard} from './providers.mjs';
const m=name=>({name:'models/'+name,supportedGenerationMethods:['generateContent']});
test('select available stable inexpensive models and reject previews',()=>assert.deepEqual(chooseGeminiModels([m('gemini-3.1-flash-lite'),m('gemini-3-flash-preview'),m('gemini-2.5-flash'),m('gemini-3.1-flash')]),['gemini-3.1-flash-lite','gemini-3.1-flash','gemini-2.5-flash']));
test('404 falls through to another discovered model',async()=>{const calls=[];const fetcher=async(url)=>{calls.push(url);if(url.includes('?pageSize'))return Response.json({models:[m('gemini-3.1-flash-lite'),m('gemini-3.1-flash')]});if(url.includes('flash-lite'))return Response.json({error:{status:'NOT_FOUND'}},{status:404});return Response.json({candidates:[{content:{parts:[{text:'{"ids":[],"questions":[],"analysis":"test"}'}]}}]});};const r=await geminiGenerate({key:'test-only',instruction:'test',data:'test',fetcher});assert.equal(r.analysis,'test');assert.equal(calls.length,3);});
test('provider errors never expose response message or credentials',async()=>{const e=await providerError('OpenAI',Response.json({error:{code:'insufficient_quota',message:'SECRET'}},{status:429}));assert.ok(!e.message.includes('SECRET'));assert.equal(e.status,429);});

test('unlisted configured model is not used; current stable alias and versioned models are supported',()=>{
 assert.deepEqual(chooseGeminiModels([m('gemini-3.5-flash-lite'),m('gemini-flash-lite-latest'),m('gemini-3.5-flash-image'),m('gemini-3.1-flash-lite-001')],'gemini-retired'),['gemini-flash-lite-latest','gemini-3.5-flash-lite','gemini-3.1-flash-lite-001']);
});
test('exhausted credits block requests for a day, while temporary rate limits expire earlier',()=>{
 let now=1000;const g=createProviderGuard(()=>now);
 g.failure('OpenAI',{status:429,code:'credit_balance_exhausted'});g.failure('Gemini',{status:429,code:'RESOURCE_EXHAUSTED'});
 assert.equal(g.available('OpenAI'),false);assert.equal(g.available('Gemini'),false);
 now+=600001;assert.equal(g.available('Gemini'),true);assert.equal(g.available('OpenAI'),false);
 now+=86400000;assert.equal(g.available('OpenAI'),true);
});
test('next call reuses proven model rather than retrying unavailable model',async()=>{
 const calls=[];const fetcher=async(url)=>{calls.push(url);if(url.includes('?pageSize'))return Response.json({models:[m('gemini-3.5-flash-lite'),m('gemini-3.5-flash')]});if(url.includes('flash-lite'))return Response.json({error:{status:'NOT_FOUND'}},{status:404});return Response.json({candidates:[{content:{parts:[{text:'{"ids":[],"questions":[],"analysis":"ok"}'}]}}]});};
 const args={key:'test-reuse-only',instruction:'test',data:'test',fetcher};await geminiGenerate(args);await geminiGenerate(args);assert.equal(calls.length,4);assert.equal(calls.at(-1),calls.at(-2));
});
