import {ridgePath} from './ridge-compare.js';
import {spectrum} from './backing.js';
self.onmessage=({data:{mono,rate}})=>{
 try{
  const path=ridgePath(mono,rate);
  const rows=spectrum(mono,rate);
  self.postMessage({path,rows},[path.buffer]);
 }catch(error){self.postMessage({error:error.message})}
};
