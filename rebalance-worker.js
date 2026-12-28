import {splitScore,rebalanceScore} from './arrange.js?v=20261228-lead-lock1';
self.onmessage=event=>{
 try{const {voices,bpm,partCount,instruments,volumes,protectLead}=event.data;self.postMessage({result:event.data.split?splitScore(voices,bpm):rebalanceScore(voices,bpm,partCount,instruments,2400,volumes,protectLead)})}
 catch(error){self.postMessage({error:error?.message||'楽譜を調整できませんでした。'})}
};
