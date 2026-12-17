export async function decodeMono(data, sampleRate, name) {
 let audio;
 try {
  const decoder = new OfflineAudioContext(1, 1, sampleRate);
  audio = await decoder.decodeAudioData(data);
 } catch {
  throw Error(name + ' を再生できません。MP3またはPCM WAVで書き出し直してください。');
 }
 if (audio.numberOfChannels <= 2) {
  // Keep the result transferable to the analysis worker. Avoid rendering a
  // second full-length AudioBuffer for Web Audio's stereo mix (L + R) / 2.
  const mono = new Float32Array(audio.length);
  audio.copyFromChannel(mono, 0);
  if (audio.numberOfChannels === 1) return mono;
  const right = new Float32Array(Math.min(16384, audio.length));
  for (let start = 0; start < mono.length; start += right.length) {
   audio.copyFromChannel(right, 1, start);
   const count = Math.min(right.length, mono.length - start);
   for (let i = 0; i < count; i++) {
    mono[start + i] = (mono[start + i] + right[i]) * 0.5;
   }
  }
  return mono;
 }
 // Preserve the browser's speaker-layout rules for surround audio.
 const offline = new OfflineAudioContext(1, audio.length, sampleRate);
 const source = offline.createBufferSource();
 source.buffer = audio;
 source.connect(offline.destination);
 source.start();
 return (await offline.startRendering()).getChannelData(0);
}
