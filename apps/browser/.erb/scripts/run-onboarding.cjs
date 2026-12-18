// Render the actual tour/theme in Electron. Mock all browser operations and
// isolate the profile, so the check never uses personal data or system settings.
const { background } = require('./background-electron.cjs');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const esbuild = require('esbuild');
const appRoot = path.resolve(__dirname, '../..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-onboarding-'));
const output =
  process.env.KUDIUMBROWSER_SMOKE_OUTPUT ||
  path.join(appRoot, 'release', `local-onboarding-${Date.now()}`);
fs.mkdirSync(output, { recursive: true });
(async () => {
  try {
    await esbuild.build({
      stdin: {
        contents: `
        import React from 'react';
        import {createRoot} from 'react-dom/client';
        import {Theme, Dialog, VisuallyHidden} from '@radix-ui/themes';
        import {BrowserOnboarding} from './src/components/UI/BrowserOnboarding';
        import './src/renderer/index.css';
        const dark = new URLSearchParams(location.search).has('dark');
        createRoot(document.getElementById('root')).render(<Theme appearance={dark?'dark':'light'} accentColor="teal"><Dialog.Root open><Dialog.Content className="onboarding-dialog" maxWidth="1100px"><VisuallyHidden><Dialog.Title>Welcome to Kudium</Dialog.Title><Dialog.Description>Get to know your browser.</Dialog.Description></VisuallyHidden><BrowserOnboarding onComplete={()=>{window.finished=true;}} onAction={()=>{}} /></Dialog.Content></Dialog.Root></Theme>);
      `,
        resolveDir: appRoot,
        loader: 'tsx',
      },
      outfile: path.join(temporary, 'renderer.js'),
      bundle: true,
      jsx: 'automatic',
      define: { 'process.env.NODE_ENV': '"production"' },
      loader: { '.png': 'dataurl', '.svg': 'dataurl' },
      plugins: [
        {
          name: 'mock-browser',
          setup(build) {
            build.onResolve({ filter: /browser\/client$/ }, () => ({
              path: 'mock-browser',
              namespace: 'fixture',
            }));
            build.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
              contents: `export const browser={preferenceAction:async()=>({platform:'darwin',systemSetupAvailable:true,defaultBrowser:false,openAtLogin:false})};`,
              loader: 'js',
            }));
          },
        },
      ],
    });
    fs.writeFileSync(
      path.join(temporary, 'index.html'),
      '<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="renderer.css"></head><body><div id="root"></div><script src="renderer.js"></script></body></html>',
    );
    fs.writeFileSync(
      path.join(temporary, 'main.cjs'),
      `
      const {app,BrowserWindow}=require('electron');
      const fs=require('fs'),path=require('path');
      app.setPath('userData',path.join(__dirname,'profile'));app.on('window-all-closed',()=>{});
      process.on('uncaughtException',error=>{console.error(error);app.exit(1);});
      app.whenReady().then(async()=>{
        const reports=[];
        for(const dark of [false,true])for(const [width,height]of [[1200,820],[760,600],[390,600]]){
          const win=new BrowserWindow({width,height,useContentSize:true,show:false,webPreferences:{contextIsolation:true,nodeIntegration:false}});
          win.webContents.on('will-navigate',event=>event.preventDefault());
          await win.loadFile(path.join(__dirname,'index.html'),{query:dark?{dark:'1'}:{}});
          for(let attempt=0;attempt<100;attempt++){if(await win.webContents.executeJavaScript('!!document.querySelector(".onboarding-progress")'))break;await new Promise(done=>setTimeout(done,20));}
          for(let page=0;page<5;page++){
            await win.webContents.executeJavaScript('document.querySelectorAll(".onboarding-progress button")['+page+'].click()');
            await new Promise(done=>setTimeout(done,750));
            const report=await win.webContents.executeJavaScript('('+function(){
              const body=document.querySelector('.onboarding-page'),footer=document.querySelector('.onboarding-tour-footer');
              const action=footer.querySelector('.browser-onboarding-primary').getBoundingClientRect(),dialog=document.querySelector('.onboarding-dialog').getBoundingClientRect();
              return{bounds:{left:dialog.left,right:dialog.right,top:dialog.top,bottom:dialog.bottom},heading:document.querySelector('.onboarding-introduction h1').textContent,horizontal:body.scrollWidth>body.clientWidth+1||footer.scrollWidth>footer.clientWidth+1,dialogInside:dialog.left>=0&&dialog.right<=innerWidth+1&&dialog.top>=0&&dialog.bottom<=innerHeight+1,footerInside:action.left>=0&&action.right<=innerWidth+1&&action.top>=0&&action.bottom<=innerHeight+1};
            }.toString()+')()');
            reports.push({width,height,dark,page,...report});
            if(report.horizontal||!report.dialogInside||!report.footerInside)throw new Error('Layout failed: '+JSON.stringify(reports.at(-1)));
            fs.writeFileSync(path.join(${JSON.stringify(output)},'tour-'+width+'-'+(dark?'dark':'light')+'-'+page+'.png'),(await win.webContents.capturePage()).toPNG());
          }
          await win.webContents.executeJavaScript('document.querySelectorAll(".onboarding-progress button")[0].click()');
          await new Promise(done=>setTimeout(done,750));
          await win.webContents.executeJavaScript('document.querySelectorAll(".onboarding-feature-card")[1].click()');
          await new Promise(done=>setTimeout(done,750));
          const expanded=await win.webContents.executeJavaScript('('+function(){
            const row=document.querySelectorAll('.onboarding-feature-card')[1];row.focus();
            return document.querySelectorAll('.onboarding-preview').length===1&&!!document.querySelector('.onboarding-art-collection')&&row.getAttribute('aria-expanded')==='true'&&!!document.querySelector('.onboarding-feature-detail button')&&!document.querySelector('.onboarding-feature-icon,.onboarding-eyebrow,.onboarding-page-count');
          }.toString()+')()');
          if(!expanded)throw new Error('Feature preview or detail failed');
          fs.writeFileSync(path.join(${JSON.stringify(output)},'tour-'+width+'-'+(dark?'dark':'light')+'-expanded.png'),(await win.webContents.capturePage()).toPNG());
          win.webContents.debugger.attach('1.3');
          await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
          const reduced=await win.webContents.executeJavaScript('Array.from(document.querySelectorAll(".browser-feature-tour *")).every(el=>getComputedStyle(el).animationName==="none"&&getComputedStyle(el).transitionDuration==="0s")');
          if(!reduced)throw new Error('Reduced motion failed');
          win.webContents.debugger.detach();
          win.destroy();
        }
        fs.writeFileSync(path.join(${JSON.stringify(output)},'layout.json'),JSON.stringify(reports,null,2));
        console.log('PASS: '+reports.length+' layouts, 6 expanded previews, reduced motion, footer accessible, no horizontal overflow, light and dark themes');app.exit(0);
      }).catch(error=>{console.error(error);app.exit(1);});
    `,
    );
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = spawnSync(
      require('electron'),
      [...background(), path.join(temporary, 'main.cjs')],
      { cwd: appRoot, env, encoding: 'utf8', timeout: 90000 },
    );
    fs.writeFileSync(
      path.join(output, 'native.log'),
      (result.stdout || '') + (result.stderr || ''),
    );
    console.log(result.stdout || '');
    if (result.error || result.status !== 0)
      throw (
        result.error ||
        new Error(result.stderr || `Electron exited ${result.status}`)
      );
    console.log(`Artifacts: ${output}`);
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
