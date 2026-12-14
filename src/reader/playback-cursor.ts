import type {BeatGeometry,LayoutSnapshot,MusicPosition} from '../core/contracts';

/** Interpolate only a reported engine tick; never extrapolate a music clock. */
export function playbackCursorX(snapshot:LayoutSnapshot,beat:BeatGeometry,position:MusicPosition|null,reducedMotion=false):number {
 const bounds=beat.cursorBounds??beat.bounds,start=beat.playbackBounds?.startX??bounds.x,span=position?.playbackCursor;
 if(reducedMotion||!position||position.sessionId!==snapshot.sessionId||!span||span.beatId!==beat.id||
  !Number.isFinite(position.playbackTick)||!Number.isFinite(span.startTick)||!Number.isFinite(span.endTick)||span.endTick<=span.startTick)return start;
 const next=snapshot.beats.find(candidate=>candidate.id===span.nextBeatId);
 const system=snapshot.systems.find(row=>row.barIndices.includes(beat.barIndex));
 const nextX=next?.playbackBounds?.startX??next?.cursorBounds?.x??next?.bounds.x;
 const end=next&&system?.barIndices.includes(next.barIndex)&&nextX!==undefined&&nextX>start?nextX:beat.playbackBounds?.endX??bounds.x+bounds.width;
 const ratio=Math.max(0,Math.min(1,(position.playbackTick-span.startTick)/(span.endTick-span.startTick)));
 return start+Math.max(0,end-start)*ratio;
}
