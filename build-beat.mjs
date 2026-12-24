// Optional on-device engine. Never forward user files or fetch weights at runtime.
import {mkdir,writeFile,copyFile,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const base='https://huggingface.co/nilsbc/beat-this-onnx';
const pins=[
 ['logmel.onnx',4468830,'f5afa499f5a42b05ea89a214561170cd4b76f92d67d3227f7c9833e8d79bbb43'],
 ['beat_this_small0.onnx',10555642,'53fda6e96afae7f44d898fa5f020272eda967a92839306bf7a3d0898fb8a0d9a']
];
const dir='dist/beat-this';
await mkdir(dir,{recursive:true});
await copyFile('beat-this-worker.js','dist/beat-this-worker.js');
await copyFile('beat-this.LICENSE',dir+'/LICENSE.txt');
await writeFile(dir+'/NOTICE.txt',[
 'Beat This! Accurate Beat Tracking Without DBN Postprocessing (ISMIR 2024)',
 'Francesco Foscarin, Jan Schlüter and Gerhard Widmer, JKU Linz',
 'https://github.com/CPJKU/beat_this (MIT, see LICENSE.txt)',
 'ONNX conversion by nilsbc: '+base,
 'The authors note that some training files have copyright or limited Creative Commons terms. Suitability depends on use.',
 ...pins.map(([name,,digest])=>digest+'  '+name)
].join('\n'));
for(const [name] of pins)await rm(dir+'/'+name,{force:true});
async function get([name,size,digest]){
 const r=await fetch(base+'/resolve/main/'+name,{signal:AbortSignal.timeout(45000)});
 if(!r.ok)throw Error(name+' HTTP '+r.status);
 const bytes=new Uint8Array(await r.arrayBuffer());
 if(bytes.length!==size||createHash('sha256').update(bytes).digest('hex')!==digest)
  throw Error('Beat This integrity failure: '+name);
 return bytes;
}
try{
 const files=await Promise.all(pins.map(get));
 for(let i=0;i<pins.length;i++)await writeFile(dir+'/'+pins[i][0],files[i]);
 console.log('Beat This small0 and logmel verified');
}catch(e){
 if(e.message.includes('integrity failure')||process.env.REQUIRE_BEAT_THIS==='1')throw e;
 console.warn('::warning::Beat This unavailable. No Beat This tempo will be offered. '+e.message);
}
