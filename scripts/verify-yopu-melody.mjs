import {readFile,readdir,writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {midi,Settings} from '@coderline/alphatab';
import {readYopuPackage} from '../src/sources/yopu/package.ts';
import {readYopuScore} from '../src/sources/yopu/score.ts';
import {convertYopuScore,createYopuDisplayScore} from '../src/engine/alphatab/yopu.ts';

const output=path.resolve(process.env.YOUSHENGPU_MELODY_OUTPUT||'artifacts/melody');await mkdir(output,{recursive:true});
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
process.env.TEMP=process.env.TMP=path.resolve('.cache/test-temp');await mkdir(process.env.TEMP,{recursive:true});
const events=score=>{const file=new midi.MidiFile();new midi.MidiFileGenerator(score,new Settings(),new midi.AlphaSynthMidiFileHandler(file)).generate();return JSON.stringify(file.tracks.map(t=>t.events));};
const samples=[];
for(const file of (await readdir('artifacts/private-samples')).filter(f=>/^[A-Za-z0-9]{8}\.yopu\.json$/.test(f))){
 const pack=readYopuPackage(new Uint8Array(await readFile(`artifacts/private-samples/${file}`))),source=readYopuScore(pack.bytes),score=convertYopuScore(source,pack.title),before=events(score),display=createYopuDisplayScore(source,score);
 assert(display,`${pack.title} 包含人声简谱`);assert.equal(events(score),before);assert.equal(score.tracks[0].staves.length,1);
 const vocal=source.tracks.flatMap(t=>t.staves).find(s=>s.fields.type===2),staff=display.tracks[0].staves[1];
 assert.equal(staff.bars.length,source.masterBars.length);
 for(const [i,bar] of staff.bars.entries()){
  const original=vocal.bars[i].voices[0].beats,beats=bar.voices[0].beats;assert.equal(beats.length,original.length);
  for(const [j,beat] of beats.entries()){
   assert.equal(beat.notes.length,original[j].notes.length);assert.deepEqual(beat.lyrics,original[j].lyrics.map(l=>l.text||''));
   assert.equal(beat.duration,2**(8-original[j].fields.duration));
   for(const [k,note] of beat.notes.entries()){
    const f=original[j].notes[k].fields;
    if(f.string>=0)assert.equal(note.realValue,f.fret+vocal.tuning[f.string]+vocal.fields.capo+vocal.fields.transposition);
    else assert.equal(note.realValue,f.octave*12+f.tone+vocal.fields.transposition);
   }
  }
 }
 samples.push({id:pack.id,title:pack.title,bars:staff.bars.length,notes:staff.bars.flatMap(b=>b.voices[0].beats).reduce((n,b)=>n+b.notes.length,0),lyrics:staff.bars.flatMap(b=>b.voices[0].beats).flatMap(b=>b.lyrics??[]).filter(Boolean),midiUnchanged:true});
 console.log(`PASS 数据 ${pack.title}: 人声节拍、音高、歌词完整，吉他 MIDI 不变`);
}
const {chromium}=await import('playwright'),extension=path.resolve('.cache/melody-zoom-extension');await mkdir(extension,{recursive:true});
await writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'简谱后台缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const context=await chromium.launchPersistentContext(await mkdtemp(path.resolve('.cache/melody-profile-')),{headless:true,channel:'chromium',viewport:{width:1440,height:900},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio']});
try{
 const page=await context.newPage(),worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),errors=[],browserSamples=[],zooms=[];page.on('pageerror',e=>errors.push(e.message));
 const ready=async()=>{try{await page.waitForFunction(()=>{const pre=document.querySelector('.practice-diagnostics pre');if(!pre)return false;const d=JSON.parse(pre.textContent);return d.document&&d.reader.layout?.revision===d.reader.requestedRevision&&!d.reader.pageInfo.preparing&&!document.querySelector('[aria-busy="true"]');},{},{timeout:60000});}catch(error){await writeFile(path.join(output,'layout-timeout.json'),JSON.stringify({errors,diagnostics:await page.locator('.practice-diagnostics pre').textContent()},null,2));throw error;}};
 const inspect=sample=>page.evaluate(sample=>{
  const rects=selector=>[...document.querySelectorAll(selector)].flatMap(e=>{
   const r=e.getBoundingClientRect(),slice=e.closest('.reader-page-slice').getBoundingClientRect(),paper=e.closest('.reader-paper').getBoundingClientRect();
   if(r.bottom<=slice.top+.5||r.top>=slice.bottom-.5)return [];
   return [{id:e.parentElement.getAttribute('class'),text:e.textContent,x:r.x,y:r.y,right:r.right,bottom:r.bottom,clipped:r.top<slice.top-1||r.bottom>slice.bottom+1||r.left<paper.left-1||r.right>paper.right+1}];
  });
  // Bravura music glyphs use a large font box around tiny ink (e.g. a dot).
  // Measure actual digit text here, not that unrelated music-font line box.
  const numbers=rects('.reader-fragment .yopu-melody text').filter(r=>/^[0-7X−-]$/.test(r.text)),words=rects('.reader-fragment svg > text').filter(r=>sample.lyrics.includes(r.text));
  const counts=values=>{const c=new Map();for(const t of values)c.set(t,(c.get(t)||0)+1);return c;},expected=counts(sample.lyrics),actual=counts(words.map(w=>w.text));
  const mismatches=[...expected].filter(([t,n])=>actual.get(t)!==n).map(([text,n])=>({text,expected:n,actual:actual.get(text)||0}));
  const overlaps=[],all=[...numbers,...words].sort((a,b)=>a.y-b.y||a.x-b.x);for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length&&all[j].y<all[i].bottom-2;j++){const n=all[i],w=all[j];if(Math.min(n.right,w.right)-Math.max(n.x,w.x)>2&&Math.min(n.bottom,w.bottom)-Math.max(n.y,w.y)>2)overlaps.push({n,w});}
  const d=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent),view=document.querySelector('.reader-view');
  const dots=rects('.reader-fragment .yopu-octave-dot'),durationLines=rects('.reader-fragment .yopu-duration-line');
  const canvas=document.createElement('canvas').getContext('2d'),inkGaps=[];
  for(const svg of document.querySelectorAll('.reader-fragment svg')){
   const digits=[...svg.querySelectorAll('.yopu-melody > text')];
   for(const line of svg.querySelectorAll('.yopu-duration-line[data-line-level="0"]')){
    const values=line.getAttribute('d').match(/-?\d+(?:\.\d+)?/g).map(Number),left=Math.min(values[0],values[2]),right=Math.max(values[0],values[2]),y=Number(line.getAttribute('data-line-y'));
    const digit=digits.find(d=>{const b=d.getBBox();return b.x+b.width/2>=left&&b.x+b.width/2<=right&&Number(d.getAttribute('y'))<y&&y-Number(d.getAttribute('y'))<20;});if(!digit)continue;
    canvas.font=getComputedStyle(digit).font;const metrics=canvas.measureText(digit.textContent),box=digit.getBBox(),scale=parseFloat(digit.style.fontSize)/22;
    inkGaps.push((Math.min(...values.filter((_,i)=>i%2===1))-box.y-metrics.fontBoundingBoxAscent-metrics.actualBoundingBoxDescent)/scale);
   }
  }
  return {numbers:numbers.length,words:words.length,dots:dots.length,inkClearance:{count:inkGaps.length,min:Math.min(...inkGaps),max:Math.max(...inkGaps)},mismatches,clipped:[...numbers,...words,...dots,...durationLines].filter(r=>r.clipped),overlaps,
   completeBars:JSON.stringify(d.reader.pages.flatMap(p=>p.barIndices))===JSON.stringify(d.reader.modelBarIndices),session:d.state.sessionId,
   width:innerWidth,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth>innerWidth+1,scrollable:view.scrollHeight>view.clientHeight};
 },sample);
 const check=s=>{assert(s.numbers>0);assert(s.words>0);assert.deepEqual(s.mismatches,[],'源歌词逐字逐次显示');assert.deepEqual(s.clipped,[],'简谱与歌词不裁切');assert.deepEqual(s.overlaps,[],'简谱与歌词不重叠');assert(s.inkClearance.count>0);assert(s.inkClearance.min>=1&&s.inkClearance.max<=5,'数字实际墨迹与第一横线保持紧凑清晰的间隙');assert(s.completeBars);assert(!s.overflow);};
 await page.goto('http://127.0.0.1:5173/');
 for(const sample of samples.filter(()=>!process.argv.includes('--zoom-only'))){
  await page.getByLabel('导入本地曲谱文件').setInputFiles(`artifacts/private-samples/${sample.id}.yopu.json`);await page.getByRole('heading',{name:sample.title,exact:true}).waitFor();await ready();
  const result=await inspect(sample);await writeFile(path.join(output,'latest-browser-state.json'),JSON.stringify({title:sample.title,...result},null,2));check(result);browserSamples.push({title:sample.title,...result});console.log(`PASS 浏览器 ${sample.title}: ${result.numbers} 个简谱数字，${result.words} 处歌词，无重叠裁切`);
 }
 const sample=samples.find(s=>s.title==='安静');await page.getByLabel('导入本地曲谱文件').setInputFiles(`artifacts/private-samples/${sample.id}.yopu.json`);await page.getByRole('heading',{name:sample.title,exact:true}).waitFor();await ready();
 const session=(await inspect(sample)).session,baseDpr=await page.evaluate(()=>devicePixelRatio);
 const setZoom=f=>worker.evaluate(async f=>{const t=(await chrome.tabs.query({})).find(t=>t.url==='http://127.0.0.1:5173/');await chrome.tabs.setZoom(t.id,f);return chrome.tabs.getZoom(t.id);},f);
 for(const width of [1440,600]){
  await setZoom(1);await page.setViewportSize({width,height:900});
  for(const factor of [.8,1,1.25,1.5,2,1]){
   assert.equal(await setZoom(factor),factor);await page.waitForTimeout(450);await ready();const state=await inspect(sample);check(state);assert.equal(state.session,session);assert(Math.abs(state.width-width/factor)<3);assert(Math.abs(state.dpr-baseDpr*factor)<.02);
   zooms.push({baseWidth:width,zoom:factor,...state});console.log(`PASS 真实浏览器缩放 ${width}px ${factor*100}%`);
  }
 }
 for(const f of [2,.8,1.5,1.25,1])await setZoom(f);await page.waitForTimeout(450);await ready();check(await inspect(sample));
 await page.setViewportSize({width:1440,height:900});await page.getByRole('button',{name:'收起侧栏',exact:true}).click();await page.getByRole('button',{name:'单页',exact:true}).click();await ready();
 await page.getByLabel('跳到第 12 小节第 1 拍',{exact:true}).first().scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'an-jing-reference-row.png')});
 await page.getByRole('button',{name:'双页',exact:true}).click();await ready();check(await inspect(sample));await page.screenshot({path:path.join(output,'an-jing-double.png')});
 assert.deepEqual(errors,[]);await writeFile(path.join(output,'verification.json'),JSON.stringify({passed:true,kind:'独立后台 Chromium；chrome.tabs.setZoom 真实浏览器缩放；无 DPR 补偿开关',samples:samples.map(({lyrics,...s})=>s),browserSamples,zooms,rapidZoom:true,errors},null,2));
}finally{await context.close();}
