const ns='http://www.w3.org/2000/svg';

/** Reserve compact chord space in the engine, so pagination uses the new size too. */
export function chordDiagramResources(){return {
 elementFonts:new Map([['EffectChordNames' as const,'10px Arial, sans-serif']]),
 engravingSettings:{chordDiagramStringSpacing:6.9,chordDiagramFretSpacing:8.05,chordDiagramPaddingX:8,chordDiagramPaddingY:2,chordDiagramLineWidth:.55,chordDiagramFretHeight:.55,chordDiagramNutHeight:.7},
};}

function svg(tag:string,attributes:Record<string,string|number>,text?:string):SVGElement {
 const element=document.createElementNS(ns,tag);
 for(const [name,value] of Object.entries(attributes))element.setAttribute(name,String(value));
 if(text!==undefined)element.textContent=text;return element;
}
const number=(element:Element,name:string)=>Number(element.getAttribute(name));
interface Diagram {elements:Element[];frets:number[];firstFret:number;barres:{start:number;end:number;fret:number}[];}

/** alphaTab 1.9 emits each chord as consecutive SVG primitives, without an effect group.
 * Validate the complete fretboard before replacing anything. Unknown output stays intact.
 * Read its already-rendered geometry rather than matching by name: the same name can have
 * different fingerings. Neither the score model nor any playback data is changed here.
 */
function readDiagram(name:Element,scale:number):Diagram|null {
 const elements=[name],frets:number[]=[];let next=name.nextElementSibling;
 const take=()=>{const current=next!;elements.push(current);next=current.nextElementSibling;return current;};
 for(let i=0;i<6;i++){
  if(!next)return null;
  const text=next.textContent!;
  if(next.tagName==='g'&&(text==='\ue859'||text==='\ue85a'))frets.push(text==='\ue859'?-1:0);
  else if(next.tagName==='text'&&/^[1-9]\d*$/.test(text))frets.push(Number(text));
  else return null;
  take();
 }
 const strings:Element[]=[];
 for(let i=0;i<6;i++){
  if(next?.tagName!=='rect'||number(next,'width')>2*scale||number(next,'height')<20*scale)return null;
  strings.push(take());
 }
 const left=number(strings[0],'x'),top=number(strings[0],'y'),width=number(strings[5],'x')-left;
 if(!Number.isFinite(left+top+width)||width<=0)return null;
 let firstFret=1;
 if(next?.tagName==='text'&&/^(?:[2-9]|[1-9]\d+)$/.test(next.textContent!))firstFret=Number(take().textContent);
 // Nut plus six fret lines (five frets in alphaTab's default diagram).
 const lines:Element[]=[];
 for(let i=0;i<7;i++){if(next?.tagName!=='rect')return null;lines.push(take());}
 for(let i=0;i<frets.filter(f=>f>0).length;i++){
  if(next?.tagName!=='g'||next.textContent!=='\ue858')return null;take();
 }
 const barres:Diagram['barres']=[];
 const spacing=(number(lines[6],'y')-top)/5;
 if(!Number.isFinite(spacing)||spacing<=0)return null;
 while(next?.tagName==='rect'){
  const x=number(next,'x'),y=number(next,'y'),w=number(next,'width'),h=number(next,'height');
  if(x<left||x+w>left+width+.01*scale||y<top||y+h>top+spacing*5||h<=scale)break;
  barres.push({start:(x-left)/width*28,end:(x+w-left)/width*28,fret:(y+h/2-top)/spacing});take();
 }
 return {elements,frets,firstFret,barres};
}

function drawDiagram(name:Element,diagram:Diagram,scale:number):SVGElement {
 const x=number(name,'x'),y=number(name,'y'),group=svg('g',{class:'yopu-chord',role:'img','aria-label':`${name.textContent} 和弦指法图`});
 // alphaTab's stylesheet sets an alphabetic baseline; inline style must override it.
 group.append(svg('text',{class:'yopu-chord-name',x,y,fill:'#cd5c5c','font-family':'Arial, sans-serif','font-size':13*scale,'font-style':'normal','font-weight':400,'text-anchor':'middle',style:'dominant-baseline:hanging'},name.textContent!));
 const board=svg('g',{transform:`translate(${x-14*scale*1.15} ${y+17*scale}) scale(${scale*1.15})`});group.append(board);
 const count=Math.max(4,...diagram.frets),spacing=28/count;
 const grid=svg('g',{class:'yopu-chord-grid',fill:'none',stroke:'#808080','stroke-width':.55});board.append(grid);
 for(let i=0;i<6;i++)grid.append(svg('line',{class:'yopu-chord-string',x1:i*5.6,y1:0,x2:i*5.6,y2:28}));
 for(let i=0;i<=count;i++)grid.append(svg('line',{class:'yopu-chord-fret',x1:0,y1:i*spacing,x2:28,y2:i*spacing}));
 diagram.frets.forEach((fret,i)=>{
  const x=i*5.6;
  if(fret>0)board.append(svg('circle',{class:'yopu-chord-dot',cx:x,cy:(fret-.5)*spacing,r:2.3,fill:'#202020'}));
  else if(fret===0)board.append(svg('circle',{class:'yopu-chord-open',cx:x,cy:-3.6,r:1.6,fill:'#fff',stroke:'#202020','stroke-width':.65}));
  else board.append(svg('path',{class:'yopu-chord-muted',d:`M${x-1.8},-5.4 l3.6,3.6 M${x+1.8},-5.4 l-3.6,3.6`,fill:'none',stroke:'#202020','stroke-width':.7}));
 });
 // The user prefers separate fingers for this open D/F# voicing (low to high).
 // Keep every source fret/open string and the playback model; only omit its barre.
 const openDFSharp=name.textContent==='D/F#'&&diagram.firstFret===1&&diagram.frets.join(',')==='2,0,0,2,3,2';
 for(const barre of openDFSharp?[]:diagram.barres)board.append(svg('line',{class:'yopu-chord-barre',x1:barre.start,y1:barre.fret*spacing,x2:barre.end,y2:barre.fret*spacing,stroke:'#202020','stroke-width':4.6,'stroke-linecap':'round'}));
 if(diagram.firstFret>1)board.append(svg('text',{class:'yopu-chord-first-fret',x:-5,y:spacing/2,fill:'#202020','font-family':'Arial, sans-serif','font-size':8,style:'dominant-baseline:middle','text-anchor':'end'},String(diagram.firstFret)));
 return group;
}

export function restyleChordDiagrams(root:HTMLElement,scale=1):number {
 let changed=0;
 for(const name of root.querySelectorAll<SVGTextElement>('svg text[text-anchor="middle"]')){
  if(!(Math.abs(parseFloat(name.style.fontSize)-10*scale)<.0001)||name.style.fontFamily!=='Arial, sans-serif'||name.style.getPropertyValue('dominant-baseline')!=='hanging')continue;
  const diagram=readDiagram(name,scale);if(!diagram)continue;
  name.before(drawDiagram(name,diagram,scale));for(const element of diagram.elements)element.remove();changed++;
 }
 return changed;
}
