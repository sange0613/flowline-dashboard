import {canonical,merge,flatten} from './model.mjs'
import {encodeCache,decodeCache} from './cache.mjs'

const same=(a,b)=>!!a?.deleted===!!b?.deleted&&canonical(a?.value)===canonical(b?.value)
const field=(model,path)=>model.fields[JSON.stringify(path)]
const labels={dueDate:'截止日期',planStart:'开始日期',planEnd:'结束日期',name:'名称',title:'阶段',text:'事项',remark:'备注',details:'说明',status:'进度',done:'完成状态',projectStart:'项目开始',projectEnd:'项目结束'}
const fmt=e=>e?.deleted?'已移除':e?.value===true?'是':e?.value===false?'否':String(e?.value??'')||'空白'
const storeKey=s=>'flowline.review.v1.'+s.id
export function rememberBases(s,change,visible){
 const seen=visible?flatten(visible):null
 for(const id of change.changed){
  if(!s.pending.has(id))s.bases[id]=seen?(Object.hasOwn(seen,id)?{value:seen[id]}:s.model.fields[id]?.deleted?s.model.fields[id]:null):s.model.fields[id]||null
  s.pending.add(id)
 }
 s.model=change.model
}
function title(model,path){
 const names=[]
 for(let i=0;i<path.length;i++){
  if(path[i]!=='$item')continue
  for(const name of ['name','title','text']){
   const item=field(model,[...path.slice(0,i+2),name,'$value'])
   if(item?.value){names.push(String(item.value));break}
  }
 }
 return [...names,labels[path.at(-2)]||path.at(-2)].join(' · ')
}
export function planUpload(local,remote,paths,bases,stamp){
 const next=merge(remote,local), conflicts=[], dates=new Map()
 for(const key of paths){
  const edit=local.fields[key], other=remote.fields[key], base=bases[key]
  if(!edit)continue
  const path=JSON.parse(key)
  const name=path.at(-2)
  if(path.at(-1)==='$value'&&['planStart','dueDate','projectStart','projectEnd'].includes(name)){
   const prefix=path.slice(0,-2)
   const pair=name.startsWith('project')?['projectStart','projectEnd']:['planStart','dueDate']
   dates.set(JSON.stringify([...prefix,pair[0]]),pair.map(n=>JSON.stringify([...prefix,n,'$value'])))
  }
  // A stale descendant must not revive an item removed on another device.
  const deleted=path.some((part,index)=>part==='$item'&&field(remote,[...path.slice(0,index+2),'$exists'])?.deleted)
  const restored=path.some((part,index)=>part==='$item'&&bases[JSON.stringify([...path.slice(0,index+2),'$exists'])]?.deleted&&field(local,[...path.slice(0,index+2),'$exists'])?.value)
  const concurrent=other&&!same(edit,other)&&(!base||!same(base,other))
  const scalar=path.at(-1)==='$value'
  if((deleted&&!restored&&!edit.deleted)||(concurrent&&scalar&&!edit.deleted&&!restored)){
   if(other)next.fields[key]=other
   else delete next.fields[key]
   if(scalar&&other&&!other.deleted&&!deleted&&!same(base,edit)){
    conflicts.push({key,label:title(local,path),local:edit,remote:other})
   }
  }else if(!same(edit,other)){
   next.fields[key]={...edit,...stamp}
  }else if(other)next.fields[key]=other
 }
 for(const [start,end] of dates.values()){
  const a=next.fields[start]?.value,b=next.fields[end]?.value
  if(!a||!b||a<=b)continue
  for(const key of [start,end]){
   const other=remote.fields[key],edit=local.fields[key]
   if(!edit||same(next.fields[key],other))continue
   if(other)next.fields[key]=other
   else delete next.fields[key]
   conflicts.push({key,label:title(local,JSON.parse(key))+'（日期范围冲突）',local:edit,remote:other,invalidRange:true})
  }
 }
 return {next,conflicts}
}
export function saveIssues(s,issues){
 if(!issues.length)return
 const key=storeKey(s),old=decodeCache(localStorage.getItem(key))||[]
 const added=issues.filter(i=>!old.some(o=>o.key===i.key&&same(o.local,i.local)&&same(o.remote,i.remote)))
 if(added.length)localStorage.setItem(key,encodeCache([...old,...added]))
}
export function reviewButton(s,active,apply){
 if(!document.createElement||!active())return
 let button=document.getElementById('flowReview')
 const key=storeKey(s),entries=decodeCache(localStorage.getItem(key))||[]
 if(!entries.length){button?.remove();return}
 if(!button){
  button=document.createElement('button')
  button.id='flowReview'
  button.type='button'
  button.style.cssText='position:fixed;bottom:16px;right:16px;z-index:900;background:#eed6ac;color:#222;border-radius:12px;padding:10px 14px'
  document.body.append(button)
 }
 button.textContent='流程冲突 · '+entries.length
 button.onclick=()=>{
  if(!active())return
  const issue=entries[0],dialog=document.createElement('dialog'),msg=document.createElement('p')
  dialog.style.cssText='width:min(420px,90vw);border:1px solid #8886;border-radius:16px;padding:20px;color:var(--ink);background:var(--bg)'
  msg.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;max-height:50vh;overflow:auto'
  msg.textContent=issue.label+'\n当时本机：'+fmt(issue.local)+'\n另一设备：'+fmt(issue.remote)+'\n当前：'+fmt(s.model.fields[issue.key])
  dialog.append(msg)
  if(issue.invalidRange)msg.textContent+='\n开始晚于结束，请在项目中手动调整日期。'
  for(const choice of issue.invalidRange?['稍后','保留当前']:['稍后','保留当前','采用本机']){
   const b=document.createElement('button')
   b.textContent=choice
   b.style.cssText='padding:10px;margin-right:6px;color:inherit;border:1px solid #8886;border-radius:8px'
   b.onclick=()=>{
    dialog.close()
    if(!active()||choice==='稍后')return
    if(choice==='采用本机'&&!apply(issue)){alert('内容又有变化或正在编辑，请先查看当前项目');return}
    const list=decodeCache(localStorage.getItem(key))||[]
    localStorage.setItem(key,encodeCache(list.filter(row=>canonical(row)!==canonical(issue))))
    reviewButton(s,active,apply)
   }
   dialog.append(b)
  }
  dialog.onclose=()=>dialog.remove()
  document.body.append(dialog)
  dialog.showModal()
 }
}
