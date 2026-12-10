
import {mkdir,writeFile} from 'node:fs/promises';
import {decodeYopuResponse} from '../src/sources/yopu/response.ts';
import {brotliDecompressSync} from 'node:zlib';
import path from 'node:path';
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
const {chromium}=await import('playwright');
const browser=await chromium.launch({headless:true});
const context=await browser.newContext();
const page=await context.newPage();
const id='6PMV0bzp',responses=[];
let validated=false; const network=[]; page.on('response',r=>{const u=new URL(r.url());network.push({host:u.hostname,status:r.status(),type:r.headers()['content-type']});});
page.on('response',async response=>{
  try{
    if(new URL(response.url()).hostname!=='yopu.co'||!(response.headers()['content-type']||'').includes('application/octet-stream'))return;
    const bytes=await response.body();
    if(bytes.length>2*1024*1024)return;
    try{
      const pack=decodeYopuResponse(bytes,id,data=>new Uint8Array(brotliDecompressSync(data,{maxOutputLength:8*1024*1024})));
      responses.push({status:response.status(),bytes:bytes.length,hasScore:!!pack.score,format:pack.metadata.format});
      validated=!!pack.score;
    }catch(error){responses.push({status:response.status(),bytes:bytes.length,error:error.message});}
  }catch(error){responses.push({error:error.message});}
});
try{
  await page.goto(`https://yopu.co/view/${id}`,{waitUntil:'domcontentloaded',timeout:30000});
  const deadline=Date.now()+20000;
  while(!responses.length&&Date.now()<deadline)await page.waitForTimeout(250);
  const state={kind:'isolated anonymous headless source visit; no existing user profile',validated,responses,url:page.url(),title:await page.title(),bodySummary:(await page.locator('body').innerText()).slice(0,300),network,loginVisible:await page.getByText('登录',{exact:true}).count(),quotaVisible:await page.getByText(/今日.*额度.*用完/).count()};
  await mkdir('artifacts/b0',{recursive:true});await writeFile('artifacts/b0/yopu-anonymous-source.json',JSON.stringify(state,null,2));console.log(JSON.stringify(state));
}finally{await context.close();await browser.close();}
