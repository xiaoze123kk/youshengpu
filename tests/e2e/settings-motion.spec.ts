import {test,expect} from '@playwright/test';
import {writeFile} from 'node:fs/promises';

test('设置控件反馈、侧栏展开与减少动态效果',async({page})=>{
 await page.goto('/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 const panel=page.locator('.practice-sidebar');
 const speed=page.getByRole('slider',{name:'演奏速度',exact:true});
 await expect(speed).toHaveCSS('appearance','none');
 await speed.fill('75');
 await expect(speed).toHaveCSS('--range-progress','28.57142857142857%');
 await page.getByRole('button',{name:'收起侧栏',exact:true}).click();
 await expect(panel).toBeHidden();
 await page.getByRole('button',{name:'曲库与设置',exact:true}).click();
 await expect(panel).toHaveCSS('animation-name','settings-reveal');
 const mode=page.getByRole('combobox',{name:'滚动方式',exact:true});
 await mode.selectOption('free');
 const free=page.locator('.auto-scroll-settings');
 await expect(free).toHaveCSS('animation-name','settings-reveal');
 await page.getByRole('slider',{name:'自动滚动速度',exact:true}).fill('40');
 await expect(page.getByLabel('当前自动滚动速度',{exact:true})).toHaveText('40 像素/秒');
 await page.emulateMedia({reducedMotion:'reduce'});
 await expect(panel).toHaveCSS('animation-name','none');
 await expect(free).toHaveCSS('animation-name','none');
 await expect(mode).toHaveCSS('transition-duration','0s');
});

test('设置面板连续缩放等效视口下控件与底部可达',async({page})=>{
 await page.goto('/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 const results=[];
 for(const base of [{width:1440,height:1000},{width:960,height:800}]){
  for(const zoom of [.8,1,1.25,1.5,2]){
   await page.setViewportSize({width:Math.round(base.width/zoom),height:Math.round(base.height/zoom)});
   await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
   const next=page.getByRole('button',{name:'下一页',exact:true});
   await next.scrollIntoViewIfNeeded();
   await expect(next).toBeInViewport();
   const metrics=await page.locator('.practice-sidebar').evaluate(panel=>{
    const box=panel.getBoundingClientRect();
    return {width:panel.clientWidth,scrollWidth:panel.scrollWidth,overflow:document.documentElement.scrollWidth>innerWidth,
     outside:[...panel.querySelectorAll('input,select,button')].filter(e=>{const r=e.getBoundingClientRect();return r.left<box.left-1||r.right>box.right+1;}).map(e=>e.getAttribute('aria-label'))};
   });
   expect(metrics.overflow).toBe(false);expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.width+1);expect(metrics.outside).toEqual([]);
   results.push({base,zoom,equivalentViewport:page.viewportSize(),...metrics});
  }
 }
 await writeFile('artifacts/settings-layout.json',JSON.stringify(results,null,2));
 await page.screenshot({path:'artifacts/settings-narrow.png'});
 await page.setViewportSize({width:1440,height:1000});
 await page.locator('#reading-settings').scrollIntoViewIfNeeded();
 await page.screenshot({path:'artifacts/settings-desktop.png'});
});
