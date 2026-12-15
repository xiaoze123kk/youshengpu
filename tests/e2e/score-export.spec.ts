import {test,expect,type Page} from '@playwright/test';
import {readFile,mkdir} from 'node:fs/promises';
import {PDFDocument} from 'pdf-lib';
import {libraryReady} from './library-helpers';
import {minimalColumns,sourceBytes,packageBytes} from '../fixtures/yopu';

function unzip(bytes:Buffer){const files=new Map<string,Buffer>();let offset=0;while(bytes.readUInt32LE(offset)===0x04034b50){const size=bytes.readUInt32LE(offset+18),nameSize=bytes.readUInt16LE(offset+26),extra=bytes.readUInt16LE(offset+28),start=offset+30+nameSize+extra;expect(bytes.readUInt16LE(offset+6)&0x800).toBe(0x800);files.set(bytes.subarray(offset+30,offset+30+nameSize).toString('utf8'),bytes.subarray(start,start+size));offset=start+size;}return files;}
async function workspace(page:Page){await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'导入导出曲谱',exact:true}).click();await expect(page.getByRole('heading',{name:'导入导出曲谱',exact:true})).toBeVisible();}
async function download(page:Page,button:string,name:string){const pending=page.waitForEvent('download');await page.getByRole('button',{name:button,exact:true}).click();const result=await pending;expect(await result.failure()).toBeNull();await mkdir('artifacts/export',{recursive:true});await result.saveAs(`artifacts/export/${name}`);await expect(page.getByText('文件已生成，已发起下载',{exact:true})).toBeVisible();return readFile((await result.path())!);}

test('搜索和全部导出真实原文件，单首PDF与多首PDF ZIP可打开，刷新可重新导入',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/local-library/index.json',route=>route.fulfill({json:[]}));await page.goto('/');await libraryReady(page);await workspace(page);
 await expect(page.getByRole('button',{name:'导出全部（0 首）'})).toBeDisabled();
 const original=await readFile('public/samples/afternoon.gp'),yopu=Buffer.from(packageBytes(sourceBytes(minimalColumns(),['Cmaj7'])));
 await page.getByLabel('导入本地曲谱文件').setInputFiles([{name:'午后.gp',mimeType:'application/octet-stream',buffer:original},{name:'测试.yopu.json',mimeType:'application/json',buffer:yopu}]);
 await expect(page.getByText('导入完成：成功 2 个，失败 0 个，取消 0 个',{exact:true})).toBeVisible();
 await page.getByLabel('选择导出：午后散步').check();const single=await download(page,'导出所选（1 首）','午后.gp');expect(single.equals(original)).toBe(true);
 await page.getByRole('searchbox',{name:'搜索要导出的曲名或歌手'}).fill('原创测试');await page.getByRole('button',{name:'全选搜索结果'}).click();
 const archive=unzip(await download(page,'导出全部（2 首）','originals.zip'));expect(archive.size).toBe(3);expect([...archive.values()].some(b=>b.equals(original))).toBe(true);expect([...archive.values()].some(b=>b.equals(yopu))).toBe(true);expect(JSON.parse(archive.get('manifest.json')!.toString()).scores).toHaveLength(2);
 await page.getByRole('button',{name:'清空选择'}).click();await page.getByRole('searchbox',{name:'搜索要导出的曲名或歌手'}).fill('');await page.getByLabel('选择导出：午后散步').check();await page.getByRole('radio',{name:'PDF',exact:true}).check();
 const bytes=await download(page,'导出所选（1 首）','afternoon.pdf'),pdf=await PDFDocument.load(bytes);expect(pdf.getPageCount()).toBeGreaterThan(0);expect(pdf.getTitle()).toBe('午后散步');for(const sheet of pdf.getPages()){expect(sheet.getWidth()).toBeCloseTo(595.28,1);expect(sheet.getHeight()).toBeCloseTo(841.89,1);}
 await page.getByLabel('选择导出：原创测试').check();const pdfs=unzip(await download(page,'导出所选（2 首）','pdfs.zip'));expect(pdfs.size).toBe(2);for(const bytes of pdfs.values())expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(0);
 await page.reload();await libraryReady(page);await workspace(page);await page.getByLabel('导入本地曲谱文件').setInputFiles({name:'改名.gp',mimeType:'application/octet-stream',buffer:single});await expect(page.locator('.import-feedback').getByText('曲库中已有《午后散步》，已跳过重复导入。',{exact:true})).toBeVisible();expect(errors).toEqual([]);
 await page.screenshot({path:'artifacts/export/workspace.png',fullPage:true});
});

test('取消与离开导出页不产生文件，返回曲谱保留同一播放器与音乐位置',async({page})=>{
 await page.route('**/local-library/index.json',route=>route.fulfill({json:[]}));await page.goto('/');await libraryReady(page);await workspace(page);
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
 await page.getByRole('button',{name:'播放',exact:true}).click();await page.waitForTimeout(1000);await workspace(page);
 const diagnostic=async()=>JSON.parse(await page.locator('.practice-diagnostics pre').textContent()||'{}');const before=await diagnostic(),files:string[]=[];page.on('download',file=>files.push(file.suggestedFilename()));
 // Delay the renderer's module request so cancellation is deterministic, without replacing its output.
 let release!:()=>void;const hold=new Promise<void>(resolve=>release=resolve);await page.route('**/src/engine/alphatab/score-pdf.ts*',async route=>{await hold;await route.continue();});
 await page.getByRole('radio',{name:'PDF',exact:true}).check();await page.getByRole('button',{name:'导出全部（1 首）'}).click();await page.getByRole('button',{name:'取消导出',exact:true}).click();release();
 await expect(page.locator('.export-feedback')).toHaveText('导出已取消');expect(files).toEqual([]);
 await page.getByRole('button',{name:'返回曲谱',exact:true}).click();const after=await diagnostic();expect(after.state.sessionId).toBe(before.state.sessionId);expect(after.state.position.playbackTick).toBe(before.state.position.playbackTick);expect(after.state.playing).toBe(false);
 await workspace(page);await page.getByRole('button',{name:'导出全部（1 首）'}).click();await page.getByRole('button',{name:'我的曲谱',exact:true}).click();await page.waitForTimeout(1000);expect(files).toEqual([]);
});
