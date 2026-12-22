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
      localStorage.setItem('lets-todo.timers.v1', JSON.stringify([
        {id:'timer',type:'timer',name:'Таймер',color:'#a879ff'},
        {id:'empty-timer',type:'timer',name:'Новый таймер',color:'#a879ff'}
      ]));
      const stamp = (date, time) => new Date(date+'T'+time+':00').getTime();
      const sessions = [1,2,3,4].map(hours=>({id:'hours-'+hours,timerId:'timer',startedAt:stamp('2024-01-0'+(hours+1),'09:00'),endedAt:stamp('2024-01-0'+(hours+1),String(9+hours).padStart(2,'0')+':00')}));
      sessions.push({id:'midnight',timerId:'timer',startedAt:stamp('2024-02-28','23:30'),endedAt:stamp('2024-02-29','00:30')});
      sessions.push({id:'manual',timerId:'timer',manual:true,startedAt:stamp('2024-03-01','00:00'),endedAt:stamp('2024-03-01','00:25')});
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
      const renders = new MutationObserver(() => {});
      renders.observe($('#habit-statistics'), { childList: true });
      $('[data-entry-id="water"] [data-open-entry]').click();
      const openingRenders = renders.takeRecords().length;
      renders.disconnect();
      assert(openingRenders === 1, 'The activity calendar renders once when opening a habit');
      assert(!$('.habit-activity-history').open, 'Year history starts collapsed');
      $('.habit-activity-history').open = true;
      assert(!!$('.habit-activity') && $('#habit-activity-year').textContent === String(today.getFullYear()), 'Calendar opens in selected year');
      assert(!$('#timer-week'), 'Weekly time schedule only appears for timers');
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
      assert($('#habit-detail-date-label').textContent.includes('3 Января'), 'Day selection updates detail date');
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
      const lastCalendar = $('.habit-activity');
      $('#habit-detail-page .back-link').click();
      assert($('.habit-activity') === lastCalendar, 'Returning to tasks does not rebuild the hidden calendar');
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
      $('.habit-activity-history').open = true;
      return 'PASS: year navigation, months, leap years, intensity, exact values, historical edits, undo, keyboard navigation, empty and single habits, type and privacy isolation';
    })()`));
    console.log(await run(`(async () => {
      const calendar = document.querySelector('.habit-activity');
      await new Promise(resolve => setTimeout(resolve, 1150));
      if (document.querySelector('.habit-activity') !== calendar) throw new Error('An unrelated timer must not redraw the open habit');
      return 'PASS: an active timer leaves the calendar of another habit in place';
    })()`));
    fs.mkdirSync(path.join(__dirname, '../test-artifacts'), { recursive: true });
    for (const width of [1180, 1000, 980, 680, 390, 320]) {
      win.setContentSize(width, 1100);
      await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
      const result = await run(`(() => { try {
        const assert = (v,m) => {if(!v) throw new Error(m);};
        const calendar = document.querySelector('.habit-activity-scroll');
        assert(document.querySelector('.app-shell').scrollWidth<=${width}, 'No page overflow at ${width}px');
        const map = document.querySelector('.habit-activity');
        assert(map.scrollWidth<=map.clientWidth, 'Calendar panel fits at ${width}px');
        assert(calendar.scrollWidth<=calendar.clientWidth, 'Calendar period fits without horizontal scrolling at ${width}px');
        const months=document.querySelectorAll('.habit-activity-months > span, .habit-activity-month');
        const narrow = matchMedia('(max-width: 480px)').matches;
        const compact = matchMedia('(max-width: 980px)').matches;
        assert(months.length===(narrow ? 2 : compact ? 3 : 12), 'Correct number of visible months at ${width}px');
        assert(new Set([...months].map(month => month.getBoundingClientRect().top)).size === 1, 'Visible months stay in one row at ${width}px');
        if (compact) {
          const selector = narrow ? '[data-activity-month-change' : '[data-activity-quarter-change';
          const periods = () => [...document.querySelectorAll('.habit-activity-month')].map(month => month.getAttribute('aria-label')).join();
          const current = periods();
          document.querySelector(selector + '="-1"]').click();
          assert(periods() !== current, 'Previous period changes the visible months');
          document.querySelector(selector + '="1"]').click();
          assert(periods() === current, 'Next period returns to the original months');
        }
        document.querySelector('[data-habit-period="week"]').click();
        const updatedCalendar = document.querySelector('.habit-activity-scroll');
        assert(updatedCalendar.scrollWidth<=updatedCalendar.clientWidth, 'Whole year still fits after statistics update');
        return 'PASS: calendar fits before and after statistics update at ${width}px';
      } catch (error) { return { error: error.message }; } })()`);
      if (result?.error) throw new Error(result.error);
      console.log(result);
      if ([1180,390].includes(width)) {
        await run(`(() => {const cell=document.querySelector('[data-activity-date][aria-pressed="true"]') || document.querySelector('[data-activity-date][aria-current="date"]'); cell?.scrollIntoView({block:'center',inline:'center'});})()`);
        await run('new Promise(resolve=>requestAnimationFrame(resolve))');
        fs.writeFileSync(path.join(__dirname, '../test-artifacts/habit-activity-'+width+'.png'), (await win.webContents.capturePage()).toPNG());
        if(width===1180) {
          const rect = await run(`(() => {const r=document.querySelector('.habit-activity').getBoundingClientRect();return {x:Math.floor(r.x)-2,y:Math.floor(r.y)-2,width:Math.ceil(r.width)+4,height:Math.ceil(r.height)+4};})()`);
          fs.writeFileSync(path.join(__dirname, '../test-artifacts/habit-activity-preview.png'), (await win.webContents.capturePage(rect)).toPNG());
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
      $('[data-entry-id="empty-timer"] [data-open-entry]').click();
      assert(document.querySelectorAll('[data-timer-week-day]').length === 7 && !$('.timer-week-block'), 'Unrecorded days have empty time tracks');
      const manualTime = $('#timer-add-time');
      assert(!manualTime.hidden && ($('#habit-detail-content').compareDocumentPosition(manualTime) & Node.DOCUMENT_POSITION_FOLLOWING), 'Manual entry follows the schedule');
      $('#timer-manual-minutes').value = '5';
      manualTime.requestSubmit();
      assert($('#timer-session-table tbody').textContent.includes('00:05:00') && !$('.timer-week-block'), 'Manual time appears in the session table without drawing an interval');
      $('#habit-detail-page .back-link').click();
      $('[data-entry-id="timer"] [data-open-entry]').click();
      $('.habit-activity-history').open = true;
      assert($('.habit-activity').dataset.activityType==='timer' && $('#habit-activity-heading').textContent==='Карта времени','Timer has time heatmap');
      const calendarView = $('#timer-week');
      const periodView = $('#timer-period');
      assert(!calendarView.hidden && periodView.hidden && !calendarView.textContent.includes('За неделю'), 'The weekly view has no separate total badge');
      $('[data-timer-view="period"]').click();
      assert(calendarView.hidden && !periodView.hidden && periodView.querySelector('.habit-chart') && !$('#habit-statistics .habit-chart'), 'Period chart is a view inside the schedule above statistics');
      $('[data-habit-period="week"]').click();
      assert(periodView.querySelectorAll('.habit-chart-column').length === 7, 'Period controls still change the chart');
      $('[data-timer-view="week"]').click();
      assert(!calendarView.hidden && periodView.hidden, 'Switching back restores the weekly view');
      while(Number($('#habit-activity-year').textContent)>2024) $('[data-activity-year-change="-1"]').click();
      for(const [date,level] of [['2024-01-01',0],['2024-01-02',1],['2024-01-03',2],['2024-01-04',3],['2024-01-05',4]]) assert(cell(date).dataset.level===String(level),'Time intensity proportional to year maximum: '+date);
      assert($('.habit-activity-legend').textContent.includes('04:00:00'),'Timer scale shows maximum daily duration');
      assert(cell('2024-02-29').getAttribute('aria-label').includes('00:30:00'),'Cross-midnight session split into calendar days');
      cell('2024-02-29').click();
      const weekDay = date => $('[data-timer-week-day="' + date + '"]');
      const weekDays = () => [...document.querySelectorAll('[data-timer-week-day]')];
      assert(weekDays()[0].dataset.timerWeekDay === '2024-02-26' && weekDays().length === 7, 'The schedule shows Monday through Sunday for the selected date');
      const firstPart = weekDay('2024-02-28').querySelector('.timer-week-block');
      const secondPart = weekDay('2024-02-29').querySelector('.timer-week-block');
      assert(firstPart.title === '23:30–00:00' && secondPart.title === '00:00–00:30' && Math.abs(parseFloat(firstPart.style.top) + parseFloat(firstPart.style.height) - 100) < .02 && parseFloat(secondPart.style.top) === 0, 'Midnight session fills the end and start of adjacent days');
      $('[data-timer-week-shift="-1"]').click();
      assert(weekDays()[0].dataset.timerWeekDay === '2024-02-19', 'Previous week shows the previous Monday');
      $('[data-timer-week-shift="1"]').click();
      assert(weekDays()[0].dataset.timerWeekDay === '2024-02-26', 'Next week returns to the original week');
      weekDay('2024-03-01').click();
      assert(weekDay('2024-03-01').getAttribute('aria-pressed') === 'true' && document.activeElement === weekDay('2024-03-01'), 'Selecting a schedule day keeps focus and selects the date');
      assert(!weekDay('2024-03-01').querySelector('.timer-week-block') && $('#timer-session-table').textContent.includes('00:25:00'), 'Manual time appears in the selected day’s sessions');
      cell('2024-01-03').click();
      assert($('#habit-activity-selection').textContent.includes('02:00:00') && $('#timer-session-table').textContent.includes('09:00–11:00'),'Selecting a past day shows its recorded intervals under the map');
      const booked = weekDay('2024-01-03').querySelector('.timer-week-block');
      assert(Math.abs(parseFloat(booked.style.top) - 37.5) < .01 && Math.abs(parseFloat(booked.style.height) - 8.33333) < .01, 'A two-hour session begins at nine o’clock on the vertical scale');
      while(Number($('#habit-activity-year').textContent)<new Date().getFullYear()) $('[data-activity-year-change="1"]').click();
      const today=$('[data-activity-date][aria-current="date"]');today.click();
      const before=$('#habit-activity-selection').textContent;
      const liveBlock = $('[data-timer-week-live-start]');
      const beforeHeight = parseFloat(liveBlock.style.height);
      const beforeElapsed = $('.timer-detail-elapsed').textContent;
      await new Promise(resolve=>setTimeout(resolve,1150));
      assert($('#habit-activity-selection').textContent!==before,'Active session updates selected day time');
      assert($('[data-timer-week-live-start]') === liveBlock && parseFloat(liveBlock.style.height) > beforeHeight, 'Active session grows down the time scale without replacing its track');
      assert($('.timer-detail-elapsed').textContent !== beforeElapsed && $('[data-timer-session-live]'), 'The stop button and live session show elapsed time');
      assert(document.activeElement.hasAttribute('data-activity-date'),'Time map retains focused day on tick');
      $('#habit-detail-timer-toggle').click();
      return 'PASS: time map intensity, exact durations, isolated sessions, midnight split, day selection and live updates';
    })()`));
    await run(`document.querySelector('.habit-activity').scrollIntoView({block:'center'})`);
    await run('new Promise(resolve=>requestAnimationFrame(resolve))');
    const timerRect=await run(`(()=>{const r=document.querySelector('.habit-activity').getBoundingClientRect();return{x:Math.floor(r.x)-2,y:Math.floor(r.y)-2,width:Math.ceil(r.width)+4,height:Math.ceil(r.height)+4};})()`);
    fs.writeFileSync(path.join(__dirname,'../test-artifacts/timer-activity-preview.png'),(await win.webContents.capturePage(timerRect)).toPNG());
    for (const width of [680,390,320]) {
      win.setContentSize(width,1800);
      await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
      console.log(await run(`(()=>{
        const map=document.querySelector('.habit-activity-scroll');
        if(map.scrollWidth>map.clientWidth || document.querySelectorAll('.habit-activity-month').length!==3)throw new Error('Time map must show three months without horizontal scrolling at ${width}px');
        const week = document.querySelector('.timer-week');
        const [first, second] = week.querySelectorAll('.timer-week-day');
        if (week.scrollWidth > week.clientWidth || second.getBoundingClientRect().left <= first.getBoundingClientRect().left || Math.abs(second.getBoundingClientRect().top - first.getBoundingClientRect().top) > 1) throw new Error('The schedule must fit with seven day columns at ${width}px');
        const quarter = () => document.getElementById('habit-activity-quarter').textContent;
        const previous = () => document.querySelector('[data-activity-quarter-change="-1"]');
        const next = () => document.querySelector('[data-activity-quarter-change="1"]');
        const current = quarter();
        previous().click();
        if (quarter() === current || document.querySelectorAll('.habit-activity-month').length !== 3) throw new Error('Previous quarter must show a different three months');
        next().click();
        if (quarter() !== current) throw new Error('Next quarter must return to the original period');
        if (${width} === 320) {
          for (let index = 0; index < 4; index++) previous().click();
          const lastYear = current.slice(0, -4) + String(Number(current.slice(-4)) - 1);
          if (quarter() !== lastYear) throw new Error('Quarter navigation crosses the year boundary');
          for (let index = 0; index < 4; index++) next().click();
          if (quarter() !== current) throw new Error('Returning to the latest quarter restores the original year');
        }
        return 'PASS: three-month time map and vertical weekly schedule fit at ${width}px';
      })()`));
      if(width===390) {
        await run(`document.querySelector('.habit-activity').scrollIntoView({block:'start'})`);
        fs.writeFileSync(path.join(__dirname,'../test-artifacts/timer-activity-390.png'),(await win.webContents.capturePage()).toPNG());
      }
    }
    win.setContentSize(1180, 1100);
    await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    await run(`(() => {
      if (!document.querySelector('.habit-activity-days') || !document.querySelector('[data-activity-year-change]') || document.querySelectorAll('[data-activity-date]').length < 365) throw new Error('Returning to desktop restores the full year');
    })()`);
    if(errors.length) throw new Error(errors.join('\n'));
    app.exit(0);
  } catch(error) {console.error(error);app.exit(1);}
});
