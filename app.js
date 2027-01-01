import {diagnosePolyphony,repairPolyphonyVoices} from './polyphony-cap.js';
import {renderEnsemble,prepareEnsemble,ordinarySolo,selectEnsembleLead} from './ensemble6.js';
import {diagnoseLeadTempo} from './lead-tempo-diagnostic.mjs';
import {projectLine} from './lead-grid.js';
import {spectrum} from './backing.js';
import {beatThis,clockConflict} from './tempo6.js';
import {separate} from './six-lines.js';
import {compose} from './backing.js';
import {measure,describe} from './backing-report.js';
import {inspectBass,sustainBass} from './sustain.js';
import {pickRidge} from './ridge-compare.js';
import {setupPianoRoll} from './piano-roll.js';
import {editorPitchRange} from './pitch-range.js';
import {losslessTempoCorrection,applyPlaybackTempo} from './tempo-correction.js';
import {suppressGhosts} from './ghosts.js';
import {compactScore} from './compact.js';
import {energyBins,estimatePulse} from './pulse.js';
import {scaleVolume} from './dynamics.js';
import {saveDraft, readDraft, clearDraft} from './draft.js';
import {audioTrack} from './roles.js';
import {Midi} from '@tonejs/midi';
import {analyzeSamples} from './engine.js';
import {splitScore,arrangeScore,rebalanceScore,estimateBpm,parseMML,editVoice,moveVoiceNote,pitchBandDraft,bandPagesMatch} from './arrange.js';
import {remainingText} from './progress-time.js';
import {createDettatoClient} from './dettato/client.js';
window.analyzeSamples=analyzeSamples;
const el=id=>document.getElementById(id);
const status=message=>{el('status').textContent=message;const preview=el('preview-status');if(preview)preview.textContent=message};
import {createPreview, previewInstruments} from './preview.js';
import {decodeMono} from './audio-input.js';
import {regroupInWorker} from './rebalance-client.js';

