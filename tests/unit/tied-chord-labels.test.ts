// @vitest-environment jsdom
import {it,expect} from 'vitest';
import {restoreTiedChordLabels} from '../../src/engine/alphatab/tied-chord-labels';
function setup(html='<svg><g class="b2"></g></svg>',height=12){
 const root=document.createElement('div');root.innerHTML=html;
 const bar={},note={id:1,fret:0,isTieDestination:true,beat:{id:2,voice:{bar}}},bounds={note,noteHeadBounds:{x:120,y:60,w:0,h:height}};
 const beats=[{notes:[bounds]}],lookup={staffSystems:[{bars:[{bars:[{beats}]}]}]},labels=new Map([[1,{note,symbol:'X',chord:'C'}]]);
 const run=()=>restoreTiedChordLabels(root,lookup as any,labels as any,100,40,200,100);return {root,note,bounds,beats,labels,run};
}
it('根据原音符几何补淡色X，清空横线区域，重复调用不叠加且不改变原数据',()=>{
 const f=setup(),before=JSON.stringify(f.note);f.run();const text=f.root.querySelector('text')!;expect(text.textContent).toBe('X');expect(text.getAttribute('x')).toBe('20');expect(text.getAttribute('y')).toBe('26');expect(text.getAttribute('opacity')).toBe('.38');expect(f.root.querySelector('.tied-chord-gap')).toBeTruthy();f.run();expect(f.root.querySelectorAll('text')).toHaveLength(1);expect(JSON.stringify(f.note)).toBe(before);
});
it('引擎没有绘制空目标组时补组，零高度取同小节真实字体，中心仍在原弦线上',()=>{
 const f=setup('<svg/>',0);f.beats.push({notes:[{note:{...f.note,id:3},noteHeadBounds:{x:140,y:54,w:8,h:12}}]});f.run();expect(f.root.querySelector('text')!.getAttribute('y')).toBe('20');expect(f.root.querySelector('g.b2')).toBeTruthy();
});
it('已有目标字符只改变颜色；不补普通音符、非和弦内音与扫弦省略字符',()=>{
 const f=setup('<svg><g class="b2"><text data-note-id="1">X</text></g></svg>');f.run();expect(f.root.querySelectorAll('text')).toHaveLength(1);expect(f.root.querySelector('rect')).toBeNull();
 for(const symbol of ['','2']){const f=setup();f.labels.get(1)!.symbol=symbol;f.run();expect(f.root.querySelector('text')).toBeNull();}
 const g=setup();g.note.isTieDestination=false;g.run();expect(g.root.querySelector('text')).toBeNull();g.note.isTieDestination=true;g.labels.clear();g.run();expect(g.root.querySelector('text')).toBeNull();
});
it('不在当前分片、无SVG或没有字体尺寸时不编造位置',()=>{
 for(const [x,y] of [[99,60],[301,60],[120,39],[120,141]]){const f=setup();f.bounds.noteHeadBounds.x=x;f.bounds.noteHeadBounds.y=y;f.run();expect(f.root.querySelector('text')).toBeNull();}
 const missing=setup('');missing.run();expect(missing.root.querySelector('text')).toBeNull();const zero=setup('<svg/>',0);zero.run();expect(zero.root.querySelector('text')).toBeNull();
 const f=setup();f.beats.push({notes:null} as any);f.labels.clear();f.run();expect(f.root.querySelector('text')).toBeNull();
});
import {separateTiedStems} from '../../src/engine/alphatab/tied-chord-labels';
it('截短实际SVG节奏竖线，保留线条下端，不依赖遮罩绘制顺序',()=>{
 const root=document.createElement('div');root.innerHTML='<svg><rect x="25" y="24" width="1" height="60"/><text class="chord-tone-tied" data-note-id="1">X</text></svg>';
 const text=root.querySelector('text')!;(text as any).getBBox=()=>({x:20,y:20,width:10,height:14});separateTiedStems(root,1);
 const stem=root.querySelector('rect')!;expect(Number(stem.getAttribute('y'))).toBe(39);expect(Number(stem.getAttribute('height'))).toBe(45);expect(stem.getAttribute('data-tied-stem')).toBe('1');
});
it('不改动横线、其他音符的竖线和已留间隙的竖线，缩小时仍留至少4px',()=>{
 const root=document.createElement('div'),values=[[25,24,3,60],[25,24,1,10],[15,24,1,60],[40,24,1,60],[25,19,1,60],[25,45,1,60],[25,24,1,12]];
 root.innerHTML='<svg>'+values.map(([x,y,w,h])=>`<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`).join('')+'<text class="chord-tone-tied" data-note-id="1">X</text></svg>';
 (root.querySelector('text') as any).getBBox=()=>({x:20,y:20,width:10,height:14});const before=root.innerHTML;separateTiedStems(root,.5);expect(root.innerHTML).toBe(before);
 const stem=document.createElementNS('http://www.w3.org/2000/svg','rect');for(const [k,v] of Object.entries({x:25,y:24,width:1,height:60}))stem.setAttribute(k,String(v));root.querySelector('svg')!.append(stem);separateTiedStems(root,.5);expect(Number(stem.getAttribute('y'))).toBe(38);
});
