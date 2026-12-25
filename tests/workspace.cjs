const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const script=html.slice(html.indexOf("document.addEventListener('DOMContentLoaded'"),html.lastIndexOf('</script>'));
function boot(seed,route,extras=new Map()){const nodes=new Map(),listeners={};let stored=seed?JSON.stringify(seed):null,id=0;const node=selector=>{if(!nodes.has(selector))nodes.set(selector,{value:'',dataset:{},style:{setProperty(){}},classList:{add(){},remove(){},toggle(){}},textContent:'',innerHTML:'',children:[],contentWindow:{postMessage(){}},querySelector:s=>node(selector+' '+s),querySelectorAll:()=>[],addEventListener(){},replaceChildren(){},append(){},showModal(){},close(){},focus(){}});return nodes.get(selector)};
 const document={querySelector:selector=>selector==='#detail [data-inline-editor]'&&!node('#detail').innerHTML.includes('data-inline-editor')?null:node(selector),querySelectorAll:()=>[],createElement:()=>node('created-'+ ++id),createTextNode:s=>s,addEventListener:(type,fn)=>{if(type==='DOMContentLoaded')fn()}};
 document.body=node('body');const context={document,location:{search:"",hash:""},URLSearchParams,window:{addEventListener:(type,fn)=>{(listeners[type]??=[]).push(fn)}},localStorage:{getItem:k=>k==='flowline.workspace.v1'?stored:(extras.get(k)||null),setItem:(k,v)=>{if(k==='flowline.workspace.v1')stored=v;else extras.set(k,v)},removeItem:k=>extras.delete(k)},crypto:{randomUUID:()=>`test-${++id}`},setTimeout:()=>1,clearTimeout(){},console,Date,URL,Blob,FormData:class{constructor(form){return form}}};context.globalThis=context;if(route){context.location={hash:route,pathname:'/',search:''};context.history={replaceState(){context.location.hash=''}};context.URLSearchParams=URLSearchParams;}
 vm.createContext(context);const exposed=script.replace(/\}\);\s*$/,`globalThis.app={recoveryChoices,recoveryCopy,keepMissing,cloudRecovery,todayItems,jumpFromHere,returnToSource,projectMaterials,materialLinksPanel,materialLinksForm,purchaseForm,prepareWorkspaceBackup,importWorkspaceBackup,shiftDate,shiftDates,trashStore,trashRead,trashRestore,projectForm,enterProject,dueTargets,offerPromotion,createFlow,linkedTemplate,publishCard,restoreCard,stageForm,itemForm,stampActual,applyRoute,useCurrentTemplate,applyCloudWorkspace,projectComplete,searchRecords,navigateTo,templateShape,templateDiff,recordTemplateUpdates,projectTemplateNotices,cloudStatus,syncStatusText,get state(){return state},set state(v){state=v},project,stage,save,render,draw,detail,resetTemplateProgress,normalizeProject,previewImport,validateDrawingBackup,drawingBackupProject,clearTemplateProgress,progressInfo,liveStages,projectPreview,removeFlow,undoChange,get history(){return undoHistory},get selected(){return selected},set selected(v){selected=v},get unfinished(){return onlyUnfinished}};});`);vm.runInContext(exposed,context);return {app:context.app,node,listeners,stored:()=>JSON.parse(stored)};}
const task=(id,text,done=false,details='')=>({id,text,done,details});
const stage=(id,title,tasks=[],extra={})=>({id,title,tasks,status:'pending',notes:[],remark:'',...extra});
const template={id:'t',name:'模板',isTemplate:true,viewMode:'cards',stages:[stage('s1','第一阶段',[task('a','事项一'),task('b','事项二')]),stage('s2','第二阶段')]};
const project={id:'p',name:'项目',activeFlow:'f',flows:[{id:'f',name:'模板',templateId:'t',templateBase:{},stages:[stage('ps1','第一阶段',[{...task('pa','事项一',true),sourceId:'a'},{...task('pb','事项二',false,'项目备注'),sourceId:'b'}],{sourceId:'s1',remark:'保留备注',dueDate:'2026-12-10'}),stage('ps2','第二阶段',[],{sourceId:'s2'})]}],stages:[]};project.stages=project.flows[0].stages;
{
 const {app,node}=boot({projects:[template,project],current:'t'});const t=app.state.projects[0],p=app.state.projects[1];t.stages[0].tasks=[];t.stages.pop();app.save();assert.equal(p.flows[0].stages.length,2);assert.equal(p.flows[0].stages[0].tasks.length,2);assert(p.flows[0].stages[0].tasks.every(t=>!t.inactive));assert.equal(p.flows[0].stages[0].remark,'保留备注');assert.equal(p.flows[0].stages[0].dueDate,'2026-12-10');
 t.stages=[];app.save();assert(!p.flows[0].stages[0].inactive);assert.equal(app.progressInfo(p.flows[0].stages).percent,33);assert(node('#projects').innerHTML.includes('project-mini-track'));
 app.undoChange();assert.equal(app.state.projects[0].stages.length,1);assert(!app.state.projects[1].flows[0].stages[0].inactive);app.undoChange();assert.equal(app.state.projects[0].stages.length,2);assert(app.state.projects[1].flows[0].stages[0].tasks[0].done);
}
{
 const {app,node}=boot({projects:[project],current:'p'});app.project().stages[0].tasks[0].done=false;app.save();assert.equal(app.progressInfo(app.project().stages).percent,0);app.undoChange();assert(app.project().stages[0].tasks[0].done);node('#onlyUnfinished').onchange({target:{checked:true}});assert(app.unfinished);assert(!node('#detail').innerHTML.includes('data-task="pa"'));assert(node('#detail').innerHTML.includes('data-task="pb"'));
 const copy=app.normalizeProject(app.project());assert.equal(copy.flows[0].stages[0].dueDate,'2026-12-10');
}
{
 const {app,node}=boot();assert.throws(()=>app.validateDrawingBackup({version:1,items:[{id:'bad'}]}));const raw={version:1,items:[{id:'d1',title:'一张图',done:true,keys:'K',notes:'备注',dueDate:'2026-12-10',category:'图纸'}],pageNotes:Array.from({length:16},(_,i)=>({title:'列'+i,rows:[['保留','文字']]}))};const p=app.drawingBackupProject(raw);assert.equal(p.stages[0].status,'done');assert.equal(p.drawingData.pageNotes.length,12);assert.equal(app.normalizeProject(p).stages[0].dueDate,'2026-12-10');app.previewImport(raw,'backup.json');assert(node('#modalBody').innerHTML.includes('导入施工图备份'));app.clearTemplateProgress(p);assert.equal(p.stages[0].status,'pending');assert.equal(p.drawingData.items[0].done,false);
}
{
 const {app,node}=boot({projects:[project],current:'p'});app.removeFlow('f');node('#confirmAction').onclick();assert.equal(app.project().flows.length,0);app.undoChange();assert.equal(app.project().flows.length,1);assert(app.project().stages[0].tasks[0].done);
}
console.log('PASS: startup, safe template deletion, record retention, undo, filter, import validation, dates, progress and checklist removal');
{
 const p={id:'draw-project',name:'绘图项目',viewMode:'drawing',stages:[stage('drawing','图纸')]};const {app,node,listeners}=boot({projects:[p],current:p.id});const frame=node('#drawingFrame');const send=items=>listeners.message[0]({source:frame.contentWindow,data:{type:'flowline-drawing-state',scope:frame.dataset.scope,items,pageNotes:Array.from({length:12},()=>({title:'',rows:[['','']]}))}});
 send([{id:'drawing',title:'图纸',category:'',done:false,keys:'',notes:'',dueDate:'',inactive:false}]);assert.equal(app.history.length,0,'initializing empty drawing notes should not create undo steps');send([{id:'drawing',title:'图纸',category:'',done:true,keys:'',notes:'',dueDate:'',inactive:false}]);assert.equal(app.history.length,1);app.undoChange();assert.equal(app.project().stages[0].status,'pending');
}
console.log('PASS: iframe initialization creates no undo entry, drawing completion can be undone');

