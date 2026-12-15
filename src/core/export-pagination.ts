export function exportPagination(total:number,requestedPage:number,pageSize:number){
 if(!Number.isInteger(total)||total<0||!Number.isInteger(requestedPage)||!Number.isInteger(pageSize)||pageSize<1)throw new Error('无效的曲谱分页参数');
 const pages=Math.max(1,Math.ceil(total/pageSize)),page=Math.min(pages,Math.max(1,requestedPage)),start=(page-1)*pageSize;
 return {page,pages,start,end:Math.min(total,start+pageSize)};
}
