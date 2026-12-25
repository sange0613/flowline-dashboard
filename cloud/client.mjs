import {rememberBases,planUpload,saveIssues,reviewButton} from './review.mjs'
import {prepareStorage,readStorage} from './storage.mjs';
import {encodeCache,decodeCache} from './cache.mjs';
import {initializeApp,getApps,getApp} from 'firebase/app';
import {getAuth,signInAnonymously} from 'firebase/auth';
import {getFirestore,doc,getDocFromServer,onSnapshot,runTransaction,serverTimestamp} from 'firebase/firestore';
import {canonical,emptyModel,normalizeModel,merge,reconcile,seedMissing,materialize,latest,workspaceForSync,restoreWorkspace,cleanCode,generateCode,documentId,encryptionKey} from './model.mjs';
export {cleanCode,generateCode};
// Public Firebase web-app configuration reused from the user's existing sync service.
const config={apiKey:'AIzaSyDbLCcDs-Gk6ev2zSUT4cdYAgvpqUzSUEY',authDomain:'daily-calorie-tracker-3ec47.firebaseapp.com',projectId:'daily-calorie-tracker-3ec47',appId:'1:197589959166:web:711ca2487ef48c9c42c0af'};
const CODE_KEY='flowline.cloud.code.v1',DEVICE_KEY='flowline.cloud.device.v1';
const copy=value=>JSON.parse(JSON.stringify(value));
const sameRecord=(a,b)=>canonical(a?.value)===canonical(b?.value)&&!!a?.deleted===!!b?.deleted;
export function createSyncClient(api){
 let session=null,generation=0,display='尚未连接',retryTimer,disposed=false,lastSyncedAt=0;
 let device=localStorage.getItem(DEVICE_KEY)||crypto.randomUUID();localStorage.setItem(DEVICE_KEY,device);
 const status=message=>{if(message==='已同步'&&!navigator.onLine)message='离线 · 已保存在本机';if(message==='已同步'){lastSyncedAt=Date.now();if(session)try{localStorage.setItem('flowline.cloud.lastConfirmed.'+session.id,String(lastSyncedAt))}catch{}}display=message;api.status(message,{lastSyncedAt})};
 const stamp=s=>({at:Math.max(Date.now(),latest(s.model)+1),by:device});
 const persist=s=>{try{const cache={model:s.model,visible:s.visible,pending:[...s.pending],bases:s.bases},signature=JSON.stringify(cache);if(signature===s.lastPersisted)return;localStorage.setItem('flowline.cloud.cache.'+s.id,encodeCache(cache));s.lastPersisted=signature}catch{status('本机同步缓存空间不足，请导出备份')}};
 const isCurrent=s=>session===s&&!s.closed&&!disposed;
 function capture(s){if(!isCurrent(s))return;const next=workspaceForSync(api.read()),change=reconcile(s.model,s.visible,next,stamp(s));const previous=s.visible;s.visible=copy(next);if(change.changed.length){rememberBases(s,change,previous);s.revision++;persist(s);schedule(s)}else persist(s)}
 function paint(s){if(!isCurrent(s)||api.busy())return;const next=materialize(s.model);restoreWorkspace(next);if(canonical(next)!==canonical(workspaceForSync(api.read()))){api.apply(restoreWorkspace(next));s.visible=copy(workspaceForSync(api.read()));persist(s)}}
 function receive(s,remote){
  const before=s.model,merged=merge(before,remote)
  for(const id of s.pending)if(before.fields[id])merged.fields[id]=before.fields[id]
  s.model=merged
  persist(s)
  paint(s)
 }
 function showReview(s){
  reviewButton(s,()=>isCurrent(s),issue=>{
   if(api.busy()||s.uploading||s.pending.has(issue.key)||!sameRecord(s.model.fields[issue.key],issue.remote))return false
   const path=JSON.parse(issue.key)
   if(path.some((p,i)=>p==='$item'&&s.model.fields[JSON.stringify([...path.slice(0,i+2),'$exists'])]?.value!==true))return false
   s.bases[issue.key]=s.model.fields[issue.key]
   s.model.fields[issue.key]={...issue.local,...stamp(s)}
   s.pending.add(issue.key)
   s.revision++
   persist(s);paint(s);schedule(s)
   return true
  })
 }
 function schedule(s,delay=1400){if(!isCurrent(s))return;clearTimeout(s.timer);status(navigator.onLine?'有修改待同步':'离线 · 已保存在本机');s.timer=setTimeout(()=>{s.timer=null;void push(s)},delay)}
 function retry(s){if(!isCurrent(s))return;s.retry=Math.min((s.retry||2500)*2,60000);clearTimeout(s.timer);s.timer=setTimeout(()=>{s.timer=null;void push(s)},s.retry)}
 async function push(s){if(!isCurrent(s)||!s.ready)return;if(!navigator.onLine){status('离线 · 已保存在本机');return}if(s.uploading){s.again=true;return}s.uploading=true;s.again=false;const pendingModel=copy(s.model),pendingPaths=[...s.pending],bases=copy(s.bases);status('正在同步');try{
  const committed=await runTransaction(s.db,async transaction=>{const snapshot=await transaction.get(s.document);const storage=await readStorage(s.db,snapshot,s.key,ref=>transaction.get(ref));const remote=storage.model;const changeStamp={at:Math.max(Date.now(),latest(remote)+1,latest(pendingModel)+1),by:device};const {next,conflicts}=planUpload(pendingModel,remote,pendingPaths,bases,changeStamp);saveIssues(s,conflicts);restoreWorkspace(materialize(next));if(storage.legacy||canonical(next)!==canonical(remote)){
   const prepared=await prepareStorage(s.db,s.id,s.key,next,storage);
   for(const {ref,encrypted} of prepared.writes)transaction.set(ref,{flowline:encrypted,updatedAt:serverTimestamp()});
   transaction.set(s.document,{flowline:prepared.manifest,updatedAt:serverTimestamp()},{merge:true});
  }return next});
  if(!isCurrent(s))return
  const localBefore=s.model,next=merge(localBefore,committed)
  for(const id of pendingPaths){
   if(sameRecord(localBefore.fields[id],pendingModel.fields[id])){
    s.pending.delete(id)
    delete s.bases[id]
    if(committed.fields[id])next.fields[id]=committed.fields[id]
    else delete next.fields[id]
   }else if(sameRecord(committed.fields[id],pendingModel.fields[id])){
    s.bases[id]=committed.fields[id]
   }
  }
  for(const id of s.pending)if(localBefore.fields[id])next.fields[id]=localBefore.fields[id]
  s.model=next;s.retry=2500;persist(s);paint(s);showReview(s);status(s.pending.size?'有修改待同步':'已同步');
 }catch(error){if(isCurrent(s)){status(error.message?.includes('容量')?error.message:navigator.onLine?'同步未成功 · 本机已保存，稍后重试':'离线 · 已保存在本机');retry(s)}}finally{s.uploading=false;if(isCurrent(s)&&(s.pending.size||s.again)&&!s.timer)schedule(s,s.retry)}}
 function stop(){document.getElementById?.('flowReview')?.remove();generation++;clearTimeout(retryTimer);if(session){session.closed=true;clearTimeout(session.timer);session.unsubscribe?.()}session=null}
 async function connect(raw,{remember=true}={}){const code=cleanCode(raw);if(code.length<12)throw Error('同步码至少需要12位字母或数字');const previous=session?.code===code?session:null;stop();const token=generation;lastSyncedAt=0;status('正在连接');if(remember)localStorage.setItem(CODE_KEY,code);
  try{const id=await documentId(code),key=await encryptionKey(code);if(token!==generation||disposed)return;lastSyncedAt=Number(localStorage.getItem('flowline.cloud.lastConfirmed.'+id))||0;status('正在连接');const name='flowline-cloud-sync',app=getApps().some(a=>a.name===name)?getApp(name):initializeApp(config,name);const auth=getAuth(app);if(!auth.currentUser)await signInAnonymously(auth);if(token!==generation||disposed)return;
   if(token!==generation)return;const db=getFirestore(app),document=doc(db,'syncSpaces',id);let cached;try{cached=decodeCache(localStorage.getItem('flowline.cloud.cache.'+id))}catch{}
   const visible=workspaceForSync(api.read());const s={code,id,key,db,document,model:emptyModel(),visible:copy(visible),pending:new Set(),bases:{},revision:0,ready:false,closed:false,retry:2500};session=s;
   if(cached?.model){s.bases=cached.bases||{};s.model=normalizeModel(cached.model);s.pending=new Set((cached.pending||[]).filter(id=>s.model.fields[id]));// A different tab can advance the shared cache while this tab is still editing.
    // Only differences from this tab's own last view count as new edits.
    if(previous&&!previous.seed){
     s.model=merge(s.model,previous.model);
     for(const id of previous.pending)if(previous.model.fields[id]){s.model.fields[id]=previous.model.fields[id];s.pending.add(id);s.bases[id]=previous.bases[id]}
    }
    const change=reconcile(s.model,previous?.visible||cached.visible||materialize(s.model),visible,stamp(s));rememberBases(s,change,previous?.visible||cached.visible)}
   else{s.seed=copy(visible)}
   const snapshot=await getDocFromServer(document);if(!isCurrent(s))return;const {model:remote,legacy}=await readStorage(db,snapshot,key,getDocFromServer);if(s.seed){const current=workspaceForSync(api.read()),baseStamp={at:Math.max(Date.now(),latest(remote)+1),by:device};const seeded=seedMissing(remote,current,baseStamp);const early=reconcile(seeded.model,s.seed,current,{at:baseStamp.at+1,by:device});s.bases={};s.pending.clear();rememberBases(s,seeded);rememberBases(s,early,s.seed);s.visible=copy(current);delete s.seed}else receive(s,remote);
   s.ready=true;showReview(s);persist(s);paint(s);
   // Serialize async decryption so an older snapshot never paints after a newer one.
   s.queue=Promise.resolve();s.unsubscribe=onSnapshot(document,{includeMetadataChanges:true},snapshot=>{if(!isCurrent(s)||snapshot.metadata.hasPendingWrites||snapshot.metadata.fromCache)return;s.queue=s.queue.then(async()=>{const {model:remote}=await readStorage(db,snapshot,key,getDocFromServer);if(!isCurrent(s))return;receive(s,remote);if(s.pending.size||canonical(s.model)!==canonical(remote))schedule(s);else if(!s.uploading)status('已同步')}).catch(error=>{if(isCurrent(s))status(error.message)})},()=>{if(isCurrent(s)){status('连接中断 · 本机数据已保留');s.unsubscribe?.();retryTimer=setTimeout(()=>{if(isCurrent(s))void connect(code,{remember:false})},5000)}});
   if(legacy||s.pending.size||canonical(s.model)!==canonical(remote))await push(s);else status('已同步');
  }catch(error){if(token!==generation)return;status(error.message?.includes('格式')||error.message?.includes('同步码')?error.message:navigator.onLine?'连接未成功 · 本机已保存，稍后重试':'离线 · 已保存在本机');retryTimer=setTimeout(()=>{if(token===generation&&!disposed)void connect(code,{remember:false})},10000)}
 }
 function changed(){if(session){capture(session)}}
 function disconnect({forget=true}={}){stop();lastSyncedAt=0;if(forget)localStorage.removeItem(CODE_KEY);status('已断开 · 数据保留在本机')}
 function flush(){if(session){capture(session);paint(session);if(session.pending.size)void push(session)}}
 window.addEventListener('online',()=>{const code=api.parentCode ? api.parentCode() : localStorage.getItem(CODE_KEY);if(!disposed&&code)void connect(code,{remember:false}).catch(()=>{})});
 window.addEventListener('offline',()=>{if(session)status('离线 · 已保存在本机')});
 window.addEventListener('focus',flush);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')flush()});
 document.addEventListener('focusout',()=>setTimeout(()=>{if(session)paint(session)},0));document.querySelectorAll('dialog').forEach(d=>d.addEventListener('close',()=>setTimeout(flush,0)));window.addEventListener('dragend',()=>setTimeout(flush,0));
 window.addEventListener('storage',event=>{if(!api.parentCode&&event.key===CODE_KEY){const code=localStorage.getItem(CODE_KEY);if(code)void connect(code,{remember:false});else{stop();status('尚未连接')}}});
 return {connect,disconnect,changed,flush,status:()=>display,connected:()=>!!session?.ready,dispose(){stop();disposed=true}};
}