{
 const {app,node,listeners}=boot({projects:[project],current:'p'});const raw={version:1,items:[{id:'d1',title:'旧版图纸',done:true,keys:'L',notes:'备注'}],pageNotes:Array.from({length:16},(_,i)=>({title:'列'+i,rows:[['内容'+i,'']]}))};app.previewImport(raw,'legacy.json');const values={name:'导入清单',kind:'list',target:'p'};node('#modalBody').onsubmit({preventDefault(){},target:{get:key=>values[key]}});assert.equal(app.project().flows.length,2);assert.equal(app.project().flows[1].drawingData.pageNotes.length,12);assert(JSON.stringify(app.project().flows[1].drawingData.pageNotes).includes('内容15'));const before=app.history.length;const frame=node('#drawingFrame'),flow=app.project().flows[1];listeners.message[0]({source:frame.contentWindow,data:{type:'flowline-drawing-state',scope:frame.dataset.scope,items:flow.stages.map(s=>({id:s.id,title:s.title,category:s.category,done:s.status==='done',keys:'L',notes:s.remark,dueDate:'',inactive:false})),pageNotes:flow.drawingData.pageNotes}});assert.equal(app.history.length,before,'normalizing a legacy backup must not create extra undo entries');app.undoChange();assert.equal(app.project().flows.length,1);
}
console.log('PASS: legacy 16-column import retains all text, adds a project list and undoes in one step');

{const drawing=fs.readFileSync(path.join(__dirname,'../drawing-checkin.html'),'utf8');const context={};vm.createContext(context);vm.runInContext(drawing.slice(drawing.indexOf('function blankNoteRows()'),drawing.indexOf('let pageNotes=blankPageNotes()')),context);assert.equal(context.normalizePageNotes([])[0].rows.length,3);console.log('PASS: an empty cloud note grid keeps editable default rows');}

{
 const p={id:'nav-project',name:'可搜索项目',stages:[stage('n1','当前阶段',[task('a','第一个待办'),task('b','第二个待办',true,'特殊提醒')]),stage('n2','已完成节点',[],{status:'done',remark:'竣工备注'})]};const {app,node}=boot({projects:[p],current:p.id});assert.equal(app.searchRecords('特殊提醒')[0].taskId,'b');assert.equal(app.searchRecords('竣工备注')[0].stageId,'n2');assert(node('#totalProgress').innerHTML.includes('data-nav-task="a"'));node('#onlyUnfinished').onchange({target:{checked:true}});assert(app.navigateTo({projectId:p.id,stageId:'n2'}));assert.equal(app.selected,'n2');assert.equal(app.unfinished,false);app.project().stages.forEach(s=>s.status='done');app.render();assert(app.projectComplete(app.project()));assert(node('#projects').innerHTML.includes('completedProjects'));node('#onlyUnfinished').onchange({target:{checked:true}});assert(app.navigateTo({projectId:p.id}));assert.equal(app.unfinished,false,'searching a completed project reveals its contents');app.project().stages.push(stage('uncompleted','未完成'));app.render();assert(!app.projectComplete(app.project()));
}
{
 const {app,node}=boot({projects:[template,project],current:'t'});app.project().stages[0].tasks.push(task('new-task','模板新增事项'));app.project().stages[0].title='模板改名节点';app.save();const p=app.state.projects.find(p=>p.id==='p');const notices=app.projectTemplateNotices(p);assert.equal(notices.length,1);assert.equal(notices[0].diff.added.length,1);assert.equal(notices[0].diff.modified.length,1);app.state.current='p';app.render();assert(node('#templateUpdateBtn').textContent.includes('新增 1 项'));app.undoChange();assert.equal(app.projectTemplateNotices(app.state.projects.find(p=>p.id==='p')).length,0,'undo removes an unread update that was reverted');app.cloudStatus('已同步',{lastSyncedAt:Date.now()});assert(/已同步 · \d{2}:\d{2}/.test(node('#cloudSyncBtn').textContent));app.cloudStatus('离线 · 已保存在本机');assert(node('#cloudSyncBtn').textContent.includes('本机已保存 · 等待同步'));
}
{
 const p={id:'drawing-nav',name:'图纸搜索',viewMode:'drawing',stages:[stage('d','图纸')],drawingData:{items:[{id:'d',title:'图纸',done:false,keys:'特殊命令',notes:''}],pageNotes:[{title:'材料提醒',rows:[['隐藏备注文字','']]}]}};const {app}=boot({projects:[p],current:p.id});const hit=app.searchRecords('隐藏备注文字')[0];assert.equal(hit.noteColumn,0);assert.equal(hit.noteRow,0);assert.equal(hit.noteCell,0);assert.equal(app.searchRecords('特殊命令')[0].stageId,'d');
}
console.log('PASS: progress navigation, completed groups, global search, template notices and sync timestamps');

