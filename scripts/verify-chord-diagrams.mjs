import {mkdir,mkdtemp,writeFile,readFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {setScoreScale} from './score-scale-test-control.mjs';

process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
process.env.TEMP=process.env.TMP=path.resolve('.cache/test-temp');
await mkdir(process.env.TEMP,{recursive:true});
const {chromium}=await import('playwright');
const output=path.resolve('artifacts/chord-style');await mkdir(output,{recursive:true});
const directory=path.resolve('.cache/chord-zoom-extension');await mkdir(directory,{recursive:true});
await writeFile(path.join(directory,'manifest.json'),JSON.stringify({manifest_version:3,name:'和弦图后台缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await writeFile(path.join(directory,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const profile=await mkdtemp(path.resolve('.cache/chord-zoom-profile-'));
const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',viewport:{width:1440,height:900},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${directory}`,`--load-extension=${directory}`,'--mute-audio']});
const results={sourceSamples:[],browserZoom:[],scoreScale:[],rapidZoom:null};
const baseURL=process.env.YOUSHENGPU_TEST_URL||'http://127.0.0.1:5173/';
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(baseURL);
 const ready=async()=>{
  await page.waitForFunction(()=>{
   const pre=document.querySelector('.practice-diagnostics pre');if(!pre)return false;
   const info=JSON.parse(pre.textContent);return info.document&&info.reader.requestedRevision===info.reader.layout?.revision&&!info.reader.pageInfo.preparing&&!document.querySelector('[aria-busy="true"]');
  });
 };
 const inspect=()=>page.evaluate(()=>{
  const diagrams=[...document.querySelectorAll('.reader-fragment .yopu-chord')];
  const unstyled=[...document.querySelectorAll('.reader-fragment svg text[text-anchor="middle"]')].filter(e=>e.style.fontSize==='10px'&&e.style.fontFamily==='Arial, sans-serif'&&e.style.getPropertyValue('dominant-baseline')==='hanging').length;
  const partial=[],visible=[];
  for(const element of diagrams){
   const box=element.getBoundingClientRect(),slice=element.closest('.reader-page-slice').getBoundingClientRect(),paper=element.closest('.reader-paper').getBoundingClientRect();
   if(box.bottom>slice.top+1&&box.top<slice.bottom-1){
    visible.push(element.textContent);
    if(box.top<slice.top-1||box.bottom>slice.bottom+1||box.left<paper.left-1||box.right>paper.right+1)partial.push({name:element.textContent,top:box.top-slice.top,bottom:box.bottom-slice.bottom,left:box.left-paper.left});
   }
  }
  const reader=document.querySelector('.reader-view'),transport=document.querySelector('.practice-transport'),column=document.querySelector('.score-column');
  const info=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);
  return {width:innerWidth,dpr:devicePixelRatio,unstyled,diagrams:diagrams.length,visible:visible.length,names:[...new Set(visible)],partial,
   colors:diagrams.every(e=>getComputedStyle(e.querySelector('.yopu-chord-name')).fill==='rgb(205, 92, 92)'),
   overflow:document.documentElement.scrollWidth>innerWidth+1,readerBottom:reader.getBoundingClientRect().bottom,readerLimit:transport?transport.getBoundingClientRect().top:column.getBoundingClientRect().bottom,
   controls:[...document.querySelectorAll('.score-actions button,.reading-tools select,.score-scale-control input,.score-scale-control output,.compact-playback button,.playback-settings input,.playback-settings select,.practice-transport button,.practice-transport select')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.left< -1||r.right>innerWidth+1);}).map(e=>e.ariaLabel||e.textContent),
   completeBars:JSON.stringify(info.reader.pages.flatMap(p=>p.barIndices))===JSON.stringify(info.reader.modelBarIndices),session:info.state.sessionId};
 });
 const check=state=>{
  assert.equal(state.unstyled,0,'所有引擎和弦图均应完成样式适配');assert(state.visible>0);assert(state.colors);
  assert.deepEqual(state.partial,[],'和弦图不得在分页边缘或纸边裁切');assert(state.completeBars);
  assert(!state.overflow);assert.deepEqual(state.controls,[]);assert(state.readerBottom<=state.readerLimit+1);
 };
 await page.waitForFunction(()=>document.querySelectorAll('#local-scores option').length===28);
 const titles=await page.getByLabel('本机已保存曲谱').locator('option').evaluateAll(es=>es.filter(e=>e.value).map(e=>e.label));
 if(process.argv.includes('--reuse-source-samples'))results.sourceSamples=JSON.parse(await readFile(path.join(output,'source-samples.json'),'utf8'));
 for(const title of process.argv.includes('--reuse-source-samples')?[]:titles){
  await page.getByLabel('本机已保存曲谱').selectOption({label:title});await page.getByRole('button',{name:'打开曲谱',exact:true}).click();
  await page.getByRole('heading',{name:title,exact:true}).waitFor();await ready();
  const state=await inspect();check(state);results.sourceSamples.push({title,...state});console.log(`PASS 真实有谱么样本 ${title}: ${state.visible} 个和弦图`);
 }
 await writeFile(path.join(output,'source-samples.json'),JSON.stringify(results.sourceSamples,null,2));
 await page.getByLabel('本机已保存曲谱').selectOption({label:'莉莉安'});await page.getByRole('button',{name:'打开曲谱',exact:true}).click();await ready();
 await page.getByRole('button',{name:'双页',exact:true}).click();await ready();
 const session=(await inspect()).session,baseDpr=await page.evaluate(()=>devicePixelRatio);
 const zoom=async factor=>{
  const actual=await worker.evaluate(async({factor,url})=>{const tabs=await chrome.tabs.query({}),tab=tabs.find(t=>t.url===url);await chrome.tabs.setZoom(tab.id,factor);return chrome.tabs.getZoom(tab.id);},{factor,url:page.url()});
  assert(Math.abs(actual-factor)<.001);return actual;
 };
 for(const width of [1440,960,600]){
  await zoom(1);await page.setViewportSize({width,height:900});await page.waitForTimeout(350);await ready();
  for(const factor of [.8,1,1.25,1.5,2,1]){
   const actual=await zoom(factor);await page.waitForTimeout(350);await ready();
   const state=await inspect();check(state);assert.equal(state.session,session);assert(Math.abs(state.width-width/factor)<3);assert(Math.abs(state.dpr-baseDpr*factor)<.02);
   for(const selector of ['.reading-mode-buttons','.score-scale-control','.page-controls'])await page.locator(selector).scrollIntoViewIfNeeded();
   await page.evaluate(()=>window.scrollTo(0,0));
   results.browserZoom.push({baseWidth:width,zoom:actual,...state});console.log(`PASS 真实浏览器缩放 ${width}px ${factor*100}%`);
   if(factor===1)await page.screenshot({path:path.join(output,`yopu-${width}.png`),fullPage:true});
  }
 }
 await page.setViewportSize({width:1440,height:900});await zoom(1);await page.waitForTimeout(350);await ready();
 for(const scale of [.75,1,1.25,1.5,2,1]){
  await setScoreScale(page,scale);await page.waitForTimeout(350);await ready();
  const state=await inspect();check(state);assert.equal(state.session,session);results.scoreScale.push({scale,...state});console.log(`PASS 应用谱面缩放 ${scale*100}%`);
 }
 for(const factor of [1.5,.8,2,1.25,1])await zoom(factor);
 await page.waitForTimeout(350);await ready();const state=await inspect();check(state);assert.equal(state.session,session);results.rapidZoom=state;
 assert.deepEqual(errors,[]);
 await page.screenshot({path:path.join(output,'yopu-final.png'),fullPage:true});
 await page.locator('.reader-paper').first().screenshot({path:path.join(output,'yopu-chords-paper.png')});
 await writeFile(path.join(output,'verification.json'),JSON.stringify({passed:true,kind:'独立无界面 Chromium；浏览器真实 tab zoom，应用谱面缩放另行验证；未实现 DPR 补偿开关',...results},null,2));
}finally{await context.close();}
