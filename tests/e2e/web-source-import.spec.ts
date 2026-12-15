import {test,expect} from '@playwright/test';
import {readYopuPackage} from '../../src/sources/yopu/package';
import {readFile} from 'node:fs/promises';
import {libraryReady} from './library-helpers';

test('Web真实有谱么链接读取预览，提示登录并能取消，不把27小节当成99小节保存',async({page})=>{
 test.skip(process.env.YOUSHENGPU_TEST_LIVE_SOURCE!=='1','需显式启用真实网站验证；使用未登录的独立来源profile');
 await page.route('**/local-library/index.json',route=>route.fulfill({json:[]}));
 await page.goto('/');await libraryReady(page);
 await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'导入导出曲谱',exact:true}).click();
 await page.getByLabel('有谱么单首曲谱链接').fill('https://yopu.co/view/6PMV0bzp');
 await page.getByRole('button',{name:'从有谱么导入',exact:true}).click();
 await expect(page.getByRole('main',{name:'曲谱导入导出工作区'}).getByText('当前只有 27/99 小节预览，请登录有谱么后读取完整曲谱',{exact:true})).toBeVisible({timeout:45000});
 await expect(page.getByRole('button',{name:'打开来源登录窗口',exact:true})).toBeEnabled();
 await page.screenshot({path:'artifacts/web-source/real-preview-needs-login.png',fullPage:true});
 await page.getByRole('button',{name:'取消导入',exact:true}).click();await expect(page.getByRole('button',{name:'从有谱么导入',exact:true})).toBeEnabled();
 await expect(page.getByRole('heading',{name:'导入导出曲谱',exact:true})).toBeVisible();
});

test('Web来源HTTP传输联合验证：完整包保存、播放、刷新重开（来源响应替身）',async({page})=>{
 await page.route('**/local-library/index.json',route=>route.fulfill({json:[]}));
 const sample=readYopuPackage(new Uint8Array(await readFile('artifacts/private-samples/6PMV0bzp.yopu.json')));
 await page.route('**/api/source-import**',route=>{
  const request=route.request(),method=request.method();
  if(method==='POST'&&new URL(request.url()).pathname==='/api/source-import')return route.fulfill({json:{ticket:'e2e-source'}});
  if(method==='DELETE')return route.fulfill({json:{cancelled:true}});
  return route.fulfill({json:{status:'ready',sourceId:sample.id,metadata:sample.metadata,scoreBase64:Buffer.from(sample.bytes).toString('base64')}});
 });
 await page.goto('/');await libraryReady(page);await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'导入导出曲谱',exact:true}).click();
 await page.getByLabel('有谱么单首曲谱链接').fill('https://yoopu.me/view/6PMV0bzp');await page.getByRole('button',{name:'从有谱么导入',exact:true}).click();
 await expect(page.getByRole('heading',{name:'安静',exact:true})).toBeVisible({timeout:30000});await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
 await page.reload();await libraryReady(page);await page.getByRole('searchbox',{name:'搜索曲名或歌手'}).fill('安静');await page.getByRole('button',{name:'打开曲谱：安静',exact:true}).click();await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
});
