import {test,expect} from '@playwright/test';
import {libraryReady} from './library-helpers';

test('从首页顶部滚动时标题与曲谱一起移动，能回到完整首张卡片',async({page})=>{
 await page.goto('/');await libraryReady(page);
 const header=page.locator('.library-header'),card=page.locator('.score-card').first();
 const top=(await header.boundingBox())!.y;
 await header.hover();await page.mouse.wheel(0,500);
 await expect.poll(async()=>(await header.boundingBox())!.y).toBeLessThan(top-100);
 await page.locator('.library-view').evaluate(node=>{node.scrollTop=0;});
 await expect.poll(async()=>(await header.boundingBox())!.y).toBeCloseTo(top,0);
 expect((await card.boundingBox())!.y).toBeGreaterThan((await header.boundingBox())!.y);
 await expect(card.getByRole('heading')).toBeInViewport();
});
