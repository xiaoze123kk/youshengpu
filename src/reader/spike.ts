import {AlphaTabApi,StaveProfile,Settings,midi} from '@coderline/alphatab';
import type {LayoutSnapshot,ReaderPage} from '../core/contracts';
import {LayoutOutput} from '../engine/alphatab/layout-output';
import {annotateLayout} from '../engine/alphatab/layout-notation';
import {inspectGuitarPro,inspectScore} from '../engine/alphatab/inspect';
import {readYopuPackage} from '../sources/yopu/package';
import {readYopuScore} from '../sources/yopu/score';
import {convertYopuScore} from '../engine/alphatab/yopu';
import {paginateSystems,visiblePages,findPage} from './pagination';
import {selectSpikeSample} from './spike-sample';
import './spike.css';

declare global {interface Window {readerSpike:Record<string,any>;}}
document.querySelector('#root')!.innerHTML='<header><b>真实双页技术验证</b><button id="play">播放</button><button id="previous">上一组</button><button id="next">下一组</button><output id="pages"></output><span id="status">载入中</span><label>验证 tick <input id="tick" aria-label="验证播放tick" type="range" min="0" max="1" value="0"></label></header><main id="spike-layout"></main><div id="engine"></div><div id="measure"></div>';
const host=document.querySelector<HTMLElement>('#engine')!,measurement=document.querySelector<HTMLElement>('#measure')!,surface=document.querySelector<HTMLElement>('#spike-layout')!;
measurement.classList.add('at-surface','at');
const params=new URLSearchParams(location.search),pageWidth=Number(params.get('width')||570),pageHeight=Number(params.get('height')||660);
host.style.width=`${pageWidth}px`;
window.readerSpike={apiInstances:1,tick:0,playing:false,ready:false};
const api=new AlphaTabApi(host,{core:{fontDirectory:'/font/',engine:'svg',includeNoteBounds:true,enableLazyLoading:false},display:{staveProfile:StaveProfile.Tab,scale:1},player:{enablePlayer:true,soundFont:'/soundfont/sonivox.sf2',enableCursor:true,enableSeekToClick:false,enablePlaybackRangeSelection:false}});
api.customScrollHandler={forceScrollTo(){},onBeatCursorUpdating(){},[Symbol.dispose](){}};
let layout:LayoutSnapshot,pages:ReaderPage[]=[],first=0,currentBar=0,currentBeatId='',follow=true;
const file=selectSpikeSample(params);
const bytes=new Uint8Array(await (await fetch(file)).arrayBuffer());
const picked=file.endsWith('.yopu.json')?(()=>{const pack=readYopuPackage(bytes);return inspectScore(convertYopuScore(readYopuScore(pack.bytes),pack.title),file);})():inspectGuitarPro(bytes,file);
const score=picked.score,trackIndex=picked.selectedTrack;
score.stylesheet.globalDisplayChordDiagramsOnTop=false;score.stylesheet.globalDisplayChordDiagramsInScore=true;
function binary(){const file=new midi.MidiFile();new midi.MidiFileGenerator(score,new Settings(),new midi.AlphaSynthMidiFileHandler(file)).generate();return JSON.stringify(file.tracks.map(track=>track.events));}
const originalMidi=binary();
function updateDiagnostic(){
 const order=api.tickCache?.masterBars||[],tick=api.tickPosition,index=order.findIndex(entry=>tick>=entry.start&&tick<entry.end),occurrence=index>=0?order[index]:null;
 const occurrenceIndex=occurrence?order.slice(0,index).filter(entry=>entry.masterBar.index===occurrence.masterBar.index).length:0;
 Object.assign(window.readerSpike,{tick,playing:api.playerState===1,ready:api.isReadyForPlayback,pageCount:pages.length,firstPage:first,barIndex:occurrence?.masterBar.index,occurrenceIndex,positionPage:occurrence?findPage(pages,occurrence.masterBar.index):null});
}
function drawCursor(){
 surface.querySelectorAll('.spike-cursor').forEach(e=>e.remove());
 const element=surface.querySelector<HTMLElement>(`.spike-beat[data-beat-id="${currentBeatId}"]`);if(element){const cursor=document.createElement('i');cursor.className='spike-cursor';element.append(cursor);}
}
function draw(){
 surface.replaceChildren();
 for(const pageIndex of visiblePages(first,2,pages.length)){
  const page=pages[pageIndex],paper=document.createElement('article');paper.className='spike-page';paper.dataset.page=String(pageIndex);paper.style.width=`${layout.width}px`;paper.style.height=`${Math.min(pageHeight,page.bottom-page.top)}px`;
  const content=document.createElement('div');content.className='spike-content at-surface at';content.style.height=`${page.bottom-page.top}px`;paper.append(content);
  for(const fragment of layout.fragments.filter(f=>f.bounds.y<page.bottom&&f.bounds.y+f.bounds.height>page.top)){
   const part=document.createElement('div');part.className='spike-fragment';part.style.cssText=`left:${fragment.bounds.x}px;top:${fragment.bounds.y-page.top}px;width:${fragment.bounds.width}px;height:${fragment.bounds.height}px`;part.innerHTML=fragment.svg;content.append(part);
  }
  for(const beat of layout.beats.filter(b=>page.barIndices.includes(b.barIndex))){
   const marker=document.createElement('button');marker.className='spike-beat';marker.dataset.beatId=beat.id;marker.dataset.barIndex=String(beat.barIndex);marker.setAttribute('aria-label',`定位第${beat.barIndex+1}小节第${beat.beatIndex+1}拍`);
   const modelBeat=score.tracks[trackIndex].staves[0].bars[beat.barIndex].voices[beat.voiceIndex].beats[beat.beatIndex];
   marker.dataset.tick=String(api.tickCache?.getBeatStart(modelBeat)||0);
   marker.style.cssText=`left:${beat.bounds.x}px;top:${beat.bounds.y-page.top}px;width:${Math.max(12,beat.bounds.width)}px;height:${Math.max(20,beat.bounds.height)}px`;
   marker.onclick=()=>{api.tickPosition=api.tickCache?.getBeatStart(modelBeat)||0;currentBeatId=beat.id;currentBar=beat.barIndex;drawCursor();updateDiagnostic();};content.append(marker);
  }
  surface.append(paper);
 }
 document.querySelector('#pages')!.textContent=`${visiblePages(first,2,pages.length).map(p=>p+1).join('–')} / ${pages.length}`;drawCursor();
 Object.assign(window.readerSpike,{xCount:surface.querySelectorAll('text[data-tab-symbol="X"]').length,numberCount:surface.querySelectorAll('text[data-tab-symbol]:not([data-tab-symbol="X"])').length});updateDiagnostic();
}
const output=new LayoutOutput(api.renderer,snapshot=>{
 layout=annotateLayout(snapshot,score,trackIndex,api.boundsLookup!,measurement);pages=paginateSystems(layout.systems,pageHeight,layout.height);first=0;draw();
 Object.assign(window.readerSpike,{midiUnchanged:binary()===originalMidi,systemCount:layout.systems.length,fragmentCount:layout.fragments.length,sourceSystemIndices:api.boundsLookup!.staffSystems.map(system=>system.index),sourceBarIndices:score.masterBars.map(bar=>bar.index),allSystems:pages.flatMap(p=>p.systemIndices),allBars:pages.flatMap(p=>p.barIndices)});
 surface.dataset.ready='true';document.querySelector('#status')!.textContent=`${score.title} · ${pages.length}页 · 1个播放器`;
});
function syncPosition(){
 const beat=api.tickCache?.findBeat(new Set([trackIndex]),api.tickPosition)?.beat;if(!beat)return;
 currentBeatId=String(beat.id);currentBar=beat.voice.bar.index;const next=findPage(pages,currentBar);
 if(follow&&next!==null&&Math.floor(next/2)*2!==first){first=Math.floor(next/2)*2;draw();}else drawCursor();
}
api.playerPositionChanged.on(()=>{syncPosition();updateDiagnostic();});
api.playerReady.on(updateDiagnostic);api.soundFontLoaded.on(updateDiagnostic);api.midiLoaded.on(()=>{
 const seen=new Map<number,number>();
 const playbackOrder=(api.tickCache?.masterBars||[]).map(entry=>{const barIndex=entry.masterBar.index,occurrenceIndex=seen.get(barIndex)||0;seen.set(barIndex,occurrenceIndex+1);return {barIndex,occurrenceIndex,start:entry.start,end:entry.end,page:findPage(pages,barIndex)};});
 const seek=document.querySelector<HTMLInputElement>('#tick')!;seek.max=String(playbackOrder.at(-1)?.end||1);
 Object.assign(window.readerSpike,{playbackOrder,alternateEndings:score.masterBars.map(bar=>bar.alternateEndings)});
 if(layout)draw();updateDiagnostic();
});
api.playedBeatChanged.on(syncPosition);
api.playerStateChanged.on(()=>{document.querySelector('#play')!.textContent=api.playerState===1?'暂停':'播放';updateDiagnostic();});
api.error.on(error=>{document.querySelector('#status')!.textContent=error.message;console.error(error);});
document.querySelector('#play')!.addEventListener('click',()=>api.playPause());
document.querySelector('#tick')!.addEventListener('input',event=>{api.tickPosition=Number((event.target as HTMLInputElement).value);updateDiagnostic();});
document.querySelector('#next')!.addEventListener('click',()=>{follow=false;first=Math.min(Math.floor((pages.length-1)/2)*2,first+2);draw();});
document.querySelector('#previous')!.addEventListener('click',()=>{follow=false;first=Math.max(0,first-2);draw();});
window.addEventListener('pagehide',()=>{output.dispose();api.destroy();},{once:true});
output.begin('reader-spike',1);api.renderScore(score,[trackIndex]);
