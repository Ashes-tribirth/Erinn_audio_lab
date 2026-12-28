// Only user-selected local sound banks. No network access or persistent storage.
export const MAX_SOUNDBANK_BYTES=64*1024*1024;
const GM=Object.freeze({'リュート':24,'マンドリン':25,'ピアノ':0,'フルート':73,'バイオリン':40,'シャリュモー':71,'シロフォン':13,'バスドラム':0});
// The original Fury bank-0 preset IDs are documented by the creators in
// https://github.com/fourthline/mmlTools/issues/125 (MabiIcco remaps to bank 2).
const FURY=Object.freeze({'リュート':0,'マンドリン':2,'フルート':5,'シャリュモー':6,'ピアノ':21,'バイオリン':22,'シロフォン':77});
export function previewProgram(name,mode='gm'){
 const table=mode==='fury'?FURY:GM;
 if(!Object.hasOwn(table,name))throw Error('選択した音源の楽器番号が未確認です。楽器を変更するか標準音源に戻してください。');
 return {program:table[name],drums:mode==='gm'&&name==='バスドラム'};
}
export async function validateSoundBank(file,mode){
 if(!['gm','fury'].includes(mode))throw Error('楽器音源の方式を選択してください。');
 if(!file||!Number.isSafeInteger(file.size)||file.size<12||file.size>MAX_SOUNDBANK_BYTES)throw Error('64 MiB以内のSF2・SF3・DLSファイルを選んでください。');
 const ext=file.name.match(/\.(sf2|sf3|dls)$/i)?.[1]?.toLowerCase();
 if(!ext)throw Error('ZIPを展開し、SF2・SF3・DLSファイルを選んでください。');
 const bytes=await file.slice(0,12).arrayBuffer();
 const view=new DataView(bytes);
 const magic=String.fromCharCode(...new Uint8Array(bytes,0,4)),type=String.fromCharCode(...new Uint8Array(bytes,8,4));
 if(magic!=='RIFF'||type!==(ext==='dls'?'DLS ':'sfbk')||view.getUint32(4,true)<4||view.getUint32(4,true)+8>file.size)throw Error('楽器音源のファイル形式を確認してください。');
 return true;
}

// Prevent the synthesizer's automatic substitute preset from masquerading
// as the requested instrument in a custom sound bank.
export function assertSoundBankPreset(presets,name,mode){
 const {program,drums}=previewProgram(name,mode);
 if(!Array.isArray(presets)||!presets.some(p=>p.program===program&&p.isDrum===drums&&(drums||(p.bankMSB===0&&p.bankLSB===0)))){
  throw Error('選択した音源に「'+name+'」の対応プリセットが確認できません。音源の方式・楽器を確認してください。');
 }
}
