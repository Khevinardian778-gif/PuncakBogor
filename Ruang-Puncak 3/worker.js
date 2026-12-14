import {today, plus, valid, nights, blocked} from './public/model.js';
import {isOwner, session} from './auth.js';
import {application, partnerAccount, partnerView, adminView, review, ledger} from './marketplace.js';
const defaultWhatsapp='6282113896135';
const previousCopy={title:'Beranjak sejenak.',accent:'Menginap lebih dekat.',intro:'Temukan ruang untuk berkumpul, bersantai, dan menikmati udara segar Puncak bersama orang terdekat.'};
const defaults = {brand:'Ruang Puncak', location:'Puncak · Bogor', title:'Temukan vila di Puncak.', accent:'', intro:'Cek tanggal dan harga per malam.', hero:'/media/villa.jpg', credit:'Foto ilustrasi'};
const json = (data,status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const invalid = message => {throw Object.assign(new Error(message),{status:400});};
const clean = (v,max=200) => String(v??'').trim().slice(0,max);
const number = (v,max) => {
  const n=Number(v);
  if(!Number.isInteger(n)||n<1||n>max) invalid('Periksa nilai angka yang dimasukkan.');
  return n;
};
const list = v => clean(v,8000).split('\n').map(x=>x.trim()).filter(Boolean).slice(0,30);
const url = v => {
  const s=clean(v,1200);
  if(s&&!/^https:\/\/[^\s]+$/i.test(s)&&!/^\/media\/(villa|room|interior)\.jpg$/.test(s)) invalid('Masukkan tautan HTTPS yang valid.');
  return s;
};
function seed(){
  const t=today();
  return {whatsapp:'',villas:[{id:'demo',name:'Vila Arunika',type:'Private Villa',location:'Puncak, Bogor · Properti contoh',max:12,beds:3,baths:3,description:'Contoh vila dengan kolam pribadi, ruang keluarga terbuka, dan teras untuk berkumpul. Foto dan informasi pada pratinjau ini adalah ilustrasi.',photos:['/media/villa.jpg','/media/interior.jpg','/media/room.jpg'],facilities:['Kolam pribadi','Wi-Fi','Dapur','Area BBQ','Parkir'],included:['Perlengkapan dapur','Perlengkapan mandi'],extras:['Katering','Paket grill','Pelampung kolam'],rules:'Check-in dan check-out mengikuti jadwal. Konfirmasikan kebutuhan tambahan kepada pemilik.',checkIn:'14:00',checkOut:'12:00',base:1500000,weekend:2200000,reviews:'',map:'',partner:'',rates:{[plus(t,2)]:1750000,[plus(t,5)]:2600000,[plus(t,11)]:3100000},blocks:[{id:'demo-block',start:plus(t,7),end:plus(t,10),kind:'booking',note:'Contoh'}]}],articles:[{title:'Cara membaca harga kalender',body:'Pilih tanggal masuk dan keluar untuk melihat tarif setiap malam. Periksa rincian sebelum menghubungi pemilik.'},{title:'Cek kapasitas sebelum berangkat',body:'Masukkan jumlah tamu agar hasil pencarian sesuai kapasitas yang tersedia.'},{title:'Siapkan kebutuhan tambahan',body:'Tanyakan ketersediaan katering dan perlengkapan BBQ saat berkomunikasi dengan pemilik.'}]};
}
async function load(db){
  let row=await db.prepare('SELECT version,content FROM villa_state WHERE id=1').first();
  if(!row){
    await db.prepare('INSERT OR IGNORE INTO villa_state (id,version,content) VALUES (1,0,?)').bind(JSON.stringify(seed())).run();
    row=await db.prepare('SELECT version,content FROM villa_state WHERE id=1').first();
  }
  const content=JSON.parse(row.content);
  const settings={...defaults,...content.settings};
  for(const key of Object.keys(previousCopy))if(settings[key]===previousCopy[key])settings[key]=defaults[key];
  return {...content,whatsapp:content.whatsapp||defaultWhatsapp,partners:content.partners??{},settings,version:row.version};
}
function visible(state){
  const villas=state.villas.filter(v=>!v.hidden&&(!v.ownerId||state.partners[v.ownerId]?.status==='approved'));
  return {settings:state.settings,articles:state.articles,whatsapp:state.whatsapp,villas:villas.map(({ownerId,ledger,whatsapp,...v})=>({...v,whatsapp:whatsapp||(ownerId?state.partners[ownerId].phone:state.whatsapp),blocks:v.blocks.map(({start,end})=>({start,end}))}))};
}
function change(state, action, x){
  const existing=state.villas.find(v=>v.id===x.id);
  if(action==='settings'){
    const next={};
    for(const k of ['brand','location','title','accent','intro','credit'])next[k]=clean(x[k],k==='intro'?400:100);
    if(!next.brand||!next.title)invalid('Nama brand dan judul harus diisi.');
    next.hero=url(x.hero)||defaults.hero;
    state.settings=next;
    return null;
  }
  if(action==='whatsapp'){
    const p=clean(x.phone,15);
    if(p&&!/^62[0-9]{7,13}$/.test(p)) invalid('Gunakan nomor WhatsApp dengan awalan 62.');
    state.whatsapp=p;
    return null;
  }
  if(action==='villa'){
    if(x.id&&!existing)invalid('Vila tidak ditemukan.');
    const v={...existing,id:existing?.id??crypto.randomUUID(),rates:existing?.rates??{},blocks:existing?.blocks??[]};
    for(const key of ['name','location','checkIn','checkOut'])v[key]=clean(x[key]);
    if(!v.name||!v.location||![v.checkIn,v.checkOut].every(t=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t))) invalid('Lengkapi nama, lokasi, dan jam menginap.');
    v.hidden=x.hidden==='on';
    v.type=x.type==='Resort'?'Resort':'Private Villa';
    for(const key of ['max','beds','baths','base','weekend'])v[key]=number(x[key],['base','weekend'].includes(key)?1e9:1000);
    for(const key of ['description','reviews','rules'])v[key]=clean(x[key],3000);
    for(const key of ['photos','facilities','included','extras'])v[key]=list(x[key]);
    v.photos=v.photos.map(url);
    v.map=url(x.map);v.partner=url(x.partner);
    v.whatsapp=clean(x.whatsapp,20);
    if(v.whatsapp&&!/^62[0-9]{7,13}$/.test(v.whatsapp))invalid('Nomor WhatsApp vila harus berawalan 62.');
    if(existing)state.villas[state.villas.indexOf(existing)]=v;else state.villas.push(v);
    return v.id;
  }
  if(!existing) invalid('Vila tidak ditemukan.');
  if(action==='ledger'||action==='void'){
    ledger(existing,action,x);
  }else if(action==='unblock'){
    existing.blocks=existing.blocks.filter(b=>b.id!==x.block);
  }else if(action==='rates'||action==='block'){
    if(!valid(x.start)||!valid(x.end))invalid('Masukkan tanggal yang valid.');
    const end=action==='rates'?plus(x.end,1):x.end;
    const ds=nights(x.start,end);
    if(!ds.length)invalid('Rentang tanggal harus valid dan maksimal 365 malam.');
    if(action==='rates'){
      const price=x.mode==='reset'?null:number(x.price,1e9);
      for(const d of ds)if(price===null)delete existing.rates[d];else existing.rates[d]=price;
    }else{
      if(x.start<today()||ds.some(d=>blocked(existing,d)))invalid('Ada tanggal lampau atau sudah diblokir pada rentang ini.');
      existing.blocks.push({id:crypto.randomUUID(),start:x.start,end,kind:x.kind==='booking'?'booking':'manual',note:clean(x.note,150)});
    }
  }else invalid('Tindakan tidak diketahui.');
  return existing.id;
}
export default {async fetch(req,env){
  const u=new URL(req.url);
  if(!u.pathname.startsWith('/api/')){
    if(!['GET','HEAD'].includes(req.method))return json({error:'Metode tidak tersedia.'},405);
    if(['/','/owner','/mitra'].includes(u.pathname))u.pathname='/index.html';
    const asset=await env.ASSETS.fetch(new Request(u,req));
    const headers=new Headers(asset.headers);
    headers.set('X-Content-Type-Options','nosniff');
    headers.set('Referrer-Policy','strict-origin-when-cross-origin');
    headers.set('Content-Security-Policy',"default-src 'self'; img-src 'self' https: data:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    return new Response(asset.body,{status:asset.status,headers});
  }
  try{
    if(req.method!=='GET'&&req.headers.get('origin')!==u.origin)return json({error:'Permintaan tidak diizinkan.'},403);
    if(u.pathname==='/api/session')return await session(req,env);
    if(u.pathname==='/api/data'&&req.method==='GET')return json(visible(await load(env.DB)));
    const route=u.pathname;
    if(!['/api/admin','/api/partner','/api/apply'].includes(route))return json({error:'Halaman tidak ditemukan.'},404);
    if(route==='/api/admin'&&!await isOwner(req,env.ADMIN_SECRET))return json({error:'Masuk ke panel admin terlebih dahulu.'},403);
    const state=await load(env.DB);
    const partner=route==='/api/partner'?await partnerAccount(req,state):null;
    const view=()=>partner?partnerView(state,partner):adminView(state);
    if(req.method==='GET'&&route!=='/api/apply')return json(view());
    if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Permintaan tidak diizinkan.'},403);
    const body=await req.text();if(body.length>30000)invalid('Data melebihi batas.');
    let parsed;
    try{parsed=JSON.parse(body);}catch{invalid('Format data tidak valid.');}
    if(!parsed?.values||typeof parsed.values!=='object'||Array.isArray(parsed.values))invalid('Data belum lengkap.');
    const {action,values,version}=parsed;
    const conflict=()=>json({error:'Data berubah. Buka kembali panel atau ulangi pengajuan.'},409);
    let id=null, accepted;
    if(route==='/api/apply')accepted=await application(req,env,state,values);
    else {
      if(version!==state.version)return conflict();
      if(partner){
        if(partner.status!=='approved')return json({error:'Akun mitra belum aktif.'},403);
        if(action==='whatsapp'){
          const phone=clean(values.phone,20);
          if(!/^62[0-9]{7,13}$/.test(phone))invalid('Gunakan WhatsApp dengan awalan 62.');
          partner.phone=phone;
        }else if(action==='villa'&&!values.id){
          id=change(state,'villa',{...values,id:'',hidden:'on'});
          state.villas.find(v=>v.id===id).ownerId=partner.id;
        }else{
          if(!['villa','rates','block','unblock','ledger','void'].includes(action)||!state.villas.some(v=>v.id===values.id&&v.ownerId===partner.id))return json({error:'Akses properti ditolak.'},403);
          id=change(state,action,values);
        }
      }else if(action==='review')review(state,values,v=>change(state,'villa',v));
      else id=change(state,action,values);
    }
    const {meta}=await env.DB.prepare('UPDATE villa_state SET version=version+1,content=? WHERE id=1 AND version=?').bind(JSON.stringify(state),state.version).run();
    if(!meta.changes)return conflict();
    state.version++;
    return accepted?json(accepted,201):json({state:view(),id});
  }catch(e){return json({error:e.status?e.message:'Data belum dapat diproses. Coba lagi.'},e.status||500);}
}};
