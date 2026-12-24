// Private opt-in worker. Audio never goes to the model provider or any remote API.
import{analyzeLocalBeat}from'./beat-advisor.mjs';
self.onmessage=async({data})=>{
 if(data.type!=='analyze')return;const{id,pcm,frontend,beat,wasmPaths}=data;
 try{const result=await analyzeLocalBeat(new Float32Array(pcm),{frontend:new Uint8Array(frontend),beat:new Uint8Array(beat)},{wasmPaths,progress:value=>self.postMessage({id,type:'progress',value})});self.postMessage({id,type:'result',result})}catch(error){self.postMessage({id,type:'error',message:String(error.message??error)})}
};
