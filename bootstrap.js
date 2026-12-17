
(function(){
 var input=document.getElementById('files'), status=document.getElementById('status'), retry=document.getElementById('retry-app');
 var boot=window.__erinnBootstrap={ready:false,files:null};
 retry.addEventListener('click',()=>location.reload());
 boot.fail=function(){if(!boot.ready){status.textContent='アプリを読み込めませんでした。通信を確認し、再読み込みしてください。';retry.hidden=false;}};
 input.addEventListener('change',function(){
  if(boot.ready)return;
  var selected=Array.prototype.slice.call(input.files||[]);
  if(!selected.length)return;
  boot.files=selected;input.value='';
  status.textContent='音源を受け付けました。アプリの準備が終わり次第、採譜を始めます…';
 });
 window.addEventListener('error',function(event){if(!boot.ready&&(!event.target.src || event.target.id==='app-script'))boot.fail()},true);
 setTimeout(function(){if(!boot.ready){status.textContent='アプリの準備に時間がかかっています。通信を確認してお待ちください。';retry.hidden=false;}},15000);
})();
