export function remainingText(loaded,total,elapsedSeconds){
 if(!(total>0)||!(loaded>0)||elapsedSeconds<1||loaded>=total)return '残り時間を計算中';
 const seconds=(total-loaded)*elapsedSeconds/loaded;
 if(!Number.isFinite(seconds)||seconds<0)return '残り時間を計算中';
 if(seconds<60)return `残り約${Math.max(1,Math.ceil(seconds/5)*5)}秒`;
 if(seconds<3600)return `残り約${Math.ceil(seconds/60)}分`;
 return `残り約${Math.ceil(seconds/3600)}時間`;
}
