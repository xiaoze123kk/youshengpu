// @vitest-environment jsdom
import {it,expect} from 'vitest';
import {restyleNumberedNotation} from '../../src/engine/alphatab/numbered-notation';
it.each([.75,.8,1,1.25,1.5,2])('单横线与双横线都收近数字，第一线中心距数字基线 9px，缩放 %s',scale=>{
 const root=document.createElement('div');
 root.innerHTML=`<svg><g class="yopu-melody"><text x="${10*scale}" y="${20*scale}">3</text></g><path id="first" d="M${10*scale},${48*scale} L${40*scale},${48*scale} L${40*scale},${47.2*scale} L${10*scale},${47.2*scale} z"/><path id="second" d="M${10*scale},${51.05*scale} L${40*scale},${51.05*scale} L${40*scale},${50.25*scale} L${10*scale},${50.25*scale} z"/></svg>`;
 restyleNumberedNotation(root,scale);
 const ys=(selector:string)=>root.querySelector(selector)!.getAttribute('d')!.match(/-?\d+(?:\.\d+)?/g)!.map(Number).filter((_,i)=>i%2===1);
 expect(Math.min(...ys('#first'))).toBeCloseTo(28.6*scale);expect(Math.min(...ys('#second'))).toBeCloseTo(31.65*scale);
});
it.each([.75,.8,1,1.25,1.5,2])('低音点和第二条减时线等高，横线避开点，缩放 %s',scale=>{
 const root=document.createElement('div');
 root.innerHTML=`<svg><g class="yopu-melody"><text x="${10*scale}" y="${20*scale}">7</text><g class="at" transform="translate(${16*scale} ${44*scale})"><text>\ue1e7</text></g></g><path id="upper" d="M${10*scale},${35*scale} L${40*scale},${35*scale} L${40*scale},${34.2*scale} L${10*scale},${34.2*scale} z"/><path id="lower" d="M${10*scale},${38*scale} L${40*scale},${38*scale} L${40*scale},${37.2*scale} L${10*scale},${37.2*scale} z"/><path id="slur" d="M10,10 Q20,0 30,10"/></svg>`;
 restyleNumberedNotation(root,scale);
 const dot=root.querySelector('circle.yopu-octave-dot')!;expect(dot).not.toBeNull();expect(Number(dot.getAttribute('cy'))).toBeCloseTo(32.05*scale);
 expect(root.querySelector('#lower')).toBeNull();expect(root.querySelectorAll('.yopu-duration-line[data-line-level="1"]')).toHaveLength(2);expect(root.querySelector('#upper')).not.toBeNull();expect(root.querySelector('#slur')).not.toBeNull();
 for(const line of root.querySelectorAll('.yopu-duration-line[data-line-level="1"]'))expect(Number(line.getAttribute('data-line-y'))).toBeCloseTo(Number(dot.getAttribute('cy')));
});
it('单横线的低音点仍位于第二线高度，上方音高点、歌词及未知字形不变',()=>{
 const root=document.createElement('div');root.innerHTML='<svg><g class="yopu-melody"><text x="10" y="20">5</text><g class="at" transform="translate(16 5)"><text>\ue1e7</text></g><g class="at" transform="translate(16 43)"><text>\ue1e7</text></g></g><path d="M10,35 L40,35 L40,34.2 L10,34.2 z"/><text>歌词</text><g class="yopu-melody"><text>1</text></g></svg>';
 restyleNumberedNotation(root,1);expect(Number(root.querySelector('circle')!.getAttribute('cy'))).toBeCloseTo(32.05);expect(root.querySelectorAll('g.at')).toHaveLength(1);expect(root.textContent).toContain('歌词');
});
it('只识别已验证的减时线，保留未知路径、缺失坐标和非低音符号',()=>{
 const root=document.createElement('div');root.innerHTML='<svg><path/><path d="M1,2 z"/><path d="M1,2 L3,4 L5,6 L7,8 z"/><path d="M1,2 L9,2 L9,9 L1,9 z"/><path d="M1,2 L2,2 L2,2.8 L1,2.8 z"/><g class="yopu-melody"><text y="20">7</text><g class="at"><text>未知</text></g><g class="at" transform="rotate(10)"><text>\ue1e7</text></g></g><g class="yopu-melody"><text y="30">7</text><g class="at" transform="translate(16 42)"><text>\ue1e7</text></g></g></svg>';
 const before=root.innerHTML;restyleNumberedNotation(root,1);expect(root.innerHTML).toBe(before);
});
it('没有对应减时线时保留低音点和未知符号，不误改其他谱表的横线',()=>{
 const root=document.createElement('div');root.innerHTML='<svg><g class="yopu-melody"><text x="10" y="20" style="font:22px Arial">5</text><g class="at"><text>未知</text></g><g class="at" transform="rotate(10)"><text>\ue1e7</text></g><g class="at" transform="translate(16 42)"><text>\ue1e7</text></g></g><path d="M10,100 L40,100 L40,99.2 L10,99.2 z"/></svg>';
 const before=root.innerHTML;restyleNumberedNotation(root,1);expect(root.innerHTML).toBe(before);
});
it('横线位置按实际数字字号计算，保留没有低音点的单减时线',()=>{
 const root=document.createElement('div');root.innerHTML='<svg><g class="yopu-melody"><text x="10" y="20" style="font:44px Arial">3</text></g><path id="line" d="M10,55 L40,55 L40,54.2 L10,54.2 z"/></svg>';
 restyleNumberedNotation(root,1);expect(Number(root.querySelector('#line')!.getAttribute('data-line-y'))).toBe(38);
});
it('多低音点与多个相邻音符的横线缺口依次生成，越出横线的缺口不产生负宽图形',()=>{
 const root=document.createElement('div');root.innerHTML='<svg><g class="yopu-melody"><text x="10" y="20">7</text><g class="at" transform="translate(10 44)"><text>\ue1e7</text></g><g class="at" transform="translate(10 51)"><text>\ue1e7</text></g></g><g class="yopu-melody"><text x="20" y="20">6</text><g class="at" transform="translate(20 44)"><text>\ue1e7</text></g></g><path d="M10,35 L22,35 L22,34.2 L10,34.2 z"/><path d="M10,38 L22,38 L22,37.2 L10,37.2 z"/></svg>';
 restyleNumberedNotation(root,1);expect(root.querySelectorAll('circle')).toHaveLength(3);expect([...root.querySelectorAll('circle')].map(e=>Number(e.getAttribute('cy')))).toEqual([32.05,39.25,32.05]);
 expect(root.querySelectorAll('.yopu-duration-line[data-line-level="1"]')).toHaveLength(1);
});
