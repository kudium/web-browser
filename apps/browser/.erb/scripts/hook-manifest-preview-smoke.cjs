// Production install component and stylesheet, disposable native UI fixture.
const {app,BrowserWindow}=require('electron');
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert'),esbuild=require('esbuild');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'kudium-manifest-preview-'));
app.setPath('userData',path.join(root,'profile'));
app.on('window-all-closed',()=>{});
const manifest=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const preview={receipt:'fixture',source:'https://github.com/kudium/web-browser-hooks/blob/main/hooks/session-keeper/manifest.json',verified:false,author:manifest.author,version:manifest.version,package:manifest.hook};
const target={id:'atlas',name:'Atlas Studio',groupName:'Atlas',groupId:'atlas',profile:'atlas-fixture',url:'https://atlas.example'};
const built=esbuild.build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import React,{useEffect} from 'react';import{createRoot}from'react-dom/client';import{Theme}from'@radix-ui/themes';
import{HookMarketplaceDialog,OPEN_HOOK_MARKETPLACE}from'./src/components/UI/HookMarketplaceDialog';
const preview=${JSON.stringify(preview)},target=${JSON.stringify(target)};
window.electron={hookMarketplace:{ready(){},onInstall(){return()=>{}},async request(input){if(input.action==='destinations')return[target];if(input.action==='preview')return preview;if(input.action==='state')return{destination:target,global:{enabled:true,hooks:[]},globalHash:'fixture',siteHooks:[]};return null;}}};
function Launch(){useEffect(()=>{window.dispatchEvent(new CustomEvent(OPEN_HOOK_MARKETPLACE,{detail:{url:preview.source,id:'atlas',allGroups:false}}));},[]);return null;}
createRoot(document.getElementById('root')).render(<Theme appearance={new URLSearchParams(location.search).get('appearance')||'light'}><HookMarketplaceDialog/><Launch/></Theme>);`},bundle:true,outfile:path.join(root,'fixture.js'),define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture-workspace',setup(build){build.onResolve({filter:/useAppList(?:\.[jt]sx?)?$/},()=>({path:'workspace',namespace:'fixture'}));build.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const useAppList=()=>({appList:[]});',loader:'js'}));}}]});
const css=fs.readFileSync('src/renderer/index.css','utf8').replace(/^@import[^;]+;/,''),theme=fs.readFileSync('node_modules/@radix-ui/themes/styles.css','utf8');
fs.writeFileSync(path.join(root,'index.html'),`<meta http-equiv="Content-Security-Policy" content="default-src 'self';style-src 'unsafe-inline';script-src 'self';img-src data:"><style>${theme}\n${css}</style><div id="root"></div><script src="fixture.js"></script>`);
let owner;
app.whenReady().then(async()=>{
  await built;
  for(const [appearance,width] of [['light',720],['dark',720],['light',360],['dark',360]]){
    owner=new BrowserWindow({width,height:800,show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
    await owner.loadFile(path.join(root,'index.html'),{query:{appearance,view:'settings'}});
    const read=code=>owner.webContents.executeJavaScript(code);
    for(let n=0;n<100;n++){if(await read("!!document.querySelector('.hook-preview-heading')"))break;await new Promise(resolve=>setTimeout(resolve,50));}
    const result=await read(`(()=>{const heading=document.querySelector('.hook-preview-heading'),dialog=document.querySelector('[role=dialog]');if(!heading||!dialog)throw new Error('Preview did not render');const h=heading.getBoundingClientRect(),d=dialog.getBoundingClientRect();return{text:heading.querySelector('span').textContent,within:h.left>=d.left&&h.right<=d.right,detailsClosed:!document.querySelector('.hook-source-review').open,overflow:document.documentElement.scrollWidth>innerWidth};})()`);
    assert.equal(result.text,`By ${manifest.author.name} · @${manifest.author.username} · v${manifest.version} · source-provided`);
    assert(result.within);assert(result.detailsClosed);assert(!result.overflow);
    await read("Promise.all(document.getAnimations().filter(animation=>animation.effect?.getComputedTiming().iterations!==Infinity).map(animation=>animation.finished.catch(()=>{}))).then(()=>true)");
    fs.writeFileSync(path.join(root,`${appearance}-${width}.png`),(await owner.webContents.capturePage()).toPNG());
    owner.destroy();owner=undefined;
  }
  console.log('PASS source-provided author, version, collapsed details and production layout in light/dark at 720/360px. '+root);
}).then(()=>app.quit()).catch(error=>{console.error(error);owner?.destroy();app.exit(1);});
