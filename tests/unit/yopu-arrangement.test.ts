import {it,expect} from 'vitest';
import {readerResources} from '../../src/engine/alphatab/reader-typography';

it('参考谱使用细节奏线与简谱减时线，保留字号和六线间距',()=>{
 const resources=readerResources(true);
 expect(resources.engravingSettings).toMatchObject({beamThickness:1,beamSpacing:3,numberedBarRendererBarSize:.8,staffContentPadding:22,tabLineSpacing:14});
 expect(resources.numberedNotationFont).toBe('22px Arial, sans-serif');
});
