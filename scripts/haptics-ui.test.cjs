const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
if (!process.versions.electron) { const env = {...process.env}; delete env.ELECTRON_RUN_AS_NODE; const result = require('node:child_process').spawnSync(require('electron'), [__filename], {env, stdio:'inherit',windowsHide:true});process.exit(result.status ?? 1); }
const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-haptics-'))); app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
  const win = new BrowserWindow({show:false,width:700,height:1000,webPreferences:{offscreen:true,backgroundThrottling:false}});
  const run = code => win.webContents.executeJavaScript(code, true);
  const settle = () => new Promise(resolve=>setTimeout(resolve,100));
  const click = async selector => {
    const point = await run(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('Missing target');el.scrollIntoView({block:'center'});const b=el.getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)};})()`);
    win.webContents.sendInputEvent({type:'mouseMove',...point}); win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});await settle();
  };
  const expect = async (type,label) => {const calls=await run('window.hapticCalls.splice(0)'); if(JSON.stringify(calls)!==JSON.stringify(type?[type]:[]))throw Error(label+': '+JSON.stringify(calls)); console.log('PASS: '+label);};
  try {
    await win.loadFile(path.join(__dirname,'../src/index.html'));
    await run(`localStorage.setItem('lets-todo.tasks.v1',JSON.stringify([{id:'haptic-task',title:'Haptic test',completed:false,dueDate:null,subtasks:[]}]))`);
    const loaded=new Promise(resolve=>win.webContents.once('did-finish-load',resolve));win.reload();await loaded;
    await run(`window.hapticCalls=[];window.confirm=()=>true;Object.defineProperty(document,'hidden',{get:()=>false,configurable:true});window.letsTodo={...window.letsTodo,companion:{haptic:async({type})=>{window.hapticCalls.push(type);return {performed:true};}}};void 0;`);
    await run(fs.readFileSync(path.join(__dirname,'../src/haptics.js'),'utf8'));
    await click('#task-filter-button'); await expect('light','Navigation gives one light pulse');
    await click('#task-filter-button'); await expect('light','Closing filters gives one pulse');
    await click('.task[data-id="haptic-task"] .task-check');await expect('success','Completion overrides generic click; no double pulse');
    await click('.task[data-id="haptic-task"] .task-title');await expect('light','Opening task card');
    await click('#task-detail-menu > summary');await expect('light','Opening task actions');
    await click('#task-detail-delete');await expect('light','Opening deletion confirmation');
    await click('#record-delete-dialog [value="delete"]');await expect('delete','Confirmed deletion gives one distinct pulse');
    await run(`localStorage.setItem('lets-todo.tasks.v1',JSON.stringify([{id:'remote',title:'Remote task',completed:false,subtasks:[]}]));window.dispatchEvent(new StorageEvent('storage',{key:'lets-todo.tasks.v1',newValue:localStorage.getItem('lets-todo.tasks.v1')}));window.dispatchEvent(new CustomEvent('lets-todo:data-changed',{detail:{source:'sync'}}));`);await settle();await expect(null,'Remote sync stays silent even just after a click');
    await click('#task-title');await expect(null,'Editing field does not pulse on focus');
    win.webContents.sendInputEvent({type:'char',keyCode:'A'});await settle();await expect(null,'Typing does not vibrate');
    win.webContents.sendInputEvent({type:'keyDown',keyCode:'ENTER'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'ENTER'});await settle();await expect('success','Adding task from keyboard gives success feedback');
    app.exit(0);
  }catch(error){console.error(error);app.exit(1);}
});