{
 const local=boot({projects:[template,project],current:'p'}),remote=boot({projects:[template,project],current:'t'});const selected=local.app.selected;remote.app.project().stages[0].tasks.push(task('remote-task','另一设备新增'));remote.app.save();local.app.applyCloudWorkspace({projects:JSON.parse(JSON.stringify(remote.app.state.projects))});assert.equal(local.app.selected,selected);assert.equal(local.app.projectTemplateNotices(local.app.project())[0].diff.added.length,1);assert(local.node('#templateUpdateBtn').textContent.includes('新增 1 项'));console.log('PASS: remote template edits show a local notice without losing the selected node');
}

{
 const p={id:'click-project',name:'项目',stages:[stage('s','主材分类',[task('item','一项材料')])]};const {app,node}=boot({projects:[p],current:p.id});const click=id=>node('.workbody').onclick({target:{closest:selector=>selector==='[data-toggle-task]'?{dataset:{toggleTask:id}}:null}});click('item');assert(app.project().stages[0].tasks[0].done);assert(node('#detail').innerHTML.includes('task-tile checked'));click('item');assert(!app.project().stages[0].tasks[0].done);
 const library=boot({projects:[template,project],current:'t'});library.node('.workbody').onclick({target:{closest:selector=>selector==='[data-toggle-task]'?{dataset:{toggleTask:'a'}}:null}});assert.equal(library.app.project().stages[0].tasks[0].done,false);assert(library.node('#detail').innerHTML.includes('inline-task-editor'));assert.equal(library.node('#templateModeHint').hidden,false);const cleanLibrary=boot({projects:[template,project],current:'t'});const count=cleanLibrary.app.state.projects[1].flows.length;cleanLibrary.app.useCurrentTemplate();assert.equal(cleanLibrary.app.state.current,'p');assert.equal(cleanLibrary.app.project().flows.length,count);assert.equal(cleanLibrary.node('#templateModeHint').hidden,true);console.log('PASS: project items complete and highlight, template items edit, and template shortcut opens the existing project list');
}

{
 const p={id:'schedule-source',name:'排期源',stages:[stage('new','设计阶段',[task('next','下一项')],{planStart:'2026-11-06',dueDate:'2026-11-10'})]};const {app,node}=boot({projects:[p],current:p.id},'#project=schedule-source&stage=new&task=next');assert.equal(app.selected,'new');const s=app.stage();assert.equal(app.normalizeProject(p).stages[0].planStart,'2026-11-06');assert.equal(s.actualStartedAt,undefined,'old data must not fabricate actual dates');s.tasks[0].done=true;app.stampActual(s);app.save();assert(s.actualStartedAt);assert(s.actualCompletedAt);s.tasks[0].done=false;app.stampActual(s,false);app.save();assert.equal(s.actualCompletedAt,'');assert(s.actualStartedAt);node('#detail').onchange({target:{id:'stagePlanStart',value:'2026-11-07'}});assert.equal(s.planStart,'2026-11-07');const exported=JSON.parse(JSON.stringify(p));app.clearTemplateProgress(exported);assert.equal(exported.stages[0].actualStartedAt,'');assert.equal(exported.stages[0].actualCompletedAt,'');
}
console.log('PASS: deep-link navigation, planned dates, explicit actual evidence and template reset');

