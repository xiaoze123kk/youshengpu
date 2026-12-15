import {test,expect,type Page} from '@playwright/test';
import {readFile,mkdir,writeFile,mkdtemp} from 'node:fs/promises';
import path from 'node:path';
import {readYopuPackage} from '../../src/sources/yopu/package';
import {libraryReady} from './library-helpers';

async function start(page:Page){
 await page.route('**/local-library/index.json',route=>route.fulfill({json:[]}));
 await page.goto('/');await libraryReady(page);
 await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'导入导出曲谱',exact:true}).click();
}
const diagnostic=(page:Page)=>page.locator('.practice-diagnostics pre').evaluate(node=>JSON.parse(node.textContent!));

test('单文件重复和改名导入明确跳过，保留当前音乐会话，刷新后仍防重',async({page})=>{
 await start(page);const buffer=await readFile('public/samples/afternoon.gp');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled();
 const before=await diagnostic(page);
 await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'导入导出曲谱',exact:true}).click();
 for(const name of ['afternoon.gp','改名后的曲谱.gp']){
  await page.getByLabel('导入本地曲谱文件').setInputFiles({name,mimeType:'application/octet-stream',buffer});
  await expect(page.getByRole('main',{name:'曲谱导入导出工作区'}).getByText('曲库中已有《午后散步》，已跳过重复导入。',{exact:true})).toBeVisible();
  const after=await diagnostic(page);expect(after.state.sessionId).toBe(before.state.sessionId);expect(after.state.position.playbackTick).toBe(before.state.position.playbackTick);expect(after.library.length).toBe(1);
 }
 await page.getByRole('button',{name:'查看我的曲谱',exact:true}).click();await libraryReady(page);await expect(page.getByRole('button',{name:'打开曲谱：午后散步',exact:true})).toHaveCount(1);
 await page.reload();await libraryReady(page);await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'导入导出曲谱',exact:true}).click();
 await page.getByLabel('导入本地曲谱文件').setInputFiles({name:'再次导入.gp',mimeType:'application/octet-stream',buffer});
 await expect(page.getByRole('main',{name:'曲谱导入导出工作区'}).getByText('曲库中已有《午后散步》，已跳过重复导入。',{exact:true})).toBeVisible();expect((await diagnostic(page)).state.sessionId).toBeNull();
});

