// Browser port of the offline experimental ridge at 5467d61.
const N=4096, W=2048, K=61, S=62;
const hann=Float64Array.from({length:W},(_,i)=>(1-Math.cos(2*Math.PI*i/(W-1)))/2);
const reverse=Uint16Array.from({length:N},(_,i)=>{let r=0;for(let j=0;j<12;j++){r=r*2+(i&1);i>>=1}return r});
const cosine=Float64Array.from({length:N/2},(_,i)=>Math.cos(-2*Math.PI*i/N));
const sine=Float64Array.from({length:N/2},(_,i)=>Math.sin(-2*Math.PI*i/N));
const reflect=i=>i<0?-1-i:i>1023?2047-i:i;
const round=x=>{const i=Math.floor(x),d=x-i;return d===.5?i+(i%2):Math.round(x)};
export function ridgePath(x,rate=22050){
 const hop=Math.round(rate*.02), frames=Math.floor(x.length/hop)+1, sal=new Float32Array(frames*K), winners=[];
 const re=new Float64Array(N),im=new Float64Array(N),amp=new Float64Array(1024),peaks=new Float64Array(1024);
 const bins=Array.from({length:K},(_,i)=>Array.from({length:6},(_,j)=>round(440*2**((i+36-69)/12)*(j+1)*N/rate)));
 const weight=Array.from({length:6},(_,j)=>(j+1)**-.65);
 for(let t=0;t<frames;t++){
  re.fill(0);im.fill(0);const start=t*hop-W/2;
  for(let i=0;i<W;i++){const j=start+i;if(j>=0&&j<x.length)re[reverse[i]]=x[j]*hann[i]}
  for(let n=2;n<=N;n*=2){const half=n/2,step=N/n;
   for(let i=0;i<N;i+=n)for(let j=0;j<half;j++){const a=i+j,b=a+half,c=cosine[j*step],s=sine[j*step],r=re[b]*c-im[b]*s,v=re[b]*s+im[b]*c;
    re[b]=re[a]-r;im[b]=im[a]-v;re[a]+=r;im[a]+=v;
   }
  }
  for(let i=0;i<1024;i++)amp[i]=Math.hypot(re[i],im[i]);
  let bg=0;
  for(let i=-8;i<=8;i++)bg+=amp[reflect(i)];
  for(let i=0;i<1024;i++){
   peaks[i]=Math.max(0,Math.max(amp[i],amp[reflect(i-1)],amp[reflect(i+1)])-bg/17);
   bg+=amp[reflect(i+9)]-amp[reflect(i-8)];
  }
  let best=0,win=0;
  for(let i=0;i<K;i++){
   const at=bins[i];let v=0;
   for(let h=0;h<6;h++)if(at[h]<1024)v+=peaks[at[h]]**.6*weight[h];
   v*=at[0]<1024?peaks[at[0]]**.25:0;
   sal[t*K+i]=v;if(v>best){best=v;win=i+36}
  }
  for(let i=0;i<K;i++)sal[t*K+i]/=1e-8+best;
  if(best/(1e-8+best)>.1)winners.push(win);
 }
 const path=new Uint8Array(frames);
 if(winners.length<20)return path;
 winners.sort((a,b)=>a-b);
 const pct=q=>{const at=(winners.length-1)*q,i=Math.floor(at);return winners[i]+(winners[Math.ceil(at)]-winners[i])*(at-i)};
 let a=pct(.2),b=pct(.8);
 for(let i=0;i<8;i++){
  let l=0,h=0,n=0;for(const p of winners)if(p<=(a+b)/2){l+=p;n++}else h+=p;
  if(!n||n===winners.length)break;a=l/n;b=h/(winners.length-n);
 }
 const split=b-a>=14?(a+b)/2:35,cost=Float64Array.from({length:S*S},(_,i)=>{const x=Math.floor(i/S),y=i%S;return x===y?0:x===K||y===K?.5:Math.min(1.8,.35+.14*Math.abs(x-y))});
 const parents=new Uint8Array(frames*S);
 let prev=new Float64Array(S),next=new Float64Array(S);
 for(let t=0;t<frames;t++){
  for(let j=0;j<S;j++){
   let best=-Infinity,at=0;for(let i=0;i<S;i++){const q=prev[i]-cost[j*S+i];if(q>best){best=q;at=i}}
   parents[t*S+j]=at;next[j]=best+(j===K?0:(j+36<split?0:sal[t*K+j])-.36);
  }
  [prev,next]=[next,prev];
 }
 let at=0;for(let i=1;i<S;i++)if(prev[i]>prev[at])at=i;
 for(let t=frames-1;t>=0;t--){path[t]=at<K?at+36:0;at=parents[t*S+at]}
 return path;
}
export function pickRidge(notes,path){
 const lead=[],back=[];
 for(const n of notes){
  const a=Math.max(0,round(n.start*50)),b=Math.min(path.length,round((n.start+Math.min(.24,n.duration))*50));
  let exact=0;const distances=[];
  for(let i=a;i<b;i++){if(path[i]===n.pitch)exact++;distances.push(Math.abs(path[i]-n.pitch))}
  distances.sort((a,b)=>a-b);
  const len=distances.length,med=len?(distances[Math.floor((len-1)/2)]+distances[Math.floor(len/2)])/2:Infinity;
  (exact>=2||med<=2&&n.duration>=.08?lead:back).push(n);
 }
 return {lead,back};
}
