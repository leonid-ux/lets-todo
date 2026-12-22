const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {execFileSync,spawnSync}=require('node:child_process');
if(!process.versions.electron){
  process.exit(spawnSync(require('electron'),[__filename],{stdio:'inherit',windowsHide:true}).status??1);
}
const {app,BrowserWindow}=require('electron');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'lets-todo-widget-preview-'));
app.setPath('userData',temp);
app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
  const window=new BrowserWindow({show:false,width:1440,height:1000,webPreferences:{offscreen:true,contextIsolation:true}});
  try{
    const file=path.join(temp,'preview.html');
    execFileSync(process.execPath,[path.join(__dirname,'widget-preview.cjs'),file],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1'}});
    await window.loadFile(file);
    const result=await window.webContents.executeJavaScript(`(()=>{
      const all=(selector,root=document)=>[...root.querySelectorAll(selector)];
      const check=(v,why)=>{if(!v)throw Error(why)};
      const sections=all('.section:not(.notifications-section)');check(sections.length===2,'two widget types');
      check(all('.native').length===10,'ten widget examples');
      const cards=all('.notification-card');
      check(cards.length===17,'17 Android notification states');
      check(cards[0].querySelector('.notification-body').textContent==='Начало в 14:00 · напоминание за 30 мин','real reminder text');
      check(cards[0].querySelectorAll('.notification-actions span').length===3,'reminder actions');
      check(cards[3].querySelectorAll('.notification-actions span').length===2,'blocked subtasks omit complete');
      const overdue=cards[8],expand=overdue.querySelector('.notification-expand');
      check(overdue.querySelector('.notification-body').textContent.includes('Ещё задач: 2'),'expanded overdue');
      expand.click();check(!overdue.querySelector('.notification-body').textContent.includes('Ещё задач: 2'),'collapsed overdue');
      expand.click();
      const task=sections[0].querySelectorAll('.native')[2],habit=sections[1].querySelectorAll('.native')[2];
      check(getComputedStyle(task.querySelector('[data-android-id=widget_surface_image]')).borderRadius==='24px','radius from XML');
      check(getComputedStyle(task.querySelector('[data-android-id=widget_content]')).padding==='16px','padding from XML');
      const title=task.querySelector('[data-android-id=widget_title]'),date=task.querySelector('[data-android-id=widget_date]'),plus=task.querySelector('[data-android-id=widget_add]');
      check(title.parentElement===date.parentElement,'title/date share one group');
      const a=title.parentElement.getBoundingClientRect(),b=plus.getBoundingClientRect();
      check(Math.abs((a.top+a.bottom-b.top-b.bottom)/2)<1,'header vertically centered with plus');
      check(getComputedStyle(habit.querySelector('[data-android-id=widget_content]')).padding==='16px','habit padding');
      check(all('[data-android-id=widget_task_title]',task).length===5,'provider row limit');
      check(all('[data-android-id=habit_widget_name]',habit).length===4&&all('[data-android-id=timer_widget_name]',habit).length===2,'habit rows');
      const before=task.querySelector('[data-android-id=widget_task_title]').textContent;
      task.querySelector('[data-android-id=widget_complete]').click();
      check(sections[0]!==document.querySelector('.section'),'re-render');
      const expanded=document.querySelectorAll('.section')[0].querySelectorAll('.native')[2];
      check(Array.from(expanded.querySelectorAll('[data-android-id=widget_task_title]')).at(-1).textContent===before && expanded.querySelector('[data-android-id=widget_check_icon] svg'),'checked feedback simulated');
      const h=document.querySelectorAll('.section')[1].querySelectorAll('.native')[2];
      check(h.querySelector('[data-android-id=habit_widget_count]').textContent==='2/5','initial count');
      h.querySelector('[data-android-id=habit_widget_mark]').click();
      check(document.querySelectorAll('.section')[1].querySelectorAll('.native')[2].querySelector('[data-android-id=habit_widget_count]').textContent==='3/5','increment simulated');
      const empty=document.querySelectorAll('.section')[0].querySelectorAll('.native')[3];
      check(getComputedStyle(empty.querySelector('[data-android-id=widget_empty]')).display!=='none','empty task state');
      return 'OK: layout, row limits, empty states and demo interactions';
    })()`);
    assert.match(result,/^OK/); console.log(result);
    const resized=await window.webContents.executeJavaScript("(()=>{const g=document.querySelector('.resize-grip');g.setPointerCapture=()=>{};g.dispatchEvent(new PointerEvent('pointerdown',{button:0,clientX:100,clientY:100,pointerId:1}));g.dispatchEvent(new PointerEvent('pointermove',{clientX:148,clientY:164,pointerId:1}));g.dispatchEvent(new PointerEvent('pointerup',{pointerId:1}));return Array.from(document.querySelectorAll('.resizeable .native'),n=>[n.offsetWidth,n.offsetHeight]);})()");
    assert.deepEqual(resized,[[388,364],[340,300]]);

    const check=await window.webContents.executeJavaScript("Array.from(document.querySelectorAll('.section')[0].querySelectorAll('img')).every(n=>!n.getAttribute('src'))");
    assert.equal(check,true);
    console.log('OK: mouse resize independent across widgets; logo absent');
    const themes=await window.webContents.executeJavaScript("(()=>{const sel=document.querySelector('#theme');return ['light','dark'].map(mode=>{sel.value=mode;sel.dispatchEvent(new Event('change'));return Array.from(document.querySelectorAll('.section:not(.notifications-section)'),s=>{const n=s.querySelector('.native'),title=n.querySelector('[data-android-id$=widget_title]');return [getComputedStyle(n.querySelector('[data-android-id=widget_surface_image]')).backgroundColor,getComputedStyle(title).color]})})})()");
    assert.deepEqual(themes,[[['rgb(255, 255, 255)','rgb(33, 38, 44)'],['rgb(255, 255, 255)','rgb(33, 38, 44)']],[['rgb(16, 18, 20)','rgb(242, 244, 245)'],['rgb(16, 18, 20)','rgb(242, 244, 245)']]]);
    console.log('OK: both palettes applied to both Android widgets');
  }catch(e){console.error(e);process.exitCode=1; }finally{window.destroy();app.exit(process.exitCode||0);}
});
