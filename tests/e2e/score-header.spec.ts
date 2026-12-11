import {test,expect,chromium,type Page} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

async function inspect(page:Page){
 return page.locator('.reader-fragment svg').filter({has:page.locator('.yopu-chord')}).first().evaluate(svg=>{
  const rect=(e:Element)=>{const b=e.getBoundingClientRect();return {text:e.textContent??'',left:b.left,right:b.right,top:b.top,bottom:b.bottom};};
  const headers=[...svg.querySelectorAll('text')].filter(t=>t.textContent==='主歌'||t.textContent?.includes('Capo. fret')||/=\s*72/.test(t.textContent??'')).map(rect);
  const collisions=headers.flatMap((a,i)=>headers.slice(i+1).filter(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1).map(b=>[a,b]));
  const lines=[...svg.querySelectorAll('rect')].filter(e=>Number(e.getAttribute('height'))<2&&Number(e.getAttribute('width'))>50).map(rect);
  for(const path of svg.querySelectorAll('path'))for(const contour of (path.getAttribute('d')??'').match(/M[^Mz]+z/gi)??[]){
   if(/[^MLZmlz\d.,\s-]/.test(contour))continue;
   const values=contour.match(/-?\d+(?:\.\d+)?/g)!.map(Number),xs=values.filter((_,i)=>i%2===0),ys=values.filter((_,i)=>i%2===1);
   const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
   if(right-left<=50||bottom-top<=0||bottom-top>=2)continue;
   const p=new DOMPoint(left,top).matrixTransform(path.getScreenCTM()!);lines.push({text:'',left:p.x,right:p.x+right-left,top:p.y,bottom:p.y+bottom-top});
  }
  const staffTop=Math.min(...lines.map(b=>b.top));
  const chords=[...svg.querySelectorAll('.yopu-chord')].map(rect).filter(b=>b.top<staffTop);
  return {headers,collisions,staffTop,chords,gaps:chords.map(b=>staffTop-b.bottom)};
 });
}
function check(geometry:Awaited<ReturnType<typeof inspect>>){
 expect(geometry.headers.length).toBeGreaterThanOrEqual(3);expect(geometry.collisions).toEqual([]);
 expect(geometry.chords.length).toBeGreaterThanOrEqual(1);
 expect(Math.max(...geometry.gaps),'和弦图与谱面的留白应与普通谱行一致').toBeLessThanOrEqual(36);
 expect(Math.min(...geometry.gaps)).toBeGreaterThanOrEqual(6);
}
test('灰色轨迹首行段落、速度、变调夹不重叠，和弦图靠近谱面',async({page})=>{
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/0XRdeLzp.yopu.json');
 await expect(page.getByRole('heading',{name:'灰色轨迹',exact:true})).toBeVisible({timeout:30000});
 await page.getByRole('button',{name:'收起侧栏',exact:true}).click();
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 const geometry=await inspect(page);
 await fs.writeFile('artifacts/score-header-geometry.json',JSON.stringify(geometry,null,2));
 await page.screenshot({path:'artifacts/score-header.png'});
 check(geometry);
});

test('首行布局覆盖桌面与窄屏的五档真实浏览器缩放及连续切换',async()=>{
 test.setTimeout(180000);
 const extension=path.resolve('.cache/header-zoom-extension');await fs.mkdir(extension,{recursive:true});
 await fs.writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'首行后台缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
 await fs.writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
 const profile=await fs.mkdtemp(path.resolve('.cache/header-zoom-profile-'));
 const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',viewport:{width:1440,height:1000},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio']});
 try{
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),page=await context.newPage(),errors:string[]=[],checks=[];
  page.on('pageerror',e=>errors.push(e.message));await page.goto(test.info().project.use.baseURL!+'/');
  await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/0XRdeLzp.yopu.json');
  await expect(page.getByRole('heading',{name:'灰色轨迹',exact:true})).toBeVisible({timeout:30000});
  await page.getByRole('button',{name:'收起侧栏',exact:true}).click();
  const ready=()=>page.waitForFunction(()=>{const p=document.querySelector('.practice-diagnostics pre');if(!p)return false;const d=JSON.parse(p.textContent!);return d.reader.layout?.revision===d.reader.requestedRevision&&!d.reader.pageInfo.preparing&&!document.querySelector('.reader-view [aria-busy="true"]');});
  const zoom=(factor:number)=>worker.evaluate(async({url,factor})=>{const chrome=(globalThis as any).chrome,t=(await chrome.tabs.query({})).find((t:any)=>t.url===url);await chrome.tabs.setZoom(t.id,factor);return chrome.tabs.getZoom(t.id);},{url:page.url(),factor});
  await ready();console.info('首行真实缩放：样本就绪');
  for(const width of [1440,600]){
   await zoom(1);await page.setViewportSize({width,height:1000});
   for(const factor of [.8,1,1.25,1.5,2,1]){
    expect(await zoom(factor)).toBeCloseTo(factor);await page.waitForTimeout(450);await ready();
    const geometry=await inspect(page);check(geometry);
    const browser=await page.evaluate(()=>({width:innerWidth,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth>innerWidth+1}));
    expect(Math.abs(browser.width-width/factor)).toBeLessThan(3);expect(browser.overflow).toBe(false);
    checks.push({baseWidth:width,factor,...browser,geometry});console.info(`首行真实缩放通过：${width}px ${factor*100}%`);
   }
  }
  for(const factor of [2,.8,1.5,1.25,1])await zoom(factor);await page.waitForTimeout(450);await ready();check(await inspect(page));
  expect(errors).toEqual([]);await fs.writeFile('artifacts/score-header-zoom.json',JSON.stringify({kind:'actual chrome.tabs.setZoom; no DPR compensation switch',checks,rapidZoom:true,errors},null,2));
 }finally{await context.close();}
});
