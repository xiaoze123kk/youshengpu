import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
process.env.TEMP=process.env.TMP=path.resolve('.cache/test-temp');
await mkdir(process.env.TEMP,{recursive:true});
const {chromium}=await import('playwright');
const output=path.resolve('artifacts/reader-browser-zoom');await mkdir(output,{recursive:true});
const extension=path.join(output,'extension');await mkdir(extension,{recursive:true});
await writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'阅读浏览器缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const profile=await mkdtemp(path.resolve('.cache/reader-browser-zoom-'));
const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',viewport:{width:1440,height:900},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio']});
const results=[],errors=[];
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),page=await context.newPage();
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(process.env.YOUSHENGPU_TEST_URL||'http://127.0.0.1:5173/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await page.getByRole('heading',{name:'午后散步',exact:true}).waitFor({timeout:30000});
 const ready=async()=>{await page.waitForFunction(()=>document.querySelector('.reader-view')?.getAttribute('data-reader-preparing')==='false');await page.waitForTimeout(400);};
 const zoom=async factor=>worker.evaluate(async({url,factor})=>{
  const tab=(await chrome.tabs.query({})).find(tab=>tab.url===url);if(!tab)throw Error('测试页不存在');
  await chrome.tabs.setZoom(tab.id,factor);return chrome.tabs.getZoom(tab.id);
 },{url:page.url(),factor});
 const read=()=>page.evaluate(()=>{
  const diagnostics=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent),reader=document.querySelector('.reader-view'),paper=document.querySelector('.reader-paper'),grid=document.querySelector('.reader-fragment .yopu-chord-grid');
  return {revision:diagnostics.reader.requestedRevision,layout:diagnostics.reader.layout,columns:diagnostics.reader.pageInfo.columns,pageCount:diagnostics.reader.pageInfo.pageCount,session:diagnostics.state.sessionId,tick:diagnostics.state.position.playbackTick,innerWidth,innerHeight,dpr:devicePixelRatio,paperWidth:paper.getBoundingClientRect().width,gridWidth:grid.getBoundingClientRect().width,readerWidth:reader.clientWidth,scrollWidth:reader.scrollWidth,overflow:document.documentElement.scrollWidth>innerWidth+1};
 });
 await ready();const initialDpr=await page.evaluate(()=>devicePixelRatio);
 for(const width of [1440,600]){
  await zoom(1);await page.setViewportSize({width,height:900});await ready();
  for(const mode of ['single','double']){
   await zoom(1);await ready();
   const select=page.getByRole('combobox',{name:'阅读方式',exact:true});await select.selectOption(mode);await ready();
   const before=await read();
   for(const factor of [.8,1,1.25,1.5,2,.8,1.5,1.25,1]){
    assert(Math.abs(await zoom(factor)-factor)<.001);await ready();const after=await read();
    assert(Math.abs(after.innerWidth-width/factor)<3,'必须是真实浏览器缩放');assert(Math.abs(after.dpr-initialDpr*factor)<.02);
    assert.equal(after.revision,before.revision,'浏览器缩放不得重新排版');assert.deepEqual(after.layout.systems,before.layout.systems);assert.equal(after.columns,before.columns);assert.equal(after.pageCount,before.pageCount);
    assert.equal(after.session,before.session);assert.equal(after.tick,before.tick);assert(Math.abs(after.paperWidth-before.paperWidth)<1);assert(Math.abs(after.gridWidth-before.gridWidth)<1);assert(!after.overflow);
    if(width===1440&&mode==='single'&&factor===.8)assert(after.readerWidth-after.paperWidth>100,'缩小后应留白');
    // Enlarging the browser keeps full rows in the reader's own scroll region.
    const reachable=await page.locator('.reader-view').evaluate(node=>{node.scrollLeft=node.scrollWidth;const papers=node.querySelector('.reader-spread').querySelectorAll('.reader-paper'),right=papers[papers.length-1].getBoundingClientRect().right,bounds=node.getBoundingClientRect();node.scrollLeft=0;const left=papers[0].getBoundingClientRect().left;return {right,left,viewportRight:bounds.right,viewportLeft:bounds.left};});
    assert(reachable.right<=reachable.viewportRight+2&&reachable.left>=reachable.viewportLeft-2,`完整谱行左右边缘可滚动到达 ${JSON.stringify({width,mode,factor,reachable})}`);
    const next=page.getByRole('button',{name:'下一页',exact:true});await next.scrollIntoViewIfNeeded();assert(await next.isVisible());
    if([.8,1,2].includes(factor))await page.screenshot({path:path.join(output,`${width}-${mode}-${factor}.png`)});
    results.push({width,mode,factor,...after});
   }
  }
 }
 // Explicit layout changes and real window resize still use the available space.
 await page.setViewportSize({width:1440,height:900});await ready();await zoom(.8);await ready();let before=await read();
 await page.getByRole('button',{name:'收起侧栏',exact:true}).click();await ready();let after=await read();assert(after.revision>before.revision);assert(after.layout.width>before.layout.width);
 before=after;await page.getByRole('button',{name:'进入全屏阅读',exact:true}).click();await ready();after=await read();assert(after.revision>before.revision);
 await page.keyboard.press('Escape');await ready();
 before=await read();await page.setViewportSize({width:1200,height:900});await ready();after=await read();assert(after.revision>before.revision);
 assert.deepEqual(errors,[]);
 await writeFile(path.join(output,'verification.json'),JSON.stringify({passed:true,kind:'真实 chrome.tabs.setZoom；后台独立 Chromium；无 DPR 补偿',results,errors},null,2));
 console.log(JSON.stringify({passed:true,checks:results.length,widths:[1440,600],zoom:[80,100,125,150,200],modes:['single','double'],errors}));
}finally{await context.close();}
