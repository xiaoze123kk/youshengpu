import {chromium} from 'playwright';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const session=JSON.parse(await readFile('artifacts/native-b0/native-source-session.json','utf8'));
const browser=await chromium.connectOverCDP(session.cdp);
try {
 const page=browser.contexts().flatMap(c=>c.pages()).find(p=>/verification\.html/.test(p.url()));assert(page,'native main reader absent');
 const invoke=(command,args)=>page.evaluate(({command,args})=>window.__TAURI_INTERNALS__.invoke('plugin:practice-native|'+command,args),{command,args});
 const status=await invoke('poll_source',{operationId:session.operationId});
 if(status?.status!=='ready'){console.log(JSON.stringify({status:status?.status||'waiting-for-target-page',operationId:session.operationId}));process.exitCode=2;}
 else {
  const chunks=[];
  for(let index=0;index<status.chunkCount;index++) {
   const chunk=await invoke('read_source_chunk',{operationId:session.operationId,captureId:status.captureId,index});
   chunks.push(Buffer.from(chunk.data,'base64'));
  }
  const raw=Buffer.concat(chunks);assert.equal(raw.length,status.totalBytes);
  try {
  const decoded=await invoke('decode_source_response',{bytes:[...raw],expectedId:session.targetId});
  assert.equal(decoded.metadata.id,session.targetId);assert(decoded.score?.length>0,'source has no playable score');
  const model=await page.evaluate(async decoded=>{
   const {readYopuScore}=await import('/src/sources/yopu/score.ts');
   const {convertYopuScore}=await import('/src/engine/alphatab/yopu.ts');
   const {inspectScore}=await import('/src/engine/alphatab/inspect.ts');
   return inspectScore(convertYopuScore(readYopuScore(new Uint8Array(decoded.score)),decoded.metadata.title),'source.yopu.json').summary;
  },decoded);
  await page.evaluate(async ({metadata,barCount})=>{const {validateYopuCompleteness}=await import('/src/sources/yopu/completeness.ts');validateYopuCompleteness(metadata,barCount);},{metadata:decoded.metadata,barCount:model.barCount});
  await mkdir('artifacts/private-samples',{recursive:true});
  await writeFile(`artifacts/private-samples/yopu-${session.targetId}-native-api.bin`,raw);
  const result={kind:'real Windows native source login, normal response cloning, bounded chunks, Rust Brotli and model conversion',sourceId:session.targetId,operationId:session.operationId,compressedBytes:raw.length,scoreBytes:decoded.score.length,chunkCount:status.chunkCount,title:decoded.metadata.title,barCount:model.barCount,noteCount:model.noteCount,expectedBarCount:decoded.metadata.totalBarNum,trailerBarNum:decoded.metadata.trailerBarNum,status:Number(decoded.metadata.totalBarNum)>model.barCount?'partial-preview':'complete',passed:!(Number(decoded.metadata.totalBarNum)>model.barCount)};
  await writeFile('artifacts/native-b0/real-source-capture.json',JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
  } finally {await invoke('release_source',{operationId:session.operationId,captureId:status.captureId});}
 }
}finally{await browser.close();}
