// Production hook documents with short/long content and disposable appearance data.
const { app, BrowserWindow, nativeTheme } = require('electron');
const { buildSync } = require('esbuild');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const project = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'hook-panel-height-'));
const evidence = process.env.KUDIUM_HOOK_PANEL_HEIGHT_EVIDENCE || path.join(root, 'evidence');
fs.mkdirSync(evidence, {recursive:true});app.setPath('userData',path.join(root,'profile'));
buildSync({entryPoints:[path.join(project,'src/main/hookPanelDocument.ts')],bundle:true,platform:'node',outfile:path.join(root,'document.cjs')});
const {hookPanelDocument,hookPanelPresentation}=require(path.join(root,'document.cjs'));
const background='linear-gradient(135deg, rgb(50, 41, 69), rgb(23, 60, 59))';
fs.writeFileSync(path.join(root,'preload.cjs'),`const {contextBridge}=require('electron');contextBridge.exposeInMainWorld('kudiumHookPanel',{onAppearanceChanged:callback=>callback({backgroundImage:${JSON.stringify(background)}}),onThemeChanged:callback=>callback({primary:'#5aaca8',frame:'#24262b',contrast:'#fff'}),onUpdate:callback=>callback({content:{type:'text'},renderedHTML:'<p>Short content</p>'}),invoke:async()=>{},openLink:async()=>{}});`);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
(async()=>{
 await app.whenReady();const win=new BrowserWindow({show:true,width:760,height:1000,webPreferences:{preload:path.join(root,'preload.cjs'),contextIsolation:true,sandbox:true}});
 for(const theme of ['light','dark'])for(const width of [760,360])for(const kind of ['custom-short','text-short','custom-long']){
  nativeTheme.themeSource=theme;win.setContentSize(width,1000);
  const output={title:'Listen to this page',content:kind==='text-short'?{type:'text',text:'Short content'}:{type:'html',html:'<main><h1>Listen to this page</h1><p>Short content stays comfortably at the top.</p>'+ (kind==='custom-long'?'<p>Transcript passage</p>'.repeat(80):'')+'</main>',css:'main{padding:24px;max-width:680px;margin:auto;color:CanvasText}h1{font-size:24px}p{line-height:1.6}'}};
  fs.writeFileSync(path.join(root,'panel.html'),hookPanelDocument(output));await win.loadFile(path.join(root,'panel.html'));await pause(70);
  const check=async()=>{
   const layout=await win.webContents.executeJavaScript(`({height:document.body.getBoundingClientRect().height,viewport:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth+1,background:getComputedStyle(document.body).backgroundImage})`);
   assert(layout.height>=layout.viewport&&!layout.overflow,JSON.stringify(layout));assert(layout.background.includes('linear-gradient'));
   const image=await win.webContents.capturePage(),size=image.getSize(),bitmap=image.toBitmap();
   const x=Math.round(size.width*.05),y=size.height-20,offset=(y*size.width+x)*4;
   assert(bitmap[offset+1]>30,'bottom of panel must be painted by the gradient');
  };
  await check();
  if(kind==='custom-long'){await win.webContents.executeJavaScript('scrollTo(0,document.body.scrollHeight)');await pause(30);await check();}
  fs.writeFileSync(path.join(evidence,`${theme}-${width}-${kind}.png`),(await win.webContents.capturePage()).toPNG());
  win.setContentSize(width,600);await pause(30);await check();
 }
 win.destroy();console.log('PASS full-height production hook backgrounds, short HTML/text, long scrolling content and resizing at 760/360px in light/dark. Disposable data only.');app.exit(0);
})().catch(error=>{console.error(error);app.exit(1)});
app.on('will-quit',()=>fs.rmSync(root,{recursive:true,force:true}));
