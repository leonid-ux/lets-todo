const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
if (!process.versions.electron) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename], { env, stdio: 'inherit', windowsHide: true, timeout:30000 });
  process.exit(result.status ?? 1);
}
const { app, BrowserWindow } = require('electron');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lets-updater-'));
app.setPath('userData', profile); app.disableHardwareAcceleration();
const preload = path.join(profile, 'mock.cjs');
fs.writeFileSync(preload, `
window.updateCalls={check:0,download:0,install:0};
const info={version:'0.2.1',releaseNotes:'Update test'};
window.Capacitor={getPlatform:()=> 'android',Plugins:{AppUpdater:{
getAppInfo:async()=>({version:'0.2.0',versionCode:2001,platform:'android',isPackaged:true}),
getState:async()=>({status:'idle'}),
addListener:(_name,fn)=>{window.nativeUpdateState=fn;},
check:async()=>{updateCalls.check++;return {status:'available',info};},
download:async()=>{updateCalls.download++;nativeUpdateState({status:'downloading',progress:50,info});return {status:'downloaded',info};},
install:async()=>{updateCalls.install++;return {status:updateCalls.install===1?'install-permission':'installing',info};}
}}};`);
app.whenReady().then(async () => {
  const win = new BrowserWindow({show:false,webPreferences:{preload,sandbox:false,contextIsolation:false,backgroundThrottling:false}});
  const errors=[]; win.webContents.on('preload-error',(_e,_p,error)=>errors.push(error.message));
  win.webContents.on('console-message',event=>{if(event.level==='error'||event.level===3)errors.push(event.message);});
  try {
    await win.loadFile(path.join(__dirname,'../src/index.html'));
    await new Promise(resolve=>setTimeout(resolve,5600));
    const result = await win.webContents.executeJavaScript(`(async()=>{
      const $=id=>document.getElementById(id), assert=(v,m)=>{if(!v)throw Error(m);};
      const tick=()=>new Promise(r=>setTimeout(r,60));
      for(let attempts=0;updateCalls.check===0 && attempts<30;attempts++)await tick();
      assert(window.letsTodo.updater && updateCalls.check===1,'Automatic Android check');
      assert(!$('update-dialog').open && !$('update-notice').hidden,'Update notice is shown without opening a dialog');
      $('open-update-details').click();
      assert($('update-dialog').open && $('update-release-notes').textContent==='Update test','Available update dialog');
      $('update-primary-action').click(); await tick();
      assert(updateCalls.download===1 && $('update-primary-action').textContent==='Установить обновление','Downloaded APK installation action');
      $('update-primary-action').click(); await tick();
      assert(updateCalls.install===1 && $('update-primary-action').disabled,'Pending Android permission request');
      nativeUpdateState({status:'downloaded',info:{version:'0.2.1'}}); await tick();
      assert(!$('update-primary-action').disabled,'Permission screen return allows retry');
      $('update-primary-action').click(); await tick();
      assert(updateCalls.install===2 && $('update-primary-action').disabled,'System installation in progress');
      nativeUpdateState({status:'downloaded',info:{version:'0.2.1'}}); await tick();
      assert(!$('update-primary-action').disabled,'Installer cancellation allows retry');
      nativeUpdateState({status:'error',error:'Checksum mismatch'}); await tick();
      assert($('update-status').textContent==='Checksum mismatch','Verification error is visible');
      $('update-dialog-close').click(); $('check-for-update').click(); await tick();
      assert(updateCalls.check===2 && $('update-dialog').open,'Manual recheck');
      $('update-dialog-close').click(); await tick();
      nativeUpdateState({status:'available',info:{version:'0.2.2'}}); await tick();
      const notice = $('update-notice');
      assert(!notice.hidden, 'A different available version shows the notice');
      const pointer = (type, x) => notice.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch',
        isPrimary: true, button: 0, clientX: x, clientY: 20,
      }));
      pointer('pointerdown', 20); pointer('pointermove', 150); pointer('pointerup', 150);
      assert(notice.hidden, 'A horizontal swipe dismisses the update notice');
      return 'PASS: Android update flow and swipe to dismiss the notice';
    })()`);
    if(errors.length)throw Error(errors.join('\n'));
    console.log(result); app.exit(0);
  } catch(error) {console.error(error);app.exit(1);}
});
