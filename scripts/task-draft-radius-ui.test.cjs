const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
if(!process.versions.electron){process.exit(require('node:child_process').spawnSync(require('electron'),[__filename],{stdio:'inherit',windowsHide:true}).status??1);}
const {app,BrowserWindow}=require('electron');app.setPath('userData',fs.mkdtempSync(path.join(os.tmpdir(),'lets-todo-quick-radius-')));app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
  const window=new BrowserWindow({show:false,width:1100,height:900,webPreferences:{offscreen:true,backgroundThrottling:false}});
  try{
    await window.loadFile(path.join(__dirname,'../src/index.html'));
    for(const width of [1100,390]) {
      window.setContentSize(width,900);
      const result=await window.webContents.executeJavaScript(`(()=>{const q=document.querySelector('#quick-add'),bar=q.parentElement,b=q.querySelector(':scope > .ui-button');if(!q.classList.contains('is-expanded'))b.click();const get=()=>{const r=b.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};const radius=getComputedStyle(q).borderTopLeftRadius,geometry=get();bar.style.setProperty('--quick-add-radius','18px');const old=get();bar.style.removeProperty('--quick-add-radius');if(radius!=='24px')throw Error('Incorrect radius '+radius);if(JSON.stringify(old)!==JSON.stringify(geometry))throw Error('Button geometry moved');return radius;})()`);
      console.log(width+' px: radius '+result+', plus geometry unchanged');
    }
    app.exit(0);
  }catch(e){console.error(e);app.exit(1);}
});
