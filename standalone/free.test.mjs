import test from 'node:test';import assert from 'node:assert/strict';
import {captionRows,whisperRows,freeVector} from './free.mjs';
import {cosine} from './public/core.mjs';
test('caption offsets remain original and text is not invented',()=>{const r=captionRows({events:[{tStartMs:12345,dDurationMs:2000,segs:[{utf8:'ДСНС'}]}]},60)[0];assert.equal(r.start,12.345);assert.equal(r.end,14.345);assert.equal(r.text,'ДСНС');assert.equal(r.verified,false)});
test('local output absolute offset and invalid time rejection',()=>{assert.equal(whisperRows({transcription:[{offsets:{from:1200,to:2300},text:'ДСНС'}]},90,180)[0].start,91.2);assert.throws(()=>whisperRows({transcription:[{offsets:{from:0,to:100000},text:'bad'}]},90,180))});
test('offline acronym and bilingual aliases',()=>{assert.ok(cosine(freeVector('ДСНС'),freeVector('ГСЧС'))>0.4);assert.equal(cosine(freeVector('ДСНС'),freeVector('ДСНС')),1)});
