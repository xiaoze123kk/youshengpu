import {NotationElement} from '@coderline/alphatab';

/** Hide technique hints through renderer settings, preserving source and playback. */
export function readerNotationElements():Map<NotationElement,boolean>{
 return new Map([
  NotationElement.EffectLeftHandTap,NotationElement.EffectTap,NotationElement.EffectFingering,
  NotationElement.EffectHarmonics,NotationElement.EffectLetRing,NotationElement.EffectPalmMute,
  NotationElement.EffectPickSlide,NotationElement.EffectPickStroke,NotationElement.EffectWhammyBar,
  NotationElement.EffectTrill,NotationElement.EffectBeatBarre,NotationElement.EffectRasgueado,
  NotationElement.EffectDynamics,
  NotationElement.EffectCrescendo,
 ].map(element=>[element,false]));
}