const compareEnabled=new URLSearchParams(location.search).get('compare')==='1';
const ensembleEnabled=!compareEnabled&&new URLSearchParams(location.search).get('ensemble')==='1';
const gmRoleEnabled=ensembleEnabled&&new URLSearchParams(location.search).get('gmrole')==='1';
const ensembleTraceEnabled=ensembleEnabled&&new URLSearchParams(location.search).get('trace')==='1';
let ensembleCache=null;
if(ensembleEnabled){
 el('ensemble-panel').hidden=false;
 if(gmRoleEnabled){el('gm-role-panel').hidden=false;el('gm-role-entry').hidden=true;}
 el('parts').value='6';
}
function showClocks(candidate,current){
 const base=candidate||current;
 el('ensemble-clock').hidden=false;
 el('beat-info').textContent=clockConflict(candidate,current)?'拍の候補が約2倍違うため現行値を維持しています。試聴して選べます。':candidate?'Beat This! の推定を仮選択しました。':'Beat This! の推定を取得できないため現行値を使用します。';
 const options=el('beat-options');
 options.replaceChildren();
 for(const [name,value] of [['Beat This!',candidate],['半分',Math.round(base/2)],['倍',base*2],['現行',current]]){
  const choice=new Option(name+(value?'  '+value+' BPM':'  取得不可'),String(value));
  const button=document.createElement('button');
  button.type='button';button.textContent=choice.text;
  button.dataset.bpm=String(value);
  button.dataset.clock=name;
  button.disabled=!value||value<32||value>255;
  button.onclick=async()=>{
   if(converting||!ensembleCache||sourceKey!==el('method').value+':'+Number(el('sense').value)){
    status('先に設定を反映してください。');return;
   }
   const cache=ensembleCache,old=el('source-tempo').value,oldChoice=cache.clockChoice;
   cache.clockChoice=name;
   el('source-tempo').value=String(value);
   try{await convert()}catch(e){el('source-tempo').value=old;cache.clockChoice=oldChoice;status(e.message)}
  };
  options.append(button);
 }
}
const sixEnabled=!ensembleEnabled&&!compareEnabled&&new URLSearchParams(location.search).get('six')==='1';
if(sixEnabled){
 el('six-panel').hidden=false;
 el('parts').value='6';
}
const compareSelect=el('compare-variant');
el('open-score-compare').hidden=compareEnabled;
el('leave-score-compare').hidden=!compareEnabled;
let compareVariant='normal',compareRidge=null,compareFailure='',comparePianoBase=null;
const compareReferences=rows=>JSON.stringify(rows.map(v=>v.reference??v.mml));
const compareTrace=compareEnabled?(window.__erinnComparison={transcriptions:0,analyses:0,variant:'normal'}):null;
const compareSource=list=>list.length===1&&!/\.midi?$/i.test(list[0].name);
const compareEligible=(mode,count)=>compareEnabled&&compareSource(files)&&el('method').value==='ai'&&mode==='normal'&&count===3&&!Number(el('tempo').value)&&!Number(el('source-tempo').value);
const backingEnabled=compareEnabled&&new URLSearchParams(location.search).get('backing')==='1';
let backingStage=null;
if(backingEnabled)compareSelect.add(new Option('拍を半分＋旋律抽出＋原音から伴奏（試験）','backing'));
function prepareRidge(mono,rate){
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL(backingEnabled?'./backing-worker.js':'./ridge-compare-worker.js',location.href),{type:'module'});
  const finish=(fn,x)=>{clearTimeout(timer);worker.terminate();fn(x)};
  const timer=setTimeout(()=>finish(reject,Error('旋律解析の時間上限に達しました。')),90000);
  worker.onmessage=({data})=>data.error?finish(reject,Error(data.error)):finish(resolve,data);
  worker.onerror=()=>finish(reject,Error('旋律解析を開始できませんでした。'));
  try{worker.postMessage({mono,rate},[mono.buffer])}catch(e){finish(reject,e)}
 });
}
function compareFingerprint(notes){
 // Diagnostic fingerprint of the sorted source fields, not a stored score or audio.
 let hash=2166136261;
 for(const row of notes)for(const v of [row.pitch,Math.round(row.start*1e6),Math.round(row.duration*1e6),Math.round(row.velocity*1e6)])hash=Math.imul((hash^v)>>>0,16777619);
 return (hash>>>0).toString(16).padStart(8,'0');
}
function compareStatus(ok,normal,half,parts){
 if(!compareEnabled)return;
 el('compare-panel').hidden=false;compareSelect.value=compareVariant;compareSelect.disabled=!ok;
 compareSelect.options[1].disabled=half<32;
 compareSelect.options[2].disabled=!parts?.lead.length;
 compareSelect.options[3].disabled=half<32||!parts?.lead.length;
 if(backingEnabled)compareSelect.options[4].disabled=compareSelect.options[3].disabled||!compareRidge?.rows;
 el('compare-detail').textContent=ok?
  `通常 ${normal} BPM ／ 半分 ${half<32?'指定範囲外':half+' BPM'}。半分のBPMは演奏速度を半分にする指定ではありません。譜面を作り直すので、音の長さや休符が変わることがあります。自動では切り替えません。編集内容は切り替え前に保存してください。`+
  (parts?.lead.length?'':(compareFailure||'この素材では旋律候補を特定できませんでした。')) :
  '比較は、音源1件・標準AI・通常・3パート・テンポ指定なしで使えます。';
}
let defaultInstrument='ピアノ';
const allInstruments=el('all-instruments');
const mixed=new Option('パート別','');
mixed.disabled=true;
allInstruments.add(mixed);
for(const name of previewInstruments)allInstruments.add(new Option(name,name));
allInstruments.value=defaultInstrument;
function syncInstrumentSelector(){
 const names=new Set([...el('voices').querySelectorAll('[data-voice-key]')].map(s=>s.value));
 allInstruments.value=names.size===1?[...names][0]:'';
}
allInstruments.onchange=()=>{
 if(!previewInstruments.includes(allInstruments.value))return;
 defaultInstrument=allInstruments.value;
 scoreRevision++;
 for(let i=0;i<6;i++)changeVoice(voiceKey(0,i),defaultInstrument);
 for(const control of el('voices').querySelectorAll('[data-voice-key]'))control.value=defaultInstrument;
 updatePolyphony();persist();
};
const voiceInstruments = new Map(), voiceVolumes = new Map();
const {play, stop, changeVoice,setSoundBank} = createPreview({
 status, voiceInstruments,onPosition:seconds=>pianoRoll?.position(seconds),
 pauseOriginal() {
  for (const player of el('original').querySelectorAll('audio')) player.pause();
 }
});
let selectedBank=null, bankRequest=0;
const bankFile=el('preview-soundbank'), bankType=el('preview-soundbank-type'), bankState=el('preview-soundbank-state');
async function applyBank(file,mode){
 const request=++bankRequest;
 try{
  const applied=await setSoundBank(file,mode);
  if(!applied||request!==bankRequest)return;
  selectedBank=file;bankState.textContent=file?file.name+'（選択済み・次回試聴で読み込み）':'標準音源';
  status(file?'楽器音源を選択しました。次の試聴から使用します。':'標準音源に戻しました。');
 }catch(error){if(request===bankRequest)status(error.message)}
}
bankFile.onchange=()=>{const file=bankFile.files[0];bankFile.value='';if(file)applyBank(file,bankType.value)};
bankType.onchange=()=>{if(selectedBank)applyBank(selectedBank,bankType.value)};
el('preview-soundbank-reset').onclick=()=>applyBank(null,'gm');
let files = [], notes = [], voices = [], urls = [];
let envelope=null,pulse=null,appliedMode='normal',arrangementBpm=120,appliedSourceTempo=0;
let removedGhosts=[],foldedCount=null;
const restoredGhosts=new Set();
function canSuppressGhosts(){
 return files.length===1&&!/\.midi?$/i.test(files[0].name)&&el('method').value==='ai';
}
function canPreferLead(){return canSuppressGhosts()&&el('density').value==='normal';}
function updateModeHint(){
 const compact=el('density').value==='compact';
 const midiOnly=files.length>0&&files.every(f=>/\.midi?$/i.test(f.name));
 const senseUnavailable=midiOnly||el('method').value==='dettato';
 el('method-row').hidden=midiOnly;
 el('method').disabled=midiOnly;
 el('sense-row').hidden=senseUnavailable;
 el('sense').disabled=senseUnavailable;
 el('sense-hint').hidden=senseUnavailable;
 const sourceUnavailable=compact||!files.length||files.some(f=>/\.midi?$/i.test(f.name));
 el('source-tempo-row').hidden=sourceUnavailable;
 el('source-tempo').disabled=sourceUnavailable;
 const help=el('tempo-help');help.hidden=sourceUnavailable||!notes.length||!voices.length;
 if(help.hidden)help.open=false;else if(help.open)refreshTempoTrials();
 el('compact-hint').hidden=!compact;el('rhythm').disabled=compact;
 el('keep-lead').disabled=!canPreferLead();
 el('sustain-bass').disabled=!canSuppressGhosts();
 el('suppress-ghosts').disabled=!canSuppressGhosts();
}
el('density').onchange=updateModeHint;
el('method').onchange=updateModeHint;
updateModeHint();
function refreshTempoTrials(){
 const base=Math.round(arrangementBpm), block=el('tempo-trials');
 block.replaceChildren();
 const fill=value=>{
  const field=el('source-tempo');if(field.disabled||el('rebuild').disabled)return;
  field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));field.focus();
 };
 for(const [label,bpm] of [['約半分',Math.round(base/2)],['倍',base*2],['自動に戻す',null]]){
  if(bpm!==null&&(!Number.isInteger(bpm)||bpm<32||bpm>255))continue;
  const b=document.createElement('button');b.type='button';b.textContent=bpm===null?label:label+' '+bpm+' BPM';
  b.onclick=()=>fill(bpm===null?'':String(bpm));block.append(b);
 }
}
el('tempo-help').addEventListener('toggle',()=>{if(el('tempo-help').open&&!el('tempo-help').hidden)refreshTempoTrials()});
let sourceBpm = 120, playBpm = 120, sourceKey = '';
function voiceKey(player,index){return player+':'+index}
let scoreRevision=0, appliedParts=3;
const marker='erinn:analysis',dettatoPhaseKey='erinn:dettato-phase';
const dettatoPhases={boot:'採譜準備',receive:'モデル受信',runtime:'採譜プログラム準備',session:'モデル初期化',frontend:'採譜データの準備',audio:'音声読み込み',infer:'音の解析',buffers:'解析用メモリの準備',features:'音声の特徴を計算',predict:'AI推論',collect:'推定結果の読み取り',assemble:'採譜結果の組み立て'};
const boundedModelTransfers=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
// Pause the unverified heavy model on iOS/iPadOS, including iPad desktop mode.
// Gate worker startup below as well as the option; never silently start Basic Pitch.
const dettatoPausedOnDevice=boundedModelTransfers;
if(dettatoPausedOnDevice){
 const option=el('method').querySelector('option[value="dettato"]');
 option.disabled=true;option.textContent='精密採譜 dettato（iPhone・iPadでは提供を一時停止中）';
 const notice=el('dettato-device-notice');if(notice)notice.hidden=false;
 el('method').value='ai';
}
let interrupted=false,interruptedPhase='';
function phase(name){try{sessionStorage.setItem(dettatoPhaseKey,name)}catch{}}
try{
 interrupted=sessionStorage.getItem(marker)==='dettato';
 const previous=sessionStorage.getItem(dettatoPhaseKey)??'',match=/^receive:(\d{1,3})$/.exec(previous);
 const step=/^(features|predict|collect|assemble):(\d{1,7})\/(\d{1,7})$/.exec(previous);
 if(interrupted&&step&&Number(step[2])<=Number(step[3]))interruptedPhase=dettatoPhases[step[1]]+'（完了 '+Number(step[2])+'/'+Number(step[3])+' 区間）';
 else if(interrupted)interruptedPhase=match&&Number(match[1])<=100?'モデル受信 '+Number(match[1])+'%':(Object.prototype.hasOwnProperty.call(dettatoPhases,previous)?dettatoPhases[previous]:'');
 sessionStorage.removeItem(marker);sessionStorage.removeItem(dettatoPhaseKey);
}catch{}
if(interrupted)el('method').value='ai';
el('switch-spectral').onclick=()=>{el('method').value='spectral';el('rebuild').click()};
el('switch-ai').onclick=()=>{el('method').value='ai';el('rebuild').click()};
const dom=(tag,content)=>{const node=document.createElement(tag);if(content!=null)node.textContent=content;return node};
function select(values,initial){const s=dom('select');for(const v of values)s.add(new Option(v,v));s.value=initial;return s}
function field(name,control){const l=dom('label',name);l.append(control);return l}
function action(label,fn){const b=dom('button',label);b.onclick=()=>{try{Promise.resolve(fn()).catch(e=>status(e.message))}catch(e){status(e.message)}};return b}
function save(bytes,type,name){const u=URL.createObjectURL(new Blob([bytes],{type}));const a=dom('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000)}
const combined=parts=>'MML@'+parts.join(',')+';';
el('copy-all').onclick=async()=>{
 const parts=voices.slice(0,appliedParts).map(v=>v.mml);
 if(!parts.some(Boolean))return status('コピーできる音符がありません。');
 const text=combined(parts), field=el('copy-field');
 field.hidden=true;
 try{
  await navigator.clipboard.writeText(text);
  status('全パートをまとめてコピーしました。ゲーム内には各パートを個別に貼り付けてください。');
 }catch{
  if(text!==combined(voices.slice(0,appliedParts).map(v=>v.mml)))return;
  field.value=text;field.hidden=false;field.focus();field.select();
  status('全パートのMMLを選択しました。コピーを選んでください。');
 }
};
el('save-all').onclick=()=>{
 const parts=voices.slice(0,appliedParts).map(v=>v.mml);
 if(!parts.some(Boolean)){status('保存できる音符がありません。');return}
 try{
  save(combined(parts),'text/plain;charset=utf-8','erinn-all'+fileSuffix()+'.mml');
  status(parts.some(m=>m.length>2400)?'全パートの保存を開始しました。2,400文字を超えるパートも省略せず含めています。':'全パートのMML保存を開始しました。');
 }catch{status('全パートを保存できませんでした。各パートのMML保存をお試しください。')}
};
let originalScore=null,pages=[],priorArrangement=null;
el('back-arrangement').onclick=()=>{
 if(!priorArrangement)return;
 const old=priorArrangement;
 scoreRevision++;stop();clearPages();
 ({voices,appliedMode,arrangementBpm,playBpm,appliedParts,foldedCount,appliedSourceTempo}=old);
 el('density').value=appliedMode;
 el('tempo').value=old.tempo;el('source-tempo').value=old.sourceTempo;
 el('parts').value=String(appliedParts);
 updateModeHint();renderVoices();
};
function clearPages(){originalScore=null;pages=[];priorArrangement=null;lastPromotion=null}
function fileSuffix(){return (compareEnabled?'-'+compareVariant:'')+(pages.length?'-part'+(el('score-page').selectedIndex+1):'')}
function showPage(){
 const i=el('score-page').selectedIndex;
 const page=pages[i];
 if(!page)return;
 stop();scoreRevision++;voices=page.voices;renderVoices();
 el('page-info').textContent='全'+pages.length+'枚。表示中の範囲のみを出力します。自動保存は全曲です。'+
   (page.cuts || pages[i-1]?.cuts?'境界をまたぐ音は分けて演奏します。':'');
}
function presentPages(result,bpm,index=0){
 pages=result;
 const clock=t=>{const sec=Math.round(t*600/(48*bpm));return Math.floor(sec/600)+':'+(Math.floor(sec/10)%60+'').padStart(2,'0')+'.'+sec%10};
 const select=el('score-page');select.replaceChildren();
 pages.forEach((p,i)=>select.add(new Option((i?'続き '+i:'先頭')+'　'+clock(p.start)+'〜'+clock(p.end),String(i))));
 select.selectedIndex=Math.min(index,pages.length-1);showPage();
}
el('score-page').onchange=showPage;
el('undo-score').onclick=()=>{
 if(!originalScore)return;
 stop();scoreRevision++;voices=originalScore;originalScore=null;pages=[];renderVoices();
};
async function splitForGame(automatic=false){
 stop();const rev=scoreRevision;
 const data={split:true,voices,bpm:Math.round(playBpm)};
 el('trim-score').disabled=true;
 status('全パートが収まる位置を探しています…');
 try{
  let result;
  try{result=await regroupInWorker(data)}catch{
   if(rev!==scoreRevision)return;
   result=splitScore(data.voices,data.bpm);
  }
  if(rev!==scoreRevision)return;
  if(!result.length)throw Error('演奏できる音がありません。');
  originalScore??=voices;presentPages(result,data.bpm);
  if(automatic)status('全パートが2,400文字以内になるよう、音を間引かず'+pages.length+'枚に分けました。');
 }catch(e){if(rev===scoreRevision)status('楽譜を分割できませんでした。'+e.message)}
 finally{el('trim-score').disabled=false}
}
el('trim-score').onclick=()=>splitForGame();
async function renderConversion(){
 render();
 if(appliedMode==='normal'&&voices.some(v=>v.mml.length>2400))await splitForGame(true);
 if(backingEnabled){
  const report=el('backing-report');
  report.textContent='';
  if(appliedParts===3&&compareSource(files)&&el('method').value==='ai'){
   const metrics=measure(originalScore??voices,pages,Math.round(playBpm),[0,1,2].map(i=>voiceVolumes.get(voiceKey(0,i))??12));
   const stage=compareVariant==='backing'?backingStage:null;
   Object.assign(compareTrace,{metrics,stage});
   report.textContent=describe(metrics,stage);
  }
 }
 el('rebuild').textContent='設定を反映';
}
function render(){
 scoreRevision++;stop();
 const mode=el('density').value;
 const audioOnly=files.length>0 && !files.some(f=>/\.midi?$/i.test(f.name));
 const sourceInput=el('source-tempo'),useSource=mode!=='compact'&&audioOnly;
 if(useSource&&!sourceInput.validity.valid)throw Error('採譜テンポは32〜255の整数で指定してください。');
 const override=useSource?Number(sourceInput.value)||0:0;
 const tryTempoCorrection=(!override||ensembleEnabled) && mode!=='compact' && audioOnly && (sourceBpm<70||sourceBpm>180);
 if((mode==='compact'||tryTempoCorrection) && pulse===undefined)pulse=estimatePulse(envelope);
 const bpm=mode==='compact'?(pulse||sourceBpm):(ensembleEnabled?sourceBpm:override||sourceBpm);
 const manual=Number(el('tempo').value);
 const tempo=manual||bpm;
 if(tempo<32||tempo>255)throw Error('テンポは32〜255の範囲で設定してください。');
 const count=ensembleEnabled?3:Number(el('parts').value),dynamic=el('dynamics').value==='on',minMs=Number(el('min-note').value);
 const rhythm=el('rhythm').value;
 const pitchRanges=el('fold-range').checked?Array.from({length:count},(_,i)=>editorPitchRange(voiceInstruments.get(voiceKey(0,i))??defaultInstrument)):null;
 const filtered=suppressGhosts(notes,canSuppressGhosts()&&el('suppress-ghosts').checked,restoredGhosts);
 if(canSuppressGhosts()&&el('sustain-bass').checked)filtered.notes=sustainBass(filtered.notes);
 const arrange=(base,perform,gridBeatTicks)=>arrangeScore(filtered.notes,base,perform,count,mode,minMs,dynamic,el('method').value==='spectral',rhythm,audioOnly,canPreferLead()&&el('keep-lead').checked,gridBeatTicks,pitchRanges);
 let nextScore, inferred=bpm;
 // The ensemble's 'current' means the ordinary 3-part notation tempo,
 // including its validated pulse correction. Do not recalculate any PCM.
 if(!ensembleEnabled||tryTempoCorrection){
  nextScore=mode==='compact'
    ?compactScore(filtered.notes,bpm,Math.round(tempo),count,envelope,dynamic,minMs,pitchRanges)
    :arrange(bpm,Math.round(tryTempoCorrection?bpm:tempo));
  if(!ensembleEnabled&&!nextScore.some(v=>v.mml))throw Error('演奏できる音がありません。短い音を残すか、標準に戻してください。');
  const corrected=tryTempoCorrection&&nextScore.some(v=>v.mml)?losslessTempoCorrection(nextScore,bpm,pulse,count):null;
  if(corrected){
   // A validated half/double correction changes what counts as a sixteenth.
   // Change only the grid, not the voice allocation's time base.
   const beatTicks=48*bpm/corrected.bpm;
   const adjusted=rhythm==='standard'&&Number.isInteger(beatTicks/4)
    ?losslessTempoCorrection(arrange(bpm,bpm,beatTicks),bpm,pulse,count):null;
   nextScore=adjusted?.bpm===corrected.bpm?adjusted.voices:corrected.voices;
  }
  inferred=corrected?.bpm??bpm;
 }
 if(ensembleEnabled){
  if(!ensembleCache||!audioOnly||files.length!==1||Number(el('parts').value)!==6||mode!=='normal'||el('method').value!=='ai')
   throw Error('標準AI・音源1つ・6パート・標準編曲を選択してください。');
  const initialClock=(clockConflict(ensembleCache.candidate,inferred)?inferred:ensembleCache.candidate)||inferred;
  const sourceSelection=selectEnsembleLead(ensembleCache,initialClock);
  const gridBpm=override||initialClock;
  const performanceBpm=Math.round(Number(el('tempo').value)||gridBpm);
  if(performanceBpm<32||performanceBpm>255)throw Error('演奏テンポは32〜255です。');
  if(ensembleCache.current!==inferred){
   ensembleCache.current=inferred;
   showClocks(ensembleCache.candidate,inferred);
  }
  const solo=ordinarySolo(filtered.notes,()=>arrange(gridBpm,performanceBpm));
  const leadRange=pitchRanges?.[0]??null;
  const rendered=solo?null:renderEnsemble(ensembleCache,gridBpm,performanceBpm,leadRange);
  const selection=rendered?.selection??sourceSelection;
  if(gmRoleEnabled)el('gm-role-status').textContent=solo?'単旋律保護：通常の出力を使用（学習候補は不適用）':rendered.status==='selected'?'学習候補：主旋律に適用済み（実曲品質は未確認）':'学習候補は不適用・既存の統合試験に戻しました（'+(rendered.status??'観測不足')+'）。';
  const leadProjection=solo?null:projectLine(selection.notes,gridBpm,true,leadRange);
  const mmls=solo?solo.map(v=>v.mml):rendered.mmls;
  if(!mmls.some(Boolean))throw Error(leadProjection?.removed.invalid.length?'旋律にMMLで表現できない音が含まれます。音域の折り返し設定を確認してください。':'演奏できる音を確認できませんでした。');
  removedGhosts=solo?filtered.removed:[];foldedCount=pitchRanges?(solo?solo.reduce((sum,v)=>sum+(v.folded??0),0):leadProjection.foldedCount):null;appliedMode=mode;arrangementBpm=gridBpm;
  playBpm=performanceBpm;appliedParts=6;appliedSourceTempo=override;
  clearPages();clearNoteEdits();
  voices=solo??mmls.map((mml,index)=>({mml,index,outOfRange:index===0&&leadProjection.outOfRange}));
  renderVoices();
  const defaultChoice=!ensembleCache.candidate||clockConflict(ensembleCache.candidate,inferred)?'現行':'Beat This!';
  const buttons=[...el('beat-options').children];
  const matches=b=>!b.disabled&&Number(b.dataset.bpm)===gridBpm;
  const selected=buttons.find(b=>matches(b)&&b.dataset.clock===(override?ensembleCache.clockChoice:defaultChoice))
   ??buttons.find(b=>matches(b)&&b.dataset.clock===defaultChoice)??buttons.find(matches);
  for(const b of buttons)b.setAttribute('aria-pressed',String(b===selected));
  el('six-result').textContent='統合試験 ／ 分割前の音数 '+mmls.map(s=>parseMML(s).length).join(' / ')+' ／ 文字数 '+mmls.map(s=>s.length).join(' / ');
  if(!solo){
   const unresolved=leadProjection.removed.sameGrid.length;
   const invalid=leadProjection.removed.invalid.length;
   if(invalid)el('six-result').append(dom('p','注意：MMLで表現できない範囲・形式の旋律音が '+invalid+' 音あり、出力できません。音域の折り返し設定をご確認ください。'));
   if(unresolved)el('six-result').append(dom('p','注意：32分の精度でも同じ枠になる旋律音が '+unresolved+' 音あり、現在の拍では表現できません。拍の候補を切り替えて比較できます。'));
  }
  if(ensembleTraceEnabled){
   let line='選択段階診断（選択固定 '+selection.bpm+' BPM、集計のみ、音源・個別音は保存しません） ';
   try{
    line+=solo?'単旋律保護の通常経路（この比較対象外）':!ensembleCache.candidate||ensembleCache.candidate===inferred?'異なる拍候補なし':JSON.stringify(diagnoseLeadTempo({...ensembleCache,leadSelection:selection},ensembleCache.candidate,inferred,leadRange));
   }catch{line+='診断できませんでした。';}
   el('six-result').append(dom('pre',line));
  }
  return;
 }
 if(compareEnabled){
  const ok=compareEligible(mode,count),normal=inferred,half=Math.round(normal/2);
  const parts=ok&&compareRidge?pickRidge(filtered.notes,compareRidge.path):null;
  const useHalf=['half','both','backing'].includes(compareVariant),useRidge=['melody','both','backing'].includes(compareVariant);
  if(!ok||(useHalf&&half<32)||(useRidge&&!parts?.lead.length))compareVariant='normal';
  else if(compareVariant!=='normal'){
   inferred=useHalf?half:normal;
   if(useRidge){
    // Same one melody + two backing voices as the offline experiment, but use
    // this session's identical filter, quantization and expression choices.
    const renderRidge=(events,n,ranges)=>arrangeScore(events,inferred,inferred,n,mode,minMs,dynamic,false,rhythm,true,false,undefined,ranges).slice(0,n);
    const melody=renderRidge(parts.lead,1,pitchRanges?.slice(0,1));
    let backing;
    if(compareVariant==='backing'){
     const {lines,stats}=compose(compareRidge.rows,parseMML(melody[0].mml),inferred);
     backingStage={...stats,guide:lines[1].length};
     backing=lines.map((line,i)=>arrangeScore(line,inferred,inferred,1,'normal',0,dynamic,false,'faithful',false,false,48,pitchRanges?.slice(i+1,i+2))[0]);
    }else backing=renderRidge(parts.back,2,pitchRanges?.slice(1,3));
    nextScore=[...melody,...backing,...nextScore.slice(3)].map((v,index)=>({...v,index}));
   }else nextScore=arrange(inferred,inferred);
   if(!nextScore.some(v=>v.mml))throw Error('この候補では演奏できる音がありません。');
  }
  compareStatus(ok,normal,half,parts);
  Object.assign(compareTrace,{variant:compareVariant,raw:notes.length,filtered:filtered.notes.length,sourceFingerprint:compareFingerprint(filtered.notes),ridgeLead:parts?.lead.length??null,bpm:inferred});
 }
 const playback=manual||inferred;
 if(sixEnabled&&el('six-on').checked){
  if(!audioOnly||files.length!==1||count!==6||mode!=='normal'||el('method').value!=='ai')
   throw Error('6声試験には音源1つ・6パート・標準編曲・標準AIを選んでください。');
  const parts=separate(filtered.notes,inferred,Math.round(playback));
  if(!parts[0])throw Error('旋律を検出できません。6声試験をオフにして通常の編曲に戻せます。');
  nextScore=parts.map((mml,index)=>({mml,index,outOfRange:false}));
 }
 if(!(sixEnabled&&el("six-on").checked)&&tryTempoCorrection&&manual&&manual!==inferred)nextScore=applyPlaybackTempo(nextScore,Math.round(manual));
 removedGhosts=filtered.removed;
 foldedCount=pitchRanges?nextScore.reduce((sum,v)=>sum+(v.folded??0),0):null;
 appliedMode=mode;arrangementBpm=inferred;playBpm=playback;appliedParts=count;appliedSourceTempo=override;
 clearPages();clearNoteEdits();voices=nextScore;renderVoices();
 if(sixEnabled)el('six-result').textContent=(el('six-on').checked?'6声試験':'通常')+' ／ 分割前の各欄の音数 '+voices.slice(0,count).map(v=>parseMML(v.mml).length).join(' / ');
}
const pianoRoll=setupPianoRoll({
 panel:el('piano-roll'),
 read:()=>({blocked:!!(pages.length||originalScore||priorArrangement||!voices.some(v=>v.mml)),voices,bpm:Math.round(playBpm),parts:appliedParts,volumes:voices.map(v=>voiceVolumes.get(voiceKey(0,v.index))??12)}),
 commit:next=>{
  if(compareEnabled){
   comparePianoBase??=compareReferences(voices);
   if(compareReferences(next)===comparePianoBase)comparePianoBase=null;
  }
  stop();scoreRevision++;editsByPart.clear();originalsBeforeMove.clear();voices=next;renderVoices();
 }
});
const editor=el('note-editor'), editPart=el('edit-part'), editRows=el('edit-rows'), movePart=el('edit-move-part');
const editsByPart=new Map(), originalsBeforeMove=new Map();
let editPage=0;
const editPageSize=16;
const pitchLabel=n=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][n%12]+(Math.floor(n/12)-1);
const band=el('pitch-band'),bandMin=el('band-min'),bandMax=el('band-max'),bandInfo=el('band-info');
let bandDraft=null,longBandUndo=null,longBandBusy=false;
function clearBand(message=''){
 bandDraft=null;bandInfo.textContent=message;el('band-play').disabled=true;el('band-apply').disabled=true;
}
for(const field of [bandMin,bandMax]){
 field.add(new Option('選択',''));
 for(let note=28;note<=101;note++)field.add(new Option(pitchLabel(note),String(note)));
 field.onchange=()=>clearBand();
}
const hasPitchEdits=()=>[...editsByPart.values()].some(p=>p.changes.size);
const hasEdits=()=>originalsBeforeMove.size>0||hasPitchEdits();
function clearNoteEdits(){if(compareEnabled)comparePianoBase=null;pianoRoll.reset();editsByPart.clear();originalsBeforeMove.clear();longBandUndo=null;editPage=0;editor.open=false;editPart.replaceChildren();movePart.replaceChildren();band.open=false;bandMin.value=bandMax.value='';clearBand()}
function noteSource(index){
 if(!editsByPart.has(index)){
  const voice=voices[index], reference=voice.reference??voice.mml;
  editsByPart.set(index,{reference,notes:parseMML(reference),changes:new Map()});
 }
 return editsByPart.get(index);
}
function renderNoteEditor(){
 renderBandEditor();
 const blocked=!!(pages.length||originalScore||priorArrangement);
 editor.hidden=blocked;
 el('edit-unavailable').hidden=!blocked;
 if(blocked||!editor.open)return;
 const current=Number(editPart.value)||0;
 if(editPart.options.length!==appliedParts){
  editPart.replaceChildren();
  for(let i=0;i<appliedParts;i++)editPart.add(new Option(i?'和音'+i:'メロディ',String(i)));
 }
 editPart.value=String(Math.min(current,appliedParts-1));
 const index=Number(editPart.value), part=noteSource(index);
 const dest=movePart.value;
 movePart.replaceChildren(new Option('選んでください',''));
 for(let i=0;i<appliedParts;i++)if(i!==index)movePart.add(new Option(i?'和音'+i:'メロディ',String(i)));
 if([...movePart.options].some(option=>option.value===dest))movePart.value=dest;
 el('edit-move-label').hidden=appliedParts<2;
 movePart.disabled=hasPitchEdits();
 const totalPages=Math.max(1,Math.ceil(part.notes.length/editPageSize));
 editPage=Math.min(editPage,totalPages-1);
 const start=editPage*editPageSize;
 el('edit-info').textContent=part.notes.length?(start+1)+'〜'+Math.min(start+editPageSize,part.notes.length)+'音目 ／ 全'+part.notes.length+'音':'このパートに音符はありません。';
 el('edit-prev').disabled=editPage===0;el('edit-next').disabled=editPage+1>=totalPages;
 el('edit-reset').disabled=!hasEdits();
 const list=[];
 for(let i=start;i<Math.min(start+editPageSize,part.notes.length);i++){
  const n=part.notes[i],changed=part.changes.has(i)?part.changes.get(i):n.pitch, mute=changed===null;
  const row=dom('div');row.className='edit-row';
  const name=n.start.toFixed(2)+'秒 '+pitchLabel(n.pitch);
  row.append(dom('span',name+(mute?'（削除）':changed!==n.pitch?' → '+pitchLabel(changed):'')));
  const button=(label,key,value,disabled=false)=>{
   const b=action(label,()=>applyNoteEdit(index,i,value,key));
   b.disabled=disabled;b.dataset.editKey=i+'-'+key;
   b.setAttribute('aria-label',(i+1)+'音目 '+label);row.append(b);
  };
  if(!mute){
   button('半音下げる','down',changed-1,changed<=12);
   button('半音上げる','up',changed+1,changed>=127);
   button('消す','remove',null);
   if(appliedParts>1&&!hasPitchEdits()){
    const move=action('移す',()=>applyNoteMove(index,i));
    move.setAttribute('aria-label',(i+1)+'音目を移す');move.dataset.editKey=i+'-move';row.append(move);
   }
  }
  if(part.changes.has(i))button('元に戻す','restore',n.pitch);
  list.push(row);
 }
 editRows.replaceChildren(...list);
}
function applyNoteMove(from,id){
 if(converting||hasPitchEdits()||pages.length||originalScore||priorArrangement)return;
 if(!movePart.value)throw Error('先に音符の移動先を選んでください。');
 const to=Number(movePart.value),left=voices[from],right=voices[to];
 if(!left||!right||from===to||to>=appliedParts)return;
 const a=voiceKey(0,from),b=voiceKey(0,to),volume=voiceVolumes.get(a)??12;
 if((voiceInstruments.get(a)??defaultInstrument)!==(voiceInstruments.get(b)??defaultInstrument)||volume!==(voiceVolumes.get(b)??12))throw Error('同じ試聴楽器と音量のパートにだけ移せます。');
 const result=moveVoiceNote(left.reference??left.mml,right.reference??right.mml,Math.round(playBpm),id);
 const scaled=result.map(v=>scaleVolume(v.mml,volume));
 if(scaled.some(mml=>mml.length>2400))throw Error('移動後に2,400文字を超えるため、変更しませんでした。');
 stop();scoreRevision++;longBandUndo=null;
 for(const [position,index,original] of [[0,from,left],[1,to,right]]){
  if(!originalsBeforeMove.has(index))originalsBeforeMove.set(index,{...original});
  editsByPart.delete(index);
  voices[index]={...original,reference:result[position].mml,mml:scaled[position],outOfRange:result[position].outOfRange};
 }
 renderVoices();
 (editRows.querySelector('[data-edit-key="'+id+'-move"]')??movePart).focus({preventScroll:true});
 status((to?'和音'+to:'メロディ')+'に音符を1つ移しました。');
}
const bandScore=()=>pages.length?originalScore:originalScore?null:voices;
function renderBandEditor(){
 const paged=pages.length>0,host=el(paged?'split-band-host':'note-band-host');
 if(band.parentNode!==host)host.append(band);
 el('split-band-host').hidden=!paged||appliedParts<2||!!priorArrangement;
 band.hidden=appliedParts<2;el('band-check').disabled=hasEdits()||longBandBusy;
 el('band-undo').hidden=!longBandUndo;el('band-undo').disabled=longBandBusy;
 if(bandDraft&&bandDraft.revision!==scoreRevision)clearBand('楽譜または設定が変わりました。候補を確認し直してください。');
}
function checkBand(){
 clearBand();
 const score=bandScore(),paged=pages.length>0;
 if(converting||hasEdits()||longBandBusy||!score||priorArrangement||appliedParts<2)return;
 const current=score.slice(0,appliedParts),volume=voiceVolumes.get(voiceKey(0,0))??12,instrument=voiceInstruments.get(voiceKey(0,0))??defaultInstrument;
 if(current.some(({index})=>(voiceInstruments.get(voiceKey(0,index))??defaultInstrument)!==instrument||(voiceVolumes.get(voiceKey(0,index))??12)!==volume)){
  clearBand('すべてのパートを同じ試聴楽器・音量にしてから確認してください。');return;
 }
 if(!bandMin.value||!bandMax.value||Number(bandMin.value)>Number(bandMax.value)){
  clearBand('音域の下限と上限を低い順に選んでください。');return;
 }
 const result=pitchBandDraft(current.map(v=>v.reference??v.mml),{bpm:Math.round(playBpm),min:Number(bandMin.value),max:Number(bandMax.value),limit:paged?Infinity:2400});
 if(!result.mmls){
  const reasons={ambiguous:'指定した音域に重なる音があります。範囲を狭めてください。',parts:'伴奏が残りの欄に収まらないため、楽譜は変更しません。',empty:'指定した音域に音がありません。',already:'指定した音域の音はすでにメロディ欄にそろっています。',overflow:'2,400文字を超える欄があるため、楽譜は変更しません。'};
  clearBand(reasons[result.reason]??'元の音や長さを保てないため、楽譜は変更しません。');return;
 }
 const output=result.mmls.map(reference=>({reference,mml:scaleVolume(reference,volume)}));
 if(!paged&&output.some(v=>v.mml.length>2400)){clearBand('2,400文字を超える欄があるため、楽譜は変更しません。');return;}
 bandDraft={output,revision:scoreRevision,score,paged};
 bandInfo.textContent='試聴候補：メロディ欄に '+result.lead+' 音。まだ楽譜は変更していません。'+(paged?'反映すると全曲を分割し直します。':'');
 el('band-play').disabled=el('band-apply').disabled=false;
}
function currentBand(){
 if(converting||longBandBusy||!bandDraft||hasEdits()||!bandScore()||priorArrangement||bandDraft.score!==bandScore()||bandDraft.revision!==scoreRevision){
  clearBand('楽譜または設定が変わりました。候補を確認し直してください。');return null;
 }
 return bandDraft.output;
}
el('band-check').onclick=checkBand;
el('band-play').onclick=()=>{
 const output=currentBand();
 if(output)play(parseMML(output[0].mml).map(n=>({...n,voiceKey:voiceKey(0,0)}))).catch(e=>status(e.message));
};
el('band-apply').onclick=()=>{
 const output=currentBand();if(!output)return;
 if(bandDraft.paged){applyBandPages(bandDraft).catch(e=>clearBand(e.message));return;}
 stop();scoreRevision++;longBandUndo=null;
 for(let index=0;index<output.length;index++){
  originalsBeforeMove.set(index,{...voices[index]});const next=output[index];
  voices[index]={...voices[index],...next,outOfRange:parseMML(next.mml).some(n=>n.pitch<28||n.pitch>101)};
 }
 editsByPart.clear();clearBand('音域をメロディ欄に反映しました。元に戻すこともできます。');
 renderVoices();status('指定した音域をメロディ欄へ移しました。');
};
async function applyBandPages(draft){
 const bpm=Math.round(playBpm),end=pages.at(-1).end;
 const backup={score:originalScore,pages,selected:el('score-page').selectedIndex,promotion:lastPromotion};
 const proposed=draft.score.map((v,index)=>draft.output[index]?{...v,...draft.output[index],outOfRange:false}:{...v});
 const data={split:true,voices:proposed,bpm};
 const fresh=()=>draft===bandDraft&&draft.revision===scoreRevision&&originalScore===backup.score&&pages===backup.pages&&!converting;
 longBandBusy=true;el('band-apply').disabled=true;el('band-play').disabled=true;renderBandEditor();
 bandInfo.textContent='音を保ったまま全曲を分割し直しています…';
 try{
  let result;
  try{result=await regroupInWorker(data)}catch{if(!fresh())return;result=splitScore(proposed,bpm);}
  if(!fresh())return;
  if(!bandPagesMatch(proposed,result,bpm,end)){clearBand('すべての音を保てる分割を確認できません。元の楽譜は変更していません。');return;}
  stop();longBandUndo=backup;originalScore=proposed;lastPromotion=null;clearBand();
  presentPages(result,bpm);
  bandInfo.textContent='音域をメロディ欄へ移して'+result.length+'枚に分割しました。';
  status('全パートを2,400文字以内に分割しました。');
 }catch(error){
  if(fresh())clearBand('分割できませんでした。元の楽譜は変更していません。'+error.message);
 }finally{
  longBandBusy=false;
  if(bandDraft===draft)clearBand('楽譜または設定が変わりました。候補を確認し直してください。');
  renderBandEditor();
 }
}
el('band-undo').onclick=()=>{
 if(!longBandUndo||longBandBusy||converting||hasEdits())return;
 const old=longBandUndo;longBandUndo=null;stop();originalScore=old.score;lastPromotion=old.promotion;clearBand();
 presentPages(old.pages,Math.round(playBpm),old.selected);
 bandInfo.textContent='音域の変更を取り消し、元のページに戻しました。';
};
function applyNoteEdit(index,id,pitch,key){
 if(pages.length||originalScore||priorArrangement)return;
 const part=noteSource(index),changes=new Map(part.changes);
 if(pitch===part.notes[id].pitch)changes.delete(id);else changes.set(id,pitch);
 const result=editVoice(part.reference,Math.round(playBpm),changes);
 if(!result.mml&&!voices.some((v,i)=>i!==index&&v.mml))throw Error('曲の最後の1音は削除できません。');
 const original=voices[index], volume=voiceVolumes.get(voiceKey(0,index))??12;
 const scaled=scaleVolume(result.mml,volume);
 if(scaled.length>2400&&original.mml.length<=2400)throw Error('この編集で2,400文字を超えるため、変更しませんでした。');
 stop();scoreRevision++;longBandUndo=null;
 part.changes=changes;
 voices[index]={...original,reference:result.mml,mml:scaled,outOfRange:result.outOfRange};
 renderVoices();
 const focus=editRows.querySelector('[data-edit-key="'+id+'-'+key+'"]')||
   editRows.querySelector('[data-edit-key="'+id+'-restore"]')||
   editRows.querySelector('[data-edit-key="'+id+'-remove"]');
 focus?.focus({preventScroll:true});
 status('音符の編集を楽譜に反映しました。');
}
editor.addEventListener('toggle',()=>{if(editor.open)renderNoteEditor()});
editPart.onchange=()=>{editPage=0;renderNoteEditor()};
el('edit-prev').onclick=()=>{editPage--;renderNoteEditor()};
el('edit-next').onclick=()=>{editPage++;renderNoteEditor()};
el('edit-reset').onclick=()=>{
 if(!hasEdits()||pages.length||originalScore||priorArrangement)return;
 stop();scoreRevision++;
 for(const [index,part] of editsByPart){
  const v=voices[index];
  voices[index]={...v,reference:part.reference,mml:part.reference,outOfRange:part.notes.some(n=>n.pitch<28||n.pitch>101)};
 }
 for(const [index,voice] of originalsBeforeMove)voices[index]=voice;
 originalsBeforeMove.clear();
 editsByPart.clear();
 clearBand();
 renderVoices();
 status('この楽譜での音符編集をすべて元に戻しました。');
};

function updateRebalanceVisibility(){
 el('copy-field').hidden=true;
 const over=voices.some(v=>v.mml.length>2400);
 el('overflow-options').hidden=!over&&!originalScore&&!priorArrangement;
 el('back-arrangement').hidden=!priorArrangement;
 el('try-compact').hidden=hasEdits()||!over||!notes.length||appliedMode==='compact'||!!pages.length;
 el('rebalance').hidden=hasEdits()||!over||appliedParts===1||!!pages.length;
 el('rebalance-hint').hidden=hasEdits()||!over||!!pages.length;
 el('trim-score').hidden=!over||!!pages.length;
 el('undo-score').hidden=!originalScore;
 el('page-label').hidden=!pages.length;
 if(!pages.length)el('page-info').textContent=originalScore?'圧縮後の全曲を表示しています。':'';
}
function renderGhostReview(){
 const section=el('ghost-review'), count=el('ghost-count'), rows=el('ghost-rows');
 section.hidden=!removedGhosts.length;rows.replaceChildren();
 if(!removedGhosts.length)return;
 count.textContent='除外した音：'+removedGhosts.length+'音';
 function appendRows(start){
  const stopAt=Math.min(start+40,removedGhosts.length);
  for(const n of removedGhosts.slice(start,stopAt)){
   const row=dom('div');row.className='edit-row';
   row.append(dom('span',n.start.toFixed(2)+'秒 '+pitchLabel(n.pitch)),action('この音を戻す',async()=>{
    if(hasEdits()||converting)throw Error('変換中・編集中は戻せません。編集を元に戻してからお試しください。');
    restoredGhosts.add(n);
    try{await convert()}catch(error){restoredGhosts.delete(n);throw error}
   }));
   rows.append(row);
  }
  if(stopAt<removedGhosts.length){
   const more=action('次の候補を表示',()=>{more.remove();appendRows(stopAt)});
   rows.append(more);
  }
 }
 appendRows(0);
}
// Allow changing the role labels without rewriting the contents of any part.
let lastPromotion = null;
function swapScoreParts(score, first, second) {
  return score.map((v,index) => index===first ? {...score[second],index} : index===second ? {...score[first],index} : v);
}
function changeMelodyRole(index, undo=false) {
  if(converting || !voices[index] || index===0) return;
  if(hasEdits()){status('音符の編集を元に戻してから、メロディ欄を入れ替えてください。');return;}
  stop();scoreRevision++;clearNoteEdits();
  priorArrangement=null;
  if(pages.length){
    originalScore=swapScoreParts(originalScore,0,index);
    pages=pages.map(page=>({...page,voices:swapScoreParts(page.voices,0,index)}));
  }else{
    voices=swapScoreParts(voices,0,index);
    if(originalScore) originalScore=swapScoreParts(originalScore,0,index);
  }
  const a=voiceKey(0,0), b=voiceKey(0,index);
  const i1=voiceInstruments.get(a)??defaultInstrument,i2=voiceInstruments.get(b)??defaultInstrument;
  const v1=voiceVolumes.get(a)??12,v2=voiceVolumes.get(b)??12;
  voiceVolumes.set(a,v2); voiceVolumes.set(b,v1);
  changeVoice(a,i2); changeVoice(b,i1);
  lastPromotion=undo?null:index;
  if(pages.length)showPage();else renderVoices();
  status(undo?'メロディ欄の入れ替えを戻しました。':'全ページで和音'+index+'とメロディを入れ替えました。音・試聴楽器・音量は各パートのままです。');
}
// Trial-only conservative voice-occupancy inspection (not a verified game rule).
let polyphonyUndo=null;
function polyphonyInput(){
 const shown=voices.slice(0,appliedParts);
 return {shown,bpm:Math.round(playBpm),instruments:shown.map(v=>voiceInstruments.get(voiceKey(0,v.index))??defaultInstrument),volumes:shown.map(v=>voiceVolumes.get(voiceKey(0,v.index))??12)};
}
function updatePolyphony(){
 if(!ensembleEnabled)return;
 const panel=el('polyphony-panel'), apply=el('polyphony-repair'), undo=el('polyphony-undo');
 panel.hidden=!voices.length;
 if(polyphonyUndo?.revision!==scoreRevision)polyphonyUndo=null;
 undo.hidden=!polyphonyUndo||converting;
 apply.hidden=true;
 if(!voices.length)return;
 try{
  const {shown,instruments}=polyphonyInput(), result=diagnosePolyphony(shown.map(v=>parseMML(v.mml)),{instruments});
  const detail=result.groups.map(g=>g.group.replace('piano:piano:','ピアノ MIDI ')+': '+g.max).join(' ／ ');
  el('polyphony-status').textContent=(pages.length?'表示中のページ（ページ間余韻は対象外） ／ ':'')+
   '最大占有 '+result.max+' ／ 8超の発音開始 '+result.over+'件'+(detail?' ／ '+detail:'');
  if(result.over&&pages.length)el('polyphony-status').textContent+='。修正は全曲表示でのみ可能です。';
  apply.hidden=!result.over||!!pages.length||!!originalScore||!!priorArrangement||!!polyphonyUndo||converting||hasEdits();
 }catch{el('polyphony-status').textContent='この譜面の発音枠を検査できません。'}
}
el('polyphony-repair').onclick=()=>{
 if(!ensembleEnabled||converting||pages.length||originalScore||priorArrangement||polyphonyUndo||hasEdits())return;
 const {shown,bpm,instruments,volumes}=polyphonyInput(),result=repairPolyphonyVoices(shown,bpm,volumes,{instruments});
 if(!result.applied){status('修正できる空きがありません。元のMMLを保持しました。');return;}
 stop();scoreRevision++;
 const original=voices.map(v=>({...v}));
 clearNoteEdits();voices=[...result.voices,...voices.slice(appliedParts)];
 polyphonyUndo={revision:scoreRevision,original};
 renderVoices();status('伴奏 '+result.shortened+'音を短縮しました。発音開始・音程・音量・パート・演奏時間は変えていません。');
};
el('polyphony-undo').onclick=()=>{
 if(!ensembleEnabled||converting||!polyphonyUndo||polyphonyUndo.revision!==scoreRevision)return;
 const before=polyphonyUndo.original;polyphonyUndo=null;stop();scoreRevision++;clearNoteEdits();voices=before;renderVoices();status('修正直前のMMLに戻しました。');
};
function renderVoices(persistChanges=true){
 el('voices').replaceChildren();
 renderGhostReview();
 el('fold-summary').hidden=foldedCount===null;
 el('fold-summary').textContent=foldedCount===null?'':'音域の折り返し：'+foldedCount+'音（全曲）';
 el('summary').textContent=!notes.length?'復元した楽譜 ／ '+playBpm+' BPM':(appliedMode==='compact'?'全曲優先 ／ ':'')+(notes.length-removedGhosts.length)+'音を採譜'+(removedGhosts.length?'（検出 '+notes.length+'音・除外 '+removedGhosts.length+'音）':'')+(appliedSourceTempo?' ／ 採譜（手入力） ':' ／ 推定 ')+arrangementBpm+' BPM ／ 演奏 '+Math.round(playBpm)+' BPM';
 let tooLong=false,rangeProblem=false;
 for(const voice of voices.slice(0,appliedParts)){
  const box=dom('div');box.className='voice';
  const ta=dom('textarea');ta.readOnly=true;ta.value=voice.mml;
  const label=voice.index===0?'メロディ':'和音'+voice.index;
  ta.setAttribute('aria-label',label+'のMML');
  const key=voiceKey(0,voice.index);
  if(!voiceInstruments.has(key))voiceInstruments.set(key,defaultInstrument);
  if(!voiceVolumes.has(key))voiceVolumes.set(key,12);
  voice.reference??=voice.mml;
  voice.mml=scaleVolume(voice.reference,voiceVolumes.get(key));
  ta.value=voice.mml;
  const instrument=select(previewInstruments,voiceInstruments.get(key));
  instrument.setAttribute('aria-label',label+'の試聴楽器');
  instrument.onchange=()=>{scoreRevision++;changeVoice(key,instrument.value);syncInstrumentSelector();updatePolyphony();persist()};
  instrument.dataset.voiceKey=key;
  const over=voice.mml.length>2400;tooLong ||= over;rangeProblem ||= voice.outOfRange;
  const heading=dom('strong'),overflow=dom('p','2,400文字を超えています。このままではゲーム内の欄に収まりません。');
  const copy=action('コピー',async()=>{try{await navigator.clipboard.writeText(voice.mml);if(ta.isConnected)status(label+'をコピーしました。')}catch{if(!ta.isConnected)return;ta.focus();ta.select();status('楽譜を選択しました。コピーを選んでください。')}});
  function refreshCount(){const excessive=voice.mml.length>2400;heading.textContent=label+'　'+voice.mml.length+' / 2400文字'+(excessive?'（上限超過）':'');overflow.hidden=!excessive;copy.disabled=excessive||!voice.mml;updateRebalanceVisibility();}
  const volume=dom('input');volume.type='range';volume.min='0';volume.max='15';volume.value=String(voiceVolumes.get(key));volume.setAttribute('aria-label',label+'の音量');
  const value=dom('span',volume.value);volume.oninput=()=>{scoreRevision++;voiceVolumes.set(key,Number(volume.value));value.textContent=volume.value;voice.mml=scaleVolume(voice.reference,Number(volume.value));ta.value=voice.mml;refreshCount();updatePolyphony();status(label+'の音量を変更しました。次の試聴から反映されます。')};
  volume.onchange=persist;
  const volumeField=field('音量（次の試聴から反映）',volume);volumeField.append(value);refreshCount();
  box.append(heading,field('試聴楽器',instrument),volumeField,ta,copy,action('試聴',()=>play(parseMML(voice.mml).map(n=>({...n,voiceKey:key})))),action('MML保存',()=>save(voice.mml,'text/plain','erinn-'+label+fileSuffix()+'.mml')),overflow);
  if(voice.index>0 && voice.mml) {
    const promote=action('メロディ欄と入れ替え',()=>changeMelodyRole(voice.index));
    promote.setAttribute('aria-label','和音'+voice.index+'をメロディ欄と入れ替え');
    box.append(promote);
  }
  if(voice.index===0&&lastPromotion)box.append(action('メロディ欄の入れ替えを戻す',()=>changeMelodyRole(lastPromotion,true)));
  if(voice.outOfRange)box.append(dom('p','ゲーム内の音域から外れる音が含まれます。MMLは元の音程を保持しますが、ゲーム内では別の高さで鳴る場合があります。')); 
  el('voices').append(box);
 }
 syncInstrumentSelector();
 el('result').hidden=false;updateRebalanceVisibility();renderNoteEditor();pianoRoll.render();updatePolyphony();if(persistChanges)persist();
 status(tooLong?'2,400文字を超えているパートがあります。':rangeProblem?'楽譜ができました。一部の音はゲーム内で高さが変わる場合があります。':'楽譜ができました。');
}
function original(file){const p=dom('div');p.append(dom('strong',file.name));if(!/\.midi?$/i.test(file.name)){const a=dom('audio');a.controls=true;a.preload='none';a.src=URL.createObjectURL(file);urls.push(a.src);a.onplay=stop;p.append(a)}el('original').append(p)}
const conversionControls=['files','rebuild','method','sense','restore','parts','tempo','source-tempo','rhythm','density','dynamics','keep-lead','sustain-bass','suppress-ghosts','fold-range','min-note','all-instruments','play'];
function setConverting(active){
 if(ensembleEnabled)el("ensemble-clock").disabled=active;
 for(const id of conversionControls)el(id).disabled=active;
 if(!active)updateModeHint();
 updatePolyphony();
}
let converting=false;
async function convert(){
 if(converting)return;
 if(comparePianoBase)throw Error('ピアノロールの編集を保存し、元に戻してから、設定を反映してください。');
 if(hasEdits())throw Error('音符を編集した楽譜が表示されています。設定を反映し直すには「音符の編集」で編集を元に戻してください。');
 if(!files.length)throw Error('先に音源を選んでください。');
 const method=el('method').value;
 if(dettatoPausedOnDevice&&method==='dettato'){
  el('method').value='ai';updateModeHint();
  status('この端末ではdettatoを一時停止しています。選んだ音源はそのままです。標準AIで始めるには「変換する」を押してください。');
  return;
 }
 converting=true;setConverting(true);
 try{
  const list=files.slice(),sensitivity=Number(el('sense').value);
  if(ensembleEnabled&&(method!=='ai'||!compareSource(list)))throw Error('統合試験は標準AIで音源を1つだけ選択してください。');
  if(await convertAttempt(method,sensitivity,list)){
   el('method').value='ai';
   status('同じ音源で標準AIを開始します…');
   await convertAttempt('ai',sensitivity,list);
  }
 }finally{converting=false;setConverting(false)}
}
async function convertAttempt(method,sensitivity,list){
 const spectralButton=el('switch-spectral'),fallbackButton=el('switch-ai');
 const cancelButton=el('cancel-ai'),switchButton=el('switch-running-ai');
 spectralButton.hidden=fallbackButton.hidden=true;stop();
 const key=method+':'+sensitivity;
 if(notes.length&&sourceKey===key){await renderConversion();return false}
 let prepared=null;
 const pending=[];let midiTempo,activeClient,energy=null,intent=null,acceptProgress=true,ridge=null,ridgeError='';
 const hasAudio=list.some(f=>!/[.]midi?$/i.test(f.name));
 const closeClient=()=>{const client=activeClient;activeClient=null;client?.close()};
 const check=()=>{if(intent)throw Error('採譜を中断しました。')};
 const interrupt=mode=>{
  if(intent)return;
  intent=mode;
  cancelButton.hidden=switchButton.hidden=true;
  status(mode==='switch'?'精密採譜の処理を止めて、標準AIに切り替えています…':'精密採譜の処理を止めています…');
  closeClient();
 };
 cancelButton.onclick=()=>interrupt('stop');switchButton.onclick=()=>interrupt('switch');
 cancelButton.hidden=switchButton.hidden=method!=='dettato'||!hasAudio;
 el('progress').hidden=false;el('progress').value=0;el('result').hidden=true;
 try{
  for(let i=0;i<list.length;i++){
   const f=list[i],isMidi=/[.]midi?$/i.test(f.name);
   let analysisStarted,downloadStarted,savedPercent=-1;
   const report=v=>{
    if(intent||!acceptProgress||!Number.isFinite(v))return;
    analysisStarted??=performance.now();
    el('progress').value=v;
    const eta=remainingText(v,1,(performance.now()-analysisStarted)/1000);
    status(v===0&&method==='ai'?f.name+' のAIモデルを準備中…':f.name+' を採譜中　'+Math.round(v*100)+'%（'+eta+'）');
   };
   if(!isMidi&&method==='dettato'){
    try{sessionStorage.setItem(marker,'dettato')}catch{}
    phase('boot');
    status('AIモデルを準備中…');
    activeClient=createDettatoClient(result=>{
     if(intent||!acceptProgress)return;
     if(result.download){
      const {loaded,total}=result.download;
      downloadStarted??=performance.now();
      const percent=total>0?Math.round(loaded/total*100):null;
      if(percent!==savedPercent){savedPercent=percent;phase(percent===null?'receive':'receive:'+percent);}
      if(total>0)el('progress').value=Math.min(1,loaded/total);else el('progress').removeAttribute('value');
      status('AIモデルを読み込み中　'+(percent!==null?percent+'%（'+remainingText(loaded,total,(performance.now()-downloadStarted)/1000)+'）':'残り時間を計算できません'));
     }else if(result.stage){
      if(result.stage.startsWith('AIモデルを読み込み'))phase('receive');
      if(result.stage.startsWith('採譜プログラムを準備'))phase('runtime');
      if(result.stage.startsWith('AIモデルを準備'))phase('session');
      if(result.stage.startsWith('採譜に必要なデータ'))phase('frontend');
      if(result.stage==='音の解析を開始します…'){phase('infer');analysisStarted=performance.now();}
      const stage=result.phase;
      if(stage?.step==='buffers')phase('buffers');
      else if(/^(features|predict|collect|assemble)$/.test(stage?.step??'')&&
       Number.isInteger(stage.done)&&Number.isInteger(stage.total)&&stage.done>=0&&stage.done<=stage.total&&stage.total<=9999999){
       phase(stage.step+':'+stage.done+'/'+stage.total);
      }
      el('progress').removeAttribute('value');status(result.stage);
     }else if(Number.isFinite(result.progress))report(result.progress);
    });
    await activeClient.prepare(boundedModelTransfers);check();phase('audio');
   }
   status(f.name+' を読み込み中…');
   let data;
   try{data=await f.arrayBuffer()}catch{throw Error(f.name+' を読み込めません。ファイルが端末に保存されているか確認し、選び直してください。')}
   check();
   if(isMidi){
    let m;
    try{m=new Midi(data)}catch{throw Error('MIDIを読み込めません。標準MIDI形式で保存し直してください。')}
    midiTempo??=m.header.tempos[0]?.bpm;
    m.tracks.forEach((tr,j)=>{if(tr.channel!==9)for(const n of tr.notes)pending.push({pitch:n.midi,start:n.time,duration:n.duration,velocity:n.velocity,track:i+':'+j+':'+(tr.name||'')})});
    continue;
   }
   status(f.name+' の音声を開いています…');
   const sampleRate=method==='dettato'?16000:22050;
   // The browser cannot cancel decoding. Let it finish before retrying the
   // same file, so a switch never creates two decoded audio buffers at once.
   const mono=await decodeMono(data,sampleRate,f.name);
   data=null;check();
   const bins=energyBins(mono,sampleRate);
   if(!energy)energy=bins;
   else if(energy.length<bins.length){const old=energy;energy=bins;for(let k=0;k<old.length;k++)energy[k]+=old[k]}
   else for(let k=0;k<bins.length;k++)energy[k]+=bins[k];
   status(f.name+' を採譜中…');
   if(gmRoleEnabled&&mono.length/sampleRate>900)throw Error('GM役割順位試験は15分以内の音源に対応します。');
   const gmCapture=gmRoleEnabled?(await import('./gm-role-trial.js')).createGmRoleCapture():null;
   const found=method==='dettato'?await activeClient.transcribe(mono):await analyzeSamples(mono,sensitivity/100,report,method,gmCapture?.observe);
   check();closeClient();
   const track=audioTrack(f.name,list.length);
   const tagged=found.map(n=>({...n,track}));
   if(ensembleEnabled&&method==='ai'&&list.length===1&&tagged.length){
    if(mono.length/sampleRate>900)throw Error('統合試験は15分以内の音源に対応します。');
    status('旋律の発音と和声を解析中…');
    const preparedNotes=prepareEnsemble(tagged,mono,sampleRate);
    const rows=spectrum(mono,sampleRate);
    status('Beat This! で拍を解析中…');
    let candidate=null;
    try{
     const result=Math.round(await beatThis(mono,sampleRate));
     if(result>=32&&result<=255)candidate=result;
    }catch{}
    prepared={...preparedNotes,rows,candidate};
    if(gmCapture)prepared.gmRole=gmCapture;
   }
   if(method==='ai'&&list.length===1)inspectBass(tagged,mono,sampleRate);
   if(compareEnabled){
    compareTrace.transcriptions++;
    if(method==='ai'&&compareSource(list)&&mono.length&&found.length){
     if(mono.length/sampleRate>900)ridgeError='15分を超える音源は旋律比較の対象外です。';
     else{
      status('比較用の旋律候補を解析中…');
      compareTrace.analyses++;
      try{ridge=await prepareRidge(mono,sampleRate)}catch{ridgeError='旋律候補の解析ができませんでした。半分テンポとの比較は使えます。';}
     }
    }
   }
   for(const n of tagged)pending.push(n);
  }
  cancelButton.hidden=switchButton.hidden=true;
  if(!pending.length)throw Error(!hasAudio
   ?'MIDIから音符を読み取れませんでした。メロディや伴奏の音符を含むMIDIを選んでください。'
   :method==='dettato'
    ?'音符を検出できませんでした。標準AIに切り替えるか、旋律のステムを選んでください。'
    :'音符を検出できませんでした。感度を上げるか、旋律のステムを選んでください。');
  if(compareEnabled){compareRidge=ridge;compareFailure=ridgeError;compareVariant='normal';}
  notes=pending;restoredGhosts.clear();sourceKey=key;envelope=energy;pulse=midiTempo?null:undefined;
  sourceBpm=Math.min(255,Math.max(32,Math.round(midiTempo||estimateBpm(notes)||120)));
  if(ensembleEnabled){
   ensembleCache=prepared;
  }
  await renderConversion();
  return false;
 }catch(error){
  if(intent){
   pending.length=0;energy=null;
   if(intent==='stop')status('精密採譜を中止しました。音源はこのまま使えます。');
   return intent==='switch';
  }
  if(hasAudio){fallbackButton.hidden=method!=='dettato';spectralButton.hidden=method==='spectral'}
  throw error;
 }finally{
  acceptProgress=false;
  try{sessionStorage.removeItem(marker);sessionStorage.removeItem(dettatoPhaseKey)}catch{}
  cancelButton.hidden=switchButton.hidden=true;
  cancelButton.onclick=switchButton.onclick=null;
  closeClient();el('progress').hidden=true;
 }
}
async function choose(list){
 if(compareEnabled){compareRidge=null;compareVariant='normal';compareFailure='';}
 scoreRevision++;stop();
 voiceInstruments.clear();allInstruments.value=defaultInstrument;voiceVolumes.clear();
 for(const u of urls)URL.revokeObjectURL(u);
 urls=[];clearPages();clearNoteEdits();files=list;ensembleCache=null;el('ensemble-clock').hidden=true;envelope=null;pulse=null;notes=[];restoredGhosts.clear();removedGhosts=[];foldedCount=null;voices=[];sourceKey='';
 el('tempo').value='';el('source-tempo').value='';appliedSourceTempo=0;
 el('source-selection').textContent=list.length===1?list[0].name:list.length+'件の音源を選択中';
 el('original').replaceChildren();el('result').hidden=true;updatePolyphony();
 el('switch-spectral').hidden=el('switch-ai').hidden=true;
 for(const file of files)original(file);
 updateModeHint();
 const button=el('rebuild');button.textContent='変換する';button.disabled=false;
 status('音源を選択しました。設定を確認して「変換する」を押してください。');
}
el('files').onchange=()=>{const selected=[...el('files').files];el('files').value='';if(selected.length)choose(selected).catch(e=>status(e.message))};
el('try-compact').onclick=()=>{
 const previous=el('density').value;
 const backup={voices,appliedMode,arrangementBpm,playBpm,appliedParts,foldedCount,appliedSourceTempo,tempo:el('tempo').value,sourceTempo:el('source-tempo').value};
 // Switch only the arrangement. Do not trigger a new transcription.
 el('density').value='compact';
 el('parts').value=String(appliedParts);
 try{
  render();
  priorArrangement=backup;updateRebalanceVisibility();
 }catch(e){el('density').value=previous;status(e.message)}
 updateModeHint();
};
el('rebalance').onclick=async()=>{
 stop();const revision=scoreRevision,button=el('rebalance');button.disabled=true;status('音符を保ったままパートを調整中…');
 const data={voices:voices.map(v=>({...v})),bpm:Math.round(playBpm),partCount:appliedParts,instruments:voices.map(v=>voiceInstruments.get(voiceKey(0,v.index))||defaultInstrument),volumes:voices.map(v=>voiceVolumes.get(voiceKey(0,v.index))??12)};
 try{
  let result;try{result=await regroupInWorker(data)}catch{if(revision!==scoreRevision)return;await new Promise(resolve=>setTimeout(resolve,0));if(revision!==scoreRevision)return;result=rebalanceScore(data.voices,data.bpm,data.partCount,data.instruments,2400,data.volumes)}
  if(revision!==scoreRevision)return;
  stop();scoreRevision++;clearNoteEdits();originalScore??=voices;voices=result.voices;renderVoices();
  status(result.moved?result.moved+'音を同じ楽器・音量のパートへ移動しました。'+(result.overLimit?'まだ2,400文字を超えています。':'全パートが2,400文字以内です。'):'この設定では、文字数を減らせる振り分けが見つかりませんでした。');
 }catch(e){if(revision===scoreRevision)status('パートを調整できませんでした。'+e.message)}
 finally{button.disabled=false}
};
el('keep-lead').addEventListener('change',()=>scoreRevision++);el('rhythm').addEventListener('change',()=>scoreRevision++);el('parts').addEventListener('change',()=>scoreRevision++);el('tempo').addEventListener('input',()=>scoreRevision++);el('source-tempo').addEventListener('input',()=>scoreRevision++);
if(ensembleEnabled)el('source-tempo').addEventListener('input',()=>{if(ensembleCache)ensembleCache.clockChoice=null;});
if(compareEnabled)compareSelect.onchange=async()=>{
 const next=compareSelect.value,prev=compareVariant;
 if(comparePianoBase){
  compareSelect.value=prev;status('ピアノロールの編集はそのままです。別の候補を見るには、保存してからピアノロールの「元に戻す」で編集前に戻してください。');return;
 }
 if(converting||!compareEligible(el('density').value,Number(el('parts').value))||sourceKey!==el('method').value+':'+Number(el('sense').value)||hasEdits()){
  compareSelect.value=prev;status('編集を元に戻すか、現在の設定を反映してから、比較候補を選んでください。');return;
 }
 compareVariant=next;converting=true;setConverting(true);compareSelect.disabled=true;
 try{
  await renderConversion();
  status(compareSelect.selectedOptions[0].textContent+'を表示しています。');
 }catch(error){compareVariant=prev;compareSelect.value=prev;status(error.message)}
 finally{converting=false;setConverting(false);compareSelect.disabled=false}
};
el('rebuild').onclick=()=>convert().catch(e=>status(e.message));el('stop').onclick=()=>{stop();status('試聴を停止しました。')};
el('play').onclick=()=>{const events=[];for(const v of voices)for(const n of parseMML(v.mml))events.push({...n,voiceKey:voiceKey(0,v.index)});play(events).catch(e=>status(e.message))};

const auto = el('autosave');
const saved = el('saved');
const restore = el('restore');
const forget = el('forget');
function persist(){
 if (compareEnabled || !auto.checked || !voices.length || el('result').hidden) return;
 const ok = saveDraft({
  voices: pages.length?originalScore.map(v=>({...v,mml:scaleVolume(v.reference??v.mml,voiceVolumes.get(voiceKey(0,v.index))??12)})):voices, parts: appliedParts, bpm: Math.round(playBpm), split:pages.length>0,
  instruments: voices.map(v=>voiceInstruments.get(voiceKey(0,v.index)) ?? defaultInstrument),
  volumes: voices.map(v=>voiceVolumes.get(voiceKey(0,v.index)) ?? 12)
 });
 saved.textContent = ok ? '楽譜を保存しました。' : '楽譜を保存できませんでした。MMLを手動保存してください。';
 if(ok){forget.hidden=false;restore.hidden=true}
}
auto.onchange=()=>{
 try{localStorage.setItem('erinn:auto',auto.checked?'1':'0')}catch{}
 saved.textContent=auto.checked?'': '自動保存を停止しました。';
 persist();
};
forget.onclick=()=>{
 if(!clearDraft()){saved.textContent='削除できませんでした。';return}
 auto.checked=false;auto.onchange();
 forget.hidden=restore.hidden=true;
 saved.textContent='保存データを削除しました。';
};
restore.onclick=async()=>{
 const draft=readDraft();
 if(!draft || !draft.instruments.every(name=>previewInstruments.includes(name))){
  saved.textContent='楽譜を復元できませんでした。';return;
 }
 stop();scoreRevision++;
 for(const u of urls)URL.revokeObjectURL(u);
 urls=[];files=[];envelope=null;pulse=null;notes=[];restoredGhosts.clear();removedGhosts=[];foldedCount=null;sourceKey='';
 el('source-selection').textContent='MP3 / WAV / MIDI';
 el('rebuild').disabled=true;el('rebuild').textContent='変換する';
 el('original').replaceChildren();el('switch-spectral').hidden=el('switch-ai').hidden=true;
 updateModeHint();
 clearPages();clearNoteEdits();voices=draft.voices;appliedParts=draft.parts;playBpm=draft.bpm;
 el('parts').value=String(appliedParts);el('tempo').value='';el('source-tempo').value='';appliedSourceTempo=0;
 voices.forEach(({index})=>{
  voiceInstruments.set(voiceKey(0,index),draft.instruments[index]);
  voiceVolumes.set(voiceKey(0,index),draft.volumes[index]);
 });
 restore.hidden=true;renderVoices(!draft.split);
 if(draft.split)await splitForGame(true);
};
if(compareEnabled||sixEnabled||ensembleEnabled){auto.disabled=true;auto.closest('label').hidden=true;saved.textContent='比較中の譜面は自動保存しません。必要な候補は下のMML保存を使ってください。';}
else{
 try{auto.checked=localStorage.getItem('erinn:auto')==='1'}catch{}
 if(readDraft())restore.hidden=forget.hidden=false;
}

const bootstrap=window.__erinnBootstrap;
if(bootstrap){bootstrap.ready=true;el('retry-app').hidden=true;const pending=bootstrap.files;bootstrap.files=null;if(pending&&pending.length)choose(pending).catch(e=>status(e.message));else status(interrupted?'前回の精密採譜は中断されました。音源を選び直し、使う採譜方法を確認してから変換してください。'+(interruptedPhase?'（最後に確認した工程：'+interruptedPhase+'）':''):'音源を選んでください。')}

