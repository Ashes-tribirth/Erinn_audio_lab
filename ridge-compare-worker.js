import {ridgePath} from './ridge-compare.js';
self.onmessage=({data:{mono,rate}})=>{
 try{const path=ridgePath(mono,rate);self.postMessage({path},[path.buffer])}
 catch(error){self.postMessage({error:error.message})}
};
