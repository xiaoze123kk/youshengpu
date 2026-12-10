import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
const {chromium}=await import('playwright');
const directory=path.resolve('artifacts/b0/zoom-extension');
await mkdir(directory,{recursive:true});
await writeFile(path.join(directory,'manifest.json'),JSON.stringify({manifest_version:3,name:'有声谱独立测试缩放控制',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await writeFile(path.join(directory,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const context=await chromium.launchPersistentContext(path.resolve('artifacts/b0/zoom-profile'),{
 headless:true,channel:'chromium',viewport:{width:1440,height:1000},ignoreDefaultArgs:['--disable-extensions'],
 args:[`--disable-extensions-except=${directory}`,`--load-extension=${directory}`],
});
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker',{timeout:15000});
 const page=await context.newPage();await page.goto(process.argv[2]||'http://127.0.0.1:5173/verification.html');
 await page.getByRole('button',{name:'原创验证曲',exact:true}).click();
 await page.waitForFunction(()=>{const node=document.querySelector('details pre');return node&&JSON.parse(node.textContent).systems>0;},{},{timeout:30000});
 const base=await page.evaluate(()=>({width:innerWidth,dpr:devicePixelRatio}));
 const results=[];
 for(const zoom of [.8,1,1.25,1.5,2,1]){
  const zoomResult=await worker.evaluate(async value=>{
   const tabs=await chrome.tabs.query({});const tab=tabs.find(t=>t.url?.includes('verification.html'));
   if(!tab)throw new Error('独立测试页不存在');await chrome.tabs.setZoom(tab.id,value);return chrome.tabs.getZoom(tab.id);
  },zoom);
  await page.waitForTimeout(700);
  const state=await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth>innerWidth+1,
   controls:[...document.querySelectorAll('button,select,input')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.left< -1||r.right>innerWidth+1);}).map(e=>e.ariaLabel||e.textContent)}));
  assert(Math.abs(zoomResult-zoom)<.001);assert(Math.abs(state.width-base.width/zoom)<3,'布局宽度未随真实浏览器缩放改变');
  assert(Math.abs(state.dpr-base.dpr*zoom)<.02,'DPR未反映真实浏览器缩放');assert(!state.overflow);assert.equal(state.controls.length,0);
  results.push({zoom:zoomResult,...state});
 }
 await writeFile('artifacts/b0/real-browser-zoom.json',JSON.stringify({kind:'actual browser tab zoom via chrome.tabs.setZoom in isolated test profile',base,results,passed:true},null,2));
 console.log(JSON.stringify({passed:true,kind:'actual browser zoom',results}));
}finally{await context.close();}
