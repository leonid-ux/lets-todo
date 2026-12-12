const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
if (!process.versions.electron) { const env = {...process.env}; delete env.ELECTRON_RUN_AS_NODE; const result = require('node:child_process').spawnSync(require('electron'), [__filename], {env, stdio:'inherit', windowsHide:true}); process.exit(result.status ?? 1); }
const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-companion-'))); app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({show:false,webPreferences:{offscreen:true,backgroundThrottling:false}});
  try {
    await win.loadFile(path.join(__dirname, '../src/index.html'));
    await win.webContents.executeJavaScript(`(() => {const date=new Date();const pad=n=>String(n).padStart(2,'0');const today=[date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join('-');localStorage.setItem('lets-todo.tasks.v1',JSON.stringify([{id:'once',title:'Одна задача',completed:false,dueDate:null},{id:'repeat',title:'Повтор',completed:false,dueDate:today,recurrence:{type:'daily'}},{id:'started',title:'Активная задача',completed:false,startedAt:Date.now()}]));})()`);
    await win.reload(); await new Promise(resolve=>win.webContents.once('did-finish-load',resolve));
    const result = await win.webContents.executeJavaScript(`(() => {try {
      const assert=(ok,message)=>{if(!ok)throw Error(message);};const tasks=()=>JSON.parse(localStorage.getItem('lets-todo.tasks.v1'));const find=id=>tasks().find(task=>task.id===id);
      const once={id:'action-once',taskId:'once',dueDate:null}; window.letsTodoTaskBridge.applyWidgetActions([once]); assert(find('once').completed,'Widget completion not applied');
      const date=find('repeat').dueDate, action={id:'action-repeat',taskId:'repeat',dueDate:date}; window.letsTodoTaskBridge.applyWidgetActions([action]);
      assert(find('repeat').dueDate!==date && find('repeat').completionHistory.length===1,'Recurring occurrence not advanced');
      window.letsTodoTaskBridge.applyWidgetActions([action,{...action,id:'stale-action'}]);assert(find('repeat').completionHistory.length===1,'Stale widget completed another occurrence');
      document.querySelector('.task[data-id="started"] .task-title').click();
      const pause=document.getElementById('task-detail-pause');
      assert(!pause.hidden && !document.getElementById('task-detail-start'),'Only an existing started task can be paused');
      pause.click();assert(!find('started').startedAt && pause.hidden,'Pause is saved and action disappears');
      return 'PASS: widget completion, recurring-task advancement, duplicate and stale actions, existing task can still be paused';
    }catch(error){return {failure:error.stack};}})()`);
    if(result.failure)throw Error(result.failure); console.log(result); app.exit(0);
  } catch(error) {console.error(error);app.exit(1);}
});
