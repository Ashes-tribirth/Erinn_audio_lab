import {setupPianoRoll} from './piano-roll.js';
import {editorPitchRange} from './pitch-range.js';
import {losslessTempoCorrection,applyPlaybackTempo} from './tempo-correction.js';
import {suppressGhosts} from './ghosts.js';
import {compactScore} from './compact.js';
import {energyBins,estimatePulse} from './pulse.js';
import {scaleVolume} from './dynamics.js';
import {saveDraft, readDraft, clearDraft} from './draft.js';
import {audioTrack} from './roles.js';
import {sunoRoles,sunoRoleFromName,sunoPlan,sunoLabel,sunoInstrument,sunoTempoDetails,arrangeSunoStems,midiName} from './suno-stems.js';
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
 persist();
};
const voiceInstruments = new Map(), voiceVolumes = new Map();
const {play, stop, changeVoice} = createPreview({
 status, voiceInstruments,onPosition:seconds=>pianoRoll?.position(seconds),
 pauseOriginal() {
  for (const player of el('original').querySelectorAll('audio')) player.pause();
 }
});
let files = [], notes = [], voices = [], urls = [];
let sunoChoices=[],sunoSourceInfo=new Map(),sunoInputPlan=null,appliedSunoRoles=null,sunoStats=null,sunoTempoGuess=null;
const isSuno=()=>el('input-layout').value==='suno';
const partLabel=index=>appliedSunoRoles?sunoLabel(appliedSunoRoles,index):index===0?'メロディ':'和音'+index;
const activeSunoPlan=()=>sunoPlan(files,sunoChoices,el('suno-drums').checked);
function showSunoPlan(){
 const out=el('suno-selection');
 if(!isSuno()||!files.length){out.textContent='';return;}
 try{
  const plan=activeSunoPlan();
  const lanes=plan.slots.flatMap((s,i)=>s?[sunoLabel(plan.slots.map(x=>x?.role??null),i)]:[]);
  out.textContent=(lanes.length?'採譜する欄：'+lanes.join('、'):'採譜するステムを選んでください。')+
    (plan.omitted.length?' ／ 除外：'+plan.omitted.map(x=>x.name+'（'+x.reason+'）').join('、'):'');
 }catch(e){out.textContent=e.message;}
}
function renderSunoSelection(){
 const host=el('suno-roles');
 host.replaceChildren();
 if(!isSuno())return;
 files.forEach((f,index)=>{
  if(midiName(f.name))return;
  const control=select([...sunoRoles.map(x=>x.id),'ignore'],sunoChoices[index]);
  for(const o of control.options)o.textContent=sunoRoles.find(x=>x.id===o.value)?.name??'除外';
  control.dataset.sunoRole=String(index);
  control.onchange=()=>{sunoChoices[index]=control.value;scoreRevision++;showSunoPlan();};
  host.append(field(f.name,control));
 });
 showSunoPlan();
}
let envelope=null,pulse=null,appliedMode='normal',arrangementBpm=120,appliedSourceTempo=0;
let removedGhosts=[],foldedCount=null;
const restoredGhosts=new Set();
function canSuppressGhosts(){
 return !isSuno()&&files.length===1&&!/\.midi?$/i.test(files[0].name)&&el('method').value==='ai';
}
function canPreferLead(){return canSuppressGhosts()&&el('density').value==='normal';}
function updateModeHint(){
 const suno=isSuno(),compact=!suno&&el('density').value==='compact';
 const midiOnly=files.length>0&&files.every(f=>midiName(f.name));
 const senseUnavailable=midiOnly||el('method').value==='dettato';
 el('method-row').hidden=midiOnly;
 el('method').disabled=midiOnly;
 el('sense-row').hidden=senseUnavailable;
 el('sense').disabled=senseUnavailable;
 el('sense-hint').hidden=senseUnavailable;
 el('suno-panel').hidden=!suno;
 el('parts-row').hidden=suno;el('density-row').hidden=suno;
 el('parts').disabled=suno;el('density').disabled=suno;
 const sourceUnavailable=compact||!files.length||(suno?midiOnly:files.some(f=>midiName(f.name)));
 el('source-tempo-row').hidden=sourceUnavailable;
 el('source-tempo').disabled=sourceUnavailable;
 const help=el('tempo-help');help.hidden=sourceUnavailable||!notes.length||!voices.length;
 if(help.hidden)help.open=false;else if(help.open)refreshTempoTrials();
 el('compact-hint').hidden=!compact;el('rhythm').disabled=compact;
 el('keep-lead').disabled=!canPreferLead();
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
el('input-layout').onchange=()=>{scoreRevision++;updateModeHint();renderSunoSelection();};
el('suno-drums').onchange=()=>{scoreRevision++;showSunoPlan();};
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
function fileSuffix(){return pages.length?'-part'+(el('score-page').selectedIndex+1):''}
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
 if((appliedMode==='normal'||appliedMode==='suno')&&voices.some(v=>v.mml.length>2400))await splitForGame(true);
 el('rebuild').textContent='設定を反映';
}
function render(){
 scoreRevision++;stop();
 if(sunoInputPlan){
  const src=el('source-tempo'),tempo=el('tempo');
  if(!src.validity.valid||!tempo.validity.valid)throw Error('テンポは32〜255の整数で指定してください。');
  const override=Number(src.value)||0,bpm=override||sourceBpm,playing=Number(tempo.value)||bpm;
  const roles=sunoInputPlan.slots.map(x=>x?.role??null);
  if(JSON.stringify(roles)!==JSON.stringify(appliedSunoRoles)){
   voiceInstruments.clear();voiceVolumes.clear();
   roles.forEach((r,i)=>voiceInstruments.set(voiceKey(0,i),sunoInstrument(r)??defaultInstrument));
  }
  const ranges=el('fold-range').checked?roles.map((r,i)=>editorPitchRange(voiceInstruments.get(voiceKey(0,i))??defaultInstrument)):null;
  const out=arrangeSunoStems(sunoInputPlan,sunoSourceInfo,bpm,playing,{dynamic:el('dynamics').value==='on',
    rhythm:el('rhythm').value,ranges,minMs:Number(el('min-note').value)});
  if(!out.emitted)throw Error('割り当てたステムから演奏できる音符を検出できませんでした。');
  const durations=sunoInputPlan.slots.flatMap(s=>s?[sunoSourceInfo.get(s.index)?.seconds]:[]).filter(Number.isFinite);
  appliedSunoRoles=roles;sunoStats={input:out.input,energyExcluded:out.energyExcluded,emitted:out.emitted,omitted:sunoInputPlan.omitted.length,unassigned:roles.filter(r=>!r).length,empty:out.counts.filter(n=>n===0).length,durations};
  removedGhosts=[];foldedCount=ranges?out.voices.reduce((n,v)=>n+(v.folded??0),0):null;
  appliedMode='suno';arrangementBpm=bpm;playBpm=playing;appliedParts=6;appliedSourceTempo=override;
  clearPages();clearNoteEdits();voices=out.voices;renderVoices();return;
 }
 if(appliedSunoRoles){voiceInstruments.clear();voiceVolumes.clear();}
 appliedSunoRoles=null;sunoStats=null;
 const mode=el('density').value;
 const audioOnly=files.length>0 && !files.some(f=>/\.midi?$/i.test(f.name));
 const sourceInput=el('source-tempo'),useSource=mode!=='compact'&&audioOnly;
 if(useSource&&!sourceInput.validity.valid)throw Error('採譜テンポは32〜255の整数で指定してください。');
 const override=useSource?Number(sourceInput.value)||0:0;
 const tryTempoCorrection=!override && mode!=='compact' && audioOnly && (sourceBpm<70||sourceBpm>180);
 if((mode==='compact'||tryTempoCorrection) && pulse===undefined)pulse=estimatePulse(envelope);
 const bpm=mode==='compact'?(pulse||sourceBpm):(override||sourceBpm);
 const manual=Number(el('tempo').value);
 const tempo=manual||bpm;
 if(tempo<32||tempo>255)throw Error('テンポは32〜255の範囲で設定してください。');
 const count=Number(el('parts').value),dynamic=el('dynamics').value==='on',minMs=Number(el('min-note').value);
 const rhythm=el('rhythm').value;
 const pitchRanges=el('fold-range').checked?Array.from({length:count},(_,i)=>editorPitchRange(voiceInstruments.get(voiceKey(0,i))??defaultInstrument)):null;
 const filtered=suppressGhosts(notes,canSuppressGhosts()&&el('suppress-ghosts').checked,restoredGhosts);
 const arrange=(base,perform,gridBeatTicks)=>arrangeScore(filtered.notes,base,perform,count,mode,minMs,dynamic,el('method').value==='spectral',rhythm,audioOnly,canPreferLead()&&el('keep-lead').checked,gridBeatTicks,pitchRanges);
 let nextScore=mode==='compact'
   ?compactScore(filtered.notes,bpm,Math.round(tempo),count,envelope,dynamic,minMs,pitchRanges)
   :arrange(bpm,Math.round(tryTempoCorrection?bpm:tempo));
 if(!nextScore.some(v=>v.mml))throw Error('演奏できる音がありません。短い音を残すか、標準に戻してください。');
 const corrected=tryTempoCorrection?losslessTempoCorrection(nextScore,bpm,pulse,count):null;
 if(corrected){
  // A validated half/double correction changes what counts as a sixteenth.
  // Change only the grid, not the voice allocation's time base.
  const beatTicks=48*bpm/corrected.bpm;
  const adjusted=rhythm==='standard'&&Number.isInteger(beatTicks/4)
   ?losslessTempoCorrection(arrange(bpm,bpm,beatTicks),bpm,pulse,count):null;
  nextScore=adjusted?.bpm===corrected.bpm?adjusted.voices:corrected.voices;
 }
 const inferred=corrected?.bpm??bpm;
 const playback=manual||inferred;
 if(tryTempoCorrection&&manual&&manual!==inferred)nextScore=applyPlaybackTempo(nextScore,Math.round(manual));
 removedGhosts=filtered.removed;
 foldedCount=pitchRanges?nextScore.reduce((sum,v)=>sum+(v.folded??0),0):null;
 appliedMode=mode;arrangementBpm=inferred;playBpm=playback;appliedParts=count;appliedSourceTempo=override;
 clearPages();clearNoteEdits();voices=nextScore;renderVoices();
}
const pianoRoll=setupPianoRoll({
 panel:el('piano-roll'),
 read:()=>({blocked:!!(pages.length||originalScore||priorArrangement||!voices.some(v=>v.mml)),voices,bpm:Math.round(playBpm),parts:appliedParts,labels:appliedSunoRoles?appliedSunoRoles.map((_,i)=>partLabel(i)):null,volumes:voices.map(v=>voiceVolumes.get(voiceKey(0,v.index))??12)}),
 commit:next=>{stop();scoreRevision++;editsByPart.clear();originalsBeforeMove.clear();voices=next;renderVoices();}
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
function clearNoteEdits(){pianoRoll.reset();editsByPart.clear();originalsBeforeMove.clear();longBandUndo=null;editPage=0;editor.open=false;editPart.replaceChildren();movePart.replaceChildren();band.open=false;bandMin.value=bandMax.value='';clearBand()}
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
 editPart.replaceChildren(...Array.from({length:appliedParts},(_,i)=>new Option(partLabel(i),String(i))));
 editPart.value=String(Math.min(current,appliedParts-1));
 const index=Number(editPart.value), part=noteSource(index);
 const dest=movePart.value;
 movePart.replaceChildren(new Option('選んでください',''));
 for(let i=0;i<appliedParts;i++)if(i!==index)movePart.add(new Option(i?'和音'+i:'メロディ',String(i)));
 if([...movePart.options].some(option=>option.value===dest))movePart.value=dest;
 el('edit-move-label').hidden=!!appliedSunoRoles||appliedParts<2;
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
   if(!appliedSunoRoles&&appliedParts>1&&!hasPitchEdits()){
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
 if(appliedSunoRoles||converting||hasPitchEdits()||pages.length||originalScore||priorArrangement)return;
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
 el('split-band-host').hidden=!!appliedSunoRoles||!paged||appliedParts<2||!!priorArrangement;
 band.hidden=!!appliedSunoRoles||appliedParts<2;el('band-check').disabled=hasEdits()||longBandBusy;
 el('band-undo').hidden=!longBandUndo;el('band-undo').disabled=longBandBusy;
 if(bandDraft&&bandDraft.revision!==scoreRevision)clearBand('楽譜または設定が変わりました。候補を確認し直してください。');
}
function checkBand(){
 clearBand();
 const score=bandScore(),paged=pages.length>0;
 if(appliedSunoRoles||converting||hasEdits()||longBandBusy||!score||priorArrangement||appliedParts<2)return;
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
 el('try-compact').hidden=!!appliedSunoRoles||hasEdits()||!over||!notes.length||appliedMode==='compact'||!!pages.length;
 el('rebalance').hidden=!!appliedSunoRoles||hasEdits()||!over||appliedParts===1||!!pages.length;
 el('rebalance-hint').hidden=!!appliedSunoRoles||hasEdits()||!over||!!pages.length;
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
  if(appliedSunoRoles||converting || !voices[index] || index===0) return;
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
function renderVoices(persistChanges=true){
 el('voices').replaceChildren();
 renderGhostReview();
 el('fold-summary').hidden=foldedCount===null;
 el('fold-summary').textContent=foldedCount===null?'':'音域の折り返し：'+foldedCount+'音（全曲）';
 el('suno-note').hidden=!appliedSunoRoles;
 const durations=sunoStats?.durations??[],durationLine=el('suno-durations');
 durationLine.hidden=!durations.length;
 if(durations.length){
  const min=Math.min(...durations),max=Math.max(...durations);
  durationLine.textContent='採譜した音源の長さ：'+min.toFixed(2)+(max-min>.01?'〜'+max.toFixed(2):'')+'秒 ／ 全パート共通の採譜テンポ：'+arrangementBpm+' BPM'+
    (max-min>.12?'。音源の長さが異なります。開始位置の自動調整はしていません。':'。開始位置は自動調整していません。')+
    (!appliedSourceTempo&&sunoTempoGuess?.alternate?' 拍の候補は '+arrangementBpm+' と '+sunoTempoGuess.alternate+' BPM。元音源のBPMが分かる場合は採譜テンポを手入力してください。':'');
 }
 el('summary').textContent=sunoStats?'Sunoステム方式（変換時） ／ 検出 '+sunoStats.input+'音・弱い信号で除外 '+sunoStats.energyExcluded+'音・MML '+sunoStats.emitted+'音 ／ 対象外 '+sunoStats.omitted+'本・空欄 '+sunoStats.empty+'枠（未割り当て '+sunoStats.unassigned+'枠）'+(appliedSourceTempo?' ／ 採譜（手入力） ':' ／ ステムから推定 ')+arrangementBpm+' BPM ／ 演奏 '+Math.round(playBpm)+' BPM':!notes.length?'復元した楽譜 ／ '+playBpm+' BPM':(appliedMode==='compact'?'全曲優先 ／ ':'')+(notes.length-removedGhosts.length)+'音を採譜'+(removedGhosts.length?'（検出 '+notes.length+'音・除外 '+removedGhosts.length+'音）':'')+(appliedSourceTempo?' ／ 採譜（手入力） ':' ／ 推定 ')+arrangementBpm+' BPM ／ 演奏 '+Math.round(playBpm)+' BPM';
 let tooLong=false,rangeProblem=false;
 for(const voice of voices.slice(0,appliedParts)){
  const box=dom('div');box.className='voice';
  const ta=dom('textarea');ta.readOnly=true;ta.value=voice.mml;
  const label=partLabel(voice.index);
  ta.setAttribute('aria-label',label+'のMML');
  const key=voiceKey(0,voice.index);
  if(!voiceInstruments.has(key))voiceInstruments.set(key,defaultInstrument);
  if(!voiceVolumes.has(key))voiceVolumes.set(key,12);
  voice.reference??=voice.mml;
  voice.mml=scaleVolume(voice.reference,voiceVolumes.get(key));
  ta.value=voice.mml;
  const instrument=select(previewInstruments,voiceInstruments.get(key));
  instrument.setAttribute('aria-label',label+'の試聴楽器');
  instrument.onchange=()=>{scoreRevision++;changeVoice(key,instrument.value);syncInstrumentSelector();persist()};
  instrument.dataset.voiceKey=key;
  const over=voice.mml.length>2400;tooLong ||= over;rangeProblem ||= voice.outOfRange;
  const heading=dom('strong'),overflow=dom('p','2,400文字を超えています。このままではゲーム内の欄に収まりません。');
  const copy=action('コピー',async()=>{try{await navigator.clipboard.writeText(voice.mml);if(ta.isConnected)status(label+'をコピーしました。')}catch{if(!ta.isConnected)return;ta.focus();ta.select();status('楽譜を選択しました。コピーを選んでください。')}});
  function refreshCount(){const excessive=voice.mml.length>2400;heading.textContent=label+'　'+voice.mml.length+' / 2400文字'+(excessive?'（上限超過）':'');overflow.hidden=!excessive;copy.disabled=excessive||!voice.mml;updateRebalanceVisibility();}
  const volume=dom('input');volume.type='range';volume.min='0';volume.max='15';volume.value=String(voiceVolumes.get(key));volume.setAttribute('aria-label',label+'の音量');
  const value=dom('span',volume.value);volume.oninput=()=>{scoreRevision++;voiceVolumes.set(key,Number(volume.value));value.textContent=volume.value;voice.mml=scaleVolume(voice.reference,Number(volume.value));ta.value=voice.mml;refreshCount();status(label+'の音量を変更しました。次の試聴から反映されます。')};
  volume.onchange=persist;
  const volumeField=field('音量（次の試聴から反映）',volume);volumeField.append(value);refreshCount();
  box.append(heading,field('試聴楽器',instrument),volumeField,ta,copy,action('試聴',()=>play(parseMML(voice.mml).map(n=>({...n,voiceKey:key})))),action('MML保存',()=>save(voice.mml,'text/plain','erinn-'+label+fileSuffix()+'.mml')),overflow);
  if(!appliedSunoRoles&&voice.index>0&&voice.mml){
    const promote=action('メロディ欄と入れ替え',()=>changeMelodyRole(voice.index));
    promote.setAttribute('aria-label','和音'+voice.index+'をメロディ欄と入れ替え');
    box.append(promote);
  }
  if(voice.index===0&&lastPromotion)box.append(action('メロディ欄の入れ替えを戻す',()=>changeMelodyRole(lastPromotion,true)));
  if(voice.outOfRange)box.append(dom('p','ゲーム内の音域から外れる音が含まれます。MMLは元の音程を保持しますが、ゲーム内では別の高さで鳴る場合があります。')); 
  el('voices').append(box);
 }
 syncInstrumentSelector();
 el('result').hidden=false;updateRebalanceVisibility();renderNoteEditor();pianoRoll.render();if(persistChanges)persist();
 status(tooLong?'2,400文字を超えているパートがあります。':rangeProblem?'楽譜ができました。一部の音はゲーム内で高さが変わる場合があります。':'楽譜ができました。');
}
function original(file){const p=dom('div');p.append(dom('strong',file.name));if(!/\.midi?$/i.test(file.name)){const a=dom('audio');a.controls=true;a.preload='none';a.src=URL.createObjectURL(file);urls.push(a.src);a.onplay=stop;p.append(a)}el('original').append(p)}
const conversionControls=['input-layout','suno-drums','files','rebuild','method','sense','restore','parts','tempo','source-tempo','rhythm','density','dynamics','keep-lead','suppress-ghosts','fold-range','min-note','all-instruments','play'];
function setConverting(active){
 for(const id of conversionControls)el(id).disabled=active;
 for(const control of el('suno-roles').querySelectorAll('select'))control.disabled=active;
 if(!active)updateModeHint();
}
let converting=false;
async function convert(){
 if(converting)return;
 if(hasEdits())throw Error('音符を編集した楽譜が表示されています。設定を反映し直すには「音符の編集」で編集を元に戻してください。');
 if(!files.length)throw Error('先に音源を選んでください。');
 const plan=isSuno()?activeSunoPlan():null;
 if(plan&&!plan.slots.some(Boolean))throw Error('採譜するSunoステムの役割を選んでください。');
 const method=el('method').value;
 if(dettatoPausedOnDevice&&method==='dettato'){
  el('method').value='ai';updateModeHint();
  status('この端末ではdettatoを一時停止しています。選んだ音源はそのままです。標準AIで始めるには「変換する」を押してください。');
  return;
 }
 converting=true;setConverting(true);
 try{
  const list=files.slice(),sensitivity=Number(el('sense').value);
  if(await convertAttempt(method,sensitivity,list,plan)){
   el('method').value='ai';
   status('同じ音源で標準AIを開始します…');
   await convertAttempt('ai',sensitivity,list,plan);
  }
 }finally{converting=false;setConverting(false)}
}
async function convertAttempt(method,sensitivity,list,plan=null){
 const spectralButton=el('switch-spectral'),fallbackButton=el('switch-ai');
 const cancelButton=el('cancel-ai'),switchButton=el('switch-running-ai');
 spectralButton.hidden=fallbackButton.hidden=true;stop();
 const key=method+':'+sensitivity+(plan?':suno:'+JSON.stringify(plan.slots.map(x=>x?[x.index,x.role]:null)):'');
 sunoInputPlan=plan;
 if(notes.length&&sourceKey===key){await renderConversion();return false}
 const pending=[],stems=new Map(),selected=plan?new Set(plan.slots.filter(Boolean).map(x=>x.index)):null;let midiTempo,activeClient,energy=null,intent=null,acceptProgress=true;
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
   if(selected&&!selected.has(i))continue;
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
   if(!plan&&!energy)energy=bins;
   else if(!plan&&energy.length<bins.length){const old=energy;energy=bins;for(let k=0;k<old.length;k++)energy[k]+=old[k]}
   else if(!plan)for(let k=0;k<bins.length;k++)energy[k]+=bins[k];
   status(f.name+' を採譜中…');
   const found=method==='dettato'?await activeClient.transcribe(mono):await analyzeSamples(mono,sensitivity/100,report,method);
   check();closeClient();
   if(plan)stems.set(i,{notes:found,bins,seconds:mono.length/sampleRate});
   const track=audioTrack(f.name,list.length);
   for(const n of found)pending.push({...n,track});
  }
  cancelButton.hidden=switchButton.hidden=true;
  if(!pending.length)throw Error(!hasAudio
   ?'MIDIから音符を読み取れませんでした。メロディや伴奏の音符を含むMIDIを選んでください。'
   :method==='dettato'
    ?'音符を検出できませんでした。標準AIに切り替えるか、旋律のステムを選んでください。'
    :'音符を検出できませんでした。感度を上げるか、旋律のステムを選んでください。');
  sunoSourceInfo=stems;
  notes=pending;restoredGhosts.clear();sourceKey=key;envelope=energy;pulse=midiTempo?null:undefined;
  sunoTempoGuess=plan?sunoTempoDetails(plan,stems):null;
  sourceBpm=sunoTempoGuess?sunoTempoGuess.bpm:Math.min(255,Math.max(32,Math.round(midiTempo||estimateBpm(notes)||120)));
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
 scoreRevision++;stop();
 voiceInstruments.clear();allInstruments.value=defaultInstrument;voiceVolumes.clear();
 for(const u of urls)URL.revokeObjectURL(u);
 urls=[];clearPages();clearNoteEdits();files=list;sunoChoices=list.map(f=>sunoRoleFromName(f.name));sunoInputPlan=null;sunoSourceInfo.clear();appliedSunoRoles=null;sunoStats=null;envelope=null;pulse=null;notes=[];restoredGhosts.clear();removedGhosts=[];foldedCount=null;voices=[];sourceKey='';
 el('tempo').value='';el('source-tempo').value='';appliedSourceTempo=0;
 el('source-selection').textContent=list.length===1?list[0].name:list.length+'件の音源を選択中';
 el('original').replaceChildren();el('result').hidden=true;
 el('switch-spectral').hidden=el('switch-ai').hidden=true;
 for(const file of files)original(file);
 updateModeHint();renderSunoSelection();
 const button=el('rebuild');button.textContent='変換する';button.disabled=false;
 status('音源を選択しました。設定を確認して「変換する」を押してください。');
}
el('files').onchange=()=>{const selected=[...el('files').files];el('files').value='';if(selected.length)choose(selected).catch(e=>status(e.message))};
el('try-compact').onclick=()=>{
 if(appliedSunoRoles)return;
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
 if(appliedSunoRoles)return;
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
el('rebuild').onclick=()=>convert().catch(e=>status(e.message));el('stop').onclick=()=>{stop();status('試聴を停止しました。')};
el('play').onclick=()=>{const events=[];for(const v of voices)for(const n of parseMML(v.mml))events.push({...n,voiceKey:voiceKey(0,v.index)});play(events).catch(e=>status(e.message))};

const auto = el('autosave');
const saved = el('saved');
const restore = el('restore');
const forget = el('forget');
function persist(){
 if (!auto.checked || !voices.length || el('result').hidden) return;
 const ok = saveDraft({
  voices: pages.length?originalScore.map(v=>({...v,mml:scaleVolume(v.reference??v.mml,voiceVolumes.get(voiceKey(0,v.index))??12)})):voices, parts: appliedParts, bpm: Math.round(playBpm), split:pages.length>0,sunoRoles:appliedSunoRoles,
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
 urls=[];files=[];sunoChoices=[];sunoInputPlan=null;sunoSourceInfo.clear();sunoStats=null;appliedSunoRoles=draft.sunoRoles??null;appliedMode=appliedSunoRoles?'suno':'normal';envelope=null;pulse=null;notes=[];restoredGhosts.clear();removedGhosts=[];foldedCount=null;sourceKey='';
 el('source-selection').textContent='MP3 / WAV / MIDI';
 el('rebuild').disabled=true;el('rebuild').textContent='変換する';
 el('original').replaceChildren();el('switch-spectral').hidden=el('switch-ai').hidden=true;
 updateModeHint();renderSunoSelection();
 clearPages();clearNoteEdits();voices=draft.voices;appliedParts=draft.parts;playBpm=draft.bpm;
 if(!appliedSunoRoles)el('parts').value=String(appliedParts);
 el('tempo').value='';el('source-tempo').value='';appliedSourceTempo=0;
 voices.forEach(({index})=>{
  voiceInstruments.set(voiceKey(0,index),draft.instruments[index]);
  voiceVolumes.set(voiceKey(0,index),draft.volumes[index]);
 });
 restore.hidden=true;renderVoices(!draft.split);
 if(draft.split)await splitForGame(true);
};
try{auto.checked=localStorage.getItem('erinn:auto')==='1'}catch{}
if(readDraft())restore.hidden=forget.hidden=false;

const bootstrap=window.__erinnBootstrap;
if(bootstrap){bootstrap.ready=true;el('retry-app').hidden=true;const pending=bootstrap.files;bootstrap.files=null;if(pending&&pending.length)choose(pending).catch(e=>status(e.message));else status(interrupted?'前回の精密採譜は中断されました。音源を選び直し、使う採譜方法を確認してから変換してください。'+(interruptedPhase?'（最後に確認した工程：'+interruptedPhase+'）':''):'音源を選んでください。')}

