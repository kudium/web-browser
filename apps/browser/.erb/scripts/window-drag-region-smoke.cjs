// Real Chromium layout check for the app's reserved window-drag area.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execFile, execFileSync } = require('child_process');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-window-drag-'));
app.setPath('userData', temporary);
const css = fs.readFileSync('src/renderer/index.css', 'utf8').replace(/^@import[^;]+;/, '');
app.whenReady().then(async () => {
  const nativeMouse = process.argv.includes('--os-mouse');
  const window = new BrowserWindow({ show: nativeMouse, titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 12, y: 13 }, vibrancy: 'sidebar' });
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
        assert.deepStrictEqual(result, { width:layout === 'address' ? 6 : 16, height:36, inside:true, region:'drag', hit:true, controls:'no-drag' }, `${width}px ${layout}`);
      }
    }
    console.log('PASS six Chromium layouts: visible reserved drag area, no overlapping element, controls remain no-drag.');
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
    }
  } finally { window.destroy(); }
}).then(() => app.quit()).catch(error => { console.error(error); app.exit(1); });
app.on('will-quit', () => fs.rmSync(temporary, { recursive:true, force:true }));
