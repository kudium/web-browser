// Electron fixture: actual built-in pages, disposable profile, no remote pages.
const { app, BrowserWindow, WebContentsView, ipcMain } = require('electron');
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  assert = require('assert');
const root = process.cwd();
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-sidebar-pages-'));
app.setPath('userData', temp);
const esbuild = require(root + '/node_modules/esbuild');
esbuild.buildSync({
  stdin: {
    resolveDir: root,
    loader: 'tsx',
    contents: `
import React,{useState,useLayoutEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {Theme} from '@radix-ui/themes';
import {AISidebar} from './src/components/UI/AISidebar';
import {useSidebarPages} from './src/utils/hooks/useSidebarPages';
import {fittedSidebarPageWidths,sidebarAreaWidth} from './src/utils/hooks/useSidebarPageWidths';
import {SidebarPageAreaResizeHandle} from './src/components/UI/SidebarPageAreaResizeHandle';
import {panelDockMaxWidth,panelDockMaxHeight} from './src/utils/panelDock';
import {useSidebarLayout} from './src/utils/hooks/useSidebarLayout';
import {useTabSwitcher} from './src/utils/hooks/useTabSwitcher';
import {tabThumbnailIdentity} from './src/browser/tabThumbnails';
import {loginProfileKey} from './src/utils/groups';
document.documentElement.dataset.platform='${process.platform}';
const recentItems=[{id:'atlas',name:'Atlas board',url:'https://atlas.example/board',sessionId:'work',sessionName:'Atlas Studio',icon:''},{id:'notes',name:'Release notes',url:'https://notes.example',sessionId:'work',sessionName:'Atlas Studio',icon:''},{id:'design',name:'Design brief',url:'https://design.example',sessionId:'work',sessionName:'Atlas Studio',icon:''}];
function App(){
 const [feature,setFeature]=useState({});window.setFeature=setFeature;
 const [nativePanels,setNativePanels] = useState();window.setNativePanels=setNativePanels;
 const [recentId,setRecentId]=useState('atlas'),[recentFrames,setRecentFrames]=useState({});
 const mru=useTabSwitcher(recentItems,recentId,tab=>setRecentId(tab.id),'work');
 window.visitRecent=setRecentId; window.closeRecent=()=>sidebar.closePage('panels');
 window.cacheRecent=image=>setRecentFrames({atlas:{id:'atlas',identity:tabThumbnailIdentity(loginProfileKey(recentItems[0]),recentItems[0].url),image}});
 const recentSource={read:group=>mru.getRecentTabs(50,tab=>!group||tab.sessionId===group),subscribe:mru.subscribeRecentTabs,getSnapshot:mru.getRecentRevision,selectedId:recentId,onSelect:setRecentId,thumbnails:recentFrames};
 const [bottomTarget,setBottomTarget]=useState(null),[leftTarget,setLeftTarget]=useState(null),[topTarget,setTopTarget]=useState(null),[height,setHeight]=useState(innerHeight);
 const sidebar=useSidebarPages(false,'assistant'),[selected,setSelected]=useState('assistant'),[size,setSize]=useState(innerWidth);
 const docks=useSidebarLayout({pages:sidebar.pages,activePage:sidebar.activePage,layoutMode:sidebar.layoutMode}),widths=docks;
 window.setPageDock=docks.changeDock;
 const viewport=useRef(null), workspaceTarget=useRef(null);
 useLayoutEffect(()=>{const observer=new ResizeObserver(()=>{const r=viewport.current.getBoundingClientRect();window.fixture.geometry({x:r.x,y:r.y,width:r.width,height:r.height})});observer.observe(viewport.current);const resize=()=>{setSize(innerWidth);setHeight(innerHeight)};addEventListener('resize',resize);return()=>{observer.disconnect();removeEventListener('resize',resize)}},[]);
 window.resetPageDocks=docks.resetDocks;window.resetPageWidths=widths.resetWidths;
 const right=sidebar.visiblePages.filter(page=>docks.position(page)==='right'),bottom=sidebar.visiblePages.filter(page=>docks.position(page)==='bottom');
 const left=sidebar.visiblePages.filter(page=>docks.position(page)==='left'),top=sidebar.visiblePages.filter(page=>docks.position(page)==='top');
 const maxArea=panelDockMaxWidth(size-16,Number(!!right.length)+Number(!!left.length));
 const rowLimit=panelDockMaxHeight(height-60,Number(!!top.length)+Number(!!bottom.length));
 const bottomHeight=Math.min(docks.bottomHeight,rowLimit),topHeight=Math.min(docks.topHeight,rowLimit);
 const leftWidth=Math.min(maxArea,sidebarAreaWidth(left,fittedSidebarPageWidths(left,widths.widths,368,maxArea)));
 const rightWidths=fittedSidebarPageWidths(right,widths.widths,368,maxArea);
 const width=Math.min(maxArea,sidebarAreaWidth(right,rightWidths));
 window.closePage=sidebar.closePage;window.openPage=page=>{setSelected(page);sidebar.openPage(page)};
 window.pageActivation=sidebar.activation; window.setPageWidths=widths.changeWidths;window.reorderPage=sidebar.reorder;
 window.dockBottom=()=>sidebar.pages.forEach(page=>docks.changeDock(page,'bottom'));
 window.metrics=()=>({docks:docks.docks,widths:widths.widths,pages:sidebar.pages,mode:sidebar.layoutMode,scroll:document.querySelector('.ai-sidebar').scrollLeft,overflow:(()=>{const s=document.querySelector('.ai-sidebar');return s.scrollWidth-s.clientWidth})(),viewport:(()=>{const r=viewport.current.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}})(),columns:[...document.querySelectorAll('.sidebar-page-column:not([hidden])')].map(c=>{const r=c.getBoundingClientRect();return{id:c.dataset.sidebarPage,x:r.x,y:r.y,width:r.width,height:r.height}})});
 const [appearance,setAppearance]=useState('dark');window.appearance=setAppearance;
 return <Theme appearance={appearance}><div ref={workspaceTarget} className="workspace hidden-sidebar" data-panel-dock="independent" style={{'--ai-sidebar-width':'368px','--right-panels-width':width+'px','--panel-bottom-height':bottomHeight+'px','--panel-top-height':topHeight+'px','--left-panels-width':leftWidth+'px'}}><main className="browser-shell"><div className="browser-chrome" style={{height:44}}>Independent sidebar pages</div><div className="browser-body"><div className="browser-viewport" ref={viewport}/><div className={'ai-panel-slot '+(right.length?'ai-panel-open':'')}><SidebarPageAreaResizeHandle pages={right} widths={rightWidths} maxAreaWidth={maxArea} target={workspaceTarget} onChange={widths.changeWidths} onResizingChange={()=>{}}/><AISidebar {...feature} sidebarPanels={nativePanels} recentTabsSource={recentSource} openedPages={sidebar.visiblePages} retainedPages={sidebar.pages} layoutMode={sidebar.layoutMode} onLayoutModeChange={sidebar.setLayoutMode} activation={sidebar.activation} selectedPage={sidebar.activePage} onReorder={sidebar.reorder} dockPosition="right" pageDocks={docks.docks} onPageDockChange={docks.changeDock} onPanelDraggingChange={next=>window.fixture.dragging(next)} bottomTarget={bottomTarget} leftTarget={leftTarget} topTarget={topTarget} maxPageAreaWidth={maxArea} pageWidths={widths.widths} onPageWidthsChange={widths.changeWidths} sidebarPane={selected} onSidebarPaneChange={page=>{setSelected(page);sidebar.openPage(page)}} onSidebarClose={sidebar.closePage}/></div><div className={'ai-bottom-panel-slot '+(bottom.length?'ai-panel-open':'')}><aside className="ai-sidebar ai-sidebar-multi"><div className="sidebar-page-columns" ref={setBottomTarget}/></aside></div><div className={'ai-left-panel-slot '+(left.length?'ai-panel-open':'')}><aside className="ai-sidebar ai-sidebar-multi"><div className="sidebar-page-columns" ref={setLeftTarget}/></aside></div><div className={'ai-top-panel-slot '+(top.length?'ai-panel-open':'')}><aside className="ai-sidebar ai-sidebar-multi"><div className="sidebar-page-columns" ref={setTopTarget}/></aside></div></div></main></div></Theme>
};createRoot(document.getElementById('root')).render(<App/>);
`,
  },
  bundle: true,
  outfile: temp + '/fixture.js',
  define: { 'process.env.NODE_ENV': '"production"' },
});
const css = fs
  .readFileSync(root + '/src/renderer/index.css', 'utf8')
  .replace(/^@import[^;]+;/, '');
