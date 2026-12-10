import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {installReaderBrowserStorage} from './reader-browser-storage.mjs';
process.env.PLAYWRIGHT_BROWSERS_PATH='D:/有声谱/.cache/ms-playwright';
const {chromium}=await import('playwright');
const output='D:/有声谱/artifacts/b2-reader/windows-browser';
const directory=`${output}/zoom-extension`,profile=`${output}/paper-scroll-profile`;
await mkdir(profile,{recursive:true});
const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',viewport:{width:640,height:900},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${directory}`,`--load-extension=${directory}`]});
try{
 await context.addInitScript(installReaderBrowserStorage);
 const page=await context.newPage();await page.goto('http://127.0.0.1:5173/practice.html');
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
 await worker.evaluate(async()=>{const tabs=await chrome.tabs.query({});const tab=tabs.find(tab=>tab.url?.includes('/practice.html'));await chrome.tabs.setZoom(tab.id,2);});
 await page.getByLabel('导入本地曲谱文件',{exact:true}).setInputFiles('D:/有声谱/artifacts/private-samples/6PMV0Adp.yopu.json');
 await page.waitForFunction(()=>{const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);return data.importing?.phase==='ready'&&data.state.ready&&!data.reader.pageInfo.preparing;},null,{timeout:60000});
 const last=page.locator('.reader-paper').first().locator('.reader-beat-hit').last();
 const before=await page.locator('.reader-paper').first().evaluate(paper=>({scrollTop:paper.scrollTop,scrollHeight:paper.scrollHeight,clientHeight:paper.clientHeight}));
 assert(before.scrollHeight>before.clientHeight,'The fixture must actually create an oversized complete staff row');
 await last.evaluate(node=>node.scrollIntoView({block:'center',inline:'nearest'}));await page.waitForTimeout(150);
 const after=await last.evaluate(node=>{const paper=node.closest('.reader-paper'),r=node.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {scrollTop:paper.scrollTop,scrollHeight:paper.scrollHeight,clientHeight:paper.clientHeight,beat:node.ariaLabel,hit:node===hit||node.contains(hit),rect:{top:r.top,bottom:r.bottom},viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio}};});
 assert(after.scrollTop>before.scrollTop);assert(after.hit,'The actual last beat must be reachable through paper and document scrolling');assert(after.rect.top>=0&&after.rect.bottom<=after.viewport.height);
 const session=await context.newCDPSession(page),shot=await session.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});
 await writeFile(`${output}/narrow-200-paper-end.png`,Buffer.from(shot.data,'base64'));await session.detach();
 await writeFile(`${output}/paper-scroll.json`,JSON.stringify({passed:true,kind:'Actual Chromium zoom200% at640px window; oversized whole staff row can scroll to its last exact beat',before,after},null,2));
 console.log(JSON.stringify({passed:true,before,after}));
}finally{await context.close();}
