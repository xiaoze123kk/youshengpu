import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {installReaderBrowserStorage} from './reader-browser-storage.mjs';
process.env.PLAYWRIGHT_BROWSERS_PATH='D:/有声谱/.cache/ms-playwright';
const {chromium}=await import('playwright'),browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),output='D:/有声谱/artifacts/b2-reader/windows-browser';
const suffix=process.argv.includes('--red')?'red':'green';
try{
 await page.addInitScript(installReaderBrowserStorage);await page.goto('http://127.0.0.1:5173/practice.html');
 await page.getByLabel('导入本地曲谱文件',{exact:true}).setInputFiles('D:/有声谱/artifacts/private-samples/6PMV0bzp.yopu.json');
 await page.waitForFunction(()=>{const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);return data.importing?.phase==='ready'&&data.state.ready&&!data.reader.pageInfo.preparing;},null,{timeout:60000});
 await page.getByLabel('播放进度',{exact:true}).evaluate(input=>{input.value='5001';input.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.waitForFunction(()=>{const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);return data.state.position?.barIndex===1&&data.state.position?.beatIndex===4&&!data.reader.pageInfo.preparing;},null,{timeout:10000});
 const evidence=await page.evaluate(()=>{const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent),marker=document.querySelector('.reader-current-beat');return {position:data.state.position,info:data.reader.pageInfo,markers:document.querySelectorAll('.reader-current-beat').length,markerWidth:marker?.getBoundingClientRect().width??0,markerSpan:marker?Number.parseFloat(marker.style.width):0,markerId:marker?.getAttribute('data-beat-id'),currentNotes:document.querySelectorAll('.reader-note-current').length,busy:document.querySelector('.reader-view').getAttribute('aria-busy')};});
 await writeFile(`${output}/sustain-${suffix}.json`,JSON.stringify(evidence,null,2));
 await page.locator('.reader-view').scrollIntoViewIfNeeded();const cdp=await page.context().newCDPSession(page),image=await cdp.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});await writeFile(`${output}/sustain-${suffix}.png`,Buffer.from(image.data,'base64'));await cdp.detach();
 assert.equal(evidence.busy,'false');assert(evidence.markers>0&&evidence.markerSpan>0,'A timed tied beat in the visible current bar needs a nonzero geometric cursor span');assert(evidence.markerId,'The cursor must identify its actual sustaining beat');
 console.log(JSON.stringify({passed:true,...evidence}));
}catch(error){await writeFile(`${output}/sustain-${suffix}-failure.json`,JSON.stringify({error:String(error),diagnostics:await page.locator('.practice-diagnostics pre').evaluate(node=>JSON.parse(node.textContent)).catch(()=>null)},null,2));throw error;}finally{await browser.close();}
