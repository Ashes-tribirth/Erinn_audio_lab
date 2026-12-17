export async function decodeMono(data, sampleRate, name) {
 let audio;
 try {
  const decoder = new OfflineAudioContext(1, 1, sampleRate);
  audio = await decoder.decodeAudioData(data);
 } catch {
  throw Error(name + ' を再生できません。MP3またはPCM WAVで書き出し直してください。');
 }
 if (audio.numberOfChannels === 1) return Float32Array.from(audio.getChannelData(0));
 const offline = new OfflineAudioContext(1, audio.length, sampleRate);
 const source = offline.createBufferSource();
 source.buffer = audio;
 source.connect(offline.destination);
 source.start();
 return (await offline.startRendering()).getChannelData(0);
}
