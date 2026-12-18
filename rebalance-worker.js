import {splitScore,rebalanceScore} from './arrange.js?v=20261217-player3';
self.onmessage=event=>{
 try{const {voices,bpm,partCount,instruments,volumes}=event.data;self.postMessage({result:event.data.split?splitScore(voices,bpm):rebalanceScore(voices,bpm,partCount,instruments,2400,volumes)})}
 catch(error){self.postMessage({error:error?.message||'楽譜を調整できませんでした。'})}
};
