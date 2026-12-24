// Use one central excerpt. Transfer only a copy; the host still needs its PCM.
export async function beatThis(mono,rate=22050){
 if(rate!==22050||mono.length<rate*3||typeof Worker==='undefined')return null;
 const n=Math.min(mono.length,rate*26),start=Math.floor((mono.length-n)/2);
 const samples=mono.slice(start,start+n);
 return new Promise(resolve=>{
  let worker,timer;
  const finish=value=>{clearTimeout(timer);worker?.terminate();resolve(value)};
  try{
   worker=new Worker(new URL('./beat-this-worker.js',location.href),{type:'module'});
   timer=setTimeout(()=>finish(null),60000);
   worker.onmessage=({data})=>finish(Number.isInteger(data)&&data>=32&&data<=255?data:null);
   worker.onerror=()=>finish(null);
   worker.postMessage(samples,[samples.buffer]);
  }catch{finish(null)}
 });
}

// A half/double conflict has no unique answer. Keep both choices available
// and preserve the existing clock until the player chooses explicitly.
export function clockConflict(candidate,current){
 return !!candidate&&Math.abs(2*Math.min(candidate,current)-Math.max(candidate,current))<=.03*Math.max(candidate,current);
}
