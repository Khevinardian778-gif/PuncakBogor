const encoder = new TextEncoder();
const lifetime = 8 * 60 * 60;
const cookieName = 'villa_session';
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('');
const seconds = () => Math.floor(Date.now()/1000);
const usable = secret => typeof secret === 'string' && secret.length >= 32 && !secret.startsWith('replace-with-');
const signingKey = secret => crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign','verify']);
const signature = (key,text) => crypto.subtle.sign('HMAC',key,encoder.encode(text));

export async function isOwner(request,secret){
  if(!usable(secret)) return false;
  const token=request.headers.get('Cookie')?.split(/;\s*/).find(c=>c.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  const match=/^(\d{10})\.([0-9a-f-]{36})\.([0-9a-f]{64})$/.exec(token??'');
  if(!match||Number(match[1])<=seconds()) return false;
  const bytes=Uint8Array.from(match[3].match(/../g), x=>parseInt(x,16));
  return crypto.subtle.verify('HMAC',await signingKey(secret),bytes,encoder.encode('session:'+match[1]+'.'+match[2]));
}
function cookie(request,token,age){
  return cookieName+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(new URL(request.url).protocol==='https:'?'; Secure':'');
}
const reply=(body,status=200,cookieValue)=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...(cookieValue?{'Set-Cookie':cookieValue}:{})}});
export async function session(request,env){
  if(request.method==='GET')return reply({signedIn:await isOwner(request,env.ADMIN_SECRET),configured:usable(env.ADMIN_SECRET)});
  if(request.method==='DELETE')return reply({signedIn:false},200,cookie(request,'',0));
  if(request.method!=='POST')return reply({error:'Metode tidak tersedia.'},405);
  if(!usable(env.ADMIN_SECRET))return reply({error:'Akses pemilik belum dikonfigurasi.'},503);
  const body=await request.text();
  if(body.length>4096)return reply({error:'Permintaan terlalu besar.'},413);
  let password;
  try{password=JSON.parse(body)?.password;}catch{return reply({error:'Format permintaan tidak valid.'},400);}
  if(typeof password!=='string'||password.length>256)return reply({error:'Kunci akses tidak valid.'},400);
  const window=Math.floor(seconds()/300);
  const key=await signingKey(env.ADMIN_SECRET);
  const bucket=hex(await signature(key,'rate:'+window+':'+(request.headers.get('CF-Connecting-IP')||'local')));
  const row=await env.DB.prepare('INSERT INTO login_attempts (bucket,period,attempts) VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts').bind(bucket, window).first();
  if(row.attempts===1)await env.DB.prepare('DELETE FROM login_attempts WHERE period < ?').bind(window-1).run();
  if(row.attempts>8)return reply({error:'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.'},429);
  const expected=await signature(key,'login:'+env.ADMIN_SECRET);
  const valid=await crypto.subtle.verify('HMAC',key,expected,encoder.encode('login:'+password));
  if(!valid)return reply({error:'Kunci akses tidak cocok.'},401);
  const nonce=(seconds()+lifetime)+'.'+crypto.randomUUID();
  const token=nonce+'.'+hex(await signature(key,'session:'+nonce));
  return reply({signedIn:true},200,cookie(request,token,lifetime));
}
