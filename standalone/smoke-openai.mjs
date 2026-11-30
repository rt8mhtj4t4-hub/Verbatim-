import {transcribeYouTube,embedOpenAI} from './openai.mjs';
import {lexical} from './public/core.mjs';
const key=process.env.OPENAI_API_KEY;
const source={yt:'oSlHawK8S7U',duration:4057};
try{
 const rows=await transcribeYouTube(source,180,360,key);
 if(!rows.length)throw Error('No speech in test clip');
 const vectors=await embedOpenAI(['ДСНС',...rows.slice(0,5).map(r=>r.text)],key);
 console.log('VERBATIM_REAL_CLIP_OK rows='+rows.length+' vectors='+vectors.length+' bounds='+rows[0].start+'-'+rows.at(-1).end+' exact_hits='+rows.filter(r=>lexical('ДСНС',r.text)>0).length);
}catch(e){console.error('VERBATIM_REAL_CLIP_FAILED '+e.message);process.exitCode=1}
