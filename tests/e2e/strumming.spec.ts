import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';

for(const entry of ['reader','verification'])test(`${entry} 扫弦和琶音保留箭头，谱线连续且箭头与节奏线对齐`,async({page})=>{
 test.setTimeout(180000);
 if(process.env.STRUM_BASELINE)await page.route('**/src/engine/alphatab/chord-labels.ts*',async route=>{
  const response=await route.fetch(),body=(await response.text()).replace(/symbol === "X" && strummed/g,'false');
  await route.fulfill({response,body});
 });
 await page.goto(entry==='reader'?'/':'/verification.html');
 console.info(`${entry}: 页面已打开`);
 if(entry==='reader'){
  await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/6PMV0bzp.yopu.json');
  console.info(`${entry}: 已选择真实源包`);
  await expect(page.getByRole('heading',{name:'安静',exact:true})).toBeVisible({timeout:30000});
  await page.getByRole('button',{name:'收起侧栏',exact:true}).click();
  await page.getByRole('button',{name:'单页',exact:true}).click();
  console.info(`${entry}: 阅读布局已打开`);
 }else{
  await page.getByLabel('已下载曲谱').selectOption('6PMV0bzp');await page.getByRole('button',{name:'打开所选曲谱'}).click();
  await expect.poll(async()=>JSON.parse((await page.locator('details pre').textContent())!).ready,{timeout:30000}).toBe(true);
  await page.locator('.verification-reader').evaluate(e=>{e.scrollTop=e.scrollHeight*.4;});
 }
 const surface=entry==='reader'?'.reader-fragment':'.engine-host';
 const hidden=page.locator(`${surface} text.strummed-chord-tone`);
 const assertSymbols=async()=>{
  if(entry==='verification'){
   await page.locator('.verification-reader').evaluate(e=>{e.scrollTop=0;});
   await expect.poll(()=>page.locator(`${surface} text.chord-tone`).count()).toBeGreaterThan(0);
   await page.locator('.verification-reader').evaluate(e=>{e.scrollTop=e.scrollHeight*.4;});
  }
  await expect.poll(()=>hidden.count(),{timeout:15000}).toBeGreaterThan(0);
  console.info(`${entry}: 已取得待检查的谱面标记`);
  expect(await hidden.evaluateAll(es=>es.every(e=>e.textContent===''&&e.getAttribute('data-tab-symbol')===''))).toBe(true);
  if(entry==='reader')expect(await page.locator(`${surface} text.chord-tone`).allTextContents()).toContain('X');
  const groups=await hidden.evaluateAll(es=>[...new Set(es.map(e=>e.parentElement!))].map(g=>({
   x:[...g.querySelectorAll('text')].filter(e=>/^\(?X\)?$/.test(e.textContent??'')).length,
   // alphaTab's brush arrow is a path in the same beat group.
   paths:g.querySelectorAll('path').length,
  })));
  expect(groups.every(g=>g.x===0&&g.paths>0)).toBe(true);
  const geometry=await hidden.evaluateAll(es=>{
   // Pagination may repeat one source SVG in several clipped pages. Check
   // distinct beats once instead of measuring the same large fragment again.
   const distinct=new Map<string,Element>();
   for(const e of es){const g=e.parentElement!,key=[...g.classList].find(c=>/^b\d+$/.test(c))!;if(!distinct.has(key))distinct.set(key,g);}
   const selected=[...distinct.values()].slice(0,20);es=selected.flatMap(g=>[...g.querySelectorAll('text.strummed-chord-tone')]);
   const cache=new Map<SVGSVGElement,{horizontal:{left:number;right:number;y:number}[];vertical:{x:number;top:number;bottom:number}[]}>();
   const point=(e:SVGGraphicsElement,x:number,y:number)=>new DOMPoint(x,y).matrixTransform(e.getCTM()!);
   const lines=(svg:SVGSVGElement)=>{
    let result=cache.get(svg);if(result)return result;
    result={horizontal:[],vertical:[]};
    const root=svg.getCTM()!;
    for(const r of svg.querySelectorAll('rect')){
     const x=r.x.baseVal.value,y=r.y.baseVal.value,width=r.width.baseVal.value,height=r.height.baseVal.value;
     const matrix=r.parentElement?.closest('[transform]')?r.getCTM()!:root;
     const a=new DOMPoint(x,y).matrixTransform(matrix),b=new DOMPoint(x+width,y+height).matrixTransform(matrix);
     const w=Math.abs(b.x-a.x),h=Math.abs(b.y-a.y);
     if(w>5&&h>0&&h<2)result.horizontal.push({left:Math.min(a.x,b.x),right:Math.max(a.x,b.x),y:(a.y+b.y)/2});
     if(h>3&&w>0&&w<2)result.vertical.push({x:(a.x+b.x)/2,top:Math.min(a.y,b.y),bottom:Math.max(a.y,b.y)});
    }
    cache.set(svg,result);return result;
   };
   const gaps=[],separationErrors:unknown[]=[];let arrows=0,maxOffset=0,minSeparation=Infinity;
   for(const e of es){
    const t=e as SVGTextElement,p=point(t,t.x.baseVal[0].value,t.y.baseVal[0].value),row=lines(t.ownerSVGElement!);
    if(!row.horizontal.some(r=>Math.abs(r.y-p.y)<.1&&r.left<p.x-.1&&r.right>p.x+.1))gaps.push({id:t.dataset.noteId,x:p.x,y:p.y});
   }
   for(const group of new Set(es.map(e=>e.parentElement!))){
    if([...group.querySelectorAll<SVGTextElement>('text[data-tab-symbol]')].some(t=>t.dataset.tabSymbol!==''))continue;
    const texts=[...group.querySelectorAll<SVGTextElement>('text.strummed-chord-tone')];
    const bottom=Math.max(...texts.map(t=>point(t,t.x.baseVal[0].value,t.y.baseVal[0].value).y));
    for(const path of group.querySelectorAll('path')){
     const d=path.getAttribute('d')??'';if(!/^\s*M[-\d., ]+L[-\d., ]+L[-\d., ]+z\s*$/i.test(d))continue;
     const n=d.match(/-?\d+(?:\.\d+)?/g)!.map(Number);if(n.length!==6)continue;
     const tip=point(path,n[0],n[1]),stems=lines(path.ownerSVGElement!).vertical.filter(r=>r.top>=bottom-1&&r.top<bottom+70&&Math.abs(r.x-tip.x)<25);
     const offset=Math.min(...stems.map(r=>Math.abs(r.x-tip.x)));maxOffset=Math.max(maxOffset,offset);arrows++;
     const arrowYs:number[]=[];
     for(const part of group.querySelectorAll('path')){
      const source=part.getAttribute('d')??'';if(!/^\s*M[-\d., ]+L[-\d., ]+(?:L[-\d., ]+z)?\s*$/i.test(source))continue;
      const coordinates=source.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
      for(let i=0;i<coordinates.length;i+=2)arrowYs.push(point(part,coordinates[i],coordinates[i+1]).y);
     }
     for(const wave of group.querySelectorAll<SVGGraphicsElement>('g[transform]'))if(wave.getAttribute('transform')!.includes('rotate')){
      const b=wave.getBBox();for(const x of [b.x,b.x+b.width])for(const y of [b.y,b.y+b.height])arrowYs.push(point(wave,x,y).y);
     }
     const arrowBottom=Math.max(...arrowYs);
     const aligned=stems.filter(r=>Math.abs(r.x-tip.x)<.1);
     minSeparation=Math.min(minSeparation,...aligned.map(r=>r.top-arrowBottom));
     if(aligned.some(r=>r.top-arrowBottom<3.8)&&separationErrors.length<3)separationErrors.push({tip,arrowBottom,bottom,aligned,html:group.innerHTML});
    }
   }
   return {gaps,arrows,maxOffset,minSeparation,separationErrors};
  });
  expect(geometry.gaps.length,'省略 X 的位置必须恢复六线谱横线').toBe(0);
  expect(geometry.arrows).toBeGreaterThan(0);
  expect(geometry.maxOffset,'箭头轴与下方节奏竖线的中心误差').toBeLessThan(.1);
  if(geometry.minSeparation<3.8){await fs.writeFile('artifacts/strum-separation-failure.json',JSON.stringify(geometry,null,2));await page.screenshot({path:'artifacts/strum-separation-failure.png'});}
  expect(geometry.minSeparation,'箭头与节奏竖线必须分开').toBeGreaterThanOrEqual(3.8);
  return geometry;
 };
 await assertSymbols();
 console.info(`${entry}: 初始谱线、对齐及留白检查通过`);
 const checks=[];
 for(const base of [{width:1440,height:1000},{width:960,height:800}]){
  await page.setViewportSize(base);
  await page.waitForTimeout(400);
  if(entry==='reader')await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
  const geometry=await assertSymbols();
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
  expect(overflow).toBe(false);checks.push({base,overflow,geometry});
 }
 await page.waitForTimeout(400);await page.setViewportSize({width:1440,height:1000});
 if(entry==='reader')await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 await assertSymbols();
 const beatId=await hidden.first().evaluate(e=>[...e.parentElement!.classList].find(c=>/^b\d+$/.test(c))!.slice(1));
 if(entry==='reader')await page.locator(`.reader-beat-hit[data-beat-id="${beatId}"]`).scrollIntoViewIfNeeded();
 else await hidden.first().locator('..').scrollIntoViewIfNeeded();
 await page.screenshot({path:`artifacts/strum-lines-${entry}.png`});
 await page.getByRole('button',{name:'播放',exact:true}).click();
 const diagnostics=entry==='reader'?'.practice-diagnostics pre':'details pre';
 await expect.poll(async()=>{
  const d=JSON.parse((await page.locator(diagnostics).textContent())!);return entry==='reader'?(d.state.position?.milliseconds??0):d.milliseconds;
 }).toBeGreaterThan(500);
 await page.getByRole('button',{name:'暂停',exact:true}).click();
 await fs.writeFile(`artifacts/strum-lines-${entry}-viewport-checks.json`,JSON.stringify({kind:'desktop and narrow viewport E2E; actual browser zoom evidence is stored separately',checks},null,2));
});
