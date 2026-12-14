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
