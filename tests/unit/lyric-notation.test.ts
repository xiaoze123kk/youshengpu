// @vitest-environment jsdom
import {describe,it,expect} from 'vitest';
import {annotateLayout} from '../../src/engine/alphatab/layout-notation';
import {convertYopuScore} from '../../src/engine/alphatab/yopu';
import {readYopuScore} from '../../src/sources/yopu/score';
import {minimalColumns,sourceBytes} from '../fixtures/yopu';

describe('歌词 SVG 字形边界',()=>{
 it.each([.75,1,1.25,1.5,2])('谱面缩放 %s 时修正中文 hanging 基线溢出，歌词留在预留谱行内',scale=>{
  const source=readYopuScore(sourceBytes(minimalColumns(),['Cmaj7']));source.tracks[0].staves[0].bars[0].voices[0].beats[0].lyrics=[{text:'原创歌词'}];
  const score=convertYopuScore(source,'原创'),measurement=document.createElement('div');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg"><text id="lyric" style="font:italic ${12*scale}px Georgia, serif;dominant-baseline:hanging" text-anchor="middle">原创歌词</text><text id="configured" style="font:${18*scale}px &quot;SimSun&quot;, &quot;Songti SC&quot;, &quot;Noto Serif CJK SC&quot;, serif;dominant-baseline:hanging" text-anchor="middle">原创歌词</text><text id="unrelated" style="font:italic 12px Georgia, serif;dominant-baseline:hanging">段落</text><g><text id="note" style="font:${18*scale}px &quot;SimSun&quot;, &quot;Songti SC&quot;, &quot;Noto Serif CJK SC&quot;, serif;dominant-baseline:hanging">原创歌词</text></g></svg>`;
  const layout={sessionId:'s',revision:1,width:400,height:200,systems:[],beats:[],fragments:[{id:'a',bounds:{x:0,y:0,width:400,height:200},svg}]};
  const result=annotateLayout(layout,score,0,{staffSystems:[]} as never,measurement,scale);measurement.innerHTML=result.fragments[0].svg;
  expect(measurement.querySelector<SVGTextElement>('#lyric')!.style.getPropertyValue('dominant-baseline')).toBe('text-before-edge');
  expect(measurement.querySelector<SVGTextElement>('#lyric')!.style.fontStyle).toBe('normal');
  expect(measurement.querySelector<SVGTextElement>('#configured')!.style.getPropertyValue('dominant-baseline')).toBe('text-before-edge');
  expect(measurement.querySelector<SVGTextElement>('#unrelated')!.style.getPropertyValue('dominant-baseline')).toBe('hanging');
  expect(measurement.querySelector<SVGTextElement>('#note')!.style.getPropertyValue('dominant-baseline')).toBe('hanging');
 });
});
