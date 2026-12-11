interface RendererFactory {effectBands?:{effect:{effectId:string;placementCategory?:number};order?:number}[];}

/** alphaTab 1.9 category 3 reserves a shared skyline lane across the system.
 * Keep the chord lane nearest the notes, with structural headings outside it.
 * Category 2 lets different headers interleave locally and leaves the shared
 * chord lane above them all, producing overlaps and a large first-row gap.
 */
export function configureChordRendering(environment:unknown):void {
 const factories=(environment as {defaultRenderers?:RendererFactory[]}).defaultRenderers;
 const bands=factories?.flatMap(factory=>factory.effectBands??[]);
 const chord=bands?.find(band=>band.effect.effectId==='EffectChordNames');
 if(!chord)throw new Error('当前乐谱引擎不支持已验证的和弦排版结构');
 const orders=new Map([['EffectChordNames',400],['EffectMarker',300],['EffectTempo',200],['EffectCapo',100]]);
 for(const band of bands!){
  const order=orders.get(band.effect.effectId);if(order===undefined)continue;
  band.effect.placementCategory=3;band.order=order;
 }
}