{
 const t=JSON.parse(JSON.stringify(template)),p=JSON.parse(JSON.stringify(project)),q=JSON.parse(JSON.stringify(project));q.id='other';q.flows[0].id='other-flow';q.activeFlow='other-flow';q.flows[0].stages.forEach(s=>{s.id='other-'+s.id;s.tasks.forEach(x=>{x.id='other-'+x.id;x.done=false})});q.stages=q.flows[0].stages;
 const {app,node}=boot({projects:[t,p,q],current:'p'});const submit=values=>node('#modalBody').onsubmit({preventDefault(){},target:{get:key=>values[key]||''}});
 app.itemForm('task');assert(node('#modalBody').innerHTML.includes('同时加入模板'));submit({text:'项目专属',details:'',scope:'project'});const local=app.stage().tasks.find(x=>x.text==='项目专属');assert(local.localOnly);app.resetTemplateProgress();assert(app.stage().tasks.some(x=>x.id===local.id&&!x.inactive));assert(!app.state.projects[0].stages[0].tasks.some(x=>x.text==='项目专属'));
 app.itemForm('task');submit({text:'共享新任务',details:'共享提醒',scope:'template'});const shared=app.stage().tasks.find(x=>x.text==='共享新任务');assert(shared.sourceId);assert(!shared.localOnly);assert(app.state.projects[0].stages[0].tasks.some(x=>x.id===shared.sourceId&&!x.done));assert(!app.state.projects[2].flows[0].stages[0].tasks.some(x=>x.sourceId===shared.sourceId&&!x.done));assert(app.stage().tasks.find(x=>x.id==='pa').done,'existing project completion is retained');
 app.stageForm();submit({title:'项目独有节点',category:'',scope:'project'});const localStage=app.stage();app.resetTemplateProgress();assert(app.project().stages.some(s=>s.id===localStage.id&&!s.inactive));assert(app.normalizeProject(app.project()).stages.some(s=>s.localOnly&&s.title===localStage.title));
 app.stageForm();submit({title:'共享节点',category:'新增分类',scope:'template'});const sourceId=app.stage().sourceId;assert(app.state.projects[0].stages.some(s=>s.id===sourceId));assert(!app.state.projects[2].flows[0].stages.some(s=>s.sourceId===sourceId));assert(app.state.projects[0].categories.includes('新增分类'));
 app.selected='ps1';const kept=app.stage().tasks.find(x=>x.id==='pa');app.state.projects[0].stages[0].tasks=app.state.projects[0].stages[0].tasks.filter(x=>x.id!=='a');app.resetTemplateProgress();assert(!kept.inactive);kept.inactive=true;assert(node('#detail').innerHTML!==undefined);app.restoreCard(app.stage(),app.stage().tasks.find(x=>x.id===kept.id));app.save();app.resetTemplateProgress();assert(app.stage().tasks.find(x=>x.id===kept.id).done);assert(app.stage().tasks.some(x=>x.id===kept.id&&!x.inactive));
 const retired=app.stage().tasks.find(x=>x.id==='pb');app.state.projects[0].stages[0].tasks=app.state.projects[0].stages[0].tasks.filter(x=>x.id!=='b');app.resetTemplateProgress();assert(!retired.inactive);retired.inactive=true;const target=app.stage().tasks.find(x=>x.id==='pb');app.restoreCard(app.stage(),target,'template');app.resetTemplateProgress();assert(target.sourceId);assert(!app.stage().tasks.find(x=>x.id===target.id).inactive);assert(!app.state.projects[2].flows[0].stages[0].tasks.some(x=>x.sourceId===target.sourceId&&!x.done));
 const stageRecord=app.stage();stageRecord.status='done';stageRecord.remark='原记录';app.state.projects[0].stages=app.state.projects[0].stages.filter(s=>s.id!==stageRecord.sourceId);app.resetTemplateProgress();const archived=app.project().stages.find(s=>s.id===stageRecord.id);assert(!archived.inactive);archived.inactive=true;app.restoreCard(archived,null,'template');app.resetTemplateProgress();const restored=app.project().stages.find(s=>s.id===stageRecord.id);assert(!restored.inactive);assert.equal(restored.status,'done');assert.equal(restored.remark,'原记录');const templateRestored=app.state.projects[0].stages.find(s=>s.id===restored.sourceId);assert.equal(templateRestored.status,'pending');assert(templateRestored.tasks.every(x=>!x.done));
}
console.log('PASS: project-only cards survive template updates, shared additions leave other projects untouched, retired cards restore without losing history');
{
 const t={id:'draw-t',name:'绘图模板',isTemplate:true,viewMode:'drawing',stages:[stage('source','原图')]},p={id:'draw-p',name:'绘图项目',activeFlow:'draw-f',flows:[{id:'draw-f',name:t.name,templateId:t.id,viewMode:'drawing',stages:[stage('original','原图',[],{sourceId:'source'})]}]};p.stages=p.flows[0].stages;
 const {app,node,listeners}=boot({projects:[t,p],current:p.id});const frame=node('#drawingFrame');const send=(items,change)=>listeners.message[0]({source:frame.contentWindow,data:{type:'flowline-drawing-state',scope:frame.dataset.scope,items,pageNotes:[],change}});
 const draw=(id,title,extra={})=>({id,title,category:'图纸',done:false,notes:'',keys:'',...extra});send([draw('original','原图'),draw('local','项目图')],{kind:'add',id:'local',scope:'project'});app.resetTemplateProgress();assert(app.project().stages.some(s=>s.id==='local'&&s.localOnly&&!s.inactive));send([draw('original','原图'),draw('local','项目图'),draw('shared','共享图',{keys:'L 直线'})],{kind:'add',id:'shared',scope:'template'});assert(app.state.projects[0].stages.some(s=>s.title==='共享图'));assert(app.state.projects[0].drawingData.items.some(i=>i.title==='共享图'&&i.keys==='L 直线'));const shared=app.project().stages.find(s=>s.id==='shared');shared.status='done';app.state.projects[0].stages=app.state.projects[0].stages.filter(s=>s.id!==shared.sourceId);app.resetTemplateProgress();const retired=app.project().stages.find(s=>s.id==='shared');assert(!retired.inactive);retired.inactive=true;send(app.project().stages.map(s=>draw(s.id,s.title,{inactive:s.id==='shared'?false:!!s.inactive,done:s.status==='done'})),{kind:'restore',id:'shared',scope:'project'});app.resetTemplateProgress();assert(app.project().stages.some(s=>s.id==='shared'&&!s.inactive&&s.localOnly&&s.status==='done'));
}
console.log('PASS: drawing mode uses the same add scopes and restores archived cards');

{
 const {app}=boot();const t=JSON.parse(JSON.stringify(template));t.stages[0].localOnly=true;t.stages[0].tasks[0].localOnly=true;const f=app.createFlow(t);assert(!f.stages[0].localOnly);assert(!f.stages[0].tasks[0].localOnly);assert.equal(f.stages[0].sourceId,t.stages[0].id);app.clearTemplateProgress(t);assert(!t.stages[0].localOnly);assert(!t.stages[0].tasks[0].localOnly);
}

{
 const {app,node}=boot({projects:[template,project],current:'p'});
 const p=app.project(),first=p.stages[0];first.status='done';
 const current=p.stages[1];current.status='active';
 current.tasks.push({...task('extra','项目临时检查'),localOnly:true,dueDate:'2020-01-01'});
 app.enterProject(p);
 assert.equal(app.selected,first.id,'reopening a project restores the saved position');
 app.enterProject(p,p.activeFlow);
 assert.equal(app.selected,current.id);
 assert.equal(app.dueTargets(p)[0].taskId,'extra');
 app.offerPromotion(current,current.tasks[0]);
 assert(node('#modalBody').innerHTML.includes('已有项目不变'));
 node('#confirmAction').onclick();
 assert(app.state.projects[0].stages[1].tasks.some(t=>t.text==='项目临时检查'&&!t.done&&!t.dueDate));
 assert.equal(app.stage().tasks[0].dueDate,'2020-01-01');
}

