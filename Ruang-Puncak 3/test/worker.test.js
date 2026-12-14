import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import { plus, today, quote } from '../public/model.js';

function setup(){
  const db=new DatabaseSync(':memory:');
  for(const migration of ['0000_state.sql','0001_login.sql']){
    db.exec(readFileSync(new URL('../migrations/'+migration,import.meta.url),'utf8'));
  }
  const DB={prepare(sql){
    const statement=db.prepare(sql);
    const bind=(...args)=>({first:async()=>statement.get(...args),run:async()=>({meta:statement.run(...args)})});
    return {...bind(),bind};
  }};
  const origin='https://vila.example';
  const env={DB,ADMIN_SECRET:'test-only-not-a-deployed-secret-xxxxxxxxxx',ASSETS:{fetch:async r=>new Response(new URL(r.url).pathname)}};
  const request=(path,{body,method=body?'POST':'GET',cookie,from=origin,extra}={})=>worker.fetch(new Request(origin+path,{
    method,
    headers:{...(method==='GET'?{}:{origin:from,'Content-Type':'application/json'}),...(cookie?{cookie}:{}),...extra},
    body:body?JSON.stringify(body):undefined
  }),env);
  const login=async()=>{
    const r=await request('/api/session',{body:{password:env.ADMIN_SECRET}});
    assert.equal(r.status,200);
    const value=r.headers.get('set-cookie');
    assert.match(value,/HttpOnly; SameSite=Strict/);
    assert.match(value,/; Secure/);
    return value.split(';')[0];
  };
  return {request,login};
}

test('public catalog, owner login, request origin and session protection',async()=>{
  const {request,login}=setup();
  assert.equal(await (await request('/')).text(),'/index.html');
  assert.equal(await (await request('/owner')).text(),'/index.html');
  assert.equal(await (await request('/mitra?daftar=1')).text(),'/index.html');
  assert.equal((await request('/api/data')).status,200);
  assert.equal((await request('/api/admin',{extra:{'oai-authenticated-user-id':'someone'}})).status,403);
  const cookie=await login();
  assert.equal((await request('/api/admin',{cookie})).status,200);
  assert.equal((await request('/api/admin',{cookie:cookie+'.x'})).status,403);
  assert.equal((await request('/api/admin',{cookie,body:{},from:'https://other.example'})).status,403);
  const logout=await request('/api/session',{method:'DELETE',cookie});
  assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);
});

test('invalid access attempts are rate limited',async()=>{
  const {request}=setup();
  for(let i=0;i<8;i++)assert.equal((await request('/api/session',{body:{password:'incorrect'}})).status,401);
  assert.equal((await request('/api/session',{body:{password:'incorrect'}})).status,429);
});

test('custom rates, confirmation overlap, checkout and persistence',async()=>{
  const {request,login}=setup();
  const cookie=await login();
  const start=plus(today(),20),end=plus(start,2);
  const save=(action,values,version)=>request('/api/admin',{cookie,body:{action,values:{id:'demo',...values},version}});
  assert.equal((await save('rates',{start,end:start,price:1875000},0)).status,200);
  let data=await (await request('/api/data')).json();
  assert.equal(data.villas[0].rates[start],1875000);
  assert.equal(quote(data.villas[0],start,plus(start,1)).total,1875000);
  assert.equal((await save('block',{start,end,kind:'booking',note:'Owner only'},1)).status,200);
  assert.equal((await save('block',{start,end},1)).status,409);
  assert.equal((await save('block',{start,end},2)).status,400);
  data=await (await request('/api/data')).json();
  const [v]=data.villas;
  assert.deepEqual(v.blocks.at(-1),{start,end});
  assert.equal(quote(v,start,end),null);
  assert.equal(quote(v,plus(start,-1),start).rows.length,1);
  assert.equal(quote(v,end,plus(end,1)).rows.length,1);
  const owner=await (await request('/api/admin',{cookie})).json();
  const block=owner.villas[0].blocks.at(-1);
  assert.equal(block.note,'Owner only');
  assert.equal((await save('unblock',{block:block.id},2)).status,200);
});

test('creating, hiding and restoring villas preserves calendar data',async()=>{
  const {request,login}=setup();
  const cookie=await login();
  const villa={name:'Vila Uji',location:'Bogor',checkIn:'14:00',checkOut:'12:00',beds:2,baths:1,max:5,base:900000,weekend:1500000};
  const save=async(action,values,version)=>(await request('/api/admin',{cookie,body:{action,values,version}})).json();
  const {id}=await save('villa',villa,0);
  assert.ok(id);
  const date=plus(today(),20);
  await save('rates',{id,start:date,end:date,price:500000},1);
  await save('villa',{...villa,id,hidden:'on'},2);
  const hidden=await (await request('/api/data')).json();
  assert.equal(hidden.villas.some(v=>v.id===id),false);
  await save('villa',{...villa,id},3);
  await save('whatsapp',{phone:'6281234567890'},4);
  await save('settings',{brand:'Vila Baru',title:'Berlibur di Bogor'},5);
  const visible=await (await request('/api/data')).json();
  assert.equal(visible.villas.find(v=>v.id===id).rates[date],500000);
  assert.equal(visible.whatsapp,'6281234567890');
  assert.equal(visible.settings.brand,'Vila Baru');
});

