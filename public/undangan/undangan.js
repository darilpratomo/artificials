(function(){
'use strict';
var html=document.documentElement;
html.classList.add('js','locked');

/* ---- performance tier ---- */
var nav=navigator;
var rm=window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
var lite=rm||(nav.hardwareConcurrency&&nav.hardwareConcurrency<=4)||(nav.deviceMemory&&nav.deviceMemory<=3)||(nav.connection&&nav.connection.saveData);
if(lite) html.classList.add('lite');
if(rm) html.classList.add('rm');
var $=function(id){return document.getElementById(id)};

/* ---- guest: ?vip=<code> (VIP link) or ?to=<nama> (regular link) ---- */
function b64urlDecode(s){
  s=s.replace(/-/g,'+').replace(/_/g,'/'); while(s.length%4) s+='=';
  var bin=atob(s), bytes=new Uint8Array(bin.length);
  for(var i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
var q=new URLSearchParams(location.search), guest=null;
try{
  if(q.get('vip')){
    var g=JSON.parse(b64urlDecode(q.get('vip')));
    if(g && g.n) guest={t:String(g.t||'').slice(0,60),n:String(g.n).slice(0,80),no:parseInt(g.no,10)||0,vip:true};
  }
}catch(e){ guest=null; }
if(!guest && q.get('to')) guest={t:'',n:q.get('to').slice(0,80)};
function pad(n){return n<10?'0'+n:''+n}
if(guest){
  $('gName').textContent=guest.n;
  if(guest.t){ $('gTitle').textContent=guest.t; $('gTitle').hidden=false; }
  if(guest.vip){
    html.classList.add('vip');
    document.title='VIP · '+document.title;
    $('pName').textContent=guest.n;
    if(guest.t){ $('pTitle').textContent=guest.t; $('pTitle').hidden=false; }
    $('pNo').textContent='VIP-'+pad(guest.no);
    // decorative barcode, stable per guest
    var seed=guest.no*7919+guest.n.length*131+17, bars='', y=0;
    function rnd(){seed=(seed*16807)%2147483647;return seed/2147483647}
    while(y<70){ var h=1+Math.floor(rnd()*3); if(rnd()<.62) bars+='<rect x="0" y="'+y+'" width="56" height="'+h+'" fill="#1b1206"/>'; y+=h+1; }
    $('pBars').innerHTML=bars;
  }
}

/* ---- regular guests: pick a name from the guest list (tamu.json) before opening ---- */
var listMode=!(guest&&guest.vip), picked=null, onPick=null;
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
if(listMode){
  (function(){
    var sel=$('pickName'), ob=$('openBtn'), msg=$('pickMsg'), list=[];
    $('pick').hidden=false; $('gName').hidden=true; msg.hidden=false; ob.disabled=true;
    function find(n){ n=String(n||'').replace(/\s+/g,' ').trim().toLowerCase(); for(var i=0;i<list.length;i++) if(list[i].n.toLowerCase()===n) return list[i]; return null; }
    function choose(n){
      picked=find(n); ob.disabled=!picked; msg.hidden=!!picked;
      if(picked){ $('gName').textContent=picked.n; try{ localStorage.setItem('oa26-tamu',picked.n); }catch(e){} }
    }
    sel.addEventListener('change',function(){ choose(sel.value); });
    fetch('/undangan/tamu.json',{cache:'no-cache'}).then(function(r){ if(!r.ok) throw 0; return r.json(); }).then(function(l){
      list=l; var o='<option value="">Pilih nama kamu…</option>';
      for(var i=0;i<l.length;i++) o+='<option>'+esc(l[i].n)+'</option>';
      sel.innerHTML=o;
      var saved=''; try{ saved=localStorage.getItem('oa26-tamu')||''; }catch(e){}
      var hit=find(q.get('tamu'))||find(q.get('to'))||find(saved);
      if(hit){ sel.value=hit.n; choose(hit.n); }
    }).catch(function(){ msg.textContent='Daftar nama gagal dimuat. Muat ulang halaman.'; });
  })();
}

/* ---- skyline (decorative, seeded) ---- */
document.querySelectorAll('[data-city]').forEach(function(svg,k){
  var s=11+k, out='';
  function r(){s=(s*16807)%2147483647;return s/2147483647}
  svg.setAttribute('viewBox','0 0 1000 150');
  var x=0;
  while(x<1000){
    var w=40+Math.floor(r()*50), center=Math.abs((x+w/2)-500)<150, h=center?20+r()*25:50+r()*95, top=150-h;
    svg.insertAdjacentHTML('beforeend','<rect x="'+x+'" y="'+top+'" width="'+w+'" height="'+h+'" fill="#1c0733"/><rect x="'+x+'" y="'+top+'" width="'+w+'" height="2" fill="#ff5fb6" opacity=".85"/>');
    var win='';
    for(var wy=top+10; wy<146; wy+=12) for(var wx=x+6; wx<x+w-8; wx+=11)
      if(r()<.38) win+='<rect x="'+wx+'" y="'+wy+'" width="4" height="4" fill="'+(r()<.7?'#ff8fd0':'#ffe08a')+'" opacity="'+(.5+r()*.5).toFixed(2)+'"/>';
    svg.insertAdjacentHTML('beforeend',win);
    x+=w+2;
  }
});

/* ---- characters (inline SVG) ---- */
var SH='<ellipse class="cshadow" cx="60" cy="226" rx="34" ry="6" fill="rgba(0,0,0,.4)"/>';
  var CH={
  disco:'<svg class="char c-disco" viewBox="0 0 120 240" aria-hidden="true">'+SH+'<g class="cbody">'+
    '<g class="legL" style="transform-origin:52px 128px"><path d="M46 126h13l-3 66 7 16H38l7-16z" fill="#fff" stroke="#d8d0ff" stroke-width="1.5"/><rect x="36" y="206" width="28" height="9" rx="4.5" fill="#1a1a1a"/></g>'+
    '<g class="legR" style="transform-origin:68px 128px"><path d="M61 126h13l1 66 7 16H57l5-16z" fill="#fff" stroke="#d8d0ff" stroke-width="1.5"/><rect x="56" y="206" width="28" height="9" rx="4.5" fill="#1a1a1a"/></g>'+
    '<rect x="45" y="119" width="30" height="8" rx="2" fill="#ffe600"/><rect x="56" y="120" width="8" height="6" rx="1" fill="#ff7a00"/>'+
    '<g class="armL"><path d="M45 70 L30 98 L46 113" fill="none" stroke="#b026ff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><circle cx="47" cy="113" r="5.5" fill="#c68642"/></g>'+
    '<path d="M42 68 Q60 58 78 68 L76 122 H44 Z" fill="#b026ff"/>'+
    '<circle cx="50" cy="100" r="2.5" fill="#ffe600"/><circle cx="70" cy="92" r="2.5" fill="#00e5ff"/><circle cx="66" cy="110" r="2.5" fill="#ff2e88"/>'+
    '<rect x="55" y="50" width="10" height="14" fill="#c68642"/>'+
    '<path d="M54 62 L60 84 L66 62 Z" fill="#c68642"/>'+
    '<path d="M53 60 L60 78 L43 70 Z" fill="#fff"/><path d="M67 60 L60 78 L77 70 Z" fill="#fff"/>'+
    '<path d="M55 65 Q60 76 65 65" stroke="#ffd700" stroke-width="2" fill="none"/>'+
    '<g class="armR" style="transform-origin:75px 70px"><line x1="75" y1="70" x2="98" y2="24" stroke="#b026ff" stroke-width="10" stroke-linecap="round"/><circle cx="99" cy="20" r="6" fill="#c68642"/></g>'+
    '<g class="head" style="transform-origin:60px 56px">'+
      '<g fill="#1e0f06"><circle cx="60" cy="30" r="24"/><circle cx="40" cy="22" r="9"/><circle cx="50" cy="11" r="9"/><circle cx="65" cy="9" r="9"/><circle cx="79" cy="18" r="9"/><circle cx="84" cy="32" r="8"/><circle cx="36" cy="35" r="8"/></g>'+
      '<ellipse cx="60" cy="41" rx="13" ry="15" fill="#c68642"/>'+
      '<rect x="47" y="35" width="12" height="7" rx="3" fill="#00e5ff"/><rect x="61" y="35" width="12" height="7" rx="3" fill="#00e5ff"/><line x1="58" y1="38" x2="62" y2="38" stroke="#111" stroke-width="2"/>'+
      '<path d="M54 48 Q60 54 66 48" stroke="#3a1a05" stroke-width="2" fill="none" stroke-linecap="round"/>'+
    '</g></g></svg>',

  aero:'<svg class="char c-aero" viewBox="0 0 120 240" aria-hidden="true">'+SH+'<g class="cbody">'+
    '<g class="legL" style="transform-origin:54px 126px"><line x1="54" y1="126" x2="48" y2="202" stroke="#00e5ff" stroke-width="12" stroke-linecap="round"/>'+
      '<line x1="49.4" y1="176" x2="47.8" y2="200" stroke="#ffe600" stroke-width="15"/><line x1="49.4" y1="176" x2="47.8" y2="200" stroke="#ff2e88" stroke-width="15" stroke-dasharray="3 4"/>'+
      '<ellipse cx="46" cy="208" rx="12" ry="6" fill="#fff"/></g>'+
    '<g class="legR" style="transform-origin:66px 126px"><line x1="66" y1="126" x2="72" y2="202" stroke="#00e5ff" stroke-width="12" stroke-linecap="round"/>'+
      '<line x1="70.6" y1="176" x2="72.2" y2="200" stroke="#ffe600" stroke-width="15"/><line x1="70.6" y1="176" x2="72.2" y2="200" stroke="#ff2e88" stroke-width="15" stroke-dasharray="3 4"/>'+
      '<ellipse cx="74" cy="208" rx="12" ry="6" fill="#fff"/></g>'+
    '<g class="armL" style="transform-origin:46px 70px"><line x1="46" y1="70" x2="24" y2="30" stroke="#ffdbac" stroke-width="9" stroke-linecap="round"/><line x1="28" y1="38" x2="25.5" y2="33" stroke="#39ff14" stroke-width="11"/><circle cx="23" cy="28" r="5.5" fill="#ffdbac"/></g>'+
    '<g class="armR" style="transform-origin:74px 70px"><line x1="74" y1="70" x2="96" y2="30" stroke="#ffdbac" stroke-width="9" stroke-linecap="round"/><line x1="92" y1="38" x2="94.5" y2="33" stroke="#39ff14" stroke-width="11"/><circle cx="97" cy="28" r="5.5" fill="#ffdbac"/></g>'+
    '<path d="M45 68 Q60 60 75 68 L73 116 L64 132 H56 L47 116 Z" fill="#ff2e88"/>'+
    '<path d="M46 94 L74 84 L74 93 L46 103 Z" fill="#ffe600"/><path d="M46 106 L74 96 L74 100 L46 110 Z" fill="#b026ff"/>'+
    '<rect x="55" y="50" width="10" height="13" fill="#ffdbac"/>'+
    '<g class="head" style="transform-origin:60px 56px">'+
      '<g class="pony" style="transform-origin:74px 26px"><path d="M72 22 Q98 14 95 46 Q88 34 76 34 Z" fill="#ffb703"/><circle cx="74" cy="25" r="4.5" fill="#39ff14"/></g>'+
      '<circle cx="60" cy="36" r="19" fill="#ffb703"/>'+
      '<circle cx="60" cy="42" r="13" fill="#ffdbac"/>'+
      '<path d="M46 38 Q50 20 62 22 Q74 22 75 36 Q68 28 60 31 Q52 29 46 38Z" fill="#ffb703"/>'+
      '<path d="M43 33 Q60 24 77 33" stroke="#39ff14" stroke-width="5" fill="none" stroke-linecap="round"/>'+
      '<circle cx="55" cy="42" r="1.7" fill="#222"/><circle cx="65" cy="42" r="1.7" fill="#222"/>'+
      '<circle cx="51" cy="47" r="2.5" fill="#ff8fb8"/><circle cx="69" cy="47" r="2.5" fill="#ff8fb8"/>'+
      '<path d="M55 48 Q60 53 65 48" stroke="#d61f69" stroke-width="2" fill="none" stroke-linecap="round"/>'+
    '</g></g></svg>',

  box:'<svg class="char c-box" viewBox="0 0 120 240" aria-hidden="true">'+SH+'<g class="cbody">'+
    '<g class="legL" style="transform-origin:53px 126px"><line x1="53" y1="126" x2="49" y2="202" stroke="#2f5fd0" stroke-width="13" stroke-linecap="round"/><rect x="37" y="202" width="24" height="10" rx="5" fill="#fff"/><rect x="38" y="199" width="20" height="7" rx="3.5" fill="#ff2e88"/></g>'+
    '<g class="legR" style="transform-origin:67px 126px"><line x1="67" y1="126" x2="72" y2="202" stroke="#2f5fd0" stroke-width="13" stroke-linecap="round"/><rect x="62" y="202" width="24" height="10" rx="5" fill="#fff"/><rect x="64" y="199" width="20" height="7" rx="3.5" fill="#ff2e88"/></g>'+
    '<g class="armL" style="transform-origin:45px 70px"><line x1="45" y1="70" x2="36" y2="118" stroke="#ffe600" stroke-width="10" stroke-linecap="round"/><circle cx="35" cy="121" r="5.5" fill="#f1c27d"/></g>'+
    '<path d="M43 68 Q60 60 77 68 L76 128 H44 Z" fill="#ffe600"/>'+
    '<path d="M44 96 L76 88 L76 104 L44 112 Z" fill="#00e5ff"/><path d="M44 112 L76 104 L76 128 H44 Z" fill="#ff2e88"/>'+
    '<line x1="60" y1="64" x2="60" y2="128" stroke="#333" stroke-width="1.5"/>'+
    '<rect x="55" y="50" width="10" height="13" fill="#f1c27d"/>'+
    '<g class="head" style="transform-origin:60px 56px">'+
      '<path d="M44 34 Q44 18 60 18 Q76 18 76 34 L79 58 Q70 52 70 44 L50 44 Q50 52 41 58 Z" fill="#6b3e1e"/>'+
      '<circle cx="60" cy="40" r="13" fill="#f1c27d"/>'+
      '<path d="M46 36 Q46 20 60 21 Q74 20 74 36 Q70 28 60 29 Q50 28 46 36Z" fill="#6b3e1e"/>'+
      '<rect x="48" y="36" width="11" height="6" rx="3" fill="#ff2e88"/><rect x="61" y="36" width="11" height="6" rx="3" fill="#ff2e88"/><line x1="58" y1="38" x2="62" y2="38" stroke="#111" stroke-width="2"/>'+
      '<ellipse cx="60" cy="48.5" rx="2.6" ry="3" fill="#5a2d0c"/>'+
    '</g>'+
    '<path d="M75 70 L94 76 L94 58" fill="none" stroke="#ffe600" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><circle cx="94" cy="56" r="5.5" fill="#f1c27d"/>'+
    '<g class="boombox"><path d="M82 26 Q96 12 110 26" stroke="#ddd" stroke-width="3" fill="none"/>'+
      '<rect x="74" y="25" width="44" height="28" rx="4" fill="#2b2b2b" stroke="#ff2e88" stroke-width="1.5"/>'+
      '<rect x="89" y="28" width="14" height="7" rx="1" fill="#00e5ff"/>'+
      '<g class="spk fb"><circle cx="84" cy="43" r="7.5" fill="#666"/><circle cx="84" cy="43" r="3.5" fill="#111"/></g>'+
      '<g class="spk fb"><circle cx="108" cy="43" r="7.5" fill="#666"/><circle cx="108" cy="43" r="3.5" fill="#111"/></g>'+
      '<text class="note fb" x="96" y="20" font-size="12" fill="#ffe600">♪</text><text class="note n2 fb" x="110" y="18" font-size="11" fill="#00e5ff">♫</text>'+
    '</g></g></svg>',

  roll:'<svg class="char c-roll" viewBox="0 0 120 240" aria-hidden="true">'+SH+'<g class="cbody">'+
    '<g class="legL" style="transform-origin:53px 136px"><line x1="53" y1="136" x2="50" y2="192" stroke="#8d5524" stroke-width="10" stroke-linecap="round"/>'+
      '<line x1="50.6" y1="174" x2="50" y2="194" stroke="#fff" stroke-width="11"/><line x1="45" y1="178" x2="56" y2="178" stroke="#ff2e88" stroke-width="2.2"/><line x1="45" y1="182" x2="56" y2="182" stroke="#00e5ff" stroke-width="2.2"/>'+
      '<rect x="40" y="192" width="19" height="13" rx="4" fill="#fff"/><rect x="38" y="203" width="26" height="4" rx="2" fill="#ff2e88"/><circle cx="44" cy="211" r="4.2" fill="#ffe600"/><circle cx="58" cy="211" r="4.2" fill="#ffe600"/></g>'+
    '<g class="legR" style="transform-origin:67px 136px"><line x1="67" y1="136" x2="72" y2="192" stroke="#8d5524" stroke-width="10" stroke-linecap="round"/>'+
      '<line x1="70.4" y1="174" x2="72" y2="194" stroke="#fff" stroke-width="11"/><line x1="65" y1="178" x2="76" y2="178" stroke="#ff2e88" stroke-width="2.2"/><line x1="65" y1="182" x2="76" y2="182" stroke="#00e5ff" stroke-width="2.2"/>'+
      '<rect x="62" y="192" width="19" height="13" rx="4" fill="#fff"/><rect x="60" y="203" width="26" height="4" rx="2" fill="#ff2e88"/><circle cx="66" cy="211" r="4.2" fill="#ffe600"/><circle cx="80" cy="211" r="4.2" fill="#ffe600"/></g>'+
    '<path d="M45 118 H75 L77 142 H62 L60 134 L58 142 H43 Z" fill="#b026ff"/>'+
    '<g class="arms" style="transform-origin:60px 70px">'+
      '<path d="M45 70 L26 86 L14 80" fill="none" stroke="#8d5524" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="13" cy="79" r="5" fill="#8d5524"/>'+
      '<path d="M75 70 L94 86 L106 80" fill="none" stroke="#8d5524" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="107" cy="79" r="5" fill="#8d5524"/></g>'+
    '<path d="M44 68 Q60 60 76 68 L75 120 H45 Z" fill="#fff"/>'+
    '<rect x="44.6" y="80" width="30.8" height="6" fill="#00e5ff"/><rect x="44.8" y="94" width="30.4" height="6" fill="#ff2e88"/><rect x="45" y="108" width="30" height="6" fill="#ffe600"/>'+
    '<rect x="55" y="50" width="10" height="13" fill="#8d5524"/>'+
    '<g class="head" style="transform-origin:60px 56px">'+
      '<ellipse cx="62" cy="9" rx="10" ry="10" fill="#222"/><ellipse cx="60" cy="19" rx="6.5" ry="3" fill="#ffe600"/>'+
      '<circle cx="60" cy="37" r="17" fill="#222"/>'+
      '<circle cx="60" cy="42" r="13" fill="#8d5524"/>'+
      '<path d="M47 38 Q49 24 60 25 Q71 24 73 38 Q66 31 60 33 Q54 31 47 38 Z" fill="#222"/>'+
      '<circle cx="46.5" cy="49" r="4" stroke="#ffe600" stroke-width="1.6" fill="none"/><circle cx="73.5" cy="49" r="4" stroke="#ffe600" stroke-width="1.6" fill="none"/>'+
      '<circle cx="55" cy="42" r="1.7" fill="#111"/><circle cx="65" cy="42" r="1.7" fill="#111"/>'+
      '<path d="M55 48 Q60 53 65 48" stroke="#ff2e88" stroke-width="2" fill="none" stroke-linecap="round"/>'+
    '</g></g></svg>'
  };
document.querySelectorAll('[data-char]').forEach(function(el,i){
  el.innerHTML=CH[el.getAttribute('data-char')];
  el.firstChild.style.setProperty('--beat',(0.68+((i*37)%7)/100)+'s');
});
var cols=['#ff3fa4','#2ee6ff','#ffd35a','#9b4dff','#39ff14','#ff7a00'], t='';
for(var ti=0;ti<24;ti++) t+='<i style="--c:'+cols[(ti*5+Math.floor(ti/8))%6]+';--d:-'+((ti*0.37)%1.4).toFixed(2)+'s"></i>';
$('tiles').innerHTML=t;

/* ---- disco ball tiles ---- */
(function(){
  var g=$('ballTiles'); if(!g) return;
  var s=5, pal=['#b9a3ff','#8f74df','#ff9be0','#e6dcff','#7a5fd0','#ffc6ec','#a98cf3','#ffffff'], half='';
  function r(){s=(s*16807)%2147483647;return s/2147483647}
  for(var y=0;y<100;y+=7) for(var x=0;x<49;x+=7) half+='<rect x="'+(x+.6)+'" y="'+(y+.6)+'" width="5.8" height="5.8" fill="'+pal[(r()*pal.length)|0]+'"/>';
  g.innerHTML=half+'<g transform="translate(49 0)">'+half+'</g><g transform="translate(98 0)">'+half+'</g>';
})();

/* ---- countdown ---- */
var target=new Date('2026-12-10T18:30:00+07:00').getTime(), last={}, iv;
function setv(id,v){ v=pad(v); if(last[id]!==v){ $(id).textContent=v; last[id]=v; } }
function tick(){
  var d=target-Date.now();
  if(d<=0){ ['cdD','cdH','cdM','cdS'].forEach(function(id){setv(id,0)}); clearInterval(iv); return; }
  var s=Math.floor(d/1000);
  setv('cdD',Math.floor(s/86400)); setv('cdH',Math.floor(s%86400/3600)); setv('cdM',Math.floor(s%3600/60)); setv('cdS',s%60);
}
tick(); iv=setInterval(tick,1000);

/* ---- music ---- */
var audio=$('bgm'), mBtn=$('musicBtn'), userPaused=false, hiddenPaused=false, fadeT;
function setUI(p){ mBtn.classList.toggle('playing',p); }
audio.addEventListener('play',function(){setUI(true)});
audio.addEventListener('pause',function(){setUI(false)});
function fadeIn(){
  clearInterval(fadeT); var v=0; try{audio.volume=0}catch(e){}
  fadeT=setInterval(function(){ v+=0.05; if(v>=0.85){v=0.85;clearInterval(fadeT)} try{audio.volume=v}catch(e){} },80);
}
function play(fade){ var p=audio.play(); if(fade) fadeIn(); if(p&&p.catch) p.catch(function(){ setUI(false); }); }
mBtn.addEventListener('click',function(){ if(audio.paused){ userPaused=false; play(true); } else { userPaused=true; audio.pause(); } });
document.addEventListener('visibilitychange',function(){
  if(document.hidden){ if(!audio.paused){ hiddenPaused=true; audio.pause(); } }
  else if(hiddenPaused && !userPaused){ hiddenPaused=false; play(true); }
});

/* ---- open invitation ---- */
$('openBtn').addEventListener('click',function(){
  if(listMode&&!picked){ $('pickName').focus(); return; }
  if(listMode&&onPick) onPick(picked);
  play(true);
  var cover=$('cover');
  cover.classList.add('gone');
  html.classList.remove('locked');
  document.body.classList.add('opened');
  window.scrollTo(0,0);
  confetti();
  setTimeout(function(){ cover.style.display='none'; },1100);
});

function confetti(){
  if(rm) return;
  var palette=html.classList.contains('vip')?['#fff1c1','#e9c46a','#b8892b','#ffffff','#ffd35a']:cols;
  var n=lite?16:40, box=document.createElement('div'), s='';
  box.className='confetti';
  for(var i=0;i<n;i++){
    s+='<i style="left:'+(Math.random()*100).toFixed(1)+'%;background:'+palette[i%palette.length]+';animation-delay:'+(Math.random()*.6).toFixed(2)+'s;animation-duration:'+(2.4+Math.random()*1.8).toFixed(2)+'s;--r:'+((Math.random()*800-400)|0)+'deg;--x:'+((Math.random()*90-45)|0)+'px"></i>';
  }
  box.innerHTML=s; document.body.appendChild(box);
  setTimeout(function(){box.remove()},5200);
}

/* ---- entry ticket: QR for the registration desk (worker/undangan.ts on the site) ---- */
(function(){
  if(!$('tiket')) return;
  var API='/api/undangan', isVip=!!(guest&&guest.vip&&guest.no);
  var KEY=isVip?'oa26-vip-'+guest.no:'oa26-tamu-ticket';
  var form=$('tixForm'), box=$('tix'), msg=$('tixMsg'), btn=$('tixBtn'), nameIn=$('tixName');
  var cur=null, timer=0, inView=false;
  function load(){ try{ return JSON.parse(localStorage.getItem(KEY)||'null'); }catch(e){ return null; } }
  function save(t){ try{ localStorage.setItem(KEY,JSON.stringify(t)); }catch(e){} }
  function api(method,path,body){
    return fetch(API+path,{method:method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,cache:'no-store'})
      .then(function(r){ return r.json().catch(function(){return {};}).then(function(j){
        if(!r.ok){ var e=new Error(r.status===400?'Periksa lagi nama (minimal 2 huruf) dan jenis kelamin.':(j.error||'Tiket belum bisa dibuat. Coba lagi sebentar lagi.')); e.status=r.status; throw e; }
        return j; }); });
  }
  function qrSvg(text,color){
    var qr=qrcode(0,'M'); qr.addData(text); qr.make();
    var n=qr.getModuleCount(), d='';
    for(var y=0;y<n;y++) for(var x=0;x<n;x++) if(qr.isDark(y,x)) d+='M'+(x+2)+' '+(y+2)+'h1v1h-1z';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+(n+4)+' '+(n+4)+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="'+d+'" fill="'+color+'"/></svg>';
  }
  function render(t){
    cur=t; save(t);
    var kind=t.vip?'V':t.gender;
    box.className='tix '+kind+(t.checkedIn?' done':'');
    $('tixQr').innerHTML=qrSvg('OA26-'+t.code,kind==='V'?'#3d2a00':kind==='P'?'#5c0834':'#082a5c');
    $('tixCode').textContent=t.code.slice(0,5)+' '+t.code.slice(5);
    $('tixKind').textContent=t.vip?'QR Kehadiran VIP':(t.gender==='P'?'Tiket Wanita':'Tiket Pria');
    $('tixWho').textContent=t.name;
    var num=!t.vip&&t.checkedIn&&t.number;
    $('tixNum').hidden=!num; if(num) $('tixNo').textContent=pad(t.number);
    $('tixHint').textContent=t.checkedIn?(t.vip?'Kehadiran Anda sudah tercatat. Terima kasih telah hadir.':'Kamu sudah check-in. Selamat menikmati malamnya!'):
      (t.vip?'Tunjukkan QR ini kepada penerima tamu saat kedatangan.':'Tunjukkan QR ini di meja registrasi. Simpan tangkapan layar sebagai cadangan.');
    $('tixEdit').hidden=t.vip||t.checkedIn;
    if(!t.vip) $('tixLead').textContent='QR ini khusus untuk '+t.name+'. Tunjukkan di meja registrasi saat datang.';
    form.hidden=true; box.hidden=false;
    schedule();
  }
  function showForm(t){
    form.hidden=false; box.hidden=true; msg.textContent="";
    $('tixCancel').hidden=!t;
    nameIn.value=t?t.name:(guest&&!guest.vip?guest.n:nameIn.value);
    if(t) (form.querySelector('input[value="'+t.gender+'"]')||{}).checked=true;
    $('tixBtn').lastChild.textContent=t?'Simpan perubahan':'Buat QR Tiket';
  }
  // Refresh from the server: on load, when the page comes back, and on event day while the
  // ticket is on screen (so the number appears right after the scan at the door).
  function refresh(){
    if(!cur) return;
    api('GET','/tiket/'+cur.code).then(render).catch(function(e){
      if(e.status===404){ try{ localStorage.removeItem(KEY); }catch(_){} cur=null; if(isVip) vip(); else if(picked) listTicket(picked); }
    });
  }
  function eventTime(){ var n=Date.now(); return n>Date.parse('2026-12-10T12:00:00+07:00')&&n<Date.parse('2026-12-11T04:00:00+07:00'); }
  function schedule(){
    clearTimeout(timer);
    if(!cur||cur.checkedIn||!eventTime()) return;
    timer=setTimeout(function(){ if(inView&&document.visibilityState==='visible') refresh(); schedule(); },6000);
  }
  if('IntersectionObserver' in window) new IntersectionObserver(function(es){ inView=es[0].isIntersecting; }).observe(box); else inView=true;
  document.addEventListener('visibilitychange',function(){ if(document.visibilityState==='visible') refresh(); });

  form.addEventListener('submit',function(ev){
    ev.preventDefault();
    var g=form.querySelector('input[name="g"]:checked'), nm=nameIn.value.replace(/\s+/g,' ').trim();
    if(nm.length<2){ msg.textContent='Tulis nama lengkap dulu.'; nameIn.focus(); return; }
    if(!g){ msg.textContent='Pilih Pria atau Wanita.'; return; }
    msg.textContent=''; btn.disabled=true;
    api('POST','/tiket',{name:nm,gender:g.value,code:cur?cur.code:undefined})
      .then(function(t){ render(t); box.scrollIntoView({behavior:rm?'auto':'smooth',block:'center'}); })
      .catch(function(e){ msg.textContent=e.message; })
      .then(function(){ btn.disabled=false; });
  });
  $('tixEdit').addEventListener('click',function(){
    // Wrong name picked: forget it and go back to the cover to choose again.
    try{ localStorage.removeItem('oa26-tamu'); localStorage.removeItem(KEY); }catch(e){}
    location.href='/undangan/';
  });
  $('tixCancel').addEventListener('click',function(){ if(cur) render(cur); });

  function vip(){
    api('POST','/vip',{no:guest.no,name:guest.n}).then(render).catch(function(){
      $('tixHint').textContent='QR belum bisa dimuat. Muat ulang halaman sebentar lagi.';
    });
  }
  function listTicket(p){
    var saved=load();
    if(saved&&saved.code&&!saved.vip&&saved.name===p.n){ render(saved); refresh(); return; }
    cur=null; form.hidden=true; box.hidden=false; box.className='tix';
    $('tixQr').innerHTML=''; $('tixCode').textContent=''; $('tixKind').textContent='Tiket'; $('tixWho').textContent=p.n;
    $('tixNum').hidden=true; $('tixEdit').hidden=false; $('tixHint').textContent='Memuat QR tiket…';
    api('POST','/tamu',{name:p.n}).then(render).catch(function(e){
      $('tixHint').textContent=(e.status===404?'Nama tidak ada di daftar undangan.':e.message)+' Muat ulang halaman sebentar lagi.';
    });
  }
  var saved=load();
  if(listMode){
    form.hidden=true;
    $('tixTitle').innerHTML='QR <em>tiketmu.</em>';
    $('tixEdit').textContent='Bukan kamu? Ganti nama';
    onPick=listTicket;
  } else if(isVip){
    $('tixTitle').innerHTML='QR <em>kehadiran.</em>';
    $('tixLead').textContent='QR khusus untuk tamu VIP. Tunjukkan kepada penerima tamu saat kedatangan.';
    form.hidden=true;
    if(saved&&saved.code){ render(saved); refresh(); } else vip();
  } else if(saved&&saved.code&&!saved.vip){ render(saved); refresh(); }
  else showForm(null);
})();

/* ---- reveal on scroll + pause off-screen animation ---- */
if('IntersectionObserver' in window){
  var ro=new IntersectionObserver(function(es){
    es.forEach(function(e){ if(e.isIntersecting){ e.target.classList.add('in'); ro.unobserve(e.target); } });
  },{rootMargin:'0px 0px -8% 0px',threshold:.12});
  document.querySelectorAll('.rv').forEach(function(el){ro.observe(el)});
  var po=new IntersectionObserver(function(es){
    es.forEach(function(e){ e.target.classList.toggle('off',!e.isIntersecting); });
  },{rootMargin:'80px 0px'});
  document.querySelectorAll('main > section, .foot').forEach(function(el){po.observe(el)});
} else {
  document.querySelectorAll('.rv').forEach(function(el){el.classList.add('in')});
}

})();
