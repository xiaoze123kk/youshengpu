import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');process.env.TEMP=process.env.TMP=path.resolve('.cache/test-temp');
await mkdir(process.env.TEMP,{recursive:true});const {chromium}=await import('playwright');
const output=path.resolve('artifacts/web-source');await mkdir(output,{recursive:true});const extension=path.resolve('.cache/web-source-zoom-extension');await mkdir(extension,{recursive:true});
await writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'Web来源导入缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));await writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const profile=await mkdtemp(path.resolve('.cache/web-source-zoom-profile-')),context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',viewport:{width:1440,height:900},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio']});
const results=[],errors=[];
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/local-library/index.json',route=>route.fulfill({json:[]}));
 await page.route('**/api/source-import**',route=>route.fulfill({json:route.request().method()==='POST'?{ticket:'zoom'}:route.request().method()==='DELETE'?{}:{status:'pending',needsLogin:true,loginOpened:true,notice:'当前只有 27/99 小节预览，请登录有谱么后读取完整曲谱'}}));
 await page.goto('http://127.0.0.1:5173/');await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'导入导出曲谱',exact:true}).click();await page.getByLabel('有谱么单首曲谱链接').fill('https://yopu.co/view/6PMV0bzp');await page.getByRole('button',{name:'从有谱么导入',exact:true}).click();await page.getByRole('button',{name:'已登录，读取曲谱',exact:true}).waitFor();
 const baseDpr=await page.evaluate(()=>devicePixelRatio),zoom=async factor=>worker.evaluate(async({url,factor})=>{const tab=(await chrome.tabs.query({})).find(tab=>tab.url===url);await chrome.tabs.setZoom(tab.id,factor);return chrome.tabs.getZoom(tab.id);},{url:page.url(),factor});
 for(const width of [1440,960,600]){
  await zoom(1);await page.setViewportSize({width,height:900});
  for(const factor of [.8,1,1.25,1.5,2,1]){
   assert(Math.abs(await zoom(factor)-factor)<.001);await page.waitForTimeout(300);
   const state=await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth>innerWidth+1}));assert(!state.overflow);assert(Math.abs(state.width-width/factor)<3);assert(Math.abs(state.dpr-baseDpr*factor)<.02);
   for(const name of ['打开来源登录窗口','已登录，读取曲谱','取消导入']){const action=page.getByRole('button',{name,exact:true});await action.scrollIntoViewIfNeeded();const b=await action.boundingBox();assert(b.x>=0&&b.x+b.width<=state.width+1&&b.y>=0&&b.y+b.height<=state.height+1);}
   if(factor===2)await page.screenshot({path:path.join(output,`login-actions-${width}-200.png`)});results.push({baseWidth:width,zoom:factor,...state});console.log(`PASS ${width}px ${factor*100}%：来源登录、读取与取消可达`);
  }
 }
 await page.getByRole('button',{name:'取消导入',exact:true}).click();assert.deepEqual(errors,[]);await writeFile(path.join(output,'zoom.json'),JSON.stringify({passed:true,kind:'真实浏览器标签页缩放；登录状态为API替身，不代表真实抓取验收；无DPR补偿',results,errors},null,2));
}finally{await context.close();}
