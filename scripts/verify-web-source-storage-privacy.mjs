import assert from 'node:assert/strict';
import {mkdir,writeFile,unlink} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

// Probe only a disposable marker; never read source cookies or login files.
const marker=path.resolve('.cache',`source-access-probe-${randomUUID()}.txt`);
await mkdir(path.dirname(marker),{recursive:true});
await writeFile(marker,'non-sensitive-source-access-probe');
try{
 const paths=[`/.cache/${path.basename(marker)}`,`/@fs/${marker.replaceAll('\\','/')}`];
 const results=[];
 for(const pathname of paths){
  const response=await fetch(`http://127.0.0.1:5173${pathname}`);
  results.push({route:pathname.startsWith('/@fs/')?'absolute-file':'project-file',status:response.status});
  assert.equal(response.status,403,'Source cache files must not be publicly served');
 }
 await mkdir('artifacts/web-source',{recursive:true});
 const report={passed:true,kind:'Non-sensitive disposable cache marker; no login files read',results};
 await writeFile('artifacts/web-source/storage-privacy.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
}finally{await unlink(marker);}
