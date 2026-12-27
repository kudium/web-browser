const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-phone-'));
app.setPath('userData', path.join(root, 'profile'));
const out = path.resolve('release', 'local-devices-' + Date.now());
fs.mkdirSync(out, { recursive: true });
app.once('will-quit', () => fs.rmSync(root, { recursive: true, force: true }));
const fixture = String.raw`
import React from 'react';
import {createRoot} from 'react-dom/client';
import {Theme} from '@radix-ui/themes';
import {SidebarPanels} from './src/components/UI/SidebarPanels';
import {DeviceSettings} from './src/components/UI/DevicesPanel';
import {deviceDefaults} from './src/browser/devices';
import {PreviewStats} from './src/components/UI/USBPreview';
const presented=PreviewStats.prototype.presented;
PreviewStats.prototype.presented=function(timing){
  presented.call(this,timing);
  if(window.samples && timing.encode !== undefined) {
    const {decode,transport,encode,mode}=this.snapshot();
    window.samples.push({at:performance.now(),mode,elapsed:encode+transport+decode});
  }
};
import {EMPTY_SIDEBAR_PANELS} from './src/browser/sidebarPanels';
import './src/renderer/index.css';
const phone=window.phone={choiceKey:'test-virtual',kind:'emulator',name:'Pixel 9',id:'fixture',platform:'android'};
const canvas=document.createElement('canvas');canvas.width=320;canvas.height=640;
const ctx=canvas.getContext('2d');ctx.fillStyle='#f3f5fa';ctx.fillRect(0,0,320,640);ctx.fillStyle='#263751';ctx.font='24px system-ui';ctx.fillText('Settings',24,65);ctx.font='16px system-ui';['Network and internet','Connected devices','Apps','Notifications','Battery'].forEach((text,i)=>ctx.fillText(text,24,134+i*54));
const image=canvas.toDataURL('image/jpeg').split(',')[1];
const changes=new Set();
let state={prefs:deviceDefaults,phones:[]};
window.electron={platform:'darwin',browser:{tooltip:async()=>{},devices:async r=>{
if(window.tracking)window.tracking.push(r.action);
if(r.action==='clipboard-write'){window.copied=r.text;await new Promise(resolve=>window.finishCopy=resolve);if(window.failCopy)throw Error('Could not confirm the clipboard write. Check the device before trying again.');return {...state,transferMessage:'Copied to the device clipboard.'}}
if(r.action==='send-file'){await new Promise(resolve=>window.finishTransfer=resolve);return {...state,transferMessage:'Summer photo-bd413af2.jpg sent to Downloads.'}}
if(r.action==='preferences'){state={...state,prefs:r.prefs};changes.forEach(cb=>cb())}
if(r.action==='check-setup')return {...state,setup:{node:true,npm:true,helper:!!window.ready,android:!!window.ready,xcode:true,developerTools:!!window.devReady}}
if(r.action==='install-hub'){await new Promise(resolve=>window.finishHub=resolve);if(window.failHub)throw Error('Could not install Expo Device Hub. Check your connection and try again.');return {...state,setup:{node:true,npm:true,helper:true,android:true,xcode:true,developerTools:true,hub:true}}}
if(r.action==='install-helper'){window.ready=true;return {...state,setup:{node:true,npm:true,helper:true,android:true,xcode:true,developerTools:!!window.devReady}}}
if(r.action==='setup-terminal'){window.setupCommand=r.command;await new Promise(resolve=>setTimeout(resolve,230));if(window.failTerminal)throw Error('fixture');return state}
if(r.action==='scan'){window.scans=(window.scans||0)+1;if(!window.ready)return state;await new Promise(res=>setTimeout(res,400));window.stage('list')}
if(r.action==='boot'||r.action==='shutdown'){
window.power=r;await new Promise(res=>setTimeout(res,260));window.booted=r.action==='boot';window.stage('list')
}
if(r.action==='switch'){window.switched=r;state.background=[state.connected];state.connected=state.phones.find(p=>p.id===r.id);changes.forEach(cb=>cb())}
if(r.action==='connect'){window.connectionCount=(window.connectionCount||0)+1;window.stage('connected')}
if(r.action==='session-frame')return {...state,frame:Uint8Array.from(atob(image),c=>c.charCodeAt(0)).buffer};
if(r.action==='touch'){window.phases.push(r.phase)}
if(r.action==='scroll')window.lastScroll=r.direction;
if(r.action==='swipe'){window.swipes.push(r);if(window.holdSwipe) await new Promise(resolve=>window.releaseSwipe=resolve)}
if(r.action==='keyboard'){window.typed.push(r.input)}
if(r.action==='tap'){window.tap=r;if(window.holdTap)await new Promise(resolve=>window.releaseTap=resolve);if(window.failTap)throw Error("Phone tap failed");window.tapAt=performance.now();window.nextDelay=null}
if(r.action==='frame'&&window.trackFallback)window.fallbackReads++;
if(r.action==='frame'&&window.nextDelay===null)window.nextDelay=performance.now()-window.tapAt;
if(r.action==='frame' && window.videoTest){
  window.requestedCodec=r.usbVideo;
  const jpeg=await window.videoTest();
  if(jpeg)return {...state,frame:jpeg,streaming:true};
}
if(r.action==='capture')return {...state,image};
if(r.action==='frame'&&window.failFrame){window.failFrame=false;throw Error('Frame failed')}
if(r.action==='review'){window.lastReview=r;window.stage('connected')}
if(r.action==='home'&&window.failHome)throw Error('Home is unavailable. Try again.');
return r.action==='frame'?{...state,directTouch:!!window.direct,image:window.testImage||image}:state;
},onDevices:cb=>{changes.add(cb);return ()=>changes.delete(cb)},onPreferences:()=>()=>{},sidebarPanels:async()=>EMPTY_SIDEBAR_PANELS},ipcRenderer:{on:()=>()=>{},sendMessage:()=>{}}};
window.stage=s=>{state={prefs:{...deviceDefaults,enabled:s!=='off'},phones:['list','connected','pending','share','acting'].includes(s)?[phone,{name:'iPhone 17',osVersion:'27.0',kind:'simulator',platform:'ios',stopped:!window.booted,id:'stopped'},{name:'iPhone 14',osVersion:'26.1',kind:'simulator',platform:'ios',id:'running'},{name:'Android phone',platform:'android',kind:'device',id:'usb'}]:[],connected:['connected','pending','share','acting'].includes(s)?phone:undefined,acting:s==='acting',activity:s==='acting'||s==='pending'?{who:'External AI · Assistant',device:phone.name,waiting:s==='pending'}:undefined,controller:s==='pending'||s==='acting'?'External AI · Assistant':undefined,pending:s==='share'?{id:'2',who:'Kudium AI',detail:'Share this image of Pixel 9?',image}:s==='pending'?{id:'1',who:'External AI · Assistant',detail:'Tap Apps on Pixel 9?',rememberLabel:'Tap controls in com.android.settings for this session'}:undefined,error:s==='error'?'The swipe was outside the active window. Wait for the screen to settle, then swipe inside the visible app.':undefined};changes.forEach(cb=>cb())};
const root=createRoot(document.querySelector('#root'));
window.render=(appearance,settings=false,active=true)=>root.render(<Theme appearance={appearance}><div style={{paddingInline:18,display:'flex',flexDirection:'column',height:'100vh',background:'var(--color-background)'}}>{settings?<DeviceSettings/>:<SidebarPanels active={active} retained deviceRequest={1} state={window.panelState||EMPTY_SIDEBAR_PANELS} onClose={()=>{}}/>}</div></Theme>);
window.render('light');
`;
require('esbuild').buildSync({
  stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: fixture },
  bundle: true,
  platform: 'browser',
  external: ['electron'],
  loader: { '.png': 'dataurl' },
  outfile: path.join(root, 'renderer.js'),
  define: { 'process.env.NODE_ENV': '"production"' },
  jsx: 'automatic',
});
fs.writeFileSync(
  path.join(root, 'index.html'),
  '<meta charset=utf-8><link rel=stylesheet href=renderer.css><div id=root></div><script src=renderer.js></script>',
);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
(async () => {
  await app.whenReady();
  const win = new BrowserWindow({
    show: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      backgroundThrottling: false,
    },
  });
  const run = (code) => win.webContents.executeJavaScript(code);
  win.webContents.on('console-message', (_e, level, msg) => {
    if (level >= 2) console.log(msg.slice(0, 300));
  });
  await win.loadFile(path.join(root, 'index.html'));
  await wait(300);
  console.log(out);
  for (const theme of process.argv.includes('--usb-only')
    ? []
    : ['light', 'dark'])
    for (const width of [360, 248]) {
      win.setContentSize(width, 650);
      const shot = async (name) => {
        await wait(110);
        assert.ok(
          await run(
            '!!document.querySelector(".phone-panel,.preference-card")',
          ),
        );
        assert.ok(
          await run(
            '[...document.querySelectorAll(".phone-panel,.preference-card")].every(el=>el.scrollWidth<=el.clientWidth+1)',
          ),
        );
        fs.writeFileSync(
          path.join(out, [theme, width, name].join('-') + '.png'),
          (await win.webContents.capturePage()).toPNG(),
        );
      };
      await run("localStorage.removeItem('kudium-devices-last-choice')");
      await run("render('" + theme + "');stage('off')");
      await shot('off');
      await run("window.devReady=false;window.ready=false;stage('ready')");
      await wait(160);
      const debug = win.webContents.debugger;
      if (!debug.isAttached()) debug.attach();
      await debug.sendCommand('DOM.enable');
      await debug.sendCommand('CSS.enable');
      const force = async (selector, forcedPseudoClasses) => {
        const { root } = await debug.sendCommand('DOM.getDocument');
        const { nodeId } = await debug.sendCommand('DOM.querySelector', {
          nodeId: root.nodeId,
          selector,
        });
        assert.ok(nodeId);
        await debug.sendCommand('CSS.forcePseudoState', {
          nodeId,
          forcedPseudoClasses,
        });
      };
      await force('.phone-tool button', ['hover']);
      await shot('android');
      assert.ok(await run('document.querySelector(".phone-find").disabled'));
      await force('.phone-tool button', []);
      await run('document.querySelector(".phone-setup summary").click()');
      await run('document.querySelector(".phone-setup summary").focus()');
      await force('.phone-setup summary', ['focus-visible']);
      await shot('terminal');
      assert.ok(
        await run(
          'document.activeElement===document.querySelector(".phone-setup summary")',
        ),
      );
      await force('.phone-setup summary', []);
      await run('document.querySelector(".phone-tool button").click()');
      await shot('ready');
      assert(
        await run(
          `!document.querySelector('.phone-setup [role=tab]') && document.querySelector('.phone-setup').textContent.includes('Android phone')`,
        ),
      );
      await run(
        `[...document.querySelectorAll('.phone-setup summary')].find(el=>el.textContent==='iPhone').click()`,
      );
      await wait(100);
      await run(
        "document.querySelector('.phone-command button').scrollIntoView({block:'center'})",
      );
      const button = '.phone-command button';
      await force(button, ['hover']);
      await shot('ios');
      await run('document.querySelector(".phone-command button").focus()');
      await force(button, ['focus-visible']);
      await shot('ios-focus');
      assert.notEqual(
        await run(
          'getComputedStyle(document.querySelector(".phone-command button")).boxShadow',
        ),
        'none',
      );
      await run(
        'window.failTerminal=true;document.querySelector(".phone-command button").click()',
      );
      await wait(30);
      assert.ok(
        await run('document.querySelector(".phone-command button").disabled'),
      );
      await wait(240);
      assert.equal(await run('window.setupCommand'), 'developerTools');
      await shot('terminal-error');
      await run(
        'window.failTerminal=false;document.querySelector(".phone-command button").click()',
      );
      const opened = '!!document.querySelector(".phone-command [role=status]")';
      for (let i = 0; i < 40 && !(await run(opened)); i++) await wait(50);
      assert.ok(await run(opened));
      await run(
        'window.devReady=true;[...document.querySelectorAll(".phone-setup button")].find(el=>el.textContent.includes("Check again")).click()',
      );
      await wait(80);
      assert.ok(await run('!document.querySelector(".phone-command")'));
      assert.ok(
        await run(
          'document.querySelector(".phone-setup").textContent.includes("XCTest")',
        ),
      );
      await run(
        `document.querySelector('.phone-virtual-help summary').click()`,
      );
      await wait(90);
      assert(
        await run(
          'document.querySelector(".phone-setup").textContent.includes("Set up a virtual device")',
        ),
      );
      await run(
        "document.querySelector('.phone-find').scrollIntoView({block:'center'})",
      );
      await force('.phone-find', ['hover']);
      assert(
        await run(
          "document.querySelector('.phone-virtual-help').textContent.includes('automatically')",
        ),
      );
      await shot('virtual');
      await force('.phone-find', ['focus-visible']);
      await shot('virtual-focus');
      await force('.phone-find', []);
      const hubButton = '.phone-virtual-help button';
      await force(hubButton, ['hover']);
      await shot('hub-hover');
      await run("document.querySelector('.phone-virtual-help button').focus()");
      await force(hubButton, ['focus-visible']);
      await shot('hub-focus');
      await force(hubButton, []);
      await run(
        "window.failHub=true;document.querySelector('.phone-virtual-help button').click()",
      );
      await shot('hub-pending');
      assert(
        await run(
          "document.querySelector('.phone-virtual-help button').disabled",
        ),
      );
      await run('finishHub()');
      await shot('hub-error');
      assert(
        await run(
          "!!document.querySelector('.phone-virtual-help [role=alert]')",
        ),
      );
      await run(
        "window.failHub=false;document.querySelector('.phone-virtual-help button').click();finishHub()",
      );
      await shot('hub-ready');
      assert(
        await run(
          "!!document.querySelector('.phone-virtual-help .phone-ready')",
        ),
      );
      await run('document.querySelector(".phone-find").click()');
      await shot('loading');
      await wait(380);
      await shot('list');
      await run("document.querySelector('.device-help button').click()");
      await shot('inline-help');
      assert(
        await run(
          "!!document.querySelector('.phone-setup') && !!document.querySelector('.device-choice')",
        ),
      );
      await run("document.querySelector('.device-help button').click()");
      assert(
        await run(
          `!!document.querySelector('[aria-label^="Start iPhone 17"]')`,
        ),
      );
      await run(
        `document.querySelector('[aria-label^="Start iPhone 17"]').click()`,
      );
      await shot('starting');
      assert(
        await run(
          `power.action==='boot' && power.id==='stopped' && document.querySelector('.phone-connect').textContent.includes('Starting…')`,
        ),
      );
      await wait(240);
      await run(
        `document.querySelector('[aria-label="Stop iPhone 17"]').click()`,
      );
      await wait(310);
      assert(
        await run(
          `power.action==='shutdown' && power.ids.join(',')==='stopped'`,
        ),
      );
      await force('.device-choice:has([aria-label="Open Pixel 9"])', ['hover']);
      await shot('device-hover');
      await force('.device-choice:has([aria-label="Open Pixel 9"])', []);
      await run(
        `document.querySelector('[aria-label="Stop Pixel 9"]').focus()`,
      );
      await force('[aria-label="Stop Pixel 9"]', ['focus-visible']);
      await shot('device-focus');
      await force('[aria-label="Stop Pixel 9"]', []);
      await run(
        `document.querySelector('[aria-label="Open Pixel 9"]').click()`,
      );
      await wait(100);
      await shot('connected');
      await run(
        "window.originalScreen=document.querySelector('.phone-screen');document.querySelector('.device-switch').click()",
      );
      await wait(200);
      await run(
        `document.querySelector('[aria-label^="Open iPhone 14"]').focus()`,
      );
      await force('[aria-label^="Open iPhone 14"]', ['focus-visible', 'hover']);
      assert(
        await run(
          `(()=>{const r=document.querySelector('.device-switch-menu').getBoundingClientRect();return r.left>=0 && r.right<=innerWidth+1 && r.top>=document.querySelector('.phone-identity').getBoundingClientRect().bottom-1})()`,
        ),
      );
      await shot('switcher');
      assert(
        await run(
          `document.querySelector('.phone-screen')===window.originalScreen && !!document.querySelector('[aria-label^="Start iPhone"]') && !!document.querySelector('[aria-current=true].device-open:disabled')`,
        ),
      );
      await run(
        `document.querySelector('[aria-label^="Open iPhone 14"]').click()`,
      );
      await wait(240);
      assert(
        await run(
          "switched.id==='running' && document.querySelector('.device-switch').textContent==='iPhone 14'",
        ),
      );
      await force('.device-live button', ['hover', 'focus-visible']);
      await shot('multi');
      await force('.device-live button', []);
      await run(`window.tracking=[];render('${theme}',false,false)`);
      await wait(100);
      await run('window.tracking=[]');
      await wait(380);
      assert(await run("!tracking.includes('frame') && !tracking.includes('session-frame')"));
      await run(`render('${theme}')`);
      await wait(140);
      assert(await run("tracking.includes('session-frame') && !tracking.includes('connect')"));
      await run('window.tracking=null');

      assert(
        await run(
          "document.querySelector('.device-live img').decode().then(()=>true)",
        ),
      );
      await run("document.querySelector('.device-switch').click()");
      await wait(190);
      await shot('multi-menu');
      await run(
        `document.querySelector('[aria-label^="Switch to Pixel"]').click()`,
      );
      await wait(200);
      assert(
        await run(
          "switched.id==='fixture' && document.querySelector('.device-live').textContent.includes('iPhone 14')",
        ),
      );
      await run("stage('connected')");
      await wait(180);
      await run(`window.originalDisplay=document.querySelector('.phone-screen');
        window.panelState={panels:[{id:'auto',kind:'hook',sourceId:'tab',title:'Page output'}],
          activeId:'auto',automaticHook:true,openRequest:1};render('${theme}')`);
      await wait(80);
      assert(
        await run(
          '!!window.originalDisplay && window.originalDisplay===document.querySelector(".phone-screen")',
        ),
        'Automatic hook output must keep the connected preview mounted',
      );
      await run(`window.panelState=null;render('${theme}')`);
      await wait(80);
      assert.equal(
        await run("localStorage.getItem('kudium-devices-last-choice')"),
        'test-virtual',
      );
      const point = await run(
        `(()=>{window.tap=null;window.swipes=[];const img=document.querySelector('.phone-screen img'),rect=img.getBoundingClientRect();return {x:Math.round(rect.left+rect.width/2),y:Math.round(rect.top+rect.height/2),cursor:getComputedStyle(img).cursor}})()`,
      );
      assert.equal(point.cursor, 'default');
      await run('window.direct=true;window.phases=[]');
      await wait(430);
      for (const [type, dy] of [
        ['mouseDown', 30],
        ['mouseMove', -20],
        ['mouseUp', -30],
      ]) {
        win.webContents.sendInputEvent({
          type,
          x: point.x,
          y: point.y + dy,
          button: 'left',
          clickCount: 1,
          modifiers: type === 'mouseUp' ? [] : ['leftButtonDown'],
        });
        await wait(70);
        if (type === 'mouseMove')
          assert(
            await run("phases.join(',')==='begin,move'"),
            'Direct touch moves before mouse-up',
          );
      }
      assert(
        await run(
          "phases.join(',')==='begin,move,end' && !window.tap && !swipes.length",
        ),
      );
      await run('window.direct=false');
      await wait(410);
      await run('window.holdSwipe=true');
      for (const [type, dy] of [
        ['mouseDown', 30],
        ['mouseMove', -30],
        ['mouseUp', -30],
      ]) {
        win.webContents.sendInputEvent({
          type,
          x: point.x,
          y: point.y + dy,
          button: 'left',
          clickCount: 1,
          modifiers: type === 'mouseUp' ? [] : ['leftButtonDown'],
        });
        await wait(20);
        if (type === 'mouseDown') {
          assert(
            await run('!!document.querySelector(".phone-contact.pressed")'),
            'Local feedback starts on press',
          );
          await shot('contact');
        }
        if (type === 'mouseUp')
          assert(
            await run('!document.querySelector(".phone-contact.pressed")'),
            'Feedback clears on release',
          );
      }
      assert(
        await run(
          '!window.tap && swipes.length===1 && swipes[0].y>swipes[0].endY',
        ),
        'drag should send one upward swipe without a tap',
      );
      await run(
        `for(let i=0;i<8;i++)document.querySelector('.phone-screen img').dispatchEvent(new WheelEvent('wheel',{deltaY:10,bubbles:true}));true`,
      );
      assert.equal(await run('swipes.length'), 1);
      await run('window.holdSwipe=false;window.releaseSwipe()');
      await wait(40);
      assert(
        await run('swipes.length===2 && swipes[1].y>swipes[1].endY'),
        'wheel momentum should produce one swipe',
      );
      await run('window.holdTap=true;window.typed=[]');
      for (const type of ['mouseDown', 'mouseUp']) {
        win.webContents.sendInputEvent({
          type,
          x: point.x,
          y: point.y,
          button: 'left',
          clickCount: 1,
        });
        await wait(25);
      }
      assert(
        await run(
          'Math.abs(tap.x-.5)<.015 && Math.abs(tap.y-.5)<.015 && swipes.length===2',
        ),
        'click should send a single tap after a drag',
      );
      assert(await run('document.activeElement.matches(".phone-keyboard")'));
      await run(
        `window.typePhone=value=>{const t=document.querySelector('.phone-keyboard');t.value=value;t.dispatchEvent(new InputEvent('input',{bubbles:true,data:value}));};typePhone('wi')`,
      );
      await win.webContents.insertText('fi');
      await wait(125);
      assert.equal(await run('typed.length'), 0);
      await run('window.holdTap=false;window.releaseTap()');
      await wait(45);
      assert.equal(await run('JSON.stringify(typed)'), '[{"text":"wifi"}]');
      await shot('typing');
      await run(
        `typePhone('discard');document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`,
      );
      await wait(140);
      assert.equal(await run('typed.length'), 1);
      await run(
        `window.failTap=true;document.querySelector('.phone-screen img').click();typePhone('discard');window.failTap=false`,
      );
      await wait(140);
      assert.equal(await run('typed.length'), 1);
      assert(await run('!document.activeElement.matches(".phone-keyboard")'));
      await run("document.querySelector('.phone-screen img').click()");
      await wait(20);
      await run('document.activeElement.blur()');
      await force('.phone-screen img', ['hover']);
      await shot('input-hover');
      await force('.phone-screen img', []);
      const control = (label) =>
        run(`document.querySelector('[aria-label="${label}"]').click()`);
      const fit = () =>
        run(
          `(()=>{const v=document.querySelector('.phone-screen');return v.scrollHeight<=v.clientHeight+1 && v.scrollWidth<=v.clientWidth+1})()`,
        );
      assert(await fit());
      const displayHeight = () =>
        run(
          "document.querySelector('.phone-screen img').getBoundingClientRect().height",
        );
      const framed = await displayHeight();
      await run(`document.querySelector('[aria-label="More controls"]').focus()`);
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
      await wait(200);
      await run(`window.sendItem=[...document.querySelectorAll('[role=menuitem]')].find(el=>el.textContent.includes('Send file'));sendItem.focus();sendItem.setAttribute('data-send','');true`);
      await force('[data-send]', ['focus-visible']);
      await shot('send-focus');
      await force('[data-send]', ['hover']);
      await shot('send-hover');
      await run('sendItem.click()');
      await shot('sending');
      assert.equal(await run("document.querySelector('.phone-notice').textContent.trim()"),'Sending file…');
      await run('finishTransfer()');
      await shot('sent');
      assert.equal(await displayHeight(), framed);
      await control('Dismiss message');
      for (const failure of [false,true]) {
        await run(`window.failCopy=${failure};document.querySelector('[aria-label="More controls"]').focus()`);
        win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
        win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
        await wait(180);
        await run(`[...document.querySelectorAll('[role=menuitem]')].find(el=>el.textContent.includes('Copy text to device')).click()`);
        await wait(220);
        await force('[aria-label="Text to copy"]',['focus-visible']);
        await shot('copy-empty');
        assert(await run("document.querySelector('[role=dialog] button[type=submit]').disabled"));
        await run(`(()=>{const t=document.querySelector('[aria-label="Text to copy"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,'Design review\\nFriday at noon');t.dispatchEvent(new Event('input',{bubbles:true}));})()`);
        await force('[role=dialog] button[type=submit]',['hover']);
        await shot('copy-hover');
        await run("document.querySelector('[role=dialog] button[type=submit]').click()");
        await wait(200);
        assert.equal(await run('window.copied'),'Design review\nFriday at noon');
        await shot('copy-working');
        await run('finishCopy()');
        await shot(failure?'copy-error':'copy-done');
        assert.equal(await displayHeight(), framed);
        await control('Dismiss message');
      }
      await force('[aria-label="Flat view"]', ['hover']);
      await shot('style-hover');
      await force('[aria-label="Flat view"]', []);
      await control('Flat view');
      await shot('flat');
      assert(await fit());
      assert((await displayHeight()) > framed);
      assert(
        await run(`localStorage.getItem('kudium-device-preview-view')==='flat' &&
        document.querySelector('.phone-controls').getBoundingClientRect().left >=
        document.querySelector('.phone-screen').getBoundingClientRect().right &&
        document.querySelector('[aria-label="Flat view"]').getAttribute('aria-pressed')==='true'`),
      );
      await control('Zoom in');
      await wait(60);
      assert(!(await fit()));
      await control('Fit to panel');
      await wait(60);
      assert(await fit());
      await control('3D view');
      await wait(50);
      assert(Math.abs((await displayHeight()) - framed) < 1);
      await force('[aria-label="Zoom in"]', ['hover']);
      await shot('zoom-hover');
      await force('[aria-label="Zoom in"]', []);
      await control('Zoom in');
      await wait(50);
      await control('Zoom in');
      await shot('zoomed');
      await run(`window.tracking=[];window.retainedScreen=document.querySelector('.phone-screen');render('${theme}',false,false)`);
      await wait(120);
      assert(await run("retainedScreen.isConnected && !retainedScreen.getClientRects().length && tracking.includes('suspend')"));
      await run(`render('${theme}')`);
      await wait(140);
      assert(await run(`retainedScreen===document.querySelector('.phone-screen') && retainedScreen.getClientRects().length>0 &&
        tracking.includes('show') && tracking.includes('frame') &&
        !tracking.some(action=>['hide','connect','scan'].includes(action))`));
      await run('window.tracking=null');
      await shot('restored');
      assert.equal(
        await run('document.querySelector(".phone-zoom output").value'),
        '150%',
      );
      assert(!(await fit()));
      await run(
        `(()=>{const i=document.querySelector('.phone-screen img'),r=i.getBoundingClientRect();i.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+r.width*0.4,clientY:r.top+r.height*0.6}))})()`,
      );
      assert(await run('Math.abs(tap.x-.4)<.01 && Math.abs(tap.y-.6)<.01'));
      await wait(70);
      assert(
        await run('window.nextDelay!==null && window.nextDelay<65'),
        'A tap should refresh immediately',
      );
      if (width === 360) {
        const before = await run(
          `(()=>{window.tap=null;const v=document.querySelector('.phone-screen'),r=v.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),top:v.scrollTop}})()`,
        );
        for (const shift of [false, true]) {
          for (const [type, dy] of [
            ['mouseDown', 0],
            ['mouseMove', -50],
            ['mouseUp', -50],
          ]) {
            win.webContents.sendInputEvent({
              type,
              x: before.x,
              y: before.y + dy,
              button: 'left',
              clickCount: 1,
              modifiers: shift
                ? ['leftButtonDown', 'shift']
                : ['leftButtonDown'],
            });
            await wait(45);
          }
          if (!shift)
            assert(
              await run(
                'swipes.length===3 && !window.tap && swipes[2].y>swipes[2].endY',
              ),
              'Zoomed drag must swipe the phone',
            );
        }
        assert(
          await run(
            'swipes.length===3 && !window.tap && document.querySelector(".phone-screen").scrollTop > ' +
              before.top,
          ),
          'Shift-drag must pan without tapping the phone',
        );
      }
      await control('Zoom out');
      await wait(50);
      assert.equal(
        await run('document.querySelector(".phone-zoom output").value'),
        '125%',
      );
      await control('Fit to panel');
      await wait(60);
      assert(await fit());
      await run(`document.querySelector('[aria-label="Zoom out"]').focus()`);
      await force('[aria-label="Zoom out"]', ['focus-visible']);
      await shot('zoom-focus');
      await force('[aria-label="Zoom out"]', []);
      await control('Capture screenshot');
      await shot('captured');
      await run(`document.querySelector('.phone-actions button').click()`);
      await wait(90);
      await force('footer button', ['hover']);
      await shot('hover');
      await force('footer button', []);
      await control('Flat view');
      await wait(60);
      await run("stage('acting')");
      await wait(100);
      await force('[aria-label="Take over"]', ['hover']);
      await shot('takeover');
      await force('[aria-label="Take over"]', []);
      const bounds = () =>
        run(`['.phone-glass img','.phone-controls','.phone-bar'].map(selector=>{
        const r=document.querySelector(selector).getBoundingClientRect();
        return [r.x,r.y,r.width,r.height];
      })`);
      const baseline = await bounds();
      await run(
        "window.livePreview=document.querySelector('.phone-glass img');stage('pending')",
      );
      await wait(90);
      await run('document.querySelector(".phone-review button").focus()');
      await force('.phone-review button', ['focus-visible']);
      await shot('pending');
      assert.deepEqual(await bounds(), baseline);
      assert(await run("document.querySelector('.phone-panel').inert"));
      assert.equal(
        await run('getComputedStyle(document.activeElement).outlineStyle'),
        'solid',
      );
      assert.ok(
        await run(
          'document.activeElement===document.querySelector(".phone-review button")',
        ),
      );
      await run("document.querySelector('.phone-grant input').click()");
      assert(
        await run(
          "document.querySelector('.phone-review footer').textContent.includes('Allow for session')",
        ),
      );
      await shot('remember');
      await run("stage('share')");
      await shot('share');
      assert.deepEqual(await bounds(), baseline);
      assert(
        await run(
          "window.livePreview===document.querySelector('.phone-glass img')",
        ),
      );
      assert(
        await run(`(()=>{
        const rect=s=>document.querySelector(s).getBoundingClientRect();
        const host=rect('.phone-host'), review=rect('.phone-review'), footer=rect('.phone-review footer');
        return review.left>=host.left && review.right<=host.right && review.bottom<=host.bottom && footer.bottom<=review.bottom;
      })()`),
      );
      assert.ok(
        await run('document.querySelector(".phone-review img").height>80'),
      );
      await run(
        `document.querySelector('.phone-review > div').prepend('Review this request. '.repeat(250))`,
      );
      await force('.phone-review footer button:last-child', ['hover']);
      await shot('long');
      assert(
        await run(`(()=>{
        const body=document.querySelector('.phone-review > div');
        const footer=document.querySelector('.phone-review footer').getBoundingClientRect();
        return body.scrollHeight>body.clientHeight && footer.bottom<=document.querySelector('.phone-host').getBoundingClientRect().bottom;
      })()`),
      );
      await run(
        `document.querySelector('.phone-review button').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`,
      );
      await wait(150);
      assert.deepEqual(await bounds(), baseline);
      assert(await run("!document.querySelector('.phone-panel').inert"));
      assert.equal(await run('window.lastReview.allow'), false);
      await run('window.failHome=true');
      await control('Home');
      await shot('notice');
      assert.deepEqual(await bounds(), baseline);
      await control('Dismiss message');
      await run('window.failHome=false');
      assert(
        await run("!!document.querySelector('.phone-preview[data-flat]')"),
      );
      const before = await run('swipes.length');
      await run(`(async()=>{for (const [time,delta] of [[0,20],[60,20],[115,20],[180,20],[192,-20]]) {
        const e=new WheelEvent('wheel',{deltaY:delta,bubbles:true});
        Object.defineProperty(e,'timeStamp',{value:performance.now()+time+1000});
        document.querySelector('.phone-screen img').dispatchEvent(e);
        await Promise.resolve();
      }})()`);
      await wait(60);
      assert.equal(await run('swipes.length'), before + 3);
      await control('3D view');
      await run("stage('error')");
      await shot('error');
      if (width === 360) win.setContentSize(720, 760);
      await run("stage('ready');render('" + theme + "',true)");
      await shot('settings');
      await run(`document.querySelector('[aria-label="File transfers"]').scrollIntoView({block:'center'})`);
      await shot('transfer-settings');
      await run(`document.querySelector('[aria-label="File transfers"]').focus()`);
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Down' });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Down' });
      await wait(180);
      await shot('transfer-choices');
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
      await wait(180);
      await run(`document.querySelector('[aria-label="Kudium AI"]').scrollIntoView({block:'center'})`);
      const selector = '[role=combobox][aria-label="Kudium AI"]';
      await run(
        'document.querySelector(' + JSON.stringify(selector) + ').focus()',
      );
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Down' });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Down' });
      await wait(180);
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Down' });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Down' });
      await force('[role=option]:nth-child(2)', ['hover']);
      await shot('choices');
      await run(
        '[...document.querySelectorAll("[role=option]")].find(option=>option.textContent==="Always allow").click()',
      );
      await wait(100);
      assert.equal(
        await run(
          'document.querySelector(' +
            JSON.stringify(selector) +
            ').textContent',
        ),
        'Always allow',
      );
      await shot('allowed');
      win.setContentSize(width, 760);
      await run(
        `window.priorConnections=connectionCount;window.priorScans=scans;phone.id='rediscovered';stage('ready');render('${theme}')`,
      );
      await wait(650);
      assert.equal(await run('scans-priorScans'), 1);
      assert.equal(await run('connectionCount-priorConnections'), 0);
      assert(
        await run(
          'document.querySelector(".device-choice[data-last]").textContent.includes("Pixel 9")',
        ),
      );
      await run("phone.choiceKey='different';phone.id='other';stage('list')");
      await wait(90);
      assert(await run('!document.querySelector(".device-choice[data-last]")'));
      await shot('unavailable');
      await run(
        "phone.id='fixture';phone.choiceKey='test-virtual';stage('off')",
      );
      await wait(60);
    }
  win.setContentSize(550, 825);
  await run(`window.swipes=[];window.ready=true;window.testImage=(()=>{
    const c=document.createElement('canvas');c.width=440;c.height=956;
    const ctx=c.getContext('2d');ctx.fillStyle='#070709';ctx.fillRect(0,0,440,956);
    ctx.fillStyle='white';ctx.font='600 17px system-ui';ctx.fillText('9:41',48,37);ctx.fillText('5G   85%',316,37);
    ctx.font='bold 36px system-ui';ctx.fillText('Settings',24,135);
    for (const [i,name] of ['Wi-Fi','Bluetooth','Cellular','Battery','General','Accessibility'].entries()){
      ctx.fillStyle='#202024';ctx.beginPath();ctx.roundRect(22,165+i*62,396,60,16);ctx.fill();
      ctx.fillStyle='white';ctx.font='18px system-ui';ctx.fillText(name,45,202+i*62);
    }
    ctx.fillStyle='white';ctx.beginPath();ctx.roundRect(142,941,156,5,3);ctx.fill();return c.toDataURL('image/jpeg').split(',')[1];
  })();phone.platform="ios";phone.kind="simulator";phone.name="iPhone 17 Pro Max";window.failFrame=true;render('dark');stage('connected')`);
  await wait(120);
  await run(`stage('connected')`);
  await wait(120);
  assert(await run(`!!document.querySelector('.phone-notice[role=status]')`));
  await wait(950);
  assert(await run(`!document.querySelector('.phone-notice[role=status]')`));
  assert(
    await run(
      "document.querySelector('.phone-identity').textContent.includes('Screenshots')",
    ),
  );
  await run(`window.holdSwipe=true;window.releaseSwipe=null;window.trackFallback=true;window.fallbackReads=0;
    document.querySelector('.phone-screen img').dispatchEvent(new WheelEvent('wheel',{deltaY:60,bubbles:true}));true`);
  await wait(130);
  assert(
    await run('!!window.releaseSwipe && window.fallbackReads>0'),
    'iOS fallback must refresh before gesture completion',
  );
  await run(
    'window.trackFallback=false;window.holdSwipe=false;window.releaseSwipe()',
  );
  await wait(100);
  for (const appearance of ['dark', 'light']) {
    await run(`render('${appearance}')`);
    await wait(150);
    fs.writeFileSync(
      path.join(out, appearance + '-iphone.png'),
      (await win.webContents.capturePage()).toPNG(),
    );
  }
  await run(`document.querySelector('[aria-label="Flat view"]').click()`);
  await wait(120);
  fs.writeFileSync(
    path.join(out, 'light-iphone-flat.png'),
    (await win.webContents.capturePage()).toPNG(),
  );
  win.setContentSize(360, 380);
  await wait(150);
  assert(
    await run(`(()=>{const rail=document.querySelector('.phone-controls');
    const button=rail.querySelector('[aria-label="Capture screenshot"]');button.focus();
    return rail.scrollHeight>rail.clientHeight && button.getBoundingClientRect().bottom<=rail.getBoundingClientRect().bottom+1;})()`),
  );
  await run(`window.portraitImage=window.testImage;
    const landscape=document.createElement('canvas'); landscape.width=956;landscape.height=440;
    landscape.getContext('2d').fillRect(0,0,956,440);window.testImage=landscape.toDataURL('image/png').split(',')[1];true`);
  await wait(550);
  assert(
    await run(`(()=>{const screen=document.querySelector('.phone-screen');
    const img=screen.querySelector('img');return img.naturalWidth===956 &&
      Math.abs(img.width-screen.clientWidth)<=1 && img.height<=screen.clientHeight;})()`),
  );
  await run('window.testImage=window.portraitImage;true');
  win.setContentSize(550, 825);
  await wait(500);
  await run(
    "phone.kind='device';phone.id='iphone-usb';phone.connection='wifi';stage('connected');window.swipes=[]",
  );
  await wait(400);
  const point = await run(
    `(()=>{const rect=document.querySelector('.phone-screen img').getBoundingClientRect();return {x:Math.round(rect.left+rect.width/2),y:Math.round(rect.top+rect.height/2),height:rect.height}})()`,
  );
  const early = Math.max(25, Math.ceil(point.height * 0.07));
  assert(early < Math.max(32, point.height * 0.12));
  for (const [type, dy, expected] of [
    ['mouseDown', 0, 0],
    ['mouseMove', -12, 0],
    ['mouseMove', -early, 1],
    ['mouseMove', -early - 12, 1],
    ['mouseUp', -early - 12, 1],
  ]) {
    win.webContents.sendInputEvent({
      type,
      x: point.x,
      y: point.y + dy,
      button: 'left',
      clickCount: 1,
      modifiers: type === 'mouseUp' ? [] : ['leftButtonDown'],
    });
    await wait(85);
    if (type !== 'mouseDown')
      assert.equal(
        await run('swipes.length'),
        expected,
        'one physical scroll before release, no replay',
      );
  }
  await run(`window.lastScroll=null;document.querySelector('.phone-screen img').dispatchEvent(new WheelEvent('wheel',{deltaY:60,bubbles:true}));true`);
  await wait(100);
  assert(await run("window.lastScroll==='down' && swipes.length===1"),
    'iPhone trackpad scroll must not trigger a separate coordinate pan');
  for (const [theme, width] of [
    ['light', 248],
    ['dark', 360],
  ]) {
    win.setContentSize(width, 650);
    await run(`render('${theme}');true`);
    await wait(180);
    assert(await run("document.querySelector('.phone-performance').textContent.includes('Wi-Fi')"));
    const hover = await run(
      `(()=>{const e=document.querySelector('.phone-performance');const r=e.getBoundingClientRect();return {x:Math.round(r.left+10),y:Math.round(r.top+5)}})()`,
    );
    win.webContents.sendInputEvent({ type: 'mouseMove', ...hover });
    await wait(100);
    fs.writeFileSync(
      path.join(out, theme + '-usb-hover.png'),
      (await win.webContents.capturePage()).toPNG(),
    );
    win.webContents.sendInputEvent({ type: 'mouseMove', x: 1, y: 1 });
    await run(`document.querySelector('.device-switch').focus();true`);
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' });
    await wait(100);
    assert(
      await run(
        "document.activeElement.matches('.phone-performance:focus-visible')",
      ),
    );
    await wait(80);
    fs.writeFileSync(
      path.join(out, theme + '-usb-focus.png'),
      (await win.webContents.capturePage()).toPNG(),
    );
    await run(`document.querySelector('.phone-performance').click();true`);
    await wait(240);
    assert(
      await run(
        `(()=>{const e=document.querySelector('.phone-timings'),r=e.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && e.scrollWidth<=e.clientWidth+1 && e.textContent.includes('Screenshots')})()`,
      ),
    );
    fs.writeFileSync(
      path.join(out, theme + '-usb.png'),
      (await win.webContents.capturePage()).toPNG(),
    );
    await run(`document.querySelector('.phone-performance').click();true`);
    await wait(160);
  }
  win.setContentSize(550, 825);
  if (process.platform === 'darwin') {
    await run("phone.connection='usb';stage('connected');true");
    const streamEntry = path.join(root, 'video.cjs');
    require('esbuild').buildSync({
      entryPoints: ['src/main/deviceStream.ts'],
      platform: 'node',
      bundle: true,
      external: ['electron'],
      outfile: streamEntry,
    });
    const { DeviceStream } = require(streamEntry);
    const { ipcMain } = require('electron');
    for (const hardware of [false, true]) {
      const child = require('node:child_process').spawn(
        path.resolve('assets/native/kudiumbrowser-device-stream'),
        ['--fixture', hardware ? '--usb-h264' : '--usb-jpeg'],
        { stdio: ['pipe', 'pipe', 'ignore'] },
      );
      const video = new DeviceStream(child);
      const signal = AbortSignal.timeout(8000);
      ipcMain.handle('test-video', async () => {
        const current = await video.read(signal);
        return current && Uint8Array.from(current.bytes).buffer;
      });
      try {
        await run(`window.videoTest=()=>require('electron').ipcRenderer.invoke('test-video');
        window.samples=[];true`);
        await wait(1200);
        await run(`document.querySelector('.phone-performance').click();true`);
        await wait(220);
        assert(
          await run(
            `document.querySelector('.phone-timings').textContent.includes('USB ')`,
          ),
        );
        assert.equal(
          await run('window.requestedCodec'),
          hardware ? 'h264' : 'jpeg',
        );
        fs.writeFileSync(
          path.join(out, hardware ? 'video-h264.png' : 'video-jpeg.png'),
          (await win.webContents.capturePage()).toPNG(),
        );
        if (!hardware) {
          await run(
            `document.querySelector('.phone-timings [role=switch]').click();true`,
          );
          await wait(160);
          assert.equal(await run('window.requestedCodec'), 'h264');
        }
        await run(`document.querySelector('.phone-performance').click();true`);
        await new Promise((resolve, reject) => {
          child.once('exit', resolve);
          signal.addEventListener(
            'abort',
            () => reject(Error('Fixture stalled')),
            { once: true },
          );
        });
        const samples = await run('window.samples');
        const decoded = samples.map((s) => s.at);
        const latencies = samples.map((s) => s.elapsed).sort((a, b) => a - b);
        assert(decoded.length > 90);
        console.log(
          'Synthetic USB video',
          samples[0].mode,
          decoded.length,
          'frames, encode through draw (ms)',
          'p50',
          latencies[Math.floor(decoded.length / 2)].toFixed(1),
          'p95',
          latencies[Math.floor(decoded.length * 0.95)].toFixed(1),
        );
        assert.equal(samples[0].mode, hardware ? 'USB H.264' : 'USB JPEG');
        await wait(550);
        assert(
          await run(
            'document.querySelector(".phone-screen img").naturalHeight===956 && document.querySelector(".phone-glass canvas").hidden',
          ),
          'Preview should resume screenshot fallback',
        );
      } finally {
        video.stop();
        ipcMain.removeHandler('test-video');
        await run('window.videoTest=undefined');
      }
    }
  }
  // Exercise real sender validation and the settings boundary without a phone.
  const entry = path.join(root, 'service.cjs');
  require('esbuild').buildSync({
    entryPoints: ['src/main/devices.ts'],
    platform: 'node',
    bundle: true,
    external: ['electron'],
    outfile: entry,
  });
  const service = require(entry);
  const page = path.join(root, 'test shell.html');
  fs.writeFileSync(page, '<!doctype html><body>Local IPC fixture</body>');
  const shell = new BrowserWindow({
    show: true,
    webPreferences: { nodeIntegration: true, contextIsolation: false },
  });
  const client = new BrowserWindow({
    show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false },
  });
  const settings = new BrowserWindow({
    show: true,
    webPreferences: { nodeIntegration: true, contextIsolation: false },
  });
  for (const [host, view] of [
    [shell, 'main'],
    [client, 'main'],
    [settings, 'settings'],
  ]) {
    const url = 'file://' + page + '?view=' + view;
    service.registerDeviceWindow(host, view, url);
    await host.loadURL(url + '#devices');
  }
  const invoke = (host, request) =>
    host.webContents.executeJavaScript(
      'require("electron").ipcRenderer.invoke("devices",' +
        JSON.stringify(request) +
        ').catch(error=>({error:error.message}))',
    );
  assert.match((await invoke(win, { action: 'state' })).error, /Unavailable/);
  const initial = await invoke(shell, { action: 'show' });
  assert.equal(initial.prefs.enabled, false);
  const legacy = {
    enabled: true,
    external: false,
    internal: true,
    interact: true,
    inspect: true,
    screenshots: true,
  };
  const migrated = await invoke(settings, {
    action: 'preferences',
    prefs: legacy,
  });
  assert.equal(migrated.prefs.clipboard, 'ask');
  assert.equal(migrated.prefs.transfer, 'ask');
  assert.equal(migrated.prefs.external, 'deny');
  assert.equal(migrated.prefs.internal, 'ask');
  const stored = { ...initial.prefs, enabled: true, internal: 'allow' };
  await invoke(settings, { action: 'preferences', prefs: stored });
  assert.deepEqual(
    JSON.parse(
      fs.readFileSync(
        path.join(app.getPath('userData'), 'device-permissions.json'),
        'utf8',
      ),
    ),
    stored,
  );
  const enable = {
    action: 'preferences',
    prefs: { ...initial.prefs, enabled: true },
  };
  assert.match((await invoke(shell, enable)).error, /Use Preferences/);
  assert.equal((await invoke(settings, enable)).prefs.enabled, true);
  assert.equal((await invoke(shell, { action: 'state' })).prefs.enabled, true);
  assert.match(
    (await invoke(settings, { action: 'show' })).error,
    /Devices panel/,
  );
  const checked = await invoke(shell, { action: 'check-setup' });
  assert.equal(typeof checked.setup?.helper, 'boolean');
  console.log('Installed tools', checked.setup);
  await client.webContents.executeJavaScript(
    'require("electron").ipcRenderer.on("device-reveal", () => window.revealed = true);true',
  );
  await shell.webContents.executeJavaScript(
    'require("electron").ipcRenderer.on("device-reveal", () => window.revealed = true);true',
  );
  await invoke(client, { action: 'reveal' });
  assert.equal(await shell.webContents.executeJavaScript('window.revealed'), true);
  assert.equal(await client.webContents.executeJavaScript('window.revealed'), undefined);
  assert.equal(service.revealDevices(), true);
  const controller = new AbortController();
  await assert.rejects(
    service
      .devices()
      .tool(
        settings.webContents.id,
        { external: true, name: 'Fixture', id: 'fixture' },
        'list_devices',
        {},
        controller.signal,
      ),
    /requesting browser window/,
  );
  const request = service
    .devices()
    .tool(
      client.webContents.id,
      { external: true, name: 'Fixture', id: 'fixture' },
      'list_devices',
      {},
      controller.signal,
    )
    .then(
      () => false,
      () => true,
    );
  await wait(40);
  assert.equal(
    (await invoke(shell, { action: 'state' })).pending.who,
    'External AI · Fixture',
  );
  assert.equal(
    (await invoke(settings, { action: 'state' })).pending,
    undefined,
  );
  assert.equal((await invoke(client, { action: 'state' })).pending, undefined);
  await invoke(shell, { action: 'hide' });
  assert.equal(await request, true);
  assert.equal((await invoke(shell, { action: 'state' })).pending, undefined);
  console.log(
    'Verified preferences, IPC isolation and pending request cancellation.',
  );
  app.quit();
})().catch((e) => {
  console.error(e);
  app.exit(1);
});
