import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
process.env.TEMP=process.env.TMP=path.resolve('.cache/test-temp');
await mkdir(process.env.TEMP,{recursive:true});
const {chromium}=await import('playwright');
const output=path.resolve('artifacts/sidebar-scroll');await mkdir(output,{recursive:true});
const extension=path.resolve('.cache/scroll-blank-zoom-extension');await mkdir(extension,{recursive:true});
await writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'阅读滚动后台验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const profile=await mkdtemp(path.resolve('.cache/scroll-blank-profile-'));
const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',viewport:{width:1920,height:870},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio']});
const results=[],errors=[];
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),page=await context.newPage();
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(process.env.YOUSHENGPU_TEST_URL||'http://127.0.0.1:5173/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await page.getByRole('heading',{name:'午后散步',exact:true}).waitFor();
 const ready=()=>page.waitForFunction(()=>{
  const info=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);
  return info.document&&info.reader.requestedRevision===info.reader.layout?.revision&&!info.reader.pageInfo.preparing;
 });await ready();
 const baseDpr=await page.evaluate(()=>devicePixelRatio);
 const zoom=async factor=>{
  const actual=await worker.evaluate(async({url,factor})=>{const tab=(await chrome.tabs.query({})).find(tab=>tab.url===url);await chrome.tabs.setZoom(tab.id,factor);return chrome.tabs.getZoom(tab.id);},{url:page.url(),factor});
  assert(Math.abs(actual-factor)<.001);return actual;
 };
 const measure=()=>page.evaluate(()=>{
  const reader=document.querySelector('.reader-view'),column=document.querySelector('.score-column'),sidebar=document.querySelector('.practice-sidebar');
  const r=reader.getBoundingClientRect(),c=column.getBoundingClientRect();
  const info=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).reader;
  return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scrollY,documentHeight:document.documentElement.scrollHeight,
   readerTop:r.top,readerBottom:r.bottom,columnTop:c.top,columnBottom:c.bottom,sticky:getComputedStyle(column).position,
   sidebarTop:sidebar.getBoundingClientRect().top,sidebarBottom:sidebar.getBoundingClientRect().bottom,sidebarScrollTop:sidebar.scrollTop,sidebarScrollHeight:sidebar.scrollHeight,sidebarClientHeight:sidebar.clientHeight,
   readerScrollTop:reader.scrollTop,readerScrollHeight:reader.scrollHeight,readerClientHeight:reader.clientHeight,
   overflow:document.documentElement.scrollWidth>innerWidth+1,
   completeBars:JSON.stringify(info.pages.flatMap(p=>p.barIndices))===JSON.stringify(info.modelBarIndices),
   clipped:[...document.querySelectorAll('.practice-header button,.playback-settings select,.playback-settings input,.reading-tools select,.score-scale-control input,.page-controls button')].filter(e=>{const box=e.getBoundingClientRect();return box.width>0&&(box.left< -1||box.right>innerWidth+1);}).map(e=>e.ariaLabel||e.textContent)};
 });
 for(const width of [1920,960,600]){
  await zoom(1);await page.setViewportSize({width,height:870});
  for(const factor of [.8,1,1.25,1.5,2,1]){
   const actual=await zoom(factor);await page.waitForTimeout(350);await ready();
   for(const mode of ['单页','双页']){
    await page.getByRole('button',{name:mode,exact:true}).click();await ready();
    await page.getByRole('region',{name:'曲谱阅读区'}).evaluate(e=>{e.scrollTop=(e.scrollHeight-e.clientHeight)*.35;});
    const readerScroll=await page.locator('.reader-view').evaluate(e=>e.scrollTop);
    await page.locator('.practice-sidebar').evaluate(e=>{e.scrollTop=e.scrollHeight;});
    await page.locator('.sidebar-footnote').hover();await page.mouse.wheel(0,500);
    await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));await page.waitForTimeout(100);
    const state=await measure();assert(Math.abs(state.width-width/factor)<3);assert(Math.abs(state.dpr-baseDpr*factor)<.02);
    assert(!state.overflow);assert(state.completeBars);assert.deepEqual(state.clipped,[]);
    assert.equal(state.scrollY,0,'整页不能随设置栏滚动');assert(state.documentHeight<=state.height+1);
    assert(Math.abs(state.readerScrollTop-readerScroll)<1,'侧栏滚动不能改变谱面滚动位置');
    assert(state.columnTop>=0&&state.columnBottom<=state.height+1);assert(state.sidebarTop>=0&&state.sidebarBottom<=state.height+1);
    if(state.sidebarScrollHeight>state.sidebarClientHeight+1)assert(state.sidebarScrollTop>0,'超高设置应在侧栏内滚动');
    if(state.width>850)assert(state.readerBottom>=state.height-20,`谱面底部出现空白：${JSON.stringify(state)}`);
    for(const selector of ['.score-scale-control','.page-controls']){
     const element=page.locator(selector);await element.scrollIntoViewIfNeeded();
     const box=await element.boundingBox(),side=await page.locator('.practice-sidebar').boundingBox();
     assert(box.y>=side.y-1&&box.y+box.height<=side.y+side.height+1,'设置底部操作应可滚动到达');
    }
    await page.locator('.compact-playback button').scrollIntoViewIfNeeded();
    await page.getByRole('region',{name:'曲谱阅读区'}).scrollIntoViewIfNeeded();
    if(factor===1&&mode==='单页'){
     await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
     await page.screenshot({path:path.join(output,`${width}-independent-scroll.png`)});
    }
    await page.getByRole('button',{name:'收起侧栏',exact:true}).click();await ready();
    const closed=await measure();assert.equal(closed.scrollY,0);assert(closed.documentHeight<=closed.height+1);assert(closed.readerBottom>=closed.height-20);
    await page.getByRole('button',{name:'曲库与设置',exact:true}).click();await ready();
    results.push({baseWidth:width,zoom:actual,mode,...state});console.log(`PASS ${width}px ${factor*100}% ${mode}：滚动后底部与控件可达`);
   }
  }
 }
 for(const factor of [1.5,.8,2,1.25,1])await zoom(factor);
 await page.waitForTimeout(350);await ready();assert.deepEqual(errors,[]);
 await writeFile(path.join(output,'verification.json'),JSON.stringify({passed:true,kind:'独立后台 Chromium，chrome.tabs.setZoom 真实浏览器缩放；页面不滚动、侧栏与谱面独立滚动，含侧栏开关；无 DPR 补偿功能',results},null,2));
}finally{await context.close();}
