/* Notes as one document: the real page and editor over an in-memory store. */
const { app, BrowserWindow, ipcMain, clipboard } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const project = path.resolve(__dirname, '../..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-notes-document-'));
const out = process.env.KUDIUMBROWSER_SMOKE_OUTPUT || path.join(root, 'captures');
fs.mkdirSync(out, { recursive: true });
app.commandLine.appendSwitch('disable-gpu');
app.setPath('userData', path.join(root, 'profile'));
app.on('window-all-closed', () => {});
const esbuild = require(path.join(project, 'node_modules/esbuild'));
const day = (add = 0) => { const date = new Date(); date.setDate(date.getDate() + add); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
const base = { kind: 'note', sensitive: false, allowAI: false, fields: [], origin: '', username: '', password: '' };
const fixtures = () => [
  { ...base, id: 'launch', title: 'Spring launch', notes: 'A calmer start page, ready for **March**.\n\n## Before the review\n\n- [ ] task:brief\n- [ ] task:room\n  - [ ] task:projector\n- [ ] task:photos\n\n## Notes\n\n- Keep the header quiet\n- One idea per screen\n\n| Piece | Owner | State |\n| --- | --- | --- |\n| Home | Ada | Ready |\n| Pricing | Lin | Draft |\n\n> Simple beats clever.\n\n```ts\nconst calm = true;\n```', todo: { items: [
    { id: 'brief', title: 'Write the brief', today: day() }, { id: 'room', title: 'Book the room', completedAt: new Date().toISOString() }, { id: 'projector', title: 'Ask for a projector' }, { id: 'photos', title: 'Choose photography for the opening section and send the short list to Ada', today: day(1) }] } },
  { ...base, id: 'tasks', title: 'Tasks', notes: '', todo: { inbox: true, items: [{ id: 'old', title: 'Renew passport', completedAt: new Date().toISOString() }, { id: 'milk', title: 'Buy *oat* milk', today: day(), todayOrder: 2 }, { id: 'quote', title: 'Read later', details: 'A long captured passage.\n\nWith a second paragraph.' }] } },
  { ...base, id: 'plain', title: 'Reading list', notes: 'Plain writing, no tasks.' },
];
let items = fixtures(), fail = false;
const find = (id) => items.find((item) => item.id === id);
const copy = (value) => JSON.parse(JSON.stringify(value));
let win;
const changed = () => win?.webContents.send('changed');
ipcMain.handle('note', (_event, request) => {
  if (fail && request.action === 'save') throw new Error('Fixture storage is unavailable.');
  switch (request.action) {
    case 'notes': return items.map(({ notes, todo, ...item }) => ({ ...item, fieldCount: 0, ...(todo ? { noteType: 'todo' } : {}) }));
    case 'edit': { if (!find(request.id)) throw new Error('Missing'); return copy(find(request.id)); }
    case 'save': { const index = items.findIndex((item) => item.id === request.item.id); if (index < 0) items.push(copy(request.item)); else items[index] = copy(request.item); changed(); return request.item.id; }
    case 'noteDelete': items = items.filter((item) => item.id !== request.id); return {};
    case 'todos': return items.flatMap((item) => (item.todo?.items || []).map((task) => ({ ...task, noteId: item.id, noteTitle: item.title })));
    case 'todoChange': { const task = find(request.id).todo.items.find((entry) => entry.id === request.taskId); assert(task, 'Known task'); if (request.change === 'schedule') { if (request.date) task.today = request.date; else delete task.today; } if (request.change === 'complete') task.completedAt = new Date().toISOString(); if (request.change === 'undo') delete task.completedAt; changed(); return {}; }
    case 'todoDeleteCompleted': request.tasks.forEach((ref) => { const note = find(ref.noteId); note.todo.items = note.todo.items.filter((task) => task.id !== ref.taskId); }); changed(); return {};
    default: return {};
  }
});
let menu, answer;
ipcMain.handle('menu', (_event, entries) => { menu = entries; const flat = (list) => list.flatMap((item) => [item, ...flat(item.submenu || [])]); const choice = answer && flat(entries).find((item) => item.label === answer); answer = undefined; return choice?.id ?? null; });
fs.writeFileSync(path.join(root, 'preload.cjs'), `const {contextBridge,ipcRenderer}=require('electron');const on=(name)=>(done)=>{const f=()=>done();ipcRenderer.on(name,f);return()=>ipcRenderer.removeListener(name,f)};contextBridge.exposeInMainWorld('electron',{passwordManager:r=>ipcRenderer.invoke('note',r),onPasswordManagerLock:on('lock'),onPasswordManagerChanged:on('changed'),onTodosChanged:on('changed')});contextBridge.exposeInMainWorld('fixtureMenu',items=>ipcRenderer.invoke('menu',items));`);
const tabs = [{ id: 'tab', sessionId: 'design', sessionName: 'Design System', name: 'Design System', url: 'https://example.com', icon: '' }];
fs.writeFileSync(path.join(root, 'preview.tsx'), `import React from 'react';import{createRoot}from'react-dom/client';import{Theme}from'@radix-ui/themes';import'@radix-ui/themes/styles.css';import ${JSON.stringify(project + '/src/renderer/index.css')};import{AssistantPanelWindowContext}from ${JSON.stringify(project + '/src/components/UI/AssistantPanelContext')};import{PanelOverlayProvider}from ${JSON.stringify(project + '/src/components/UI/PanelDialog')};import{NotesPage}from ${JSON.stringify(project + '/src/components/UI/NotesPage')};
const query=new URLSearchParams(location.search);const Overlay=({children}:any)=>{const[layer,setLayer]=React.useState<HTMLElement|null>(null);return <div className="assistant-panel-host"><div className="assistant-panel-content"><PanelOverlayProvider container={layer}><div className="ai-sidebar-pane ai-notes-pane">{children}</div><div className="ai-overlay-layer" ref={setLayer}/></PanelOverlayProvider></div></div>};const offset=Number(query.get('offset')||0);document.body.style.setProperty('--kudium-primary','#4fa9a3');document.documentElement.style.setProperty('--kudium-primary','#4fa9a3');createRoot(document.getElementById('root')!).render(<Theme accentColor="teal" grayColor="gray" panelBackground="solid" radius="large" style={{"--kudium-primary":"#4fa9a3","--kudium-primary-contrast":"#102b29"} as never} appearance={query.get('theme') as 'light'}><div className="ai-panel-slot ai-panel-open" style={{position:'absolute',top:8,bottom:8,left:offset,right:8,width:'auto',transition:'none'}}><aside className="ai-sidebar ai-sidebar-multi" style={{width:'100%',transition:'none'}}><div className="sidebar-page-columns"><div className="sidebar-page-column" style={{flex:1}}><Overlay><AssistantPanelWindowContext.Provider value={{title:'Notes',floating:false,toggle:()=>{},close:()=>{}} as never}><NotesPage tabs={${JSON.stringify(tabs)} as never}/></AssistantPanelWindowContext.Provider></Overlay></div></div></aside></div></Theme>);`);
fs.writeFileSync(path.join(root, 'index.html'), '<!doctype html><html><head><link rel="stylesheet" href="preview.css"></head><body style="margin:0"><div id="root"></div><script src="preview.js"></script></body></html>');
const plugin = { name: 'fixture', setup(build) {
  build.onLoad({ filter: /\/(AppManager|groupAccess|client)\.tsx?$/ }, (args) => {
    if (args.path.endsWith('/AppManager.ts')) return { contents: `export const AppManager={getAll:()=>${JSON.stringify(tabs)}};export const ScreenManager={getLastAppId:()=>"tab"};` };
    if (args.path.endsWith('/groupAccess.ts')) return { contents: 'export const useGroupAccess=()=>({ready:true,protected:[],unlocked:[],available:true});export const lockedGroup=()=>false;' };
    if (args.path.endsWith('/client.ts')) return { contents: 'export const browser={onState:()=>()=>{},command:()=>{},confirm:async()=>true,nativeMenu:items=>window.fixtureMenu(items)};' };
    return undefined;
  });
} };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  try {
    await esbuild.build({ entryPoints: [path.join(root, 'preview.tsx')], bundle: true, platform: 'browser', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, nodePaths: [path.join(project, 'node_modules')], outfile: path.join(root, 'preview.js'), plugins: [plugin], logLevel: 'error' });
    let opened = 0;
    const open = async (theme, width, offset = 0) => {
      win?.destroy();
      win = new BrowserWindow({ show: true, width: width + offset, height: 760, useContentSize: true, webPreferences: { preload: path.join(root, 'preload.cjs'), contextIsolation: true, backgroundThrottling: false, partition: `notes-review-${(opened += 1)}` } });
      win.webContents.on('console-message', (details) => { if (details.level === 'error') console.log('RENDER', details.message); });
      await win.loadFile(path.join(root, 'index.html'), { query: { theme, offset: String(offset) } });
      win.webContents.debugger.attach('1.3');
      await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
      await wait(350);
    };
    const run = (code) => win.webContents.executeJavaScript(code);
    const until = async (code, label = code) => { for (let i = 0; i < 80; i++) { if (await run(code)) return; await wait(50); } await win.webContents.capturePage().then((image) => fs.writeFileSync(path.join(out, 'failure.png'), image.toPNG())); throw new Error(`Timed out: ${label}`); };
    const store = async (test, label) => { for (let i = 0; i < 80; i++) { if (test()) return; await wait(50); } console.log(JSON.stringify(items, null, 1)); throw new Error(`Not stored: ${label}`); };
    const shot = async (name) => {
      await wait(250);
      const layout = await run(`(()=>{const page=document.querySelector('.notes-page').getBoundingClientRect();const header=[...document.querySelectorAll('.notes-toolbar button')].filter(e=>e.getClientRects().length).map(e=>{const r=e.getBoundingClientRect();return{label:e.getAttribute('aria-label'),x:r.x,right:r.right}}).sort((a,b)=>a.x-b.x);return{scroll:document.documentElement.scrollWidth<=innerWidth,left:page.left,right:page.right,header,wide:[...document.querySelectorAll('.notes-editor')].some(e=>e.scrollWidth>e.clientWidth+1)}})()`);
      assert(layout.scroll && !layout.wide, `${name}: overflows`);
      layout.header.forEach((item, i) => { assert(item.x >= layout.left - 1 && item.right <= layout.right + 1, `${name}: ${item.label} outside`); if (i) assert(item.x >= layout.header[i - 1].right - 1, `${name}: ${item.label} overlaps`); });
      fs.writeFileSync(path.join(out, `${name}.png`), (await win.webContents.capturePage()).toPNG());
    };
    const key = (keyCode, modifiers = []) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); if (keyCode.length === 1 && !modifiers.length) win.webContents.sendInputEvent({ type: 'char', keyCode }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); };
    // Input rules listen for typed characters, so nothing is pasted in.
    const type = async (text) => { for (const letter of text) { if (letter === '\n') key('Return'); else key(letter === ' ' ? 'Space' : letter), letter === ' ' && win.webContents.sendInputEvent({ type: 'char', keyCode: ' ' }); await wait(12); } };
    const row = (title) => `[...document.querySelectorAll('.notes-history-row > button:first-child')].find(e=>e.getAttribute('aria-label')===${JSON.stringify(title)})`;
    const show = async (title) => {
      if (!(await run(`!!${row(title)}`))) await run(`document.querySelector('[aria-label="Note history"]').click()`);
      await until(`!!${row(title)}`, title);
      await run(`${row(title)}.click()`);
      await until(`document.querySelector('.notes-title')?.value===${JSON.stringify(title)}&&!!document.querySelector('.notes-rich-editor')`, `${title} opens`);
      await wait(200);
    };

    for (const theme of ['light', 'dark']) for (const width of [300, 420, 760]) {
      items = fixtures();
      await open(theme, width);
      await until(`document.querySelectorAll('.todo-row').length===3`, 'Today');
      await shot(`${theme}-${width}-today`);
      await show('Spring launch');
      await until(`document.querySelectorAll('.note-task-date[data-due]').length===2`, 'dates');
      await shot(`${theme}-${width}-note`);
      await show('Tasks');
      await shot(`${theme}-${width}-tasks`);
      await run(`document.querySelector('[aria-label="Note options"]').click()`);
      await shot(`${theme}-${width}-options`);
      await run(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    }

    // Opening notes saves nothing.
    assert.deepEqual(items, fixtures().map((item) => ({ ...item, ...(item.todo ? { todo: { ...item.todo, items: item.todo.items.map((task, i) => ({ ...task, ...(task.completedAt ? { completedAt: items.find((x) => x.id === item.id).todo.items[i].completedAt } : {}) })) } } : {}) })), 'Reading changes nothing');

    // The picker stays by its date and inside a panel that starts mid-window.
    const chip = (title) => `[...document.querySelectorAll('.note-task-date')].find(e=>e.getAttribute('aria-label').includes(${JSON.stringify(title)}))`;
    const place = async (title, name, aligned = true) => {
      await run(`${chip(title)}.click()`);
      await until(`!!document.querySelector('.todo-date-popover')`, `${name} opens`);
      await wait(250);
      const at = await run(`(()=>{const box=e=>{const r=e.getBoundingClientRect();return{left:r.left,right:r.right,top:r.top,bottom:r.bottom}};const e=document.querySelector('.todo-date-popover');return{picker:box(e),chip:box(${chip(title)}),panel:box(document.querySelector('.sidebar-page-column')),wide:e.scrollWidth>e.clientWidth+1}})()`);
      const { picker, panel } = at;
      fs.writeFileSync(path.join(out, `${name}.png`), (await win.webContents.capturePage()).toPNG());
      assert(picker.left >= panel.left && picker.right <= panel.right && picker.top >= panel.top && picker.bottom <= panel.bottom && !at.wide, `${name}: inside the panel ${JSON.stringify(at)}`);
      const apply = await run(`(()=>{const a=document.querySelector('.todo-date-apply').getBoundingClientRect(),p=document.querySelector('.todo-date-popover').getBoundingClientRect();return a.bottom<=p.bottom&&document.elementFromPoint(a.x+a.width/2,a.y+a.height/2)?.className==='todo-date-apply'})()`);
      assert(apply, `${name}: Apply is reachable`);
      assert(await run(`(()=>{const day=document.activeElement,p=document.querySelector('.todo-date-popover'),r=day.getBoundingClientRect();return day.getAttribute('aria-pressed')==='true'&&r.top>=p.getBoundingClientRect().top&&r.bottom<=document.querySelector('.todo-date-footer').getBoundingClientRect().top})()`), `${name}: starts on the chosen day, in view`);
      if (aligned) assert(Math.min(Math.abs(picker.top - at.chip.bottom), Math.abs(at.chip.top - picker.bottom)) < 16, `${name}: beside its date ${JSON.stringify(at)}`);
      if (aligned) assert(picker.left <= at.chip.right && picker.right >= at.chip.left, `${name}: over its date ${JSON.stringify(at)}`);
      return at;
    };
    for (const theme of ['light', 'dark']) for (const width of [240, 420, 900]) {
      items = fixtures();
      await open(theme, width, 500);
      await show('Spring launch');
      await place('Write the brief', `date-${theme}-${width}`);
      key('Escape');
      await until(`!document.querySelector('.todo-date-popover')`, 'closes');
      await until(`document.activeElement.matches('.notes-rich-editor .ProseMirror,.ProseMirror')`, 'writing resumes');
      await place('Choose photography', `date-edge-${theme}-${width}`);
    }
    // The smallest app window.
    win.setContentSize(920, 560);
    await wait(300);
    key('Escape');
    await until(`!document.querySelector('.todo-date-popover')`, 'closes');
    await place('Write the brief', 'date-short', false);
    // It follows the note as it scrolls.
    items = fixtures();
    find('launch').notes += '\n\nMore'.repeat(40);
    await open('light', 420, 500);
    await show('Spring launch');
    const unscrolled = await place('Write the brief', 'date-scroll-before');
    await run(`(()=>{let e=${chip('Write the brief')};while(e&&!(e.scrollHeight>e.clientHeight+1&&/auto|scroll/.test(getComputedStyle(e).overflowY)))e=e.parentElement;e.scrollTop+=40})()`);
    await wait(200);
    const scrolled = await run(`({chip:${chip('Write the brief')}.getBoundingClientRect().bottom,picker:document.querySelector('.todo-date-popover').getBoundingClientRect().top})`);
    assert(unscrolled.chip.bottom - scrolled.chip > 20, 'Note scrolled');
    assert(Math.abs(scrolled.picker - scrolled.chip) < 16, `Follows scrolling ${JSON.stringify(scrolled)}`);

    items = fixtures();
    await open('light', 420);
    await show('Spring launch');
    await run(`document.querySelector('.notes-rich-editor li[data-checked=false] input').click()`);
    await store(() => find('launch').todo.items[0].completedAt, 'tick');
    assert.equal(find('launch').todo.items[0].today, day(), 'Ticking keeps the date');
    assert(find('launch').notes.includes('- [ ] task:brief'), 'Places stay');
    assert(find('launch').notes.includes('| Pricing | Lin'), 'Table survives');
    await until(`document.querySelector('.notes-completed span').textContent==='2 completed'`, 'count');
    await run(`document.querySelector('.notes-completed button').click()`);
    assert.equal(await run(`[...document.querySelectorAll('.notes-rich-editor li[data-checked=true]')].some(e=>e.getClientRects().length)`), false);
    await shot('completed-hidden');
    await run(`document.querySelector('.notes-completed button').click()`);

    // Dates from the note itself.
    await run(`[...document.querySelectorAll('.note-task-date')].find(e=>e.getAttribute('aria-label').includes('projector')).click()`);
    await until(`!!document.querySelector('.todo-date-popover')`, 'date picker');
    await shot('date-picker');
    const near = await run(`(()=>{const a=document.querySelector('.todo-date-popover').getBoundingClientRect(),b=[...document.querySelectorAll('.note-task-date')].find(e=>e.getAttribute('aria-label').includes('projector')).getBoundingClientRect();return {gap:Math.min(Math.abs(a.top-b.bottom),Math.abs(b.top-a.bottom))}})()`);
    assert(near.gap < 24, `Picker sits by its task ${JSON.stringify(near)}`);
    await run(`[...document.querySelectorAll('.todo-date-shortcuts button')].find(e=>e.textContent==='Tomorrow').click()`);
    await run(`document.querySelector('.todo-date-apply').click()`);
    await store(() => find('launch').todo.items.find((task) => task.id === 'projector').today === day(1), 'date');
    await until(`document.querySelectorAll('.note-task-date[data-due]').length===2&&!document.querySelector('.todo-date-popover')`, 'date shown');

    // A task added elsewhere appears without reopening the note.
    find('launch').todo.items.push({ id: 'outside', title: 'Added from Today' });
    changed();
    await until(`document.querySelector('.notes-rich-editor').textContent.includes('Added from Today')`, 'outside change');

    // Delete completed keeps the writing.
    await run(`[...document.querySelectorAll('.notes-completed button')][1].click()`);
    await store(() => !find('launch').todo.items.some((task) => task.completedAt), 'delete completed');
    await until(`!document.querySelector('.notes-completed')`, 'footer leaves');
    assert((await run(`document.querySelector('.notes-rich-editor').textContent`)).includes('Simple beats clever'));

    // A new note written by hand: title, text, checklist, undo.
    await run(`document.querySelector('[aria-label="New note"]').click()`);
    await until(`document.activeElement?.classList.contains('notes-title')`, 'title focus');
    await type('Weekend\n');
    await until(`document.activeElement?.classList.contains('notes-rich-editor')`, 'body focus');
    await type('Plan\n- [ ] Pack bags\nCall Sam\n\nAfter');
    await store(() => items.some((item) => item.title === 'Weekend' && item.todo?.items.length === 2 && item.notes.endsWith('After')), 'typed checklist');
    const weekend = items.find((item) => item.title === 'Weekend');
    assert.deepEqual(weekend.todo.items.map((task) => task.title), ['Pack bags', 'Call Sam']);
    const localToday = new Date().toLocaleDateString('en-CA');
    assert(weekend.todo.items.every((task) => task.today === localToday), 'New tasks are for today');
    await until(`document.querySelectorAll('.note-task-date[data-day=today]').length===2`, 'today labels');
    await shot('typed-checklist');
    // One switch makes it a plain list; the next task follows its neighbours.
    const options = `document.querySelector('[aria-label="Note options"]')`;
    await run(`${options}.click()`);
    const plan = `[...document.querySelectorAll('.notes-options-popup .notes-option-row')].find(e=>/Show tasks in Today/.test(e.textContent))?.querySelector('[role=switch]')`;
    await until(`!!(${plan})`, 'plan switch');
    await shot('plan-switch');
    await run(`${plan}.click()`);
    await store(() => items.find((item) => item.title === 'Weekend').todo.items.every((task) => !task.today), 'dates removed');
    await until(`${plan}?.getAttribute('aria-checked')==='false'`, 'switch off');
    await run(`${options}.click()`);
    await until(`!document.querySelector('.notes-options-popup')`, 'options close');
    await shot('plain-list');
    const call = weekend.todo.items[1].id;
    await run(`(()=>{const p=[...document.querySelectorAll('.notes-rich-editor li p')][1];const s=getSelection();s.setPosition(p.firstChild,4)})()`);
    await wait(80);
    await type(' uncle');
    await store(() => items.find((item) => item.title === 'Weekend').todo.items[1].title === 'Call uncle Sam', 'renamed');
    assert.equal(items.find((item) => item.title === 'Weekend').todo.items[1].id, call, 'Editing words keeps the task');

    // Toolbar: checklist, table, format and copy.
    await run(`document.querySelector('[aria-label="New note"]').click()`);
    await until(`document.querySelector('.notes-title').value===''&&document.activeElement?.classList.contains('notes-title')`, 'another note');
    await type('Tools\n');
    await run(`document.querySelector('[aria-label="Checklist"]').click()`);
    await type('First');
    await until(`document.querySelector('.notes-rich-editor li[data-checked]')?.textContent.includes('First')`, 'checklist button');
    // A table asked for from a checkbox goes below the list.
    await run(`document.querySelector('[aria-label="Table"]').click()`);
    await until(`document.querySelectorAll('.notes-rich-editor > .note-table th').length===3`, 'table');
    // A cell is one line of text, so heading shortcuts stay ordinary words.
    await type('# Name');
    assert.equal(await run(`document.querySelectorAll('.notes-rich-editor table :is(h1,h2,h3)').length`), 0, 'No headings in cells');
    await run(`(()=>{const p=document.querySelector('.notes-rich-editor th p');getSelection().setPosition(p.firstChild,2)})()`);
    await wait(80);
    key('Backspace'); key('Backspace');
    await wait(80);
    await shot('table-new');
    answer = 'Add Row Below';
    await run(`document.querySelector('[aria-label="Table"]').click()`);
    await until(`document.querySelectorAll('.notes-rich-editor tr').length===4`, 'row');
    answer = null;
    await run(`document.querySelector('[aria-label="Text format"]').click()`);
    await wait(200);
    assert(menu.some((item) => item.label === 'Checklist') && menu.some((item) => item.label === 'Title'), 'One format menu');
    assert(menu.filter((item) => ['Heading', 'Checklist', 'Divider'].includes(item.label)).every((item) => item.enabled === false), 'Cells keep to text');
    await store(() => items.some((item) => item.title === 'Tools' && /\| Name/.test(item.notes) && item.todo.items[0].title === 'First'), 'tools saved');
    const before = await clipboard.readText();
    await clipboard.clear();
    win.focus();
    await run(`document.querySelector('[aria-label="Copy note"]').click()`);
    await wait(300);
    if (await run(`!!document.querySelector('[aria-label="Copied"]')`)) {
      const copied = await clipboard.readText();
      assert(copied.startsWith('# Tools\n\n- [ ] First'), copied);
      assert(/<table/.test(await run(`navigator.clipboard.read().then(async ([item])=>(await item.getType('text/html')).text())`)));
      console.log('COPY checked');
      await clipboard.writeText(before);
    } else console.log('COPY unavailable without window focus');

    // Tables grow from their edges, in one undoable step each.
    const size = () => run(`(()=>{const rows=[...document.querySelectorAll('.note-table tr')];return rows.length+'x'+rows[0].children.length+':'+rows.map(r=>[...r.children].every(c=>c.tagName==='TH')?'h':[...r.children].some(c=>c.tagName==='TH')?'mixed':'d').join('')})()`);
    const pointer = async (selector, click = false, button = 'left') => {
      const at = await run(`(()=>{const e=${selector};e.scrollIntoView({block:'nearest',inline:'nearest'});const r=e.getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
      win.webContents.sendInputEvent({ type: 'mouseMove', ...at });
      await wait(200);
      if (click) { win.webContents.sendInputEvent({ type: 'mouseDown', ...at, button, clickCount: 1 }); win.webContents.sendInputEvent({ type: 'mouseUp', ...at, button, clickCount: 1 }); await wait(200); }
    };
    const cell = (text) => `[...document.querySelectorAll('.note-table :is(td,th)')].find(e=>e.textContent===${JSON.stringify(text)})`;
    const edge = (name) => `document.querySelector('.note-table-add[data-edge=${name}]')`;
    const shown = (name) => run(`getComputedStyle(${edge(name)}).opacity`);
    for (const [theme, width] of [['light', 420], ['dark', 420], ['light', 240]]) {
      items = fixtures();
      await open(theme, width, 200);
      await show('Spring launch');
      const name = `table-${theme}-${width}`;
      assert.equal(await shown('bottom'), '0', 'Quiet at rest');
      const still = await run(`document.querySelector('.note-table').getBoundingClientRect().height`);
      await pointer(cell('Ada'));
      assert.deepEqual([await shown('start'), await shown('end'), await shown('bottom')], ['1', '1', '1'], 'Hover shows every edge');
      assert.equal(await run(`document.querySelector('.note-table').getBoundingClientRect().height`), still, 'Nothing moves');
      const bounds = await run(`(()=>{const p=document.querySelector('.sidebar-page-column').getBoundingClientRect();return [...document.querySelectorAll('.note-table-add')].every(e=>{const r=e.getBoundingClientRect();return r.left>=p.left&&r.right<=p.right})})()`);
      assert(bounds, 'Edges stay inside the panel');
      assert(await run(`[...document.querySelectorAll('.note-table :is(td,th)')].every(e=>e.getBoundingClientRect().height<44)`), `${name}: words stay whole`);
      fs.writeFileSync(path.join(out, `${name}-hover.png`), (await win.webContents.capturePage()).toPNG());
      assert.equal(await size(), '3x3:hdd');
      await pointer(edge('bottom'), true);
      assert.equal(await size(), '4x3:hddd');
      await type('New');
      await pointer(edge('end'), true);
      assert.equal(await size(), '4x4:hddd');
      await type('Due');
      await pointer(edge('start'), true);
      assert.equal(await size(), '4x5:hddd');
      await type('No');
      await store(() => /\| No\s*\| Piece\s*\| Owner\s*\| State\s*\| Due/.test(find('launch').notes) && /\|\s*\| New\s*\|/.test(find('launch').notes), `${name} saved`);
      await wait(250);
      assert(await run(`(()=>{const w=document.querySelector('.tableWrapper').getBoundingClientRect(),c=${cell('No')}.getBoundingClientRect();return c.left>=w.left-1&&c.right<=w.right+1})()`), 'The new column is in view');
      fs.writeFileSync(path.join(out, `${name}-grown.png`), (await win.webContents.capturePage()).toPNG());
      for (const item of ['No', 'col']) { key('z', ['meta']); await wait(100); if (item === 'col' && (await size()) !== '4x4:hddd') { key('z', ['meta']); await wait(100); } }
      assert.equal(await size(), '4x4:hddd', 'Undo');
      // A right-click acts on the cell under the pointer.
      menu = null;
      answer = 'Delete Row';
      await pointer(cell('Pricing'), true, 'right');
      await until(`![...document.querySelectorAll('.note-table td')].some(e=>e.textContent==='Pricing')`, 'row deleted under the pointer');
      answer = null;
      await pointer(cell('Owner'), true, 'right');
      const table = menu.find((item) => item.label === 'Table').submenu;
      assert(table.filter((item) => item.enabled === false).map((item) => item.label).join() === 'Add Row Above,Delete Row', 'Headings stay first');
    }

    // Markdown view edits the same tasks.
    await show('Tasks');
    await run(`document.querySelector('[aria-label="Note options"]').click()`);
    await until(`!!document.querySelector('.notes-options-popup')`);
    await run(`[...document.querySelectorAll('.notes-options-popup .notes-option-row')].find(e=>/Edit as Markdown/.test(e.textContent)).querySelector('[role=switch]').click()`);
    await until(`!!document.querySelector('.notes-markdown-source textarea')`, 'source');
    const source = await run(`document.querySelector('.notes-markdown-source textarea').value`);
    assert(source.includes('- [x] Renew passport') && !source.includes('task:'), source);
    await run(`document.querySelector('[aria-label="Note options"]').click()`);
    await until(`!document.querySelector('.notes-options-popup')`);
    await shot('markdown-view');

    fail = true;
    await show('Reading list').catch(() => {});
    await run(`(()=>{const e=document.querySelector('.notes-title');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'Changed');e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await until(`!!document.querySelector('.notes-error')`, 'save error');
    await shot('save-error');
    console.log(`PASS: notes as one document. Captures: ${out}`);
    app.exit(0);
  } catch (error) { console.error(error.stack); app.exit(1); }
});
