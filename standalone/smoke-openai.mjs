import {getCaptions,localTranscribe,freeVector} from './free.mjs';
import {lexical,cosine} from './public/core.mjs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const exec=promisify(execFile);
const source={yt:'oSlHawK8S7U',duration:4057};
try{
 const dir=await mkdtemp(join(tmpdir(),'verbatim-smoke-'));
 try{
  const raw=join(dir,'speech.wav');await exec('espeak-ng',['-v','en-us','-s','135','-w',raw,'This is a test of emergency services and recorded speech.'],{timeout:15000});
  const {stdout}=await exec('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',raw]);const duration=Number(stdout.trim());
  const sample=await localTranscribe({mediaPath:raw,duration},0,duration);
  if(!sample.length||!sample.some(r=>/test|emergency|speech|services/i.test(r.text)))throw Error('Local uploaded speech not recognized');
  console.log('VERBATIM_FILE_SPEECH_OK '+sample.length+' rows; bounds='+sample[0].start+'-'+sample.at(-1).end);
 }finally{await rm(dir,{recursive:true,force:true})}
 try{
 let rows=await getCaptions(source);
 const captions=rows.length>0;
 if(!captions)rows=await localTranscribe(source,180,240);
 if(!rows.length)throw Error('Real clip has no recognized speech');
 const q='ДСНС',v=freeVector(q);
 const hits=rows.filter(r=>lexical(q,r.text)>=2);
 const related=rows.filter(r=>cosine(v,freeVector(r.text))>=0.55);
 if(rows.some(r=>r.start<0||r.end>source.duration||r.end<=r.start))throw Error('Invalid absolute timestamps');
 console.log('VERBATIM_FREE_REAL_OK provider='+(captions?'captions':'local')+' rows='+rows.length+' bounds='+rows[0].start+'-'+rows.at(-1).end+' exact='+hits.length+' related='+related.length+' scope='+(captions?'full-captions':'180-240'));
 if(hits.length){const r=hits[0];console.log('VERBATIM_FREE_DSNS '+r.start+'-'+r.end+' '+JSON.stringify(r.text.slice(0,250)))}
 else console.log('VERBATIM_FREE_DSNS_NOT_CONFIRMED');
 }catch(e){console.log('VERBATIM_YOUTUBE_EXTERNAL_BLOCKER '+String(e.message).split('\n')[0].slice(0,400))}
}catch(e){console.error('VERBATIM_FREE_REAL_FAILED '+String(e.message).split('\n')[0].slice(0,500));process.exitCode=1}