test('同一有谱么来源本地文件和链接元数据变化仍只保存一份，批量重复单独统计',async({page})=>{
 const buffer=await readFile('artifacts/private-samples/6PMV0bzp.yopu.json'),sample=readYopuPackage(new Uint8Array(buffer));let revision=0;
 await page.route('**/api/source-import**',route=>{
  const request=route.request();if(request.method()==='POST')return route.fulfill({json:{ticket:'dedup-source'}});
  if(request.method()==='DELETE')return route.fulfill({json:{cancelled:true}});
  return route.fulfill({json:{status:'ready',sourceId:sample.id,metadata:{...sample.metadata,views:++revision},scoreBase64:Buffer.from(sample.bytes).toString('base64')}});
 });
 await start(page);await page.getByLabel('导入本地曲谱文件').setInputFiles({name:'source.json',mimeType:'application/json',buffer});
 await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled();const before=await diagnostic(page);
 await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'导入导出曲谱',exact:true}).click();
 for(const host of ['yopu.co','yoopu.me']){
  await page.getByLabel('有谱么单首曲谱链接').fill(`https://${host}/view/${sample.id}`);await page.getByRole('button',{name:'从有谱么导入',exact:true}).click();
  await expect(page.getByRole('main',{name:'曲谱导入导出工作区'}).getByText(`曲库中已有《${sample.title}》，已跳过重复导入。`,{exact:true})).toBeVisible();
  expect((await diagnostic(page)).state.sessionId).toBe(before.state.sessionId);expect((await diagnostic(page)).library.length).toBe(1);
 }
 const changed=JSON.parse(buffer.toString('utf8'));changed.metadata.views=100;
 await page.getByLabel('导入本地曲谱文件').setInputFiles([{name:'same.json',mimeType:'application/json',buffer},{name:'changed.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(changed,null,2))}]);
 await expect(page.getByText('导入完成：成功 0 个，重复 2 个，失败 0 个，取消 0 个',{exact:true})).toBeVisible();
 await expect(page.getByText('曲库中已有，已跳过',{exact:true})).toHaveCount(2);expect((await diagnostic(page)).library.length).toBe(1);
 await page.screenshot({path:'artifacts/import-dedup/batch.png',fullPage:true});
});

test('重复提示与批量统计在桌面窄屏五档真实缩放及连续切换下可达',async()=>{
 test.setTimeout(180000);const {chromium}=await import('@playwright/test'),extension=path.resolve('.cache/import-dedup-zoom-extension');await mkdir(extension,{recursive:true});
 await writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'导入防重缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));await writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
 const context=await chromium.launchPersistentContext(await mkdtemp(path.resolve('.cache/import-dedup-zoom-profile-')),{headless:true,channel:'chromium',viewport:{width:1440,height:1000},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio']});
 try{
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker',{timeout:15000}),page=await context.newPage();page.setDefaultTimeout(30000);await start(page);
  const buffer=await readFile('public/samples/afternoon.gp');
  await page.getByLabel('导入本地曲谱文件').setInputFiles(['first.gp','again.gp'].map(name=>({name,mimeType:'application/octet-stream',buffer})));
  const heading=page.getByText('导入完成：成功 1 个，重复 1 个，失败 0 个，取消 0 个',{exact:true});await expect(heading).toBeVisible();
  const zoom=(factor:number)=>worker.evaluate(async({url,factor})=>{const c=(globalThis as any).chrome,t=(await c.tabs.query({})).find((t:any)=>t.url===url);await c.tabs.setZoom(t.id,factor);return c.tabs.getZoom(t.id);},{url:page.url(),factor});
  const checks=[];
  for(const width of [1440,600]){await zoom(1);await page.setViewportSize({width,height:1000});for(const factor of [.8,1,1.25,1.5,2,1]){
   expect(await zoom(factor)).toBeCloseTo(factor);await page.waitForTimeout(350);await expect(heading).toBeVisible();
   const button=page.getByRole('button',{name:'查看我的曲谱',exact:true});await button.scrollIntoViewIfNeeded();await expect(button).toBeInViewport();
   const geometry=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,clipped:[...document.querySelectorAll('.import-view button,.import-results-heading h2,.import-result-status')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.left< -1||r.right>innerWidth+1);}).map(e=>e.textContent)}));
   expect(geometry.overflow).toBe(false);expect(geometry.clipped).toEqual([]);checks.push({kind:'batch',width,factor,...geometry});
  }}
  await zoom(1);await page.setViewportSize({width:1440,height:1000});
  await page.getByLabel('导入本地曲谱文件').setInputFiles({name:'single-again.gp',mimeType:'application/octet-stream',buffer});
  const feedback=page.locator('.import-feedback');await expect(feedback).toContainText('已跳过重复导入');
  for(const width of [1440,600]){await zoom(1);await page.setViewportSize({width,height:1000});for(const factor of [.8,1,1.25,1.5,2,1]){
   expect(await zoom(factor)).toBeCloseTo(factor);await page.waitForTimeout(350);const button=feedback.getByRole('button',{name:'查看我的曲谱',exact:true});await button.scrollIntoViewIfNeeded();await expect(button).toBeInViewport();
   const geometry=await feedback.evaluate(node=>{const r=node.getBoundingClientRect(),button=node.querySelector('button')!.getBoundingClientRect();return {overflow:document.documentElement.scrollWidth>innerWidth+1,clipped:button.left<r.left||button.right>r.right||button.bottom>r.bottom};});
   expect(geometry.overflow).toBe(false);expect(geometry.clipped).toBe(false);checks.push({kind:'single',width,factor,...geometry});
  }}
  for(const factor of [2,.8,1.5,1.25,1])await zoom(factor);await page.waitForTimeout(350);await feedback.getByRole('button',{name:'查看我的曲谱',exact:true}).click();await libraryReady(page);await expect(page.getByRole('button',{name:'打开曲谱：午后散步',exact:true})).toHaveCount(1);
  await mkdir('artifacts/import-dedup',{recursive:true});await writeFile('artifacts/import-dedup/zoom.json',JSON.stringify(checks,null,2));
 }finally{await context.close();}
});
