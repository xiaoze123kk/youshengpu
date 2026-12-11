// @vitest-environment jsdom
import {describe,it,expect} from 'vitest';
import {chordDiagramResources,restyleChordDiagrams} from '../../src/engine/alphatab/chord-diagrams';

/** The primitive order emitted by alphaTab 1.9 ChordDiagramGlyph. */
function engineChord(name:string,strings:number[],firstFret=1,barres:number[]=[]) {
 const symbol=(s:string)=>`<g class="at"><text>${s}</text></g>`;
 const rect=(x:number,y:number,w:number,h:number)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`;
 return `<text x="65.5" y="20" style="font:10px Arial, sans-serif;dominant-baseline:hanging" text-anchor="middle">${name}</text>`+
 strings.map(f=>f<0?symbol('\ue859'):f===0?symbol('\ue85a'):`<text>${f-firstFret+1}</text>`).join('')+
 strings.map((_,i)=>rect(40+i*10,50,1,61)).join('')+
 (firstFret>1?`<text>${firstFret}</text>`:'')+rect(40,50,51,1)+
 Array.from({length:6},(_,i)=>rect(40,50+i*12,51,1)).join('')+
 strings.filter(f=>f>0).map(()=>symbol('\ue858')).join('')+
 barres.map(f=>rect(40,50+(f-firstFret+.5)*12,50,5)).join('');
}
function host(content:string){const root=document.createElement('div');root.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg">${content}</svg>`;return root;}

