// Existing authorized source; one inference per original window, no score output.
// Node/FFmpeg is not a browser WebAudio reproduction. Never commit/upload private raw,
// audio, reference scores or activations. Only code and aggregate diagnostics may be shared.
// In an isolated working directory:
//   npm install --no-audit --no-fund @spotify/basic-pitch@1.0.1 @tensorflow/tfjs@3.21.0 @tensorflow/tfjs-backend-wasm@3.21.0
//   node /path/to/shared-decode-diagnostic.mjs /path/to/authorized-source.mp3 20 50 /path/to/pinned/engine.js /path/to/private-output
// Engine and dettato/js/strength.js must be from production commit ba5efe4, not a modified decoder.
// Afterward use segment-raw-audit-generic.mjs on the private candidate files for aggregate-only comparison.

import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [src,beginArg,endArg,enginePathArg,outDirArg]=process.argv.slice(2);
if(!src||!enginePathArg||!outDirArg)throw Error('usage: source beginSeconds endSeconds pinnedEnginePath privateOutputDirectory');
const begin=Number(beginArg),end=Number(endArg);
if(!(Number.isFinite(begin)&&Number.isFinite(end)&&begin>=0&&end>begin))throw Error('invalid interval');
const enginePath=path.resolve(enginePathArg),outDir=path.resolve(outDirArg);
const sha=x=>createHash('sha256').update(x).digest('hex');
if(sha(fs.readFileSync(enginePath))!=='2d20ec0f679f2403ed36ca800f03996967eda3ba4537a1c56caaceeaec22ae16')throw Error('not the audited engine.js from ba5efe4');
const {noteDecoder}=await import(pathToFileURL(enginePath).href);
const {measureStrength}=await import(pathToFileURL(path.join(path.dirname(enginePath),'dettato/js/strength.js')).href);
fs.mkdirSync(outDir,{recursive:true});
const require=createRequire(path.resolve(process.cwd(),'package.json'));
const bpPackage=require('@spotify/basic-pitch/package.json');
const wasmPackage=require('@tensorflow/tfjs-backend-wasm/package.json');
if(bpPackage.version!=='1.0.1'||wasmPackage.version!=='3.21.0')throw Error('pin Basic Pitch 1.0.1 and WASM 3.21.0');
const tf=require('@tensorflow/tfjs');
if(tf.version.tfjs!=='3.21.0')throw Error('pin TFJS 3.21.0');
const wasm=require('@tensorflow/tfjs-backend-wasm');
const {outputToNotesPoly,noteFramesToTime}=require('@spotify/basic-pitch');
const RATE=22050, WINDOW=43844, OVERLAP=7680, STEP=36164, TRIM=15, PITCH=88, sensitivity=.30;
const started=performance.now();
tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT',false);
wasm.setWasmPaths(path.join(path.dirname(require.resolve('@tensorflow/tfjs-backend-wasm/package.json')),'dist')+'/');
if(!await tf.setBackend('wasm'))throw Error('WASM backend unavailable');
await tf.ready();
const mdir=path.join(path.dirname(require.resolve('@spotify/basic-pitch/package.json')),'model');
const modelJson=fs.readFileSync(path.join(mdir,'model.json'));
if(sha(modelJson)!=='1ed1aaee3409ec1dc098c8b01f430c0911f6fe9412e7af8086750f9e8f302f68')throw Error('unexpected model JSON');
const j=JSON.parse(modelJson.toString('utf8'));
const weightSpecs=j.weightsManifest.flatMap(v=>v.weights);
const weights=Buffer.concat(j.weightsManifest.flatMap(v=>v.paths.map(p=>fs.readFileSync(path.join(mdir,p)))));
if(sha(weights)!=='b142a95737a52e1e412d5f92e73d8bb80dfe8d04941acc0702f11f4524fb377c')throw Error('unexpected model weights');
const model=await tf.loadGraphModel({load:async()=>({modelTopology:j.modelTopology,weightSpecs,weightData:weights.buffer.slice(weights.byteOffset,weights.byteOffset+weights.byteLength),format:j.format,generatedBy:j.generatedBy,convertedBy:j.convertedBy})});
const channels=Number(execFileSync('ffprobe',['-v','error','-select_streams','a:0','-show_entries','stream=channels','-of','default=nw=1:nk=1',src],{encoding:'utf8'}).trim());
if(channels!==1&&channels!==2)throw Error('only mono or stereo inputs in this diagnostic');
const downmix=channels===2?['-af','pan=mono|c0=0.5*c0+0.5*c1']:['-ac','1'];
const pcm=execFileSync('ffmpeg',['-v','error','-i',src,...downmix,'-ar',String(RATE),'-f','f32le','-'],{maxBuffer:100*1024*1024});
const array=pcm.buffer.slice(pcm.byteOffset,pcm.byteOffset+pcm.byteLength);
const samples=new Float32Array(array);
if(end>samples.length/RATE)throw Error('interval exceeds input');
const startBase=Math.max(0,(Math.floor(begin*RATE/STEP)-1)*STEP),stopBase=Math.min(samples.length,(Math.ceil(end*RATE/STEP)+1)*STEP);
const input=new Float32Array(WINDOW),out=[],decoder=noteDecoder(sensitivity,out);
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
   decoder.frame(t,frames,onsets,at);
   frows.push(Array.from(frames.slice(at,at+PITCH)));orows.push(Array.from(onsets.slice(at,at+PITCH)));
   times.push(t);globalFrames.push(base/STEP*count+f);
  }
 }finally{tf.dispose(tensors)}
 windows++;if(windows%4===0)console.log('windows',windows);
}
decoder.flush(Math.min(samples.length,stopBase)/RATE);
const current=measureStrength(out,samples,RATE).sort((a,b)=>a.start-b.start||a.pitch-b.pitch);
const meta={sampleRate:RATE,samples:samples.length,duration:samples.length/RATE,sensitivity,backend:tf.getBackend(),begin,end,startBase,stopBase,windows,trimmedFramesPerWindow:count0,modelFrames:frows.length,firstGlobalFrame:globalFrames[0],firstTime:times[0],lastTime:times.at(-1),stepSeconds:STEP/count0/RATE,pcmMethod:channels===2?'FFmpeg f32le, explicit 0.5L+0.5R; not WebAudio':'FFmpeg f32le mono; not WebAudio',referenceAccessed:false,inferenceElapsedSeconds:(performance.now()-started)/1000};
const frameToCommon=(i)=>times[i]??(times[0]+i*STEP/count0/RATE);
const official=outputToNotesPoly(frows,orows,.25,.25,5); // exact TS README example; remaining params default
const common=official.map(n=>({pitch:n.pitchMidi,start:frameToCommon(n.startFrame),duration:frameToCommon(n.startFrame+n.durationFrames)-frameToCommon(n.startFrame),velocity:n.amplitude})).sort((a,b)=>a.start-b.start||a.pitch-b.pitch);
const officialNative=noteFramesToTime(official.map(n=>({...n,startFrame:n.startFrame+globalFrames[0]}))).map(n=>({pitch:n.pitchMidi,start:n.startTimeSeconds,duration:n.durationSeconds,velocity:n.amplitude})).sort((a,b)=>a.start-b.start||a.pitch-b.pitch);
const rows={current,officialCommon:common,officialNative};
for(const [k,v] of Object.entries(rows)) fs.writeFileSync(path.join(outDir,k+'.private.json'),JSON.stringify(v));
function summary(ns){
 const v=ns.filter(n=>n.start<end&&n.start+n.duration>begin);
 const pitchGroups=new Map();for(const n of v){if(!pitchGroups.has(n.pitch))pitchGroups.set(n.pitch,[]);pitchGroups.get(n.pitch).push(n)}
 return {contextNotes:ns.length,overlappingNotes:v.length,short125ms:v.filter(n=>n.duration<=.1250001).length,samePitchRepeat250msChronological:v.filter((n,i)=>i&&n.pitch===v[i-1].pitch&&n.start-v[i-1].start<=.2500001).length,
 samePitchRepeat250msPerPitch:[...pitchGroups.values()].reduce((s,g)=>s+g.filter((n,i)=>i&&n.start-g[i-1].start<=.2500001).length,0)};
}
meta.decoderElapsedSeconds=(performance.now()-started)/1000;
const aggregate={meta,readmeParams:{onsetThreshold:.25,frameThreshold:.25,minNoteLenFrames:5,inferOnsets:true,melodiaTrick:true,energyTolerance:11},comparisons:Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,summary(v)]))};
fs.writeFileSync(path.join(outDir,'decoder-aggregate.json'),JSON.stringify(aggregate,null,2));console.log(JSON.stringify(aggregate,null,2));
