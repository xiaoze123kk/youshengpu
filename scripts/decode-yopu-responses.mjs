import {readFile,writeFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {brotliDecompressSync} from 'node:zlib';
import {decodeYopuResponse} from '../src/sources/yopu/response.ts';

const directory=new URL('../artifacts/private-samples/',import.meta.url);
const files=(await readdir(directory)).filter(name=>/^yopu-[A-Za-z0-9]{8}-api\.bin$/.test(name));
const records=[];
for(const file of files){
  const id=file.slice(5,13);
  try{
    const bytes=await readFile(new URL(file,directory));
    const {metadata,score}=decodeYopuResponse(bytes,id,data=>new Uint8Array(brotliDecompressSync(data,{maxOutputLength:8*1024*1024})));
    const fields=['id','title','artist','format','type','bpm','timeSignature','key','capo','author','creationTime','lastModifiedTime'];
    const publicMetadata=Object.fromEntries(fields.filter(key=>key in metadata).map(key=>[key,metadata[key]]));
    const document={schema:'youshengpu.source.yopu',version:1,source:{provider:'yopu',id,url:`https://yopu.co/view/${id}`},metadata:publicMetadata,content:score?{encoding:'base64',format:'yopu-internal',data:Buffer.from(score).toString('base64')}:null,rawResponse:{file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')},playbackImportVerified:false};
    await writeFile(new URL(`${id}.yopu.json`,directory),JSON.stringify(document,null,2));
    records.push({id,title:metadata.title,sourceFormat:metadata.format,bytes:bytes.length,scoreBytes:score?.length??0,file:`${id}.yopu.json`,status:'decoded-container',playbackImportVerified:false});
  }catch(error){records.push({id,status:'failed',reason:error.message});}
}
await writeFile(new URL('yopu-api-downloads.json',directory),JSON.stringify({schemaVersion:1,updatedAt:new Date().toISOString(),scope:'Normally loaded responses from the authorized My Scores collection; no cookies or tokens stored',records},null,2));
console.log(JSON.stringify(records.map(({id,title,scoreBytes,status,reason})=>({id,title,scoreBytes,status,reason})),null,2));
if(records.some(record=>record.status==='failed'))process.exitCode=1;
