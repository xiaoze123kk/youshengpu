const ns='http://www.w3.org/2000/svg';
interface Line {element:SVGPathElement;left:number;right:number;y:number;height:number;level?:number;}
const lineSpacing=3.05;
// 22px Arial + SVG middle baseline: this leaves ~3px below the actual digit
// ink. The font's full bounding box includes descender space and is too tall.
const underlineOffset=9;
function drawLine(line:Line,element:SVGPathElement,left=line.left,right=line.right):void {
 const top=line.y-line.height/2,bottom=line.y+line.height/2;
 element.setAttribute('d',`M${left},${top} L${right},${top} L${right},${bottom} L${left},${bottom} z`);
 element.classList.add('yopu-duration-line');element.setAttribute('data-line-y',String(line.y));element.setAttribute('data-line-level',String(line.level));
}

/** Pinned alphaTab SVG adaptation: its octave dots otherwise sit between
 * duration lines and its beam layout pushes the lines below the dot's box.
 * Anchor all duration lines close to the digit, with the low dot on line two.
 * This changes display only, within engine-reserved bounds. */
export function restyleNumberedNotation(root:HTMLElement,scale:number):void {
 for(const svg of root.querySelectorAll('svg')){
  const lines:Line[]=[];
  for(const element of svg.querySelectorAll<SVGPathElement>(':scope > path')){
   const d=element.getAttribute('d')??'';if(!/^\s*M[^QCHVSA]*z\s*$/i.test(d))continue;
   const values=d.match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi)?.map(Number);if(values?.length!==8)continue;
   const xs=[...new Set(values.filter((_,i)=>i%2===0))],ys=[...new Set(values.filter((_,i)=>i%2===1))];
   if(xs.length!==2||ys.length!==2)continue;
   const left=Math.min(...xs),right=Math.max(...xs),height=Math.abs(ys[1]-ys[0]);
   if(height>1.5*scale||right-left<3*scale)continue;
   lines.push({element,left,right,y:(ys[0]+ys[1])/2,height});
  }
  const digits=[...svg.querySelectorAll<SVGGElement>('g.yopu-melody')].flatMap(group=>{
   const digit=group.querySelector<SVGTextElement>(':scope > text');if(!digit?.hasAttribute('x')||!digit.hasAttribute('y'))return [];
   const x=Number(digit.getAttribute('x')),baseline=Number(digit.getAttribute('y')),fontSize=parseFloat(digit.style.fontSize)||22*scale;
   return [{group,baseline,fontSize,center:x+fontSize*.28}];
  });
  // Each native beat emits parallel stripe segments with identical x bounds.
  // Rebuild their order from the digit downwards, including single-line beats
  // without a low dot. Low-dot bounds must not push a whole beam group down.
  const stripes=new Map<string,{digit:typeof digits[number];lines:Line[]}>();
  for(const line of lines){
   const digit=digits.find(d=>d.center>=line.left&&d.center<=line.right&&line.y>d.baseline&&line.y<d.baseline+40*scale);if(!digit)continue;
   const key=`${line.left}:${line.right}:${digit.baseline}`,stripe=stripes.get(key)??{digit,lines:[]};stripe.lines.push(line);stripes.set(key,stripe);
  }
  for(const {digit,lines:stripe} of stripes.values())stripe.sort((a,b)=>a.y-b.y).forEach((line,level)=>{
   line.level=level;line.y=digit.baseline+digit.fontSize*underlineOffset/22+level*lineSpacing*scale;drawLine(line,line.element);
  });
  const gaps=new Map<Line,{left:number;right:number}[]>();
  for(const {group,baseline,fontSize} of digits){
   const lower=[...group.querySelectorAll<SVGGElement>('g.at')].flatMap(dot=>{
    if(dot.textContent!=='\ue1e7')return [];
    const match=dot.getAttribute('transform')?.match(/^translate\(\s*([-\d.e]+)[ ,]+([-\d.e]+)\s*\)$/i);if(!match)return [];
    const x=Number(match[1]),y=Number(match[2]);return y>baseline?[{dot,x,y}]:[];
   }).sort((a,b)=>a.y-b.y);
   if(!lower.length)continue;
   const x=lower[0].x,nearby=lines.filter(line=>line.level!==undefined&&line.left<=x&&line.right>=x&&line.y>baseline&&line.y<baseline+32*scale);
   if(!nearby.length)continue;
   const target=baseline+fontSize*underlineOffset/22+lineSpacing*scale;
   lower.forEach(({dot,x},index)=>{
    const y=target+index*7.2*scale,circle=document.createElementNS(ns,'circle');
    circle.setAttribute('class','yopu-octave-dot');circle.setAttribute('cx',String(x));circle.setAttribute('cy',String(y));circle.setAttribute('r',String(1.5*scale));dot.replaceWith(circle);
    for(const line of nearby)if(Math.abs(line.y-y)<scale){const cuts=gaps.get(line)??[];cuts.push({left:x-3.5*scale,right:x+3.5*scale});gaps.set(line,cuts);}
   });
  }
  for(const [line,cuts] of gaps){
   let start=line.left;
   const segment=(end:number)=>{
    if(end<=start)return;
    const path=document.createElementNS(ns,'path');drawLine(line,path,start,end);path.setAttribute('style',line.element.getAttribute('style')??'stroke:none');line.element.before(path);
   };
   for(const cut of cuts.sort((a,b)=>a.left-b.left)){segment(Math.max(line.left,cut.left));start=Math.max(start,cut.right);}
   segment(line.right);line.element.remove();
  }
 }
}
