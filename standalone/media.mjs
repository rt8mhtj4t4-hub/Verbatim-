import {createWriteStream,createReadStream} from 'node:fs';
import {stat,rm,readdir,rename} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join} from 'node:path';
const exec=promisify(execFile);
export const FILE_LIMIT=100*1024*1024;
export const ARCHIVE_MEDIA_LIMIT=250*1024*1024;
export const isFileId=id=>/^file-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
export function mediaPath(dir,id){if(!isFileId(id))throw Error('Invalid file ID');return join(dir,id+'.media')}
export const mimeFor=name=>({'mp3':'audio/mpeg','wav':'audio/wav','m4a':'audio/mp4','aac':'audio/aac','ogg':'audio/ogg','opus':'audio/ogg','flac':'audio/flac','mp4':'video/mp4','mov':'video/quicktime','webm':'video/webm','mkv':'video/x-matroska'}[name.toLowerCase().split('.').pop()]||null);
export async function receiveMedia(req,dir,id){
 const dest=mediaPath(dir,id),tmp=dest+'.tmp';
 let used=0;
 for(const n of await readdir(dir)){if(/^file-.*\.media(?:\.tmp)?$/.test(n))used+=(await stat(join(dir,n))).size}
 const limit=Math.min(FILE_LIMIT,ARCHIVE_MEDIA_LIMIT-used);
 if(limit<=0)throw Error('Недостаточно места для медиафайла');
 let bytes=0;
 const bound=new Transform({transform(chunk,_enc,cb){bytes+=chunk.length;if(bytes>limit)cb(Error('Превышен лимит файла или архива'));else cb(null,chunk)}});
 try{
  await pipeline(req,bound,createWriteStream(tmp,{flags:'wx',mode:0o600}));
  const {stdout}=await exec('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-format_whitelist','mov,mp4,m4a,3gp,3g2,mj2,mp3,wav,ogg,flac,aac,matroska,webm','-select_streams','a:0','-show_entries','stream=codec_type:format=duration','-of','json',tmp],{timeout:15000,maxBuffer:128*1024});
  const info=JSON.parse(stdout),duration=Number(info.format?.duration);
  if(!info.streams?.some(s=>s.codec_type==='audio')||!Number.isFinite(duration)||duration<=0||duration>43200)throw Error('Нет аудиодорожки или неверная длительность');
  await rename(tmp,dest);return {duration:Math.ceil(duration),bytes};
 }catch(e){await rm(tmp,{force:true});throw e}
}
export async function serveMedia(req,res,dir,s){
 const path=mediaPath(dir,s.id),{size}=await stat(path);const headers={'Content-Type':s.mime,'Accept-Ranges':'bytes','Cache-Control':'private, no-store'};
 let start=0,end=size-1,status=200;
 if(req.headers.range){const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);if(!m||(!m[1]&&!m[2])){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}
 if(!m[1])start=Math.max(0,size-Number(m[2]));else{start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]))}
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>end){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}
 status=206;headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
 }
 headers['Content-Length']=end-start+1;res.writeHead(status,headers);if(req.method==='HEAD')return res.end();await pipeline(createReadStream(path,{start,end}),res);
}
