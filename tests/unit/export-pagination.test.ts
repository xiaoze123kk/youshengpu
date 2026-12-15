import {it,expect} from 'vitest';
import {exportPagination} from '../../src/core/export-pagination';
it('按页返回区间，末页不足一页且页码越界时钳制',()=>{expect(exportPagination(25,1,10)).toEqual({page:1,pages:3,start:0,end:10});expect(exportPagination(25,2,10)).toEqual({page:2,pages:3,start:10,end:20});expect(exportPagination(25,99,10)).toEqual({page:3,pages:3,start:20,end:25});expect(exportPagination(25,0,20)).toEqual({page:1,pages:2,start:0,end:20});});
it('空结果为一页空区间，整页数量不多生成空白末页',()=>{expect(exportPagination(0,5,10)).toEqual({page:1,pages:1,start:0,end:0});expect(exportPagination(20,2,10)).toEqual({page:2,pages:2,start:10,end:20});});
it.each([{total:-1,page:1,size:10},{total:NaN,page:1,size:10},{total:1.5,page:1,size:10},{total:2,page:Infinity,size:10},{total:2,page:1.5,size:10},{total:2,page:1,size:0},{total:2,page:1,size:1.5}])('非法分页参数明确拒绝 $total $page $size',({total,page,size})=>{expect(()=>exportPagination(total,page,size)).toThrow('分页');});
