import * as tf from '@tensorflow/tfjs';
import {setWasmPaths} from '@tensorflow/tfjs-backend-wasm';
import {BasicPitch,outputToNotesPoly,noteFramesToTime} from '@spotify/basic-pitch';
let instance;
window.officialAnalyze=async (audio,sensitivity)=>{
 setWasmPaths(new URL('./model/',location.href).href);
 await tf.setBackend('cpu');await tf.ready();
 instance ||= new BasicPitch(new URL('./model/model.json',location.href).href);
 const frames=[],onsets=[];
 await instance.evaluateModel(audio,(f,o)=>{frames.push(...f);onsets.push(...o)},()=>{});
 return noteFramesToTime(outputToNotesPoly(frames,onsets,.25,.25,5)).map(n=>({pitch:n.pitchMidi,start:n.startTimeSeconds,duration:n.durationSeconds,velocity:n.amplitude}));
};
