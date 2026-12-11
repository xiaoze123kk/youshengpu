import {chordDiagramResources} from './chord-diagrams';

// Visual baseline from the user's Yopu reference, at 100% score size.
export const lyricFontSize=18;
export const lyricLineHeight=24;
// Regular Song faces give Chinese lyrics finer strokes and open counters.
export const lyricFontFamily='"SimSun", "Songti SC", "Noto Serif CJK SC", serif';
export const tabLineSpacing=14;
export const lyricLinesPaddingBetween=12;
let lyricMeasurement:CanvasRenderingContext2D|null=null;
/** Use the browser's CJK font metrics instead of alphaTab's Latin lookup table. */
export function measureLyricTextWidth(font:string,text:string):number {
 lyricMeasurement??=document.createElement('canvas').getContext('2d');
 if(!lyricMeasurement)throw new Error('无法测量歌词字体');
 lyricMeasurement.font=font;return lyricMeasurement.measureText(text).width;
}

export function readerResources(withMelody=false){
 const chords=chordDiagramResources();
 return {...chords,
  numberedNotationFont:'22px Arial, sans-serif',
  elementFonts:new Map([...chords.elementFonts,['EffectLyrics' as const,`${lyricFontSize}px ${lyricFontFamily}`]]),
  engravingSettings:{...chords.engravingSettings,tabLineSpacing,...(withMelody?{beamThickness:1,beamSpacing:3,numberedBarRendererBarSize:.8,tieMidpointThickness:.7,staffContentPadding:22}:{})},
 };
}
