import test from 'node:test';
import {gzipSync,gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {emptyModel,seedMissing,documentId,encryptionKey,encrypt,decrypt,materialize} from '../cloud/model.mjs';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
const clone=x=>JSON.parse(JSON.stringify(x));
const facade=`export const initializeApp=(c,n)=>({name:n}),getApps=()=>[],getApp=n=>({name:n}),getAuth=()=>({currentUser:{uid:'mock'}}),signInAnonymously=async()=>{},getFirestore=()=>({}),doc=(db,c,id)=>({id}),getDocFromServer=r=>backend.read(r),onSnapshot=(r,o,fn,err)=>backend.watch(r,fn),runTransaction=(db,fn)=>backend.transaction(fn),serverTimestamp=()=>0;`;
const {outputFiles}=await build({entryPoints:[fileURLToPath(new URL('../cloud/client.mjs',import.meta.url))],bundle:true,format:'cjs',platform:'node',write:false,plugins:[{name:'controlled-firebase',setup(build){build.onResolve({filter:/^firebase\//},()=>({path:'firebase-stub',namespace:'test'}));build.onLoad({filter:/.*/,namespace:'test'},()=>({contents:facade,loader:'js'}))}}]});
function backend(){const data=new Map(),listeners=new Map();let tail=Promise.resolve(),writes=0;const snapshot=id=>{const value=data.get(id);return {exists:()=>value!==undefined,data:()=>clone(value),metadata:{hasPendingWrites:false,fromCache:false}}};const notify=id=>{const snap=snapshot(id);for(const fn of listeners.get(id)||[])queueMicrotask(()=>fn(snap))};return {get writes(){return writes},entries:()=>[...data.entries()].map(clone),seed:(id,value)=>data.set(id,clone(value)),read:async r=>snapshot(r.id),watch(r,fn){const list=listeners.get(r.id)||new Set();list.add(fn);listeners.set(r.id,list);queueMicrotask(()=>fn(snapshot(r.id)));return()=>list.delete(fn)},transaction(fn){const run=tail.then(async()=>{const changes=[];const result=await fn({get:async r=>snapshot(r.id),set:(r,value)=>changes.push([r.id,value])});for(const [id,value] of changes){data.set(id,clone(value));writes++;notify(id)}return result});tail=run.catch(()=>{});return run},removeAll(){for(const id of data.keys()){data.delete(id);notify(id)}},size:()=>data.size}}
function device(service,state,storageLimit=Infinity){const values=new Map(),events={},docEvents={};let busy=false,status='',lastSyncedAt=0;const window={addEventListener:(name,fn)=>(events[name]??=[]).push(fn)};const document={visibilityState:'visible',addEventListener:(name,fn)=>(docEvents[name]??=[]).push(fn),querySelectorAll:()=>[]};const module={exports:{}};const context={fflate:{gzipSync,gunzipSync},backend:service,module,exports:module.exports,crypto:globalThis.crypto,TextEncoder,TextDecoder,Response,Blob,CompressionStream,DecompressionStream,btoa,atob,setTimeout,clearTimeout,queueMicrotask,console,Date,navigator:{onLine:true},window,document,localStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>{if(v.length>storageLimit)throw Error('quota');values.set(k,v)},removeItem:k=>values.delete(k)}};vm.createContext(context);vm.runInContext(outputFiles[0].text,context);let current=clone(state);const client=module.exports.createSyncClient({read:()=>current,apply:value=>current=clone(value),busy:()=>busy,status:(value,metadata)=>{status=value;lastSyncedAt=metadata.lastSyncedAt}});return {client,get state(){return current},get status(){return status},get lastSyncedAt(){return lastSyncedAt},setBusy:v=>busy=v,context,events,cache:values};}
async function waitFor(fn,message){for(let i=0;i<400;i++){if(fn())return;await delay(10)}throw Error(message)}
test('offline schedule cannot replace newer dates on two online peers',async()=>{
 const service=backend(),mac=device(service,initial),phone=device(service,{projects:[]}),pad=device(service,{projects:[]})
 const code='OFFLINEDATES123456789',devices=[mac,phone,pad],stage=d=>d.state.projects[0].stages[0]
 try{
  for(const d of devices)await d.client.connect(code)
  pad.context.navigator.onLine=false
  stage(pad).dueDate='2027-02-09'
  stage(pad).remark='离线备注'
  pad.client.changed()
  mac.state.projects[0].stages[0].dueDate='2027-02-22'
  mac.client.changed();mac.client.flush()
  await waitFor(()=>stage(phone).dueDate==='2027-02-22','phone received desktop change')
  stage(phone).title='手机改名'
  phone.client.changed();phone.client.flush()
  await waitFor(()=>stage(mac).title==='手机改名','desktop received phone change')
  pad.context.navigator.onLine=true
  await pad.client.connect(code)
  await waitFor(()=>devices.every(d=>stage(d).dueDate==='2027-02-22'&&stage(d).remark==='离线备注'&&stage(d).title==='手机改名'),'all peers converged')
  const review=[...pad.cache.entries()].find(([k])=>k.startsWith('flowline.review.v1.'))
  assert.ok(review)
  const {decodeCache}=await import('../cloud/cache.mjs')
  const entries=decodeCache(review[1],pad.context.fflate)
  assert.equal(entries[0].local.value,'2027-02-09')
  assert.equal(entries[0].remote.value,'2027-02-22')
  await pad.client.connect(code)
  assert.equal(stage(pad).dueDate,'2027-02-22')
 }finally{for(const d of devices)d.client.dispose()}
})
const initial={projects:[{id:'p',name:'项目',stages:[{id:'s',title:'阶段',status:'pending',tasks:[{id:'a',text:'甲',done:false,details:''},{id:'b',text:'乙',done:false,details:''}],notes:[],remark:''}]}]};
test('client sessions converge, defer drafts, preserve deletions and stop writing when settled',async()=>{const service=backend(),a=device(service,initial),b=device(service,{projects:[]}),code='AUTOTESTCODE23456789';try{await a.client.connect(code);await b.client.connect(code);assert(a.lastSyncedAt>0);assert(b.lastSyncedAt>0);assert([...a.cache.keys()].some(key=>key.startsWith('flowline.cloud.lastConfirmed.')));await waitFor(()=>b.state.projects.length===1,'initial pull');a.state.projects[0].stages[0].tasks[0].done=true;a.client.changed();b.state.projects[0].stages[0].tasks[1].done=true;b.client.changed();a.client.flush();b.client.flush();await waitFor(()=>[a,b].every(d=>d.state.projects[0].stages[0].tasks.every(t=>t.done)),'concurrent checkboxes');await waitFor(()=>a.status==='已同步'&&b.status==='已同步','settled statuses');const writes=service.writes;await delay(150);assert.equal(service.writes,writes,'no metadata feedback loop');b.setBusy(true);a.state.projects[0].stages[0].remark='远端备注';a.client.changed();a.client.flush();await waitFor(()=>a.status==='已同步','remark upload');assert.equal(b.state.projects[0].stages[0].remark,'');b.state.projects[0].stages[0].tasks[0].details='本机草稿';b.client.changed();b.setBusy(false);b.client.flush();await waitFor(()=>[a,b].every(d=>d.state.projects[0].stages[0].remark==='远端备注'&&d.state.projects[0].stages[0].tasks[0].details==='本机草稿'),'draft rebase');a.state.projects[0].stages[0].tasks.pop();a.client.changed();a.client.flush();await waitFor(()=>b.state.projects[0].stages[0].tasks.length===1,'delete propagation');a.client.disconnect();assert.equal(a.state.projects.length,1);assert(!a.cache.has('flowline.cloud.code.v1'));}finally{a.client.dispose();b.client.dispose()}});
test('offline changes survive reconnect and merge with online changes',async()=>{const service=backend(),a=device(service,initial),b=device(service,{projects:[]}),code='OFFLINETEST23456789';try{await a.client.connect(code);await b.client.connect(code);a.context.navigator.onLine=false;a.state.projects[0].stages[0].remark='离线备注';const writes=service.writes;a.client.changed();a.client.flush();await delay(20);assert.equal(service.writes,writes,'offline edits must not attempt a cloud write');b.state.projects[0].stages[0].tasks[0].details='在线提醒';b.client.changed();b.client.flush();await waitFor(()=>b.status==='已同步','online peer saved');a.context.navigator.onLine=true;for(const listener of a.events.online||[])listener();await waitFor(()=>[a,b].every(d=>d.state.projects[0].stages[0].remark==='离线备注'&&d.state.projects[0].stages[0].tasks[0].details==='在线提醒'),'offline and remote edits merged');}finally{a.client.dispose();b.client.dispose()}});
test('a missing cloud document is restored from a retained local model',async()=>{const service=backend(),a=device(service,initial);try{await a.client.connect('RECOVERYTEST23456789');const writes=service.writes;service.removeAll();await waitFor(()=>service.size()===3&&service.writes>writes,'retained cache should repopulate a missing document');assert.equal(a.state.projects[0].name,'项目');}finally{a.client.dispose()}});

test('compressed sync cache fits limited storage and reconnects without losing edits',async()=>{const service=backend(),a=device(service,initial,2500);try{await a.client.connect('QUOTATESTCODE23456789');assert.equal(a.status,'已同步');const key=[...a.cache.keys()].find(key=>key.startsWith('flowline.cloud.cache.'));assert(a.cache.get(key).startsWith('flowline-cache-gzip-v1:'));a.state.projects[0].stages[0].remark='需要保留的本机备注';a.client.changed();await a.client.connect('QUOTATESTCODE23456789');assert.equal(a.state.projects[0].stages[0].remark,'需要保留的本机备注');assert.equal(a.status,'已同步');}finally{a.client.dispose()}});

test('trash migrates, syncs across devices, and restoration removes it without resurrecting stale records',async()=>{const service=backend(),a=device(service,initial),b=device(service,{projects:[]}),code='TRASHSYNCTEST23456789';try{await a.client.connect(code);await b.client.connect(code);await waitFor(()=>b.state.projects.length===1,'initial pull');const task=clone(a.state.projects[0].stages[0].tasks[0]);a.state.trash=[{id:'removed-a',kind:'小项',projectId:'p',stageId:'s',item:task,at:1}];a.state.projects[0].stages[0].tasks.shift();a.client.changed();a.client.flush();await waitFor(()=>b.state.trash?.length===1&&b.state.projects[0].stages[0].tasks.length===1,'trash pulled');b.state.projects[0].stages[0].tasks.unshift(b.state.trash[0].item);b.state.trash=[];b.client.changed();b.client.flush();await waitFor(()=>a.state.trash?.length===0&&a.state.projects[0].stages[0].tasks.length===2,'restore propagated');a.client.flush();await delay(150);assert.equal(b.state.trash.length,0);assert.equal(b.state.projects[0].stages[0].tasks.filter(t=>t.id==='a').length,1)}finally{a.client.dispose();b.client.dispose()}});

test('legacy migration preserves encrypted backup, partitions projects and trash, and writes only the edited project',async()=>{
 const service=backend(),code='SHARDEDTEST23456789',id=await documentId(code),key=await encryptionKey(code);
 const source=clone(initial);
 source.projects.push({id:'template',name:'模板',isTemplate:true,stages:[]});
 source.trash=[{id:'trash-record',kind:'项目',item:{id:'removed',name:'已删除项目',stages:[]}}];
 const model=seedMissing(emptyModel(),source,{at:1,by:'legacy'}).model;
 const legacy=await encrypt(model,key);
 service.seed(id,{flowline:legacy});
 const a=device(service,{projects:[]}),b=device(service,{projects:[]});
 try{
  await a.client.connect(code);
  await b.client.connect(code);
  assert.deepEqual(a.state,source);
  assert.deepEqual(b.state,source);
  const records=service.entries();
  assert.equal(records.find(([token])=>token===id)[1].flowline.format,'flowline-sharded-v1');
  const backup=records.find(([,record])=>record.flowline.iv===legacy.iv);
  assert.deepEqual(materialize(await decrypt(backup[1].flowline,key)),source);
  assert.equal(records.length,6,'directory, legacy backup, workspace, project, template, trash');
  const count=service.writes;
  a.state.projects[0].stages[0].remark='分片编辑';
  a.client.changed();
  a.client.flush();
  await waitFor(()=>b.state.projects[0].stages[0].remark==='分片编辑','peer reads the new project shard');
  assert.equal(service.writes-count,2,'only changed project and directory are written');
  assert.deepEqual(service.entries().find(([token])=>token===backup[0]),backup);
 }finally{a.client.dispose();b.client.dispose()}
});

test('a stale open tab reconnecting with a newer shared cache cannot undo a rename or removal',async()=>{
 const service=backend(),a=device(service,initial),b=device(service,{projects:[]}),code='TABGUARDTEST23456789';
 try{
  await a.client.connect(code);await b.client.connect(code);
  a.setBusy(true);
  const stage=b.state.projects[0].stages[0];
  stage.title='新版';stage.tasks.pop();b.client.changed();b.client.flush();
  await waitFor(()=>b.status==='已同步','newer tab saved');
  for(const [k,v] of b.cache)if(k.startsWith('flowline.cloud.cache.'))a.cache.set(k,v);
  a.setBusy(false);await a.client.connect(code);
  assert.equal(a.state.projects[0].stages[0].title,'新版');
  assert.equal(a.state.projects[0].stages[0].tasks.length,1);
 }finally{a.client.dispose();b.client.dispose()}
});
