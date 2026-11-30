import {transcribeYouTube,embedOpenAI} from './openai.mjs';
import {lexical,cosine} from './public/core.mjs';
const key=process.env.OPENAI_API_KEY;
const source={yt:'oSlHawK8S7U',duration:4057};
const q='ДСНС';
try{
 if(!key)throw Error('Missing OpenAI key');
 const [embeddingCheck,audioCheck]=await Promise.allSettled([embedOpenAI([q],key),transcribeYouTube(source,0,180,key)]);
 for(const [name,result] of [['embedding',embeddingCheck],['audio',audioCheck]])console.log('VERBATIM_CHECK '+name+' '+(result.status==='fulfilled'?'OK':'FAILED '+String(result.reason?.message||result.reason).slice(0,500)));
 if(embeddingCheck.status==='rejected'||audioCheck.status==='rejected')throw Error('Independent provider checks failed');
 const [query]=embeddingCheck.value;
 let total=0,match=null,best=-1;
 for(let start=0;start<source.duration;start+=180){
  const end=Math.min(start+180,source.duration);
  const rows=start===0?audioCheck.value:await transcribeYouTube(source,start,end,key);
  if(rows.some(r=>r.start<start||r.end>end||r.end<=r.start))throw Error('Bad absolute timestamp');
  total+=rows.length;
  if(rows.length){
   const vectors=await embedOpenAI(rows.map(r=>r.text),key);
   for(let i=0;i<rows.length;i++){
    const score=cosine(query,vectors[i]);best=Math.max(best,score);
    if(lexical(q,rows[i].text)>=2&&!match)match=rows[i];
   }
  }
  console.log('VERBATIM_SMOKE_PROGRESS '+end+'/'+source.duration+' rows='+total+' exact='+Number(!!match));
  if(match)break;
 }
 if(!total)throw Error('No speech found');
 if(!match)throw Error('No literal DSNS match in full transcript; best semantic score='+best.toFixed(3));
 const a=Math.max(0,Math.floor(match.start)-8),b=Math.min(source.duration,Math.ceil(match.end)+8);
 const repeat=await transcribeYouTube(source,a,b,key);
 const confirmed=repeat.find(r=>lexical(q,r.text)>=2&&r.start<=match.end+5&&r.end>=match.start-5);
 if(!confirmed)throw Error('DSNS timestamp or wording could not be reproduced');
 console.log('VERBATIM_REAL_CLIP_OK rows='+total+' exact_hit='+match.start.toFixed(2)+'-'+match.end.toFixed(2)+' repeat='+confirmed.start.toFixed(2)+'-'+confirmed.end.toFixed(2)+' text='+JSON.stringify(match.text.slice(0,250)));
}catch(e){console.error('VERBATIM_REAL_CLIP_FAILED '+String(e.message).slice(0,500));process.exitCode=1}
