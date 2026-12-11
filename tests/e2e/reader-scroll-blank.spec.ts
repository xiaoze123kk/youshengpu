import {libraryReady,openLibraryScore} from './library-helpers';
import {test,expect} from '@playwright/test';

test('侧栏和谱面独立滚动，整页不移动且谱面底部无空白',async({page})=>{
 // The removed saved-score panel no longer overflows at 870px; use a short desktop window to exercise scrolling.
 await page.setViewportSize({width:1920,height:600});await page.goto('/');
 await libraryReady(page);
 await openLibraryScore(page,'老街');
 await expect(page.getByRole('heading',{name:'老街',exact:true})).toBeVisible({timeout:30000});
 await page.getByRole('button',{name:'单页',exact:true}).click();
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 const region=page.getByRole('region',{name:'曲谱阅读区'});
 await region.evaluate(e=>{e.scrollTop=e.scrollHeight*.35;});
 const readerScroll=await region.evaluate(e=>e.scrollTop);
 await page.locator('.page-controls').scrollIntoViewIfNeeded();
 await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
 expect(await page.evaluate(()=>scrollY),'滚动设置栏不能再带动整个页面').toBe(0);
 const sidebar=page.getByRole('complementary',{name:'曲库与阅读设置'});
 expect(await sidebar.evaluate(e=>e.scrollTop)).toBeGreaterThan(100);
 expect(await region.evaluate(e=>e.scrollTop)).toBe(readerScroll);
 const bounds=await region.boundingBox();
 expect(bounds!.y+bounds!.height,'侧栏滚动不能把谱面底部带离窗口并留下大块空白').toBeGreaterThanOrEqual(580);
 await expect(page.getByRole('heading',{name:'老街',exact:true})).toBeInViewport();
 const before=await region.evaluate(e=>e.scrollTop);
 await region.hover();await page.mouse.wheel(0,420);
 await expect.poll(()=>region.evaluate(e=>e.scrollTop)).toBeGreaterThan(before+100);
 const after=await region.boundingBox();expect(after!.y+after!.height).toBeGreaterThanOrEqual(580);
 await page.getByRole('button',{name:'双页',exact:true}).click();
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 const double=await region.boundingBox();expect(double!.y+double!.height).toBeGreaterThanOrEqual(580);
 await page.screenshot({path:'artifacts/sidebar-independent-scroll.png'});
});

for(const width of [960,600,390])test(`${width}px 下设置栏可独立滚动、触底不传递给整页，收起侧栏仍能阅读`,async({page})=>{
 await page.setViewportSize({width,height:870});await page.goto('/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await expect(page.getByRole('heading',{name:'午后散步',exact:true})).toBeVisible({timeout:30000});
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 const sidebar=page.getByRole('complementary',{name:'曲库与阅读设置'}),reader=page.getByRole('region',{name:'曲谱阅读区'});
 expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1)).toBe(true);
 expect(await sidebar.evaluate(e=>e.scrollHeight>e.clientHeight+100)).toBe(true);
 const readerBefore=await reader.evaluate(e=>e.scrollTop),bounds=await reader.boundingBox();
 await sidebar.hover();await page.mouse.wheel(0,600);await expect.poll(()=>sidebar.evaluate(e=>e.scrollTop)).toBeGreaterThan(100);
 expect(await reader.evaluate(e=>e.scrollTop)).toBe(readerBefore);expect(await reader.boundingBox()).toEqual(bounds);
 await sidebar.evaluate(e=>{e.scrollTop=e.scrollHeight;});await sidebar.hover();await page.mouse.wheel(0,800);await page.waitForTimeout(100);
 expect(await page.evaluate(()=>scrollY)).toBe(0);
 await sidebar.focus();await page.keyboard.press('PageUp');await expect.poll(()=>sidebar.evaluate(e=>e.scrollTop)).toBeLessThan(await sidebar.evaluate(e=>e.scrollHeight-e.clientHeight));
 await page.locator('.page-controls').scrollIntoViewIfNeeded();
 const controls=(await page.locator('.page-controls').boundingBox())!,side=(await sidebar.boundingBox())!;
 expect(controls.y).toBeGreaterThanOrEqual(side.y-1);expect(controls.y+controls.height).toBeLessThanOrEqual(side.y+side.height+1);
 const sidebarScroll=await sidebar.evaluate(e=>e.scrollTop);
 await reader.hover();await page.mouse.wheel(0,360);await expect.poll(()=>reader.evaluate(e=>e.scrollTop)).toBeGreaterThan(readerBefore+100);
 expect(await sidebar.evaluate(e=>e.scrollTop)).toBe(sidebarScroll);expect(await page.evaluate(()=>scrollY)).toBe(0);
 await page.getByRole('button',{name:'收起侧栏',exact:true}).click();await expect(sidebar).toBeHidden();
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1)).toBe(true);
 await page.getByRole('button',{name:'曲库与设置',exact:true}).click();await expect(sidebar).toBeVisible();
 await page.screenshot({path:`artifacts/sidebar-independent-${width}.png`});
});
