// Real Electron product photography with a disposable profile. Fictional demo content.
process.on('warning', (warning) => console.error(warning.stack));
// Requires the renderer dev server on localhost:1212. See demo/README.md.
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path'),
  fs = require('fs'),
  ts = require('typescript'),
  http = require('http');
const rendererURL = process.env.KUDIUM_PHOTO_RENDERER || 'http://localhost:1212';
const runtimeDir = fs.mkdtempSync(
  '/tmp/kudium-showcase-'
);
const out = path.resolve('../web/public/product/demo');
// Homepage scenes: real public websites and a real public repository.
const homeOnly = process.env.KUDIUM_PHOTO_HOME_ONLY === '1';
const designOnly = process.env.KUDIUM_PHOTO_DESIGN_ONLY === '1';
const favoritesOnly = process.env.KUDIUM_PHOTO_FAVORITES_ONLY === '1';
fs.mkdirSync(out, { recursive: true });
for (const [source, target] of [
  ['src/main/browser.ts', 'browser.js'],

  ['src/main/dialogs.ts', 'dialogs.js'],
  ['src/main/siteSettings.ts', 'siteSettings.js'],
  ['src/utils/EventBus.ts', 'EventBus.js'],
  ['src/utils/constant.ts', 'constant.js'],
])
  fs.writeFileSync(
    path.join(runtimeDir, target),
    ts.transpileModule(fs.readFileSync(source, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText
  );
require('esbuild').buildSync({
  entryPoints: ['src/main/dialogs.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron'],
  outfile: path.join(runtimeDir, 'dialogs.js'),
});
require('esbuild').buildSync({
  entryPoints: ['src/main/siteSettings.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron'],
  outfile: path.join(runtimeDir, 'siteSettings.js'),
});
require('esbuild').buildSync({
  entryPoints: ['src/main/downloads.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron', './preferences'],
  outfile: path.join(runtimeDir, 'downloads.js'),
});
require('esbuild').buildSync({
  entryPoints: ['src/main/websitePermissions.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron', './preferences', './dialogs', './siteSettings'],
  outfile: path.join(runtimeDir, 'websitePermissions.js'),
});
fs.writeFileSync(
  path.join(runtimeDir, 'browser-entry.ts'),
  `export * from ${JSON.stringify(
    path.resolve('src/main/electronBrowser')
  )};export * from ${JSON.stringify(path.resolve('src/main/groupLocks'))};export * from ${JSON.stringify(path.resolve('src/main/passwordManager'))};export * from ${JSON.stringify(path.resolve('src/main/localStorage'))};export * from ${JSON.stringify(path.resolve('src/main/taskManager'))};export * from ${JSON.stringify(path.resolve('src/main/browserWindows'))};export * from ${JSON.stringify(path.resolve('src/main/sidebarPanels'))};export * from ${JSON.stringify(path.resolve('src/main/todos'))};`
);
require('esbuild').buildSync({
  entryPoints: [path.join(runtimeDir, 'browser-entry.ts')],
  bundle: true,
  platform: 'node',
  external: [
    'electron',
    './extensions',
    './preferences',
    './downloads',
    './dialogs',
    './siteSettings',
    './history',
    'node-pty',
  ],
  outfile: path.join(runtimeDir, 'electronBrowser.js'),
});
require('fs').copyFileSync(
  require.resolve('electron-chrome-extensions/preload'),
  path.join(runtimeDir, 'chrome-extension-api.preload.js')
);
require('fs').copyFileSync(
  require.resolve('electron-chrome-web-store/preload'),
  path.join(runtimeDir, 'chrome-web-store.preload.js')
);
require('esbuild').buildSync({
  entryPoints: ['src/main/extensions.ts'],
  bundle: true,
  platform: 'node',
  external: [
    'electron',
    './dialogs',
    require.resolve('electron-chrome-extensions'),
    require.resolve('electron-chrome-web-store'),
  ],
  alias: {
    'electron-chrome-extensions': require.resolve('electron-chrome-extensions'),
    'electron-chrome-web-store': require.resolve('electron-chrome-web-store'),
  },
  outfile: path.join(runtimeDir, 'extensions.js'),
});
require('esbuild').buildSync({
  entryPoints: ['src/main/preload.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron'],
  outfile: path.join(runtimeDir, 'preload.js'),
});
require('esbuild').buildSync({
  entryPoints: ['src/main/preferences.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron', './extensions', './dialogs'],
  outfile: path.join(runtimeDir, 'preferences.js'),
});
require('esbuild').buildSync({
  entryPoints: ['src/main/nativeUi.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron', './dialogs'],
  outfile: path.join(runtimeDir, 'nativeUi.js'),
});
require(path.join(runtimeDir, 'nativeUi.js')).registerNativeUi((contents) =>
  Object.values(windows).some((window) => window.webContents === contents)
);
require(path.join(runtimeDir, 'dialogs.js')).showBrowserDialog = async () => ({
  response: 1,
});
require(path.join(runtimeDir, 'preferences.js')).registerPreferences(
  (section) => {
    if (windows.settings) {
      windows.settings.show();
      windows.settings.webContents.send('preferences-section', section);
    }
  },
  (contents) =>
    Object.values(windows).some(
      (win) => !win.isDestroyed() && win.webContents === contents
    ),
  (contents) => windows.settings?.webContents === contents
);
require('esbuild').buildSync({
  entryPoints: ['src/main/history.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron'],
  outfile: path.join(runtimeDir, 'history.js'),
});
require(path.join(runtimeDir, 'history.js')).registerHistory((contents) =>
  Object.values(windows).some((win) => win.webContents === contents)
);
const { registerBrowser } = require(path.join(runtimeDir, 'browser.js'));
const { eventBus } = require(path.join(runtimeDir, 'EventBus.js'));
app.setPath('userData', path.join(runtimeDir, 'user-data'));
app.on('window-all-closed', () => {});
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const windows = {};
require(path.join(runtimeDir, 'electronBrowser.js')).registerGroupLocks(
  (contents) =>
    Object.values(windows).some(
      (win) => !win.isDestroyed() && win.webContents === contents
    ),
  {
    available: async () => false,
    authenticate: async () => {
      throw new Error('OS authentication is outside demo photography.');
    },
  }
);
// Photography owns a disposable profile; storage is ready before rendering.
ipcMain.handle('browser-storage-ready', () => ({available:true,needsRecovery:false}));
const demoWindows = require(path.join(runtimeDir, 'electronBrowser.js')).registerBrowserWindows(async () => { throw new Error('Additional windows are outside demo photography.'); });
eventBus.registerOnMain(ipcMain, windows);
const evaluate = async (win, code) => {
  try {
    return await win.webContents.executeJavaScript(code);
  } catch (error) {
    console.error('Failed UI expression:', code);console.error(await win.webContents.executeJavaScript('document.body.innerText.slice(-6000)'));
    throw error;
  }
};
const demoProject = path.join(runtimeDir, 'atlas-studio');
fs.cpSync(path.resolve('demo/atlas-studio'), demoProject, {recursive:true,filter:source=>!source.split(path.sep).includes('node_modules')});
require('electron').dialog.showOpenDialog = async () => ({
  canceled: false,
  filePaths: [demoProject],
});
process.env.NODE_PATH =
  path.resolve('release/app/node_modules') +
  path.delimiter +
  path.resolve('node_modules');
require('module').Module._initPaths();
let demoTerminals;
process.env.SHELL = '/bin/sh';
process.env.PS1 = 'atlas-studio $ ';
ipcMain.handle('demo-terminal', (_event, group, request) =>
  demoTerminals.request(group, request)
);
const build = require('esbuild').buildSync;
build({
  entryPoints: ['src/main/projectFiles.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron'],
  outfile: path.join(runtimeDir, 'demo-files.cjs'),
});
build({
  entryPoints: ['src/main/projectTerminal.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron', 'node-pty'],
  outfile: path.join(runtimeDir, 'demo-terminal.cjs'),
});
const { ProjectTerminals } = require(path.join(
  runtimeDir,
  'demo-terminal.cjs'
));
const { projectFiles } = require(path.join(runtimeDir, 'demo-files.cjs'));
ipcMain.handle('demo-files', (_event, request) =>
  projectFiles(demoProject, request, () => {})
);
fs.writeFileSync(
  path.join(runtimeDir, 'demo-preload.cjs'),
  `const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('demoFiles',{request:r=>ipcRenderer.invoke('demo-files',r),terminal:(group,r)=>ipcRenderer.invoke('demo-terminal',group,r),onTerminal:callback=>{const listener=(_event,value)=>callback(value);ipcRenderer.on('site-developer-terminal-data',listener);return()=>ipcRenderer.removeListener('site-developer-terminal-data',listener)}});`
);
const imp = (name) => JSON.stringify(path.resolve(name));
fs.writeFileSync(
  path.join(runtimeDir, 'demo.tsx'),
  `
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';import '@radix-ui/themes/styles.css';import ${imp(
    'src/renderer/index.css'
  )};
import {ExternalAISettings} from ${imp('src/components/View/Settings/ExternalAISettings')};
import {DeveloperTerminal} from ${imp('src/components/UI/DeveloperTerminal')};
import {DeveloperFiles} from ${imp(
    'src/components/UI/DeveloperFiles'
  )};import {DeveloperScripts} from ${imp(
    'src/components/UI/DeveloperScripts'
  )};import {SiteDeveloperPanel} from ${imp(
    'src/components/UI/SiteDeveloperPanel'
  )};
const p=new URLSearchParams(location.search);const theme=p.get('theme')||'light';localStorage.setItem('kudiumbrowser-appearance',theme);for(const key of Object.keys(localStorage))if(key.startsWith('kudiumbrowser-file-position:'))localStorage.removeItem(key);
const scripts=[{id:'dev',name:'Start development server',command:'bun run dev',scope:'project'},{id:'check',name:'Check project',command:'bun run check',scope:'project'},{id:'build',name:'Build for production',command:'bun run build',scope:'project'}];
window.electron={ai:{mcpStatus:async()=>({enabled:false,running:false,port:43187,url:'http://127.0.0.1:43187/mcp',clients:[]}),onMCP:()=>()=>{},personalAgents:async()=>({agents:['hermes','openclaw'].map(id=>({id,state:'missing',configPath:''}))})},siteDeveloper:{files:(_id,r)=>window.demoFiles.request(r),scripts:async()=>({scripts}),terminal:window.demoFiles.terminal,onTerminal:window.demoFiles.onTerminal}};
const initial={config:{enabled:true,before:'',after:"const heading = document.querySelector('h1');\\nlog('Project page ready', heading?.textContent);\\n\\n// Keep the collection title accessible.\\nheading?.setAttribute('aria-label', 'Atlas Studio overview');",css:'button:focus-visible {\\n  outline: 3px solid #5aaca8;\\n  outline-offset: 4px;\\n}'},status:'success',logs:[{time:Date.now(),level:'info',message:'Project page ready Good morning, Alex.'},{time:Date.now(),level:'info',message:'After load completed'}]};
function Preview(){const [developer,setDeveloper]=React.useState(initial);return <Theme appearance={theme}><div style={{height:'100vh',padding:24,boxSizing:'border-box',background:theme==='dark'?'#151718':'#fafafa'}}><header style={{display:'flex',gap:16,alignItems:'center',marginBottom:16}}><strong>{p.get('view')==='hooks'?'Website Developer · Atlas Studio':p.get('view')==='terminal'?'Atlas Studio · Terminal':p.get('view')==='external'?'Kudium · External AI':'Atlas Studio · Project files'}</strong><span style={{marginLeft:'auto',fontSize:12,opacity:.55}}>Demonstration workspace</span>{p.get('view')==='files'&&<DeveloperScripts sourceId="atlas" disabled={false}/>}</header>{p.get('view')==='external'?<div className=\"settings-content\" style={{maxWidth:940,margin:'0 auto'}}><ExternalAISettings/></div>:p.get('view')==='terminal'?<div className="ai-sidebar" style={{width:'100%',height:'calc(100vh - 82px)',border:0}}><DeveloperTerminal group="atlas" active openRequest={1} onHide={()=>{}}/></div>:p.get('view')==='files'?<aside className="ai-sidebar" style={{width:'100%',height:'calc(100vh - 82px)',border:0}}><DeveloperFiles sourceId="atlas" projectName="atlas-studio" projectPath=${JSON.stringify(
    demoProject
  )}/></aside>:<div className="site-developer-page" style={{height:'calc(100vh - 82px)'}}><SiteDeveloperPanel origin="http://127.0.0.1:4178" developer={developer} disabled={false} send={(action,patch)=>{if(patch?.developer)setDeveloper({...developer,config:patch.developer})}}/></div>}</div></Theme>}createRoot(document.getElementById('root')).render(<Preview/>);
`
);
build({
  entryPoints: [path.join(runtimeDir, 'demo.tsx')],
  bundle: true,
  platform: 'browser',
  jsx: 'automatic',
  outfile: path.join(runtimeDir, 'demo.js'),
  nodePaths: [path.resolve('node_modules')],
  loader: { '.svg': 'dataurl', '.png': 'dataurl' },
});
fs.writeFileSync(
  path.join(runtimeDir, 'demo.html'),
  '<!doctype html><html><meta charset="utf-8"><link rel="stylesheet" href="demo.css"><body><div id="root"></div><script src="demo.js"></script></body></html>'
);
const featuresOnly=process.env.KUDIUM_PHOTO_FEATURES_ONLY==='1' || designOnly || favoritesOnly;
const featureImages=favoritesOnly ? ['favorites-list-light.png','favorites-list-dark.png'] : designOnly ? ['appearance-aurora.png','appearance-dusk.png','appearance-sand.png','horizontal-previews.png','developer-git.png'] : ['focus-workspace.png','today-workspace.png','email-workspace.png','custom-panels-workspace.png','external-ai-workspace.png'];
const previous=featuresOnly?JSON.parse(fs.readFileSync(path.join(out,'manifest.json'),'utf8')):undefined;
if(previous && (!previous.checks?.length || previous.checks.some(check=>!check.verified)))throw Error('Feature refresh requires a verified full capture manifest.');
const checks = previous ? previous.checks.filter(check=>!featureImages.includes(check.image)).map(check=>({...check,retainedCaptureAt:check.retainedCaptureAt||previous.createdAt})) : [];
const createComponent = () => {
  const window=new BrowserWindow({width:1280,height:800,useContentSize:true,show:true,webPreferences:{preload:path.join(runtimeDir,'demo-preload.cjs'),contextIsolation:true}});
  demoTerminals=new ProjectTerminals(window,()=>demoProject,path.join(runtimeDir,'demo-terminals.json'));
  return window;
};
const reloadMain = async () => {
  await evaluate(windows.main, "const pane=JSON.parse(localStorage.getItem('kudiumbrowser-ai-page-pane')||'\"assistant\"');const pages=localStorage.getItem('kudiumbrowser-ai-page-open')==='true'?[pane]:[];sessionStorage.setItem('kudium-open-sidebar-pages',JSON.stringify(pages));localStorage.setItem('kudium-sidebar-layout',JSON.stringify({pages,activePage:pane}));undefined");
  await windows.main.reload();
};
async function photograph(contents) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await contents.capturePage(undefined, { stayHidden: true, stayAwake: true });
    } catch (error) {
      if (attempt === 2) throw error;
      await wait(700);
    }
  }
}
app
  .whenReady()
  .then(async () => {
    const html = fs.readFileSync(path.join(demoProject, 'public/index.html'));
    const server = http
      .createServer((req, res) => {
        if (req.url === '/v1/models') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ data: [{ id: 'gpt-4.1' }] }));
          return;
        }
        const route = req.url.split('?')[0].slice(1);
        const filename = [
          'brief',
          'research',
          'accessibility',
          'journal',
          'reading',
        ].includes(route)
          ? route + '.html'
          : 'index.html';
        res.setHeader('Content-Type', 'text/html');
        res.end(fs.readFileSync(path.join(demoProject, 'public', filename)));
      })
      .listen(4178, '127.0.0.1');
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const main = new BrowserWindow({
      width: 1440,
      height: 940,
      useContentSize: true,
      show: true,
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 12, y: 11 },
      webPreferences: {
        preload: path.join(runtimeDir, 'preload.js'),
        contextIsolation: true,
        backgroundThrottling: false,
      },
    });
    windows.main = main;
    demoWindows.register(main);
    registerBrowser(main);
    const production = require(path.join(runtimeDir,'electronBrowser.js'));
    if (designOnly || homeOnly) {
      build({entryPoints:['src/main/appTheme.ts'],bundle:true,platform:'node',external:['electron','./dialogs'],outfile:path.join(runtimeDir,'appTheme.js')});
      require(path.join(runtimeDir,'appTheme.js')).registerAppThemeWindow(main,{producer:true});
    }
    await production.initializeLocalStorage();
    production.registerPasswordManager(contents => Object.values(windows).some(win => !win.isDestroyed() && win.webContents===contents));
    production.registerSidebarPanelWindow(main);
    ipcMain.handle('email', (_event, request) => {
      if (request.action !== 'status') throw new Error('Photography does not change email providers.');
      return {available:true,unavailable:[],aliasProviders:[{id:'atlas-aliases',providerId:'simplelogin',label:'SimpleLogin',summary:'studio@atlas.example',configuredAt:Date.now()}],mailboxes:[],aliases:['research','design','updates'].map((name,index)=>({id:'atlas-'+name,email:name+'@atlas.example',providerId:'simplelogin',accountId:'atlas-aliases',forwardTo:['studio@atlas.example'],name:['Research tools','Design workspace','Product updates'][index],enabled:true,createdAt:Date.now()-index*86400000})),messages:[]};
    });
    require(path.join(runtimeDir, 'preferences.js')).updateBrowserPreferences({setupCompleted:true});
    await main.loadURL(rendererURL + '/?view=main');
    await wait(900);
    if (homeOnly) {
      await require('./home-photography.cjs')({ main, production, evaluate, out, runtimeDir, preferences: require(path.join(runtimeDir, 'preferences.js')) });
      main.destroy();
      server.close();
      app.quit();
      return;
    }
    const groups = [
      [
        'Social',
        [
          [
            'YouTube',
            'https://www.youtube.com/results?search_query=creative+desk+setup',
          ],
          ['Mastodon', 'https://blog.joinmastodon.org/'],
          ['Instagram', 'https://www.instagram.com/'],
          ['LinkedIn', 'https://www.linkedin.com/'],
        ],
      ],
      [
        'Work',
        [
          ['Notion', 'https://www.notion.com/'],
          ['Linear', 'https://linear.app/'],
          ['Google Calendar', 'https://calendar.google.com/'],
          ['Slack', 'https://slack.com/'],
        ],
      ],
      [
        'Design',
        [
          ['Figma', 'https://www.figma.com/'],
          ['Dribbble', 'https://dribbble.com/'],
          ['Unsplash', 'https://unsplash.com/'],
          ['Apple', 'https://www.apple.com/ca/'],
        ],
      ],
      [
        'Development',
        [
          ['GitHub', 'https://github.com/'],
          ['Bun', 'https://bun.sh/'],
          ['React', 'https://react.dev/'],
          ['Atlas Studio', 'http://127.0.0.1:4178/'],
        ],
      ],
      [
        'Reading',
        [
          ['Hacker News', 'https://news.ycombinator.com/'],
          ['MDN', 'https://developer.mozilla.org/en-US/'],
          ['Wikipedia', 'https://en.wikipedia.org/wiki/Design'],
          ['The Verge', 'https://www.theverge.com/'],
        ],
      ],
    ];
    const { net } = require('electron');
    const entries = designOnly ? [...[
      ['Stripe','https://stripe.com/'],['MDN','https://developer.mozilla.org/en-US/'],
      ['Apple','https://www.apple.com/ca/macbook-air/'],['React','https://react.dev/learn'],
      ['Bun','https://bun.sh/'],['Tailwind CSS','https://tailwindcss.com/docs'],
    ].map(([name,url])=>({group:'Design & development',name,url,favorite:false})),
      ...[['Inspiration','https://www.apple.com/ca/'],['Documentation','https://react.dev/'],['Tools','https://bun.sh/']].map(([group,url])=>({group,name:group,url,favorite:false})),
      ...[['Figma','https://www.figma.com/'],['GitHub','https://github.com/'],['Bun','https://bun.sh/']].map(([name,url])=>({group:name,name,url,favorite:true})),
    ] : [
      ...groups.flatMap(([group, pages]) =>
        pages.map(([name, url]) => ({ group, name, url, favorite: false }))
      ),
      ...[
        ['ChatGPT', 'https://chatgpt.com/'],
        ['Perplexity', 'https://www.perplexity.ai/'],
        ['Gemini', 'https://gemini.google.com/'],
        ['Google Translate', 'https://translate.google.com/'],
        ['Bun', 'https://bun.sh/'],
      ].map(([name, url]) => ({ group: name, name, url, favorite: true })),
    ];
    const tabs = await Promise.all(
      entries.map(async ({ group, name, url, favorite }, index) => {
        const host = new URL(url).hostname;
        const iconHost = host === '127.0.0.1' ? 'bun.sh' : host;
        const response = (!designOnly || host !== '127.0.0.1') && await net.fetch(
          'https://www.google.com/s2/favicons?domain=' + iconHost + '&sz=64'
        );
        if (response && !response.ok) throw Error('Could not load favicon for ' + name);
        const icon =
          response ? 'data:' +
          (response.headers.get('content-type') || 'image/png') +
          ';base64,' +
          Buffer.from(await response.arrayBuffer()).toString('base64') : '';
        return {
          id: 'demo-' + index,
          name,
          url,
          icon:
            host === '127.0.0.1'
              ? 'data:image/png;base64,' +
                fs
                  .readFileSync('../web/public/product/origin-logo.png')
                  .toString('base64')
              : icon,
          sessionName: group,
          sessionSlug: group.toLowerCase(),
          sessionId: group.toLowerCase(),
          spaceId: 'default',
          folderId: ['Work','Design'].includes(group) ? 'product-studio' : group === 'Development' ? 'engineering' : undefined,
          groupDisplay: designOnly || ['Work','Development'].includes(group) ? 'stack' : 'folder',
          pinned: true,
          favorite,
        };
      })
    );
    await evaluate(
      main,
      `localStorage.setItem('user_apps',${JSON.stringify(
        JSON.stringify(tabs)
      )});localStorage.setItem('user_last_app_id','demo-13');localStorage.setItem('kudiumbrowser-appearance','light');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(
        JSON.stringify([
          {
            id: 'default',
            name: 'Studio',
            color: 'iris',
            icon: 'work',
            folders: [{id:'product-studio',name:'Product Studio'},{id:'engineering',name:'Engineering'}],
            selectedAppId: 'demo-13',
          },
          { id: 'personal', name: 'Personal', color: 'amber', icon: 'home', folders: [] },
        ])
      )});undefined`
    );
    await reloadMain();
    await wait(2500);
    const videoFrames = path.join(runtimeDir, 'video-frames');
    fs.mkdirSync(videoFrames);
    const capture = async (win, name, expected, recording = false) => {
      const targetDir = recording ? videoFrames : out;
      if (!recording) { win.show(); win.moveTop(); await wait(250); }
      if (win === main && !recording) {
        const selected = ['workspace-light','workspace-dark'].includes(name) ? 'demo-13' : ['design-workspace','sidebar-expanded','sidebar-collapsed','folder-group'].includes(name) ? 'demo-11' : name === 'social-workspace' ? 'demo-1' : null;
        if (selected) {
          main.webContents.send('browser-tab-request', { action: 'select', id: selected });
          await wait(5500);
        }
        const expand = ['design-workspace','sidebar-expanded'].includes(name) ? 'demo-8' : ['workspace-light','workspace-dark','notes-workspace'].includes(name) ? 'demo-16' : name==='social-workspace' ? 'demo-0' : null;
        if(expand)await evaluate(main, `(()=>{const row=document.querySelector('[data-tab-motion="sidebar-${expand}"] .sidebar-app');if(row?.getAttribute('aria-expanded')==='false')row.click()})();undefined`);
      }
      const pages = [];
      if(win===main&&!recording&&!['folder-group','address-group-picker'].includes(name)){
        const deadline=Date.now()+30000;
        while(Date.now()<deadline&&!main.contentView.children.some(view=>view.webContents&&view.getVisible()&&view.getBounds().width>0))await wait(200);
      }
      await wait(recording ? 80 : 450);
      const broken = await evaluate(win, `!!document.querySelector('iframe#webpack-dev-server-client-overlay') || /Failed to compile|Module not found:/.test(document.body.innerText)`);
      if (broken) throw Error('Renderer compile error in ' + name + '; fix it before capturing.');
      if (await evaluate(win, `!!document.querySelector('.render-error-boundary')`)) throw Error('A browser panel failed in '+name);

      const text = await evaluate(
        win,
        "document.body.innerText+' '+[...document.querySelectorAll('[aria-label]')].map(el=>el.getAttribute('aria-label')).join(' ')+' '+[...document.querySelectorAll('input')].map(el=>el.value).join(' ')"
      );
      if (expected && !text.includes(expected))
        throw Error(
          'Missing ' + expected + ' in ' + name + '; ' + text.slice(0, 1600)
        );
      fs.writeFileSync(
        path.join(targetDir, name + '.png'),
        (await photograph(win)).toPNG()
      );
      if (win === main) {
        const layers = [];
        for (const view of main.contentView.children) {
          if (!view.webContents || !view.getVisible()) continue;
          const bounds = view.getBounds();
          if (!bounds.width || !bounds.height) continue;
          if (!recording) {
            const pageState=await view.webContents.executeJavaScript(`({title:document.title,body:document.body?.innerText.slice(0,1000),ready:document.readyState})`);
            if(pageState.ready!=='complete'||/ERR_|Access Denied|Just a moment|Verify you are human|This site can.t be reached/i.test(pageState.title+' '+pageState.body))throw Error('Unready public website in '+name+': '+pageState.title);
          }
          if(!recording) {
            const page = await view.webContents.executeJavaScript(`({url:location.href,title:document.title})`);
            const expectedHost = ['design-workspace','sidebar-expanded','sidebar-collapsed','folder-group'].includes(name) ? 'www.apple.com' : name === 'social-workspace' ? 'blog.joinmastodon.org' : null;
            if (expectedHost && new URL(page.url).hostname !== expectedHost) throw Error('Wrong website in '+name+': '+page.url);
            pages.push(page);
          }
          await view.webContents.executeJavaScript('document.fonts.ready');
          const file = path.join(
            runtimeDir,
            name + '-page-' + layers.length + '.png'
          );
          fs.writeFileSync(file, (await photograph(view.webContents)).toPNG());
          layers.push({ file, bounds });
        }
        const config = path.join(runtimeDir, 'composite.json');
        fs.writeFileSync(
          config,
          JSON.stringify({
            target: path.join(targetDir, name + '.png'),
            width: win.getContentBounds().width,
            layers,
          })
        );
        const result = require('child_process').spawnSync(
          'python3',
          [
            '-c',
            "import sys,json; from PIL import Image; c=json.load(open(sys.argv[1])); im=Image.open(c['target']).convert('RGB'); ratio=im.width/c['width'];\nfor layer in c['layers']:\n b=layer['bounds']; pic=Image.open(layer['file']).convert('RGB').resize((round(b['width']*ratio),round(b['height']*ratio))); im.paste(pic,(round(b['x']*ratio),round(b['y']*ratio)))\nim.save(c['target'])",
            config,
          ],
          { encoding: 'utf8' }
        );
        if (result.status !== 0) throw Error(result.stderr);
        // Popovers intentionally hide the native page behind its real snapshot.
        if (!recording && !['folder-group','address-group-picker'].includes(name) && !pages.length) throw Error('No visible native website in '+name);
      }
      if (!recording) checks.push({
        image: name + '.png',
        expectedText: expected,
        pages,
        verified: true,
      });
    };
    if (favoritesOnly) {
      await evaluate(main, "window.electron.browser.preferences('update',{showSpaceSuggestions:false})");
      const favorites = tabs.map(tab => ({...tab, ...(tab.id === 'demo-13' || tab.id === 'demo-11' ? {tabFavorite:true} : {})}));
      await evaluate(main, `localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(favorites))});localStorage.setItem('kudiumbrowser-favorites-layout','list');localStorage.setItem('kudiumbrowser-sidebar-width','440');localStorage.setItem('kudiumbrowser-ai-page-open','false');undefined`);
      for (const appearance of ['light','dark']) {
        await evaluate(main, `localStorage.setItem('kudiumbrowser-appearance',${JSON.stringify(appearance)});undefined`);
        await reloadMain();await wait(3500);
        await capture(main, 'favorites-list-'+appearance, 'Favorites');
        if (!await evaluate(main, "document.querySelector('.favorites-space-layout')?.dataset.layout==='list'&&document.querySelectorAll('[data-favorite-tab-id]').length===2")) throw Error('Favorites list capture must include individual tabs');
        checks.at(-1).favorites={layout:'list',individualTabs:2,groups:true};
      }
    }
    let component;
    if(!featuresOnly){
    await wait(6500);
    await evaluate(
      main,
      'Promise.all([...document.images].map(img=>img.decode().catch(()=>{})))'
    );
    await capture(main, 'workspace-light', 'Development');
    await evaluate(
      main,
      "localStorage.setItem('kudiumbrowser-appearance','dark');window.dispatchEvent(new Event('storage'));undefined"
    );
    await reloadMain();
    await wait(1800);
    await capture(main, 'workspace-dark', 'Development');
    main.webContents.send('browser-tab-request',{action:'select',id:'demo-24'});
    await wait(2500);
    await capture(main,'favorites-workspace','Bun');
    main.webContents.send('browser-tab-request',{action:'select',id:'demo-13'});
    await wait(700);

    // Record the real search control filtering public tabs; no reconstructed UI.
    await evaluate(main, `document.querySelector('button[aria-label="Search Studio"]').click();undefined`);
    let frame = 0;
    for (const query of ['', 'r', 're', 'rea', 'react', 'react', 'react', 'react', '', '', 'fig', 'figma', 'figma', 'figma']) {
      await evaluate(main, `(()=>{const input=document.querySelector('input[aria-label="Search Studio"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(query)});input.dispatchEvent(new Event('input',{bubbles:true}));})();undefined`);
      for (let repeat=0;repeat<2;repeat++) await capture(main,'frame-'+String(frame++).padStart(4,'0'),'Search Studio',true);
    }
    await capture(main,'space-search','Figma');
    const video = require('child_process').spawnSync('ffmpeg',['-y','-framerate','4','-i',path.join(videoFrames,'frame-%04d.png'),'-vf','scale=1440:940','-c:v','libx264','-crf','23','-pix_fmt','yuv420p','-movflags','+faststart',path.join(out,'space-search.mp4')],{encoding:'utf8'});
    if(video.status!==0)throw Error('Could not encode the real search recording: '+video.stderr.slice(-600));
    checks.push({video:'space-search.mp4',verified:true,source:'Recorded native browser captures while filtering real public website tabs; no invented UI.'});
    await evaluate(main, `document.querySelector('[aria-label="Clear group search"]').click();undefined`);

    production.passwordVault().save({id:'atlas-launch-note',title:'Coastal collection — launch checklist and accessibility review',kind:'note',sensitive:false,allowAI:false,notes:fs.readFileSync(path.join(demoProject,'docs/launch-plan.md'),'utf8'),origin:'',username:'',password:'',fields:[]},'group:development');
    await evaluate(main, `localStorage.setItem('user_last_app_id','demo-15');localStorage.setItem('kudiumbrowser-ai-page-open','true');localStorage.setItem('kudiumbrowser-ai-page-pane','"notes"');undefined`);
    await reloadMain();
    await wait(1600);
    await evaluate(main, `document.querySelector('button[aria-label=\"Note history\"]')?.click();undefined`);await wait(400);
    await evaluate(main, `document.querySelector('button[aria-label=\"Coastal collection — launch checklist and accessibility review\"]').click();undefined`);
    await wait(1600);
    await capture(main,'notes-workspace','Coastal collection');
    const manager = new BrowserWindow({width:1100,height:720,show:true,parent:main,titleBarStyle:'hiddenInset',webPreferences:{preload:path.join(runtimeDir,'preload.js'),contextIsolation:true,backgroundThrottling:false}});
    windows['task-manager']=manager;
    production.registerTaskManagerWindow(manager);
    await manager.loadURL(rendererURL + '/?view=task-manager');
    await wait(1800);
    await capture(manager,'task-manager','Task Manager');
    manager.destroy();
    delete windows['task-manager'];
    // Show the reproducible local project beside AI and developer tools.
    await evaluate(main, `localStorage.setItem('user_last_app_id','demo-15');const spaces=JSON.parse(localStorage.getItem('kudiumbrowser-spaces'));spaces.find(s=>s.id==='default').selectedAppId='demo-15';localStorage.setItem('kudiumbrowser-spaces',JSON.stringify(spaces));undefined`);
    await evaluate(
      main,
      "localStorage.setItem('kudiumbrowser-ai-page-open','true');localStorage.setItem('kudiumbrowser-ai-page-pane','\"assistant\"');undefined"
    );
    await reloadMain();
    await wait(1000);
    await evaluate(
      main,
      "window.electron.ai.settings({endpoint:'http://127.0.0.1:4178/v1',model:'gpt-4.1',key:'demo-only',remember:false})"
    );
    await evaluate(
      main,
      `(()=>{const data=new DataTransfer();data.items.add(new File([${JSON.stringify(
        fs.readFileSync(path.join(demoProject, 'docs/brief.md'), 'utf8')
      )}],'project-brief.md',{type:'text/markdown'}));document.querySelector('.ai-composer').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));})();undefined`
    );
    await wait(400);
    await evaluate(
      main,
      "(()=>{const el=document.querySelector('.ai-composer textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'Help me plan this build. Use the project brief and React documentation to suggest an accessible component structure.');el.dispatchEvent(new Event('input',{bubbles:true}));})();undefined"
    );
    require(path.join(runtimeDir, 'preferences.js')).updateBrowserPreferences({ translucentAI: false });
    await capture(main, 'ai-context', 'project-brief.md');
    require(path.join(runtimeDir, 'preferences.js')).updateBrowserPreferences({ translucentAI: true });
    await capture(main, 'ai-glassy', 'project-brief.md');
    require(path.join(runtimeDir, 'preferences.js')).updateBrowserPreferences({ translucentAI: false });
    await evaluate(main, `(()=>{const el=document.querySelector('.ai-composer textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'Review the project brief with @w');el.focus();el.setSelectionRange(el.value.length,el.value.length);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('select',{bubbles:true}));})();undefined`);
    await wait(300);
    await capture(main, 'ai-mentions', 'Work');
    if (process.env.KUDIUM_PHOTO_AI_ONLY === '1') { demoTerminals?.dispose(); server.close(); app.quit(); return; }
    await evaluate(main, `(()=>{const el=document.querySelector('.ai-composer textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'Help me plan this build using the attached project brief.');el.dispatchEvent(new Event('input',{bubbles:true}));})();undefined`);

    await evaluate(
      main,
      "window.electron.siteDeveloper.project('demo-13','link')"
    );
    await evaluate(
      main,
      "localStorage.setItem('kudiumbrowser-ai-page-pane','\"developer\"');undefined"
    );
    await reloadMain();
    await wait(1800);
    await capture(main, 'developer-workspace', 'Development');
    await evaluate(
      main,
      'document.querySelector(\'[aria-label="Files"]\').click()'
    );
    await wait(900);
    await capture(main, 'developer-files', 'README.md');
    await evaluate(
      main,
      "(()=>{const el=document.querySelector('[aria-label=\"Terminal\"]');el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerType:'mouse'}));el.click();})()"
    );
    await wait(1000);
    const groupId = JSON.stringify(['development', 'default']);
    const integrated = await evaluate(
      main,
      `window.electron.siteDeveloper.terminal(${JSON.stringify(
        groupId
      )},{action:'open',cols:80,rows:14})`
    );
    await evaluate(
      main,
      `window.electron.siteDeveloper.terminal(${JSON.stringify(
        groupId
      )},{action:'write',tab:${JSON.stringify(
        integrated.selected
      )},data:"export PS1='atlas-studio $ '; clear; bun run check\\r"})`
    );
    await wait(1800);
    await capture(main, 'developer-terminal', '1 pass');
    component=createComponent();
    for (const theme of ['light', 'dark']) {
      await component.loadFile(path.join(runtimeDir, 'demo.html'), {
        query: { view: 'files', theme },
      });
      await wait(1200);
      await capture(component, 'project-files-' + theme, 'package.json');
      await evaluate(
        component,
        "(()=>{const el=document.querySelector('[title=\"src\"]');el.click();el.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));})();undefined"
      );
      await wait(600);
      await evaluate(
        component,
        'document.querySelector(\'[title="src/app.ts"]\').click()'
      );
      await wait(600);
      await capture(component, 'project-editor-' + theme, 'completion');
    }
    await component.loadFile(path.join(runtimeDir, 'demo.html'), {
      query: { view: 'files', theme: 'light' },
    });
    await wait(700);
    await evaluate(
      component,
      "(()=>{const el=document.querySelector('[aria-label=\"Filter files\"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'README');el.dispatchEvent(new Event('input',{bubbles:true}));})();undefined"
    );
    await capture(component, 'file-filter', 'README.md');
    await evaluate(
      component,
      "(()=>{const el=document.querySelector('[aria-label=\"Scripts\"]');el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerType:'mouse'}));el.click();})();undefined"
    );
    await capture(component, 'project-scripts', 'Start development server');
    for (const theme of ['light', 'dark']) {
      await component.loadFile(path.join(runtimeDir, 'demo.html'), {
        query: { view: 'hooks', theme },
      });
      await wait(600);
      await capture(component, 'site-hooks-' + theme, 'Project page ready');
    }
    component.setContentSize(1100, 620);
    demoTerminals.request('atlas', { action: 'preferences', height: 440 });
    await component.loadFile(path.join(runtimeDir, 'demo.html'), {
      query: { view: 'terminal', theme: 'dark' },
    });
    await wait(1200);
    const state = demoTerminals.request('atlas', { action: 'list' });
    demoTerminals.request('atlas', {
      action: 'write',
      tab: state.selected,
      data: "export PS1='atlas-studio $ '; clear; bun run check\r",
    });
    await wait(1800);
    const terminalOutput = demoTerminals.request('atlas', {
      action: 'read',
      tab: state.selected,
    }).data;
    if (!terminalOutput.includes('1 pass'))
      throw Error('Demo terminal tests did not pass: ' + terminalOutput);
    await capture(component, 'project-terminal', '1 pass');
    for (const [id, name] of [
      ['demo-11', 'design-workspace'],
      ['demo-1', 'social-workspace'],
    ]) {
      await evaluate(
        main,
        `localStorage.setItem('user_last_app_id',${JSON.stringify(
          id
        )});const spaces=JSON.parse(localStorage.getItem('kudiumbrowser-spaces'));spaces.find(s=>s.id==='default').selectedAppId=${JSON.stringify(
          id
        )};localStorage.setItem('kudiumbrowser-spaces',JSON.stringify(spaces));localStorage.setItem('kudiumbrowser-ai-page-open','false');localStorage.setItem('kudiumbrowser-appearance','light');undefined`
      );
      await reloadMain();
      await wait(7000);
      await capture(main, name, 'Social');
    }
    // The same real workspace in expanded and hidden sidebar modes.
    await evaluate(
      main,
      `localStorage.setItem('user_last_app_id','demo-11');const spaces=JSON.parse(localStorage.getItem('kudiumbrowser-spaces'));spaces.find(s=>s.id==='default').selectedAppId='demo-11';localStorage.setItem('kudiumbrowser-spaces',JSON.stringify(spaces));localStorage.setItem('kudiumbrowser-sidebar-hidden','false');undefined`
    );
    await reloadMain();
    await wait(6500);
    await capture(main, 'sidebar-expanded', 'Product Studio');
    main.webContents.debugger.attach('1.3');
    const dropPoint=await evaluate(main,`(()=>{const r=document.querySelector('.workspace-sidebar').getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+200)}})()`);
    for(const type of ['dragEnter','dragOver','drop']){await main.webContents.debugger.sendCommand('Input.dispatchDragEvent',{type,...dropPoint,data:{items:[],files:[demoProject],dragOperationsMask:1}});await wait(100)}
    main.webContents.debugger.detach();
    await wait(900);
    await evaluate(main,`(()=>{const input=document.querySelector('[aria-label="Group name"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Coastal collection');input.dispatchEvent(new Event('input',{bubbles:true}));})();undefined`);
    await capture(main,'folder-group','Coastal collection');
    await evaluate(main,`[...document.querySelectorAll('[role="dialog"] button')].find(button=>button.textContent==='Cancel').click();undefined`);
    await wait(400);

    await evaluate(
      main,
      "localStorage.setItem('kudiumbrowser-sidebar-hidden','true');undefined"
    );
    await reloadMain();
    await wait(6500);
    await capture(main, 'sidebar-collapsed', 'Switch group');
    await evaluate(
      main,
      `(()=>{const el=document.querySelector('[aria-label="Switch group"]');el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerType:'mouse'}));el.click();})();undefined`
    );
    await wait(600);
    await capture(main, 'address-group-picker', 'Search switch group');
    } else if (!designOnly && !favoritesOnly) {component=createComponent();component.setContentSize(1100,620);}
    if (designOnly) {
      const until = async expression => {for(let i=0;i<200;i++){if(await evaluate(main,expression))return;await wait(50)}throw Error('Design capture timeout: '+expression);};
      const prefs = require(path.join(runtimeDir,'preferences.js'));
      prefs.updateBrowserPreferences({horizontalTabPreviews:true,tabDisplayMode:'horizontal-only',addressBarPlacement:'header',writeBrowserInstructions:false});
      await evaluate(main,`localStorage.setItem('user_last_app_id','demo-0');localStorage.setItem('kudiumbrowser-appearance','dark');localStorage.setItem('kudiumbrowser-sidebar-width','240');localStorage.setItem('kudium-browser-recommendations-v1',JSON.stringify({started:Date.now()-4*86400000,hiddenUntil:Date.now()+86400000,done:[]}));const spaces=JSON.parse(localStorage.getItem('kudiumbrowser-spaces'));spaces[0].selectedAppId='demo-0';spaces[0].name='Atlas Studio';spaces[0].folders=[];localStorage.setItem('kudiumbrowser-spaces',JSON.stringify(spaces));undefined`);
      await reloadMain();
      await until(`!!document.querySelector('[data-tab-motion="horizontal-demo-0"]')`);
      const appearance = (colors,panel) => ({version:1,appearances:[{target:'frame',background:{gradient:{angle:135,colors}}},...(panel?[{target:'panels',background:{color:panel}}]:[])],hooks:[],allowPageOverrides:false});
      prefs.updateBrowserPreferences({workspaceAppearance:appearance(['#254b48','#314965','#57445b'],'#1e3431')});
      await evaluate(main,"window.electron.siteDeveloper.project('demo-0','link')");
      await evaluate(main,"localStorage.setItem('kudiumbrowser-ai-sidebar-width','400');localStorage.setItem('kudiumbrowser-ai-page-open','true');localStorage.setItem('kudiumbrowser-ai-page-pane','\"developer\"');undefined");
      await reloadMain();await until(`!!document.querySelector('[aria-label="Files"]')`);
      // Visit after the final renderer reload, which deliberately clears its in-memory cache.
      for(let i=0;i<6;i++){
        main.webContents.send('browser-tab-request',{action:'select',id:'demo-'+i});
        const deadline=Date.now()+45000;
        while(Date.now()<deadline){
          const view=main.contentView.children.find(view=>view.webContents&&view.getVisible()&&view.getBounds().width>0);
          if(view&&!view.webContents.isLoading()&&view.webContents.getURL().startsWith(entries[i].url)){
            // Dismiss optional cookies through the site's real control in this disposable profile.
            await view.webContents.executeJavaScript(`[...document.querySelectorAll('button')].find(el=>/^Reject all$/i.test(el.textContent.trim()))?.click();undefined`);
            break;
          }
          await wait(200);
        }
        await wait(2200);
      }
      for(let i=0;i<6;i++){
        main.webContents.send('browser-tab-request',{action:'select',id:'demo-'+i});
        await wait(6000);
      }
      main.webContents.send('browser-tab-request',{action:'select',id:'demo-0'});await wait(1000);
      const previews=await evaluate(main,`document.querySelectorAll('.horizontal-tab-preview[data-captured] img').length`);
      if(previews<5)throw Error('Expected real cached thumbnails, got '+previews);
      await capture(main,'appearance-aurora','README.md');
      checks.at(-1).cachedPagePreviews=previews;
      await evaluate(main,"document.querySelector('[aria-label=\"Toggle Developer sidebar\"]').click();undefined");await wait(700);
      await capture(main,'horizontal-previews','Stripe');checks.at(-1).cachedPagePreviews=previews;
      prefs.updateBrowserPreferences({workspaceAppearance:appearance(['#40364f','#644452','#3e3d5b'])});
      main.webContents.send('browser-tab-request',{action:'select',id:'demo-2'});await wait(800);
      await capture(main,'appearance-dusk','Apple');
      prefs.updateBrowserPreferences({workspaceAppearance:appearance(['#dccbb4','#cdb6a5','#c7beb4'])});
      await evaluate(main,"localStorage.setItem('kudiumbrowser-appearance','light');window.dispatchEvent(new Event('storage'));undefined");
      main.webContents.send('browser-tab-request',{action:'select',id:'demo-4'});await wait(800);
      await capture(main,'appearance-sand','Bun');
      // Real Git repository and index in the copied Atlas fixture; no personal repository is touched.
      const git=(...args)=>require('child_process').execFileSync('git',args,{cwd:demoProject,encoding:'utf8',stdio:['ignore','pipe','pipe']});
      git('init','-b','main');git('config','user.name','Atlas Studio');git('config','user.email','studio@atlas.example');git('add','.');git('commit','-m','feat: create Coastal collection workspace');
      const sourcePath=path.join(demoProject,'src/app.ts');
      fs.writeFileSync(sourcePath,fs.readFileSync(sourcePath,'utf8')+'\n// Keep collection progress within its visible range.\nexport const progressLabel = (completed: number, total: number) =>\n  `${Math.min(100, Math.round(completed / total * 100))}% complete`;\n');
      git('add','src/app.ts');
      fs.appendFileSync(path.join(demoProject,'docs/launch-plan.md'),'\n## Handoff checklist\n\n- Confirm the Coastal collection preview before publishing.\n');
      fs.writeFileSync(path.join(demoProject,'docs/accessibility-review.md'),'# Accessibility review\n\nCheck visible focus, descriptive labels and mobile navigation.\n');
      prefs.updateBrowserPreferences({horizontalTabPreviews:false,workspaceAppearance:appearance(['#203f36','#2e4e4c','#344358'],'#1d2d2a')});
      main.setContentSize(1680,1000);
      await evaluate(main,"localStorage.setItem('kudiumbrowser-appearance','dark');localStorage.setItem('kudiumbrowser-ai-sidebar-width','1040');localStorage.setItem('kudiumbrowser-ai-page-open','true');localStorage.setItem('kudiumbrowser-ai-page-pane','\"developer\"');localStorage.setItem('user_last_app_id','demo-4');const spaces=JSON.parse(localStorage.getItem('kudiumbrowser-spaces'));spaces[0].selectedAppId='demo-4';localStorage.setItem('kudiumbrowser-spaces',JSON.stringify(spaces));localStorage.setItem('kudiumbrowser-git-diff-mode','split');undefined");
      await reloadMain();await until(`!!document.querySelector('[aria-label="Git changes"]')`);
      await evaluate(main,"document.querySelector('[aria-label=\"Git changes\"]').click();undefined");
      await until(`!!document.querySelector('[aria-label="Unstage app.ts"]')`);
      await evaluate(main,"[...document.querySelectorAll('.developer-git-tree-label')].find(el=>el.textContent.includes('app.ts')).click();undefined");
      await until(`!!document.querySelector('.developer-git-diff-code')`);
      await evaluate(main,"(()=>{const el=document.querySelector('[aria-label=\"Commit message\"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'feat(collection): show launch progress');el.dispatchEvent(new Event('input',{bubbles:true}));})();undefined");
      await wait(500);await capture(main,'developer-git','Unstaged');
      checks.at(-1).git={branch:'main',staged:['src/app.ts'],unstaged:['docs/launch-plan.md','docs/accessibility-review.md'],diff:'split',draftOnly:true};
    } else if (!favoritesOnly) {
    await evaluate(main, "document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));undefined");
    await evaluate(main, "localStorage.setItem('user_last_app_id','demo-13');localStorage.setItem('kudiumbrowser-ai-page-open','false');localStorage.setItem('kudiumbrowser-sidebar-hidden','false');const spaces=JSON.parse(localStorage.getItem('kudiumbrowser-spaces'));spaces[0].selectedAppId='demo-13';localStorage.setItem('kudiumbrowser-spaces',JSON.stringify(spaces));undefined");
    await reloadMain();await wait(2500);
    await evaluate(main, "document.querySelector('button[aria-label=\"Filter groups and collections\"]').click();undefined");await wait(250);
    await evaluate(main, "[...document.querySelectorAll('[role=option]')].find(el=>el.textContent.includes('Development')).click();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));undefined");await wait(500);
    await capture(main,'focus-workspace','Exit focus');
    await reloadMain();await wait(700);
    for(const title of ['Review the Coastal collection brief','Check keyboard navigation','Prepare the launch handoff'])production.addTodo(title,true,'group:development');
    await evaluate(main, "localStorage.setItem('kudiumbrowser-ai-page-open','true');localStorage.setItem('kudiumbrowser-ai-page-pane','\"notes\"');undefined");
    await reloadMain();await wait(1500);
    await evaluate(main, "document.querySelector('button[aria-label=\"Note history\"]')?.click();undefined");await wait(500);
    await evaluate(main, "document.querySelector('button[aria-label=\"Today todo\"]')?.click();undefined");await wait(600);
    await capture(main,'today-workspace','Review the Coastal collection brief');
    await evaluate(main, "localStorage.setItem('kudiumbrowser-ai-page-pane','\"email\"');undefined");await reloadMain();await wait(1400);
    await capture(main,'email-workspace','research@atlas.example');
    const panelHost=production.sidebarPanelsFor(main);
    panelHost.register({info:{id:'atlas-dashboard',title:'Coastal dashboard',kind:'hook'},contentKey:'atlas-v1',createView:()=>{
      const view=new (require('electron').WebContentsView)({webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
      void view.webContents.loadFile(path.join(demoProject,'public/dashboard.html'));return view;
    }});
    await evaluate(main, "localStorage.setItem('kudiumbrowser-ai-page-pane','\"panels\"');undefined");await reloadMain();await wait(1500);
    await evaluate(main, "window.electron.browser.sidebarPanels({action:'activate',id:'atlas-dashboard'})");await wait(700);
    await capture(main,'custom-panels-workspace','Coastal dashboard');
    await component.loadFile(path.join(runtimeDir,'demo.html'),{query:{view:'external',theme:'light'}});await wait(900);
    await capture(component,'external-ai-workspace','Connect your coding agent');
    }
    demoTerminals?.dispose();
    fs.writeFileSync(
      path.join(out, 'manifest.json'),
      JSON.stringify(
        {
          createdAt: new Date().toISOString(),
          source:
            'Production React components in Electron; real projectFiles service and real WebContentsView pages. Atlas Studio is a fictional linked local project. Appearance scenarios show real public Stripe, MDN, Apple, React, Bun and Tailwind CSS websites using saved production theme settings and native cached page thumbnails. Git uses a real disposable repository, staged index and working changes; its commit message is an unsent draft. Email aliases are illustrative .example addresses and the custom dashboard is demo-authored sandboxed HTML. External control is shown disabled. Script list and hook activity are seeded fixtures. AI shows an unsent draft with a real reference attachment; no fabricated assistant answer. Terminal output is from a real demo test run. Browser page layers are captured and placed at their actual native view bounds.',
          checks,
        },
        null,
        2
      )
    );
    console.log(
      'Captured ' + checks.length + ' verified screenshots in ' + out
    );
    component?.destroy();
    main.destroy();
    server.close();
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    fs.rmSync(runtimeDir,{recursive:true,force:true});
    app.exit(1);
  });

app.on('will-quit',()=>fs.rmSync(runtimeDir,{recursive:true,force:true}));
