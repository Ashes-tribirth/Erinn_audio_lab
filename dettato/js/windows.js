// Copy just one padded inference window rather than duplicating the full song.
export function fillAudioWindow(target,samples,start,pad){
 target.fill(0);
 const left=start-pad,from=Math.max(0,left),to=Math.min(samples.length,left+target.length);
 if(to>from)target.set(samples.subarray(from,to),from-left);
 return target;
}
