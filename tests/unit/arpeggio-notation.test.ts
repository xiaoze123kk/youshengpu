// @vitest-environment jsdom
import {it,expect} from 'vitest';
import {restyleArpeggios} from '../../src/engine/alphatab/arpeggio-notation';
function setup(type=4){
 const root=document.createElement('div');root.innerHTML='<svg><g class="b1"><path d="M50,20 L54,28 L46,28 z"/><g transform="rotate(90)"><text>波浪字体</text></g><text data-tab-symbol=""></text></g></svg>';
 const beat={id:1,brushType:type},bounds={beat,notes:[{noteHeadBounds:{y:120,h:14}},{noteHeadBounds:{y:176,h:14}}]},lookup={staffSystems:[{bars:[{bars:[{beats:[bounds]}]}]}]};
 return {root,bounds,lookup,run:()=>restyleArpeggios(root,lookup as any,0,100,1)};
}
it('上行琶音替换成舒展细曲线和开放箭头，保留方向与其他音符',()=>{
 const f=setup();f.run();const wave=f.root.querySelector('.arpeggio-wave')!,head=f.root.querySelector('.arpeggio-arrow')!;expect(wave.getAttribute('d')).toContain(' C');expect(wave.getAttribute('stroke-width')).toBe('0.7');expect(head.getAttribute('d')).toBe('M47.5,26 L50,20 L52.5,26');expect(head.getAttribute('fill')).toBe('none');expect(f.root.querySelector('g[transform]')).toBeNull();expect(f.root.querySelector('text[data-tab-symbol]')).toBeTruthy();
});
it('下行琶音保留向下箭头；普通扫弦保持原样',()=>{
 const f=setup(3);f.root.querySelector('path')!.setAttribute('d','M50,90 L54,82 L46,82 z');f.run();expect(f.root.querySelector('.arpeggio-arrow')!.getAttribute('d')).toBe('M47.5,84 L50,90 L52.5,84');
 const normal=setup(1),before=normal.root.innerHTML;normal.run();expect(normal.root.innerHTML).toBe(before);
});
it('缺少当前分片、箭头或音符几何时不猜测；短琶音不越过边界',()=>{
 for(const patch of [(f:ReturnType<typeof setup>)=>{f.root.innerHTML='<svg/>';},(f:ReturnType<typeof setup>)=>{f.bounds.notes=[];},(f:ReturnType<typeof setup>)=>{f.root.querySelector('path')!.remove();}]){const f=setup();patch(f);const before=f.root.innerHTML;f.run();expect(f.root.innerHTML).toBe(before);}
});
it('损坏路径、空几何与过短范围保持原图，不删除普通变换组',()=>{
 for(const patch of [(f:ReturnType<typeof setup>)=>{f.bounds.notes=null as any;},(f:ReturnType<typeof setup>)=>{f.root.querySelector('path')!.removeAttribute('d');},(f:ReturnType<typeof setup>)=>{f.bounds.notes=[{noteHeadBounds:{y:120,h:1}}];}]){const f=setup();patch(f);const before=f.root.innerHTML;f.run();expect(f.root.innerHTML).toBe(before);}
 const f=setup();f.root.querySelector('g[transform]')!.setAttribute('transform','translate(1 2)');f.run();expect(f.root.querySelector('g[transform]')).toBeTruthy();
});
