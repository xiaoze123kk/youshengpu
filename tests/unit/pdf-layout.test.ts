import {it,expect} from 'vitest';
import {pdfPages,PDF_WIDTH,PDF_HEIGHT} from '../../src/core/pdf-layout';
it('按完整谱行分页，保留所有小节及首尾内容',()=>{const systems=[0,1,2].map(index=>({index,top:30+index*550,bottom:530+index*550,barIndices:[index*2,index*2+1]}));const pages=pdfPages(systems,1680);expect(pages).toHaveLength(3);expect(pages.flatMap(p=>p.barIndices)).toEqual([0,1,2,3,4,5]);expect(pages[0].top).toBe(0);expect(pages.at(-1)!.bottom).toBe(1680);expect(PDF_WIDTH).toBeLessThan(PDF_HEIGHT);});
it('超高完整谱行缩放，不裁切；没有谱行时明确失败',()=>{expect(pdfPages([{index:0,top:0,bottom:2000,barIndices:[0]}],2000)[0].scale).toBeLessThan(1);expect(()=>pdfPages([],0)).toThrow('谱行');});
