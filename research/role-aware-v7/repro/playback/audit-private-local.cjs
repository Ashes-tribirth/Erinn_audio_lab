// Local structural validation only; no audio, MIDI, or score output. Usage: node audit-mml.cjs existing.mml path/to/checkout
const fs=require("node:fs"),path=require("node:path"); const root=process.argv[3]||".";const sources=Object.fromEntries(["arrange.js","pitch-range.js","quantize.js","dynamics.js","piano-roll-engine.js","preview.js"].map(f=>[f,fs.readFileSync(path.join(root,f),"utf8")]));
const uri=s=> 'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const load=n=>uri(sources[n].replace(/from '\.\/([^']+)'/g,(_,p)=>"from '"+load(p)+"'"));
(async()=>{
const {parseMML,splitScore}=await import(load('arrange.js'));
const {parseRollVoices}=await import(load('piano-roll-engine.js'));
const read=(f)=>{const t=fs.readFileSync(f,'utf8').trim();if(/^MML@/i.test(t)&&t.endsWith(';'))return t.slice(4,-1).split(',');if(t.startsWith('[')){const rows=JSON.parse(t);return rows.map(v=>typeof v==='string'?v:v.mml)}return [t];};
const mmls=read(process.argv[2]); const pitches={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
function scan(s){
 const str=s.toUpperCase().replace(/\s/g,''); const events=[]; let o=4,l=4,b=120,v=15,t=0,tie=false,pos=0,rests=0,restSeconds=0,invalid=0,commands=0;
 const bpmSeq=[];
 const re=/([TOLV])(\d+)|([<>])|(&)|([A-GR])([+#-]?)(\d*)(\.?)/y;
 while(pos<str.length){ re.lastIndex=pos; const m=re.exec(str); if(!m)throw Error('unsupported token at '+pos);pos=re.lastIndex;
 if(m[1]){const val=Number(m[2]);commands++;switch(m[1]){case'T': if(val<32||val>255)invalid++;b=val;bpmSeq.push(b);break;case'O':o=val;break;case'L':l=val;if(!val)invalid++;break;case'V':v=val;if(v<0||v>15)invalid++;break;}}
 else if(m[3])o+=m[3]==='>'?1:-1;else if(m[4]){if(tie||!events.length)invalid++;tie=true;}
 else {const n=m[5],denom=Number(m[7])||l,d=240/b/denom*(m[8]?1.5:1);if(!(d>0)||!Number.isFinite(d))invalid++;
 if(n==='R'){if(tie||m[6])invalid++;rests++;restSeconds+=d;}
 else {const p=(o+1)*12+pitches[n]+(m[6]==='-'?-1:m[6]?1:0),last=events.at(-1);
 if(tie){if(!last||last.pitch!==p||Math.abs(last.end-t)>1e-7){invalid++;events.push({pitch:p,start:t,end:t+d,v});}else last.end+=d;}
 else events.push({pitch:p,start:t,end:t+d,v});}
 t+=d;tie=false;}}
 if(tie)invalid++;
 return {events,rests,restSeconds,total:t,invalid,bpmSeq,commands};
}
const eq=(a,b)=>Math.abs(a-b)<1e-7;
const voices=mmls.map((mml,index)=>({mml,reference:mml,index}));
const results=voices.map(({mml,index})=>{const s=scan(mml), p=parseMML(mml);
 const match=s.events.length===p.length&&s.events.every((e,j)=>p[j].pitch===e.pitch&&eq(p[j].start,e.start)&&eq(p[j].start+p[j].duration,e.end));
 return{part:index+1,chars:mml.length,events:p.length,rests:s.rests,restSeconds:+s.restSeconds.toFixed(3),start:p.length?+p[0].start.toFixed(3):null,end:p.length?+(p.at(-1).start+p.at(-1).duration).toFixed(3):null,withTrailingRests:+s.total.toFixed(3),outsideRange:p.filter(n=>n.pitch<28||n.pitch>101).length,invalid:s.invalid,tempoChanges:s.bpmSeq,independentMatch:match};
});
const bpms=[...new Set(results.flatMap(x=>x.tempoChanges))];let rollCheck=null;
if(bpms.length===1){const bpm=bpms[0];const pr=parseRollVoices(voices,bpm);const source=voices.flatMap((v,lane)=>parseMML(v.mml).map(n=>({...n,lane})));const scale=48*bpm/60;
rollCheck={notes:pr.length,sourceNotes:source.length,countMatch:pr.length===source.length,timingMismatch:pr.filter((n,i)=>!eq(n.startTick,source[i].start*scale)||!eq(n.durationTicks,source[i].duration*scale)).length,pitchMismatch:pr.filter((n,i)=>n.lane!==source[i].lane||n.pitch!==source[i].pitch).length};}
let splitAudit=null; if(bpms.length===1){const bpm=bpms[0],scale=48*bpm/60; const source=voices.map(v=>parseMML(v.mml)); const canon=n=>[Math.round(n.start*scale),Math.round((n.start+n.duration)*scale),n.pitch,Math.round(n.velocity*15)];
function compareSplit(limit){try{const pages=splitScore(voices,bpm,limit); const reconstructed=source.map(()=>[]);let invalid=0,chars=0;for(let i=0;i<pages.length;i++){const page=pages[i];if((i===0&&page.start!==0)||(i&&page.start!==pages[i-1].end))invalid++;for(const v of page.voices){chars=Math.max(chars,v.mml.length);for(const n of parseMML(v.mml)){const a=canon(n);a[0]+=page.start;a[1]+=page.start;reconstructed[v.index].push(a);if(a[0]<page.start||a[1]>page.end)invalid++}}}
const grid=(events)=>{const m=new Map();for(const [a,b,p,v] of events)for(let t=a;t<b;t++)m.set(t,p+":"+v);return m;};let diff=0,extraAttacks=0;
for(let i=0;i<source.length;i++){const a=grid(source[i].map(canon)),b=grid(reconstructed[i]);for(const t of new Set([...a.keys(),...b.keys()]))if(a.get(t)!==b.get(t))diff++;extraAttacks+=reconstructed[i].length-source[i].length;}return{limit,pages:pages.length,cuts:pages.map(p=>p.cuts),maxChars:chars,invalid,tickCoverageMismatch:diff,extraAttacks};}catch(e){return{limit,error:e.message}}}
splitAudit=[compareSplit(2400),compareSplit(500)];}
const events=voices.flatMap((v,index)=>parseMML(v.mml).map(n=>({...n,voiceKey:'0:'+index}))).filter(n=>n.velocity>0);
const snap=t=>Math.round(t*1e9)/1e9;
const bounds=events.flatMap(n=>[{time:snap(n.start),on:1},{time:snap(n.start+n.duration),on:-1}]).sort((a,b)=>a.time-b.time||a.on-b.on);let active=0,peak=0; for(const n of bounds){active+=n.on;peak=Math.max(peak,active);}
const sameLaneOverlap=voices.map(v=>{let prev=null,near=0,material=0,maxLead=0;for(const n of parseMML(v.mml)){if(prev){const gap=n.start-(prev.start+prev.duration);if(gap<0){if(gap> -1e-9)near++;else material++;maxLead=Math.max(maxLead,-gap)}}prev=n}return{near,material,maxLead}});
let clock=0,scheduled=[],timers=[],lastStatus=''; const controls=new Map();
globalThis.document={getElementById(id){if(!controls.has(id))controls.set(id,{setAttribute(){}});return controls.get(id);}};
globalThis.window={AudioContext:class{get currentTime(){return clock}state='running';audioWorklet={addModule:async()=>{}};destination={};resume=async()=>{}}};
globalThis.fetch=async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(0)});
globalThis.setTimeout=(fn,ms)=>{timers.push({fn,time:clock+ms/1000,cleared:false});return timers.at(-1)};globalThis.clearTimeout=(timer)=>{if(timer)timer.cleared=true};
globalThis.stub=class {midiChannels=Array.from({length:6},()=>({setDrums(){}}));soundBankManager={addSoundBank:async()=>{}};isReady=Promise.resolve();connect(){};programChange(){};stopAll(){};destroy(){};noteOn(c,p,v,opt){scheduled.push({c,p,on:1,time:opt.time,v})}; noteOff(c,p,opt){scheduled.push({c,p,on:0,time:opt.time})}};
const preview=sources['preview.js'].replace(/^import .*$/gm,'').replace('const programs=',"const WorkletSynthesizer=globalThis.stub; const loadPreview=async fn=>({synth:await fn({aborted:false}),usingFallback:false}); const programs=");
const {createPreview}=await import(uri(preview));
const p=createPreview({status:s=>{lastStatus=s},voiceInstruments:new Map(),pauseOriginal(){},onPosition(){}});
await p.play(events);
for(let i=0;timers.length&&i<100000;i++){timers.sort((a,b)=>a.time-b.time);const t=timers.shift();if(t.cleared)continue;clock=t.time;t.fn();}
const norm=e=>[e.c,e.p,e.on,Math.round(e.time*1e6),e.on?e.v:0].join(':');
const expected=events.flatMap(n=>{const c=+n.voiceKey.split(':')[1],p=n.pitch;return [{c,p,on:1,time:n.start+.2,v:Math.max(1,Math.min(127,Math.round(n.velocity*127)))},{c,p,on:0,time:n.start+n.duration+.2,v:0}];}).map(norm).sort();
const actual=scheduled.map(norm).sort();
if(process.env.PRIVATE_SCHEDULE)fs.writeFileSync(process.env.PRIVATE_SCHEDULE,JSON.stringify(scheduled));
const unmatched=(a,b)=>{const counts=new Map();for(const x of b)counts.set(x,(counts.get(x)||0)+1);const out={on:0,off:0};for(const x of a){const c=counts.get(x)||0;if(c)counts.set(x,c-1);else out[x.split(':')[2]==='1'?'on':'off']++}return out}; 
let positiveGap=0,samePitchGap=0,minGap=Infinity;for(const v of voices){let prev;for(const n of parseMML(v.mml)){if(prev){const gap=n.start-(prev.start+prev.duration);if(gap>1e-7&&gap<=.25){positiveGap++;minGap=Math.min(minGap,gap);if(prev.pitch===n.pitch)samePitchGap++;}}prev=n}}
const nearGapAudit={positiveGap,samePitchGap,minGap:Number.isFinite(minGap)?minGap:null};
console.log(JSON.stringify({partCount:mmls.length,maxChars:Math.max(...mmls.map(x=>x.length)),parts:results,peakSimultaneous:peak,nearGapAudit,sameLaneOverlap,splitAudit,rollCheck,preview:{expected:expected.length,scheduled:actual.length,omitted:unmatched(expected,actual),unexpected:unmatched(actual,expected),match:expected.length===actual.length&&expected.every((v,i)=>v===actual[i]),lastStatus}},null,2))
})().catch(e=>{console.error('Audit failed:',e.message.slice(0,150));process.exitCode=1});
