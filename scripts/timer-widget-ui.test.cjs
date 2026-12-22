const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
if(!process.versions.electron){process.exit(require('node:child_process').spawnSync(require('electron'),[__filename,...process.argv.slice(2)],{stdio:'inherit',windowsHide:true}).status??1);}
const {app,BrowserWindow}=require('electron');app.setPath('userData',fs.mkdtempSync(path.join(os.tmpdir(),'lets-todo-timer-widget-')));app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
  const window=new BrowserWindow({show:false,webPreferences:{offscreen:true,backgroundThrottling:false}});
  try{
    const load=()=>window.loadFile(path.join(__dirname,'../src/index.html'));
    await load();
    await window.webContents.executeJavaScript(`(()=>{const key=new Date().toLocaleDateString('sv-SE');localStorage.setItem('lets-todo.timers.v1',JSON.stringify([{id:'pub',type:'timer',name:'English',color:'#718dff',createdAt:key,showInHabitWidget:true},{id:'private',type:'timer',name:'Private',color:'#35c78a',createdAt:key,showInHabitWidget:true,private:true}]));localStorage.setItem('lets-todo.timer-sessions.v1','[]');})()`);
    await load();
    const result=await window.webContents.executeJavaScript(`(async()=>{const check=(v,m)=>{if(!v)throw Error(m)};const w=window.letsTodoHabitWidget;const rows=()=>w.snapshot().filter(x=>x.type==='timer');check(rows().length===1&&rows()[0].id==='pub','selected public timer only');w.toggleTimer('private',true);check(!rows()[0].startedAt,'private start ignored');w.open('pub');const control=()=>document.querySelector('#habit-detail-timer-toggle'),idle=getComputedStyle(control()).backgroundColor;check(getComputedStyle(control()).borderRadius==='999px','timer capsule');w.toggleTimer('pub',true);await new Promise(r=>setTimeout(r,350));check(control().classList.contains('is-running')&&getComputedStyle(control()).backgroundColor==='rgb(113, 141, 255)'&&getComputedStyle(control()).backgroundColor!==idle,'selected blue timer active state: '+getComputedStyle(control()).backgroundColor+'; '+getComputedStyle(control()).getPropertyValue('--entry-color'));check(rows()[0].startedAt>0,'widget start saved');w.toggleTimer('pub',true);check(JSON.parse(localStorage.getItem('lets-todo.timer-sessions.v1')).length===1,'stale start does not duplicate session');await new Promise(r=>setTimeout(r,350));w.toggleTimer('pub',false);check(!rows()[0].startedAt,'stop saved');check(JSON.parse(localStorage.getItem('lets-todo.timer-sessions.v1'))[0].duration>=0,'duration saved');return 'PASS: public timer snapshot, private exclusion, start/stop, stale action';})()`);
    console.log(result);
    const dbg=window.webContents.debugger;dbg.attach('1.3');
    await dbg.sendCommand('DOM.enable');await dbg.sendCommand('CSS.enable');
    const {root}=await dbg.sendCommand('DOM.getDocument');
    const {nodeId}=await dbg.sendCommand('DOM.querySelector',{nodeId:root.nodeId,selector:'#habit-detail-timer-toggle'});
    await dbg.sendCommand('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:['hover']});
    await new Promise(r=>setTimeout(r,350));
    const hover=await window.webContents.executeJavaScript(`(()=>{const b=document.querySelector('#habit-detail-timer-toggle');return [getComputedStyle(b).color,getComputedStyle(b.querySelector('.timer-detail-label')).color,getComputedStyle(b.querySelector('.timer-detail-icon svg')).color]})()`);
    if(!hover.every(color=>color==='rgb(113, 141, 255)'))throw Error('Selected timer hover color: '+hover.join('/'));
    console.log('PASS: selected blue hover for button, label and icon');
    const palette=Array.from(fs.readFileSync(path.join(__dirname,'../src/habits.js'),'utf8').match(/const colors = \[([\s\S]*?)\n  \];/)[1].matchAll(/\['(#[0-9a-f]{6})'/g),m=>m[1]);
    if(palette.length!==18)throw Error('Missing palette colors');
    await dbg.sendCommand('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:[]});
    await window.webContents.executeJavaScript(`(()=>{const date=new Date().toLocaleDateString('sv-SE');localStorage.setItem('lets-todo.timers.v1',JSON.stringify(${JSON.stringify(palette)}.map((color,index)=>({id:'palette-'+index,type:'timer',name:'Palette '+index,color,createdAt:date,showInHabitWidget:true}))));localStorage.setItem('lets-todo.timer-sessions.v1','[]');})()`);
    dbg.detach();await load();dbg.attach('1.3');await dbg.sendCommand('DOM.enable');await dbg.sendCommand('CSS.enable');
    const wait=()=>new Promise(r=>setTimeout(r,350));
    const run=code=>window.webContents.executeJavaScript(code);
    if(!process.argv.includes('--light-only')) for(let i=0;i<palette.length;i++){
      const color=palette[i];
      await run(`window.letsTodoHabitWidget.open('palette-${i}')`);await wait();
      const {root}=await dbg.sendCommand('DOM.getDocument');
      const {nodeId}=await dbg.sendCommand('DOM.querySelector',{nodeId:root.nodeId,selector:'#habit-detail-timer-toggle'});
      await dbg.sendCommand('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:['hover']});await wait();
      const hex=color.slice(1).match(/../g).map(x=>parseInt(x,16));const rgb=`rgb(${hex.join(', ')})`;
      const colors=await run(`(()=>{const b=document.querySelector('#habit-detail-timer-toggle');return [b,b.querySelector('.timer-detail-label'),b.querySelector('.timer-detail-icon svg')].map(e=>getComputedStyle(e).color)})()`);
      if(!colors.every(v=>v===rgb))throw Error('Hover '+color+': '+colors.join('/'));
      await dbg.sendCommand('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:[]});
      await run(`document.querySelector('#habit-detail-timer-toggle').click()`);await wait();
      const fill=await run(`getComputedStyle(document.querySelector('#habit-detail-timer-toggle')).backgroundColor`);
      if(fill!==rgb)throw Error('Active '+color+': '+fill);
      await dbg.sendCommand('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:['hover']});await wait();
      const active=await run(`(()=>{const b=document.querySelector('#habit-detail-timer-toggle'),sample=document.createElement('span');sample.style.backgroundColor='color-mix(in srgb, ${color} 92%, #111)';document.body.append(sample);const result=[getComputedStyle(b).backgroundColor,getComputedStyle(sample).backgroundColor,getComputedStyle(b).color,getComputedStyle(b.querySelector('.timer-detail-label')).color,getComputedStyle(b.querySelector('.timer-detail-icon svg')).color];sample.remove();return result})()`);
      if(active[0]!==active[1]||!active.slice(2).every(v=>v==='rgb(17, 17, 17)'))throw Error('Active hover '+color+': '+active.join('/'));
      await dbg.sendCommand('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:[]});await run(`document.querySelector('#habit-detail-timer-toggle').click()`);await wait();
    }
    if(!process.argv.includes('--light-only')) console.log('PASS: all '+palette.length+' timer palette colors in idle hover, running and running hover');
    await run(`document.documentElement.dataset.theme='light'`);
    for(let i=0;i<palette.length;i++){
      const color=palette[i];
      await run(`window.letsTodoHabitWidget.open('palette-${i}')`);await wait();
      const {root}=await dbg.sendCommand('DOM.getDocument');
      const {nodeId}=await dbg.sendCommand('DOM.querySelector',{nodeId:root.nodeId,selector:'#habit-detail-timer-toggle'});
      await dbg.sendCommand('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:['hover']});await wait();
      const result=await run(`(()=>{const b=document.querySelector('#habit-detail-timer-toggle'),sample=document.createElement('span');sample.style.color='color-mix(in srgb, ${color} 44%, #111)';document.body.append(sample);const values=[getComputedStyle(sample).color,...[b,b.querySelector('.timer-detail-label'),b.querySelector('.timer-detail-icon svg')].map(e=>getComputedStyle(e).color)];sample.remove();return values})()`);
      if(!result.slice(1).every(v=>v===result[0]))throw Error('Light hover '+color+': '+result.join('/'));
      await dbg.sendCommand('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:[]});
    }
    console.log('PASS: all '+palette.length+' light-theme timer hover shades');dbg.detach();app.exit(0);
  }catch(error){console.error(error);app.exit(1);}
});
