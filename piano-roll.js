import {makeRollHistory} from './piano-roll-engine.js';
import {renderPianoGrid} from './piano-grid.js';
export function setupPianoRoll({panel,read,commit}){
 const $=s=>panel.querySelector(s), msg=$('[role=status]'), grid=$('.roll-grid');
 const toggle=$('.roll-lanes'), lane=$('.roll-target');
 let h,key,view=0,octave=0,chosen,cursor,t=0,add=false,hidden=new Set();
 function say(s){msg.textContent=s;}
 function state(){
   const s=read(); if(s.blocked)return null;
   const k=JSON.stringify([s.bpm,...s.voices.map(v=>[v.mml,v.reference]),s.volumes]);
   if(k!==key){h=makeRollHistory(s.voices,s.bpm,{volumes:s.volumes});key=k;chosen=null;}
   return s;
 }
 function publish(voices,s){
   key=JSON.stringify([s.bpm,...voices.map(v=>[v.mml,v.reference]),s.volumes]);
   chosen=null;commit(voices);render();
 }
 function run(action){
   try{const s=state();if(!s)return;publish(action(h),s);say('MMLを更新しました。');}catch(e){say(e.message);}
 }
 function render(){
   const current=read();panel.hidden=current.blocked;if(current.blocked||!panel.open){cursor=null;return;}
   const s=state(), notes=h.notes;
   const parts=s.parts||s.voices.length, previous=Number(lane.value)||0; lane.replaceChildren();toggle.replaceChildren();
   for(let i=0;i<parts;i++){
     const name=s.labels?.[i]??(i===0?'メロディ':'和音 '+i);lane.add(new Option(name,String(i)));
     const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=!hidden.has(i);
     input.onchange=()=>{if(input.checked)hidden.delete(i);else hidden.add(i);render();};label.append(input,name);toggle.append(label);
   } lane.value=String(Math.min(previous,parts-1));
   const visible=new Set(Array.from({length:parts},(_,i)=>i).filter(i=>!hidden.has(i)));
   const phrase=notes.filter(n=>visible.has(n.lane)&&n.startTick>=view&&n.startTick<view+768);
   const center=phrase.length?Math.round(phrase.map(n=>n.pitch).sort((a,b)=>a-b)[Math.floor(phrase.length/2)]/12)*12:66;
   const low=Math.max(28,Math.min(77,center-12+octave*12));
   cursor=renderPianoGrid(grid,{notes,visible,bpm:s.bpm,firstTick:view,low,high:low+24,selected:chosen,
    onNote:n=>{chosen=n;add=false;say('音符を選択しました。');render();},
    onEmpty:p=>{if(add){run(x=>x.apply({...p,type:'add',lane:Number(lane.value),durationTicks:12}));add=false;render();}}});
   cursor(t);
   $('[data-roll="undo"]').disabled=!h.canUndo;$('[data-roll="redo"]').disabled=!h.canRedo;
   $('[data-roll="prev"]').disabled=view===0;
   $('[data-roll="next"]').disabled=view+768>Math.max(0,...notes.map(n=>n.startTick+n.durationTicks));
   $('[data-roll="add"]').setAttribute('aria-pressed',String(add));
   for(const b of panel.querySelectorAll('[data-roll-edit]'))b.disabled=!chosen;
 }
 panel.addEventListener('toggle',render);
 panel.addEventListener('click',event=>{
   const b=event.target.closest('button[data-roll]');if(!b)return;
   const op=b.dataset.roll;
   if(op==='prev'||op==='next'){view=Math.max(0,view+(op==='next'?768:-768));octave=0;render();return;}
   if(op==='up'||op==='down'){octave=Math.max(-6,Math.min(6,octave+(op==='up'?1:-1)));render();return;}
   if(op==='add'){add=!add;chosen=null;say(add?'追加する位置をタップしてください。':'追加を解除しました。');render();return;}
   if(op==='undo'||op==='redo'){run(x=>x[op]());return;}
   const n=chosen;if(!n)return;
   const cmd={lane:n.lane,index:n.index,type:'move'};
   if(op==='delete')cmd.type='delete';
   if(op==='earlier'||op==='later')cmd.startTick=n.startTick+(op==='earlier'?-12:12);
   if(op==='lower'||op==='higher')cmd.pitch=n.pitch+(op==='lower'?-1:1);
   if(op==='shorter'||op==='longer'){cmd.type='resize';cmd.durationTicks=Math.max(3,n.durationTicks+(op==='shorter'?-12:12));}
   if(op==='delete'||Object.keys(cmd).length>3)run(x=>x.apply(cmd));
 });
 return {render,position(seconds){t=seconds;cursor?.(t);},reset(){h=null;key=null;chosen=null;view=0;octave=0;add=false;hidden.clear();}};
}
