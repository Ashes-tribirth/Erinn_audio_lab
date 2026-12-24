// Existing authorized source; one inference per original window, no score output.
// This local Node/FFmpeg route is not a browser WebAudio reproduction.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {readReferenceMML} from './reference-reader.mjs';
const require=createRequire(import.meta.url);
const tf=require('@tensorflow/tfjs');
const wasm=require('@tensorflow/tfjs-backend-wasm');
const [src,refPath,beginText,endText,tempoText]=process.argv.slice(2);
const begin=Number(beginText),end=Number(endText),alternateTempo=Number(tempoText);
if(!src||!refPath||!Number.isFinite(begin)||begin<0||!Number.isFinite(end)||end<=begin||!Number.isFinite(alternateTempo)||alternateTempo<=0)throw Error('usage: source ref beginSeconds endSeconds alternateTempo');
const RATE=22050, WINDOW=43844, OVERLAP=7680, STEP=36164, TRIM=15, PITCH=88;
const started=performance.now();
tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT',false);
wasm.setWasmPaths(path.resolve('node_modules/@tensorflow/tfjs-backend-wasm/dist')+'/');
if(!await tf.setBackend('wasm'))throw Error('WASM backend unavailable');
await tf.ready();
const mdir=path.resolve('node_modules/@spotify/basic-pitch/model');
const j=JSON.parse(fs.readFileSync(path.join(mdir,'model.json'),'utf8'));
const weightSpecs=j.weightsManifest.flatMap(v=>v.weights);
const weights=Buffer.concat(j.weightsManifest.flatMap(v=>v.paths.map(p=>fs.readFileSync(path.join(mdir,p)))));
const model=await tf.loadGraphModel({load:async()=>({modelTopology:j.modelTopology,weightSpecs,weightData:weights.buffer.slice(weights.byteOffset,weights.byteOffset+weights.byteLength),format:j.format,generatedBy:j.generatedBy,convertedBy:j.convertedBy})});
const pcm=execFileSync('ffmpeg',['-v','error','-i',src,'-af','pan=mono|c0=0.5*c0+0.5*c1','-ar',String(RATE),'-f','f32le','-'],{maxBuffer:100*1024*1024});
const array=pcm.buffer.slice(pcm.byteOffset,pcm.byteOffset+pcm.byteLength);
const samples=new Float32Array(array);
const startBase=Math.max(0,(Math.floor(begin*RATE/STEP)-1)*STEP),stopBase=Math.min(samples.length,(Math.ceil(end*RATE/STEP)+1)*STEP);
const input=new Float32Array(WINDOW);
const frows=[],orows=[],times=[],globalFrames=[];
let count0=null,windows=0;
for(let base=startBase;base<stopBase;base+=STEP){
 const left=base-OVERLAP/2,sourceStart=Math.max(0,left);
 const source=samples.subarray(sourceStart,Math.min(left+WINDOW,samples.length));
 if(!source.some(value=>value!==0))throw Error('Unexpected digital silence in selected context; do not fabricate frame axis');
 const offset=sourceStart-left;
 if(offset)input.fill(0,0,offset);input.set(source,offset);
 if(offset+source.length<WINDOW)input.fill(0,offset+source.length);
 const tensors=tf.tidy(()=>model.execute(tf.tensor3d(input,[1,WINDOW,1]),['Identity_1','Identity_2']));
 try{
  const [frames,onsets]=await Promise.all(tensors.map(t=>t.data()));
  const count=tensors[0].shape[1]-2*TRIM;
  if(count0===null)count0=count;if(count!==count0)throw Error('frame count changed');
  for(let f=0;f<count;f++){
   const t=(base+f*STEP/count)/RATE;if(t>=samples.length/RATE)break;
   const at=(f+TRIM)*PITCH;
   frows.push(Array.from(frames.slice(at,at+PITCH)));orows.push(Array.from(onsets.slice(at,at+PITCH)));
   times.push(t);globalFrames.push(base/STEP*count+f);
  }
 }finally{tf.dispose(tensors)}
 windows++;if(windows%4===0)console.log('windows',windows);
}

