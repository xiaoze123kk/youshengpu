interface RendererFactory {effectBands?:{effect:{effectId:string;placementCategory?:number}}[];}

/** alphaTab 1.9 category 3 reserves a shared skyline lane across the system.
 * Category 2 places each chord separately against its local notes and ties,
 * which makes equally sized diagrams jump up and down within the same row.
 */
export function configureChordRendering(environment:unknown):void {
 const factories=(environment as {defaultRenderers?:RendererFactory[]}).defaultRenderers;
 const chord=factories?.flatMap(factory=>factory.effectBands??[]).find(band=>band.effect.effectId==='EffectChordNames');
 if(!chord)throw new Error('当前乐谱引擎不支持已验证的和弦排版结构');
 chord.effect.placementCategory=3;
}
