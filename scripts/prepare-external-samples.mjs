import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Public metadata only. Downloaded music remains in ignored artifacts, never in source control.
const repository='https://github.com/CoderLine/alphaTab';
const commit='215f7cb15ece1799898065321a21229493964f4a';
const sources=[
  {sourcePath:'packages/alphatab/test-data/guitarpro5/canon.gp5',file:'guitarpro5-canon.gp5',size:127863,gitBlobSHA1:'ef60758112ffaebe4d0b4c7cc9839b34cae0ce09'},
  {sourcePath:'packages/alphatab/test-data/audio/full-song.gp5',file:'audio-full-song.gp5',size:62543,gitBlobSHA1:'c4322cfcd37c03b713a5bdde144c668e0a0ec7e3'},
  {sourcePath:'packages/alphatab/test-data/guitarpro4/fade-to-black.gp4',file:'guitarpro4-fade-to-black.gp4',size:79651,gitBlobSHA1:'d5fbb549d99a226b89bb2c88db8e7d4efffc537c'},
  {sourcePath:'packages/alphatab/test-data/guitarpro6/serenade.gpx',file:'guitarpro6-serenade.gpx',size:51563,gitBlobSHA1:'788b648b79d6674f6454a0bbd3410251ab845322'},
  {sourcePath:'packages/alphatab/test-data/guitarpro3/effects.gp3',file:'guitarpro3-effects.gp3',size:2436,gitBlobSHA1:'c62c35d8798bd8aaace744f3e226db94b42c05bd'},
  {sourcePath:'packages/alphatab/test-data/guitarpro6/chords.gpx',file:'guitarpro6-chords.gpx',size:25659,gitBlobSHA1:'45f4d1bc30ba225bf4e7e11bba92869c2f278948'},
  {sourcePath:'website/static/files/iron-waltz.gp',file:'files-iron-waltz.gp',size:72703,gitBlobSHA1:'15c11388b581afcd7c57e38a14645d8686e547c7'},
];
const timeoutMilliseconds=20000;
const maxTotalResponseBytes=512*1024;
const project=fileURLToPath(new URL('../',import.meta.url));
const args=process.argv.slice(2);
if(args.length!==0&&(args.length!==2||args[0]!=='--output'||!args[1].trim()))throw new Error('用法：node scripts/prepare-external-samples.mjs [--output <目录>]');
const output=path.resolve(args[1]??path.join(project,'artifacts/external-samples'));
let receivedTotal=0;

async function download(source){
  const sourceURL=`https://raw.githubusercontent.com/CoderLine/alphaTab/${commit}/${source.sourcePath}`;
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),timeoutMilliseconds);
  let reader;
  try{
    const response=await fetch(sourceURL,{signal:controller.signal,redirect:'error'});
    if(!response.ok)throw new Error(`${source.file}：HTTP ${response.status}`);
    const advertised=Number(response.headers.get('content-length'));
    if(advertised>source.size)throw new Error(`${source.file}：响应长度超过固定文件上限`);
    if(!response.body)throw new Error(`${source.file}：响应缺少字节流`);
    reader=response.body.getReader();const chunks=[];let received=0;
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      received+=value.byteLength;receivedTotal+=value.byteLength;
      if(received>source.size||receivedTotal>maxTotalResponseBytes)throw new Error(`${source.file}：下载字节超过固定上限`);
      chunks.push(value);
    }
    if(received!==source.size)throw new Error(`${source.file}：响应长度与官方固定元数据不一致`);
    const bytes=Buffer.concat(chunks,received);
    const gitBlobSHA1=createHash('sha1').update(`blob ${received}\0`).update(bytes).digest('hex');
    if(gitBlobSHA1!==source.gitBlobSHA1)throw new Error(`${source.file}：Git blob 校验失败`);
    // No response bytes reach disk before exact length and upstream blob verification succeed.
    await writeFile(path.join(output,source.file),bytes);
    return {...source,sourceURL,sha256:createHash('sha256').update(bytes).digest('hex'),gitBlobVerified:true};
  }catch(error){
    controller.abort();await reader?.cancel().catch(()=>{});throw error;
  }finally{clearTimeout(timeout);}
}

await mkdir(output,{recursive:true});
const entries=[];
for(const source of sources)entries.push(await download(source));
const manifest={schemaVersion:1,kind:'Pinned official external fixtures for local validation',repository,commit,
  collectedAt:new Date().toISOString(),timeoutMilliseconds,maxTotalResponseBytes,receivedTotal,
  verification:'Exact byte length and Git blob SHA-1 checked before each file write; SHA-256 recorded.',
  scope:'Download provenance only; no new parser, rendering, playback or native acceptance assertions.',
  upstreamLicenseNoticeURL:`https://github.com/CoderLine/alphaTab/blob/${commit}/LICENSE`,entries};
const manifestPath=path.join(output,'provenance.json');
await writeFile(manifestPath,JSON.stringify(manifest,null,2));
console.log(JSON.stringify({passed:true,files:entries.length,bytes:receivedTotal,output,manifest:manifestPath}));
