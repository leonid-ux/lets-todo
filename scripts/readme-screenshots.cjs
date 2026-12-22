const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = path.join(__dirname, '..');
if (!process.versions.electron) {
  const env = {...process.env}; delete env.ELECTRON_RUN_AS_NODE;
  process.exit(require('node:child_process').spawnSync(require('electron'), [__filename], {env, stdio:'inherit', windowsHide:true}).status ?? 1);
}
const {app, BrowserWindow} = require('electron');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-readme-'));
app.setPath('userData', profile);
app.disableHardwareAcceleration();
const out = path.join(root, 'docs', 'screenshots');
const sleep = n => new Promise(resolve => setTimeout(resolve, n));
app.whenReady().then(async () => {
  const win = new BrowserWindow({show:false, width:1600,height:1080, webPreferences:{offscreen:true, backgroundThrottling:false, contextIsolation:true}});
  const load = () => win.loadFile(path.join(root, 'src', 'index.html'));
  const run = code => win.webContents.executeJavaScript(code, true);
  const snap = async name => {
    await sleep(600);
    await run(`document.fonts.ready.then(() => true)`);
    const details = await run(`({lang:document.documentElement.lang,theme:document.documentElement.dataset.theme,width:innerWidth,height:innerHeight,visibleText:document.body.innerText.slice(0,1600)})`);
    if (details.lang !== 'en' || /[А-Яа-яЁё]/u.test(details.visibleText)) throw new Error('Expected English content: '+details.visibleText);
    const pic = await win.webContents.capturePage();
    if (pic.isEmpty()) throw new Error('Empty screenshot '+name);
    fs.mkdirSync(out,{recursive:true}); fs.writeFileSync(path.join(out,name+'.png'),pic.toPNG());
    console.log(name, pic.getSize(), details.theme, details.visibleText.replace(/\s+/g,' '));
  };
  try {
    await load();
    await run(`(()=>{
      localStorage.clear(); localStorage.setItem('lets-todo.ui.language','en');localStorage.setItem('lets-todo.ui.theme','dark');
      const day = offset => {const d=new Date();d.setDate(d.getDate()+offset);return d.toLocaleDateString('sv-SE');};
      const at = (offset,h,m=0) => new Date(day(offset)+'T'+String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':00').getTime();
      const task = (id,title,offset,extra={})=>({id,title,dueDate:day(offset),completed:false,inputParsed:true,createdAt:at(-12,10),...extra});
      localStorage.setItem('lets-todo.profile.v1',JSON.stringify([{id:'profile',name:'Alex Morgan',emoji:'🌿'}]));
      localStorage.setItem('lets-todo.tasks.v1',JSON.stringify([
        task('design','Review landing page',0,{dueTime:'10:00',priority:'important',tags:['design'],description:'Review the first draft and send feedback.',subtasks:[{id:'a',title:'Check typography and spacing',completed:true},{id:'b',title:'Review mobile layout',completed:false}]}),
        task('meeting','Team catch-up',0,{dueTime:'12:00',tags:['work']}),
        task('reply','Reply to project brief',-1,{priority:'urgent',tags:['work']}),
        task('book','Return library books',2,{tags:['personal']}),
        task('plan','Plan next week',3,{tags:['work']}),
        task('walk','Book a weekend trip',4,{tags:['personal']}),
        task('notes','Send meeting notes',0,{completed:true,completedAt:at(0,8),tags:['work']})
      ]));
      localStorage.setItem('lets-todo.habits.v1',JSON.stringify([
        {id:'water',name:'Drink water',type:'habit',goal:5,icon:'habit-water',color:'#3aa8ff',createdAt:day(-28),dueTime:'09:00'},
        {id:'read',name:'Read a book',type:'habit',goal:1,icon:'habit-book',color:'#35c78a',createdAt:day(-28)}
      ]));
      localStorage.setItem('lets-todo.habit-history.v1',JSON.stringify({water:{[day(0)]:3,[day(-1)]:5,[day(-2)]:4},read:{[day(-1)]:1,[day(-2)]:1}}));
      localStorage.setItem('lets-todo.timers.v1',JSON.stringify([{id:'focus',type:'timer',name:'Deep work',color:'#718dff',icon:'clock',createdAt:day(-28),showInHabitWidget:true}]));
      const sessions=[];for(let i=0;i<7;i++){const start=at(-i,7,30),minutes=[35,52,25,70,42,18,56][i];sessions.push({id:'s'+i,timerId:'focus',startedAt:start,endedAt:start+minutes*60000,duration:minutes*60000});}
      localStorage.setItem('lets-todo.timer-sessions.v1',JSON.stringify(sessions));
    })()`);
    await load(); await sleep(450);
    await snap('windows-home');
    await run(`document.querySelector('.task[data-id="design"] .task-title').click()`);
    await snap('windows-task');
    await run(`document.querySelector('#task-detail-close').click();localStorage.setItem('lets-todo.ui.theme','light')`);
    win.setContentSize(390,900);
    await load(); await run(`document.documentElement.classList.add('platform-android')`);
    await snap('android-home');
    await run(`window.letsTodoOpenHabitDetail('focus')`);
    await snap('android-timer');
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
