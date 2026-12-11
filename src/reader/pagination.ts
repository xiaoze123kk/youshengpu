import type {ReaderPage,SystemGeometry} from '../core/contracts';

/** A page contains whole systems; overlapping visual content is kept in one atomic block. */
export function paginateSystems(systems:readonly SystemGeometry[],pageHeight:number,totalHeight:number,columns:1|2=1):ReaderPage[]{
  if(columns!==1&&columns!==2)throw new Error('每组只能显示一页或两页');
  if(!Number.isFinite(pageHeight)||pageHeight<=0||!Number.isFinite(totalHeight)||totalHeight<0)throw new Error('无效的分页尺寸');
  if(systems.some(s=>!Number.isFinite(s.top)||!Number.isFinite(s.bottom)||s.top<0||s.bottom<s.top))throw new Error('无效的谱行几何信息');
  const sorted=[...systems].sort((a,b)=>a.top-b.top||a.index-b.index);
  const blocks:{top:number;bottom:number;systems:SystemGeometry[]}[]=[];
  for(const system of sorted){
    const last=blocks.at(-1);
    if(last&&system.top<last.bottom){last.bottom=Math.max(last.bottom,system.bottom);last.systems.push(system);}
    else blocks.push({top:system.top,bottom:system.bottom,systems:[system]});
  }
  type Block=typeof blocks[number];
  const groups:Block[][]=[];
  let group:Block[]|null=null,top=0;
  for(const block of blocks){
    if(!group||block.bottom-top>pageHeight){
      top=groups.length?block.top:0;group=[];groups.push(group);
    }
    group.push(block);
  }
  if(columns===2){
    for(let i=0;i<groups.length;i+=2){
      // Keep the membership of each existing two-page spread. Only move its
      // boundary, preserving whole (possibly overlapping) systems and order.
      const pair=groups.slice(i,i+2).flat();
      if(pair.length<2)continue;
      const start=i===0?0:pair[0].top,total=pair.reduce((n,b)=>n+b.systems.length,0);
      let split=groups[i].length,bestCount=Infinity,bestHeight=Infinity,leftCount=0;
      for(let cut=1;cut<pair.length;cut++){
        leftCount+=pair[cut-1].systems.length;
        const leftHeight=pair[cut-1].bottom-start,rightHeight=pair.at(-1)!.bottom-pair[cut].top;
        if((leftHeight>pageHeight&&cut>1)||(rightHeight>pageHeight&&pair.length-cut>1))continue;
        const countDifference=Math.abs(total-2*leftCount),heightDifference=Math.abs(leftHeight-rightHeight);
        if(countDifference<bestCount||countDifference===bestCount&&heightDifference<=bestHeight){
          split=cut;bestCount=countDifference;bestHeight=heightDifference;
        }
      }
      groups.splice(i,2,pair.slice(0,split),pair.slice(split));
    }
  }
  const pages=groups.map((items,index):ReaderPage=>({index,top:index?items[0].top:0,bottom:items.at(-1)!.bottom,systemIndices:items.flatMap(b=>b.systems.map(s=>s.index)),barIndices:items.flatMap(b=>b.systems.flatMap(s=>s.barIndices))}));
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
