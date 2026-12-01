// Run with: node scripts/test-habit-activity.cjs
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

if (!process.versions.electron) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename], { env, stdio: 'inherit', windowsHide: true });
  if (result.error) console.error(result.error);
  process.exit(result.status ?? 1);
}

const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-habit-activity-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1180, height: 1100, webPreferences: { contextIsolation: true, offscreen: true, backgroundThrottling: false } });
  const errors = [];
  win.webContents.on('console-message', event => { if ((event.level === 'error' || event.level === 3) && !/Content Security Policy|favicon/.test(event.message)) errors.push(event.message); });
  const run = code => win.webContents.executeJavaScript(code, true);
  const load = () => win.loadFile(path.join(__dirname, '../src/index.html'));
  try {
    await load();
    await run(`(() => {
      localStorage.clear();
      const key = date => { const d = new Date(date); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };
      const today = key(new Date());
      const history = { '2024-01-02':1, '2024-01-03':2, '2024-01-04':3, '2024-01-05':4, '2024-02-29':2, '2024-12-31':1, '2025-01-01':4, invalid:99, '2024-02-30':99 };
      for (let offset=1; offset<330; offset++) {
        const date = new Date(); date.setDate(date.getDate()-offset);
        const value = (offset*17+Math.floor(offset/11))%7;
        if (value>0 && value<5) history[key(date)] = value;
      }
      history[today] = 3;
      localStorage.setItem('lets-todo.habits.v1', JSON.stringify([
        {id:'water', type:'habit', name:'Пить воду', goalMode:'count', goal:4, color:'#35c78a', createdAt:'2024-01-01'},
        {id:'single', type:'habit', name:'Прогулка', goalMode:'single', goal:1, color:'#ff9f43'},
        {id:'empty', type:'habit', name:'Новая привычка', goalMode:'count', goal:4, color:'#3aa8ff'},
        {id:'private', type:'habit', name:'Личная привычка', goal:1, private:true, color:'#ff4d55'}
      ]));
      localStorage.setItem('lets-todo.habit-history.v1', JSON.stringify({water:history, single:{[today]:1,'2024-01-01':8}, private:{[today]:1}}));
      localStorage.setItem('lets-todo.events.v1', JSON.stringify([{id:'event',type:'event',name:'Событие',color:'#3aa8ff'}]));
      localStorage.setItem('lets-todo.timers.v1', JSON.stringify([{id:'timer',type:'timer',name:'Таймер',color:'#a879ff'}]));
      const stamp = (date, time) => new Date(date+'T'+time+':00').getTime();
      const sessions = [1,2,3,4].map(hours=>({id:'hours-'+hours,timerId:'timer',startedAt:stamp('2024-01-0'+(hours+1),'09:00'),endedAt:stamp('2024-01-0'+(hours+1),String(9+hours).padStart(2,'0')+':00')}));
      sessions.push({id:'midnight',timerId:'timer',startedAt:stamp('2024-02-28','23:30'),endedAt:stamp('2024-02-29','00:30')});
      sessions.push({id:'other-timer',timerId:'other',startedAt:stamp('2024-01-01','00:00'),endedAt:stamp('2024-01-01','23:00')});
      for (let offset=1; offset<330; offset++) {
        if(offset%4===0) continue;
        const date=new Date(); date.setDate(date.getDate()-offset);
        const start=stamp(key(date),'09:00');
        sessions.push({id:'daily-'+offset,timerId:'timer',startedAt:start,endedAt:start+((offset*17)%16+1)*15*60000});
      }
      sessions.push({id:'live',timerId:'timer',startedAt:Date.now()-61000,endedAt:null});
      localStorage.setItem('lets-todo.timer-sessions.v1',JSON.stringify(sessions));
    })()`);
    await load();
    console.log(await run(`(() => {
      const assert = (v,m) => {if(!v) throw new Error(m);};
      const $ = s => document.querySelector(s);
      const cell = date => $('[data-activity-date="'+date+'"]');
      const today = new Date();
      const todayKey = today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0')+'-'+String(today.getDate()).padStart(2,'0');
      $('[data-entry-id="water"] [data-open-entry]').click();
      assert(!!$('.habit-activity') && $('#habit-activity-year').textContent === String(today.getFullYear()), 'Calendar opens in selected year');
      assert(cell(todayKey).dataset.level === '3' && cell(todayKey).getAttribute('aria-current') === 'date', 'Today intensity and marker');
      assert($('[data-activity-year-change="1"]').disabled, 'Cannot navigate into a future year');
      const future = [...document.querySelectorAll('.is-future')];
      assert(future.every(node=>node.disabled && node.dataset.level==='0'), 'Future days disabled and uncolored');
      while (Number($('#habit-activity-year').textContent)>2024) $('[data-activity-year-change="-1"]').click();
      assert(document.querySelectorAll('[data-activity-date]').length===366 && !!cell('2024-02-29'), 'Leap year contains exactly 366 valid days');
      assert(document.querySelectorAll('.habit-activity-months > span').length===12, 'Twelve month headings');
      for (const [date,level] of [['2024-01-01',0],['2024-01-02',1],['2024-01-03',2],['2024-01-04',3],['2024-01-05',4]]) {
        assert(cell(date).dataset.level===String(level), 'Brightness proportional to goal: '+date);
      }
      assert(cell('2024-01-03').getAttribute('aria-label').includes('2 из 4 · 50%'), 'Accessible exact count and completion percentage');
      assert(document.querySelectorAll('[data-activity-date][tabindex="0"]').length===1, 'One tab stop for calendar days');
      cell('2024-01-03').click();
      assert($('#habit-detail-date-label').textContent.includes('3 января'), 'Day selection updates detail date');
      assert($('#habit-activity-selection').textContent.includes('2 из 4'), 'Selected day readout');
      $('#habit-detail-plus').click();
      assert(cell('2024-01-03').dataset.level==='3' && $('#habit-activity-selection').textContent.includes('75%'), 'Historical completion updates brightness and percentage');
      $('#habit-detail-plus').click();
      assert(cell('2024-01-03').dataset.level==='4' && $('#habit-detail-plus').disabled, 'Full goal is brightest and capped');
      $('#habit-detail-minus').click();
      assert(cell('2024-01-03').dataset.level==='3', 'Undo updates calendar');
      cell('2024-12-31').focus();
      cell('2024-12-31').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
      assert($('#habit-activity-year').textContent==='2025' && document.activeElement.dataset.activityDate==='2025-01-01', 'Keyboard crosses year boundary and retains focus');
      assert(document.querySelectorAll('[data-activity-date]').length===365, 'Non-leap year has 365 days');
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));
      assert(document.activeElement.dataset.activityDate==='2024-12-25', 'Left arrow moves one week');
      const next = $('[data-activity-year-change="1"]'); next.focus(); next.click();
      assert(document.activeElement.hasAttribute('data-activity-year-change'), 'Year navigation retains focus');
      $('#habit-detail-page .back-link').click();
      $('[data-entry-id="single"] [data-open-entry]').click();
      assert([...document.querySelectorAll('[data-activity-date]')].every(node=>['0','4'].includes(node.dataset.level)), 'Single habits have empty or complete days');
      $('#habit-detail-page .back-link').click();
      $('[data-entry-id="empty"] [data-open-entry]').click();
      assert([...document.querySelectorAll('[data-activity-date]')].every(node=>node.dataset.level==='0'), 'Empty history uses empty cells');
      $('#habit-detail-page .back-link').click();
      for (const id of ['event']) {
        $('[data-entry-id="'+id+'"] [data-open-entry]').click();
        assert(!$('.habit-activity'), 'Habit calendar does not appear for '+id);
        $('#habit-detail-page .back-link').click();
      }
      assert(!$('[data-entry-id="private"]'), 'Private habits stay hidden');
      $('[data-entry-id="water"] [data-open-entry]').click();
      return 'PASS: year navigation, months, leap years, intensity, exact values, historical edits, undo, keyboard navigation, empty and single habits, type and privacy isolation';
    })()`));
    fs.mkdirSync(path.join(__dirname, '../build'), { recursive: true });
    for (const width of [1180, 680, 390, 320]) {
      win.setContentSize(width, 1100);
      await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
      console.log(await run(`(() => {
        const assert = (v,m) => {if(!v) throw new Error(m);};
        const calendar = document.querySelector('.habit-activity-scroll');
        assert(document.querySelector('.app-shell').scrollWidth<=${width}, 'No page overflow at ${width}px');
        const map = document.querySelector('.habit-activity');
        assert(map.scrollWidth<=map.clientWidth, 'Calendar panel fits at ${width}px');
        assert(calendar.scrollWidth<=calendar.clientWidth, 'Whole year fits without horizontal scrolling at ${width}px');
        const months=document.querySelectorAll('.habit-activity-months > span, .habit-activity-month');
        assert(months.length===12, 'All twelve months visible at ${width}px');
        const left = calendar.scrollWidth>calendar.clientWidth ? Math.min(120,calendar.scrollWidth-calendar.clientWidth) : 0;
        calendar.scrollLeft=left;
        document.querySelector('[data-habit-period="week"]').click();
        assert(Math.abs(document.querySelector('.habit-activity-scroll').scrollLeft-left)<1, 'Horizontal scroll survives statistics update');
        return 'PASS: calendar fits and scroll position survives update at ${width}px';
      })()`));
      if ([1180,390].includes(width)) {
        await run(`(() => {const cell=document.querySelector('[data-activity-date][aria-pressed="true"]'); cell.scrollIntoView({block:'center',inline:'center'});})()`);
        await run('new Promise(resolve=>requestAnimationFrame(resolve))');
        fs.writeFileSync(path.join(__dirname, '../build/habit-activity-'+width+'.png'), (await win.webContents.capturePage()).toPNG());
        if(width===1180) {
          const rect = await run(`(() => {const r=document.querySelector('.habit-activity').getBoundingClientRect();return {x:Math.floor(r.x)-2,y:Math.floor(r.y)-2,width:Math.ceil(r.width)+4,height:Math.ceil(r.height)+4};})()`);
          fs.writeFileSync(path.join(__dirname, '../build/habit-activity-preview.png'), (await win.webContents.capturePage(rect)).toPNG());
        }
      }
    }
    win.setContentSize(1180,1100);
    await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    console.log(await run(`(async () => {
      const assert=(v,m)=>{if(!v)throw new Error(m);};
      const $=s=>document.querySelector(s);
      const cell=date=>$('[data-activity-date="'+date+'"]');
      $('#habit-detail-page .back-link').click();
      $('[data-entry-id="timer"] [data-open-entry]').click();
      assert($('.habit-activity').dataset.activityType==='timer' && $('#habit-activity-heading').textContent==='Карта времени','Timer has time heatmap');
      while(Number($('#habit-activity-year').textContent)>2024) $('[data-activity-year-change="-1"]').click();
      for(const [date,level] of [['2024-01-01',0],['2024-01-02',1],['2024-01-03',2],['2024-01-04',3],['2024-01-05',4]]) assert(cell(date).dataset.level===String(level),'Time intensity proportional to year maximum: '+date);
      assert($('.habit-activity-legend').textContent.includes('04:00:00'),'Timer scale shows maximum daily duration');
      assert(cell('2024-02-29').getAttribute('aria-label').includes('00:30:00'),'Cross-midnight session split into calendar days');
      cell('2024-01-03').click();
      assert($('#habit-activity-selection').textContent.includes('02:00:00') && $('#timer-session-list').textContent.includes('02:00:00'),'Selecting timer day shows exact time and sessions');
      while(Number($('#habit-activity-year').textContent)<new Date().getFullYear()) $('[data-activity-year-change="1"]').click();
      const today=$('[data-activity-date][aria-current="date"]');today.click();
      const before=$('#habit-activity-selection').textContent;
      await new Promise(resolve=>setTimeout(resolve,1150));
      assert($('#habit-activity-selection').textContent!==before,'Active session updates selected day time');
      assert(document.activeElement.hasAttribute('data-activity-date'),'Time map retains focused day on tick');
      $('#habit-detail-timer-toggle').click();
      return 'PASS: time map intensity, exact durations, isolated sessions, midnight split, day selection and live updates';
    })()`));
    await run(`document.querySelector('.habit-activity').scrollIntoView({block:'center'})`);
    await run('new Promise(resolve=>requestAnimationFrame(resolve))');
    const timerRect=await run(`(()=>{const r=document.querySelector('.habit-activity').getBoundingClientRect();return{x:Math.floor(r.x)-2,y:Math.floor(r.y)-2,width:Math.ceil(r.width)+4,height:Math.ceil(r.height)+4};})()`);
    fs.writeFileSync(path.join(__dirname,'../build/timer-activity-preview.png'),(await win.webContents.capturePage(timerRect)).toPNG());
    for (const width of [680,390,320]) {
      win.setContentSize(width,1800);
      await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
      console.log(await run(`(()=>{
        const map=document.querySelector('.habit-activity-scroll');
        if(map.scrollWidth>map.clientWidth || document.querySelectorAll('.habit-activity-month').length!==12)throw new Error('Time map must show twelve months without horizontal scrolling at ${width}px');
        return 'PASS: full-year time map fits at ${width}px';
      })()`));
      if(width===390) {
        await run(`document.querySelector('.habit-activity').scrollIntoView({block:'start'})`);
        fs.writeFileSync(path.join(__dirname,'../build/timer-activity-390.png'),(await win.webContents.capturePage()).toPNG());
      }
    }
    if(errors.length) throw new Error(errors.join('\n'));
    app.exit(0);
  } catch(error) {console.error(error);app.exit(1);}
});
