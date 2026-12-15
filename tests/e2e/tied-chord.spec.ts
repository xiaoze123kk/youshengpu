import {test,expect} from '@playwright/test';
test('我不难过首小节延音圆弧末端显示淡色X',async({page})=>{
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/wXmgLLzp.yopu.json');
 await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
 const tied=page.locator('.reader-fragment .chord-tone-tied').first();await expect(tied).toHaveText('X');
 expect(Number(await tied.getAttribute('opacity'))).toBeGreaterThan(0);expect(Number(await tied.getAttribute('opacity'))).toBeLessThan(.6);
 await page.screenshot({path:'artifacts/tied-chord-x.png'});
});
test('播放指针经过延音淡色X时不改变其浅色显示',async({page})=>{
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/wXmgLLzp.yopu.json');
 await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
 const tied=page.locator('.reader-fragment .chord-tone-tied').first();
 const before=await tied.evaluate(node=>getComputedStyle(node).fill);
 await tied.evaluate(node=>node.closest('g')?.classList.add('reader-note-current'));
 await expect.poll(()=>tied.evaluate(node=>getComputedStyle(node).fill)).toBe(before);
 const gap=page.locator('.reader-fragment .tied-chord-gap').first();
 await expect(gap).toHaveCSS('fill','rgb(255, 255, 255)');
});
import {chromium} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
test('延音淡色X覆盖桌面、窄屏五档真实缩放及连续切换',async()=>{
 test.setTimeout(180000);
 const extension=path.resolve('.cache/tied-zoom-extension');await fs.mkdir(extension,{recursive:true});await fs.writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'延音显示缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));await fs.writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
 const context=await chromium.launchPersistentContext(await fs.mkdtemp(path.resolve('.cache/tied-zoom-profile-')),{headless:true,channel:'chromium',viewport:{width:1440,height:1000},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio']});
 try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),page=await context.newPage();await page.goto(test.info().project.use.baseURL!+'/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/wXmgLLzp.yopu.json');await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
 const ready=()=>page.waitForFunction(()=>{const pre=document.querySelector('.practice-diagnostics pre');if(!pre)return false;const d=JSON.parse(pre.textContent!);return d.reader.layout?.revision===d.reader.requestedRevision&&!d.reader.pageInfo.preparing;});
 const zoom=(factor:number)=>worker.evaluate(async({url,factor})=>{const c=(globalThis as any).chrome,t=(await c.tabs.query({})).find((t:any)=>t.url===url);await c.tabs.setZoom(t.id,factor);return c.tabs.getZoom(t.id);},{url:page.url(),factor});
 const checks=[];
 for(const width of [1440,600]){
 await zoom(1);await page.setViewportSize({width,height:1000});
 for(const factor of [.8,1,1.25,1.5,2,1]){
 expect(await zoom(factor)).toBeCloseTo(factor);await page.waitForTimeout(450);await ready();
 const geometry=await page.locator('.reader-fragment .chord-tone-tied').first().evaluate(t=>{const r=t.getBoundingClientRect(),gap=t.previousElementSibling!.getBoundingClientRect(),svg=t.closest('svg')!,dark=svg.querySelector('text.chord-tone:not(.chord-tone-tied)') as SVGGraphicsElement,a=t.getBBox(),b=dark.getBBox(),mask=t.previousElementSibling!;return {inkWidth:a.width,darkWidth:b.width,inkHeight:a.height,darkHeight:b.height,stemGap:Number(svg.querySelector('rect[data-tied-stem="'+t.getAttribute('data-note-id')+'"]')!.getAttribute('y'))-a.y-a.height,slurs:svg.querySelectorAll('.tuplet-legato').length,x:r.x,y:r.y,width:r.width,height:r.height,opacity:t.getAttribute('opacity'),cx:r.x+r.width/2,gapCenter:gap.x+gap.width/2};});
 expect(geometry.inkWidth).toBeCloseTo(geometry.darkWidth,1);expect(geometry.inkHeight).toBeCloseTo(geometry.darkHeight,1);expect(geometry.stemGap).toBeGreaterThanOrEqual(4);expect(geometry.slurs).toBeGreaterThan(0);expect(geometry.width).toBeGreaterThan(0);expect(Math.abs(geometry.cx-geometry.gapCenter)).toBeLessThan(1);expect(geometry.opacity).toBe('.38');checks.push({width,factor,geometry});
 }
 }
 for(const factor of [2,.8,1.5,1.25,1])await zoom(factor);await page.waitForTimeout(450);await ready();await expect(page.locator('.reader-fragment .chord-tone-tied').first()).toHaveText('X');await fs.writeFile('artifacts/tied-chord-zoom.json',JSON.stringify(checks,null,2));
 }finally{await context.close();}
});

test('三连音用一条跨三音圆弧，浅色X同字号且与节奏竖线分离',async({page})=>{
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/wXmgLLzp.yopu.json');await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
 await expect(page.locator('.reader-fragment .tuplet-legato').first()).toBeAttached();
 const g=await page.locator('.reader-fragment .chord-tone-tied').first().evaluate(t=>{const svg=t.closest('svg')!,dark=svg.querySelector('text.chord-tone:not(.chord-tone-tied)')!,a=t.getBBox(),b=(dark as SVGGraphicsElement).getBBox(),mask=t.previousElementSibling as SVGRectElement;return {width:a.width,darkWidth:b.width,height:a.height,darkHeight:b.height,gap:Number(svg.querySelector('rect[data-tied-stem="'+t.getAttribute('data-note-id')+'"]')!.getAttribute('y'))-a.y-a.height,baseline:(t as SVGElement).style.dominantBaseline,darkBaseline:(dark as SVGElement).style.dominantBaseline};});
 expect(g.width).toBeCloseTo(g.darkWidth,1);expect(g.height).toBeCloseTo(g.darkHeight,1);expect(g.baseline).toBe(g.darkBaseline);expect(g.gap).toBeGreaterThanOrEqual(4);
});

test('实际节奏竖线的顶部与浅色X字形下缘至少间隔4px',async({page})=>{
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/wXmgLLzp.yopu.json');await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
 const gap=await page.locator('.reader-fragment .chord-tone-tied').first().evaluate(t=>{const b=t.getBBox(),svg=t.closest('svg')!,stem=[...svg.querySelectorAll('rect')].find(r=>Number(r.getAttribute('width'))<3&&Number(r.getAttribute('height'))>20&&Number(r.getAttribute('x'))>=b.x&&Number(r.getAttribute('x'))<=b.x+b.width&&Number(r.getAttribute('y'))>=b.y&&Number(r.getAttribute('y'))<b.y+b.height+20)!;return Number(stem.getAttribute('y'))-b.y-b.height;});
 expect(gap).toBeGreaterThanOrEqual(4);
 await page.screenshot({path:'artifacts/tied-stem-separated.png'});
});
