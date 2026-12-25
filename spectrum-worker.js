import {spectrum} from './backing.js';

self.onmessage=({data:{mono,rate}})=>{
 try{
  const rows=spectrum(mono,rate);
  self.postMessage({type:'result',mono,rows},[mono.buffer,...rows.map(row=>row.buffer)]);
 }catch{
  // A failed transfer may already have consumed the input.
  if(mono.byteLength)self.postMessage({type:'exception',mono},[mono.buffer]);
  else self.postMessage({type:'lost'});
 }
};
self.postMessage({type:'ready'});
