import type {model,rendering} from '@coderline/alphatab';

/** Swap only the public rendering input. API score, MIDI, tick lookup and the
 * single player retain the guitar model. Both models retain guitar beat IDs. */
export function bindDisplayScore(renderer:Pick<rendering.IScoreRenderer,'renderScore'>,playback:model.Score,display:model.Score):()=>void {
 const original=renderer.renderScore;
 renderer.renderScore=function(score,tracks,hints){return original.call(this,score===playback?display:score,tracks,hints);};
 return ()=>{renderer.renderScore=original;};
}
