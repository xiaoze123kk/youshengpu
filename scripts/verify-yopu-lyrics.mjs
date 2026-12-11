import {readFile,readdir,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {midi,Settings} from '@coderline/alphatab';
import {readYopuPackage} from '../src/sources/yopu/package.ts';
import {readYopuScore} from '../src/sources/yopu/score.ts';
import {convertYopuScore} from '../src/engine/alphatab/yopu.ts';

const output=path.resolve(process.env.YOUSHENGPU_LYRIC_OUTPUT||'artifacts/lyrics');await mkdir(output,{recursive:true});
await rm(path.join(output,'verification.json'),{force:true});
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
process.env.TEMP=process.env.TMP=path.resolve('.cache/test-temp');await mkdir(process.env.TEMP,{recursive:true});
const files=(await readdir('artifacts/private-samples')).filter(name=>/^[A-Za-z0-9]{8}\.yopu\.json$/.test(name));
const index=await Promise.all(files.map(async name=>{const pack=readYopuPackage(new Uint8Array(await readFile(`artifacts/private-samples/${name}`)));return {id:pack.id,title:pack.title};}));
assert.equal(index.length,27,'本机真实样本必须完整');
const words=staff=>staff.bars.map(bar=>{
 const lines=[];
 for(const beat of bar.voices[0]?.beats??[])for(const [i,line] of (beat.lyrics??[]).entries())lines[i]=(lines[i]??'')+(typeof line==='string'?line:line.text??'');
 return lines.map(line=>line.replace(/\s/g,''));
});
const events=score=>{const file=new midi.MidiFile();new midi.MidiFileGenerator(score,new Settings(),new midi.AlphaSynthMidiFileHandler(file)).generate();return JSON.stringify(file.tracks.map(t=>t.events));};
const samples=[];
for(const entry of index){
 const pack=readYopuPackage(new Uint8Array(await readFile(`artifacts/private-samples/${entry.id}.yopu.json`)));
 const source=readYopuScore(pack.bytes),score=convertYopuScore(source,pack.title),target=score.tracks[0].staves[0];
 const lyricStaff=source.tracks.flatMap(t=>t.staves).find(s=>s.bars.some(b=>b.voices.some(v=>v.beats.some(b=>b.lyrics.some(l=>l.text?.trim())))));
 assert(lyricStaff,`${entry.title} 应有源歌词`);
 const expected=words(lyricStaff),actual=words(target);assert.deepEqual(actual,expected,`${entry.title} 歌词必须逐小节逐行完整保留`);
 const baseline=structuredClone(source);for(const t of baseline.tracks)for(const s of t.staves)for(const b of s.bars)for(const v of b.voices)for(const beat of v.beats)beat.lyrics=[];
 assert.equal(events(score),events(convertYopuScore(baseline,pack.title)),`${entry.title} MIDI 不得改变`);
 const glyphs=target.bars.flatMap(b=>b.voices).flatMap(v=>v.beats).flatMap(b=>b.lyrics??[]).filter(Boolean);
 samples.push({id:entry.id,title:entry.title,bars:target.bars.length,sourceLyricBeats:lyricStaff.bars.flatMap(b=>b.voices).flatMap(v=>v.beats).filter(b=>b.lyrics.some(l=>l.text?.trim())).length,characters:actual.flat().join('').length,glyphs,wordsMatch:true,midiUnchanged:true});
 console.log(`PASS 数据 ${entry.title}: 逐小节歌词完整，MIDI 一致`);
}

const {chromium}=await import('playwright');
const extension=path.resolve('.cache/lyrics-zoom-extension');await mkdir(extension,{recursive:true});
await writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'歌词后台缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const profile=await mkdtemp(path.resolve('.cache/lyrics-zoom-profile-'));
const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',viewport:{width:1440,height:900},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio']});
const browserSamples=[],zooms=[],scoreScales=[];
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5173/');await page.getByLabel('导入本地曲谱文件').waitFor({state:'attached'});
 const ready=()=>page.waitForFunction(()=>{const pre=document.querySelector('.practice-diagnostics pre');if(!pre)return false;const d=JSON.parse(pre.textContent);return d.document&&d.reader.layout?.revision===d.reader.requestedRevision&&!d.reader.pageInfo.preparing&&!document.querySelector('[aria-busy="true"]');});
 const inspect=sample=>page.evaluate(sample=>{
  const expected=new Set(sample.glyphs),occurrences=[];
  for(const element of document.querySelectorAll('.reader-fragment svg text')){
   if(!expected.has(element.textContent))continue;
   const r=element.getBoundingClientRect(),slice=element.closest('.reader-page-slice').getBoundingClientRect(),paper=element.closest('.reader-paper').getBoundingClientRect();
   if(r.bottom<=slice.top+.5||r.top>=slice.bottom-.5)continue;
   occurrences.push({text:element.textContent,x:r.x,y:r.y,right:r.right,bottom:r.bottom,sliceTop:slice.top,sliceBottom:slice.bottom,paperLeft:paper.left,paperRight:paper.right,clipped:r.top<slice.top-1||r.bottom>slice.bottom+1||r.left<paper.left-1||r.right>paper.right+1});
  }
  // Compare counts after clipping duplicated SVG fragments into actual pages.
  const expectedCounts=new Map();for(const t of sample.glyphs)expectedCounts.set(t,(expectedCounts.get(t)||0)+1);
  const actualCounts=new Map();for(const o of occurrences)actualCounts.set(o.text,(actualCounts.get(o.text)||0)+1);
  const mismatches=[...expectedCounts].filter(([t,n])=>actualCounts.get(t)!==n).map(([text,expected])=>({text,expected,actual:actualCounts.get(text)||0}));
  const overlap=[];const sorted=[...occurrences].sort((a,b)=>a.y-b.y||a.x-b.x);
  for(let i=0;i<sorted.length;i++)for(let j=i+1;j<sorted.length&&sorted[j].y<sorted[i].bottom-1;j++){
   const a=sorted[i],b=sorted[j];if(Math.min(a.right,b.right)-Math.max(a.x,b.x)>2)overlap.push({a,b});
  }
  const d=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent),reader=document.querySelector('.reader-view').getBoundingClientRect(),transport=document.querySelector('.practice-transport')?.getBoundingClientRect();
  const chordRows=new Map(),partialChords=[];
  for(const grid of document.querySelectorAll('.reader-fragment .yopu-chord-grid')){
   const box=grid.getBoundingClientRect(),slice=grid.closest('.reader-page-slice').getBoundingClientRect();if(box.bottom<=slice.top||box.top>=slice.bottom)continue;
   const p=d.reader.pages[Number(grid.closest('.reader-paper').dataset.pageIndex)],sourceY=box.top-slice.top+p.top;
   const system=d.reader.layout.systems.find(s=>s.top<=sourceY&&s.bottom>=sourceY);
   if(!system)partialChords.push({reason:'和弦脱离谱行',y:sourceY});
   else{const values=chordRows.get(system.index)||[];values.push(sourceY);chordRows.set(system.index,values);}
   const whole=grid.closest('.yopu-chord').getBoundingClientRect(),paper=grid.closest('.reader-paper').getBoundingClientRect();
   if(whole.top<slice.top-1||whole.bottom>slice.bottom+1||whole.left<paper.left-1||whole.right>paper.right+1)partialChords.push({reason:'和弦裁切',name:grid.closest('.yopu-chord').textContent});
  }
  const chordMisalignment=[...chordRows].map(([system,ys])=>({system,range:Math.max(...ys)-Math.min(...ys)})).filter(r=>r.range>1);
  const spreadSystems=[],unbalancedSpreads=[],pages=d.reader.pages,systems=d.reader.layout.systems,pageHeight=Math.floor(reader.height-32);
  if(d.reader.pageInfo.columns===2)for(let i=0;i<pages.length;i+=2){
   const pair=pages.slice(i,i+2),counts=pair.map(p=>p.systemIndices.length);spreadSystems.push(counts);
   const rows=pair.flatMap(p=>p.systemIndices.map(index=>systems.find(s=>s.index===index)));
   const difference=pair.length===2?Math.abs(counts[0]-counts[1]):rows.length;
   for(let cut=1;cut<rows.length;cut++){
    if(rows[cut].top<rows[cut-1].bottom)continue;
    const left=rows[cut-1].bottom-pair[0].top,right=rows.at(-1).bottom-rows[cut].top;
    if(Math.abs(rows.length-2*cut)<difference&&(left<=pageHeight||cut===1)&&(right<=pageHeight||rows.length-cut===1)){unbalancedSpreads.push({firstPage:i,counts,betterCut:cut});break;}
   }
  }
  return {width:innerWidth,dpr:devicePixelRatio,lyrics:occurrences.length,expected:sample.glyphs.length,mismatches,clipped:occurrences.filter(o=>o.clipped).length,overlap:overlap.length,
   spreadSystems,unbalancedSpreads,chordMisalignment,partialChords,
   completeBars:JSON.stringify(d.reader.pages.flatMap(p=>p.barIndices))===JSON.stringify(d.reader.modelBarIndices),session:d.state.sessionId,
   overlapDetails:overlap,clippedDetails:occurrences.filter(o=>o.clipped),overflow:document.documentElement.scrollWidth>innerWidth+1,transportOverlap:transport?reader.bottom>transport.top+1:false,
   controls:[...document.querySelectorAll('.score-actions button,.reading-tools select,.page-controls button,.practice-transport button,.practice-transport select')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.left< -1||r.right>innerWidth+1);}).map(e=>e.ariaLabel||e.textContent)};
 },sample);
 const check=s=>{assert(s.lyrics>0);assert.deepEqual(s.mismatches,[],'所有歌词均应渲染一次');assert.equal(s.clipped,0,'歌词不裁切');assert.equal(s.overlap,0,'歌词不重叠');assert.deepEqual(s.chordMisalignment,[],'同一谱行和弦网格对齐');assert.deepEqual(s.partialChords,[],'和弦图完整保留');assert.deepEqual(s.unbalancedSpreads,[],'每组双页在整行和可用高度约束下均衡');assert(s.completeBars);assert(!s.overflow);assert(!s.transportOverlap);assert.deepEqual(s.controls,[]);};
 const selectedTitles=process.argv.find(arg=>arg.startsWith('--titles='))?.slice(9).split(',');
 for(const sample of samples.filter(s=>!selectedTitles||selectedTitles.includes(s.title))){
  await page.getByLabel('导入本地曲谱文件').setInputFiles(`artifacts/private-samples/${sample.id}.yopu.json`);await page.getByRole('heading',{name:sample.title,exact:true}).waitFor();await ready();
  const state=await inspect(sample);
  if(state.mismatches.length||state.clipped||state.overlap){
   await writeFile(path.join(output,'render-state.json'),JSON.stringify({title:sample.title,...state},null,2));
   await writeFile(path.join(output,'render-debug.json'),JSON.stringify(await page.locator('.reader-fragment svg text').filter({hasText:/^头$/}).evaluateAll(es=>es.map(e=>({text:e.textContent,rect:e.getBoundingClientRect().toJSON(),svg:e.closest('svg').getBoundingClientRect().toJSON(),overflow:getComputedStyle(e.closest('svg')).overflow,slice:e.closest('.reader-page-slice').getBoundingClientRect().toJSON(),page:e.closest('.reader-paper').dataset.pageIndex,group:e.outerHTML}))),null,2));
   await page.screenshot({path:path.join(output,'render-debug.png'),fullPage:true});
  }
  check(state);browserSamples.push({title:sample.title,...state});console.log(`PASS 浏览器 ${sample.title}: ${state.lyrics} 处歌词完整，无重叠裁切`);
 }
 const sample=samples.find(s=>s.title==='老街');await page.getByLabel('导入本地曲谱文件').setInputFiles(`artifacts/private-samples/${sample.id}.yopu.json`);await page.getByRole('heading',{name:sample.title,exact:true}).waitFor();await ready();
 const session=(await inspect(sample)).session,baseDpr=await page.evaluate(()=>devicePixelRatio);
 const setZoom=factor=>worker.evaluate(async factor=>{const tabs=await chrome.tabs.query({}),tab=tabs.find(t=>t.url==='http://127.0.0.1:5173/');await chrome.tabs.setZoom(tab.id,factor);return chrome.tabs.getZoom(tab.id);},factor);
 for(const width of [1440,960,600]){
  await setZoom(1);await page.setViewportSize({width,height:900});
  for(const factor of [.8,1,1.25,1.5,2,1]){
   const actual=await setZoom(factor);await page.waitForTimeout(400);await ready();
   const state=await inspect(sample);check(state);assert.equal(state.session,session);assert(Math.abs(actual-factor)<.001);assert(Math.abs(state.width-width/factor)<3);assert(Math.abs(state.dpr-baseDpr*factor)<.02);
   zooms.push({baseWidth:width,zoom:actual,...state});console.log(`PASS 真实浏览器缩放 ${width}px ${factor*100}%`);
   if(width===1440&&factor===1){const collapse=page.getByRole('button',{name:'收起侧栏',exact:true});if(await collapse.count())await collapse.click();await ready();await page.screenshot({path:path.join(output,'laojie-fixed.png'),fullPage:true});}
  }
 }
 for(const factor of [2,.8,1.5,1.25,1])await setZoom(factor);await page.waitForTimeout(400);await ready();check(await inspect(sample));
 await page.setViewportSize({width:1440,height:900});await page.waitForTimeout(400);await ready();
 for(const value of [75,100,125,150,200,100]){
  await page.getByLabel('谱面大小').evaluate((element,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(element,String(value));element.dispatchEvent(new Event('input',{bubbles:true}));},value);
  await page.waitForTimeout(400);await ready();const state=await inspect(sample);check(state);assert.equal(state.session,session);scoreScales.push({scale:value,...state});console.log(`PASS 应用谱面缩放 ${value}%`);
 }
 assert.deepEqual(errors,[]);
 await writeFile(path.join(output,'verification.json'),JSON.stringify({passed:true,kind:'独立后台 Chromium；chrome.tabs.setZoom 真实浏览器缩放；无 DPR 补偿开关；字形包围盒横向容差 2 CSS px',samples:samples.map(({glyphs,...s})=>s),browserSamples,zooms,scoreScales,rapidZoom:true,errors},null,2));
}finally{await context.close();}
