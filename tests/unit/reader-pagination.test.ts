import {describe,it,expect} from 'vitest';
import {paginateSystems,projectPoint,unprojectPoint,visiblePages,findPage} from '../../src/reader/pagination';

const row=(index:number,top:number,bottom:number,barIndices=[index])=>({index,top,bottom,barIndices});
describe('真实谱行分页与投影',()=>{
  it('保留谱头和谱尾，整行分页，奇数末页只显示一页',()=>{
    const pages=paginateSystems([row(0,30,110),row(1,120,200),row(2,210,290)],150,310);
    expect(pages.map(p=>[p.top,p.bottom,p.systemIndices,p.barIndices])).toEqual([[0,110,[0],[0]],[120,200,[1],[1]],[210,310,[2],[2]]]);
    expect(visiblePages(2,2,pages.length)).toEqual([2]);expect(visiblePages(1,2,pages.length)).toEqual([0,1]);
    expect(findPage(pages,1)).toBe(1);expect(findPage(pages,50)).toBeNull();
  });
  it('刚好容纳不提前翻页，超过一像素才翻页',()=>{
    expect(paginateSystems([row(0,0,50),row(1,50,100)],100,100)).toHaveLength(1);
    expect(paginateSystems([row(0,0,50),row(1,50,101)],100,101)).toHaveLength(2);
  });
  it('交叠的谱行作为整体保留，超高行允许滚动',()=>{
    const pages=paginateSystems([row(1,80,250),row(0,0,100),row(2,260,300)],100,320);
    expect(pages.map(p=>p.systemIndices)).toEqual([[0,1],[2]]);expect(pages[0].bottom-pages[0].top).toBeGreaterThan(100);
    expect(pages[1].bottom).toBe(320);
    expect(paginateSystems([row(1,0,20),row(0,0,10)],100,20)[0].systemIndices).toEqual([0,1]);
  });
  it('空内容无假页，参数和几何错误明确拒绝',()=>{
    expect(paginateSystems([],100,0)).toEqual([]);
    for(const h of [0,-1,NaN])expect(()=>paginateSystems([],h,0)).toThrow();
    expect(()=>paginateSystems([row(0,20,10)],100,100)).toThrow();
    expect(()=>paginateSystems([row(0,0,Infinity)],100,100)).toThrow();
    expect(()=>paginateSystems([],100,-1)).toThrow();
  });
  it('单页与双页翻页边界夹紧，无页时为空',()=>{
    expect(visiblePages(-5,2,5)).toEqual([0,1]);expect(visiblePages(99,2,5)).toEqual([4]);
    expect(visiblePages(2,1,5)).toEqual([2]);expect(visiblePages(0,2,0)).toEqual([]);
    expect(()=>visiblePages(0,3,5)).toThrow();
  });
  it('左右页偏移、谱面缩放及页内滚动可逆，不依赖屏幕原点',()=>{
    const transform={left:520,top:40,scale:1.25,sourceTop:300,scrollTop:50};
    const source={x:80,y:380};expect(unprojectPoint(projectPoint(source,transform),transform)).toEqual(source);
    expect(projectPoint(source,transform)).toEqual({x:620,y:90});
    expect(()=>projectPoint(source,{...transform,scale:0})).toThrow();
  });
});
