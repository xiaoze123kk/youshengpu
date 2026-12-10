import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
process.env.PLAYWRIGHT_BROWSERS_PATH='D:/有声谱/.cache/ms-playwright';
const {chromium}=await import('@playwright/test');
const browser=await chromium.launch({headless:true,args:['--mute-audio']});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const errors=[];page.on('pageerror',error=>errors.push(error.message));
try{
 await page.goto(`${process.env.READER_SPIKE_BASE_URL||'http://127.0.0.1:5173'}/reader-spike.html?sample=gp&width=300&height=180`);
 await page.locator('#spike-layout[data-ready="true"]').waitFor({timeout:process.argv.includes('--red')?5000:30000});
 const initial=await page.evaluate(()=>window.readerSpike);
 assert(initial.pageCount>=2);assert.equal(initial.apiInstances,1);assert(initial.fragmentCount>0);assert(initial.xCount>0);assert(initial.numberCount>0);assert(initial.midiUnchanged);
 assert.equal(await page.locator('.spike-page').count(),2);
 const musicFont=await page.locator('.spike-page svg text').evaluateAll(elements=>{const glyph=elements.find(e=>/[\uE000-\uF8FF]/.test(e.textContent));return glyph?getComputedStyle(glyph).fontFamily:null;});assert.equal(musicFont,'alphaTab');
 await page.waitForFunction(()=>window.readerSpike.ready);
 const click=page.locator('.spike-page').nth(1).locator('.spike-beat').first();
 const tick=Number(await click.getAttribute('data-tick'));assert(tick>0);await click.click();
 await page.waitForFunction(expected=>Math.abs(window.readerSpike.tick-expected)<2,tick);
 await page.getByRole('button',{name:'播放',exact:true}).click();await page.waitForFunction(()=>window.readerSpike.playing&&window.readerSpike.tick>100);
 assert.equal(await page.locator('.spike-cursor').count(),1);
 await page.getByRole('button',{name:'暂停',exact:true}).click();
 await page.getByRole('button',{name:'下一组'}).click();
 const snapshot=await page.evaluate(()=>window.readerSpike);assert.equal(snapshot.apiInstances,1);assert(snapshot.midiUnchanged);
 await page.screenshot({path:'artifacts/reader-spike-desktop.png'});
 await fs.writeFile('artifacts/reader-spike-results.json',JSON.stringify({initial,after:snapshot,errors},null,2));
 assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,pages:initial.pageCount,systems:initial.systemCount,fragments:initial.fragmentCount,x:initial.xCount,numbers:initial.numberCount,midiUnchanged:initial.midiUnchanged,apiInstances:initial.apiInstances,clickedTick:tick,errors},null,2));
}finally{await browser.close();}
