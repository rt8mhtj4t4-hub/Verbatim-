import {getCaptions,localTranscribe,freeVector} from './free.mjs';
import {lexical,cosine} from './public/core.mjs';
const source={yt:'oSlHawK8S7U',duration:4057};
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
}catch(e){console.error('VERBATIM_FREE_REAL_FAILED '+String(e.message).split('\n')[0].slice(0,500));process.exitCode=1}
