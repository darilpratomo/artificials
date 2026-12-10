/* Meja registrasi: scan QR tiket, beri nomor, daftar tamu & pasangan. API: worker/undangan.ts */
(function(){
'use strict';
var API='/api/undangan/admin', LS='oa26-panitia-key';
var $=function(id){return document.getElementById(id)};
var key=sessionStorage.getItem(LS)||localStorage.getItem(LS)||'';
var guests=[], invited=[], filter='all', pollT=0;
// Daftar undangan tetap (sama dengan dropdown di undangan): nama yang belum membuka undangan tetap tampil.
fetch('/undangan/tamu.json',{cache:'no-cache'}).then(function(r){return r.ok?r.json():[]}).then(function(l){ invited=l||[]; if(key) draw(); }).catch(function(){});

function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function pad(n){return n<10?'0'+n:''+n}
function toast(t){var el=$('toast');el.textContent=t;el.classList.add('on');clearTimeout(el._t);el._t=setTimeout(function(){el.classList.remove('on')},2600)}

function api(method,path,body){
  return fetch(API+path,{method:method,cache:'no-store',headers:Object.assign({Authorization:'Bearer '+key},body?{'Content-Type':'application/json'}:{}),body:body?JSON.stringify(body):undefined})
    .then(function(r){return r.json().catch(function(){return {}}).then(function(j){
      if(r.status===401){ logout(); throw new Error('Kunci panitia salah.'); }
      if(!r.ok){ var e=new Error(r.status===400?'Kode tiket tidak dikenali.':(j.error||'Gagal, coba lagi.')); e.status=r.status; throw e; }
      return j; })});
}

/* ---------- login ---------- */
$('loginForm').addEventListener('submit',function(e){
  e.preventDefault(); key=$('key').value.trim(); $('loginMsg').textContent='Memeriksa…';
  load().then(function(){
    if($('remember').checked) localStorage.setItem(LS,key); else sessionStorage.setItem(LS,key);
    $('loginMsg').textContent=''; show();
  }).catch(function(err){ $('loginMsg').textContent=err.message; });
});
function show(){ $('login').hidden=true; $('app').hidden=false; poll(); }
function logout(){ key=''; localStorage.removeItem(LS); sessionStorage.removeItem(LS); stopCam(); $('app').hidden=true; $('login').hidden=false; }
$('logout').addEventListener('click',logout);

/* ---------- data ---------- */
function load(){ return api('GET','').then(function(j){ guests=j.guests||[]; draw(); }); }
function poll(){ clearTimeout(pollT); pollT=setTimeout(function(){ (document.visibilityState==='visible'&&key?load():Promise.resolve()).catch(function(){}).then(poll); },5000); }
document.addEventListener('visibilitychange',function(){ if(document.visibilityState==='visible'&&key) load().catch(function(){}); });

function kind(g){ return g.vip_no!=null?'V':g.gender; }
function low(s){ return String(s).replace(/\s+/g,' ').trim().toLowerCase(); }
/** Tamu dari server + nama undangan yang belum punya tiket (aturan cocok sama dengan worker/undangan.ts). */
function everyone(){
  var out=guests.slice();
  invited.forEach(function(t){
    var n=low(t.n), hit=guests.some(function(g){ var m=low(g.name); return g.vip_no==null&&g.gender===t.g&&(m===n||m.indexOf(n+' ')===0); });
    if(!hit) out.push({id:'tamu-'+n,virtual:true,code:'',name:t.n,gender:t.g,vip_no:null,number:null,registered_at:'',checked_in_at:null});
  });
  return out;
}
function draw(){
  var c={L:0,P:0,Li:0,Pi:0,V:0,Vi:0}, byNo={};
  everyone().forEach(function(g){
    var k=kind(g); c[k]++; if(g.checked_in_at) c[k+'i']++;
    if(g.number!=null&&g.gender){ (byNo[g.number]=byNo[g.number]||{})[g.gender]=g; }
  });
  var nums=Object.keys(byNo).map(Number).sort(function(a,b){return a-b}), pairs=0;
  nums.forEach(function(n){ if(byNo[n].L&&byNo[n].P) pairs++; });
  $('stL').textContent=c.Li+'/'+c.L; $('stP').textContent=c.Pi+'/'+c.P; $('stV').textContent=c.Vi+'/'+c.V; $('stPair').textContent=pairs;
  // pairs table
  $('pairs').innerHTML=nums.length?nums.map(function(n){var p=byNo[n];return '<tr><td class="k">'+pad(n)+'</td>'+cell(p.L)+cell(p.P)+'</tr>'}).join(''):'<tr><td colspan="3" class="mt">Belum ada tamu yang check-in.</td></tr>';
  drawList(); drawRecent();
}
function drawRecent(){
  var done=guests.filter(function(g){return g.checked_in_at}).sort(function(a,b){return a.checked_in_at<b.checked_in_at?1:-1});
  $('recentN').textContent=done.length;
  $('recent').innerHTML=done.length?done.map(function(g){ var k=kind(g); return '<div class="r"><span class="d '+k+'"></span><span class="n">'+esc(g.name)+'</span><span class="t">'+time(g.checked_in_at)+'</span></div>'; }).join(''):'<div class="hint">Belum ada yang di-scan.</div>';
}
function cell(g){ return g?'<td>'+esc(g.name)+'</td>':'<td class="mt">menunggu</td>'; }
function time(s){ var d=new Date(s); return pad(d.getHours())+'.'+pad(d.getMinutes()); }
function drawList(){
  var q=$('q').value.trim().toLowerCase();
  var rows=everyone().filter(function(g){
    var k=kind(g);
    if(filter==='wait'&&g.checked_in_at) return false;
    if(filter==='in'&&!g.checked_in_at) return false;
    if(/^[LPV]$/.test(filter)&&k!==filter) return false;
    return !q||g.name.toLowerCase().indexOf(q)>=0||g.code.toLowerCase().indexOf(q.replace(/\s/g,''))>=0;
  }).sort(function(a,b){ return a.name.localeCompare(b.name,'id'); });
  $('list').innerHTML=rows.length?rows.map(function(g){
    var k=kind(g), lab=k==='V'?'VIP':k==='L'?'PR':'WN';
    var st=g.checked_in_at?'<span class="s ok">Hadir '+time(g.checked_in_at)+'</span>':g.virtual?'<span class="s">Belum buka undangan</span>':'<span class="s">Belum hadir · '+g.code+'</span>';
    var act=g.virtual?'<button class="btn sm" data-tamu="'+esc(g.name)+'">Check-in</button>':g.checked_in_at
      ?(g.number!=null?'<span class="no">'+pad(g.number)+'</span>':'')+'<button class="btn ghost sm" data-undo="'+g.id+'">Batal</button>'
      :'<button class="btn sm" data-in="'+g.code+'">Check-in</button><button class="btn red sm" data-del="'+g.id+'" aria-label="Hapus">✕</button>';
    return '<div class="g"><span class="b '+k+'">'+lab+'</span><div><div class="n">'+esc(g.name)+(g.vip_no!=null?' <span class="s">VIP-'+pad(g.vip_no)+'</span>':'')+'</div>'+st+'</div><div class="a">'+act+'</div></div>';
  }).join(''):'<div class="empty">Tidak ada tamu.</div>';
}
$('q').addEventListener('input',drawList);
$('chips').addEventListener('click',function(e){
  var b=e.target.closest('button'); if(!b) return; filter=b.dataset.f;
  this.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-pressed',x===b)}); drawList();
});
$('list').addEventListener('click',function(e){
  var b=e.target.closest('button'); if(!b) return;
  if(b.dataset.in) checkIn(b.dataset.in,true);
  else if(b.dataset.tamu) api('POST','/tamu',{name:b.dataset.tamu}).then(function(r){ result(r); toast(r.guest.name+(r.guest.number!=null?' · No. '+pad(r.guest.number):' · hadir')); return load(); }).catch(function(err){ toast(err.message); });
  else if(b.dataset.undo){ if(confirm('Batalkan check-in tamu ini? Nomornya akan dilepas.')) api('POST','/undo',{id:b.dataset.undo}).then(load).then(function(){toast('Check-in dibatalkan')}).catch(function(err){toast(err.message)}); }
  else if(b.dataset.del){ if(confirm('Hapus tamu ini dari daftar? (misalnya pendaftaran ganda)')) api('DELETE','/'+b.dataset.del).then(load).then(function(){toast('Tamu dihapus')}).catch(function(err){toast(err.message)}); }
});

/* ---------- tabs ---------- */
document.querySelector('.tabs').addEventListener('click',function(e){
  var b=e.target.closest('button'); if(!b) return;
  this.querySelectorAll('button').forEach(function(x){ var on=x===b; x.setAttribute('aria-selected',on); $('tab-'+x.dataset.tab).hidden=!on; });
  if(b.dataset.tab!=='scan') stopCam();
});

/* ---------- check-in + result ---------- */
var ac=null;
function beep(ok){
  try{ ac=ac||new (window.AudioContext||window.webkitAudioContext)(); var o=ac.createOscillator(), g=ac.createGain();
    o.type='sine'; o.frequency.value=ok?880:220; g.gain.setValueAtTime(.0001,ac.currentTime); g.gain.exponentialRampToValueAtTime(.3,ac.currentTime+.01); g.gain.exponentialRampToValueAtTime(.0001,ac.currentTime+(ok?.18:.4));
    o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime+.45); }catch(e){}
  if(navigator.vibrate) navigator.vibrate(ok?60:[80,60,80]);
}
function result(r){
  var g=r.guest, k=kind(g), el=$('res');
  el.className='res '+k;
  var tag=k==='V'?'VIP · Hadir':k==='L'?'Pria':'Wanita';
  el.innerHTML='<span class="tag">'+tag+'</span><div class="who">'+esc(g.name)+'</div>'+
    (g.number!=null?'<div class="lbl" style="margin-top:6px">Nomor</div><div class="num">'+pad(g.number)+'</div>':'<div class="note">Kehadiran VIP tercatat. Tidak ada nomor.</div>')+
    (r.already?'<div class="note warn">Tiket ini sudah check-in pukul '+time(g.checked_in_at)+'</div>':'<div class="note">Check-in berhasil.</div>');
  beep(!r.already);
}
function error(msg){ var el=$('res'); el.className='res err'; el.innerHTML='<span class="tag">Gagal</span><div class="who">'+esc(msg)+'</div>'; beep(false); }
function checkIn(code,fromList){
  return api('POST','/checkin',{code:code}).then(function(r){ result(r); if(fromList) toast(r.guest.name+(r.guest.number!=null?' · No. '+pad(r.guest.number):' · hadir')); return load(); })
    .catch(function(err){ error(err.status===404?'Tiket tidak terdaftar':err.message); if(fromList) toast(err.message); });
}
$('manual').addEventListener('submit',function(e){
  e.preventDefault(); var c=$('code').value.replace(/[\s-]/g,'').toUpperCase().replace(/^OA26/,'');
  if(!c) return; checkIn(c).then(function(){ $('code').value=''; });
});
$('walkin').addEventListener('submit',function(e){
  e.preventDefault(); var n=$('wName').value.trim(), g=this.querySelector('input[name=wg]:checked');
  if(n.length<2||!g){ toast('Isi nama dan pilih Pria/Wanita'); return; }
  api('POST','/walkin',{name:n,gender:g.value}).then(function(r){ result(r); $('wName').value=''; g.checked=false; return load(); }).catch(function(err){ error(err.message); });
});

/* ---------- camera scanner (BarcodeDetector, fallback jsQR) ---------- */
var video=$('video'), stream=null, detector=null, canvas=null, ctx=null, busy=false, last='', lastAt=0, loopT=0;
function loadJsQR(){ return window.jsQR?Promise.resolve():new Promise(function(ok,no){ var s=document.createElement('script'); s.src='jsqr.js'; s.onload=ok; s.onerror=no; document.head.appendChild(s); }); }
function camMsg(t){ $('camMsg').textContent=t; }
$('camBtn').addEventListener('click',startCam);
function startCam(){
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){ camMsg('Browser ini tidak bisa memakai kamera. Pakai kode manual.'); return; }
  camMsg('Membuka kamera…');
  var prep=('BarcodeDetector' in window)?BarcodeDetector.getSupportedFormats().then(function(f){ if(f.indexOf('qr_code')>=0) detector=new BarcodeDetector({formats:['qr_code']}); else return loadJsQR(); }).catch(loadJsQR):loadJsQR();
  prep.then(function(){ return navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:1280}},audio:false}); })
    .then(function(s){ stream=s; video.srcObject=s; return video.play(); })
    .then(function(){ $('camStart').hidden=true; $('frame').hidden=false; scan(); })
    .catch(function(err){ camMsg(err&&err.name==='NotAllowedError'?'Izin kamera ditolak. Izinkan kamera di pengaturan browser lalu coba lagi.':'Kamera tidak bisa dibuka. Pakai kode manual.'); });
}
function stopCam(){ clearTimeout(loopT); if(stream){ stream.getTracks().forEach(function(t){t.stop()}); stream=null; } video.srcObject=null; $('camStart').hidden=false; $('frame').hidden=true; camMsg('Arahkan kamera ke QR tiket tamu.'); }
function found(text){
  var c=String(text||'').trim().toUpperCase().replace(/^OA26-/,'');
  if(!/^[A-Z2-9]{10}$/.test(c)) return;
  var now=Date.now(); if(c===last&&now-lastAt<4000) return; // same ticket still in front of the camera
  last=c; lastAt=now; busy=true;
  checkIn(c).then(function(){ setTimeout(function(){busy=false},1200); });
}
function scan(){
  if(!stream) return;
  if(busy||video.readyState<2){ loopT=setTimeout(scan,150); return; }
  if(detector){
    detector.detect(video).then(function(r){ if(r[0]) found(r[0].rawValue); }).catch(function(){}).then(function(){ loopT=setTimeout(scan,120); });
    return;
  }
  var w=video.videoWidth, h=video.videoHeight, s=Math.min(w,h), side=Math.min(560,s);
  if(!canvas){ canvas=document.createElement('canvas'); ctx=canvas.getContext('2d',{willReadFrequently:true}); }
  canvas.width=canvas.height=side;
  ctx.drawImage(video,(w-s)/2,(h-s)/2,s,s,0,0,side,side);
  var r=window.jsQR(ctx.getImageData(0,0,side,side).data,side,side,{inversionAttempts:'dontInvert'});
  if(r&&r.data) found(r.data);
  loopT=setTimeout(scan,140);
}

/* ---------- CSV ---------- */
$('csv').addEventListener('click',function(){
  var head=['Nama','Kelompok','Kode','VIP','Nomor','Terdaftar','Hadir'];
  var lines=[head].concat(everyone().map(function(g){ var k=kind(g); return [g.name,k==='V'?'VIP':k==='L'?'Pria':'Wanita',g.code,g.vip_no!=null?'VIP-'+pad(g.vip_no):'',g.number!=null?g.number:'',g.registered_at,g.checked_in_at||'']; }));
  var csv='﻿'+lines.map(function(r){return r.map(function(v){v=String(v);return /[",\n;]/.test(v)||/^[=+\-@]/.test(v)?'"'+v.replace(/"/g,'""').replace(/^([=+\-@])/,"'$1")+'"':v}).join(',')}).join('\r\n');
  var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})); a.download='tamu-outsourcing-awards-2026.csv'; document.body.appendChild(a); a.click(); setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},500);
});

/* ---------- start ---------- */
if(key) load().then(show).catch(function(){ $('login').hidden=false; });
})();
