import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {minimalColumns,sourceBytes,packageBytes} from '../fixtures/yopu';
import {libraryReady} from './library-helpers';

test('25首曲谱只渲染当前页，跨页选择、搜索、页数切换及完整打包',async({page})=>{
 test.setTimeout(120000);await page.route('**/local-library/index.json',r=>r.fulfill({json:[]}));await page.goto('/');await libraryReady(page);await page.getByRole('button',{name:'导入导出曲谱',exact:true}).click();
 const files=Array.from({length:25},(_,index)=>{const pack=JSON.parse(new TextDecoder().decode(packageBytes(sourceBytes(minimalColumns(),['Cmaj7'])))),id=`page${String(index+1).padStart(4,'0')}`;pack.source={provider:'yopu',id,url:`https://yopu.co/view/${id}`};pack.metadata={title:`分页曲谱 ${String(index+1).padStart(3,'0')}`,artist:index<12?'歌手甲':'歌手乙'};return {name:`${id}.yopu.json`,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pack))};});
 await page.getByLabel('导入本地曲谱文件').setInputFiles(files);await expect(page.getByText('导入完成：成功 25 个，失败 0 个，取消 0 个',{exact:true})).toBeVisible({timeout:60000});
 await libraryReady(page);
 const navigation=page.getByRole('navigation',{name:'导出曲谱分页'}),list=page.locator('.export-list');
 await expect(list.locator('li')).toHaveCount(10);await expect(navigation.getByText('第 1 / 3 页')).toBeVisible();await page.getByLabel('选择导出：分页曲谱 001').check();await navigation.getByRole('button',{name:'末页'}).click();await expect(list.locator('li')).toHaveCount(5);await page.getByLabel('选择导出：分页曲谱 025').check();
 const selected=page.waitForEvent('download');await page.getByRole('button',{name:'导出所选（2 首）',exact:true}).click();const zip=await selected,selectedBytes=await readFile((await zip.path())!);expect(selectedBytes.toString()).toContain('分页曲谱 001');expect(selectedBytes.toString()).toContain('分页曲谱 025');expect(selectedBytes.toString()).not.toContain('分页曲谱 002');
 await navigation.getByRole('button',{name:'首页'}).click();await expect(page.getByLabel('选择导出：分页曲谱 001')).toBeChecked();await page.getByRole('searchbox',{name:'搜索要导出的曲名或歌手'}).fill('歌手甲');await expect(navigation.getByText('第 1 / 2 页')).toBeVisible();await page.getByRole('button',{name:'全选搜索结果'}).click();await expect(page.getByRole('button',{name:'导出所选（13 首）',exact:true})).toBeVisible();
 await page.getByLabel('每页曲谱数量').selectOption('20');await expect(list.locator('li')).toHaveCount(12);await expect(navigation.getByText('第 1 / 1 页')).toBeVisible();
 const all=page.waitForEvent('download');await page.getByRole('button',{name:'导出全部（25 首）',exact:true}).click();const allBytes=await readFile((await (await all).path())!);expect(allBytes.toString()).toContain('分页曲谱 025');expect(allBytes.toString()).toContain('分页曲谱 013');
 await page.getByRole('searchbox',{name:'搜索要导出的曲名或歌手'}).fill('');await page.getByLabel('每页曲谱数量').selectOption('10');await page.getByLabel('导出列表页码').fill('3');await navigation.getByRole('button',{name:'跳转'}).click();await expect(navigation.getByText('第 3 / 3 页')).toBeVisible();await navigation.scrollIntoViewIfNeeded();await page.screenshot({path:'artifacts/export-pagination/browser-pagination.png'});
});
