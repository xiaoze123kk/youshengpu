import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
process.env.TEMP=process.env.TMP=path.resolve('.cache/test-temp');
await mkdir(process.env.TEMP,{recursive:true});
const {chromium}=await import('playwright');
const directory=path.resolve('.cache/reader-zoom-extension');
await mkdir(directory,{recursive:true});
await writeFile(path.join(directory,'manifest.json'),JSON.stringify({manifest_version:3,name:'有声谱后台阅读验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await writeFile(path.join(directory,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const profile=await mkdtemp(path.resolve('.cache/reader-zoom-profile-'));
const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',viewport:{width:1440,height:900},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${directory}`,`--load-extension=${directory}`]});
const results=[];
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
 const page=await context.newPage();
 await page.goto('http://127.0.0.1:5173/');
 await page.waitForFunction(()=>document.querySelectorAll('#local-scores option').length===28);
 await page.getByLabel('本机已保存曲谱').selectOption({label:'莉莉安'});
 await page.getByRole('button',{name:'打开曲谱',exact:true}).click();
 const ready=()=>page.waitForFunction(()=>{
  const pre=document.querySelector('.practice-diagnostics pre');if(!pre)return false;
  const info=JSON.parse(pre.textContent);return info.document&&info.reader.requestedRevision===info.reader.layout?.revision&&!info.reader.pageInfo.preparing;
 });
 await ready();
 await page.getByRole('button',{name:'双页',exact:true}).click();await ready();
 const baseDpr=await page.evaluate(()=>devicePixelRatio);
 for(const baseWidth of [1440,960]){
  await page.setViewportSize({width:baseWidth,height:900});
  for(const zoom of [.8,1,1.25,1.5,2,1]){
   const actualZoom=await worker.evaluate(async zoom=>{
    const tabs=await chrome.tabs.query({});const tab=tabs.find(tab=>tab.url==='http://127.0.0.1:5173/');
    await chrome.tabs.setZoom(tab.id,zoom);return chrome.tabs.getZoom(tab.id);
   },zoom);
   await page.waitForTimeout(350);await ready();
   await page.evaluate(()=>window.scrollTo(0,0));
   const state=await page.evaluate(()=>{
    const reader=document.querySelector('.reader-view'),transport=document.querySelector('.practice-transport');
    const info=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).reader;
    return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,columns:info.pageInfo.columns,pageCount:info.pageInfo.pageCount,
     canScroll:reader.scrollHeight>reader.clientHeight+100,readerBottom:reader.getBoundingClientRect().bottom,transportTop:transport.getBoundingClientRect().top,transportBottom:transport.getBoundingClientRect().bottom,
     overflow:document.documentElement.scrollWidth>innerWidth+1,
     controls:[...document.querySelectorAll('.practice-header button,.score-actions button,.reading-tools select,.page-controls button,.practice-transport button,.practice-transport select')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.left< -1||r.right>innerWidth+1);}).map(e=>e.ariaLabel||e.textContent),
     completeBars:JSON.stringify(info.pages.flatMap(page=>page.barIndices))===JSON.stringify(info.modelBarIndices)};
   });
   assert(Math.abs(actualZoom-zoom)<.001);assert(Math.abs(state.width-baseWidth/zoom)<3,'真实缩放必须改变布局视口');assert(Math.abs(state.dpr-baseDpr*zoom)<.02,'真实缩放必须改变 DPR');
   assert(!state.overflow);assert.deepEqual(state.controls,[]);assert(state.completeBars,'分页必须保留全部小节');assert(state.canScroll);
   assert(state.readerBottom<=state.transportTop+1,'播放栏不得遮住阅读区');
   if(state.width>850&&state.height>=700)assert(state.transportBottom<=state.height+1,'正常桌面播放栏应在视口内');
   const region=page.getByRole('region',{name:'曲谱阅读区'});
   await region.evaluate(e=>{e.scrollTop=e.scrollHeight;});await page.waitForTimeout(100);await ready();
   await page.getByRole('button',{name:'回到播放处',exact:true}).click();await ready();
   for(const selector of ['.reading-mode-buttons','.practice-transport','.page-controls'])await page.locator(selector).scrollIntoViewIfNeeded();
   await page.evaluate(()=>window.scrollTo(0,0));
   if(zoom===1)await page.screenshot({path:`artifacts/reader-real-zoom-${baseWidth}.png`,fullPage:true});
   results.push({baseWidth,zoom:actualZoom,...state});console.log(`PASS ${baseWidth}px ${zoom*100}%: ${state.columns}列, ${state.pageCount}页, 滚动与控件通过`);
  }
 }
 await writeFile('artifacts/reader-real-zoom.json',JSON.stringify({kind:'真实浏览器缩放：独立无界面 Chromium chrome.tabs.setZoom；无 DPR 补偿功能',results,passed:true},null,2));
}finally{await context.close();}
