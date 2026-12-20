const NS='http://www.w3.org/2000/svg';
const colors=['#c3fa4e','#7cd4ff','#ffa885','#e3b5ff','#ffdb77','#fca4cb'];
const names=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const pitchName=p=>names[p%12]+(Math.floor(p/12)-1);
export function renderPianoGrid(host,{notes,visible,firstTick=0,ticks=768,bpm=120,low=48,high=84,selected,onNote,onEmpty}){
 const width=760, label=45,row=20,head=24,height=head+(high-low+1)*row;
 const unit=(width-label)/ticks;
 const el=(name,attrs={})=>{const n=document.createElementNS(NS,name);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
 const canvas=el('svg',{viewBox:`0 0 ${width} ${height}`,height,width,role:'group','aria-label':'ピアノロール'});
 const put=(tag,attr,text)=>{const n=el(tag,attr);if(text!=null)n.textContent=text;canvas.append(n);return n;};
 for(let p=low;p<=high;p++){
   const y=head+(high-p)*row, black=names[p%12].length>1;
   put('rect',{x:0,y,width,height:row,fill:black?'#181d24':'#222a34'});
   put('text',{x:5,y:y+15,fill:'#eef3f6','font-size':12,'pointer-events':'none'},pitchName(p));
 }
 for(let i=0;i<=ticks;i+=12){
   const x=label+i*unit, strong=(firstTick+i)%192===0;
   put('line',{x1:x,x2:x,y1:head,y2:height,stroke:strong?'#91a5b7':'#526273','stroke-opacity':strong?.85:(i%48===0?.65:.32)});
   if(strong)put('text',{x:x+3,y:17,fill:'#eef3f6','font-size':12},`${Math.floor((firstTick+i)/192)+1}小節`);
 }
 const xFor=t=>label+(t-firstTick)*unit;
 canvas.addEventListener('click',e=>{
   const rect=canvas.getBoundingClientRect(),x=(e.clientX-rect.left)*width/rect.width,y=(e.clientY-rect.top)*height/rect.height;
   if(x<label||x>=width||y<head||y>=height)return;
   onEmpty?.({startTick:firstTick+Math.floor((x-label)/unit/12)*12,pitch:high-Math.floor((y-head)/row)});
 });
 for(const n of notes){
   if(!visible.has(n.lane)||n.pitch<low||n.pitch>high||n.startTick>=firstTick+ticks||n.startTick+n.durationTicks<=firstTick)continue;
   const x=Math.max(label,xFor(n.startTick)),right=Math.min(width,xFor(n.startTick+n.durationTicks)),y=head+(high-n.pitch)*row+2;
   const isSelected=selected?.lane===n.lane&&selected?.index===n.index;
   const bar=put('rect',{x,y,width:Math.min(width-x,Math.max(4,right-x)),height:row-4,rx:3,tabindex:0,role:'button',fill:colors[n.lane%colors.length],stroke:isSelected?'#fff':'#202830','stroke-width':isSelected?3:1,'aria-pressed':String(isSelected),'aria-label':`パート ${n.lane+1} ${pitchName(n.pitch)} ${(n.startTick/bpm*60/48).toFixed(2)} 秒`});
   bar.addEventListener('click',e=>{e.stopPropagation();onNote(n);});
   bar.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onNote(n);}});
 }
 const cursor=put('line',{x1:label,x2:label,y1:head,y2:height,stroke:'#ff6f6b','stroke-width':2,visibility:'hidden','pointer-events':'none'});
 host.replaceChildren(canvas);
 return seconds=>{
  const x=xFor(seconds*bpm*48/60);const inView=Number.isFinite(x)&&x>=label&&x<=width;
  cursor.setAttribute('visibility',inView?'visible':'hidden');
  if(inView){cursor.setAttribute('x1',x);cursor.setAttribute('x2',x);}
 };
}
