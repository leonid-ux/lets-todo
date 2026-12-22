// Build an offline preview from the very same Android XML used by the APK.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const res = path.join(root, 'android/app/src/main/res');
const source = path.join(root, 'android/app/src/main/java/com/letstodo/app');
const desktop = process.platform === 'win32'
  ? execFileSync('powershell.exe', ['-NoProfile','-Command','[Environment]::GetFolderPath("Desktop")'], {encoding:'utf8'}).trim()
  : path.join(os.homedir(), 'Desktop');
const output = path.resolve(process.argv[2] || path.join(desktop, 'Lets Todo - Android widgets.html'));
const template = path.join(__dirname, 'widget-preview.template.html');
const read = f => fs.readFileSync(f, 'utf8');
function collect(dir, names) {
  return Object.fromEntries(names.map(name=>[name,read(path.join(res,dir,name+'.xml'))]));
}
function generate() {
  const layouts = collect('layout', fs.readdirSync(path.join(res,'layout')).filter(n=>/widget.*\.xml$/.test(n)).map(n=>n.slice(0,-4)));
  const shapes = collect('drawable', fs.readdirSync(path.join(res,'drawable')).filter(n=>/^widget.*\.xml$/.test(n)).map(n=>n.slice(0,-4)));
  const widgetInfo = collect('xml', fs.readdirSync(path.join(res,'xml')).filter(n=>/widget.*\.xml$/.test(n)).map(n=>n.slice(0,-4)));
  const limits = {};
  for (const [type, name] of [['task','TaskWidgetProvider'],['habit','HabitWidgetProvider']]) {
    const java = read(path.join(source,name+'.java'));
    const m = java.match(/Math\.max\((\d+),\s*Math\.min\((\d+),\s*\(height\s*-\s*(\d+)\)\s*\/\s*(\d+)\)\)/);
    if (!m) throw Error('Widget row-limit expression changed: '+name);
    limits[type] = m.slice(1).map(Number);
  }
  const images={};
  for(const name of fs.readdirSync(path.join(res,'drawable'))) {
    if(name==='app_logo.png') images[name.slice(0,-4)]='data:image/png;base64,'+fs.readFileSync(path.join(res,'drawable',name)).toString('base64');
  }
  // Android renders these with the system notification template. Extract actual labels
  // and use explicit fixture values for runtime data (task names, time and counts).
  const java=read(path.join(source,'TaskNotifications.java'));
  const find=(pattern)=>{const m=java.match(pattern);if(!m||m[1]===undefined)throw Error('Notification preview source changed: '+pattern);return m[1];};
  const actionLabels=[...java.matchAll(/\.addAction\(R\.drawable\.ic_notification,\s*"([^"]+)"/g)].map(m=>m[1]);
  if(actionLabels.length!==4)throw Error('Notification actions changed; update preview fixtures');
  const [complete,snooze,open,openTasks]=actionLabels;
  const title='Проверить макеты главного экрана';
  const actions=[complete,snooze,open], blocked=[snooze,open];
  const reminder=find(/"(Начало в )"\s*\+/)+'14:00'+find(/"( · напоминание за )"\s*\+/)+'30 мин';
  const deferred=find(/snooze > 0 \? "([^"]+)"/);
  const work=find(/count > 1 \? "В работе задач: " \+ count : "([^"]+)"/);
  const manyWork=find(/count > 1 \? "([^"]+)"/)+'3';
  const overdue=find(/String title = "([^"]+)" \+ tasks\.size\(\)/)+'7';
  const digest=find(/setContentTitle\("(Итог дня: )" \+/)+'6 из 9';
  const cases=[
    {label:'Напоминание · со звуком',channel:'Напоминания о задачах',title,body:reminder,actions,alert:true},
    {label:'Напоминание · тихое',channel:'Тихие напоминания',title,body:reminder,actions},
    {label:'Отложенное на 15 минут',channel:'Напоминания о задачах',title,body:deferred,actions,alert:true},
    {label:'Не завершены подзадачи',channel:'Напоминания о задачах',title:'Подготовить обновление',body:reminder,actions:blocked,alert:true},
    {label:'Задача в работе',channel:'Задача в работе',title:work,body:title,actions:[complete,open],ongoing:true},
    {label:'Несколько задач в работе',channel:'Задача в работе',title:manyWork,body:title,actions:[complete,open],ongoing:true},
    {label:'В работе · есть подзадачи',channel:'Задача в работе',title:work,body:'Подготовить обновление',actions:[open],ongoing:true},
    {label:'Задача выполнена · 10 секунд',channel:'Задача в работе',title:find(/setContentTitle\("(Задача выполнена[^"]+)"\)/),body:title,actions:[]},
    {label:'Просроченные задачи · сводка',channel:'Просроченные задачи',title:overdue,body:'Ответить на письма',lines:['Ответить на письма','Записаться к стоматологу','Купить продукты','Подготовить обновление','Разобрать рабочий стол'],summary:'Ещё задач: 2',actions:[openTasks],ongoing:true},
    {label:'Итог дня',channel:'Итог дня',title:digest,body:'Выполнено задач: 6. Осталось: 3.',actions:[]},
    {label:'Синхронизация · одна задача',channel:'Изменения задач на других устройствах',title:'Задача добавлена на компьютере',body:'Подготовить презентацию',actions:[]},
    {label:'Синхронизация · изменение',channel:'Изменения задач на других устройствах',title:'Задача изменена на телефоне',body:'Подготовить презентацию',actions:[]},
    {label:'Синхронизация · начало',channel:'Изменения задач на других устройствах',title:'Задача начата на компьютере',body:'Подготовить презентацию',actions:[]},
    {label:'Синхронизация · выполнение',channel:'Изменения задач на других устройствах',title:'Задача выполнена на телефоне',body:'Ответить на письма',actions:[]},
    {label:'Синхронизация · удаление',channel:'Изменения задач на других устройствах',title:'Задача удалена на компьютере',body:'Черновик',actions:[]},
    {label:'Синхронизация · несколько задач',channel:'Изменения задач на других устройствах',title:'Изменения задач на телефоне: 3',body:'добавлена: Подготовить презентацию\nвыполнена: Ответить на письма\nудалена: Черновик',actions:[],bigText:true},
    {label:'Проверка уведомлений',channel:'Напоминания о задачах',title:find(/setContentTitle\("(Lets Todo[^"]+)"\)/),body:find(/setContentText\("(Уведомления работают[^"]+)"\)/),actions:[],alert:true}
  ];
  const notification={cases,icon:read(path.join(res,'drawable/ic_notification.xml'))};

  const data = {layouts, shapes, widgetInfo, limits, images, notification, palettes:{light:read(path.join(res,"values/widget_colors.xml")),dark:read(path.join(res,"values-night/widget_colors.xml"))}, strings:read(path.join(res,'values/strings.xml'))};
  const json=JSON.stringify(data).replace(/</g,'\\u003c');
  fs.writeFileSync(output,read(template).replace('/*__ANDROID_SOURCE__*/null',()=>json),'utf8');
  console.log(output);
}
generate();