describe('有谱么和弦图显示适配',()=>{
 it('排版预留尺寸与紧凑图示一致，设置不在会话间共享可变字体表',()=>{
  const settings=chordDiagramResources();
  expect(settings.elementFonts.get('EffectChordNames')).toBe('10px Arial, sans-serif');
  expect(settings.engravingSettings.chordDiagramStringSpacing).toBe(6.9);
  expect(settings.elementFonts).not.toBe(chordDiagramResources().elementFonts);
 });
 it('红色正体名称、紧凑细网格和黑色按弦点，不在网格上方重复品位数字',()=>{
  const root=host(engineChord('Cmaj7',[-1,3,2,0,1,0])+'<g class="b1"><text>3</text></g>');
  expect(restyleChordDiagrams(root)).toBe(1);
  const diagram=root.querySelector('.yopu-chord')!;
  expect(diagram.querySelector('.yopu-chord-name')?.getAttribute('fill')).toBe('#cd5c5c');
  expect(diagram.querySelector('.yopu-chord-name')?.getAttribute('font-style')).toBe('normal');
  expect(diagram.querySelectorAll('.yopu-chord-string')).toHaveLength(6);
  expect(diagram.querySelectorAll('.yopu-chord-fret')).toHaveLength(5);
  expect(diagram.querySelectorAll('.yopu-chord-dot')).toHaveLength(3);
  expect(diagram.querySelectorAll('.yopu-chord-open')).toHaveLength(2);
  expect(diagram.querySelectorAll('.yopu-chord-muted')).toHaveLength(1);
  expect(diagram.querySelector('.yopu-chord-grid')?.getAttribute('stroke')).toBe('#808080');
  expect(diagram.textContent).toBe('Cmaj7');
  expect(root.querySelector('.b1 text')?.textContent).toBe('3');
 });
 it('重复名称与同名不同指法均逐次绘制，不合并或替换源指法',()=>{
  const root=host(engineChord('G',[3,2,0,0,0,3])+engineChord('G',[3,5,5,4,3,3],3,[3]));
  expect(restyleChordDiagrams(root)).toBe(2);
  const diagrams=root.querySelectorAll('.yopu-chord');
  expect(diagrams[0].querySelectorAll('.yopu-chord-dot')).toHaveLength(3);
  expect(diagrams[1].querySelectorAll('.yopu-chord-dot')).toHaveLength(6);
  expect(diagrams[1].querySelector('.yopu-chord-first-fret')?.textContent).toBe('3');
  expect(diagrams[1].querySelectorAll('.yopu-chord-barre')).toHaveLength(1);
  const before=root.innerHTML;expect(restyleChordDiagrams(root)).toBe(0);expect(root.innerHTML).toBe(before);
 });
 it('开放式 D/F# 用独立按弦点替代大横按，保留原品位和空弦',()=>{
  const root=host(engineChord('D/F#',[2,0,0,2,3,2],1,[2]));
  expect(restyleChordDiagrams(root)).toBe(1);
  expect(root.querySelectorAll('.yopu-chord-barre')).toHaveLength(0);
  const dots=[...root.querySelectorAll('.yopu-chord-dot')].map(e=>[Number(e.getAttribute('cx')),Number(e.getAttribute('cy'))]);
  expect(dots).toHaveLength(4);
  for(const [i,[x,y]] of [[0,10.5],[16.8,10.5],[22.4,17.5],[28,10.5]].entries()){
   expect(dots[i][0]).toBeCloseTo(x);expect(dots[i][1]).toBeCloseTo(y);
  }
  expect([...root.querySelectorAll('.yopu-chord-open')].map(e=>Number(e.getAttribute('cx')))).toEqual([5.6,11.2]);
  expect(root.querySelectorAll('svg > rect')).toHaveLength(0);
 });
 it('D/F# 的其他指法与其他和弦保留源横按，不按名称统一替换',()=>{
  for(const [name,strings] of [['D/F#',[2,4,4,2,3,2]],['其他和弦',[2,0,0,2,3,2]]] as const){
   const root=host(engineChord(name,[...strings],1,[2]));
   expect(restyleChordDiagrams(root)).toBe(1);expect(root.querySelectorAll('.yopu-chord-barre')).toHaveLength(1);
  }
 });
 it('谱面缩放产生的 SVG 变换组保留，组内图示仍采用统一样式',()=>{
  const root=host(`<g transform="scale(1.25)">${engineChord('G',[3,2,0,0,0,3])}</g>`);
  expect(restyleChordDiagrams(root)).toBe(1);
  expect(root.querySelector('svg > g')?.getAttribute('transform')).toBe('scale(1.25)');
  expect(root.querySelectorAll('.yopu-chord')).toHaveLength(1);
 });
 it.each([.75,1.01,1.25,1.5,2])('引擎按 %s 缩放坐标和字体后，图示样式及高把位横按仍正确',scale=>{
  const root=host(engineChord('G',[3,5,5,4,3,3],3,[3]));
  for(const element of root.querySelectorAll('svg *')){
   for(const attr of ['x','y','width','height'])if(element.hasAttribute(attr))element.setAttribute(attr,String(Number(element.getAttribute(attr))*scale));
  }
  (root.querySelector('svg > text') as SVGTextElement).style.fontSize=`${10*scale}px`;
  expect(restyleChordDiagrams(root,scale)).toBe(1);
  expect(root.querySelector('.yopu-chord-name')?.getAttribute('font-size')).toBe(String(13*scale));
  expect(root.querySelector('.yopu-chord > g')?.getAttribute('transform')).toContain(`scale(${scale*1.15})`);
  expect(root.querySelectorAll('.yopu-chord-barre')).toHaveLength(1);
 });
 it('只修改完整和弦图，不误改相同名称的歌词、音符、空分片或未知引擎结构',()=>{
  const unrelated='<text style="font:12px Arial;dominant-baseline:hanging">G</text><g class="b2"><text>3</text></g>';
  const root=host(unrelated+engineChord('G',[3,2,0,0,0,3]).replace('<rect','<path'));
  const before=root.innerHTML;expect(restyleChordDiagrams(root)).toBe(0);expect(root.innerHTML).toBe(before);
  expect(restyleChordDiagrams(host(''))).toBe(0);
  expect(restyleChordDiagrams(host('<text style="font:10px Arial, sans-serif;dominant-baseline:hanging" text-anchor="middle">G</text>'))).toBe(0);
 });
 it('全空弦、全不弹及第五品均保留，不把超出四格的按弦点裁掉',()=>{
  for(const strings of [[0,0,0,0,0,0],[-1,-1,-1,-1,-1,-1],[0,5,3,1,0,-1]]){
   const root=host(engineChord('特殊指法',strings));expect(restyleChordDiagrams(root)).toBe(1);
   expect(root.querySelectorAll('.yopu-chord-open')).toHaveLength(strings.filter(f=>f===0).length);
   expect(root.querySelectorAll('.yopu-chord-muted')).toHaveLength(strings.filter(f=>f<0).length);
   for(const dot of root.querySelectorAll('.yopu-chord-dot'))expect(Number(dot.getAttribute('cy'))).toBeLessThan(28);
  }
 });
 it('未识别的字体与非和弦文本保持原样',()=>{
  for(const change of ['font:11px Arial, sans-serif','font:10px Georgia','font:10px Arial, sans-serif;dominant-baseline:middle']){
   const root=host(engineChord('G',[3,2,0,0,0,3]).replace('font:10px Arial, sans-serif;dominant-baseline:hanging',change));
   const before=root.innerHTML;expect(restyleChordDiagrams(root)).toBe(0);expect(root.innerHTML).toBe(before);
  }
 });
 const malformed:( (elements:Element[])=>void )[]=[
  es=>{es[1].outerHTML='<path/>';},
  es=>{es[1].outerHTML='<text/>';},
  es=>{es[1].innerHTML='<text>?</text>';},
  es=>{es[7].setAttribute('width','5');},
  es=>{es[7].setAttribute('height','1');},
  es=>{es[7].setAttribute('x','NaN');},
  es=>{es[12].setAttribute('x','39');},
  es=>{es[13].outerHTML='<path/>';},
  es=>{es[19].setAttribute('y','NaN');},
  es=>{es[19].setAttribute('y','50');},
  es=>{es[20].outerHTML='<path/>';},
  es=>{es[20].innerHTML='<text>?</text>';},
 ];
 it.each(malformed)('损坏图示完整保留，不误删相邻的谱面内容：%#',change=>{
  const root=host(engineChord('G',[3,2,0,0,0,3])+'<g class="b1"><text>3</text></g>');
  change([...root.querySelector('svg')!.children]);const before=root.innerHTML;
  expect(restyleChordDiagrams(root)).toBe(0);expect(root.innerHTML).toBe(before);
 });
 it('截断到品线或按弦点之前的分片保持原样',()=>{
  for(const length of [7,13,20]){
   const root=host(engineChord('G',[3,2,0,0,0,3]));
   [...root.querySelector('svg')!.children].slice(length).forEach(e=>e.remove());const before=root.innerHTML;
   expect(restyleChordDiagrams(root)).toBe(0);expect(root.innerHTML).toBe(before);
  }
 });
 it('相邻的分隔线不当作横按；高把位和无名称的源图也能保留',()=>{
  for(const rect of ['x="39" y="60" width="5" height="5"','x="40" y="60" width="60" height="5"','x="40" y="40" width="5" height="5"','x="40" y="109" width="5" height="5"','x="40" y="60" width="5" height="1"']){
   const root=host(engineChord('',[0,0,0,0,0,0])+`<rect data-separator="true" ${rect}/>`);
   expect(restyleChordDiagrams(root)).toBe(1);expect(root.querySelector('[data-separator]')).not.toBeNull();
  }
  for(const firstFret of [2,10]){
   const root=host(engineChord('高把位',[firstFret,firstFret+2,firstFret+2,firstFret+1,firstFret,firstFret],firstFret,[firstFret]));
   expect(restyleChordDiagrams(root)).toBe(1);expect(root.querySelector('.yopu-chord-first-fret')?.textContent).toBe(String(firstFret));
  }
 });
});
