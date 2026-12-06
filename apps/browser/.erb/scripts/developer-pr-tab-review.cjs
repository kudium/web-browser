// Production Developer headers and PR view, with disposable IPC fixtures.
const {app,BrowserWindow}=require('electron');
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert/strict');
const project=path.resolve(__dirname,'../..'),root=fs.mkdtempSync(path.join(os.tmpdir(),'developer-pr-tab-'));
const out=process.env.KUDIUMBROWSER_SMOKE_OUTPUT || path.join(project,'release/local-ui-smoke-pr-details');
fs.mkdirSync(out,{recursive:true});app.setPath('userData',path.join(root,'profile'));
const tabs=[{id:'project',name:'Browser',sessionId:'browser',sessionName:'Browser',sessionSlug:'kudium-browser-3',url:'https://example.com',icon:''}];
fs.writeFileSync(path.join(root,'entry.tsx'),`
import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{Theme}from'@radix-ui/themes';import'@radix-ui/themes/styles.css';import '${project}/src/renderer/index.css';import{DeveloperSidebar}from'${project}/src/components/UI/DeveloperSidebar';import{AssistantPanelWindowContext}from'${project}/src/components/UI/AssistantPanelContext';import{PanelOverlayProvider}from'${project}/src/components/UI/PanelDialog';import{aiGroupId}from'${project}/src/browser/aiGroups';localStorage.setItem('kudiumbrowser.developer.views',JSON.stringify({[aiGroupId(${JSON.stringify(tabs[0])})]:'files'}));
window.calls=[];window.electron={browser:{tooltip:async()=>{}},siteDeveloper:{pages:async()=>[],onPagesChanged:()=>()=>{},project:async()=>({name:'touchbox',path:'/fixture',available:true}),scripts:async()=>({scripts:[]}),editors:async()=>({editors:[]}),terminal:async()=>({}),files:async(_id,request)=>request.action==='preview'?{path:'mailpit.md',file:{name:'mailpit.md',path:'mailpit.md',size:1287,text:'# Mailpit',version:'one'}}:{path:'',entries:[{name:'mailpit.md',path:'mailpit.md',kind:'file'}]},git:async(_id,request)=>{window.calls.push(request);await new Promise(resolve=>setTimeout(resolve,80));if(request.action==='repositories')return{repositories:[{path:'',name:'touchbox'}]};if(request.action==='pull-requests')return{repositoryInfo:{branch:'main',version:'a'.repeat(64),pullsUrl:'https://github.com/team/repo/pulls'},pullRequests:[{number:42,title:'Review the AI changes before merging',state:request.state==='closed'?'MERGED':'OPEN',author:'atlas',draft:false,checks:'passing',headBranch:'feature/compact-developer-tools',baseBranch:'main',updatedAt:'2026-12-05T10:00:00Z'},{number:43,title:'Fix stale repository results',state:'OPEN',author:'atlas',draft:false,checks:'pending',headBranch:'fix/retained-state',baseBranch:'main',updatedAt:'2026-12-05T10:00:00Z'}]};if(request.action==='pull-request-detail')return{pullRequestDetail:{number:42,title:'Review the AI changes before merging',url:'https://github.com/team/repo/pull/42',state:'OPEN',author:'atlas',draft:false,checks:'failed',review:'CHANGES_REQUESTED',head:'a'.repeat(40),headBranch:'feature/compact-developer-tools',baseBranch:'main',updatedAt:'2026-12-05T10:00:00Z',body:'Keeps project tools compact and preserves the current PR list.\\n\\nThe build needs attention before this can be merged.',mergeState:'BLOCKED',checksTruncated:false,checksList:[{id:'job-456',name:'Build macOS app',state:'failed',result:'FAILURE',logsAvailable:true},{id:'check-1',name:'TypeScript',state:'passing',result:'SUCCESS',logsAvailable:false},{id:'check-2',name:'Integration tests',state:'pending',result:'IN_PROGRESS',logsAvailable:false}]}};if(request.action==='pull-check-log')return{checkLog:{failedSteps:['Compile application'],text:'2026-12-05T10:00:00Z Compiling application\\nerror TS2322: Type string is not assignable to type number.\\n\\nsrc/components/Review.tsx:28:7\\n  Expected: number\\n  Received: string\\n\\nProcess completed with exit code 2.'}};return{};}}};
function Preview(){const[container,setContainer]=useState(null);return <Theme appearance={new URLSearchParams(location.search).get('theme')}><AssistantPanelWindowContext.Provider value={{title:'Developer',floating:false,toggle:()=>{},close:()=>{}}}><PanelOverlayProvider container={container}><aside className="ai-sidebar" style={{width:'100%',height:'100vh'}}><DeveloperSidebar active onFocusTab={()=>{}} onManageGroup={()=>{}}/><div className="ai-overlay-layer" ref={setContainer}/></aside></PanelOverlayProvider></AssistantPanelWindowContext.Provider></Theme>;}createRoot(document.getElementById('root')).render(<Preview/>);
`);
const plugin={name:'fixture',setup(build){build.onLoad({filter:/\/(useAppList|AppManager|groupAccess|client|DeveloperTerminal)\.tsx?$/},({path:p})=>{
if(p.endsWith('/useAppList.ts'))return{contents:'const tabs='+JSON.stringify(tabs)+';export const useAppList=()=>({appList:tabs});'};
if(p.endsWith('/AppManager.ts'))return{contents:'export const AppManager={getAll:()=>'+JSON.stringify(tabs)+'};export const ScreenManager={getLastAppId:()=>"project"};'};
if(p.endsWith('/groupAccess.ts'))return{contents:'export const useGroupAccess=()=>({});export const lockedGroup=()=>false;'};
if(p.endsWith('/client.ts'))return{contents:'export const browser={onState:()=>()=>{},preferences:async()=>{},command:()=>{},nativeMenu:async items=>{window.lastMenu=items;return null}};'};
return{contents:'export const DeveloperTerminal=()=>null;'};
});}};
fs.writeFileSync(path.join(root,'index.html'),'<link rel="stylesheet" href="preview.css"><div id="root"></div><script src="preview.js"></script>');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
app.whenReady().then(async()=>{
await require(project+'/node_modules/esbuild').build({entryPoints:[path.join(root,'entry.tsx')],bundle:true,outfile:path.join(root,'preview.js'),platform:'browser',jsx:'automatic',nodePaths:[project+'/node_modules'],plugins:[plugin],loader:{'.woff2':'dataurl'}});
const w=new BrowserWindow({show:false,webPreferences:{contextIsolation:false}});const js=code=>w.webContents.executeJavaScript(code);
const until=async code=>{for(let i=0;i<120;i++){if(await js(code))return;await pause(30);}throw Error('Timeout: '+code)};
const shot=async name=>{await pause(150);fs.writeFileSync(path.join(out,name+'.png'),(await w.webContents.capturePage()).toPNG());};
const checks=[];
for(const width of [280,420,900])for(const theme of ['light','dark']){
w.setContentSize(width,700);await w.loadFile(path.join(root,'index.html'),{query:{theme}});await until("!!document.querySelector('.developer-file-row')");
await js("[...document.querySelectorAll('.developer-file-row')].find(b=>b.textContent.includes('mailpit.md')).click()");await until("!!document.querySelector('.developer-files-back')");
const geometry=await js("(()=>{const top=document.querySelector('.developer-sidebar-toolbar').getBoundingClientRect(),bar=document.querySelector('.developer-files-toolbar'),second=bar.getBoundingClientRect(),heading=bar.querySelector('.developer-project-heading').getBoundingClientRect(),file=bar.querySelector('.developer-files-back').getBoundingClientRect(),group=document.querySelector('.group-picker-trigger').getBoundingClientRect();return {topHeight:top.height,secondHeight:second.height,gap:second.top-top.bottom,identityGap:file.left-heading.right,groupWidth:group.width,controlsFit:[...bar.querySelectorAll('button')].every(b=>b.getBoundingClientRect().right<=innerWidth),overflow:document.documentElement.scrollWidth>innerWidth}})()");
assert(geometry.topHeight<=32&&geometry.secondHeight<=28&&geometry.gap<=12&&geometry.identityGap<=8&&geometry.groupWidth<=260&&!geometry.overflow&&geometry.controlsFit,JSON.stringify({width,theme,geometry}));
assert(await js("!document.querySelector('.developer-files-toolbar [aria-label=Editor]')&&!document.querySelector('.developer-files-toolbar [aria-label=Wrap]')&&!document.querySelector('.developer-files-toolbar [aria-label=Discard]')&&!!document.querySelector('.developer-tool-rail [aria-label=Editor]')"));
await shot(width+'-'+theme+'-files');await js("document.querySelector('.developer-tool-rail [aria-label=\"Pull requests\"]').click()");await until("document.querySelectorAll('.developer-pull-card').length===2&&!document.querySelector('.developer-pulls-status')");
assert(await js("document.querySelector('.developer-tool-rail [aria-label=\"Pull requests\"]').getAttribute('aria-pressed')==='true'"));
assert(await js("[...document.querySelectorAll('.developer-pulls-toolbar button,.developer-pull-card,.developer-pull-open')].every(b=>b.getBoundingClientRect().right<=innerWidth)"));if(width===280)assert(await js("(()=>{const card=document.querySelector('.developer-pull-card'),copy=card.querySelector('.developer-pull-copy');return copy.getBoundingClientRect().width>card.getBoundingClientRect().width*0.6})()"));
await shot(width+'-'+theme+'-pulls');
await js("document.querySelector('[aria-label=\"Open PR #42 in browser\"]').click()");await until("window.calls.some(call=>call.action==='open-repository-link'&&call.number===42)");
assert(await js("!window.calls.some(call=>call.action==='pull-request-detail')"));
await until("!document.querySelector('[aria-label=\"Open PR #42 in browser\"]').disabled");
await js("(()=>{const input=document.querySelector('[aria-label=\"Search pull requests\"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'AI');input.dispatchEvent(new Event('input',{bubbles:true}));})()");
await js("document.querySelector('.developer-pull-card').click()");await until("!!document.querySelector('.developer-pr-check-row')&&!document.querySelector('.developer-pr-detail .developer-pulls-status')");
assert(await js("!window.calls.some(call=>call.action==='pull-check-log')"));
assert(await js("getComputedStyle(document.querySelector('.developer-pr-description > div')).fontSize===getComputedStyle(document.querySelector('.ai-sidebar')).fontSize"));
assert(await js("(()=>{const b=document.querySelector('.developer-pr-footer button').getBoundingClientRect();return b.right<=innerWidth&&b.bottom<=innerHeight&&b.height===30})()"));
await shot(width+'-'+theme+'-detail');
await js("document.querySelector('.developer-pr-check-row[data-state=failed]').click()");await until("!!document.querySelector('.developer-pr-log pre')");
assert(await js("document.querySelector('.developer-pr-failed-steps').textContent.includes('Compile application')"));
const detailGeometry=await js("(()=>{const section=document.querySelector('.developer-pr-detail'),bar=section.querySelector('.developer-pulls-toolbar'),log=section.querySelector('pre');return{toolbarHeight:bar.getBoundingClientRect().height,controlsFit:[...bar.querySelectorAll('button')].every(b=>b.getBoundingClientRect().right<=innerWidth),logFits:log.getBoundingClientRect().right<=innerWidth,overflow:document.documentElement.scrollWidth>innerWidth}})()");
assert(detailGeometry.toolbarHeight<=28&&detailGeometry.controlsFit&&detailGeometry.logFits&&!detailGeometry.overflow,JSON.stringify({width,theme,detailGeometry}));
await shot(width+'-'+theme+'-logs');await js("document.querySelector('[aria-label=\"View PR\"]').click()");await until("window.calls.filter(call=>call.action==='open-repository-link'&&call.number===42).length===2");
await js("document.querySelector('[aria-label=\"Back to pull requests\"]').click()");
assert(await js("!document.querySelector('.developer-pulls:not([hidden])').hidden&&document.querySelector('[aria-label=\"Search pull requests\"]').value==='AI'"));
Object.assign(geometry,{detail:detailGeometry});
checks.push({width,theme,...geometry});
}
fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify(checks,null,2));console.log('PASS: 6 compact layouts, separate browser actions, default description font, visible View PR footer and retained search.');w.destroy();app.quit();
}).catch(error=>{console.error(error);app.exit(1)});
app.on('will-quit',()=>fs.rmSync(root,{recursive:true,force:true}));
