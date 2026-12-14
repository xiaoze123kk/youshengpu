import {test,expect} from '@playwright/test';
import {libraryReady} from './library-helpers';
test('同一浏览器多标签页可共享SQLite，交替及并发导入后刷新仍可打开',async({context})=>{
 test.setTimeout(90000);await context.route('**/local-library/index.json',route=>route.fulfill({json:[]}));
 const first=await context.newPage();await first.goto('/');await libraryReady(first);
 const second=await context.newPage();await second.goto('/');
 await libraryReady(second);await expect(second.getByRole('alert')).toHaveCount(0);
 await Promise.all([first,second].map(page=>page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp')));
 for(const page of [first,second])await expect.poll(()=>page.locator('.practice-diagnostics pre').evaluate(node=>JSON.parse(node.textContent!).importing?.phase),{timeout:30000}).toBe('ready');
 const outcomes=await Promise.all([first,second].map(page=>page.locator('.practice-diagnostics pre').evaluate(node=>Boolean(JSON.parse(node.textContent!).importing?.duplicate))));
 expect([...outcomes].sort()).toEqual([false,true]);
 for(const [index,page] of [first,second].entries())if(outcomes[index])await expect(page.getByRole('status').filter({hasText:'已跳过重复导入'})).toBeVisible();
 await first.reload();await libraryReady(first);await first.getByRole('searchbox',{name:'搜索曲名或歌手'}).fill('午后散步');await expect(first.getByRole('button',{name:'打开曲谱：午后散步',exact:true})).toHaveCount(1);
 await second.close();await first.getByRole('button',{name:'打开曲谱：午后散步',exact:true}).click();await expect(first.getByRole('button',{name:'播放',exact:true})).toBeEnabled();
 await first.screenshot({path:'artifacts/web-source/sqlite-multiple-tabs.png',fullPage:true});
});
test('旧页面占用时明确提示，释放后重试成功且既有SQLite字节保留',async({context})=>{
 await context.route('**/local-library/index.json',route=>route.fulfill({json:[]}));
 const legacy=await context.newPage();await legacy.route('**/sqlite-legacy-host',route=>route.fulfill({contentType:'text/html',headers:{'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'},body:'<!doctype html><title>SQLite regression fixture</title>'}));await legacy.goto('/sqlite-legacy-host');
 await legacy.evaluate(()=>new Promise<void>((resolve,reject)=>{const worker=new Worker('/tests/fixtures/legacy-sqlite.worker.ts?worker_file&type=module',{type:'module'});(window as any).legacyWorker=worker;worker.onmessage=()=>resolve();worker.onerror=error=>reject(new Error(error.message));}));
 const page=await context.newPage();await page.goto('/');await expect(page.getByRole('alert')).toContainText('旧标签页',{timeout:30000});
 await legacy.evaluate(()=>new Promise<void>(resolve=>{const worker=(window as any).legacyWorker;worker.onmessage=()=>{worker.terminate();resolve();};worker.postMessage('release');}));
 await page.getByRole('button',{name:'重试',exact:true}).click();await libraryReady(page);await expect(page.getByRole('alert')).toHaveCount(0);
 const proof=await page.evaluate(async()=>{const {createBrowserStorageGateway}=await import('/src/platform/browser-storage.ts');return Array.from(await createBrowserStorageGateway().readBytes('legacy-proof.bin'));});expect(proof).toEqual([11,22,33]);
});