// Reference is first opened AFTER all model windows have finished.
// The model and frames have no dependency on reference data.
const meta={sampleRate:RATE,samples:samples.length,duration:samples.length/RATE,backend:tf.getBackend(),begin,end,startBase,stopBase,windows,trimmedFramesPerWindow:count0,modelFrames:frows.length,firstGlobalFrame:globalFrames[0],firstTime:times[0],lastTime:times.at(-1),stepSeconds:STEP/count0/RATE,pcmMethod:'FFmpeg f32le, explicit 0.5L+0.5R; not WebAudio',inferenceElapsedSeconds:(performance.now()-started)/1000};
const ref=readReferenceMML(fs.readFileSync(refPath,'utf8'))[0];
const N=Math.ceil((end-begin)*100);
const idx=t=>Math.max(0,Math.min(N,Math.ceil((t-begin)*100-.5)));
const median=a=>{if(!a.length)return null;const z=[...a].sort((x,y)=>x-y);const m=Math.floor(z.length/2);return z.length%2?z[m]:(z[m-1]+z[m])/2};
function nearestFrame(t){
 let lo=0,hi=times.length;
 while(lo<hi){let mid=(lo+hi)>>1;if(times[mid]<t)lo=mid+1;else hi=mid}
 if(lo<=0)return 0;if(lo>=times.length)return times.length-1;
 return Math.abs(times[lo]-t)<Math.abs(times[lo-1]-t)?lo:lo-1;
}
function ranked(p,values){return 1+values.filter(x=>x>p).length}
const counts=()=>({top1:0,top3:0,top6:0,top12:0});
function add(c,r){for(const k of [1,3,6,12])if(r<=k)c['top'+k]++;}
function rowStats(rows){const s=rows.map(row=>row.slice().sort((a,b)=>b-a));return {frames:rows.length,maxProbabilityMedian:median(s.map(x=>x[0])),sumAll88ProbabilitiesMedian:median(rows.map(x=>x.reduce((a,b)=>a+b,0))),sumTop6ProbabilitiesMedian:median(s.map(x=>x.slice(0,6).reduce((a,b)=>a+b,0))),probabilityAtRank1Median:median(s.map(x=>x[0])),probabilityAtRank3Median:median(s.map(x=>x[2])),probabilityAtRank6Median:median(s.map(x=>x[5])),probabilityAtRank12Median:median(s.map(x=>x[11]))}}
function audit(ratio){
 const target=new Int16Array(N);target.fill(-1);
 for(const n of ref.notes){const a=n.start*ratio,b=(n.start+n.duration)*ratio;if(a<end&&b>begin)target.fill(n.pitch,idx(a),idx(b))}
 let voiced=0,range=0,outRange=0;const exact=counts(),pc88=counts(),pc12=counts(),pExact=[],rankExact=[],pSameClass=[],rankSame88=[],rankSame12=[],restRows=[],voiceRows=[];
 for(let i=0;i<N;i++){
  const q=target[i],row=frows[nearestFrame(begin+(i+.5)/100)];
  if(q<0){restRows.push(row);continue}
  voiced++;voiceRows.push(row);
  if(q>=21&&q<=108){range++;const p=row[q-21],r=ranked(p,row);pExact.push(p);rankExact.push(r);add(exact,r)}else outRange++;
  const classes=Array.from({length:12},(_,pc)=>Math.max(...row.filter((_,j)=>(j+21)%12===pc)));
  const p=classes[q%12],r88=ranked(p,row),r12=ranked(p,classes);
  pSameClass.push(p);rankSame88.push(r88);rankSame12.push(r12);add(pc88,r88);add(pc12,r12);
 }
 const percent=c=>Object.fromEntries(Object.entries(c).map(([k,v])=>[k,voiced?v/voiced:0]));
 return {referenceVoicedFrames:voiced,referenceRestFrames:restRows.length,inRangePitchFrames:range,outOfRangePitchFrames:outRange,
 exactMidi:{counts:exact,ratioOfAllVoiced:percent(exact),probabilityMedian:median(pExact),rankMedian:median(rankExact)},
 samePitchClassBestBin88:{counts:pc88,ratioOfAllVoiced:percent(pc88),probabilityMedian:median(pSameClass),rankMedian:median(rankSame88)},
 pitchClassMaxRank12:{counts:pc12,ratioOfAllVoiced:percent(pc12),rankMedian:median(rankSame12)},
 restProbabilitySummary:rowStats(restRows),voicedProbabilitySummary:rowStats(voiceRows)};
}
const result={meta,referenceTempoNative:ref.initialTempo,referenceAlternativeTempo:alternateTempo,frameGrid:'10ms center; nearest actual model frame, no time/pitch fit; ties share rank; probabilities not acoustic energy or truth',
 native:audit(1),alternative:audit(ref.initialTempo/alternateTempo),rawChanges:{deleted:0,added:0,transposed:0,trained:0}};
console.log(JSON.stringify(result,null,2));
