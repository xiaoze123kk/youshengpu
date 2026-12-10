import type {FollowMode} from '../core/contracts';
export interface ReadingFollow {sessionId:string|null;mode:FollowMode;}
export type ReadingAction={type:'session'|'manual'|'return'|'seek';sessionId:string|null};
export const initialReadingFollow:ReadingFollow={sessionId:null,mode:'following'};
/** Only navigation changes follow mode. Engine progress, speed and pause carry no navigation intent. */
export function readingFollow(state:ReadingFollow,action:ReadingAction):ReadingFollow {
 if(action.type==='session')return action.sessionId===state.sessionId?state:{sessionId:action.sessionId,mode:'following'};
 if(!state.sessionId||action.sessionId!==state.sessionId)return state;
 return {...state,mode:action.type==='manual'?'freeReading':'following'};
}
