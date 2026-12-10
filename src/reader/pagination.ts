import type {ReaderPage,SystemGeometry} from '../core/contracts';

/** A page contains whole systems; overlapping visual content is kept in one atomic block. */
export function paginateSystems(systems:readonly SystemGeometry[],pageHeight:number,totalHeight:number):ReaderPage[]{
  if(!Number.isFinite(pageHeight)||pageHeight<=0||!Number.isFinite(totalHeight)||totalHeight<0)throw new Error('无效的分页尺寸');
  if(systems.some(s=>!Number.isFinite(s.top)||!Number.isFinite(s.bottom)||s.top<0||s.bottom<s.top))throw new Error('无效的谱行几何信息');
  const sorted=[...systems].sort((a,b)=>a.top-b.top||a.index-b.index);
  const blocks:{top:number;bottom:number;systems:SystemGeometry[]}[]=[];
  for(const system of sorted){
    const last=blocks.at(-1);
    if(last&&system.top<last.bottom){last.bottom=Math.max(last.bottom,system.bottom);last.systems.push(system);}
    else blocks.push({top:system.top,bottom:system.bottom,systems:[system]});
  }
  const pages:ReaderPage[]=[];
  let page:ReaderPage|null=null;
  for(const block of blocks){
    if(!page||page.systemIndices.length>0&&block.bottom-page.top>pageHeight){
      page={index:pages.length,top:pages.length?block.top:0,bottom:block.bottom,systemIndices:[],barIndices:[]};pages.push(page);
    }
    page.bottom=block.bottom;
    page.systemIndices.push(...block.systems.map(s=>s.index));
    page.barIndices.push(...block.systems.flatMap(s=>s.barIndices));
  }
  const last=pages.at(-1);if(last)last.bottom=Math.max(last.bottom,totalHeight);
  return pages;
}

export function visiblePages(page:number,count:number,total:number):number[]{
  if(count!==1&&count!==2)throw new Error('每组只能显示一页或两页');
  if(total<=0)return [];
  const first=Math.min(Math.floor((total-1)/count)*count,Math.max(0,Math.floor(page/count)*count));
  return Array.from({length:Math.min(count,total-first)},(_,i)=>first+i);
}
export function findPage(pages:readonly ReaderPage[],barIndex:number):number|null{
  return pages.find(p=>p.barIndices.includes(barIndex))?.index??null;
}
export interface Point {x:number;y:number;}
export interface PageTransform {left:number;top:number;scale:number;sourceTop:number;scrollTop:number;}
function validScale(transform:PageTransform){if(!Number.isFinite(transform.scale)||transform.scale<=0)throw new Error('无效的坐标比例');}
export function projectPoint(point:Point,transform:PageTransform):Point{
  validScale(transform);
  return {x:transform.left+point.x*transform.scale,y:transform.top+(point.y-transform.sourceTop)*transform.scale-transform.scrollTop};
}
export function unprojectPoint(point:Point,transform:PageTransform):Point{
  validScale(transform);
  return {x:(point.x-transform.left)/transform.scale,y:(point.y-transform.top+transform.scrollTop)/transform.scale+transform.sourceTop};
}
