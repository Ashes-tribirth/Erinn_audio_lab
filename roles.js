// Preserve distinct source identities while passing only an explicit role to
// arrange.js's substring-based lead detector. A title can itself contain "lead".
const roles = [
  ['backing', /(?:back(?:ing|ground)?|bg|harmony|no|non|without) *(?:vox|vocals?)|(?:サブ|バック|コーラス|ハモリ|オフ) *(?:ヴォーカル|ボーカル|ボーカルズ)?|(?:歌|ボーカル|ヴォーカル) *(?:なし|無し|抜き)|instrumental|accompaniment|伴奏|カラオケ/giu],
  ['bass', /\b(?:sub *bass|bass(?: *guitar)?|contrabass)\b|ベース|低音|コントラバス/giu],
  ['lead', /\b(?:vocals?|vox|melody|lead|singing)\b|ヴォーカル|ボーカル|ボカロ|主旋律|歌唱|歌声|メロディ|主唱|主歌|主メロ|歌メロ|(?:^| )歌(?= |$)/giu],
  ['other', /\b(?:drums?|guitars?|piano|strings|keys|percussion|other|synths?)\b|ドラム|ギター|ピアノ|ストリングス|その他/giu],
];

export function stemTrack(name) {
  const original = String(name ?? '');
  const label = original.normalize('NFKC').replace(/\.[a-z0-9]+$/i, '')
    .replace(/[\s_.()[\]{}-]+/g, ' ').trim();
  const matches = roles.flatMap(([role, pattern]) =>
    Array.from(label.matchAll(pattern), m => ({role, start:m.index, end:m.index+m[0].length})));
  // Prefer a trailing stem label. A complete "Backing Vocals" beats "Vocals".
  matches.sort((a,b) => b.end-a.end || a.start-b.start);
  const role = matches[0]?.role ?? 'other';
  const id = original.replace(/vocal|melody|lead|ボーカル|歌唱|主旋律|%/gi,
    token => '%' + token.codePointAt(0).toString(16) + ':' + token.slice(1));
  return role + ':' + id;
}

// A single audio upload has no explicit stem role. Its title is not evidence that notes form the
// isolated lead or bass. Named stems still get distinct roles when uploaded together.
export function audioTrack(filename,fileCount) {
  return fileCount>1 ? stemTrack(filename) : 'mix';
}
