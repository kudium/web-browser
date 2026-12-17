// Typing and switching in space search with many open tabs, in the real app.
const assert = require('assert/strict');
module.exports = async ({ main, evaluate, url }) => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const run = (code) => evaluate(main, code);
  const until = async (code) => { for (let i = 0; i < 150; i++) { if (await run(code)) return; await wait(40); } throw Error(`Timed out: ${code}`); };
  const COUNT = 600;
  const tabs = Array.from({ length: COUNT }, (_, i) => ({ id: `t${i}`, sessionId: `g${i % 60}`, sessionName: `Group ${i % 60}`, name: `Résumé page ${i} ${i % 3 ? 'report' : 'invoice'}`, url: `${url}/home?tab=${i}`, icon: '', spaceId: 'default', pinned: true, groupDisplay: 'folder', sessionChromeCollapsed: true }));
  await run(`window.electron.browser.preferences('update',{setupCompleted:true,showSpaceSuggestions:false})`);
  await run(`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','t0');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify([{ id: 'default', name: 'Personal', color: 'iris', folders: [] }]))});undefined`);
  main.show(); await main.reload(); await until(`!!document.querySelector('.space-search-trigger')`); await wait(1500);
  await run(`document.querySelector('.space-search-trigger').click();undefined`); await until(`!!document.querySelector('.space-search-mode-switch')`);
  // Time from the event until the main thread has rendered and laid out the result.
  const timed = (action) => run(`(async()=>{const t=performance.now();${action};await new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=r;c.port2.postMessage(0)});document.querySelector('.workspace-sidebar').getBoundingClientRect();return performance.now()-t})()`);
  const type = (text) => timed(`const i=document.querySelector('.space-group-search input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(text)});i.dispatchEvent(new Event('input',{bubbles:true}))`);
  const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const typing = async () => { const out = []; for (let round = 0; round < 6; round++) for (const text of ['r', 're', 'rep', 'repo', 'report', '']) { out.push(await type(text)); await wait(30); } return { median: +median(out).toFixed(1), max: +Math.max(...out).toFixed(1) }; };
  const groups = await typing();
  const open = await timed(`document.querySelector('.space-search-mode-switch button:last-child').click()`);
  await until(`document.querySelector('.space-search-status').textContent==='${COUNT} tabs'`);
  await wait(300);
  const list = await typing();
  await type('resume 599'); await until(`document.querySelectorAll('.space-search-result').length===1`);
  await type(''); await until(`document.querySelector('.space-search-status').textContent==='${COUNT} tabs'`);
  const first = await run(`document.querySelectorAll('.space-search-result').length`);
  assert(first < 200, `Only the first rows are drawn: ${first}`);
  // Scrolling reaches every tab.
  for (let i = 0; i < 60 && await run(`document.querySelectorAll('.space-search-result').length`) < COUNT; i++) { await run(`[...document.querySelectorAll('.space-search-result')].at(-1).scrollIntoView();undefined`); await wait(80); }
  assert.equal(await run(`document.querySelectorAll('.space-search-result').length`), COUNT);
  const result = { tabs: COUNT, groupsTyping: groups, switchToTabs: +open.toFixed(1), tabsTyping: list };
  console.log('SPACE SEARCH PERFORMANCE', JSON.stringify(result));
  assert(list.median < 50 && open < 150, 'Tabs stays responsive');
};
