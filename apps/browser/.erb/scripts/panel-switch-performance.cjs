/*
 * How long switching sidebar panels takes in the production app.
 * Run after `npm run build`: node .erb/scripts/panel-switch-performance.cjs [label] [--profile] [--small|--large] [--activity=N]
 * Start it with plain node: it opens its own background windows, so the
 * background-electron.cjs runner is not needed and does not work.
 * Uses a disposable profile, a temporary HOME and Electron's mock keychain, in
 * hidden background windows. Synthetic data only; the numbers describe this
 * fixture, not every profile. Results go to docs/benchmarks/panel-switch.json.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const summary = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    median: +sorted[Math.floor(sorted.length / 2)].toFixed(1),
    p95: +sorted[Math.ceil(sorted.length * 0.95) - 1].toFixed(1),
  };
};

function fixture(count, entries) {
  // Saved icons are inline images, which is what makes a real tab list large.
  // Bytes after a PNG's end are ignored, so padding gives a realistic size.
  const dot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const icon = (index) => `data:image/png;base64,${Buffer.concat([dot, Buffer.alloc(3000, index % 251)]).toString('base64')}`;
  const tabs = Array.from({ length: count }, (_, index) => {
    const group = Math.floor(index / 8);
    return {
      id: `tab-${index}`, name: `Fixture ${index}`, icon: icon(index),
      url: index ? `https://site${index}.example/page` : 'about:blank',
      sessionId: `group-${group}`, sessionName: `Group ${group}`,
      sessionSlug: `group-${group}`, spaceId: 'default', pinned: true, position: index,
    };
  });
  const activity = Array.from({ length: entries }, (_, index) => ({
    id: `activity-${index}`, title: `Fixture update ${index}`, message: 'Something changed on this page.',
    source: 'hook', url: `https://site${index % count}.example/page`, asRead: index > 5,
    createdAt: Date.now() - index * 3600000,
    trigger: { profile: `group-${Math.floor((index % count) / 8)}`, origin: `https://site${index % count}.example`, hookId: 'fixture', hookName: 'Fixture hook' },
  }));
  return { tabs, activity };
}

async function child(config) {
  const { app, BrowserWindow, ipcMain, safeStorage, session } = require('electron');
  app.commandLine.appendSwitch('use-mock-keychain');
  // Never touch the real Keychain: the fixture's data is synthetic, and the
  // mock keychain leaves Electron's asynchronous calls waiting.
  Object.assign(safeStorage, {
    isAsyncEncryptionAvailable: async () => true,
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(value),
    decryptString: (value) => value.toString(),
    encryptStringAsync: async (value) => Buffer.from(value),
    decryptStringAsync: async (value) => ({ result: value.toString(), shouldReEncrypt: false }),
  });
  app.setPath('userData', config.userData);
  let step = 'start';
  const guard = setTimeout(() => { console.error(`Panel benchmark timed out during: ${step}`); app.exit(1); }, 40000);
  const { tabs, activity } = fixture(config.count, config.entries);
  if (config.mode === 'seed') {
    await app.whenReady();
    const win = new BrowserWindow({ show: false });
    await win.loadFile(path.join(config.stage, 'dist/renderer/seed.html'));
    const values = {
      user_apps: JSON.stringify(tabs), user_last_app_id: 'tab-0',
      'kudiumbrowser-active-space': 'default', 'kudiumbrowser-onboarding-complete': 'true',
      'kudium-sidebar-layout': JSON.stringify({ pages: ['assistant'], activePage: 'assistant', layoutMode: 'single' }),
      'kudiumbrowser-spaces': JSON.stringify([{ id: 'default', name: 'Personal', color: 'iris', folders: [], selectedAppId: 'tab-0' }]),
    };
    await win.webContents.executeJavaScript(`for(const [key,value] of Object.entries(${JSON.stringify(values)}))localStorage.setItem(key,value);undefined`);
    session.defaultSession.flushStorageData();
    // Answer the first-launch storage explanation, which nobody can click here.
    const signature = spawnSync('/usr/bin/codesign', ['-dr', '-', process.execPath], { encoding: 'utf8' });
    const identity = signature.status === 0 && signature.stderr.trim() ? signature.stderr.trim() : process.execPath;
    fs.writeFileSync(path.join(config.userData, 'secure-storage-consent.json'), JSON.stringify({ identity }));
    await wait(500);
    clearTimeout(guard);
    app.exit(0);
    return;
  }
  let win;
  app.on('browser-window-created', (_event, created) => { win ||= created; });
  require(path.join(config.stage, 'dist/main/main.js'));
  ipcMain.removeHandler('browser-activity');
  ipcMain.handle('browser-activity', (_event, request) => (request?.action === 'list' ? activity : undefined));
  const run = (code) => win.webContents.executeJavaScript(code);
  const until = async (code, label) => {
    for (let index = 0; index < 300; index += 1) {
      if (win && !win.webContents.isLoadingMainFrame() && (await run(code))) return;
      await wait(25);
    }
    throw new Error(`Timed out: ${label}`);
  };
  step = 'browser window';
  await until(`!!document.querySelector('[aria-label^="Toggle Notes sidebar"]')`, 'browser window');
  step = 'saving notes';
  await run(`[...document.querySelectorAll('button')].find(node=>/^Skip/.test(node.textContent.trim()))?.click();undefined`);
  await run(`(async()=>{for(let index=0;index<${config.notes};index++)await window.electron.passwordManager({action:'save',item:{id:'note-'+index,title:'Fixture note '+index,kind:'note',origin:'',username:'',password:'',fields:[],notes:'Written text '.repeat(20),sensitive:false,allowAI:false}});})()`);
  await wait(1500);
  await run(`(()=>{const parse=JSON.parse;window.panelParses={count:0,ms:0};JSON.parse=function(...args){const start=performance.now();try{return parse.apply(this,args)}finally{panelParses.count++;panelParses.ms+=performance.now()-start}};})()`);
  const buttons = { notes: 'Toggle Notes sidebar', activity: 'Toggle Activity sidebar', panels: 'Toggle sidebar panels', assistant: 'Toggle Chat sidebar' };
  const ready = { notes: '.notes-page', activity: '.activity-page .activity-item', panels: '.sidebar-panels-page,.recent-tabs-panel,.sidebar-panel-header', assistant: '[data-sidebar-page=assistant]' };
  const open = (page) => run(`(async()=>{
    const button=document.querySelector(${JSON.stringify(`[aria-label^="${buttons[page]}"]`)});
    if(!button)throw new Error('No button for ${page}');
    const before={...panelParses},start=performance.now();
    button.click();
    const shown=()=>{const column=document.querySelector('[data-sidebar-page="${page}"]:not([hidden])');return column&&(${JSON.stringify(page)}==='panels'||[...column.querySelectorAll('*'),column].some(node=>node.matches(${JSON.stringify(ready[page])})))};
    while(!shown()&&performance.now()-start<5000)await new Promise(requestAnimationFrame);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const paint=performance.now()-start;
    // The page stays busy until a run of on-time frames: count that too.
    let calm=0,last=performance.now(),settled=last;
    while(calm<6&&last-start<8000){await new Promise(requestAnimationFrame);const now=performance.now();if(now-last>40){calm=0;settled=now}else calm++;last=now}
    return {paint,settled:Math.max(paint,settled-start),shown:!!shown(),parses:panelParses.count-before.count,parseMs:panelParses.ms-before.ms};
  })()`);
  const order = ['notes', 'activity', 'panels', 'assistant'];
  const cold = {};
  for (const page of order) { step = `first ${page}`; cold[page] = await open(page); await wait(400); }
  if (config.profile) {
    const { debugger: devtools } = win.webContents;
    if (!devtools.isAttached()) devtools.attach();
    await devtools.sendCommand('Profiler.enable');
    await devtools.sendCommand('Profiler.start');
  }
  const warm = Object.fromEntries(order.map((page) => [page, []]));
  for (let round = 0; round < config.rounds; round += 1)
    for (const page of order) { step = `switch to ${page}`; warm[page].push(await open(page)); await wait(150); }
  if (config.profile) {
    const { profile } = await win.webContents.debugger.sendCommand('Profiler.stop');
    fs.writeFileSync(config.profile, JSON.stringify(profile));
  }
  const missing = order.filter((page) => ![cold[page], ...warm[page]].every((sample) => sample.shown));
  if (missing.length) throw new Error(`Panels not shown: ${missing}`);
  fs.writeFileSync(config.result, JSON.stringify({ cold, warm }));
  if (config.shot) fs.writeFileSync(config.shot, (await win.webContents.capturePage()).toPNG());
  clearTimeout(guard);
  app.exit(0);
}

function runAll() {
  const { background } = require('./background-electron.cjs');
  const label = process.argv.slice(2).find((value) => !value.startsWith('--')) || 'run';
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-panel-bench-'));
  const stage = path.join(temporary, 'app');
  try {
    fs.cpSync(path.join(root, 'release/app/dist'), path.join(stage, 'dist'), { recursive: true });
    fs.mkdirSync(path.join(stage, '.erb/dll'), { recursive: true });
    fs.copyFileSync(path.join(stage, 'dist/main/preload.js'), path.join(stage, '.erb/dll/preload.js'));
    fs.symlinkSync(path.join(root, 'release/app/node_modules'), path.join(stage, 'node_modules'), 'dir');
    fs.symlinkSync(path.join(root, 'assets'), path.join(stage, 'assets'), 'dir');
    fs.writeFileSync(path.join(stage, 'dist/renderer/seed.html'), '<!doctype html><title>Seed</title>');
    const report = {};
    const option = process.argv.find((value) => value.startsWith('--activity='));
    const entries = option ? Number(option.split('=')[1]) : 400;
    const counts = process.argv.includes('--small') ? [40] : process.argv.includes('--large') ? [320] : [40, 320];
    for (const count of counts) {
      const home = path.join(temporary, `home-${count}`);
      const userData = path.join(home, 'profile');
      fs.mkdirSync(userData, { recursive: true });
      fs.writeFileSync(path.join(userData, 'browser-preferences.json'), JSON.stringify({ setupCompleted: true, writeBrowserInstructions: false, automaticallyDownloadUpdates: false, automaticallyInstallUpdates: false }));
      const config = { stage, userData, count, entries, notes: 150, rounds: 8, result: path.join(home, 'result.json') };
      if (process.argv.includes('--profile') && count === 320) config.profile = path.join(os.tmpdir(), `panel-switch-${label}.cpuprofile`);
      for (const mode of ['seed', 'run']) {
        const env = { ...process.env, NODE_ENV: 'production', HOME: home, KUDIUM_PANEL_BENCH: JSON.stringify({ ...config, mode }) };
        delete env.ELECTRON_RUN_AS_NODE;
        const result = spawnSync(require('electron'), [...background(), __filename], { cwd: root, env, encoding: 'utf8', timeout: 50000, killSignal: 'SIGKILL' });
        if (result.status !== 0) throw new Error(`${mode} exited ${result.status}/${result.signal}\n${(result.stdout + result.stderr).slice(-4000)}`);
      }
      const { cold, warm } = JSON.parse(fs.readFileSync(config.result, 'utf8'));
      report[`${count} tabs`] = Object.fromEntries(Object.entries(warm).map(([page, samples]) => [page, {
        firstOpenMs: +cold[page].settled.toFixed(1),
        paintMs: summary(samples.map((sample) => sample.paint)),
        settledMs: summary(samples.map((sample) => sample.settled)),
        parses: summary(samples.map((sample) => sample.parses)).median,
        parseMs: summary(samples.map((sample) => sample.parseMs)).median,
      }]));
      console.log(`${label}: ${count} tabs`);
      console.table(Object.fromEntries(Object.entries(report[`${count} tabs`]).map(([page, item]) => [page, { first: item.firstOpenMs, paint: item.paintMs.median, paintP95: item.paintMs.p95, settled: item.settledMs.median, parses: item.parses, parseMs: item.parseMs }])));
      if (config.profile) console.log(`Profile: ${config.profile}`);
    }
    const output = path.join(root, 'docs/benchmarks/panel-switch.json');
    const saved = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output, 'utf8')) : {};
    saved[label] = { recordedAt: new Date().toISOString(), cpu: os.cpus()[0].model, fixture: `${counts.join(' and ')} tabs with 4 KB icons, 150 notes, ${entries} activity entries, single-panel layout`, results: report };
    fs.writeFileSync(output, `${JSON.stringify(saved, null, 2)}\n`);
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}

if (process.versions.electron) {
  child(JSON.parse(process.env.KUDIUM_PANEL_BENCH)).catch((error) => { console.error(error); require('electron').app.exit(1); });
} else runAll();
