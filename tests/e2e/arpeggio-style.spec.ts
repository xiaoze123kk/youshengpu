import {test,expect} from '@playwright/test';
test('琶音按第二张参考图显示细波浪和开放箭头，方向与播放不变',async({page})=>{
 await page.goto('/');await page.locator('.library-view[data-loading=false][data-indexing=false]').waitFor({timeout:60000});await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/6PMV0bzp.yopu.json');await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
 const arrow=page.locator('.reader-fragment .arpeggio-arrow').first();await expect(arrow).toBeAttached();
 const geometry=await arrow.evaluate(arpeggioGeometry);
 expect(geometry.wave).toContain(' C');expect(geometry.head).not.toMatch(/z/i);expect(geometry.fill).toBe('none');expect(Number(geometry.stroke)).toBe(.7);expect(geometry.rotated).toBe(0);expect(geometry.gap).not.toBeNull();expect(geometry.gap!).toBeGreaterThanOrEqual(3.8);
 await page.getByRole('button',{name:'播放',exact:true}).click();await expect.poll(async()=>JSON.parse(await page.locator('.practice-diagnostics pre').textContent()||'{}').state?.position?.milliseconds??0).toBeGreaterThan(300);await page.getByRole('button',{name:'暂停',exact:true}).click();
 await arrow.scrollIntoViewIfNeeded();const r=await arrow.boundingBox();await page.screenshot({path:'artifacts/arpeggio-thin-detail.png',clip:{x:Math.max(0,r!.x-20),y:Math.max(0,r!.y-8),width:64,height:130}});
});

function arpeggioGeometry(a:SVGElement){
 const group=a.parentElement!,wave=group.querySelector('.arpeggio-wave')!,v=a.getAttribute('d')!.match(/-?\d+(?:\.\d+)?/g)!.map(Number),bbox=(wave as SVGGraphicsElement).getBBox(),svg=a.closest('svg')!;
 const stem=[...svg.querySelectorAll('rect')].find(r=>Number(r.getAttribute('width'))<2&&Number(r.getAttribute('height'))>5&&Math.abs(Number(r.getAttribute('x'))+Number(r.getAttribute('width'))/2-v[2])<.1&&Number(r.getAttribute('y'))>=bbox.y+bbox.height);
 return {wave:wave.getAttribute('d'),head:a.getAttribute('d'),stroke:wave.getAttribute('stroke-width'),fill:a.getAttribute('fill'),rotated:group.querySelectorAll('g[transform*="rotate"]').length,gap:stem?Number(stem.getAttribute('y'))-Math.max(bbox.y+bbox.height,v[1],v[3],v[5]):null};
}
import {chromium} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
test('细线琶音覆盖桌面窄屏五档真实缩放和连续切换',async()=>{
 test.setTimeout(180000);const extension=path.resolve('.cache/arpeggio-zoom-extension');await fs.mkdir(extension,{recursive:true});await fs.writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'琶音缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));await fs.writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
 const context=await chromium.launchPersistentContext(await fs.mkdtemp(path.resolve('.cache/arpeggio-profile-')),{headless:true,channel:'chromium',viewport:{width:1440,height:1000},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio']});
 try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),page=await context.newPage();await page.goto(test.info().project.use.baseURL!+'/');await page.locator('.library-view[data-loading=false][data-indexing=false]').waitFor({timeout:60000});await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/6PMV0bzp.yopu.json');await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
 const zoom=(factor:number)=>worker.evaluate(async({url,factor})=>{const c=(globalThis as any).chrome,t=(await c.tabs.query({})).find((t:any)=>t.url===url);await c.tabs.setZoom(t.id,factor);return c.tabs.getZoom(t.id);},{url:page.url(),factor});
 const ready=()=>page.waitForFunction(()=>{const p=document.querySelector('.practice-diagnostics pre');if(!p)return false;const d=JSON.parse(p.textContent!);return d.reader.layout?.revision===d.reader.requestedRevision&&!d.reader.pageInfo.preparing;},{},{timeout:15000});
 const checks=[];console.info('琶音：样本已就绪');
 for(const width of [1440,600]){await zoom(1);await page.setViewportSize({width,height:1000});for(const factor of [.8,1,1.25,1.5,2,1]){
 expect(await zoom(factor)).toBeCloseTo(factor);await page.waitForTimeout(450);try{await ready();}catch(error){console.info('缩放准备失败',width,factor,await page.locator('.practice-diagnostics pre').evaluate(e=>{const d=JSON.parse(e.textContent!);return {layout:d.reader.layout?.revision,requested:d.reader.requestedRevision,info:d.reader.pageInfo,view:document.querySelector('.practice-app')?.getAttribute('data-view'),ready:d.state.ready};}));throw error;}const geometry=await page.locator('.reader-fragment .arpeggio-arrow').first().evaluate(arpeggioGeometry);expect(geometry.wave).toContain(' C');expect(geometry.head).not.toMatch(/z/i);expect(geometry.rotated).toBe(0);expect(geometry.gap).not.toBeNull();expect(geometry.gap!).toBeGreaterThanOrEqual(3.8);checks.push({width,factor,geometry});console.info('琶音缩放通过',width,factor);
 }}
 for(const factor of [2,.8,1.5,1.25,1])await zoom(factor);await page.waitForTimeout(450);await ready();expect((await page.locator('.reader-fragment .arpeggio-arrow').first().evaluate(arpeggioGeometry)).gap!).toBeGreaterThanOrEqual(3.8);await fs.writeFile('artifacts/arpeggio-zoom.json',JSON.stringify(checks,null,2));
 }finally{await context.close();}
});
