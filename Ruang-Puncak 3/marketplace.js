import {valid,today} from './public/model.js';

const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const text=(value,max)=>String(value??'').trim().slice(0,max);
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
export const categories={income:['Sewa vila','Paket tambahan','Lainnya'],expense:['Maintenance','Kebersihan','Utilitas','Operasional','Lainnya']};

export async function application(req, env, state, input){
  const name=text(input.name,100), villa=text(input.villa,100), location=text(input.location,150), phone=text(input.phone,20);
  const base=Number(input.base), max=Number(input.max);
  if(!name||!villa||!location||!/^62\d{7,13}$/.test(phone)||!Number.isInteger(base)||base<1||base>1e9||!Number.isInteger(max)||max<1||max>1000)fail('Lengkapi data vila, kapasitas, tarif, dan WhatsApp berawalan 62.');
  let photo;
  try{photo=new URL(text(input.photo,1200));}catch{fail('Masukkan tautan foto HTTPS.');}
  if(photo.protocol!=='https:')fail('Masukkan tautan foto HTTPS.');
  if(Object.values(state.partners).filter(p=>p.status==='pending').length>=500)fail('Antrean pengajuan penuh. Coba lagi nanti.',429);
  const period=Math.floor(Date.now()/3600000);
  const bucket=await digest('apply:'+period+':'+(req.headers.get('CF-Connecting-IP')||'local'));
  // Store hour buckets in the same five-minute units as the login limiter.
  const row=await env.DB.prepare('INSERT INTO login_attempts (bucket,period,attempts) VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts').bind(bucket,period*12+11).first();
  if(row.attempts>8)fail('Batas pengajuan tercapai. Coba lagi nanti.',429);
  const id=crypto.randomUUID();
  const key=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
  state.partners[id]={id,name,villa,location,phone,base,max,photo:photo.href,status:'pending',date:today(),hash:await digest(key)};
  return {access:id+'.'+key};
}

export async function partnerAccount(req,state){
  const match=/^Bearer ([\da-f-]{36})\.([\da-f]{64})$/.exec(req.headers.get('Authorization')||'');
  if(!match)fail('Masukkan kunci akses mitra.',401);
  const p=state.partners[match[1]];
  if(!p||p.hash!==await digest(match[2]))fail('Kunci akses mitra tidak cocok.',401);
  return p;
}
export function partnerView(state,p){
  return {role:'partner',status:p.status,version:state.version,settings:state.settings,whatsapp:p.phone,villas:state.villas.filter(v=>v.ownerId===p.id)};
}
export function adminView(state){
  return {...state,role:'admin',partners:Object.values(state.partners).map(({hash,...p})=>p)};
}
export function review(state,x,createVilla){
  const p=state.partners[x.partnerId];
  if(!p||!['approved','rejected','suspended'].includes(x.status))fail('Pilih pengajuan dan status yang valid.');
  if(x.status==='approved'&&!state.villas.some(v=>v.ownerId===p.id)){
    const id=createVilla({name:p.villa,location:p.location,base:p.base,weekend:p.base,max:p.max,beds:1,baths:1,checkIn:'14:00',checkOut:'12:00',photos:p.photo,hidden:'on'});
    state.villas.find(v=>v.id===id).ownerId=p.id;
  }
  p.status=x.status;
}
export function ledger(v,action,x){
  v.ledger??=[];
  if(action==='void'){
    const entry=v.ledger.find(e=>e.id===x.entry);
    if(!entry||entry.voided)fail('Transaksi aktif tidak ditemukan.');
    const reason=text(x.reason,140);
    if(!reason)fail('Tuliskan alasan pembatalan.');
    entry.voided={reason,date:today()};
    return;
  }
  const kind=x.kind, category=x.category, amount=Number(x.amount), note=text(x.note,150);
  if(!Object.hasOwn(categories,kind)||!categories[kind].includes(category)||!valid(x.date)||x.date>today()||!Number.isInteger(amount)||amount<1||amount>1e9||!note)fail('Isi tanggal kas, jenis, kategori, nominal, dan keterangan yang valid.');
  if(v.ledger.length>=1800)fail('Batas transaksi vila tercapai.');
  v.ledger.push({id:crypto.randomUUID(),date:x.date,kind,category,amount,note});
}