const theme = fs.readFileSync(
  root + '/node_modules/@radix-ui/themes/styles.css',
  'utf8',
);
fs.writeFileSync(
  temp + '/index.html',
  `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'unsafe-inline'; img-src data:; script-src 'self'"><style>${theme}\n${css}\nhtml,body{margin:0}</style><div id="root"></div><script src="fixture.js"></script>`,
);
fs.writeFileSync(
  temp + '/preload.cjs',
  `
const {contextBridge,ipcRenderer}=require('electron');
const stop=()=>()=>{};
const ai={conversations:async()=>({selectedId:'fixture',conversations:[],draft:'',history:[]}),tasks:async()=>[],onTasks:stop,taskStatus:async()=>({busy:false,resumable:false}),queue:async()=>({messages:[],paused:false}),onQueue:stop,settings:async()=>({endpoint:'http://127.0.0.1:9/v1',model:'Fixture',hasKey:true,remembered:false}),mcpStatus:async()=>({running:false}),onMCP:stop,onSettings:stop,onEvent:stop,groups:async()=>({groupId:null,groups:[]}),skills:async()=>[],takeOver:async()=>true,resumeExternal:async()=>true};
contextBridge.exposeInMainWorld('electron',{ai,
  passwordManager:async request=>request.action==='autofillPanel'?{status:{items:[],enabled:false,autofill:false}}:[],
  onPasswordManagerChanged:stop,onPasswordManagerLock:stop,activity:async()=>[],onActivityChanged:stop,ipcRenderer:{on:stop,sendMessage:()=>{}},browser:{onState:stop,onTabRequest:stop,
  devices:async()=>({prefs:{enabled:false},phones:[]}),onDevices:stop,
  sidebarPanels: request=>ipcRenderer.invoke('browser-sidebar-panels',request),
  onSidebarPanelDrag: callback=>{
    const listener=(_,drag)=>callback(drag);
    ipcRenderer.on('browser-sidebar-panel-drag',listener);
    return ()=>ipcRenderer.removeListener('browser-sidebar-panel-drag',listener);
  },
  nativeMenu:items=>ipcRenderer.invoke('sidebar-pages-menu',items)}});
contextBridge.exposeInMainWorld('fixture',{geometry:bounds=>ipcRenderer.invoke('sidebar-pages-geometry',bounds),dragging:active=>ipcRenderer.invoke('sidebar-pages-dragging',active)});
`,
);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app
  .whenReady()
  .then(async () => {
    const win = new BrowserWindow({
      width: 1500,
      height: 800,
      show: true,
      webPreferences: {
        preload: temp + '/preload.cjs',
        sandbox: true,
        contextIsolation: true,
        backgroundThrottling: false,
      },
    });
    const page = new WebContentsView({
      webPreferences: { sandbox: true, backgroundThrottling: false },
    });
    page.setBounds({ x: 8, y: 44, width: 1400, height: 600 });
    win.contentView.addChildView(page);
    ipcMain.handle('sidebar-pages-geometry', (event, bounds) => {
      if (event.sender === win.webContents)
        page.setBounds(
          Object.fromEntries(
            Object.entries(bounds).map(([key, value]) => [
              key,
              Math.round(value),
            ]),
          ),
        );
    });
    const dragChanges=[];
    ipcMain.handle('sidebar-pages-dragging', (event, active) => { dragChanges.push(active); if (event.sender === win.webContents) page.setVisible(!active); });
    let menuItems = [],
      menuChoice;
    ipcMain.handle('sidebar-pages-menu', (_event, items) => {
      menuItems = items;
      return (
        items
          .flatMap((item) => item.submenu || [item])
          .find((item) => item.label === menuChoice)?.id || null
      );
    });
    let panelAtShutdown;
    const js = (source) => win.webContents.executeJavaScript(source);
    try {
      await page.webContents.loadURL(
        'data:text/html,' +
          encodeURIComponent(
            '<style>body{background:#eff4f8;font:20px system-ui}</style><input value="Retained page draft"><p>The web page stays live.</p>',
          ),
      );
      esbuild.buildSync({entryPoints:['src/main/windowNavigation.ts'],bundle:true,platform:'node',external:['electron'],outfile:temp+'/navigation.cjs'});
      // Electron creates window.open children internally, outside the background
      // wrapper's BrowserWindow constructor. Make them inert before first paint.
      const setOpenHandler = win.webContents.setWindowOpenHandler.bind(win.webContents);
      win.webContents.setWindowOpenHandler = handler => setOpenHandler(details => {
        const result = handler(details);
        if (result.action !== 'allow') return result;
        return {...result,overrideBrowserWindowOptions:{
          ...result.overrideBrowserWindowOptions,show:false,opacity:0,
          focusable:false,hiddenInMissionControl:true,
          webPreferences:{...result.overrideBrowserWindowOptions.webPreferences,backgroundThrottling:false},
        }};
      });
      win.webContents.on('did-create-window', child=>{
        child.setIgnoreMouseEvents(true);
        child.showInactive();
        child.webContents.focus();
      });
      require(temp+'/navigation.cjs').protectWindowNavigation(win.webContents,require('url').pathToFileURL(temp+'/index.html').href,async()=>{},true);
      esbuild.buildSync({entryPoints:['src/main/sidebarPanels.ts'],bundle:true,platform:'node',external:['electron'],outfile:temp+'/registry.cjs'});
      const registry = require(temp+'/registry.cjs');
      registry.registerSidebarPanelWindow(win);
      await win.loadFile(temp + '/index.html');
      await wait(150);
      const dragTo = target => win.webContents.sendInputEvent({
        type: 'mouseMove', ...target, button: 'left', modifiers: ['leftButtonDown'],
      });
      const cancelDrag = () => {
        win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
        win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
      };
      const beginHeaderDrag = async (id) => {
        await js(`openPage('${id}');undefined`);
        await wait(100);
        const start = await js(`(()=>{const header=document.querySelector('[data-sidebar-page="${id}"] .assistant-page-header');const title=[...header.querySelectorAll('.assistant-page-title,h2')].find(element=>element.getClientRects().length)||header;const r=title.getBoundingClientRect();return{x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()`);
        win.webContents.sendInputEvent({ type: 'mouseMove', ...start });
        win.webContents.sendInputEvent({ type: 'mouseDown', ...start, button: 'left', clickCount: 1 });
        win.webContents.sendInputEvent({ type: 'mouseMove', x: start.x+24, y: start.y+8, button: 'left', modifiers: ['leftButtonDown'] });
        for (let retry=0;retry<30 && !await js(`!!document.querySelector('[data-panel-dragging]')`);retry++) await wait(25);
        assert.equal(await js("document.querySelector('[data-panel-dragging]')?.dataset.sidebarPage"), id, 'Drag starts from the visible header');
        for (let retry=0; retry<10 && page.getVisible(); retry++) await wait(30);
        assert(!page.getVisible(), 'The drop overlay temporarily hides the native page without destroying it: '+JSON.stringify({changes:dragChanges,overlay:await js(`document.querySelectorAll('.sidebar-panel-drop-overlay').length`)}));
      };
      const output = process.env.KUDIUMBROWSER_SMOKE_OUTPUT;
      const capture = async (name) => {
        if (!output) return;
        fs.mkdirSync(output, { recursive: true });
        fs.writeFileSync(
          `${output}/${name}.png`,
          (await win.webContents.capturePage()).toPNG(),
        );
      };
      const checkFloating = async () => {
        await js(`metrics().pages.forEach(closePage);resetPageDocks();openPage('assistant');undefined`);
        await wait(240);
        await js(`window.dragDraft=document.querySelector('[aria-label="Task for AI"]');dragDraft.focus();undefined`);
        win.webContents.focus();
        await win.webContents.insertText('Panel drag test');
        const draft = await js('dragDraft.value');
        assert(draft.includes('Panel drag test'));
        for (const theme of ['light', 'dark']) {
          for (const width of [368, 240]) {
            const narrow = width === 240;
            win.setContentSize(narrow ? 680 : 1120, narrow ? 540 : 740);
            await js(`appearance('${theme}');setPageWidths({assistant:${width}});undefined`);
            await wait(160);
            const options = '[data-sidebar-page="assistant"] [data-header-more]';
            const button = await js(`(()=>{const r=document.querySelector('${options}').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
            win.webContents.sendInputEvent({type:'mouseMove', ...button});
            await wait(80);
            await capture(`hover-${theme}-${width}`);
            win.webContents.sendInputEvent({type:'mouseMove', x:10,y:20});
            win.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab'});
            win.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab'});
            await js(`document.querySelector('${options}').focus({focusVisible:true});undefined`);
            await wait(80);
            await capture(`focus-${theme}-${width}`);
            await beginHeaderDrag('assistant');
            const target = await js(`(()=>{const r=document.querySelector('.browser-viewport').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
            dragTo(target);
            await wait(120);
            assert(await js(`!!document.querySelector('.panel-float-preview')`),'Center shows a floating window');
            await capture(`float-${theme}-${width}`);
            if (narrow) {
              target.x = -50;
              dragTo(target);
              await wait(100);
              assert(await js(`!!document.querySelector('.panel-float-preview')`),'Capture follows pointer outside');
              await capture(`outside-${theme}`);
            }
            await js(`window.addEventListener('pointerup',e=>window.lastDrop={x:e.screenX,y:e.screenY},{once:true,capture:true});undefined`);
            const blocked = theme === 'light' && narrow;
            if (blocked) await js('window.savedOpen=window.open;window.open=()=>null;undefined');
            else if (theme==='light') cancelDrag();
            const origin = win.getContentBounds();
            win.webContents.sendInputEvent({type:'mouseUp', ...target, globalX:origin.x+target.x, globalY:origin.y+target.y, button:'left', clickCount:1});
            await wait(250);
            assert(page.getVisible(), 'Releasing restores the native page');
            const child=BrowserWindow.getAllWindows().find(candidate=>candidate!==win);
            if (blocked) {
              await js('window.open=window.savedOpen;delete window.savedOpen;undefined');
              assert(!child && await js(`dragDraft.isConnected && !!document.querySelector('[role="alert"]')`), 'A blocked window leaves the draft docked with retry feedback');
              await capture('blocked-narrow');
              continue;
            }
            if (theme==='light') {
              assert(!child,'Escape cancels floating');
              continue;
            }
            assert(child,'Release opens a window');
            assert.deepEqual((await js('metrics()')).pages,[]);
            assert.equal(await child.webContents.executeJavaScript(`document.querySelector('[aria-label="Task for AI"]').value`),draft);
            const bounds = child.getBounds();
            const release = await js('lastDrop');
            const area = require('electron').screen.getDisplayNearestPoint(release).workArea;
            const expectedX = Math.max(area.x,Math.min(area.x+area.width-bounds.width, release.x-Math.round(bounds.width/2)));
            assert(Math.abs(bounds.x-expectedX)<=1,JSON.stringify({bounds,area,release,expectedX}));
            assert(bounds.x>=area.x && bounds.y>=area.y && bounds.x+bounds.width<=area.x+area.width && bounds.y+bounds.height<=area.y+area.height,JSON.stringify({bounds,area}));
            const childJS = code => child.webContents.executeJavaScript(code);
            const send = (type, point) => child.webContents.sendInputEvent({
              type, ...point, globalX: from.x + point.x, globalY: from.y + point.y,
              button: 'left', clickCount: 1,
              ...(type === 'mouseMove' && { modifiers: ['leftButtonDown'] }),
            });
            const size = narrow ? 320 : 480;
            child.setContentSize(size, 480);
            const owner = win.getContentBounds();
            child.setPosition(owner.x + owner.width - size, owner.y + 15);
            await wait(180);
            const from = child.getContentBounds();
            const toChild = (x,y) => ({x:Math.round(owner.x+x-from.x),y:Math.round(owner.y+y-from.y)});
            const outside = toChild(-80,100);
            const left = toChild(22,owner.height/2);
            const start = await childJS(`(()=>{const r=document.querySelector('.assistant-page-drag-grip').getBoundingClientRect();return{x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()`);
            const begin = async () => {
              child.webContents.sendInputEvent({type:'mouseMove',...start});
              send('mouseDown',start);
              send('mouseMove',{x:start.x+12,y:start.y+6});
              await wait(40);
            };
            const move = async point => {
              send('mouseMove',point);
              if(point===left){
                for(let i=0;i<30 && !await js(`!!document.querySelector('.panel-drop-preview')`);i++) await wait(25);
              }
              await wait(100);
            };
            for (const mode of ['light','dark']) {
              await js(`appearance('${mode}');undefined`);
              child.webContents.sendInputEvent({type:'mouseMove',...start});
              await wait(160);
              if (output) fs.writeFileSync(`${output}/return-${mode}-${size}.png`, (await child.webContents.capturePage()).toPNG());
              await childJS(`document.querySelector('[data-header-more]').focus({focusVisible:true});undefined`);
              await wait(60);
              if (output) fs.writeFileSync(`${output}/return-focus-${mode}-${size}.png`, (await child.webContents.capturePage()).toPNG());
            }
            await begin();
            await move(outside);
            send('mouseUp',outside);
            await wait(120);
            assert(!child.isDestroyed() && page.getVisible(), 'Outside drop keeps the child open');
            assert(!await js(`!!document.querySelector('.sidebar-panel-drop-overlay')`));
            await begin();
            await move(left);
            assert.equal(await js(`document.querySelector('.panel-drop-preview')?.dataset.dock`),'left','Floating header previews the owner dock');
            await capture(`return-left-${size}`);
            child.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});
            child.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});
            send('mouseUp',left);
            await wait(140);
            assert(!child.isDestroyed() && page.getVisible(), 'Escape cancels the return');
            await begin();
            await move(left);
            assert.equal(await js(`document.querySelector('.panel-drop-preview')?.dataset.dock`),'left','Repeat drag shows the same dock');
            send('mouseUp',left);
            for(let i=0;i<40 && (!child.isDestroyed() || !(await js('metrics()')).pages.length);i++) await wait(30);
            await wait(100);
            assert.equal((await js('metrics()')).docks.assistant,'left');
            assert(page.getVisible(), 'Return restores the page');
            assert(child.isDestroyed());
            assert(await js(`document.querySelector('[aria-label="Task for AI"]')===dragDraft`),'Docking retains the original editor');
            assert.equal(await js('dragDraft.value'),draft);
            await js(`resetPageDocks();undefined`);
            await wait(150);
          }
        }
        // Extension contents stay in the registry. Drag the separate trusted header.
        win.setContentSize(1120,740);
        await js(`setPageDock('assistant','left');undefined`);
        const registryHost = registry.sidebarPanelsFor(win);
        const extension = new WebContentsView();
        await extension.webContents.loadURL('data:text/html,<input value="Retained extension draft">');
        registryHost.register({
          info: {id:'demo',kind:'extension',title:'Fixture extension panel with a long name'},
          contentKey:'demo',createView:()=>extension,
        });
        registryHost.activate('demo');
        registryHost.undock('demo');
        await js(`setNativePanels(${JSON.stringify(registryHost.state())});undefined`);
        await wait(250);
        const child = BrowserWindow.getAllWindows().find(candidate=>candidate!==win);
        assert(child);
        assert.equal(child.getParentWindow(), null, 'The panel stacks independently of its workspace');
        assert(!child.isAlwaysOnTop());
        assert.equal(child.getTitle(), 'Fixture extension panel with a long name');
        const beforeMove = child.getBounds();
        const [ox,oy] = win.getPosition();
        win.setPosition(ox+12,oy+8);
        await wait(120);
        assert.deepEqual(child.getBounds(),beforeMove,'Moving the workspace leaves the panel in place');
        win.setPosition(ox,oy);
        const owner = win.getContentBounds();
        const {nativeTheme} = require('electron');
        const originalTheme = nativeTheme.themeSource;
        let grip;
        for (const width of [520,320]) {
          child.setBounds({x:owner.x+owner.width-width,y:owner.y+8,width,height:480});
          await wait(150);
          const geometry = await child.webContents.executeJavaScript(`(()=>{
            const rect = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
            return {title:rect('b'),grip:rect('span'),dock:rect('a'),height:rect('header').height,
              regions:['header','span','a'].map(selector=>getComputedStyle(document.querySelector(selector)).webkitAppRegion)};
          })()`);
          assert.equal(geometry.height,36);
          assert.equal(extension.getBounds().y,geometry.height);
          assert.deepEqual(geometry.regions,['drag','no-drag','no-drag']);
          assert(geometry.grip.right <= geometry.dock.left);
          if (process.platform === 'darwin') {
            assert(geometry.title.left >= 80 && geometry.title.right <= geometry.grip.left);
            assert.equal(child.getContentBounds().height,child.getBounds().height,'No second system title bar');
            assert.deepEqual(child.getWindowButtonPosition(),{x:12,y:11});
          }
          const center = r=>({x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)});
          grip=center(geometry.grip);
          const saveHeader=async label=>{
            await wait(90);
            if(output) fs.writeFileSync(`${output}/native-${label}-${width}.png`,(await child.webContents.capturePage()).toPNG());
          };
          for (const mode of ['light','dark']) {
            nativeTheme.themeSource=mode;
            child.webContents.sendInputEvent({type:'mouseMove',x:Math.round(width/2),y:18});
            await saveHeader('rest-'+mode);
            child.webContents.sendInputEvent({type:'mouseMove',...center(geometry.dock)});
            await saveHeader(mode);
            child.webContents.sendInputEvent({type:'mouseMove',...grip});
            await saveHeader('grip-'+mode);
            child.webContents.sendInputEvent({type:'mouseMove',x:Math.round(width/2),y:18});
            await child.webContents.executeJavaScript(`document.querySelector('a').focus({focusVisible:true});undefined`);
            await saveHeader('focus-'+mode);
            await child.webContents.executeJavaScript(`document.activeElement.blur();undefined`);
          }
        }
        nativeTheme.themeSource=originalTheme;
        await wait(140);
        const from=child.getContentBounds();
        const moveNative=(type,x,y)=>child.webContents.sendInputEvent({
          type,button:'left',clickCount:1,x,y,globalX:x+from.x,globalY:y+from.y,
          ...(type==='mouseMove'&&{modifiers:['leftButtonDown']}),
        });
        if(output) fs.writeFileSync(`${output}/return-native.png`,(await child.webContents.capturePage()).toPNG());
        const target = await js(`(()=>{const r=document.querySelector('[data-sidebar-page="assistant"]').getBoundingClientRect();return {x:Math.round(r.left+24),y:Math.round(r.top+160)}})()`);
        const x=target.x+owner.x-from.x, y=target.y+owner.y-from.y;
        moveNative('mouseDown',grip.x,grip.y);
        moveNative('mouseMove',x,y);
        await wait(180);
        assert(await js(`!!document.querySelector('.panel-drop-preview[data-between]')`),'Native return previews ordering');
        child.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});
        child.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});
        moveNative('mouseUp',x,y);
        await wait(150);
        assert(page.getVisible() && !child.isDestroyed(),'Escape leaves native panel floating');
        moveNative('mouseDown',grip.x,grip.y);
        moveNative('mouseMove',x,y);
        await wait(150);
        moveNative('mouseUp',x,y);
        await wait(240);
        assert(child.isDestroyed(),'Native drag closes the empty window');
        await js(`setNativePanels(${JSON.stringify(registryHost.state())});undefined`);
        await wait(170);
        const layout=await js('metrics()');
        assert.equal(layout.pages.length,2);
        assert.equal(layout.pages[1],'assistant');
        assert.equal(layout.docks[layout.pages[0]],'left');
        assert(win.contentView.children.includes(extension));
        assert.equal(await extension.webContents.executeJavaScript('document.querySelector("input").value'),'Retained extension draft');
        registryHost.undock('demo');
        panelAtShutdown = BrowserWindow.getAllWindows().find(candidate=>candidate!==win);
        assert(panelAtShutdown && !panelAtShutdown.isDestroyed());
      };
      const checkTitleBars = async () => {
        await js('metrics().pages.forEach(closePage);resetPageDocks();undefined');
        await wait(160);
        for (const name of ['assistant','tasks','developer','email','activity','notes','panels','devices','autofill']) {
          const id = ['devices','autofill'].includes(name) ? 'panels' : name;
          if (name==='devices') await js('setFeature({deviceRequest:1});undefined');
          if (name==='autofill') await js('setFeature({externalAutofillRequest:1});undefined');
          await js(`openPage('${id}');undefined`);
          await wait(180);
          menuChoice = 'Open in window';
          await js(`window.originalHeader=document.querySelector('[data-sidebar-page="${id}"] .assistant-page-header');originalHeader.querySelector('[data-header-more]').click();undefined`);
          await wait(240);
          menuChoice = undefined;
          const child = BrowserWindow.getAllWindows().find(candidate=>candidate!==win);
          assert(child, name+' can float');
          assert.equal(child.getParentWindow(), null);
          assert(!child.isAlwaysOnTop());
          if (process.platform==='darwin') {
            assert.deepEqual(child.getWindowButtonPosition(),{x:12,y:11});
            assert.equal(child.getContentBounds().height,child.getBounds().height,'No extra native title row');
          }
          const pane = code => child.webContents.executeJavaScript(code);
          if (id==='panels') {
            const selected = await pane(`document.querySelector('[data-floating-titlebar] .sidebar-feature-panel-picker').title`);
            assert(selected.toLowerCase().includes(name==='panels'?'recent tabs':name),selected);
          }
          for (const width of [520,process.platform==='darwin'?320:400]) {
            child.setContentSize(width,540);
            for (const mode of ['light','dark']) {
              await js(`appearance('${mode}');undefined`);
              await wait(160);
              const bar = await pane(`(()=>{
                const h=document.querySelector('[data-floating-titlebar]');
                const region=element=>getComputedStyle(element).webkitAppRegion;
                const grip=h.querySelector('.assistant-page-drag-grip'),dock=h.querySelector('[data-header-dock]');
                const controls=[...h.querySelectorAll('button,.assistant-page-drag-grip')].filter(el=>el.offsetWidth).map(el=>{
                  const r=el.getBoundingClientRect();
                  return {x:r.left,right:r.right,label:el.ariaLabel||el.title,region:region(el)};
                }).sort((a,b)=>a.x-b.x);
                return {height:h.offsetHeight,y:h.getBoundingClientRect().top,region:region(h),controls,
                  grip:grip.getBoundingClientRect().x,dock:dock.getBoundingClientRect().x,w:innerWidth};
              })()`);
              const info = name+' '+mode+' '+JSON.stringify(bar);
              child.webContents.sendInputEvent({type:'mouseMove',x:Math.round(bar.dock+13),y:18});
              if (mode==='dark') {
                child.webContents.sendInputEvent({type:'mouseMove',x:12,y:80});
                await pane(`document.querySelector('[data-header-more]').focus();undefined`);
                child.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab'});
                child.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab'});
              }
              await wait(100);
              if (output) fs.writeFileSync(`${output}/bar-${name}-${mode}-${width}.png`,(await child.webContents.capturePage()).toPNG());
              if (mode==='dark') assert(await pane(`document.activeElement.matches('[data-header-dock]')`), 'Tab reaches dock control. '+info);
              assert(bar.height===36 && bar.y===0 && bar.region==='drag',info);
              assert(bar.controls.every((c,i)=>c.region==='no-drag' && c.right<=bar.w && c.x>=(i?bar.controls[i-1].right:process.platform==='darwin'?82:0)-1),info);
              if (process.platform==='darwin') assert(bar.grip===width-64 && bar.dock===width-34,info);
            }
          }
          if (id==='notes' || id==='assistant') {
            await pane(`document.querySelector('[data-floating-titlebar] [aria-controls$="-history-panel"]').click();undefined`);
            await wait(150);
            if (output) fs.writeFileSync(`${output}/history-${id}.png`,(await child.webContents.capturePage()).toPNG());
            assert(await pane(`document.querySelector('.ai-chat-history-panel').getBoundingClientRect().top>=36`), id+' history stays below the title bar');
            await pane(`document.querySelector('.ai-chat-history-panel [aria-label^="Close "]').click();undefined`);
            await wait(120);
          }
          if (id==='notes') {
            await pane(`document.querySelector('[data-floating-titlebar] [aria-label="New note"]').click();undefined`);
            await wait(220);
            if (output) fs.writeFileSync(`${output}/editor-notes.png`,(await child.webContents.capturePage()).toPNG());
            assert(await pane(`!!document.querySelector('.notes-document') && [...document.querySelectorAll('[data-floating-titlebar] .assistant-page-header-actions button[aria-haspopup]')].every(button=>button.offsetWidth && button.getBoundingClientRect().right<=document.querySelector('[data-header-more]').getBoundingClientRect().left)`),'Note editor menu triggers stay visible');
          }
          await pane(`document.querySelector('[data-header-dock]').click();undefined`);
          await wait(180);
          assert(child.isDestroyed(), id+' can dock back');
          assert(await js(`originalHeader===document.querySelector('[data-sidebar-page="${id}"] .assistant-page-header')`), id+' retains its header');
          if (id==='notes') {
            menuChoice = 'Open in window';
            await js(`window.editor=document.querySelector('.notes-document');originalHeader.querySelector('[data-header-more]').click();undefined`);
            await wait(240);
            menuChoice = undefined;
            const reopened = BrowserWindow.getAllWindows().find(candidate=>candidate!==win);
            reopened.close();
            await wait(180);
            assert.deepEqual((await js('metrics()')).pages, [],'Closing a window does not reopen its dock');
            await js(`openPage('notes');undefined`);
            await wait(160);
            assert(await js(`editor && editor===document.querySelector('.notes-document')`),'Reopening Notes retains the editor');
          }
          await js(`closePage('${id}');undefined`);
          await wait(120);
        }
      };
      if (process.argv.includes('--titlebars-only')) {
        await checkTitleBars();
        console.log('PASS: independent, compact floating windows and retained headers across all built-in panel hosts');
        return;
      }
      if (process.argv.includes('--float-only')) {
        await checkFloating();
        console.log('PASS: floating and drag-back for retained Chat and native extension views, cancellation and draft retention');
        return;
      }
      const cached = (await page.webContents.capturePage()).toDataURL();
      await js(`cacheRecent(${JSON.stringify(cached)});openPage('panels');undefined`);
      await wait(150);
      await js(`visitRecent('notes');undefined`);
      for(let i=0;i<40 && await js(`document.querySelectorAll('.recent-tabs-row').length<2`);i++)await wait(30);
      await js(`visitRecent('design');undefined`);
      for(let i=0;i<40 && await js(`document.querySelectorAll('.recent-tabs-row').length<3`);i++)await wait(30);
      const recentOrder = () => js(`Array.from(document.querySelectorAll('.recent-tabs-copy > span')).map(el=>el.textContent)`);
      assert.deepEqual(await recentOrder(), ['Design brief','Release notes','Atlas board']);
      assert.equal(await js(`document.querySelectorAll('.recent-tabs-row [data-captured="true"] > img').length`),1,'Recent tabs uses the cached preview');
      const recentGeometry = await js(`Array.from(document.querySelectorAll('.recent-tabs-row')).map(row=>{const r=row.getBoundingClientRect(),p=row.querySelector('.horizontal-tab-preview').getBoundingClientRect(),t=row.querySelector('.recent-tabs-copy').getBoundingClientRect();return{height:r.height,previewWidth:p.width,previewHeight:p.height,gap:t.left-p.right,contained:t.right<=r.right}})`);
      assert(recentGeometry.every(row=>row.height===66&&row.previewWidth===80&&row.previewHeight===50&&row.gap===12&&row.contained),'Recent previews are compact and aligned: '+JSON.stringify(recentGeometry));
      const recentEvidence = process.env.KUDIUM_SIDEBAR_PAGES_EVIDENCE;
      if(recentEvidence){fs.mkdirSync(recentEvidence,{recursive:true});fs.writeFileSync(path.join(recentEvidence,'recent-tabs.png'),(await win.capturePage()).toPNG());}
      await js(`document.querySelectorAll('.recent-tabs-row')[2].click();undefined`); await wait(80);
      assert.deepEqual(await recentOrder(),['Atlas board','Design brief','Release notes']);
      assert.equal(await js(`document.querySelector('.recent-tabs-row[aria-current="page"] .recent-tabs-copy > span').textContent`),'Atlas board');
      menuChoice='Open in window';
      await js(`document.querySelector('[data-sidebar-page="panels"] [aria-label="Panel options"]').click();undefined`); await wait(180);
      const recentWindow=BrowserWindow.getAllWindows().find(candidate=>candidate!==win);
      assert(recentWindow,'Recent tabs can use the shared floating host');
      assert.equal(await recentWindow.webContents.executeJavaScript(`document.querySelectorAll('.recent-tabs-row').length`),3);
      assert.deepEqual((await js('metrics()')).pages,[],'Pop-out closes only its docked column');
      // Recent tabs intentionally defer reordering while hovered or focused.
      recentWindow.webContents.sendInputEvent({type:'mouseMove',x:12,y:10});
      await recentWindow.webContents.executeJavaScript(`document.activeElement?.blur();document.querySelector('.recent-tabs-panel').dispatchEvent(new MouseEvent('mouseout',{bubbles:true,relatedTarget:document.body}));undefined`);
      await js(`visitRecent('notes');undefined`);await wait(200);
      assert.equal(await recentWindow.webContents.executeJavaScript(`document.querySelector('.recent-tabs-copy > span').textContent`),'Release notes','Floating recent list remains live');
      menuChoice='Dock panel back';
      await recentWindow.webContents.executeJavaScript(`document.querySelector('[aria-label="Panel options"]').click();undefined`);await wait(180);
      assert(recentWindow.isDestroyed(),'Dock back closes the floating window');
      assert.deepEqual((await js('metrics()')).pages,['panels']);
      assert.deepEqual(await recentOrder(),['Release notes','Atlas board','Design brief']);
      menuChoice=undefined;
      await js(`closeRecent();undefined`); await wait(100);
      for (const id of ['developer', 'email', 'assistant']) {
        await js(`openPage('${id}')`);
        await wait(300);
      }
      const evidence = process.env.KUDIUM_SIDEBAR_PAGES_EVIDENCE;
      if (evidence) {
        fs.mkdirSync(evidence, { recursive: true });
        fs.writeFileSync(
          path.join(evidence, 'sidebar-pages-wide.png'),
          (await win.capturePage()).toPNG(),
        );
      }
      let metrics = await js('metrics()');
      assert.deepEqual(metrics.pages, ['developer', 'email', 'assistant']);
      assert.deepEqual(
        metrics.columns.map((c) => c.id),
        metrics.pages,
      );
      assert(metrics.columns.every((c) => c.width === 368 && c.height > 300));
      assert(
        metrics.columns.every(
          (c, i) => i === 0 || c.x >= metrics.columns[i - 1].x + 368,
        ),
        'Columns do not overlap',
      );
      assert(
        page.getVisible(),
        'Opening React pages keeps the native website live',
      );
      assert.equal(
        await page.webContents.executeJavaScript(
          'document.querySelector("input").value',
        ),
        'Retained page draft',
      );
      await js(`window.layoutDraft=document.querySelector('[aria-label="Task for AI"]');layoutDraft.focus();undefined`);
      win.focus();
      win.webContents.focus();
      await win.webContents.insertText('Keep this draft through panel layout changes');
      await wait(100);
      const titleGaps = await js(`Array.from(document.querySelectorAll('.sidebar-page-column:not([hidden]) .assistant-page-header')).flatMap(header=>{const title=header.querySelector('.assistant-page-title'),actions=header.querySelector('.assistant-page-header-actions');return title?.getClientRects().length && actions?.getClientRects().length ? [{gap:actions.getBoundingClientRect().left-title.getBoundingClientRect().right,title:title.textContent}] : []})`);
      assert(titleGaps.length > 0 && titleGaps.every(item=>item.gap >= 12), 'Shared panel titles leave a clear gap before pickers and page actions: ' + JSON.stringify(titleGaps));
      await js(`setPageDock('developer','left');setPageDock('email','top');setPageWidths({developer:500,email:420,assistant:360});undefined`);
      await wait(150);
      menuChoice = 'Single panel';
      await js(`document.querySelector('[data-sidebar-page="assistant"] [aria-label="Panel options"]').click();undefined`);
      await wait(150);
      let layout = await js('metrics()');
      assert.equal(layout.mode, 'single');
      assert.deepEqual(layout.pages, ['developer', 'email', 'assistant']);
      assert.deepEqual(layout.columns.map(column=>column.id), ['assistant']);
      const sharedBounds = (({id,...bounds})=>bounds)(layout.columns[0]);
      assert(menuItems.find(item=>item.label==='Panel layout').submenu.find(item=>item.id==='multiple').checked, 'Header menu checks the current mode');
      const tab = id => `.sidebar-page-columns > .pinned-panel-tabs [data-panel-id="page:${id}"]`;
      const tabShot = async name => {
        if(evidence) fs.writeFileSync(path.join(evidence,'tabs-'+name+'.png'),(await win.capturePage()).toPNG());
      };
      assert.deepEqual(await js(`Array.from(document.querySelectorAll('.pinned-panel-tabs [data-panel-id]'),el=>el.textContent)`), ['Developer','Email','Chat']);
      const timing = await js(`(async()=>{
        const strip = document.querySelector('.pinned-panel-tabs');
        let moves=0;
        const observer=new MutationObserver(records=>{for(const record of records)
          for(const node of record.removedNodes) if(node.classList?.contains('sidebar-page-column-shell')) moves++;});
        observer.observe(document.querySelector('.sidebar-page-columns'), {childList:true});
        const samples=[];
        for(let i=0;i<15;i++){
          const id=['developer','email','assistant'][i%3];
          await new Promise(resolve=>requestAnimationFrame(resolve));
          const button=document.querySelector('[data-panel-id="page:'+id+'"]');
          const start=performance.now();
          button.click();
          await Promise.resolve();
          const current=document.querySelector('.sidebar-page-column:not([hidden])');
          if(current.dataset.sidebarPage!==id) throw Error('Tab did not switch on click: '+id);
          current.getBoundingClientRect();
          samples.push(performance.now()-start);
        }
        observer.disconnect();
        return {stable:strip===document.querySelector('.pinned-panel-tabs'),moves,samples};
      })()`);
      console.log('Panel switch click through layout (ms)',JSON.stringify(timing));
      assert(timing.stable && timing.moves===0,'Switching keeps the tab strip and page shells in place');
      const pressTab = async id => {
        const point = await js(`(()=>{const r=document.querySelector('.pinned-panel-tabs [data-panel-id="page:${id}"]').getBoundingClientRect();return {x:Math.round(r.left+9),y:Math.round(r.top+r.height/2)}})()`);
        const before = await js('pageActivation');
        win.webContents.sendInputEvent({type:'mouseMove',...point});
        win.webContents.sendInputEvent({type:'mouseDown',...point,button:'left',clickCount:1});
        await wait(80);
        assert.equal(await js(`document.querySelector('.sidebar-page-column:not([hidden])').dataset.sidebarPage`), id, 'Tab switches before mouse release');
        win.webContents.sendInputEvent({type:'mouseUp',...point,button:'left',clickCount:1});
        await wait(80);
        assert.equal(await js('pageActivation'),before+1,'Mouse release must not activate the tab twice');
      };
      await pressTab('developer');
      await pressTab('assistant');
      await js(`document.querySelector('${tab('assistant')}').focus();undefined`);
      await wait(100);
      await tabShot('dark-focus');
      await js(`document.querySelector('${tab('assistant')}').dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));undefined`);
      await wait(180);
      assert.equal(await js('document.activeElement.dataset.panelId'),'page:developer');
      await js(`appearance('light');setPageWidths({developer:248});undefined`);
      await wait(150);
      const tabBounds = () => js(`Array.from(document.querySelectorAll('.pinned-panel-tab'), tab =>
        [tab, tab.querySelector('.pinned-panel-tab-select > span'), tab.querySelector('.pinned-panel-tab-close')].map(el => {
          const {x,y,width,height} = el.getBoundingClientRect();
          return {x,y,width,height};
        }))`);
      win.webContents.sendInputEvent({type:'mouseMove',x:2,y:4});
      await js('document.activeElement.blur()');
      await wait(150);
      const restingTabs = await tabBounds();
      const closeVisible = id => js(`getComputedStyle(document.querySelector('${tab(id)}').nextElementSibling).pointerEvents !== 'none'`);
      assert(await closeVisible('developer'), 'Selected tab keeps its close action');
      assert(!await closeVisible('email'), 'Background action stays quiet until hover or focus');
      for (const [box,label,close] of restingTabs) {
        assert(box.height<=24 && label.x+label.width<=close.x && close.x+close.width<=box.x+box.width,
          'Compact tabs keep their label clear of the fixed close control: '+JSON.stringify([box,label,close]));
      }
      await tabShot('light-narrow-rest');
      const scrollTabs = async direction => {
        await js(`document.querySelector('[aria-label="Scroll panel tabs ${direction}"]').click()`);
        await wait(100);
      };
      await scrollTabs('right');
      assert(await js("document.querySelector('.panel-tab-track').scrollLeft > 0"), 'Reveal the last panel without selecting it');
      assert.equal(await js("document.querySelector('.pinned-panel-tabs [aria-current=page]').dataset.panelId"),'page:developer');
      await tabShot('light-narrow-end');
      await scrollTabs('left');
      assert.deepStrictEqual(await tabBounds(),restingTabs,'Returning to the start restores the same tab positions');
      const tabPoint=await js(`(()=>{const r=document.querySelector('${tab('email')}').getBoundingClientRect();return {x:Math.round(r.x+6),y:Math.round(r.y+10)}})()`);
      win.webContents.sendInputEvent({type:'mouseMove',...tabPoint});
      await wait(180);
      assert(await closeVisible('email'),'Hover reveals the background close action');
      assert.deepStrictEqual(await tabBounds(),restingTabs,'Hover must not move any tab, label or close button');
      await tabShot('light-narrow-hover');
      const closeBox=restingTabs[1][2];
      win.webContents.sendInputEvent({type:'mouseMove',x:Math.round(closeBox.x+10),y:Math.round(closeBox.y+10)});
      await wait(150);
      assert.deepStrictEqual(await tabBounds(),restingTabs,'Close-button hover must not move the label');
      await tabShot('light-narrow-close');
      await js(`document.querySelector('.pinned-panel-tabs [aria-label="Close Email"]').focus();undefined`);
      await wait(100);
      assert.deepStrictEqual(await tabBounds(),restingTabs,'Keyboard focus must preserve tab geometry');
      await js(`document.querySelector('.pinned-panel-tabs [aria-label="Close Email"]').click();undefined`);
      await wait(100);
      assert.deepEqual((await js('metrics()')).columns.map(c=>c.id),['developer']);
      assert.deepEqual((await js('metrics()')).pages,['developer','assistant']);
      await js(`setPageWidths({developer:${sharedBounds.width}});openPage('email');reorderPage('email','assistant');appearance('dark');undefined`);
      await wait(120);
      await js(`document.querySelector('${tab('developer')}').click();undefined`);
      await wait(150);
      assert.deepEqual((await js('metrics()')).columns.map(column=>column.id), ['developer']);
      assert.deepEqual((({id,...bounds})=>bounds)((await js('metrics()')).columns[0]), sharedBounds, 'Developer uses the same single-panel dock and width as Chat');
      await js(`document.querySelector('${tab('email')}').click();undefined`);
      await wait(150);
      assert.deepEqual((await js('metrics()')).columns.map(column=>column.id), ['email']);
      assert.deepEqual((({id,...bounds})=>bounds)((await js('metrics()')).columns[0]), sharedBounds, 'Email uses the same single-panel frame');
      await js(`setPageDock('email','left');setPageWidths({email:430});openPage('assistant');undefined`);
      await wait(150);
      const resizedShared = await js('metrics()');
      assert.equal(resizedShared.docks.assistant,'left');
      assert.equal(resizedShared.columns[0].width,430,'Single-panel resizing carries across panel switches');
      await js(`openPage('email');undefined`);
      await wait(100);
      menuChoice = 'Multiple panels';
      await js(`document.querySelector('[data-sidebar-page="email"] [aria-label="Panel options"]').click();undefined`);
      await wait(150);
      assert.deepEqual((await js('metrics()')).columns.map(column=>column.id).sort(), ['assistant','developer','email']);
      assert.deepEqual((await js('metrics()')).docks, {developer:'left',email:'top'});
      assert.deepEqual((await js('metrics()')).widths, {developer:500,email:420,assistant:360});
      await js(`resetPageDocks();resetPageWidths();undefined`);
      await wait(150);
      const draftState=await js(`({same:document.querySelector('[aria-label="Task for AI"]')===layoutDraft,value:layoutDraft.value,connected:layoutDraft.isConnected})`);
      assert(draftState.same&&draftState.value==='Keep this draft through panel layout changes', 'Mode changes retain the same editor and its draft: '+JSON.stringify(draftState));
      assert.equal(await page.webContents.executeJavaScript('document.querySelector("input").value'), 'Retained page draft', 'Panel layout changes preserve the live native webpage');
      menuChoice = undefined;
      const dropDock = async (id, dock) => {
        await beginHeaderDrag(id);
        // The website's nearest edge chooses the side; there are no fixed boxes to find.
        const target = await js(`(()=>{const r=document.querySelector('.browser-viewport').getBoundingClientRect(),d='${dock}';return{x:Math.round(d==='left'?r.left+12:d==='right'?r.right-12:r.left+r.width/2),y:Math.round(d==='top'?r.top+12:d==='bottom'?r.bottom-12:r.top+r.height/2)}})()`);
        dragTo(target);
        win.webContents.sendInputEvent({ type: 'mouseUp', ...target, button: 'left', clickCount: 1 });
        await wait(180);
        assert.equal((await js('metrics()')).docks[id], dock, 'Header drops change only their panel dock');
        assert.equal(await js(`document.querySelectorAll('.sidebar-panel-drop-overlay').length`), 0, 'Dropping removes the hints');
        assert(page.getVisible(), 'The native page is restored after the drop');
      };
      await dropDock('assistant','bottom');
      assert.equal(await js(`document.querySelector('[aria-label="Task for AI"]')===layoutDraft && layoutDraft.value==='Keep this draft through panel layout changes'`), true, 'Header docking retains the same live chat draft');
      assert.equal((await js('metrics()')).columns.filter(column=>column.id!=='assistant').length, 2, 'Other panels remain open');
      await dropDock('assistant','left');
      await dropDock('assistant','top');
      assert.equal(await js(`document.querySelector('[aria-label="Task for AI"]')===layoutDraft && layoutDraft.value==='Keep this draft through panel layout changes'`), true, 'All four dock positions retain the same chat input and draft');
      await dropDock('developer','left');
      await dropDock('email','bottom');
      await js(`openPage('activity');undefined`);
      await wait(180);
      const fourSides = await js('metrics()');
      const byId=Object.fromEntries(fourSides.columns.map(column=>[column.id,column]));
      assert(byId.developer.x+byId.developer.width <= fourSides.viewport.x+1, 'Left panel sits before the webpage');
      assert(byId.activity.x >= fourSides.viewport.x+fourSides.viewport.width-1, 'Right panel sits after the webpage');
      assert(byId.assistant.y+byId.assistant.height <= fourSides.viewport.y+1, 'Top panel sits above the webpage');
      assert(byId.email.y >= fourSides.viewport.y+fourSides.viewport.height-1, 'Bottom panel sits below the webpage');
      assert(fourSides.viewport.width>=248 && fourSides.viewport.height>=180, 'Opposite docks leave usable webpage space: '+JSON.stringify(fourSides));
      await js(`document.querySelector('[aria-label="Close Activity"]').click();undefined`);
      await dropDock('developer','right');
      await dropDock('email','right');
      await dropDock('assistant','right');
      // Any panel can land on either side of any other, on any side of the website.
      const dropBeside = async (id, beside, after, shot) => {
        await beginHeaderDrag(id);
        const target = await js(`(()=>{const r=document.querySelector('[data-sidebar-page="${beside}"]').getBoundingClientRect();return{x:Math.round(r.left+r.width*${after ? 0.8 : 0.2}),y:Math.round(r.top+r.height/2)}})()`);
        dragTo(target);
        for (let retry = 0; retry < 30 && !await js(`!!document.querySelector('.panel-drop-preview[data-between]')`); retry++) await wait(25);
        const preview = await js(`(()=>{const e=document.querySelector('.panel-drop-preview');return e&&{dock:e.dataset.dock,between:e.hasAttribute('data-between'),width:e.offsetWidth}})()`);
        assert(preview?.between && preview.width === 4, `A bar marks the place beside ${beside}: ${JSON.stringify({preview,target,layout:await js('metrics()')})}`);
        if (shot) await capture(shot);
        win.webContents.sendInputEvent({ type: 'mouseUp', ...target, button: 'left', clickCount: 1 });
        await wait(180);
        const { columns } = await js('metrics()');
        const x = (page) => columns.find((column) => column.id === page).x;
        assert(after ? x(id) > x(beside) : x(id) < x(beside), `${id} lands ${after ? 'after' : 'before'} ${beside}`);
        return columns.map((column) => column.id);
      };
      await dropBeside('developer', 'email', false, 'drop-between');
      await dropBeside('developer', 'assistant', false);
      await dropDock('email', 'left');
      await dropBeside('assistant', 'email', false, 'drop-left-bar');
      assert.equal((await js('metrics()')).docks.assistant, 'left', 'Dropping beside a panel joins its side');
      await dropBeside('email', 'developer', true);
      await dropBeside('assistant', 'email', true);
      assert.deepEqual((await js('metrics()')).columns.map((column) => column.id), ['developer', 'email', 'assistant'], 'Panels keep the dropped order');
      assert.equal(await js(`document.querySelector('[aria-label="Task for AI"]')===layoutDraft && layoutDraft.value==='Keep this draft through panel layout changes'`), true, 'Reordering keeps the same live draft');
      // An empty side shows the panel-sized landing area.
      await beginHeaderDrag('assistant');
      for (const [side, x, y] of [['left', 0.05, 0.5], ['bottom', 0.5, 0.95]]) {
        const target = await js(`(()=>{const r=document.querySelector('.browser-viewport').getBoundingClientRect();return{x:Math.round(r.left+r.width*${x}),y:Math.round(r.top+r.height*${y})}})()`);
        dragTo(target);
        await wait(220);
        assert.equal(await js(`document.querySelector('.panel-drop-preview')?.dataset.dock`), side);
        await capture(`drop-${side}-area`);
      }
      await js(`document.querySelector('.radix-themes').classList.replace('dark','light')`);
      await wait(300);
      await capture('drop-area-light');
      await js(`document.querySelector('.radix-themes').classList.replace('light','dark')`);
      cancelDrag();
      win.webContents.sendInputEvent({ type: 'mouseUp', x: 20, y: 20, button: 'left', clickCount: 1 });
      await wait(150);
      await beginHeaderDrag('assistant');
      cancelDrag();
      win.webContents.sendInputEvent({ type:'mouseUp', x:20, y:20, button:'left', clickCount:1 });
      await wait(150);
      assert.equal(await js(`document.querySelectorAll('.sidebar-panel-drop-overlay').length`), 0, 'Cancelling the native drag removes the hints');
      assert.equal((await js('metrics()')).docks.assistant, 'right', 'Cancelling preserves placement');
      await js(`resetPageDocks();undefined`);
      await wait(100);
      const resizePair = async (label, delta) => {
        await js(
          "document.querySelectorAll('.ai-sidebar').forEach(sidebar=>sidebar.scrollLeft=0)",
        );
        const handle = await js(
          `(()=>{const r=document.querySelector('[aria-label="${label}"]').getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+120)}})()`,
        );
        win.webContents.sendInputEvent({ type: 'mouseMove', ...handle });
        win.webContents.sendInputEvent({
          type: 'mouseDown',
          ...handle,
          button: 'left',
          clickCount: 1,
        });
        win.webContents.sendInputEvent({
          type: 'mouseMove',
          x: handle.x + delta,
          y: handle.y,
        });
        await wait(40);
        win.webContents.sendInputEvent({
          type: 'mouseUp',
          x: handle.x + delta,
          y: handle.y,
          button: 'left',
          clickCount: 1,
        });
        await wait(80);
      };
      await resizePair('Resize Developer and Email', 60);
      metrics = await js('metrics()');
      assert.deepEqual(metrics.widths, { developer: 428, email: 308 });
      assert.equal(
        metrics.columns[2].width,
        368,
        'Other page width remains unchanged',
      );
      assert(page.getVisible(), 'Divider drag keeps the native website live');
      await resizePair('Resize panel', -100);
      await resizePair('Resize Developer and Email', 20);
      metrics = await js('metrics()');
      assert.equal(
        metrics.columns.find((c) => c.id === 'developer').width,
        548,
        'Divider commit replaces the previous outer-edge width',
      );
      assert.equal(
        await js(
          "document.querySelector('.workspace').style.getPropertyValue('--sidebar-page-developer-width')",
        ),
        '',
        'Outer drag leaves no inherited width override',
      );
      assert(
        page.getBounds().x + page.getBounds().width <=
          Math.round(metrics.columns[0].x),
        'Native page stays outside panel content',
      );
      await resizePair('Resize Developer and Email', -20);
      await resizePair('Resize panel', 100);
      assert.equal((await js('metrics()')).widths.developer, 428);
      // Dragging far past the website minimum stops; the panels never scroll.
      await resizePair('Resize panel', -700);
      metrics = await js('metrics()');
      assert(metrics.overflow <= 0 && metrics.scroll === 0, 'Panels stay inside their area: ' + JSON.stringify(metrics));
      assert(metrics.viewport.width >= 240, 'The website keeps its minimum');
      await capture('resize-max');
      // Pushing the other way shrinks the nearest panel, then its neighbours.
      await resizePair('Resize panel', 900);
      metrics = await js('metrics()');
      assert.deepEqual(metrics.columns.map((c) => c.width), [240, 240, 240]);
      assert(metrics.overflow <= 0, 'Shrunk panels fill their area');
      assert.equal(await js("document.activeElement?.getAttribute('role')==='separator'"), false, 'Dragging does not focus the divider');
      await js('setPageWidths({developer:428,email:308,assistant:368});undefined');
      await wait(100);
      // Focus styles need a focused page even when this window is in the background.
      win.webContents.debugger.attach();
      await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
      for (const appearance of ['dark', 'light']) {
        await js(`(()=>{const t=document.querySelector('.radix-themes');t.classList.remove('dark','light');t.classList.add('${appearance}')})()`);
        for (const [state, label] of [
          ['hover', 'Resize panel'],
          ['focus', 'Resize Developer and Email'],
        ]) {
          const point = await js(`(()=>{const r=document.querySelector('[aria-label="${label}"]').getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
          win.webContents.sendInputEvent({ type: 'mouseMove', ...(state === 'hover' ? point : { x: 60, y: 20 }) });
          await js(state === 'focus' ? `document.querySelector('[aria-label="${label}"]').focus({focusVisible:true});undefined` : 'document.activeElement.blur();undefined');
          await wait(250);
          const look = await js(`(()=>{const h=document.querySelector('[aria-label="${label}"]');return{strip:getComputedStyle(h).backgroundColor,grip:getComputedStyle(h,'::after').backgroundColor}})()`);
          assert.equal(look.strip, 'rgba(0, 0, 0, 0)', `${state} paints no strip behind the grip`);
          assert.notEqual(look.grip, 'rgba(0, 0, 0, 0)', `${state} shows the grip`);
          await capture(`resize-${state}-${appearance}`);
        }
      }
      await js("(()=>{document.activeElement.blur();const t=document.querySelector('.radix-themes');t.classList.remove('light');t.classList.add('dark')})()");
      win.webContents.debugger.detach();
      await wait(100);
      await js(
        `window.chatInput=document.querySelector('[aria-label="Task for AI"]');chatInput.value='Keep my chat draft';chatInput.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[aria-label="Close Email"]').click()`,
      );
      await wait(300);
      metrics = await js('metrics()');
      assert.deepEqual(metrics.pages, ['developer', 'assistant']);
      assert(
        await js(
          `chatInput===document.querySelector('[aria-label="Task for AI"]')`,
        ),
        'Chat input retains its identity',
      );
      await js("openPage('email')");
      await wait(300);
      assert.deepEqual((await js('metrics()')).pages, [
        'developer',
        'assistant',
        'email',
      ]);
      win.setContentSize(900, 700);
      await wait(300);
      metrics = await js('metrics()');
      assert(
        metrics.scroll > 0,
        'Newly opened page stays reachable in a narrow window',
      );
      assert(
        metrics.columns.every((c) => c.width === 240),
        'Narrow windows retain usable column widths',
      );
      assert(
        page.getBounds().width >= 240,
        'The native website retains usable space: ' +
          JSON.stringify({ bounds: page.getBounds(), metrics }),
      );
      const controls = await js(
        `(()=>{const page=document.querySelector('[data-sidebar-page="email"]');const r=page.getBoundingClientRect();return [...page.querySelectorAll('.assistant-page-header button')].filter(b=>b.getClientRects().length).map(b=>{const x=b.getBoundingClientRect();return {label:b.getAttribute('aria-label'),left:x.left,right:x.right,boundLeft:r.left,boundRight:r.right}})})()`,
      );
      assert(
        controls.every((c) => c.left >= c.boundLeft && c.right <= c.boundRight),
        'Header controls fit their page: ' + JSON.stringify(controls),
      );
      const dockPage = async (id, position) => {
        menuChoice = `Dock panel ${position}`;
        await js(`document.querySelector('[data-sidebar-page="${id}"] [data-header-more]').click();undefined`);
        await wait(100);
      };
      await js("openPage('developer')");
      await wait(80);
      await js(
        "document.querySelector('.ai-panel-slot > .ai-sidebar').scrollLeft=2000",
      );
      await wait(80);
      await js("openPage('developer')");
      await wait(80);
      metrics = await js('metrics()');
      assert(
        metrics.columns.find((c) => c.id === 'developer').x >= 0,
        'Repeated active-page requests reveal a scrolled-out column',
      );
      await js("setPageWidths({developer:1200});openPage('developer')");
      await wait(160);
      metrics = await js('metrics()');
      assert(
        metrics.columns.find((c) => c.id === 'developer').width <= 636,
        'Saved wide panels fit the narrowed dock area',
      );
      const fittedScroll = metrics.scroll;
      await wait(160);
      assert.equal(
        (await js('metrics()')).scroll,
        fittedScroll,
        'Fitting an oversized panel does not oscillate its scroll position',
      );
      await js('setPageWidths({developer:428})');
      await wait(80);
      await dockPage('email', 'bottom');
      metrics = await js('metrics()');
      assert.deepEqual(
        metrics.docks,
        { email: 'bottom' },
        'Only Email changes placement',
      );
      let email = metrics.columns.find((c) => c.id === 'email');
      assert(
        Math.abs(email.width - metrics.viewport.width) < 1,
        'A lone bottom page fills the webpage width',
      );
      assert(
        email.y >= metrics.viewport.y + metrics.viewport.height,
        'Email is below the webpage',
      );
      await dockPage('developer', 'bottom');
      metrics = await js('metrics()');
      assert.deepEqual(metrics.docks, { email: 'bottom', developer: 'bottom' });
      assert.equal(
        metrics.columns.find((c) => c.id === 'assistant').width,
        368,
        'Chat remains on the right',
      );
      assert(
        await js(
          `chatInput===document.querySelector('[aria-label="Task for AI"]')`,
        ),
        'Independent placement retains the chat',
      );
      await dockPage('developer', 'right');
      await dockPage('email', 'right');
      win.setContentSize(1500, 700);
      await wait(300);
      await js('dockBottom()');
      await wait(300);
      metrics = await js('metrics()');
      assert.deepEqual(metrics.pages, ['developer', 'assistant', 'email']);
      assert(
        metrics.columns.every((c) => Math.abs(c.height - 320) <= 1),
        'Bottom dock retains every page',
      );
      assert(
        await js(
          `chatInput===document.querySelector('[aria-label="Task for AI"]')`,
        ),
      );
      await resizePair('Resize Developer and Chat', 20);
      metrics = await js('metrics()');
      assert.equal(metrics.widths.developer, 448);
      assert(metrics.columns.every((c) => c.width >= 240));
      assert(
        Math.abs(
          metrics.columns.reduce((sum, c) => sum + c.width, 0) + 16 - 1484,
        ) < 1,
        'Bottom pages fill the complete row',
      );
      assert(
        metrics.columns.every((c) => Math.abs(c.height - 320) <= 1),
        'Bottom height stays unchanged during width resizing',
      );
      await resizePair('Resize Developer and Chat', 0);
      win.setContentSize(900, 700);
      await wait(300);
      metrics = await js('metrics()');
      assert(
        Math.abs(
          metrics.columns.reduce((sum, c) => sum + c.width, 0) + 16 - 884,
        ) < 1,
        'Bottom pages fit a smaller row',
      );
      if (evidence) {
        fs.mkdirSync(evidence, { recursive: true });
        fs.writeFileSync(
          path.join(evidence, 'sidebar-pages.png'),
          (await win.capturePage()).toPNG(),
        );
      }
      await js(
        "openPage('activity');setPageWidths({developer:240,assistant:240,email:240,activity:240})",
      );
      await wait(150);
      await js('dockBottom()');
      await wait(150);
      const headerGeometry = await js(
        `Array.from(document.querySelectorAll('.sidebar-page-column:not([hidden]) .assistant-page-header')).map(header => ({width:header.clientWidth,scroll:header.scrollWidth,more:!header.querySelector('[data-header-more]').hidden,buttons:Array.from(header.querySelectorAll('button')).filter(button=>!button.hidden).map(button=>({left:button.getBoundingClientRect().left,right:button.getBoundingClientRect().right})),bounds:{left:header.getBoundingClientRect().left,right:header.getBoundingClientRect().right}}))`,
      );
      assert(
        headerGeometry.every((header) => header.scroll <= header.width + 1),
        'Narrow panel headers do not overflow',
      );
      assert(
        headerGeometry.every((header) =>
          header.buttons.every(
            (button) =>
              button.left >= header.bounds.left &&
              button.right <= header.bounds.right,
          ),
        ),
        'Header buttons remain within their own column',
      );
      assert(
        headerGeometry.filter((header) => header.more).length >= 2,
        'Chat and Activity use the shared More menu: ' +
          JSON.stringify(headerGeometry),
      );
      menuChoice = 'Dock panel right';
      await js(
        "document.querySelector('[data-sidebar-page=activity] [data-header-more]').click()",
      );
      await wait(150);
      assert(
        menuItems.some((item) => item.label === 'Clear all'),
        'Activity text actions are available in More',
      );
      assert.equal(
        (await js('metrics()')).docks.activity,
        'right',
        'More uses the existing independent dock action',
      );
      await js(
        'document.querySelector(\'[aria-label="Close Activity"]\').click();setPageWidths({developer:448,assistant:348,email:308})',
      );
      await wait(150);
      metrics = await js('metrics()');
      const restored = new BrowserWindow({
        show: false,
        width: 900,
        height: 700,
        webPreferences: {
          preload: temp + '/preload.cjs',
          sandbox: true,
          contextIsolation: true,
        },
      });
      try {
        await restored.loadFile(temp + '/index.html');
        await wait(300);
        const layout =
          await restored.webContents.executeJavaScript('metrics()');
        assert.deepEqual(
          layout.pages,
          metrics.pages,
          'A new window session restores the complete saved layout',
        );
        assert.deepEqual(layout.docks, metrics.docks);
        assert.deepEqual(layout.widths, metrics.widths);
      } finally {
        restored.destroy();
      }
      await checkTitleBars();
      await checkFloating();
      console.log(
        'PASS: floating and drag-back for retained Chat and native extension views, cancellation, live Recent tabs with cached previews; actual Developer, Email and Chat columns in opening order; independent close/reopen; retained input and live native page; narrow scrolling, four-side header dragging, native cancellation, simultaneous docks, and independent divider drags.',
      );
    } finally {
      if (!page.webContents.isDestroyed()) page.webContents.close();
      win.destroy();
      if (panelAtShutdown) assert(panelAtShutdown.isDestroyed(), 'Workspace shutdown closes its independent panel');
      ipcMain.removeHandler('sidebar-pages-geometry');
      ipcMain.removeHandler('sidebar-pages-menu');
    }
  })
  .then(() => app.quit())
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
app.on('will-quit', () => fs.rmSync(temp, { recursive: true, force: true }));
