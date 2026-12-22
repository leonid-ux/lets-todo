const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const assert = require('node:assert/strict');

if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename], { env, stdio: 'inherit', windowsHide: true });
  process.exit(result.status ?? 1);
}
const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-session-edit-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, width: 1100, height: 900, webPreferences: { contextIsolation: true, offscreen: true, backgroundThrottling: false } });
  try {
    const load = () => window.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
    const run = code => window.webContents.executeJavaScript(code, true);
    await load();
    await run(`
      localStorage.clear();
      const key = offset => { const d = new Date(); d.setDate(d.getDate() + offset); return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-'); };
      localStorage.setItem('lets-todo.timers.v1', JSON.stringify([{id:'timer', type:'timer', name:'Timer test', color:'#35c78a', createdAt:key(-30)}]));
      localStorage.setItem('lets-todo.timer-sessions.v1', JSON.stringify([{id:'cross', timerId:'timer', startedAt:new Date(key(-2)+'T23:56:00').getTime(), endedAt:new Date(key(-1)+'T00:16:00').getTime(), duration:1200000}]));
    `);
    await load();
    const result = await run(`(() => {
      const $ = s => document.querySelector(s);
      const click = s => { const n = $(s); if (!n) throw Error('Missing '+s); n.click(); };
      const check = (v,m) => {if (!v) throw Error(m);};
      const day = offset => { const d = new Date(); d.setDate(d.getDate()+offset); return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-'); };
      const sessions = () => JSON.parse(localStorage.getItem('lets-todo.timer-sessions.v1'));
      const dialog = $('#timer-session-dialog'), start = $('#timer-session-start'), end = $('#timer-session-end');
      click('[data-entry-id="timer"] [data-open-entry]');
      // Select a day in the original session's week, even when it crosses a week boundary.
      window.dispatchEvent(new CustomEvent('lets-todo:task-date-changed', { detail: day(-1) }));
      click('[data-timer-week-day="'+day(-1)+'"] [data-timer-week-session="cross"]');
      check(dialog.open,'Schedule opens editor');
      check(start.value.startsWith(day(-2)+'T23:56') && end.value.startsWith(day(-1)+'T00:16'),'Full session, not clipped daily interval');
      const original = JSON.stringify(sessions());
      end.value = day(-2)+'T23:00';
      $('#timer-session-form').requestSubmit();
      check(dialog.open && !$('#timer-session-error').hidden && JSON.stringify(sessions())===original,'Invalid time does not save');
      click('#timer-session-cancel');
      check(!dialog.open && JSON.stringify(sessions())===original,'Cancel does not save');
      click('[data-timer-session="cross"]');
      check(dialog.open,'Session row opens same editor');
      start.value = day(-2)+'T23:20'; end.value = day(-2)+'T23:40';
      start.dispatchEvent(new Event('input',{bubbles:true}));
      check($('#timer-session-duration').textContent==='00:20:00','Preview duration');
      $('#timer-session-form').requestSubmit();
      check(!dialog.open && sessions().length===1 && sessions()[0].id==='cross' && sessions()[0].duration===1200000,'Save updates the same session');
      const activity = window.letsTodoTimerActivity().find(timer=>timer.name==='Timer test');
      check(activity.records.length===1 && activity.records[0][0]===day(-2) && activity.records[0][1]===1200000,'All elapsed time moved to corrected day');
      const row = $('[data-timer-session="cross"]');
      check(row,'Corrected session selected');
      row.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
      check(dialog.open,'Keyboard opens editor');
      click('#timer-session-cancel');
      return {pass:true};
    })()`);
    assert(result.pass);
    window.setSize(390, 844);
    await run(`document.querySelector('[data-timer-session="cross"]').click()`);
    assert(await run(`(() => {const dialog=document.querySelector('#timer-session-dialog');return dialog.open && dialog.getBoundingClientRect().width <= innerWidth && dialog.scrollWidth <= dialog.clientWidth;})()`), 'Mobile modal fits viewport');
    console.log('PASS: schedule and list editing, validation, cancel, midnight correction, keyboard and narrow modal');
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
