import {test,expect} from '@playwright/test';

test.beforeEach(async({page})=>{
 await page.goto('/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
});

test('画面移动和阅读方式在空间充足时向下展开',async({page})=>{
 await page.setViewportSize({width:1440,height:700});
 for(const name of ['画面移动','阅读方式']){
  const select=page.getByRole('combobox',{name,exact:true});await select.click();
  const box=(await select.boundingBox())!;
  const options=select.getByRole('option');
  for(const option of await options.all()){
   await expect(option).toBeVisible();
   expect((await option.boundingBox())!.y).toBeGreaterThanOrEqual(box.y+box.height);
  }
  await page.keyboard.press('Escape');
 }
});

test('点击设置不勾勒整行标签，键盘导航仍提示当前控件',async({page})=>{
 const controls=page.locator('.practice-sidebar select,.practice-sidebar input[type=range]');
 expect(await controls.count()).toBeGreaterThan(0);
 for(const control of await controls.all()){
  await control.click();
  await expect.poll(()=>control.evaluate(element=>{
   const label=element.closest('label');
   return label?getComputedStyle(label).outlineStyle:'none';
  })).toBe('none');
  if(await control.evaluate(element=>element.tagName==='SELECT'))await page.keyboard.press('Escape');
 }
 const select=page.getByRole('combobox',{name:'画面移动',exact:true});
 await select.focus();await page.keyboard.press('Tab');await page.keyboard.press('Shift+Tab');
 await expect(select).toBeFocused();
 await expect(select).toHaveCSS('outline-style','solid');
});

test('下拉选项展开与收起均有动画，键盘和点击选择保留原行为',async({page})=>{
 const select=page.getByRole('combobox',{name:'画面移动',exact:true});
 await expect(select).toHaveCSS('appearance','base-select');
 await select.click();
 await expect.poll(()=>select.evaluate(e=>e.matches(':open'))).toBe(true);
 await expect.poll(()=>select.evaluate(e=>getComputedStyle(e,'::picker(select)').opacity)).toBe('1');
 await page.screenshot({path:'artifacts/settings-dropdown-open.png'});
 await select.evaluate(e=>{
  const frames:{display:string;opacity:number;duration:string;behavior:string}[]=[];
  const sample=()=>{
   const style=getComputedStyle(e,'::picker(select)');
   if(!e.matches(':open')){
    frames.push({display:style.display,opacity:Number(style.opacity),duration:style.transitionDuration,behavior:style.transitionBehavior});
    if(style.display==='none'){e.setAttribute('data-exit-samples',JSON.stringify(frames));return;}
   }
   requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
 });
 await page.keyboard.press('Escape');
 await expect(select).toBeFocused();
 // Sample frames inside the page rather than racing the short animation from Node.
 await expect(select).toHaveAttribute('data-exit-samples',/.+/);
 const frames=JSON.parse((await select.getAttribute('data-exit-samples'))!);
 const closing=frames.find((frame:{display:string;opacity:number})=>frame.display!=='none'&&frame.opacity>0&&frame.opacity<1);
 expect(closing).toBeTruthy();
 expect(closing.duration).toContain('0.16s');
 expect(closing.behavior).toContain('allow-discrete');
 await expect.poll(()=>select.evaluate(e=>getComputedStyle(e,'::picker(select)').display)).toBe('none');
 await select.click();
 await page.getByRole('option',{name:'连续',exact:true}).click();
 await expect(select).toHaveValue('continuous');
 await select.focus();await page.keyboard.press('Enter');await page.keyboard.press('Home');await page.keyboard.press('Enter');
 await expect(select).toHaveValue('line');
 await select.click();await page.locator('.practice-title h1').click();
 await expect.poll(()=>select.evaluate(e=>e.matches(':open'))).toBe(false);
});

test('减少动态效果立即开合；选择菜单不被侧栏裁切',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 for(const viewport of [{width:1440,height:1000},{width:480,height:400}]){
  await page.setViewportSize(viewport);
  const select=page.getByRole('combobox',{name:'阅读方式',exact:true});
  await select.scrollIntoViewIfNeeded();await select.click();
  await expect.poll(()=>select.evaluate(e=>e.matches(':open'))).toBe(true);
  const duration=await select.evaluate(e=>getComputedStyle(e,'::picker(select)').transitionDuration);
  expect(duration).toBe('0s');
  for(const name of ['自动单双页','单页','双页'])await expect(page.getByRole('option',{name,exact:true})).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect.poll(()=>select.evaluate(e=>getComputedStyle(e,'::picker(select)').display)).toBe('none');
 }
});
