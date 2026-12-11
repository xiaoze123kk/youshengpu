import {describe,it,expect} from 'vitest';
import {paginateSystems,projectPoint,unprojectPoint,visiblePages,findPage} from '../../src/reader/pagination';

const row=(index:number,top:number,bottom:number,barIndices=[index])=>({index,top,bottom,barIndices});
describe('真实谱行分页与投影',()=>{
  it('双页按原来的页组连续阅读，每组重新均分谱行，单页不变',()=>{
    const systems=Array.from({length:13},(_,i)=>row(i,i*100,i*100+90));
    expect(paginateSystems(systems,400,1310).map(p=>p.systemIndices.length)).toEqual([4,4,4,1]);
    const pages=paginateSystems(systems,400,1310,2);
    expect(pages.map(p=>p.systemIndices.length)).toEqual([4,4,3,2]);
    expect(pages.flatMap(p=>p.barIndices)).toEqual(systems.map(s=>s.index));
    expect(pages.map(p=>p.index)).toEqual([0,1,2,3]);expect(pages[0].top).toBe(0);expect(pages.at(-1)!.bottom).toBe(1310);
  });
  it('最后一组即使未填满一页也均衡到左右，单行保持整行',()=>{
    expect(paginateSystems([row(0,20,90),row(1,100,190),row(2,200,290)],500,310,2).map(p=>p.systemIndices)).toEqual([[0,1],[2]]);
    expect(paginateSystems([row(0,20,90)],500,100,2).map(p=>p.systemIndices)).toEqual([[0]]);
    expect(paginateSystems([],100,0,2)).toEqual([]);
  });
  it('均分优先保证页面能容纳整行，不拆开重叠谱行或超高行',()=>{
    const uneven=[row(0,0,290),row(1,300,330),row(2,340,370),row(3,380,410)];
    expect(paginateSystems(uneven,300,410,2).map(p=>p.systemIndices)).toEqual([[0],[1,2,3]]);
    expect(paginateSystems([row(0,0,150),row(1,100,200),row(2,210,240)],100,240,2).map(p=>p.systemIndices)).toEqual([[0,1],[2]]);
    expect(paginateSystems([row(0,0,500)],100,500,2)).toHaveLength(1);
  });
  it('谱行数相同时按高度选择均衡切分，并拒绝无效列数',()=>{
    expect(paginateSystems([row(0,0,200),row(1,210,230),row(2,240,260)],500,260,2).map(p=>p.systemIndices)).toEqual([[0],[1,2]]);
    expect(()=>paginateSystems([],100,0,3 as 2)).toThrow();
  });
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
