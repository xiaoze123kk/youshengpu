// @vitest-environment jsdom
import {it,expect} from 'vitest';
import {restyleTupletSlurs} from '../../src/engine/alphatab/tuplet-slurs';
function setup(){
 const group={beats:[] as any[]},notes=[0,1,2].map(i=>({id:i,string:5,isVisible:true,isLeftHandTapped:i<2,beat:{id:i,tupletGroup:group}}));group.beats=notes.map(n=>({notes:[n]}));
 const bounds=notes.map(note=>({note})),beats=[{notes:bounds}],lookup={staffSystems:[{bars:[{bars:[{beats}]}]}]};
 const root=document.createElement('div');root.innerHTML='<svg>'+notes.map((n,i)=>`<g class="b${i}"><text x="${30+i*20}" y="50" data-note-id="${i}" style="font-size:14px">X</text>${i<2?`<path d="M${10.2+i*20},50 C1,2,3,4,${30+i*20},50 C1,2,3,4,${10.2+i*20},50 z"/><path d="M1,2 L3,4"/>`:''}</g>`).join('')+'</svg>';
 return {root,notes,group,beats,lookup,run:()=>restyleTupletSlurs(root,lookup as any,1)};
}
it('将两条自点弦短弧改为连接三音的圆弧，保留其他路径和模型',()=>{
 const f=setup(),before=f.notes.map(n=>({...n}));f.run();expect(f.root.querySelectorAll('.tuplet-legato')).toHaveLength(1);expect(f.root.querySelectorAll('path')).toHaveLength(3);expect(f.root.querySelector('.tuplet-legato')!.getAttribute('d')).toContain('M34.62,38.8');expect(f.notes).toEqual(before);
});
it('不改动非三音组、非点弦连续组、隐藏音符与跨分片缺少的字形',()=>{
 for(const change of [(f:ReturnType<typeof setup>)=>f.group.beats.pop(),(f:ReturnType<typeof setup>)=>{f.notes[0].isLeftHandTapped=false;},(f:ReturnType<typeof setup>)=>{f.notes[1].isLeftHandTapped=false;},(f:ReturnType<typeof setup>)=>{f.notes[2].isLeftHandTapped=true;},(f:ReturnType<typeof setup>)=>{f.notes[1].isVisible=false;},(f:ReturnType<typeof setup>)=>f.root.querySelector('g.b2')!.remove(),(f:ReturnType<typeof setup>)=>{f.group.beats[1].notes=[];}]){const f=setup();change(f);f.run();expect(f.root.querySelector('.tuplet-legato')).toBeNull();}
});
it('非连音组和没有音符的节拍保持不变，未识别原路径不删除',()=>{
 const f=setup();f.notes[0].beat.tupletGroup=null as any;f.beats.push({notes:null} as any);f.root.querySelector('path')!.setAttribute('d','M1,2 C3,4,5,6,7,8');f.run();expect(f.root.querySelector('path')!.getAttribute('d')).toBe('M1,2 C3,4,5,6,7,8');
});
