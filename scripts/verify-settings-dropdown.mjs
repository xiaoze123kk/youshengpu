import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
process.env.TEMP=process.env.TMP=path.resolve('.cache/test-temp');
await mkdir(process.env.TEMP,{recursive:true});
const {chromium}=await import('playwright');
const output=path.resolve('artifacts/settings-dropdown');await mkdir(output,{recursive:true});
const extension=path.resolve('.cache/settings-dropdown-extension');await mkdir(extension,{recursive:true});
await writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'设置下拉菜单后台验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const profile=await mkdtemp(path.resolve('.cache/settings-dropdown-profile-'));
const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',viewport:{width:1440,height:900},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio']});
const results=[],errors=[];
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),page=await context.newPage();
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(process.env.YOUSHENGPU_TEST_URL||'http://127.0.0.1:5173/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 const ready=()=>page.waitForFunction(()=>document.querySelector('.reader-view')?.getAttribute('data-reader-preparing')==='false');await ready();
 const baseDpr=await page.evaluate(()=>devicePixelRatio);
 const zoom=async factor=>worker.evaluate(async({url,factor})=>{
  const tab=(await chrome.tabs.query({})).find(tab=>tab.url===url);
  await chrome.tabs.setZoom(tab.id,factor);return chrome.tabs.getZoom(tab.id);
 },{url:page.url(),factor});
 for(const width of [1440,960,600]){
  await zoom(1);await page.setViewportSize({width,height:900});
  for(const factor of [.8,1,1.25,1.5,2]){
   assert(Math.abs(await zoom(factor)-factor)<.001);
   await page.waitForTimeout(250);await ready();
   const percent=page.getByRole('spinbutton',{name:'谱面大小百分比'});
   await percent.fill('137');await percent.press('Enter');
   assert.equal(await page.getByRole('slider',{name:'谱面大小'}).inputValue(),'137');
   const inputState=await percent.evaluate(e=>{
    const box=e.getBoundingClientRect(),heading=e.closest('.score-scale-heading').getBoundingClientRect(),label=e.closest('.score-scale-heading').querySelector('label').getBoundingClientRect();
    return {width:innerWidth,inside:box.left>=heading.left&&box.right<=heading.right+1,overlap:box.left<label.right,readable:e.scrollWidth<=e.clientWidth+1};
   });
   assert(inputState.inside&&!inputState.overlap&&inputState.readable,JSON.stringify(inputState));
   for(const name of ['滚动方式','画面移动','阅读方式']){
    const select=page.getByRole('combobox',{name,exact:true});await select.scrollIntoViewIfNeeded();await select.click();
    await page.waitForTimeout(200);
    const state=await select.evaluate(e=>{
     const boxes=[...e.querySelectorAll('option')].map(o=>{const b=o.getBoundingClientRect();return {left:b.left,right:b.right,top:b.top,bottom:b.bottom};});
     return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,open:e.matches(':open'),opacity:getComputedStyle(e,'::picker(select)').opacity,
      overflow:document.documentElement.scrollWidth>innerWidth+1,boxes};
    });
    assert(state.open);assert.equal(state.opacity,'1');assert(!state.overflow);
    assert(Math.abs(state.width-width/factor)<3);assert(Math.abs(state.dpr-baseDpr*factor)<.02);
    for(const b of state.boxes)assert(b.left>=-1&&b.right<=state.width+1&&b.top>=-1&&b.bottom<=state.height+1,JSON.stringify({width,factor,name,...state}));
    if(name==='阅读方式'&&factor===2)await page.screenshot({path:path.join(output,`${width}-200.png`)});
    await page.keyboard.press('Escape');await page.waitForTimeout(180);
    assert.equal(await select.evaluate(e=>getComputedStyle(e,'::picker(select)').display),'none');
    results.push({baseWidth:width,zoom:factor,name,percentInput:inputState,...state});
   }
   console.log(`PASS ${width}px ${factor*100}%：三个下拉面板选项完整可达`);
  }
 }
 // The playback-speed picker commits its value; hiding its owner closes it too.
 const mode=page.getByRole('combobox',{name:'滚动方式',exact:true});await mode.selectOption('free');
 const speed=page.locator('select[aria-label="播放速度"]');await speed.click();await page.waitForTimeout(180);
 await page.getByRole('option',{name:'75%',exact:true}).click();assert.equal(await speed.inputValue(),'0.75');
 await speed.click();await page.getByRole('button',{name:'收起侧栏',exact:true}).click();
 assert.equal(await speed.evaluate(e=>e.matches(':open')),false);
 for(const factor of [1.5,.8,2,1.25,1])await zoom(factor);
 await page.waitForTimeout(250);await ready();assert.deepEqual(errors,[]);
 await writeFile(path.join(output,'verification.json'),JSON.stringify({passed:true,kind:'独立无界面 Chromium，chrome.tabs.setZoom 真实浏览器缩放；无 DPR 补偿',results,errors},null,2));
}finally{await context.close();}