{
 const design={...template,name:'01设计项目流程'};
 const {app,node}=boot({projects:[design,project],current:'p'});
 app.projectForm();
 const values={name:'排期示例',projectStart:'2026-11-10',projectEnd:'2026-11-09'};
 const submit=()=>node('#modalBody').onsubmit({preventDefault(){},target:{get:k=>values[k],getAll:()=>[design.id]}});
 submit();assert.equal(app.state.projects.length,2);
 values.projectEnd='2026-12-20';submit();
 const created=app.project();assert.equal(created.projectEnd,values.projectEnd);assert(created.flows[0].isDesign);
 const imported=app.normalizeProject(created);assert.equal(imported.projectStart,values.projectStart);assert(imported.flows[0].isDesign);
}

{
 const p={id:'m',name:'主材待定清单',stages:[stage('a','分类甲',[task('x','材料甲',true,'第一次看'),task('y','材料乙',false,'第二次看')]),stage('b','分类乙',[task('z','材料丙',false,'')])]};
 const {node}=boot({projects:[p],current:'m'});
 assert.match(node('#routeCanvas').innerHTML,/已定 1 · 未定 1 · 共 2 项/);
 node('#sampleRound').onchange({target:{value:'第二次看'}});
 assert.match(node('#detail').innerHTML,/材料乙/);assert.doesNotMatch(node('#detail').innerHTML,/材料甲/);
 assert.match(node('#routeCanvas').innerHTML,/已定 0 · 未定 1 · 共 1 项/);assert.doesNotMatch(node('#routeCanvas').innerHTML,/分类乙/);
 node('#sampleRound').onchange({target:{value:'未指定轮次'}});
 assert.match(node('#detail').innerHTML,/材料丙/);
}

{
 const p={id:'p-trash',name:'项目',activeFlow:'f-trash',flows:[{id:'f-trash',name:'清单',stages:[stage('s-trash','节点',[task('t-trash','事项')])]}]};p.stages=p.flows[0].stages;
 const {app}=boot({projects:[p],current:p.id});const f=app.project().flows[0],s=f.stages[0];
 assert(app.trashStore('小项',s.tasks[0],{projectId:p.id,flowId:f.id,stageId:s.id,index:0}));s.tasks=[];assert(app.trashRestore(app.trashRead()[0].id));assert.equal(s.tasks[0].text,'事项');
 assert(app.trashStore('清单',f,{projectId:p.id,index:0}));app.project().flows=[];app.project().activeFlow=null;app.project().stages=[];assert(app.trashRestore(app.trashRead()[0].id));assert.equal(app.project().activeFlow,'f-trash');assert.equal(app.project().stages[0].tasks[0].text,'事项');
}

