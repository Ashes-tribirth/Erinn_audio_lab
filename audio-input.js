export async function decodeMono(data, sampleRate, name) {
 let audio;
 try {
  const decoder = new OfflineAudioContext(1, 1, sampleRate);
  audio = await decoder.decodeAudioData(data);
 } catch {
  throw Error(name + ' を再生できません。MP3またはPCM WAVで書き出し直してください。');
 }
 if (audio.numberOfChannels <= 2) {
  // This decoded buffer is private and never played. Mix into channel 0
  // before detaching it, while the other channel is still readable.
  const mono = audio.getChannelData(0);
  if (audio.numberOfChannels === 2) {
   const right = audio.getChannelData(1);
   for (let i = 0; i < mono.length; i++) {
    mono[i] = (mono[i] + right[i]) * 0.5;
   }
  }
  return takeChannel(mono);
 }
 // Preserve the browser's speaker-layout rules for surround audio.
 const offline = new OfflineAudioContext(1, audio.length, sampleRate);
 const source = offline.createBufferSource();
 source.buffer = audio;
 source.connect(offline.destination);
 source.start();
 return takeChannel((await offline.startRendering()).getChannelData(0));
}

// The worker transfers the entire buffer. Older engines and protected
// Web Audio storage need a separate, exactly sized transferable copy.
function takeChannel(samples) {
 const {buffer} = samples;
 if (samples.byteLength === buffer.byteLength && typeof buffer.transfer === 'function') {
  try {
   return new Float32Array(buffer.transfer());
  } catch (error) {
   if (!(error instanceof TypeError)) throw error;
  }
 }
 return samples.slice();
}
