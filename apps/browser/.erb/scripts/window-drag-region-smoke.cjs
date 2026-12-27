// Real Chromium layout check for the app's reserved window-drag area.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execFile, execFileSync } = require('child_process');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-window-drag-'));
app.setPath('userData', temporary);
const css = fs.readFileSync(process.env.KUDIUM_DRAG_TEST_CSS || 'src/renderer/index.css', 'utf8').replace(/^@import[^;]+;/, '');
// Render the production components, so removing their drag slot also fails this gate.
const fixtureBundle = require('esbuild').buildSync({
  stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
    import React, {useState, useEffect} from 'react';
    import {createRoot} from 'react-dom/client';
    import {SpaceHeading} from './src/components/UI/SpaceHeading';
    import {SpaceTitleButton} from './src/components/UI/SpaceTitleButton';
    import {SpaceGroupSearch} from './src/components/UI/SpaceGroupSearch';
    function Fixture() {
      const config=window.fixtureConfig;
      const [value,setValue]=useState(config.searching ? 'work' : null);
      const [drop,setDrop]=useState(false);
      useEffect(()=>{window.fixtureSetGroupDrop=setDrop;window.fixtureReady=true;},[]);
      const heading=<SpaceHeading groupDropActive={drop} search={<SpaceGroupSearch name={config.name} value={value}
        onChange={next=>{window.searched=true;setValue(next);}} />}>
        <SpaceTitleButton name={config.name} focusLabel={config.focus ? config.name : undefined} onOpen={()=>{window.options=true;}} />
        <button className="space-scope-trigger chrome-icon-button" onClick={()=>{window.options=true;}}>F</button>
      </SpaceHeading>;
      const title=config.layout==='title';
      return <aside className="workspace-sidebar" style={{width:config.width,height:700}}>
        <div className="sidebar-navigation" style={title ? {paddingLeft:82} : undefined}>
          {title && <div className="space-title-slot">{heading}</div>}
          {title && <div className="sidebar-title-toggle"><button className="chrome-icon-button">S</button></div>}
        </div>
        <div className="favorites-layout-container"><div className="favorites-space-layout" data-layout={title ? 'icons' : config.layout}>
          <div className="favorites-column"><div className="favorites-list-heading">Favorites</div></div>
          <div className="current-space-column">
        {!title && heading}
        <div className="sidebar-apps">{Array.from({length:60},(_,i)=><div key={i} style={{height:34,flexShrink:0,display:'flex',justifyContent:'space-between'}}><span>Group {i}</span><button className="chrome-icon-button" onClick={()=>{window.rowClicked=true;}}>…</button></div>)}</div>
          </div></div></div>
      </aside>;
    }
    createRoot(document.querySelector('#root')).render(<Fixture/>);
  ` }, bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
}).outputFiles[0].text;
fs.writeFileSync(path.join(temporary,'fixture.js'), fixtureBundle);
fs.writeFileSync(path.join(temporary,'fixture.css'), css);
async function checkSpaceHeaders(window, mouse) {
  for (const layout of ['title', 'icons', 'list']) for (const width of [240, 440]) for (const name of ['Personal', 'A very long collection and group name']) for (const searching of [false, true]) {
    window.setContentSize(700, 700);
    fs.writeFileSync(path.join(temporary,'fixture.html'), `<link rel="stylesheet" href="fixture.css"><div id="root"></div><script>window.fixtureConfig=${JSON.stringify({width,name,searching,layout,focus:name!=='Personal'})}</script><script src="fixture.js"></script>`);
    await window.loadFile(path.join(temporary,'fixture.html'));
    const evaluate = script => window.webContents.executeJavaScript(script);
    const deadline=Date.now()+5000;
    while(!await evaluate('window.fixtureReady===true')) {
      assert(Date.now()<deadline,'Production space header must mount');
      await new Promise(resolve=>setTimeout(resolve,20));
    }
    const result = await evaluate(`(()=>{const h=document.querySelector('.space-heading'),g=h.querySelector('.space-heading-drag-handle'),r=g.getBoundingClientRect(),b=h.getBoundingClientRect();return{width:r.width,x:r.x+r.width/2,y:r.y+r.height/2,inside:r.left>=b.left&&r.right<=b.right,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===g,region:getComputedStyle(g).webkitAppRegion,header:getComputedStyle(h).webkitAppRegion,controls:[...h.querySelectorAll('button,input')].map(e=>getComputedStyle(e).webkitAppRegion)}})()`);
    assert(result.width>=16 && result.inside && result.hit, `${width}px ${name} searching=${searching}: reserved drag area must stay clear`);
    assert.equal(result.header, 'drag');
    assert.equal(result.region, 'drag');
    assert(result.controls.every(value=>value==='no-drag'), 'Search and header actions must remain interactive');
    if (!searching) assert.equal(await evaluate("getComputedStyle(document.querySelector('.space-title-menu')).webkitAppRegion"), 'no-drag', 'The whole space name is clickable');
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.sidebar-apps .chrome-icon-button')).webkitAppRegion"), 'none', 'Scrolled row controls export no separate native exclusion');
    if (mouse) {
      for (const scroll of [0, 136, 680, 0]) {
        await evaluate(`document.querySelector('.sidebar-apps').scrollTop=${scroll};undefined`);
        await new Promise(resolve=>setTimeout(resolve,80));
        window.setPosition(160,160);
        const point = result;
        await mouse(point.x,point.y,'drag');
        const moved=window.getPosition();
        assert(moved[0]>=195&&moved[1]>=175, `Whole space header moves window after scrolling: ${width}/${name}/${searching}/${scroll}: ${moved}`);
      }
      window.setPosition(160, 160);
      await mouse(result.x,result.y,'drag');
      const position=window.getPosition();
      assert(position[0]>=195&&position[1]>=175, `Space header must move native window: ${position}`);
      const target=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(searching ? '.space-group-search input' : '.space-search-trigger')}),r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      await mouse(target.x,target.y,'click');
      assert(await evaluate(searching ? `document.activeElement===document.querySelector('.space-group-search input')` : 'window.searched===true'), 'Search receives real mouse clicks');
      assert(await evaluate('document.activeElement===document.querySelector(".space-group-search input")'), 'Clicking search text focuses its input');
      await window.webContents.insertText('test');
      assert(await evaluate('document.querySelector(".space-group-search input").value.includes("test")'), 'Search accepts typed text after a native click');
      await new Promise(resolve=>setTimeout(resolve,150));
      if (!searching) {
      await evaluate(`document.querySelector('.space-group-search button:last-child').click();undefined`);
      await evaluate(`document.querySelector('.space-group-search button:last-child')?.click();undefined`);
      await new Promise(resolve=>setTimeout(resolve,80));
      const menu=await evaluate(`(()=>{const r=document.querySelector('.space-title-menu').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      await mouse(menu.x,menu.y,'click');
      assert(await evaluate('window.options===true'),'Options receives real mouse clicks: '+JSON.stringify({width,name,searching,menu,position}));
      }
      assert.deepEqual(window.getPosition(),position,'Clicking controls must not move the window');
      const row=await evaluate("(()=>{const r=document.querySelector('.sidebar-apps .chrome-icon-button').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()");
      await mouse(row.x,row.y,'click');
      assert(await evaluate('window.rowClicked===true'), 'Sidebar controls remain clickable within the excluded viewport');
    }
    await evaluate(`window.fixtureSetGroupDrop(true);undefined`);
    await new Promise(resolve=>setTimeout(resolve,40));
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.space-heading-drag-handle')).webkitAppRegion`),'no-drag','Group drag/drop keeps its DOM event target');
  }
  console.log('PASS twenty-four nested Favorites space-header layouts: reserved drag area, short/long names, active search, clickable controls and group drop targets.');
}
app.whenReady().then(async () => {
  const nativeMouse = process.argv.includes('--os-mouse');
  const window = new BrowserWindow({ show: nativeMouse, titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 12, y: 11 }, vibrancy: 'sidebar' });
  try {
    for (const width of [520, 1160]) {
      window.setContentSize(width, 700);
      for (const layout of ['tabs', 'address', 'empty']) {
        const content = layout === 'tabs' ? '<div class="pane-tab-strips"><div class="session-tab-strip"><div class="horizontal-tabs"><button style="width:1200px;flex-shrink:0">Tabs</button></div></div></div>' : layout === 'address' ? '<div class="browser-address-header"><div class="address-bar"><input></div></div>' : '<div class="browser-drag-region"></div>';
        await window.loadURL('data:text/html,' + encodeURIComponent(`<style>${css}</style><main class="browser-shell" data-address-placement="${layout === 'address' ? 'header' : 'sidebar'}"><div class="browser-chrome" ${layout === 'address' ? 'data-inline-address' : ''}><div class="sidebar-header-control"><button>Sidebar</button></div>${content}<div class="browser-window-drag-handle" aria-hidden="true"></div><div class="browser-actions"><button>Tools</button></div></div></main>`));
        const result = await window.webContents.executeJavaScript(`(() => {
          const element = document.querySelector('.browser-window-drag-handle');
          const rect = element.getBoundingClientRect();
          return { width:rect.width, height:rect.height, inside:rect.left>=0 && rect.right<=innerWidth && rect.bottom<=innerHeight,
            region:getComputedStyle(element).getPropertyValue('-webkit-app-region'),
            hit:document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)===element,
            controls:getComputedStyle(document.querySelector('.browser-actions')).getPropertyValue('-webkit-app-region') };
        })()`);
        // The single-row tab strip has a 28px tab and 2px clearance on both sides.
        const height = width >= 641 && layout === 'tabs' ? 32 : 36;
        assert.deepStrictEqual(result, { width:layout === 'address' ? 6 : 16, height, inside:true, region:'drag', hit:true, controls:'no-drag' }, `${width}px ${layout}`);
      }
    }
    console.log('PASS six Chromium layouts: visible reserved drag area, no overlapping element, controls remain no-drag.');
    if (!process.argv.includes('--sidebar-scroll-only')) await checkSpaceHeaders(window);
    if (nativeMouse) {
      assert.equal(process.platform, 'darwin', 'Native drag acceptance uses macOS mouse events');
      const source = path.join(temporary, 'mouse.swift');
      const executable = path.join(temporary, 'mouse');
      fs.writeFileSync(source, `import CoreGraphics
import Foundation
if !CGPreflightPostEventAccess() { exit(2) }
let x = Double(CommandLine.arguments[1])!, y = Double(CommandLine.arguments[2])!
let dragging = CommandLine.arguments[3] == "drag"
func post(_ type: CGEventType, _ dx: Double, _ dy: Double) {
  CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: CGPoint(x:x+dx,y:y+dy), mouseButton:.left)?.post(tap:.cghidEventTap)
}
post(.mouseMoved, 0, 0)
Thread.sleep(forTimeInterval:0.08)
post(.leftMouseDown, 0, 0)
Thread.sleep(forTimeInterval:0.08)
if dragging {
  for step in 1...10 {
    post(.leftMouseDragged, Double(step)*4, Double(step)*2)
    Thread.sleep(forTimeInterval:0.02)
  }
}
post(.leftMouseUp, dragging ? 40 : 0, dragging ? 20 : 0)
`);
      execFileSync('/usr/bin/swiftc', [source, '-o', executable]);
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const mouse = async (x, y, mode) => {
        window.focus();
        app.focus({ steal:true });
        await wait(250);
        const bounds = window.getContentBounds();
        await new Promise((resolve, reject) => execFile(executable, [String(bounds.x+x), String(bounds.y+y), mode], error => error ? reject(error) : resolve()));
        await wait(80);
      };
      fs.writeFileSync(path.join(temporary,'fixture.html'), '<link rel="stylesheet" href="fixture.css"><div id="root"></div><script>window.fixtureConfig={width:240,name:"Personal",searching:false}</script><script src="fixture.js"></script>');
      window.setContentSize(700,700);
      await window.loadFile(path.join(temporary,'fixture.html'));
      await wait(150);
      for (const scroll of [0,136,680,0]) {
        await window.webContents.executeJavaScript(`document.querySelector('.sidebar-apps').scrollTop=${scroll};undefined`);
        await wait(100);
        window.setPosition(160,160);
        await mouse(230,26,'drag');
        const position=window.getPosition();
        assert(position[0]>=195&&position[1]>=175, `Top space header must drag after sidebar scroll ${scroll}: ${position}`);
      }
      console.log('PASS native top space-header dragging at four sidebar scroll positions.');
      if (process.argv.includes('--sidebar-scroll-only')) return;
      window.setContentSize(1000, 700);
      await window.loadURL('data:text/html,' + encodeURIComponent(`<style>${css}</style><div data-platform="darwin"><div class="workspace"><aside class="workspace-sidebar"><div class="sidebar-navigation"><div class="navigation-history" hidden></div><div class="space-widget-header-slot"></div></div><div class="favorites-grid"><button>Favorite</button></div></aside><main class="browser-shell"><div class="browser-chrome"><div class="pane-tab-strips"><div class="session-tab-strip"><div class="horizontal-tabs">${Array.from({length:15},(_,index)=>`<div class="horizontal-tab"><button class="horizontal-tab-select" onclick="window.selected=${index}">Tab ${index}</button><button class="horizontal-tab-close" onclick="window.closed=${index}">×</button></div>`).join('')}</div></div></div><div class="browser-window-drag-handle"></div></div></main></div></div>`));
      const evaluate = script => window.webContents.executeJavaScript(script);
      for (const width of [1000, 700]) {
        window.setContentSize(width, 700);
        for (const scroll of [0, 600, 1200, 0]) {
          await evaluate(`document.querySelector('.horizontal-tabs').scrollLeft=${scroll};undefined`);
          await wait(100);
          window.setPosition(160, 160);
          await mouse(180, 18, 'drag');
          const position = window.getPosition();
          assert(position[0] >= 195 && position[1] >= 175, `Left header must move the native window at ${width}px / scroll ${scroll}: ${position}`);
        }
      }
      const target = await evaluate(`(()=>{const strip=document.querySelector('.horizontal-tabs').getBoundingClientRect();const tab=[...document.querySelectorAll('.horizontal-tab-select')].find(element=>{const r=element.getBoundingClientRect();return r.left>=strip.left&&r.right<=strip.right});const r=tab.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,index:[...document.querySelectorAll('.horizontal-tab-select')].indexOf(tab)}})()`);
      const before = window.getPosition();
      await mouse(target.x, target.y, 'click');
      assert.equal(await evaluate('window.selected'), target.index, 'Tab selection still receives native mouse input');
      assert.deepEqual(window.getPosition(), before, 'Clicking tabs must not drag the window');
      console.log('PASS native macOS dragging at both widths and four scroll positions; tab buttons remain clickable.');
      await checkSpaceHeaders(window, mouse);
    }
  } finally { window.destroy(); }
}).then(() => app.quit()).catch(error => { console.error(error); app.exit(1); });
app.on('will-quit', () => fs.rmSync(temporary, { recursive:true, force:true }));
