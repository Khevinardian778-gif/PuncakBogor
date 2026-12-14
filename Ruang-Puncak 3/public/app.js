import {day, plus, valid, today, nights, blocked, rate, quote} from './model.js';
const $ = (s, root=document) => root.querySelector(s);
const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => 'Rp'+new Intl.NumberFormat('id-ID').format(n);
const fmt = (s,opts={day:'numeric',month:'short',year:'numeric'}) => new Date(s+'T00:00:00Z').toLocaleDateString('id-ID',{...opts,timeZone:'UTC'});
const img = (url,alt) => '<img src="'+esc(url)+'" alt="'+esc(alt)+'" loading="lazy">';
const safeUrl = url => /^https:\/\//i.test(url)||/^\/media\/[a-z]+\.jpg$/.test(url)?url:'';
const split = s => s.split('\n').map(x=>x.trim()).filter(Boolean);
let partnerKey='', panelRole='admin', ledgerMonth=today().slice(0,7), panelTab='property';
let state, ownerState, active, filters=null, a='', b='', guests=2, month=today().slice(0,7)+'-01';
const admin=$('#admin'), gallery=$('#gallery');
const rolePage=location.pathname==='/owner'||location.pathname==='/mitra';
if(rolePage){
  document.body.classList.add('role-page');
  document.title=location.pathname==='/owner'?'Panel Owner — Ruang Puncak':'Panel Mitra — Ruang Puncak';
  const close=$('.close',admin);
  close.textContent='Kembali ke katalog';
  close.onclick=()=>location.assign('/');
}
function openPanel(){if(!admin.open)rolePage?admin.show():admin.showModal();}

