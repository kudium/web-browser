// Run with node .erb/scripts/background-electron.cjs tab-activity-review.cjs [--stress]
// Stress mode compares static, unrestricted and 24 rotating icons. The synthetic
// list has only 11 visible rows. GPU CPU is process CPU, not device utilization.
const { app, BrowserWindow, nativeImage, nativeTheme } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-tab-rings-'));
app.setPath('userData', path.join(root, 'profile'));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const icon = nativeImage
  .createFromPath(path.resolve('assets/app-icon.png'))
  .resize({ width: 64 })
  .toDataURL();
const source = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {Theme} from '@radix-ui/themes';
import '@radix-ui/themes/styles.css';
import './src/renderer/index.css';
import {TabHoverPreview} from './src/components/UI/TabHoverPreview';
import {TabIcon} from './src/components/UI/TabIcon';
import {GroupIcon} from './src/components/UI/GroupIcon';
import {FavoriteTab} from './src/components/UI/FavoriteTab';
import {MinimizedPages} from './src/components/UI/MinimizedPages';
const root=createRoot(document.getElementById('root'));
window.preview=(theme)=>root.render(<Theme appearance={theme} accentColor="teal">
<div className="workspace" style={{padding:12,height:400,background:'var(--color-background)'}}>
<div className="horizontal-tabs" style={{height:36}}><div className="horizontal-tab"><button className="horizontal-tab-select" data-tab-hover-id="0"><TabIcon tab={tabs[0]} activity="ai"/><span className="horizontal-tab-title">Studio</span></button></div></div>
<TabHoverPreview enabled scope="one" tabs={tabs} states={{}} thumbnails={{}} isAllowed={()=>true} aiLabelFor={()=>'AI working: Kudium AI, Atlas'}/>
</div></Theme>);
window.single=activity=>root.render(<TabIcon tab={tabs[0]} activity={activity}/>);
window.grid=(count,selected=0)=>root.render(<Theme appearance="light">
  <nav className="favorites-grid" style={{maxHeight:'none'}}>{Array.from({length:count},(_,i)=>
    <button className={'sidebar-app'+(i===selected?' active':'')} key={i}><TabIcon tab={tabs[i%4]} activity={i%2?'loading':'ai'}/></button>)}</nav>
</Theme>);
const states=['ai','loading','attention',undefined];
const tabs=['Studio','Notes','Calendar','Mail'].map((name,i)=>({
  name,id:String(i),url:'https://example.org',icon:i===0?${JSON.stringify(icon)}:i===2?'kudium-symbol:home':'',customIconEmoji:i===3?'🌿':undefined,
}));
const row=(n,activity)=> <div className="sidebar-group-tab" key={n}><button className="sidebar-group-tab-select"><TabIcon tab={tabs[n%4]} activity={activity}/><span>{tabs[n%4].name}</span></button></div>;
window.render=(theme,count=0,active=0)=>root.render(<Theme appearance={theme} accentColor="teal">
  <main style={{padding:14,background:'var(--color-background)',color:'var(--gray-12)',height:'100vh','--sidebar-muted':'var(--gray-11)','--shell':'var(--gray-3)'}}>
    {count ? <div id="scroll" style={{height:320,overflow:'auto'}}>{Array.from({length:count},(_,n)=>row(n,n<active?(n%2?'loading':'ai'):undefined))}</div> : <>
      <div className="horizontal-tabs" style={{height:36,width:'100%'}}>{tabs.map((tab,i)=><div className={'horizontal-tab '+(i===2?'icon-only':'')} key={tab.id}><button className="horizontal-tab-select"><TabIcon tab={tab} activity={states[i]}/><span className="horizontal-tab-title">{tab.name}</span></button></div>)}</div>
      <div className="sidebar-group-tabs quick-tabs-list">{states.map((state,n)=>row(n,state))}</div>
      <div className="favorites-space-layout" data-layout="icons"><nav className="favorites-grid">{tabs.map((tab,i)=><FavoriteTab key={tab.id} tab={tab} activity={states[i]} hoverPreview={false} selected={false} locked={false}/>)}</nav></div>
      <div className="sidebar-app-row"><button className="sidebar-app"><GroupIcon item={tabs[0]} tabs={[tabs[0]]} sidebarStack activityFor={()=>'ai'}/>Studio</button></div>
      <div style={{padding:'14px 6px'}}><MinimizedPages items={tabs.map((tab,i)=>({tab,title:tab.name,url:tab.url,activity:states[i]}))}/></div>
    </>}
  </main>
</Theme>);
`;
require('esbuild').buildSync({
  stdin: { contents: source, loader: 'tsx', resolveDir: process.cwd() },
  bundle: true,
  platform: 'browser',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  outfile: path.join(root, 'fixture.js'),
});
fs.writeFileSync(
  path.join(root, 'index.html'),
  '<link rel="stylesheet" href="fixture.css"><style>body{margin:0}</style><div id="root"></div><script src="fixture.js"></script>',
);
app
  .whenReady()
  .then(async () => {
    const win = new BrowserWindow({
      width: 700,
      height: 400,
      show: true,
      useContentSize: true,
    });
    const wc = win.webContents;
    wc.on('console-message', (event) => {
      if (event.level === 'error') console.error(event.message);
    });
    await win.loadFile(path.join(root, 'index.html'));
    const run = (js) => wc.executeJavaScript(js);
    const dev = wc.debugger;
    dev.attach('1.3');
    const send = (name, args) => dev.sendCommand(name, args);
    const animations = () =>
      run(
        "document.getAnimations().filter(a=>a.animationName==='tab-ring-turn').length",
      );
    for (const theme of ['light', 'dark'])
      for (const width of [700, 320]) {
        nativeTheme.themeSource = theme;
        win.setContentSize(width, 400);
        await run("render('" + theme + "')");
        await pause(300);
        const point = await run(`(()=>{
      const el=document.querySelector('.sidebar-group-tab-select');
      const r=el.getBoundingClientRect();
      return {x:Math.round(r.left+10),y:Math.round(r.top+6)};
    })()`);
        wc.sendInputEvent({ type: 'mouseMove', ...point });
        wc.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' });
        wc.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' });
        await pause(180);
        fs.writeFileSync(
          path.join(root, theme + '-' + width + '.png'),
          (await wc.capturePage()).toPNG(),
        );
        assert(
          await run(`Array.from(document.querySelectorAll('.tab-activity-ring')).every(el=>{
      const a=el.getBoundingClientRect(),b=el.parentNode.getBoundingClientRect();
      return a.width>0&&Math.abs(a.width-a.height)<1&&Math.abs(a.x+a.width/2-b.x-b.width/2)<1&&Math.abs(a.y+a.height/2-b.y-b.height/2)<1
    })`),
          'All rings stay centered',
        );
        assert(
          await run(
            `[...document.querySelectorAll('.tab-activity-ring')].every(el=>getComputedStyle(el,'::before').backgroundImage!=='none'||el.dataset.activity==='attention')`,
          ),
          'Loading and AI gradients must paint',
        );
        assert.equal(
          await run(
            "document.querySelectorAll('[data-activity=attention][data-moving]').length",
          ),
          0,
        );
      }
    for (const [theme, width] of [
      ['light', 700],
      ['dark', 320],
    ]) {
      win.setContentSize(width, 400);
      nativeTheme.themeSource = theme;
      await run("preview('" + theme + "')");
      await pause(180);
      await run(
        `document.querySelector('[data-tab-hover-id]').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}))`,
      );
      await pause(350);
      assert.equal(
        await run(
          "document.querySelector('.tab-hover-preview-agent')?.textContent",
        ),
        'AI working: Kudium AI, Atlas',
      );
      fs.writeFileSync(
        path.join(root, theme + '-hover.png'),
        (await wc.capturePage()).toPNG(),
      );
    }
    await run("single('loading')");
    await pause(75);
    const opacity = () =>
      run(
        "getComputedStyle(document.querySelector('.tab-activity-ring')).opacity",
      );
    assert.equal(await opacity(), '0');
    await pause(200);
    assert.equal(await opacity(), '1');
    await run("single('ai')");
    await pause(70);
    assert(+(await opacity()) < 1, 'Aurora fades in after loading');
    await pause(220);
    await run('single()');
    await pause(70);
    assert(+(await opacity()) < 1, 'Aurora fades out');
    await pause(230);
    assert.equal(
      await run("document.querySelector('.tab-activity-ring')"),
      null,
    );
    await run("render('dark')");
    await pause(300);
    await send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    await pause(120);
    assert.equal(await animations(), 0);
    await run("single('ai')");
    await pause(100);
    assert.equal(await opacity(), '1');
    await run('single()');
    await pause(100);
    assert.equal(
      await run("document.querySelector('.tab-activity-ring') === null"),
      true,
      'Reduced motion clears finished work',
    );
    await run("single('loading')");
    await pause(65);
    assert.equal(await opacity(), '0');
    await pause(175);
    assert.equal(await opacity(), '1');
    await send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
    });
    await send('Performance.enable');
    const metrics = async () =>
      Object.fromEntries(
        (await send('Performance.getMetrics')).metrics.map((m) => [
          m.name,
          m.value,
        ]),
      );
    for (const active of [0, 100, 0]) {
      await run('render("light",1000,' + active + ')');
      await pause(500);
      const moving = await animations();
      assert(
        active ? moving > 0 && moving <= 11 : moving === 0,
        'Only visible rings animate: ' + moving,
      );
      const start = await metrics();
      await pause(1200);
      const end = await metrics();
      const delta = (key) => end[key] - start[key];
      console.log({
        active,
        moving,
        layouts: delta('LayoutCount'),
        styleRecalculations: delta('RecalcStyleCount'),
        taskMs: Math.round(delta('TaskDuration') * 1000),
        scriptMs: Math.round(delta('ScriptDuration') * 1000),
      });
      assert.equal(delta('LayoutCount'), 0);
      if (active) {
        await run("document.getElementById('scroll').scrollTop=15000");
        await pause(250);
        assert.equal(await animations(), 0);
        await run("document.getElementById('scroll').scrollTop=0");
        await pause(250);
        assert((await animations()) > 0);
        win.hide();
        await pause(200);
        assert.equal(await run('document.hidden'), true);
        assert.equal(
          await run("document.querySelectorAll('[data-moving]').length"),
          0,
        );
        win.show();
        await pause(300);
        assert((await animations()) > 0);
      }
    }
    win.setContentSize(800, 400);
    await run('grid(128)');
    await pause(500);
    assert.equal(await animations(), 24);
    assert.equal(
      await run(
        `[...document.querySelectorAll('.tab-activity-ring')].filter(el=>getComputedStyle(el).opacity==='1').length`,
      ),
      128,
    );
    fs.writeFileSync(
      path.join(root, 'limit.png'),
      (await wc.capturePage()).toPNG(),
    );
    await run("document.querySelector('.sidebar-app').style.display='none'");
    await pause(75);
    assert.equal(
      await run(
        "getComputedStyle(document.querySelector('.sidebar-app:nth-child(25) .tab-activity-ring')).opacity",
      ),
      '1',
      'Promotion must not replay the entrance fade',
    );
    await pause(275);
    assert.equal(await animations(), 24);
    assert(
      await run(
        "document.querySelector('.sidebar-app:nth-child(25) [data-moving]')!==null",
      ),
    );
    if (process.argv.includes('--stress')) {
      win.setContentSize(800, 400);
      const gpu = () =>
        app.getAppMetrics().find((m) => m.type === 'GPU')?.cpu.percentCPUUsage;
      await run(
        `const style=document.createElement('style');style.textContent='.full .tab-activity-ring[data-visible][data-activity=ai]::before {animation:tab-ring-turn 3s linear infinite} .full .tab-activity-ring[data-visible][data-activity=loading]::before {animation:tab-ring-turn 1.05s linear 150ms infinite} .still .tab-activity-ring::before {animation:none!important}';document.head.append(style)`,
      );
      for (const mode of ['dense', 'switch', 'restore', 'scroll']) {
        for (const motion of [
          'static',
          'full',
          'capped',
          'capped',
          'full',
          'static',
        ]) {
          await run(
            `document.body.classList.toggle('still','${motion}'==='static');document.body.classList.toggle('full','${motion}'==='full');single()`,
          );
          await pause(180);
          const before = await metrics();
          const mount = await run(`new Promise(resolve=>{
            const t=performance.now();
            ${mode === 'dense' ? 'grid(128)' : mode === 'switch' ? 'grid(32)' : "render('light',1000,1000)"};
            requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(Math.round(performance.now()-t))));
          })`);
          await pause(450);
          const moving = await animations();
          if (mode === 'dense' || mode === 'switch')
            assert.equal(
              moving,
              motion === 'static'
                ? 0
                : motion === 'capped'
                  ? 24
                  : mode === 'dense'
                    ? 128
                    : 32,
            );
          const mounted = await metrics();
          gpu();
          await pause(700);
          const steady = await metrics();
          const steadyGPU = gpu();
          const frames = await run(`new Promise(resolve=>{
            let last,start,step=0;
            const gaps=[];
            const list=document.getElementById('scroll');
            function tick(now){
              start??=now;
              if(last)gaps.push(now-last);
              last=now;
              if('${mode}'==='scroll')list.scrollTop+=35;
              if('${mode}'==='switch' && step++%5===0)grid(32,step%32);
              if(now-start<1400)return requestAnimationFrame(tick);
              gaps.sort((a,b)=>a-b);
              resolve({p95:Math.round(gaps[Math.floor(gaps.length*.95)]),over25:gaps.filter(n=>n>25).length});
            }
            requestAnimationFrame(tick);
          })`);
          const gpuCPU = gpu();
          const end = await metrics();
          console.log(
            JSON.stringify({
              mode,
              motion,
              moving,
              mount,
              mountTask: Math.round(
                (mounted.TaskDuration - before.TaskDuration) * 1000,
              ),
              ...frames,
              gpuCPU,
              steadyGPU,
              steadyTask: Math.round(
                (steady.TaskDuration - mounted.TaskDuration) * 1000,
              ),
              task: Math.round((end.TaskDuration - steady.TaskDuration) * 1000),
            }),
          );
        }
      }
    }
    dev.detach();
    win.destroy();
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
console.log(root);
