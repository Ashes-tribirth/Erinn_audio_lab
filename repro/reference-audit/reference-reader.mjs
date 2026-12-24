// Read existing Mabinogi scores, including numeric notes and dotted default length.
// No note generation. For a one-tempo score, use the melody's first tempo for omitted part tempos.
export function readReferenceMML(text){
 const cleaned=text.trim()
 if(!/^MML@/i.test(cleaned)||!cleaned.endsWith(';'))throw Error('Expected MML@...,;')
 const parts=cleaned.slice(4,-1).split(',')
 if(parts.length>6)throw Error('Maximum six parts')
 const first=parts[0].match(/^\s*T(\d+)/i), initial=first?Number(first[1]):120
 return parts.map(part=>parsePart(part,initial))
}
export function parsePart(part,initial=120){
 const s=part.toUpperCase().replace(/\s/g,'')
 let at=0,tempo=initial,oct=4,len=4,defaultDotted=false,vol=15,time=0,tie=false,rests=0,numeric=0
 const notes=[],re=/([TOLV])(\d+)(\.?)|([<>])|(&)|(N)(\d+)(\.?)|([A-GR])([+#-]?)(\d*)(\.?)/y
 while(at<s.length){
   re.lastIndex=at
   const m=re.exec(s);if(!m)throw Error('Unsupported MML token at '+at)
   at=re.lastIndex
   if(m[1]){
     const value=Number(m[2])
     if(m[3]&&m[1]!=='L')throw Error('Invalid dotted command')
     if(m[1]==='T'){if(value<32||value>255)throw Error('Invalid tempo');tempo=value}
     else if(m[1]==='O')oct=value
     else if(m[1]==='L'){if(!value)throw Error('Invalid note length');len=value;defaultDotted=!!m[3]}
     else if(m[1]==='V'){if(value<0||value>15)throw Error('Invalid volume');vol=value}
     continue
   }
   if(m[4]){oct+=m[4]==='>'?1:-1;continue}
   if(m[5]){if(tie||!notes.length)throw Error('Invalid tie');tie=true;continue}
   const isNumeric=!!m[6],isRest=m[9]==='R'
   const length=isNumeric?len:Number(m[11])||len
   const dotted=isNumeric?(!!m[8]||defaultDotted):(!!m[12]||(!m[11]&&defaultDotted))
   const duration=240/tempo/length*(dotted?1.5:1)
   if(!(duration>0&&Number.isFinite(duration)))throw Error('Invalid duration')
   if(isNumeric)numeric++
   if(isRest){if(tie)throw Error('Tie to rest');rests++}
   else{
     const pitch=isNumeric?Number(m[7])+12:(oct+1)*12+({C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[9]])+(m[10]==='-'?-1:m[10]?1:0)
     if(tie){const prev=notes.at(-1);if(prev.pitch!==pitch||Math.abs(prev.start+prev.duration-time)>1e-7)throw Error('Mismatched tie');prev.duration+=duration}
     else notes.push({pitch,start:time,duration,velocity:vol/15})
   }
   time+=duration;tie=false
 }
 if(tie)throw Error('Unfinished tie')
 return {notes,rests,numeric,duration:time,chars:s.length,initialTempo:initial}
}