async function api(path,options){
  const r=await fetch(path,options);
  const data=await r.json();
  if(!r.ok) throw Error(data.error||'Terjadi kendala.');
  return data;
}
function branding(){
  const x=state.settings;
  if(!rolePage)document.title=x.brand+' — Reservasi Vila';
  $('#brandName').textContent=$('#footerBrand').textContent=x.brand;
  $('.brand').setAttribute('aria-label',x.brand+' beranda');
  for(const [id,key] of Object.entries({heroLocation:'location',heroTitle:'title',heroAccent:'accent',heroIntro:'intro',heroCredit:'credit'})){
    const el=$('#'+id);
    el.textContent=x[key];
    el.hidden=!x[key];
  }
  const contact=$('#ownerContact');
  contact.hidden=!state.whatsapp;
  if(state.whatsapp)contact.href='https://wa.me/'+state.whatsapp;
  $('#heroImage').src=safeUrl(x.hero)||'/media/villa.jpg';
}
function villaLink(id){
  const url=new URL(location.href);
  url.searchParams.set('villa',id);
  url.hash='detail';
  return url;
}
function current(){return state.villas.find(v=>v.id===active);}
function cards(){
  const type=$('#category').value;
  const list=state.villas.filter(v=>{
    if(type&&type!==v.type) return false;
    if(!filters) return true;
    const q=quote(v,filters.a,filters.b);
    if(!q||filters.guests>v.max) return false;
    return !filters.range||q.total/q.rows.length>=filters.range[0]&&q.total/q.rows.length<=filters.range[1];
  });
  $('#result').innerHTML=filters?list.length+' vila cocok untuk tanggal yang dipilih. <button type="button" class="soft" id="resetSearch">Reset pencarian</button>':'';
  $('#resetSearch')?.addEventListener('click',()=>{filters=null;cards();});
  $('#catalog').innerHTML=list.map(v=>{
    const q=filters&&quote(v,filters.a,filters.b);
    const minRate=Object.entries(v.rates).reduce((p,[d,r])=>d>=today()&&!blocked(v,d)?Math.min(p,r):p,Math.min(v.base,v.weekend));
    return '<article class="tile">'+img(safeUrl(v.photos[0])||'/media/villa.jpg',v.name)+'<div><div class="kicker">'+esc(v.type)+'</div><h3>'+esc(v.name)+'</h3><p>'+esc(v.location)+' · '+v.max+' tamu · '+v.beds+' kamar</p><strong>'+(q?money(q.total)+' / '+q.rows.length+' malam':'Mulai '+money(minRate)+' / malam')+'</strong><a class="button outline" data-vila="'+esc(v.id)+'" href="'+esc(villaLink(v.id).pathname+villaLink(v.id).search+'#detail')+'">Lihat detail</a></div></article>';
  }).join('')||'<p>Belum ada vila yang cocok. Coba ubah tanggal atau filter.</p>';
  for(const link of document.querySelectorAll('[data-vila]'))link.onclick=e=>{
    if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    e.preventDefault();
    active=link.dataset.vila;a=filters?.a||'';b=filters?.b||'';guests=filters?.guests||2;month=(a||today()).slice(0,7)+'-01';history.replaceState(null,'',villaLink(active));detail();$('#detail').scrollIntoView();
  };
}
function articleCards(){
  $('#articles').innerHTML=state.articles.map(x=>'<article><h3>'+esc(x.title)+'</h3><details><summary>Baca panduan</summary><p>'+esc(x.body)+'</p></details></article>').join('');
}
function detail(){
  const v=current();
  if(!v){$('#detail').textContent='Belum ada vila.';return;}
  const photos=v.photos.length?v.photos:['/media/villa.jpg'];
  const panels=(list,title)=>list.length?'<h3>'+title+'</h3><div class="facilities">'+list.map(x=>'<span>'+esc(x)+'</span>').join('')+'</div>':'';
  $('#detail').innerHTML='<div class="detail-grid"><article><div class="kicker">'+esc(v.type)+' · '+esc(v.location)+'</div><h2>'+esc(v.name)+'</h2><div class="photos">'+photos.slice(0,3).map((x,i)=>'<button data-photo="'+i+'" aria-label="Buka foto '+(i+1)+'">'+img(safeUrl(x),v.name)+'</button>').join('')+'</div><div class="photo-actions"><button id="allPhotos" class="soft">Lihat semua foto ('+photos.length+')</button><button id="shareVilla" class="outline">Salin tautan</button><output id="shareStatus" aria-live="polite"></output></div><div class="facts"><span>'+v.max+' tamu</span><span>'+v.beds+' kamar tidur</span><span>'+v.baths+' kamar mandi</span></div><h3>Tentang vila</h3><p>'+esc(v.description)+'</p>'+panels(v.facilities,'Fasilitas')+panels(v.included,'Termasuk dalam sewa')+panels(v.extras,'Paket tambahan')+'<h3>Aturan menginap</h3><p>Check-in '+esc(v.checkIn)+' · Check-out '+esc(v.checkOut)+'</p><p>'+esc(v.rules)+'</p><h3>Lokasi</h3><p>'+esc(v.location)+'</p>'+(safeUrl(v.map)?'<a class="button outline" target="_blank" rel="noopener" href="'+esc(v.map)+'">Buka peta</a>':'')+(safeUrl(v.partner)?'<p><a class="button outline" target="_blank" rel="noopener" href="'+esc(v.partner)+'">Lihat di mitra pemesanan</a></p>':'')+'<h3>Ulasan tamu</h3><p>'+esc(v.reviews||'Belum ada ulasan.')+'</p></article><aside class="box reservation" id="reservasi"><div class="kicker">PILIH WAKTU MENGINAP</div><h3>Kalender & tarif</h3><div class="month"><button class="soft" id="prev" aria-label="Bulan sebelumnya">‹</button><strong id="month"></strong><button class="soft" id="next" aria-label="Bulan berikutnya">›</button></div><div id="days" class="calendar"></div><p class="legend">Hijau muda: tersedia · Abu-abu dicoret: terisi</p><div class="dates"><label>Check-in<input id="in" type="date"></label><label>Check-out<input id="out" type="date"></label><label class="wide">Jumlah tamu<input id="guests" type="number" min="1" max="'+v.max+'" value="'+guests+'"></label></div><div class="estimate" id="estimate" aria-live="polite"></div><button id="book">Pesan lewat WhatsApp</button><p class="legend">Reservasi berlaku setelah dikonfirmasi pemilik.</p></aside></div>';
  const show=i=>{gallery.querySelector('div').innerHTML=photos.slice(i).concat(photos.slice(0,i)).map(x=>img(safeUrl(x),v.name)).join('');gallery.showModal();};
  $('#allPhotos').onclick=()=>show(0);
  $('#shareVilla').onclick=async()=>{
    try{await navigator.clipboard.writeText(String(villaLink(v.id)));$('#shareStatus').textContent='Tautan disalin.';}
    catch{$('#shareStatus').textContent='Tautan tidak dapat disalin.';}
  };
  for(const p of document.querySelectorAll('[data-photo]'))p.onclick=()=>show(Number(p.dataset.photo));
  $('#in').onchange=e=>{a=e.target.value;if(b<=a)b='';if(valid(a))month=a.slice(0,7)+'-01';calendar();};
  $('#out').onchange=e=>{b=e.target.value;if(valid(b)&&b.slice(0,7)!==month.slice(0,7))month=b.slice(0,7)+'-01';calendar();};
  $('#guests').oninput=e=>{guests=Number(e.target.value);summary();};
  for(const [key,step] of [['prev',-1],['next',1]])$('#'+key).onclick=()=>{const d=new Date(month);d.setUTCMonth(d.getUTCMonth()+step);month=day(d);calendar();};
  $('#book').onclick=book;
  calendar();
}
function calendar(){
  const v=current(), now=today();
  $('#month').textContent=fmt(month,{month:'long',year:'numeric'});
  $('#prev').disabled=month<=now.slice(0,7)+'-01';
  $('#next').disabled=month>=plus(now,730).slice(0,7)+'-01';
  $('#in').min=now;$('#out').min=valid(a)?plus(a,1):plus(now,1);
  $('#in').value=a;$('#out').value=b;
  const start=(new Date(month).getUTCDay()+6)%7;
  let html=['Sen','Sel','Rab','Kam','Jum','Sab','Min'].map(x=>'<span class="week">'+x+'</span>').join('')+'<span></span>'.repeat(start);
  for(let i=0;plus(month,i).slice(0,7)===month.slice(0,7);i++){
    const d=plus(month,i), past=d<now, busy=blocked(v,d), checkout=Boolean(a&&!b&&quote(v,a,d));
    const klass=(d===a||d===b?'selected ':a<d&&d<b?'between ':'')+(past?'past':busy?'blocked':'');
    html+='<button type="button" class="'+klass+'" data-day="'+d+'" aria-label="'+fmt(d)+' · '+(past?'lewat':busy?(checkout?'terisi untuk malam ini, dapat dipilih sebagai checkout':'terisi'):money(rate(v,d)))+'" '+(past||busy&&!checkout?'disabled':'')+'>'+Number(d.slice(-2))+(past||busy?'':'<small>'+new Intl.NumberFormat('id-ID',{notation:'compact',maximumFractionDigits:1}).format(rate(v,d))+'</small>')+'</button>';
  }
  $('#days').innerHTML=html;
  for(const el of $('#days').querySelectorAll('button:not(:disabled)'))el.onclick=()=>{
    const d=el.dataset.day;
    if(!a||b||d<=a){a=d;b='';}else b=d;
    calendar();
  };
  summary();
}
function summary(message){
  const v=current(), q=quote(v,a,b), validGuests=Number.isInteger(guests)&&guests>=1&&guests<=v.max;
  $('#estimate').innerHTML=message?esc(message):q?'<details class="rates"><summary>Rincian '+q.rows.length+' malam</summary>'+q.rows.map(([d,p])=>'<div><span>'+fmt(d)+'</span><strong>'+money(p)+'</strong></div>').join('')+'</details><strong>Total '+money(q.total)+'</strong>':a&&b?'Rentang tanggal tidak tersedia. Pilih tanggal lain.':'Pilih check-in dan check-out untuk melihat total.';
  if(!v.whatsapp)$('#estimate').insertAdjacentHTML('beforeend','<p class="legend">Pratinjau · WhatsApp pemilik belum diatur.</p>');
  if(!validGuests)$('#estimate').insertAdjacentHTML('beforeend','<p class="legend">Masukkan 1–'+v.max+' tamu.</p>');
  $('#book').disabled=!q||!validGuests;
}
async function book(){
  const before=current(), old=quote(before,a,b);
  $('#book').disabled=true;
  try{
    const fresh=await api('/api/data'), v=fresh.villas.find(x=>x.id===before.id), q=v&&quote(v,a,b);
    state=fresh;cards();
    if(!v){active=state.villas[0]?.id;detail();return;}
    calendar();
    if(!q||!old||JSON.stringify(q.rows)!==JSON.stringify(old.rows)||guests>v.max){summary('Harga atau ketersediaan berubah. Periksa lagi sebelum memesan.');return;}
    const msg='Halo, saya ingin mengajukan reservasi '+v.name+'.\nCheck-in: '+fmt(a)+'\nCheck-out: '+fmt(b)+'\nTamu: '+guests+' orang\n'+q.rows.map(([d,p])=>fmt(d)+': '+money(p)).join('\n')+'\nTotal: '+money(q.total)+'\nApakah tanggal ini bisa dikonfirmasi?';
    if(!v.whatsapp){gallery.querySelector('div').innerHTML='<h3>Contoh pesan WhatsApp</h3><textarea rows="9" readonly>'+esc(msg)+'</textarea>';gallery.showModal();return;}
    location.href='https://wa.me/'+v.whatsapp+'?text='+encodeURIComponent(msg);
  }catch(e){summary(e.message);}
}
const jsonPost={method:'POST',headers:{'Content-Type':'application/json'}};
function panelApi(options={}){
  const partner=panelRole==='partner';
  return api(partner?'/api/partner':'/api/admin',{...options,headers:{...options.headers,...(partner?{Authorization:'Bearer '+partnerKey}:{})}});
}
const applicationStatus={pending:'Menunggu peninjauan',approved:'Disetujui',rejected:'Ditolak',suspended:'Ditangguhkan'};
function moderation(){
  return '<h3>Pengajuan mitra</h3><p>Periksa identitas dan foto vila sebelum menyetujui. Vila baru dibuat sebagai draf.</p>'+(ownerState.partners.length?ownerState.partners.slice().reverse().map(p=>'<article class="panel-card"><h4>'+esc(p.villa)+'</h4><p>'+esc(p.name)+' · '+esc(p.location)+' · '+esc(p.phone)+'</p><p>'+esc(applicationStatus[p.status])+' · '+p.max+' tamu · '+money(p.base)+' / malam</p><a target="_blank" rel="noopener" href="'+esc(p.photo)+'">Lihat foto pengajuan</a><form data-action="review" class="form-grid"><input type="hidden" name="partnerId" value="'+esc(p.id)+'"><label>Status<select name="status"><option value="approved">Setujui / aktifkan</option><option value="rejected">Tolak</option><option value="suspended">Tangguhkan</option></select></label><button>Simpan status</button></form></article>').join(''):'<p>Belum ada pengajuan.</p>');
}
const cashCategories={income:['Sewa vila','Paket tambahan','Lainnya'],expense:['Maintenance','Kebersihan','Utilitas','Operasional','Lainnya']};
function ledgerPanel(v){
  if(!v)return '<p>Pilih properti untuk membuka pembukuan.</p>';
  const entries=(v.ledger||[]).filter(e=>e.date.startsWith(ledgerMonth)).toSorted((a,b)=>b.date.localeCompare(a.date));
  const total=(kind,category)=>entries.filter(e=>!e.voided&&e.kind===kind&&(!category||e.category===category)).reduce((sum,e)=>sum+e.amount,0);
  const income=total('income'), expense=total('expense');
  const metrics=[['Kas masuk',income],['Kas keluar',expense],['Maintenance',total('expense','Maintenance')],['Selisih kas',income-expense]];
  return '<h3>Pembukuan '+esc(v.name)+'</h3><label>Bulan laporan<input id="ledgerMonth" type="month" value="'+ledgerMonth+'"></label><div class="metrics">'+metrics.map(([label,n])=>'<div><span>'+label+'</span><strong>'+money(n)+'</strong></div>').join('')+'</div><p>Catat pembayaran yang benar-benar diterima dan biaya yang sudah dibayar. Konfirmasi booking hanya memperbarui kalender.</p><form data-action="ledger" class="form-grid"><label>Tanggal kas<input type="date" name="date" value="'+today()+'" max="'+today()+'" required></label><label>Jenis<select name="kind" id="cashKind"><option value="income">Pemasukan</option><option value="expense">Pengeluaran</option></select></label><label>Kategori<select name="category" id="cashCategory"></select></label><label>Nominal (Rp)<input type="number" name="amount" min="1" max="1000000000" required></label><label class="wide">Keterangan<input name="note" maxlength="150" required></label><button>Simpan transaksi</button></form><h3>Riwayat transaksi</h3>'+(entries.length?entries.map(e=>'<article class="panel-card"><strong>'+esc(e.category)+' · '+money(e.amount)+'</strong><p>'+fmt(e.date)+' · '+(e.kind==='income'?'Pemasukan':'Pengeluaran')+' · '+esc(e.note)+'</p>'+(e.voided?'<p>Dibatalkan: '+esc(e.voided.reason)+'</p>':'<details><summary>Batalkan transaksi</summary><form data-action="void" class="form-grid"><input type="hidden" name="entry" value="'+esc(e.id)+'"><label>Alasan<input name="reason" required maxlength="140"></label><button>Catat pembatalan</button></form></details>')+'</article>').join(''):'<p>Belum ada transaksi untuk bulan ini.</p>');
}
function adminPanel(id){
  id??=panelRole==='partner'?ownerState.villas[0]?.id:active;
  if(panelRole==='partner'&&ownerState.status!=='approved'){
    $('#adminBody').innerHTML='<h2>Status pengajuan</h2><p>'+esc(applicationStatus[ownerState.status])+'</p><p>Anda dapat masuk kembali dengan kunci yang sama untuk mengecek status.</p><button id="logout" class="outline">Keluar</button>';
    $('#logout').onclick=()=>{partnerKey='';ownerState=null;partnerForm(false);};
    return;
  }
  const v=ownerState.villas.find(x=>x.id===id);
  const site=ownerState.settings;
  const fld=(key,label,value,type='text',attrs='')=>'<label>'+label+'<input name="'+key+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></label>';
  const big=(key,label,value)=>'<label class="wide">'+label+'<textarea name="'+key+'" rows="2">'+esc(value)+'</textarea></label>';
  const req='required', rupiah='min="1" max="1000000000" required', count='min="1" max="1000" required';
  const periods=v?'<h3>Harga khusus per tanggal</h3><form data-action="rates" class="form-grid">'+fld('start','Mulai',today(),'date',req)+fld('end','Sampai (termasuk)',today(),'date',req)+fld('price','Harga per malam (Rp)',v.base,'number',rupiah)+'<label>Pengaturan<select name="mode"><option value="set">Tetapkan harga</option><option value="reset">Kembali ke tarif standar</option></select></label><button>Simpan tarif</button></form><details><summary>Tarif khusus tersimpan ('+Object.keys(v.rates).length+')</summary><ul>'+Object.entries(v.rates).sort().map(([d,r])=>'<li>'+fmt(d)+' · '+money(r)+'</li>').join('')+'</ul></details><h3>Konfirmasi booking atau blokir tanggal</h3><form data-action="block" class="form-grid">'+fld('start','Check-in',today(),'date',req)+fld('end','Check-out',plus(today(),1),'date',req)+fld('note','Catatan internal','','text','maxlength="150"')+'<label>Alasan<select name="kind"><option value="booking">Booking dikonfirmasi</option><option value="manual">Blokir manual</option></select></label><button>Blokir malam</button></form><ul id="blocks">'+v.blocks.map(x=>'<li>'+fmt(x.start)+' – '+fmt(x.end)+' · '+(x.kind==='booking'?'Booking':'Blokir')+' '+esc(x.note)+' <button class="soft" data-unblock="'+esc(x.id)+'">Buka tanggal</button></li>').join('')+'</ul>':'';
  $('#adminBody').innerHTML='<h2>'+(panelRole==='partner'?'Panel mitra':'Admin platform')+'</h2><button id="logout" class="outline">Keluar</button><output id="adminStatus" aria-live="polite"></output><label>Pilih properti<select id="editVilla">'+'<option value="">Tambah vila baru</option>'+ownerState.villas.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===id?'selected':'')+'>'+esc(x.name)+(x.hidden?' (disembunyikan)':'')+'</option>').join('')+'</select></label><h3>'+ (v?'Edit vila':'Tambah vila')+'</h3><form class="form-grid" data-action="villa">'+fld('name','Nama vila',v?.name,'text',req)+fld('location','Lokasi',v?.location,'text',req)+'<label>Tipe properti<select name="type"><option>Private Villa</option><option '+(v?.type==='Resort'?'selected':'')+'>Resort</option></select></label>'+fld('max','Kapasitas tamu',v?.max??10,'number',count)+fld('beds','Kamar tidur',v?.beds??3,'number',count)+fld('baths','Kamar mandi',v?.baths??2,'number',count)+fld('base','Tarif standar (Rp)',v?.base??1500000,'number',rupiah)+fld('weekend','Tarif Jumat dan Sabtu (Rp)',v?.weekend??2200000,'number',rupiah)+fld('checkIn','Jam check-in',v?.checkIn??'14:00','time',req)+fld('checkOut','Jam check-out',v?.checkOut??'12:00','time',req)+big('description','Deskripsi',v?.description)+big('photos','Tautan foto HTTPS (satu per baris)',v?.photos.join('\n'))+big('facilities','Fasilitas (satu per baris)',v?.facilities.join('\n'))+big('included','Termasuk dalam sewa (satu per baris)',v?.included.join('\n'))+big('extras','Paket tambahan (satu per baris)',v?.extras.join('\n'))+big('rules','Aturan menginap',v?.rules)+big('reviews','Ulasan tamu asli',v?.reviews)+fld('map','Tautan peta HTTPS',v?.map)+fld('partner','Tautan mitra HTTPS',v?.partner)+fld('whatsapp','WhatsApp khusus vila (opsional)',v?.whatsapp,'tel','pattern="62[0-9]{7,13}" placeholder="628…"')+'<label class="check wide"><input type="checkbox" name="hidden" '+(v?.hidden?'checked':'')+'> Sembunyikan dari katalog</label><button>Simpan vila</button></form>'+periods+'<h3>WhatsApp reservasi</h3><form data-action="whatsapp" class="form-grid">'+fld('phone','Nomor (contoh 6281234567890)',ownerState.whatsapp,'tel','pattern="[0-9]{9,15}"')+'<button>Simpan nomor</button></form><h3>Identitas website</h3><form data-action="settings" class="form-grid">'+fld('brand','Nama brand',site.brand,'text',req)+fld('location','Lokasi di beranda',site.location)+fld('title','Judul beranda',site.title,'text',req)+fld('accent','Judul baris kedua',site.accent)+big('intro','Deskripsi singkat',site.intro)+fld('hero','Tautan foto sampul HTTPS',site.hero)+fld('credit','Keterangan foto sampul',site.credit)+'<button>Simpan identitas</button></form>';
  const body=$('#adminBody'), tabs=document.createElement('div');
  tabs.className='panel-tabs';
  const allowed=panelRole==='partner'?['property','ledger']:['property','ledger','partners'];
  if(!allowed.includes(panelTab))panelTab='property';
  const labels={property:'Properti & kalender',ledger:'Pembukuan',partners:'Mitra'};
  tabs.innerHTML=allowed.map(k=>'<button class="'+(k===panelTab?'':'outline')+'" data-tab="'+k+'">'+labels[k]+'</button>').join('');
  $('#adminStatus').after(tabs);
  if(panelRole==='partner'){
    const settingsForm=$('[data-action="settings"]',body);
    settingsForm.previousElementSibling.remove();settingsForm.remove();
  }
  const picker=$('#editVilla').parentElement;
  if(panelTab!=='property'){
    while(picker.nextElementSibling)picker.nextElementSibling.remove();
    if(panelTab==='partners')picker.hidden=true;
    body.insertAdjacentHTML('beforeend',panelTab==='ledger'?ledgerPanel(v):moderation());
  }
  tabs.querySelectorAll('button').forEach(el=>el.onclick=()=>{panelTab=el.dataset.tab;adminPanel(id);});
  if($('#cashKind')){
    const categories=()=>{$('#cashCategory').innerHTML=cashCategories[$('#cashKind').value].map(x=>'<option>'+x+'</option>').join('');};
    $('#cashKind').onchange=categories;categories();
    $('#ledgerMonth').onchange=e=>{if(e.target.value){ledgerMonth=e.target.value;adminPanel(id);}};
  }
  $('#logout').onclick=async()=>{
    try{
      if(panelRole==='partner'){partnerKey='';ownerState=null;partnerForm(false);return;}
      await api('/api/session',{method:'DELETE'});ownerState=null;loginForm();
    }catch(e){$('#adminStatus').textContent=e.message;}
  };
  $('#editVilla').onchange=e=>adminPanel(e.target.value);
  for(const form of admin.querySelectorAll('form'))form.onsubmit=e=>{
    e.preventDefault();
    mutate(form.dataset.action,{...Object.fromEntries(new FormData(form)),id},form.querySelector('button'));
  };
  for(const el of admin.querySelectorAll('[data-unblock]'))el.onclick=()=>mutate('unblock',{id,block:el.dataset.unblock},el);
}
async function mutate(action, values, button){
  button.disabled=true;
  try{
    const result=await panelApi({...jsonPost,body:JSON.stringify({action,values,version:ownerState.version})});
    ownerState=result.state;
    state=await api('/api/data');
    const selection=result.id||values.id||undefined;
    if(result.id&&state.villas.some(v=>v.id===result.id))active=result.id;
    if(!current())active=state.villas[0]?.id;
    branding();cards();detail();adminPanel(selection);
    $('#adminStatus').textContent=action==='villa'&&!values.id&&panelRole==='partner'?'Draf vila tersimpan. Lengkapi data lalu tampilkan di katalog saat siap.':'Perubahan tersimpan.';
    $('#adminStatus').scrollIntoView({block:'nearest'});
  }catch(e){$('#adminStatus').textContent=e.message;}
  finally{button.disabled=false;}
}
$('.close',gallery).onclick=()=>gallery.close();
if(!rolePage)$('.close',admin).onclick=()=>admin.close();
function loginForm(configured=true){
  $('#adminBody').innerHTML='<h2>Masuk sebagai admin platform</h2>'+(configured?'<form id="login"><label>Kunci akses<input type="password" name="password" required autocomplete="current-password"></label><p><button>Masuk</button></p><output id="loginStatus" aria-live="polite"></output></form>':'<p>Kunci akses pemilik belum disiapkan. Lihat petunjuk konfigurasi di README.</p>');
  const login=$('#login');
  if(!login)return;
  login.onsubmit=async e=>{
    e.preventDefault();
    const button=$('button',login);button.disabled=true;
    try{
      await api('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(login)))});
      login.reset();
      ownerState=await api('/api/admin');adminPanel();
    }catch(e){$('#loginStatus').textContent=e.message;}
    finally{button.disabled=false;}
  };
}
async function openOwner(){
  panelRole='admin';panelTab='property';openPanel();$('#adminBody').textContent='Memuat panel…';
  try{
    const session=await api('/api/session');
    if(!session.signedIn){loginForm(session.configured);return;}
    ownerState=await api('/api/admin');adminPanel();
  }catch(e){$('#adminBody').textContent=e.message;}
};
function partnerForm(apply){
  const body=$('#adminBody');
  const fields=[['name','Nama pemilik','text'],['villa','Nama vila','text'],['location','Lokasi','text'],['phone','WhatsApp berawalan 62','tel'],['photo','Tautan HTTPS foto vila','url'],['base','Tarif per malam (Rp)','number'],['max','Kapasitas tamu','number']];
  body.innerHTML='<h2>'+(apply?'Daftarkan vila':'Masuk mitra')+'</h2><form id="partnerForm" class="form-grid">'+(apply?fields.map(([key,label,type])=>'<label>'+label+'<input name="'+key+'" type="'+type+'" required '+(type==='number'?'min="1"':'')+'></label>').join('')+'<p class="wide">Nomor WhatsApp akan ditampilkan untuk pelanggan setelah vila diterbitkan.</p>':'<label class="wide">Kunci akses mitra<input name="access" type="password" autocomplete="current-password" required></label>')+'<button>'+(apply?'Kirim pengajuan':'Masuk')+'</button><output class="wide" id="partnerStatus" aria-live="polite"></output></form>';
  $('#partnerForm').onsubmit=async e=>{
    e.preventDefault();
    const values=Object.fromEntries(new FormData(e.target)), button=$('button',e.target);
    button.disabled=true;
    try{
      if(apply){
        const result=await api('/api/apply',{...jsonPost,body:JSON.stringify({values})});
        body.innerHTML='<h2>Pengajuan diterima</h2><p>Simpan kunci ini secara privat. Kunci hanya ditampilkan sekali dan diperlukan untuk melihat status atau masuk ke panel.</p><label>Kunci akses<textarea readonly rows="3">'+esc(result.access)+'</textarea></label><p><button id="copyPartnerKey">Salin kunci</button></p><output id="partnerStatus" aria-live="polite"></output>';
        $('#copyPartnerKey').onclick=async()=>{try{await navigator.clipboard.writeText(result.access);$('#partnerStatus').textContent='Kunci disalin.';}catch{$('#partnerStatus').textContent='Salin secara manual dari kolom di atas.';}};
      }else{
        partnerKey=values.access.trim();
        ownerState=await panelApi();
        adminPanel();
      }
    }catch(e){$('#partnerStatus').textContent=e.message;}
    finally{button.disabled=false;}
  };
}
$('#applyPartner').onclick=()=>{
  location.assign('/mitra?daftar=1');
};
if(location.pathname==='/owner')openOwner();
if(location.pathname==='/mitra'){
  panelRole='partner';panelTab='property';openPanel();
  const apply=new URLSearchParams(location.search).has('daftar');
  partnerForm(apply);
  if(!apply)$('#adminBody').insertAdjacentHTML('beforeend','<a class="button outline" href="/mitra?daftar=1">Daftarkan vila</a>');
}
$('#search').onsubmit=e=>{
  e.preventDefault();
  const x=$('#findIn').value,y=$('#findOut').value;
  if(!nights(x,y).length||x<today()){$('#result').textContent='Pilih check-out setelah check-in, dengan durasi maksimal 365 malam.';return;}
  if(!state)return;
  filters={a:x,b:y,guests:Number($('#findGuests').value),range:$('#budget').value?$('#budget').value.split(',').map(Number):null};cards();$('#villa').scrollIntoView();
};
$('#findIn').min=today();$('#findOut').min=plus(today(),1);
$('#findIn').onchange=()=>{$('#findOut').min=plus($('#findIn').value||today(),1);};
$('#category').onchange=()=>{if(state)cards();};
api('/api/data').then(data=>{
  state=data;
  const id=new URLSearchParams(location.search).get('villa');
  active=state.villas.find(v=>v.id===id)?.id||state.villas[0]?.id;
  branding();cards();detail();articleCards();
  if(id&&location.hash==='#detail')$('#detail').scrollIntoView();
}).catch(e=>$('#result').textContent=e.message);
