/* Scenes for home-photography.cjs. Each opens its own state, so order is free. */
const fs = require('fs');
const path = require('path');

const BANNERS = `document.querySelectorAll('#siteNotice a,#siteNotice button,.cn-close,[aria-label="Hide"]').forEach(e=>{if(/close|hide|×/i.test((e.ariaLabel||'')+e.className+e.title+e.textContent))e.click()})`;

module.exports = async (studio) => {
  const { main, production, preferences, evaluate, runtimeDir, REPOSITORY, dialog, execFileSync, wait, until, page, arrange, open, expandOnly, beside, capture, scene, settled, vault, day } = studio;
  const clickText = (text, root = 'document') => evaluate(main, `(()=>{const all=[...${root}.querySelectorAll('button,a,[role=button],[role=option],small,span')].filter(e=>e.textContent.trim().startsWith(${JSON.stringify(text)}));const el=all.at(-1);if(!el)throw Error('No '+${JSON.stringify(text)});(el.closest('button,a,[role=button]')||el).click()})();undefined`);
  const type = (selector, value) => evaluate(main, `(()=>{const el=document.querySelector(${JSON.stringify(selector)});const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement:HTMLInputElement;el.focus();Object.getOwnPropertyDescriptor(proto.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}))})();undefined`);
  const voyage = () => arrange('en.wikivoyage.org/wiki/Kyoto', `${BANNERS};document.querySelector('.wpb-topbanner,#pagebanner,.mw-page-title-main,h1')?.scrollIntoView({block:'start'});scrollBy(0,-24)`);
  const map = () => arrange('google.com/maps', `document.querySelector('button[aria-label="Collapse side panel"]')?.click();document.activeElement?.blur()`);
  const appleStore = () => arrange('apple.com', `document.querySelector('[class*=localeswitcher] button[class*=close],.ac-ls-close,button[aria-label*="Close"]')?.click()`);
  const openNote = async () => {
    await until(`[...document.querySelectorAll('.ai-notes-pane button,.notes-page button')].some(e=>e.textContent.includes('Three days in Kyoto'))`, 'trip note');
    await clickText('Three days in Kyoto');
    await until(`!!document.querySelector('.notes-rich-editor')&&document.body.innerText.includes('Arashiyama')`, 'trip note editor');
    await wait(900);
    await evaluate(main, `document.activeElement.blur();undefined`);
  };

  await scene('trip', async () => {
    await open('wikivoyage');
    await expandOnly(['Kyoto trip']);
    await voyage();
    await capture('home-trip-1', { expected: ['Kyoto trip', 'Wikivoyage'] });
    await beside('maps');
    await map(); await voyage();
    await capture('home-trip-2', { expected: ['Google Maps'] });
  });
  await scene('trip-notes', async () => {
    await open('wikivoyage', { panels: ['notes'], panelWidth: 400 });
    await expandOnly(['Kyoto trip']);
    await beside('maps');
    await openNote();
    await map(); await voyage();
    await capture('home-trip-3', { expected: ['Seats on the Shinkansen'] });
  });
  await scene('chat', async () => {
    await open('wikivoyage', { panels: ['assistant'], panelWidth: 400 });
    await evaluate(main, `window.electron.ai.settings({endpoint:'http://127.0.0.1:4178/v1',model:'gpt-4.1',key:'demo-only',remember:false})`);
    await expandOnly(['Kyoto trip']);
    await beside('maps');
    await map(); await voyage();
    await type('.ai-composer textarea', 'Which of these temples open before 8am, and what order would mean the least walking?');
    await wait(500);
    await capture('home-trip-4', { expected: ['Which of these temples'] });
  });
  await scene('accounts', async () => {
    await open('gmail-home');
    await expandOnly(['Personal accounts', 'Work accounts']);
    await beside('whatsapp-home');
    await capture('home-accounts', { expected: ['Personal accounts', 'Work accounts'] });
  });
  await scene('switcher', async () => {
    await open('linear', { theme: 'dark' });
    for (const id of ['hn', 'figma', 'tailwind', 'nasa', 'stripe', 'apple', 'wikivoyage', 'linear']) {
      main.webContents.send('browser-tab-request', { action: 'select', id });
      await wait(400); await settled(1); await wait(4500);
    }
    main.webContents.send('browser-shortcut', 'tab-switcher-next');
    await until(`!!document.querySelector('.tab-switcher-dialog')`, 'tab switcher');
    await wait(900);
    await capture('home-switcher', { expected: ['Apple'], pages: false });
    main.webContents.send('browser-shortcut', 'tab-switcher-cancel');
  });
  await scene('search', async () => {
    await open('apple');
    await expandOnly(['Design ideas']);
    await appleStore();
    main.webContents.send('browser-shortcut', 'command');
    await until(`!!document.querySelector('[aria-label="Search tabs or enter a website"]')`, 'command bar');
    await type('[aria-label="Search tabs or enter a website"]', 'kyoto');
    await wait(2500);
    await capture('home-search', { expected: ['Kyoto trip'], pages: false });
  });
  const project = path.join(runtimeDir, 'web-browser-hooks');
  const clone = () => {
    if (!fs.existsSync(project)) execFileSync('git', ['clone', '--quiet', '--depth', '20', REPOSITORY, project]);
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [project] });
  };
  await scene('git', async () => {
    clone();
    execFileSync('git', ['reset', '--quiet', '--hard'], { cwd: project });
    const file = path.join(project, 'scripts/validate.mjs');
    const source = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, source
      .replace("const slugs=new Set(),ids=new Set();", "const started=performance.now();\nconst slugs=new Set(),ids=new Set();")
      .replace(/console\.log\(`Validated \$\{catalog\.hooks\.length\} hooks\. Source was compiled, never executed\.`\);/, "const seconds=((performance.now()-started)/1000).toFixed(2);\nconsole.log(`Validated ${catalog.hooks.length} hooks in ${seconds}s. Source was compiled, never executed.`);"));
    execFileSync('git', ['add', 'scripts/validate.mjs'], { cwd: project });
    fs.appendFileSync(path.join(project, 'CONTRIBUTING.md'), '\nThe check prints how long it took, so slow packages are easy to notice.\n');
    await open('tailwind', { theme: 'dark', panels: ['developer'], panelWidth: 860 });
    await evaluate(main, `window.electron.siteDeveloper.project('tailwind','link')`);
    await evaluate(main, `localStorage.setItem('kudiumbrowser-git-diff-mode','unified');undefined`);
    await open('tailwind', { theme: 'dark', panels: ['developer'], panelWidth: 860 });
    await expandOnly(['Browser hooks']);
    await until(`!!document.querySelector('[aria-label="Git changes"]')`, 'git');
    await evaluate(main, `document.querySelector('[aria-label="Git changes"][aria-pressed="false"]')?.click();undefined`);
    await until(`!!document.querySelector('[aria-label="Unstage web-browser-hooks"]')`, 'repository changes');
    // Open the repository and its folder in both lists.
    for (const name of ['web-browser-hooks', 'scripts']) {
      await evaluate(main, `[...document.querySelectorAll('.developer-git-tree [role=treeitem][aria-expanded=false]')].filter(row=>row.textContent.includes('${name}')).forEach(row=>(row.querySelector('.developer-git-tree-label')||row).click());undefined`);
      await wait(500);
    }
    await until(`!!document.querySelector('[aria-label="Unstage validate.mjs"]')`, 'staged file');
    await evaluate(main, `[...document.querySelectorAll('.developer-git-tree-label')].find(el=>el.textContent.includes('validate.mjs')).click();undefined`);
    await until(`!!document.querySelector('.developer-git-diff-code')`, 'diff');
    await type('[aria-label="Commit message"]', 'Report how long hook validation takes');
    await wait(700);
    await capture('home-git', { expected: ['Report how long'] });
  });
  await scene('terminal', async () => {
    clone();
    await open('mdn', { theme: 'dark', panels: ['developer'], panelWidth: 560 });
    await evaluate(main, `window.electron.siteDeveloper.project('mdn','link')`);
    await open('mdn', { theme: 'dark', panels: ['developer'], panelWidth: 560 });
    await expandOnly(['Browser hooks']);
    await until(`!!document.querySelector('[aria-label="Files"]')`, 'project files');
    await evaluate(main, `document.querySelector('[aria-label="Files"]').click();undefined`);
    await wait(900);
    await evaluate(main, `(()=>{const el=document.querySelector('[aria-label="Terminal"]');el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerType:'mouse'}));el.click()})();undefined`);
    await wait(1200);
    const group = JSON.stringify(['code', 'default']);
    const state = await evaluate(main, `window.electron.siteDeveloper.terminal(${JSON.stringify(group)},{action:'open',cols:76,rows:20})`);
    await evaluate(main, `window.electron.siteDeveloper.terminal(${JSON.stringify(group)},{action:'preferences',height:440})`);
    await evaluate(main, `window.electron.siteDeveloper.terminal(${JSON.stringify(group)},{action:'write',tab:${JSON.stringify(state.selected)},data:"export PS1='web-browser-hooks $ '; clear; npm test\\r"})`);
    await wait(4500);
    await capture('home-terminal', { expected: ['Validated'] });
  });
  const tinted = (colors, panel) => ({ version: 1, appearances: [{ target: 'frame', background: { gradient: { angle: 135, colors } } }, ...(panel ? [{ target: 'panels', background: { color: panel } }] : [])], hooks: [], allowPageOverrides: false });
  await scene('appearance', async () => {
    for (const [name, id, theme, colors] of [
      ['aurora', 'linear', 'dark', ['#254b48', '#314965', '#57445b']],
      ['dusk', 'apple', 'dark', ['#40364f', '#644452', '#3e3d5b']],
      ['sand', 'stripe', 'light', ['#dccbb4', '#cdb6a5', '#c7beb4']],
    ]) {
      preferences.updateBrowserPreferences({ workspaceAppearance: tinted(colors) });
      await open(id, { theme });
      await expandOnly(['Design ideas']);
      if (id === 'apple') await appleStore();
      await capture(`home-look-${name}`, { expected: ['Design ideas'] });
    }
    preferences.updateBrowserPreferences({ workspaceAppearance: { version: 1, appearances: [], hooks: [], allowPageOverrides: false } });
  });
  await scene('split', async () => {
    await open('react', { hidden: true });
    await beside('mdn');
    await beside('tailwind');
    await capture('home-three-up', { expected: ['MDN'] });
  });
  await scene('today', async () => {
    for (const [title, group] of [['Reply to the hook review on GitHub', 'group:code'], ['Pick three layouts worth borrowing', 'group:design']]) production.addTodo(title, true, group);
    await open('figma', { panels: ['notes'], panelWidth: 420 });
    await expandOnly(['Design ideas']);
    await capture('home-today', { expected: ['Reply to the hook review'] });
  });
};