test('marketplace approval, tenant isolation, booking contact and cash ledger',async()=>{
  const {request,login}=setup();
  const cookie=await login();
  const board=async()=>await (await request('/api/admin',{cookie})).json();
  const adminSave=async(action,values)=>request('/api/admin',{cookie,body:{action,values,version:(await board()).version}});
  const apply=async name=>{
    const r=await request('/api/apply',{body:{values:{name,villa:'Vila '+name,location:'Bogor',phone:'6281234567890',photo:'https://example.com/vila.jpg',base:1400000,max:8}}});
    assert.equal(r.status,201);
    return (await r.json()).access;
  };
  const key=await apply('Satu'), other=await apply('Dua');
  const partnerId=key.split('.')[0];
  const auth=access=>({Authorization:'Bearer '+access});
  const get=async access=>(await request('/api/partner',{extra:auth(access)})).json();
  const save=async(access,action,values)=>request('/api/partner',{extra:auth(access),body:{action,values,version:(await get(access)).version}});
  assert.equal((await get(key)).status,'pending');
  assert.equal((await request('/api/partner',{extra:auth(key.slice(0,-2)+'xx')})).status,401);
  assert.equal((await save(key,'whatsapp',{phone:'6281234567890'})).status,403);
  assert.equal((await adminSave('review',{partnerId,status:'approved'})).status,200);
  assert.equal((await adminSave('review',{partnerId:other.split('.')[0],status:'approved'})).status,200);
  const state=await get(key);
  const draft=state.villas[0],id=draft.id;
  assert.equal(state.villas.length,1);
  assert.equal((await get(other)).villas.some(v=>v.id===id),false);
  assert.equal(draft.hidden,true);
  assert.equal((await save(other,'ledger',{id})).status,403);
  assert.equal((await save(key,'settings',{id})).status,403);
  const data=()=>request('/api/data').then(r=>r.json());
  assert.equal((await data()).villas.some(v=>v.id===id),false);
  assert.equal((await save(key,'villa',{...draft,photos:draft.photos.join('\n'),hidden:''})).status,200);
  const second=(await (await save(key,'villa',{...draft,id:'',name:'Vila Kedua',photos:draft.photos.join('\n'),whatsapp:'628111111111'})).json()).id;
  assert.ok(second&&second!==id);
  const secondDraft=(await get(key)).villas.find(v=>v.id===second);
  assert.equal(secondDraft.hidden,true);
  assert.equal((await save(other,'villa',{...secondDraft,photos:secondDraft.photos.join('\n')})).status,403);
  assert.equal((await save(key,'villa',{...secondDraft,hidden:'',photos:secondDraft.photos.join('\n')})).status,200);
  assert.equal((await data()).villas.find(v=>v.id===second).whatsapp,'628111111111');
  assert.equal((await data()).villas.find(v=>v.id==='demo').whatsapp,'6282113896135');
  const tx={id,date:today(),kind:'expense',category:'Maintenance',amount:250000,note:'Perbaikan pompa'};
  assert.equal((await save(key,'ledger',{...tx,date:plus(today(),1)})).status,400);
  assert.equal((await save(key,'ledger',tx)).status,200);
  const entry=(await get(key)).villas[0].ledger[0];
  assert.equal(entry.amount,250000);
  assert.equal((await save(key,'void',{id,entry:entry.id,reason:'Salah nominal'})).status,200);
  assert.equal((await get(key)).villas[0].ledger[0].voided.reason,'Salah nominal');
  assert.equal((await save(key,'void',{id,entry:entry.id,reason:'Ulang'})).status,400);
  const pub=await data();
  const visible=pub.villas.find(v=>v.id===id);
  assert.equal(visible.whatsapp,'6281234567890');
  for(const key of ['ownerId','ledger'])assert.equal(visible[key],undefined);
  assert.equal(pub.partners,undefined);
  assert.equal((await board()).partners.some(p=>p.hash),false);
  assert.equal((await adminSave('review',{partnerId,status:'suspended'})).status,200);
  assert.equal((await data()).villas.some(v=>v.id===id),false);
  assert.equal((await save(key,'ledger',tx)).status,403);
});
