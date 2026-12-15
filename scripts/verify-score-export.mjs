import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {PDFDocument} from 'pdf-lib';
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
process.env.TEMP=process.env.TMP=path.resolve('.cache/test-temp');await mkdir(process.env.TEMP,{recursive:true});
const {chromium}=await import('playwright'),output=path.resolve('artifacts/export');await mkdir(output,{recursive:true});
const extension=path.resolve('.cache/export-zoom-extension');await mkdir(extension,{recursive:true});
await writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'曲谱导出缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const profile=await mkdtemp(path.resolve('.cache/export-zoom-profile-'));
const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',viewport:{width:1440,height:1000},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio']});
function unzip(bytes){const files=new Map();let offset=0;while(bytes.readUInt32LE(offset)===0x04034b50){const size=bytes.readUInt32LE(offset+18),nameSize=bytes.readUInt16LE(offset+26),start=offset+30+nameSize+bytes.readUInt16LE(offset+28);assert(bytes.readUInt16LE(offset+6)&0x800);files.set(bytes.subarray(offset+30,offset+30+nameSize).toString('utf8'),bytes.subarray(start,start+size));offset=start+size;}return files;}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),errors=[],results=[],performance=[];
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),page=await context.newPage();page.setDefaultTimeout(120000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5173/');await page.locator('.library-view[data-loading=false][data-indexing=false]').waitFor();
 const samples=JSON.parse(await readFile('public/local-library/index.json','utf8'));assert.equal(samples.length,27);
 await page.getByRole('button',{name:'导入导出曲谱',exact:true}).click();
 await page.getByRole('button',{name:'导出全部（27 首）',exact:true}).waitFor();
 const cdp=await context.newCDPSession(page);await cdp.send('Performance.enable');
 async function download(format){
  let peakHeap=0;const poll=setInterval(()=>{void cdp.send('Performance.getMetrics').then(({metrics})=>{peakHeap=Math.max(peakHeap,metrics.find(x=>x.name==='JSHeapUsedSize')?.value??0);}).catch(()=>{});},500);
  const heartbeat=setInterval(()=>{void page.locator('.export-feedback').innerText().then(text=>console.log('PROGRESS',text)).catch(()=>{});},10000);const start=Date.now();try{const pending=page.waitForEvent('download',{timeout:600000});await page.getByRole('button',{name:'导出全部（27 首）',exact:true}).click();const failed=page.locator('.export-feedback.has-error').waitFor({timeout:600000}).then(async()=>{throw new Error(await page.locator('.export-feedback').innerText());});const file=await Promise.race([pending,failed]);await file.saveAs(path.join(output,format+'.zip'));await page.getByText('文件已生成，已发起下载',{exact:true}).waitFor();const bytes=await readFile(path.join(output,format+'.zip'));performance.push({format,milliseconds:Date.now()-start,bytes:bytes.length,peakJsHeapBytes:peakHeap});console.log('PASS',format,performance.at(-1));return unzip(bytes);}finally{clearInterval(poll);clearInterval(heartbeat);}
 }
 const originals=await download('real-originals'),manifest=JSON.parse(originals.get('manifest.json'));assert.equal(manifest.scores.length,27);const expected=new Set(await Promise.all(samples.map(async s=>hash(await readFile(`artifacts/private-samples/${s.id}.yopu.json`)))));for(const [name,bytes] of originals)if(name!=='manifest.json')assert(expected.has(hash(bytes)));
 await page.getByRole('radio',{name:'PDF',exact:true}).check();const pdfs=await download('real-pdfs');assert.equal(pdfs.size,27);const pdfResults=[];
 for(const [name,bytes] of pdfs){const pdf=await PDFDocument.load(bytes);assert(pdf.getPageCount()>0);for(const sheet of pdf.getPages()){assert(Math.abs(sheet.getWidth()-595.276)<.01);assert(Math.abs(sheet.getHeight()-841.89)<.01);}await writeFile(path.join(output,name),bytes);pdfResults.push({name,pages:pdf.getPageCount(),bytes:bytes.length});}
 const zoom=async factor=>worker.evaluate(async({url,factor})=>{const tab=(await chrome.tabs.query({})).find(t=>t.url===url);await chrome.tabs.setZoom(tab.id,factor);return chrome.tabs.getZoom(tab.id);},{url:page.url(),factor});
 for(const width of [1440,960,600]){
  await zoom(1);await page.setViewportSize({width,height:1000});
  for(const factor of [.8,1,1.25,1.5,2]){
   assert(Math.abs(await zoom(factor)-factor)<.001);await page.waitForTimeout(350);
   const state=await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth>innerWidth+1}));assert(!state.overflow);assert(Math.abs(state.width-width/factor)<3);
   for(const control of await page.locator('.import-view button,.import-view select,.import-view input,.import-view h1,.import-view h2,.practice-rail button').filter({visible:true}).all()){
    await control.scrollIntoViewIfNeeded();const box=await control.boundingBox();assert(box&&box.x>=-1&&box.x+box.width<=state.width+1&&box.y>=-1&&box.y+box.height<=state.height+1,JSON.stringify({width,factor,box,label:await control.textContent()}));
   }
   results.push({baseWidth:width,zoom:factor,...state});console.log('PASS zoom',width,factor);
   if(width!==960&&(factor===1||factor===2)){await page.locator('.export-section').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,`workspace-${width}-${factor*100}.png`)});}
  }
 }
 for(const factor of [2,.8,1.5,1.25,1]){await zoom(factor);await page.waitForTimeout(300);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
 await zoom(1);await page.setViewportSize({width:1440,height:1000});await page.locator('.import-view').evaluate(e=>e.scrollTop=0);await page.screenshot({path:path.join(output,'workspace-desktop.png')});
 assert.deepEqual(errors,[]);await writeFile(path.join(output,'verification.json'),JSON.stringify({passed:true,kind:'后台 Chromium，chrome.tabs.setZoom 真实浏览器缩放，无 DPR 补偿',originals:27,pdfs:pdfResults,performance,zooms:results,continuousZooms:[200,80,150,125,100],errors},null,2));
}finally{await context.close();}
