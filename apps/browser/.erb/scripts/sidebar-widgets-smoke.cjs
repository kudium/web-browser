// Production sidebar components with disposable update, audio and to-do fixtures.
// Run through background-electron.cjs.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sidebar-widgets-'));
console.log(dir);
app.setPath('userData', dir);
const build = require('esbuild').build({
  stdin: {
    resolveDir: process.cwd(),
    loader: 'tsx',
    contents: `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {Theme} from '@radix-ui/themes';
import '@radix-ui/themes/styles.css';
import './src/renderer/index.css';
import {AIChatSwitcher} from './src/components/UI/AIChatSwitcher';
import {FavoritesLayout} from './src/components/UI/FavoritesLayout';
import {SidebarWidgets} from './src/components/UI/SidebarWidgets';
import {SidebarReader} from './src/components/UI/SidebarReader';
import {MediaSession} from './src/components/UI/SidebarMediaWidget';
import {ActionSuggestions} from './src/components/UI/ActionSuggestions';
import {SuggestionsWidget} from './src/components/UI/SuggestionsWidget';
import {AppUpdateBanner} from './src/components/UI/AppUpdateBanner';
window.electron={passwordManager:async()=>[],siteDeveloper:{onSuggestionsChanged:()=>()=>{}},browser:{
 onReadAloud:fn=>{window.read=()=>fn({token:'a',id:'a',text:'One\\nTwo',lang:'en',title:'Everything about the weather'});return ()=>{};},
 readerSpeech:async()=>({installed:false})}};
window.SpeechSynthesisUtterance=class{};
Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>[{voiceURI:'one',name:'Voice',localService:true,lang:'en'}],addEventListener(){},removeEventListener(){},speak(item){window.utterance=item},resume(){},pause(){},cancel(){}}});
const tabs=[{id:'a',name:'News'},{id:'b',name:'Music'}],states={b:{mediaPlaying:true,sidebarMediaEligible:true,title:'Song'}};
function Fixture(){
 const [columns,setColumns]=React.useState(null),[space,switchSpace]=React.useState('space1'),[theme,setTheme]=React.useState('dark');
 const [groups,setGroups]=React.useState(false),[tips,setTips]=React.useState(false);
 window.setGroups=setGroups;window.showTips=value=>{window.tips=value;setTips(value);};
 window.switchSpace=switchSpace;window.setTheme=setTheme;
 return <Theme appearance={theme}><main className="workspace" data-glass="true">
 <aside className="workspace-sidebar" style={{width:464}}><div className="sidebar-pager"><div className="sidebar-page">
 <FavoritesLayout enabled layout={groups?"groups":"list"} groupPanel={<div className="group-view-tabs"><div className="group-view-title">Research</div></div>} onWidgetColumns={setColumns} onListMode={()=>{}} dropHandlers={{}} favorites={<div className="favorites-grid">Studio</div>}>
 <div className="space-heading">Work</div><div className="sidebar-tab-list-region">Research</div></FavoritesLayout>
 </div></div>
 <SidebarWidgets space={space} columns={columns} onError={console.error} items={{
 updates:<AppUpdateBanner/>,media:<MediaSession tabs={tabs} states={states} selectedId="a" onSelect={()=>{}} onCommand={()=>{}}/>,
 reader:<SidebarReader tabs={tabs} states={states} onSelect={()=>{}}/>,
 suggestions:<SuggestionsWidget expanded onHide={()=>{}}><ActionSuggestions groupId={tips?"tips":"tasks"} onMarketplace={()=>true} onGroupView={async()=>{}} onOpenPanel={()=>{}}/></SuggestionsWidget>
 }}/>
 <div className="sidebar-bottom">Library</div></aside>
 <div style={{position:'absolute',right:20,top:24,width:260,height:400}}>
 <AIChatSwitcher pinned onClose={()=>{window.closedHistory=true}} state={{conversations:[{id:'a',title:'Reading list',running:true},{id:'b',title:'Weekly plan'},{id:'c',title:'Travel notes'}]}} onChange={async change=>{window.changed=change}}/>
 </div></main></Theme>
}
createRoot(document.querySelector('#root')).render(<Fixture/>);
`,
  },
  bundle: true,
  outfile: dir + '/test.js',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [
    {
      name: 'fixtures',
      setup(b) {
        b.onResolve({ filter: /\/useTodoEntries$/ }, () => ({
          path: 'tasks',
          namespace: 'mock',
        }));
        b.onResolve({ filter: /browser\/client$/ }, () => ({
          path: 'browser',
          namespace: 'mock',
        }));
        b.onResolve({ filter: /\/AccountSyncSuggestion$/ }, () => ({
          path: 'tips',
          namespace: 'mock',
        }));
        b.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path: p }) => ({
          loader: 'js',
          contents:
            p === 'browser'
              ? `export const browser={devices:()=>new Promise((resolve,reject)=>{window.failDevice=reject}),nativeMenu:async items=>window.choice,preferences:async()=>({}),onAppUpdates:f=>{window.update=f;return()=>{}},appUpdates:async()=>({status:'available',currentVersion:'1.0.1',version:'1.0.2'})};`
              : p === 'tips'
                ? 'export function useSyncSuggestionEligibility(){return false}'
                : `const empty=[];const entries=['Make a crumb bread','Review article'].map((title,i)=>({title,id:String(i),noteId:'list',today:'2026-12-13'}));export function useTodoEntries(){return {entries:window.tips?empty:entries,day:'2026-12-13'}}`,
        }));
      },
    },
  ],
});
fs.writeFileSync(
  dir + '/index.html',
  '<link rel="stylesheet" href="test.css"><div id="root"></div><script src="test.js"></script>',
);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
Promise.all([build, app.whenReady()])
  .then(async () => {
    const win = new BrowserWindow({
      show: false,
      width: 940,
      height: 580,
      webPreferences: { backgroundThrottling: false },
    });
    const web = win.webContents,
      run = (code) => web.executeJavaScript(code);
    web.on('console-message', (e) => {
      if (e.level === 'error') console.error(e.message);
    });
    await win.loadFile(dir + '/index.html');
    web.focus();
    await wait(350);
    const shot = async (name) => {
      await wait(130);
      fs.writeFileSync(
        path.join(dir, name + '.png'),
        (await web.capturePage()).toPNG(),
      );
    };
    async function checkGaps(label, expected) {
      const gaps =
        await run(`[...document.querySelectorAll('.widget-stack')].flatMap(stack => {
        const cards = [...stack.querySelectorAll('.app-update-reminder,.sidebar-media-widget,.recommendation-card[data-front]')]
          .filter(card=>card.getClientRects().length).map(card=>card.getBoundingClientRect());
        return cards.slice(1).map((card,i)=>card.top-cards[i].bottom);
      })`);
      console.log(label, gaps);
      assert.deepEqual(gaps, Array(expected).fill(6));
    }
    const layout = () =>
      run(
        `Object.fromEntries([...document.querySelectorAll('.widget-stack')].map(s=>[s.dataset.column||'one',[...s.children].map(e=>e.dataset.widget)]))`,
      );
    const point = async (selector) =>
      run(
        `(()=>{const el=document.querySelector('${selector}');const r=el.getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()`,
      );
    const move = async (p) => {
      web.sendInputEvent({ type: 'mouseMove', ...p });
      await wait(80);
    };
    const drag = async (id, target, dy = 0, cancel = false) => {
      const from = await point('[data-widget=' + id + '] .widget-grip');
      const dest = await point(target);
      dest.y += dy;
      await move(from);
      await move(from);
      web.sendInputEvent({
        type: 'mouseDown',
        button: 'left',
        clickCount: 1,
        ...from,
      });
      await wait(50);
      web.sendInputEvent({
        type: 'mouseMove',
        button: 'left',
        modifiers: ['leftButtonDown'],
        ...dest,
      });
      await wait(100);
      await shot('drag-' + id);
      assert.ok(
        await run(`(() => {
        const lift = document.querySelector('.drag-lift:popover-open').getBoundingClientRect();
        const slot = document.querySelector('.drag-destination').getBoundingClientRect();
        return Math.abs(lift.height - slot.height) < 1 && Math.abs(lift.width - slot.width) <= 4 &&
          Math.abs(lift.left + lift.width/2 - ${dest.x}) <= 2 && Math.abs(lift.top - ${dest.y}) <= 8;
      })()`),
        'Full widget follows the grip with a fitted destination',
      );
      if (cancel) {
        web.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
        web.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
        await wait(60);
      }
      web.sendInputEvent({
        type: 'mouseUp',
        button: 'left',
        clickCount: 1,
        ...dest,
      });
      await wait(230);
      assert.equal(
        await run(
          "document.querySelectorAll('.drag-lift,.drag-destination').length",
        ),
        0,
      );
    };
    async function checkHistory(side) {
      await run(`window.transfer=new DataTransfer();
      window.rows=[...document.querySelectorAll('.ai-chat-history-row')];
      window.sendDrag=(node,type,y)=>node.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,clientX:node.getBoundingClientRect().left+12,clientY:y,dataTransfer:transfer}));
      sendDrag(rows[0],'dragstart',rows[0].getBoundingClientRect().top+12)`);
      await wait(60);
      await run(
        `sendDrag(rows[1],'dragover',rows[1].getBoundingClientRect().${side === 'before' ? 'top+3' : 'bottom-3'})`,
      );
      await shot('history-' + side);
      assert.ok(
        await run(`(()=>{
        const r=rows[1].getBoundingClientRect(),h=rows[0].getBoundingClientRect().height;
        const y='${side}'==='before'?r.top-4-h/2:r.bottom+4+h/2;
        const target=document.elementFromPoint(r.left+24,y);
        if(target!==rows[1]||parseFloat(getComputedStyle(target,'::after').height)!==h)return false;
        sendDrag(target,'dragover',y);
        sendDrag(target,'drop',y);
        sendDrag(rows[0],'dragend',y);
        return !document.querySelector('[data-reorder-slot]') && changed.id==='a' && changed.beforeId==='${side === 'before' ? 'b' : 'c'}';
      })()`),
        'The entire history slot accepts a drop ' + side,
      );
    }
    await checkHistory('after');
    const resize = async width => {
      await run(`document.querySelector('.workspace-sidebar').style.width='${width}px'`);
      await wait(350);
    };
    const checkColumn = async side => {
      const result = await run(`(()=>{
        const card = document.querySelector('[data-widget=suggestions] .browser-recommendations');
        const parent = card.closest('[data-column]');
        return [parent?.dataset.column,card.getBoundingClientRect().width > 100,
          card.scrollWidth <= card.clientWidth,document.querySelector('.widget-stack-single').childElementCount];
      })()`);
      assert.deepEqual(result, [side,true,true,0]);
    };
    await run("window.setGroups(true);window.savedCard=document.querySelector('.suggestion-open');undefined");
    await resize(464);
    await checkColumn('right');
    await shot('groups-dark');
    await run("window.choice='across';document.querySelector('[data-widget=suggestions] .widget-grip').click()");
    await wait(120);
    await checkColumn('left');
    await shot('groups-left');
    await run("document.querySelector('.favorites-space-layout').style.setProperty('--favorites-width','140px')");
    await wait(180);
    await checkColumn('right');
    await shot('groups-small');
    await run("document.querySelector('.favorites-space-layout').style.setProperty('--favorites-width','176px');document.querySelector('.group-rail-toggle').click()");
    await wait(180);
    await checkColumn('right');
    await shot('groups-rail');
    await run("document.querySelector('.group-rail-toggle').click()");
    await wait(180);
    await checkColumn('left');
    await resize(380);
    await checkColumn('left');
    await resize(290);
    await checkColumn('right');
    assert(await run("window.savedCard===document.querySelector('.suggestion-open')"), 'Card retained across placement changes');
    await shot('groups-narrow');
    await run("window.setTheme('light');window.showTips(true)");
    await wait(150);
    await checkColumn('right');
    await shot('tips-narrow');
    await resize(464);
    await checkColumn('left');
    await shot('tips-left');
    assert(await run(`(()=>{
      const later=document.querySelector('.recommendation-later');
      const primary=later.previousElementSibling;
      return later.getBoundingClientRect().bottom <= later.closest('.widget-stack').getBoundingClientRect().bottom &&
        Math.abs(later.getBoundingClientRect().top-primary.getBoundingClientRect().top)<2;
    })()`), 'Both recommendation actions fit in a narrow saved column');
    await run("window.setTheme('dark')");
    await shot('tips-left-dark');
    await run("window.setTheme('light')");
    await run("window.choice='reset';document.querySelector('[data-widget=suggestions] .widget-grip').click()");
    await wait(130);
    await checkColumn('right');
    await shot('tips-default');
    web.debugger.attach();
    const send = (name, args) => web.debugger.sendCommand(name, args);
    await send('DOM.enable');
    await send('CSS.enable');
    const { root } = await send('DOM.getDocument');
    const done = ['hooks', 'import', 'sync', 'appearance', 'shortcuts'];
    for (const theme of ['light', 'dark']) {
      if (theme === 'dark') {
        await run("window.choice='across';document.querySelector('[data-widget=suggestions] .widget-grip').click()");
        await wait(130);
        await checkColumn('left');
      }
      await run("window.setTheme('" + theme + "')");
      const completed = [...done];
      for (const id of ['group-view', 'devices', 'autofill', 'recent-tabs']) {
        await run(`localStorage.setItem('kudium-browser-recommendations-v1', JSON.stringify({
          started: Date.now()-6*86400000, hiddenUntil:0, done:${JSON.stringify(completed)}
        }));window.dispatchEvent(new StorageEvent('storage',{key:'kudium-browser-recommendations-v1'}))`);
        await wait(100);
        const button = '.recommendation-actions button:first-child';
        const { nodeId } = await send('DOM.querySelector', {nodeId:root.nodeId,selector:button});
        await send('CSS.forcePseudoState', {nodeId,forcedPseudoClasses:['hover']});
        await shot(id + '-' + theme);
        await send('CSS.forcePseudoState', {nodeId,forcedPseudoClasses:[]});
        await run("document.querySelector('" + button + "').focus()");
        web.sendInputEvent({type:'keyDown',keyCode:'Tab'});
        web.sendInputEvent({type:'keyUp',keyCode:'Tab'});
        await wait(70);
        assert(await run("document.activeElement.matches('.recommendation-later:focus-visible')"));
        await shot(id + '-focus-' + theme);
        if (id === 'devices') {
          await run("document.querySelector('" + button + "').click()");
          await wait(70);
          assert(await run("document.querySelector('.recommendation-later').disabled"));
          await shot('pending-' + theme);
          await run('window.failDevice(new Error())');
          await shot('error-' + theme);
          assert(await run("!!document.querySelector('.browser-recommendations [role=alert]')"));
        }
        completed.push(id);
      }
    }
    web.debugger.detach();
    await run("window.choice='reset';document.querySelector('[data-widget=suggestions] .widget-grip').click()");
    await wait(130);
    await run("window.setGroups(false);window.setTheme('dark');window.showTips(false)");
    await wait(180);
    await run('read()');
    await wait(150);
    await run('utterance.onend()');
    await wait(100);
    await run('utterance.onend()');
    await move({ x: 600, y: 100 });
    await shot('start');
    await checkGaps('Two columns', 2);
    const original = await layout();
    await drag('reader', '[data-widget=updates]', -10, true);
    assert.deepEqual(await layout(), original);
    assert.equal(await run('!!window.closedHistory'), false);
    await drag('suggestions', '[data-widget=updates]', -10);
    await drag('reader', '[data-widget=updates]', -10);
    await move({ x: 600, y: 100 });
    await shot('stack');
    await checkGaps('Stacked on left', 3);
    assert.deepEqual((await layout()).left, [
      'suggestions',
      'reader',
      'updates',
      'media',
    ]);
    await drag('media', '[data-widget=updates]', -8);
    assert.deepEqual((await layout()).left, [
      'suggestions',
      'reader',
      'media',
      'updates',
    ]);
    await checkGaps('Reordered', 3);
    await drag('updates', '.current-space-column');
    assert.deepEqual((await layout()).right, ['updates']);
    await run('switchSpace("other");setTheme("light")');
    await shot('other');
    assert.deepEqual((await layout()).right, ['reader', 'suggestions']);
    await run('switchSpace("space1")');
    await wait(100);
    assert.deepEqual((await layout()).right, ['updates']);
    await run(
      "document.querySelector('.workspace-sidebar').style.width='300px'",
    );
    await wait(400);
    await shot('single');
    await checkGaps('Single column', 3);
    assert.equal((await layout()).one.length, 4);
    assert(
      await run(
        "document.querySelector('.reader-progress').innerText==='Finished'",
      ),
    );
    await run(
      "document.querySelector('.workspace-sidebar').style.width='464px'",
    );
    await wait(400);
    assert.deepEqual((await layout()).left, ['suggestions', 'reader', 'media']);
    await run(
      "window.choice='across';document.querySelector('[data-widget=media] .widget-grip').click()",
    );
    await wait(100);
    assert.deepEqual((await layout()).right, ['updates', 'media']);
    await run(
      "window.choice='reset';document.querySelector('[data-widget=media] .widget-grip').click()",
    );
    await wait(100);
    assert.deepEqual((await layout()).left, ['updates', 'media']);
    web.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' });
    web.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' });
    await run(
      "document.querySelector('[data-widget=media] .widget-grip').focus()",
    );
    await shot('focus');
    await checkHistory('before');
    await run(
      "window.update({status:'downloading',progress:46,version:'1.0.3'})",
    );
    await shot('pending');
    await run(
      "document.querySelector('.favorites-space-layout').style.setProperty('--favorites-width','140px')",
    );
    await shot('minimum');
    await checkGaps('Minimum Favorites width', 2);
    await drag('updates', '.current-space-column');
    await drag('media', '.current-space-column');
    await move({ x: 600, y: 100 });
    await shot('right');
    await checkGaps('Stacked on right', 3);
    await run("window.update({status:'unavailable'})");
    await shot('hidden');
    await checkGaps('Hidden update', 2);
    console.log('PASS');
    app.exit(0);
  })
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