{
 const {app}=boot({projects:[project],current:'p'});const incoming=JSON.parse(JSON.stringify(app.state));incoming.trash=[{id:'remote-trash',kind:'小项',projectId:'p',flowId:'f',stageId:'ps1',item:task('deleted','同步的已删除事项')}];
 app.applyCloudWorkspace(incoming);assert.equal(app.trashRead()[0].item.text,'同步的已删除事项');assert(app.trashRestore('remote-trash'));assert(app.project().stages[0].tasks.some(t=>t.id==='deleted'));assert.equal(app.trashRead().length,0);
}
{
 const template={id:'tpl',name:'设计项目流程',isTemplate:true,stages:[stage('template-s','阶段')]};
 const active={id:'bp',name:'备份项目',activeFlow:'bf',flows:[{id:'bf',name:'设计项目流程',templateId:'tpl',stages:[stage('bs','阶段',[task('live','现有')])]}]};active.stages=active.flows[0].stages;
 const deletedProject={id:'deleted-project',name:'已删除项目',stages:[stage('deleted-s','原节点')]};
 const raw={workspaceBackup:2,projects:[template,active],trash:[{id:'trash-task',kind:'小项',projectId:'bp',flowId:'bf',stageId:'bs',item:task('lost','遗失内容')},{id:'trash-flow',kind:'清单',projectId:'bp',item:{id:'removed-flow',name:'已删清单',stages:[stage('fs','内容')]}},{id:'trash-project',kind:'项目',item:deletedProject},{id:'trash-child',kind:'节点',projectId:'deleted-project',item:stage('removed-stage','已删除节点')}]};
 const {app}=boot({projects:[project],current:'p'});app.importWorkspaceBackup(raw);const imported=app.state.projects.find(p=>p.name==='备份项目'),importedTemplate=app.state.projects.find(p=>p.name==='设计项目流程');assert.equal(imported.flows[0].templateId,importedTemplate.id);const record=app.trashRead().find(e=>e.item.id==='lost');assert.equal(record.projectId,imported.id);assert.equal(record.flowId,imported.flows[0].id);assert(app.trashRestore(record.id));assert(app.project().stages[0].tasks.some(t=>t.id==='lost'));const flow=app.trashRead().find(e=>e.item.name==='已删清单');assert(app.trashRestore(flow.id));assert(app.project().flows.some(f=>f.name==='已删清单'));const removed=app.trashRead().find(e=>e.item.name==='已删除项目');assert(app.trashRestore(removed.id));const child=app.trashRead().find(e=>e.item.title==='已删除节点');assert.equal(child.projectId,app.project().id);assert(app.trashRestore(child.id));assert(app.project().stages.some(s=>s.id==='removed-stage'));
}
{
 const {app}=boot();const stages=[stage('a','已完成',[],{planStart:'2026-12-30',dueDate:'2027-01-02',status:'done'}),stage('b','部分',[],{planStart:'2026-02-28'}),stage('c','空日期'),stage('d','停用',[],{planStart:'2026-03-01',inactive:true})];assert.equal(app.shiftDates(stages,'a',2),2);assert.equal(stages[0].planStart,'2027-01-01');assert.equal(stages[0].dueDate,'2027-01-04');assert.equal(stages[1].planStart,'2026-03-02');assert.equal(stages[2].planStart,undefined);assert.equal(stages[3].planStart,'2026-03-01');assert.equal(app.shiftDate('2028-02-28',1),'2028-02-29');assert.throws(()=>app.shiftDates(stages,'a',0));stages[1].planStart='invalid';const before=stages[0].planStart;assert.throws(()=>app.shiftDates(stages,'a',3));assert.equal(stages[0].planStart,before);
}
{
 const p={id:'mat',name:'主材待定清单',stages:[stage('one','分类',[task('a','已定材料',true,'第一次看'),task('b','未定材料',false,'第一次看')]),stage('two','全部未定',[task('c','其他',false,'第二次看')])]};const {node}=boot({projects:[p],current:p.id});node('#materialStatus').onchange({target:{value:'done'}});assert.match(node('#detail').innerHTML,/已定材料/);assert.doesNotMatch(node('#detail').innerHTML,/未定材料/);assert.doesNotMatch(node('#routeCanvas').innerHTML,/全部未定/);node('#materialStatus').onchange({target:{value:'pending'}});assert.match(node('#detail').innerHTML,/未定材料/);assert.doesNotMatch(node('#detail').innerHTML,/已定材料/);
}
{
 const source={id:'material-template',name:'04主材待定清单',isTemplate:true,stages:[stage('ms','主材',[task('mt','瓷砖')])]};
 const p={id:'pp',name:'项目',activeFlow:'construction',flows:[{id:'construction',name:'03装修准备事项',stages:[stage('tile','贴砖')]},{id:'materials',name:'04主材待定清单',templateId:'material-template',stages:[stage('mstage','主材',[{...task('mitem','瓷砖'),sourceId:'mt',purchase:{brand:'品牌甲',model:'型号',price:'100',vendor:'商家',url:'https://example.com'}}],{sourceId:'ms'})]}]};p.stages=p.flows[0].stages;p.stages[0].materialLinks=[{flowId:'materials',stageId:'mstage',taskId:'mitem',name:'瓷砖'}];
 const {app,node}=boot({projects:[source,p],current:'pp'});app.enterProject(app.project(),'construction');assert.equal(app.projectMaterials(app.project())[0].done,false);assert.match(app.materialLinksPanel(app.project().stages[0]),/未定/);app.project().flows[1].stages[0].tasks[0].done=true;assert.match(app.materialLinksPanel(app.project().stages[0]),/已定/);app.resetTemplateProgress();assert.equal(app.project().flows[1].stages[0].tasks[0].purchase.brand,'品牌甲');assert.equal(app.project().stages[0].materialLinks[0].taskId,'mitem');
 const copy=app.normalizeProject(app.project());assert.equal(copy.flows[1].stages[0].tasks[0].purchase.brand,'品牌甲');assert.equal(copy.flows[0].stages[0].materialLinks[0].flowId,copy.flows[1].id);
 const raw={workspaceBackup:2,projects:[source,app.project()],trash:[]},prepared=app.prepareWorkspaceBackup(raw),restored=prepared.projects.find(q=>q.name==='项目');assert.equal(restored.flows[0].stages[0].materialLinks[0].flowId,restored.flows[1].id);assert.equal(restored.flows[1].stages[0].tasks[0].purchase.brand,'品牌甲');
 node('#moreBtn').onclick();node('#archiveProject').onclick();assert.equal(app.project().archived,true);assert.match(node('#projects').innerHTML,/已归档/);assert.equal(app.normalizeProject(app.project()).archived,true);node('#moreBtn').onclick();node('#archiveProject').onclick();assert.equal(app.project().archived,false);
}
{
 const estimate={id:'estimate-project',name:'装修项目',viewMode:'estimate',stages:[
  stage('costs','基础施工',[
   {...task('included','墙面',true),estimate:{unit:'㎡',price:'25',qty:'4',actualPrice:'80',actualQty:'2'}},
   {...task('excluded','地面'),estimate:{unit:'㎡',price:'900',qty:'1'}}
  ])
 ]};
 const {node,stored}=boot({projects:[estimate],current:estimate.id});
 const table=node('#estimateView').innerHTML;
 assert.match(table,/data-estimate-total>预估合计 ¥100</);
 assert.match(table,/data-estimate-key="qty"/);
 assert.doesNotMatch(table,/实际|data-estimate-key="actual/);
 assert.equal(stored().projects[0].stages[0].tasks[0].estimate.actualPrice,'80');
 const template={...estimate,id:'estimate-template',isTemplate:true};
 const templateView=boot({projects:[template],current:template.id});
 assert.match(templateView.node('#estimateView').innerHTML,/data-estimate-key="qty"[^>]+value="4"/);
 assert.doesNotMatch(templateView.node('#estimateView').innerHTML,/data-estimate-key="actual/);
 assert.equal(templateView.app.createFlow(templateView.app.project()).stages[0].tasks[0].estimate.qty,'4');
}
{
 const estimate={id:'estimate-grouped',name:'装修预估',viewMode:'estimate',stages:[
  stage('labor','水电 · 人工',[{...task('labor-item','电工',true),estimate:{price:'100',qty:'2'}}]),
  stage('materials','水电 · 材料',[{...task('material-item','水管',true),estimate:{price:'50',qty:'3'}}]),
  stage('paint','油漆')
 ]};
 const {node,stored}=boot({projects:[estimate],current:estimate.id});
 const table=node('#estimateView').innerHTML;
 assert.match(table,/<h3>水电<\/h3>[\s\S]*?value="人工"[\s\S]*?value="材料"/);
 assert.match(table,/data-estimate-total>预估合计 ¥350</);
 assert.match(table,/data-estimate-labor>¥200</);
 assert.match(table,/data-estimate-materials>¥150</);
 assert.match(table,/data-estimate-category-total="水电">分类合计 ¥350</);
 assert.match(table,/data-estimate-subtotal>小计 ¥200</);
 assert.equal(stored().projects[0].stages[1].title,'水电 · 材料');
 const clickTotal=scope=>node('#estimateView').onclick({target:{closest:selector=>selector==='button'?{
  dataset:{estimateDetails:scope},closest:()=>null
 }:null}});
 clickTotal('labor');
 assert.match(node('#modalBody').innerHTML,/人工合计 · ¥200[\s\S]*电工/);
 assert.doesNotMatch(node('#modalBody').innerHTML,/水管/);
 clickTotal('materials');
 assert.match(node('#modalBody').innerHTML,/材料合计 · ¥150[\s\S]*水管/);
 assert.doesNotMatch(node('#modalBody').innerHTML,/电工/);
}
{
 const source={id:'optional-template',name:'施工模板',isTemplate:true,stages:[stage('original','施工',[task('original-a','本次不做'),task('original-b','需完成')])]};
 const instance={id:'optional-flow',name:source.name,templateId:source.id,stages:[stage('copied','施工',[
  {...task('copy-a','本次不做'),sourceId:'original-a',dueDate:'2020-01-01'},
  {...task('copy-b','需完成',true),sourceId:'original-b'}
 ],{sourceId:'original'})]};
 const p={id:'optional-project',name:'施工项目',activeFlow:instance.id,flows:[instance],stages:instance.stages};
 const {app,node,stored}=boot({projects:[source,p],current:p.id});
 const toggle=()=>node('.workbody').onclick({target:{closest:selector=>selector==='[data-task-need]'?{dataset:{taskNeed:'copy-a'}}:null}});
 assert.equal(app.progressInfo(app.project().stages).percent,50);
 toggle();
 assert.match(node('#detail').innerHTML,/data-toggle-deferred aria-expanded="false"/);
 assert.doesNotMatch(node('#detail').innerHTML,/data-drag-task="copy-a"/);
 node('.workbody').onclick({target:{closest:selector=>selector==='[data-toggle-deferred]'?{}:null}});
 assert.match(node('#detail').innerHTML,/data-toggle-deferred aria-expanded="true"/);
 assert.match(node('#detail').innerHTML,/task-tile not-needed/);
 assert.match(node('#detail').innerHTML,/data-drag-task="copy-b"[\s\S]*task-deferred-heading[\s\S]*data-drag-task="copy-a"/);
 assert.match(node('#detail').innerHTML,/恢复使用 本次不做/);
 assert.equal(app.progressInfo(app.project().stages).percent,100);
 assert.equal(app.dueTargets(app.project()).length,0);
 assert.equal(stored().projects[1].stages[0].tasks[0].notNeeded,true);
 app.resetTemplateProgress();
 assert.equal(app.project().stages[0].tasks[0].notNeeded,true);
 assert.equal(app.state.projects[0].stages[0].tasks[0].notNeeded,undefined);
 toggle();
 assert.equal(app.progressInfo(app.project().stages).percent,50);
 assert.equal(stored().projects[1].stages[0].tasks[0].notNeeded,undefined);
 assert.match(node('#detail').innerHTML,/data-drag-task="copy-a"[\s\S]*data-drag-task="copy-b"/);
 assert.doesNotMatch(node('#detail').innerHTML,/task-deferred-heading/);
}
{
 const p={id:'edit-history',name:'装修项目',stages:[stage('s-history','开工',[task('history-task','交底')],{planStart:'2026-11-28'})]};
 const {app,node,stored}=boot({projects:[p],current:p.id});
 assert.match(node('#detail').innerHTML,/修改节点后会在这里留下记录/);
 node('#detail').onchange({target:{id:'stagePlanStart',value:'2026-11-30'}});
 assert.match(node('#detail').innerHTML,/编辑记录[\s\S]*计划开始 2026-11-28 → 2026-11-30/);
 node('#detail').oninput({target:{id:'stageRemark',value:'交底'}});
 node('#detail').oninput({target:{id:'stageRemark',value:'交底已约时间'}});
 const saved=stored().projects[0].stages[0];
 assert.equal(saved.editHistory.length,2);
 assert.equal(saved.editHistory[1].summary,'编辑阶段备注');
 assert(Number.isFinite(Date.parse(saved.editHistory[1].at)));
 app.undoChange();
 const undone=stored().projects[0].stages[0];
 assert.equal(undone.remark,'');
 assert.equal(undone.editHistory.length,3);
 assert.match(undone.editHistory[2].summary,/撤销 · 编辑阶段备注/);
 assert.equal(app.normalizeProject(app.project()).stages[0].editHistory.length,3);
 assert.equal(app.clearTemplateProgress(app.normalizeProject(app.project())).stages[0].editHistory,undefined);
}
{
 const active={id:'search-active',name:'当前施工清单',stages:[stage('stage-a','交底',[{...task('task-a','待查词'),notNeeded:true}])]};
 const other={id:'search-other',name:'其他清单',stages:[stage('stage-b','其他节点',[task('task-b','其他待查词')])]};
 const p={id:'search-project',name:'施工项目',activeFlow:active.id,flows:[active,other],stages:active.stages};
 const {app,node}=boot({projects:[p],current:p.id});app.enterProject(app.project(),active.id);
 node('#checklistSearchBtn').onclick();
 assert.match(node('#modalBody').innerHTML,/搜索 · 当前施工清单/);
 const input=node('#globalSearchInput');
 input.value='待查词';input.oninput();
 assert.match(node('#searchResults').innerHTML,/本项目不需要/);
 assert.doesNotMatch(node('#searchResults').innerHTML,/其他待查词/);
 input.onkeydown({key:'Enter',preventDefault(){}});
 assert.match(node('#detail').innerHTML,/data-toggle-deferred aria-expanded="true"/);
 assert.match(node('#detail').innerHTML,/data-drag-task="task-a"/);
}

{
 const design={id:'design',name:'A 设计',stages:[stage('empty-stage','空节点')]};
 const work={id:'work',name:'B 施工',stages:[stage('work-now','施工进行中',[task('first','先做这项')],{status:'active'}),stage('work-later','查看过的节点',[task('later','后续事项')])]};
 const primary={id:'primary',name:'主要项目',activeFlow:design.id,flows:[design,work],stages:design.stages};
 const secondary={id:'secondary',name:'另一个项目',stages:[stage('other-stage','另一项目节点')]};
 const browser=new Map(),seed={projects:[primary,secondary],current:secondary.id};
 const {app,node,stored}=boot(seed,undefined,browser);
 const open=id=>app.enterProject(app.state.projects.find(project=>project.id===id));
 open(primary.id);
 assert.equal(app.project().activeFlow,work.id,'first visit prefers a checklist with actual pending tasks');
 assert.equal(app.selected,'work-now');
 node('.workbody').onclick({target:{closest:selector=>selector==='[data-stage]'?{dataset:{stage:'work-later'}}:null}});
 open(secondary.id);
 open(primary.id);
 assert.equal(app.selected,'work-later','returning to a project restores the previously opened stage');
 const reloaded=boot(stored(),'#',browser);
 reloaded.app.enterProject(reloaded.app.project());
 assert.equal(reloaded.app.selected,'work-later','the position persists through reload');
 assert.match(node('#totalProgress').innerHTML,/list-progress-link[^>]*data-nav-flow="design"[^>]*data-nav-stage="empty-stage"/);
 node('#totalProgress').onclick({target:{closest:()=>({dataset:{navProject:primary.id,navFlow:design.id,navStage:'empty-stage',navDetail:''}})}});
 assert.equal(app.project().activeFlow,design.id);
 assert.equal(app.selected,'empty-stage');
 app.project().stages[0].inactive=true;
 open(secondary.id);
 open(primary.id);
 assert.equal(app.selected,'work-now','a retired saved stage falls back to a checklist with pending work');
 console.log('PASS: project position persists independently, and progress links open their own checklist');
}

{
 const design={id:'design',name:'设计项目流程',stages:[
  stage('one','初次沟通'),stage('two','现场量尺',[],{status:'done'}),stage('three','平面方案')
 ]};
 const materials={id:'materials',name:'主材待定清单',stages:[stage('tiles','瓷砖')]};
 const p={id:'mixed',name:'混合项目',sourceTemplateName:'设计项目流程、主材待定清单',flows:[design,materials],activeFlow:design.id,stages:design.stages};
 const {app,node}=boot({projects:[p],current:p.id});
 assert.equal(node('#roundControl').hidden,true);
 node('#onlyUnfinished').onchange({target:{checked:true}});
 assert.match(node('#detail').innerHTML,/data-stage="three"[^>]*aria-label="下一节点"/);
 node('.workbody').onclick({target:{closest:selector=>selector==='[data-stage]'?{dataset:{stage:'three'}}:null}});
 assert.equal(app.selected,'three');
 assert.match(node('#detail').innerHTML,/data-stage="one"[^>]*aria-label="上一节点"/);
 app.enterProject(app.project(),materials.id);
 assert.equal(node('#roundControl').hidden,false);
 assert.match(node('#totalProgress').innerHTML,/aria-current="true"[^>]*data-nav-flow="materials"/);
}

{
 const tasks=[{...task('due','到期'),dueDate:'2026-12-12'},{...task('skip','不需要'),notNeeded:true,dueDate:'2026-12-11'},{...task('checked','完成',true),dueDate:'2026-12-12'}];
 const first={id:'first',name:'项目一',stages:[stage('a','已完成',[],{status:'done'}),stage('b','施工',tasks,{planStart:'2026-12-12'})]};
 const second={id:'second',name:'项目二',stages:[stage('c','选材',[],{dueDate:'2026-12-11'})]};
 const {app,node}=boot({projects:[first,second,{...second,id:'old',archived:true},{...second,id:'template',isTemplate:true}],current:'first'});
 const today=app.todayItems(new Date(2026,11,12));
 assert.deepEqual(Array.from(today,item=>item.title),['选材','到期','施工']);
 app.navigateTo({projectId:'first',stageId:'a'});
 assert.match(node('#detail').innerHTML,/进入下一节点/);
 app.jumpFromHere(today[0]);
 assert.equal(app.selected,'c');
 app.returnToSource();
 assert.equal(app.selected,'a');
 assert.equal(app.project().id,'first');
}
{
 const {app}=boot({projects:[template,project],current:'t'});
 const t=app.project(),p=app.state.projects[1];
 t.viewMode='drawing';
 t.drawingData={items:t.stages.map(s=>({id:s.id,title:s.title,keys:'A',notes:'',done:false})),pageNotes:[{title:'旧备注',rows:[['','']]}]};
 const old=app.createFlow(t);p.flows.push(old);
 old.stages[0].status='done';old.stages[0].remark='项目备注';
 const saved=JSON.stringify(p.flows);
 t.name='新版';t.stages[0].title='新图名';t.stages.reverse();t.drawingData.items[0].keys='B';t.drawingData.pageNotes[0].title='新备注';
 app.save();
 assert.equal(JSON.stringify(p.flows),saved);
 const next=app.createFlow(t);
 assert.notEqual(next.id,old.id);
 assert.equal(next.stages[1].title,'新图名');
 assert.equal(next.stages[1].status,'pending');
 assert.equal(next.drawingData.pageNotes[0].title,'新备注');
 assert.equal(next.drawingData.items[0].keys,'B');
 assert.equal(JSON.stringify(p.flows),saved);
 console.log('PASS: existing projects are independent snapshots, re-adding gets latest drawings and notes');
}
{
 const extras=new Map();
 const {app,node}=boot({projects:[template,project],current:'p'},null,extras);
 const before=app.state;
 app.keepMissing(before,{projects:[template],trash:[{kind:'项目',item:project}]});
 assert(!extras.has('flowline.missing-projects.v1'));
 app.keepMissing(before,{projects:[template]});
 const copies=JSON.parse(extras.get('flowline.missing-projects.v1'));
 assert.equal(copies.length,1);
 const rows=app.recoveryChoices([{projects:[template,project],at:1}],copies);
 assert.equal(rows.length,1);
 assert(rows[0].exists);
 const copy=app.recoveryCopy(rows[0].project);
 assert.equal(copy.name,'项目（恢复副本）');
 assert.equal(copy.flows[0].stages[0].remark,'保留备注');
 assert(copy.flows[0].stages[0].tasks[0].done);
 app.cloudRecovery();
 assert(node('#recoveryRows').innerHTML.includes('预览恢复'));
 assert.equal(app.state.projects.length,2);
}
