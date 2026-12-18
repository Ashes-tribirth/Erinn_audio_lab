// The Japanese mobile score preview reports E1–F7. This is a
// shared editor range, not a measured range for each equipped instrument.
// https://quest.mabimoba.workers.dev/life/music/#mml
export const EDITOR_PITCH_RANGE=Object.freeze({low:28,high:101});

export function editorPitchRange(instrument){
 return instrument==='バスドラム'?null:EDITOR_PITCH_RANGE;
}

export function foldPitch(pitch,range){
 if(!range||!Number.isInteger(pitch))return pitch;
 if(pitch<range.low)return pitch+12*Math.ceil((range.low-pitch)/12);
 if(pitch>range.high)return pitch-12*Math.ceil((pitch-range.high)/12);
 return pitch;
}
