(() => {
  'use strict';
  const t = window.letsTodoUi.t, $ = id => document.getElementById(id);
  window.letsTodoTagDetails = { create({ findTag, getTasks, rename, remove }) {
    const manager = $('task-tag-manager'), panel = $('tag-detail-panel'), list = $('task-tag-manager-list'), input = $('tag-detail-name'), status = $('tag-detail-status');
    let selected = null, renderedId = null, renderedName = null;
    function drawSelection() {
      for (const row of list.querySelectorAll('[data-managed-tag]')) {
        const active = row.dataset.managedTag === selected;
        row.classList.toggle('is-record-selected', active);
        const button = row.querySelector('[data-open-tag-detail]');
        if (button) { if (active) button.setAttribute('aria-current','true'); else button.removeAttribute('aria-current'); }
      }
    }
    function close(focus = true) {
      if (!selected) return false;
      if (focus) { const id = selected; selected = null; panel.hidden = true; manager.classList.remove('has-tag-detail'); drawSelection(); list.querySelector(`[data-open-tag-detail="${CSS.escape(id)}"]`)?.focus({preventScroll:true}); }
      else { selected = null; panel.hidden = true; manager.classList.remove('has-tag-detail'); drawSelection(); }
      renderedId = renderedName = null; status.textContent = ''; return true;
    }
    function dateLabel(value) {
      if (value == null || value === '') return '';
      const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(value+'T12:00:00') : new Date(Number.isFinite(Number(value)) ? Number(value) : value);
      if (!Number.isFinite(date.getTime())) return '';
      return window.letsTodoUi.calendarFormat({ dateStyle: 'medium' }).format(date);
    }
    function stamp(value) { const date = new Date(Number.isFinite(Number(value)) ? Number(value) : value); return Number.isFinite(date.getTime()) ? date.getTime() : 0; }
    function fillRows(target, records, empty) {
      target.replaceChildren();
      if (!records.length) { const item = document.createElement('li'); item.className='muted tag-detail-empty'; item.textContent=empty; target.append(item); return; }
      for (const {task, date} of records) {
        const item = document.createElement('li'), name = document.createElement('span'); item.dataset.tagTaskId=String(task.id);
        name.className='tag-detail-task-name'; name.textContent=task.title; item.append(name);
        const formatted=dateLabel(date);
        if (formatted) { const time=document.createElement('span'); time.className='muted tag-detail-task-date'; time.textContent=formatted; item.append(time); }
        target.append(item);
      }
    }
    function render() {
      drawSelection(); if (!selected) return;
      const tag = findTag(selected);
      if (!tag) { close(false); return; }
      if (renderedId!==selected || renderedName!==tag.name) {
        renderedId=selected; renderedName=tag.name; input.value=tag.name; $('tag-detail-heading').textContent=tag.name;
      }
      const current=[], completed=[];
      for (const task of getTasks(selected)) {
        if (!task.completed && !task.archiveClearedAt) current.push({task,date:task.dueDate});
        const dates = [...new Set([...(Array.isArray(task.completionHistory)? task.completionHistory:[]),task.completedAt].filter(value=>value!=null))];
        if (dates.length) completed.push({task,date:dates.reduce((latest,date)=>stamp(date)>stamp(latest)?date:latest,dates[0])});
        else if (task.completed) completed.push({task,date:null});
      }
      current.sort((a,b)=>{if(!a.date||!b.date)return Number(!a.date)-Number(!b.date);return stamp(a.date)-stamp(b.date);});
      completed.sort((a,b)=>stamp(b.date)-stamp(a.date));
      $('tag-detail-current-count').textContent=String(current.length); $('tag-detail-completed-count').textContent=String(completed.length);
      fillRows($('tag-detail-current'),current,t('Нет текущих задач'));
      fillRows($('tag-detail-completed'),completed,t('Нет выполненных задач'));
    }
    function open(id) {
      if (!findTag(id)) return;
      selected=id; renderedId=null; status.textContent=''; panel.hidden=false; manager.classList.add('has-tag-detail'); panel.scrollTop=0; render();
      $('tag-detail-back').focus({preventScroll:true});
    }
    $('tag-detail-back').addEventListener('click',()=>close());
    $('tag-detail-rename').addEventListener('submit',event=>{event.preventDefault();if(!selected)return; rename(selected,input.value,status);});
    $('tag-detail-delete').addEventListener('click',()=>{if(selected)remove(selected,$('tag-detail-delete'));});
    // Capture before the workspace handlers. Escape closes only the detail unless another dialog/popover is active.
    document.addEventListener('keydown',event=>{if(event.key!=='Escape' || !selected || !manager.open || event.isComposing || document.querySelector(':popover-open, dialog[open]:not(#task-tag-manager)'))return;event.preventDefault();event.stopImmediatePropagation();close();},true);
    manager.addEventListener('cancel',event=>{if(selected){event.preventDefault();close();}});
    return { id:()=>selected, changeId:id=>{selected=id;}, open, close, render };
  }};
})();
