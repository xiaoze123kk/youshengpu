import {it,expect} from 'vitest';
import {NotationElement,Settings} from '@coderline/alphatab';
import {readerNotationElements} from '../../src/engine/alphatab/notation-visibility';

it.each([
 NotationElement.EffectLeftHandTap,NotationElement.EffectTap,NotationElement.EffectFingering,
 NotationElement.EffectHarmonics,NotationElement.EffectLetRing,NotationElement.EffectPalmMute,
 NotationElement.EffectPickSlide,NotationElement.EffectPickStroke,NotationElement.EffectWhammyBar,
 NotationElement.EffectTrill,NotationElement.EffectBeatBarre,NotationElement.EffectRasgueado,
 NotationElement.EffectDynamics,
 NotationElement.EffectCrescendo,
])('隐藏同类演奏提示 %s',element=>{
 const settings=new Settings();settings.notation.elements=readerNotationElements();
 expect(settings.notation.isNotationElementVisible(element)).toBe(false);
});
it('和弦、歌词、速度、反复及段落信息沿用引擎默认显示规则',()=>{
 const settings=new Settings();settings.notation.elements=readerNotationElements();
 expect(settings.notation.isNotationElementVisible(NotationElement.EffectLeftHandTap)).toBe(false);
 for(const element of [NotationElement.EffectChordNames,NotationElement.ChordDiagrams,NotationElement.EffectLyrics,NotationElement.EffectTempo,NotationElement.EffectAlternateEndings,NotationElement.EffectMarker])expect(settings.notation.isNotationElementVisible(element)).toBe(true);
});
