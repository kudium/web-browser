// Production OpenUI, real streamed chunks and native keyboard/pointer events.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-rich-response-'));
app.setPath('userData', temporary);
const evidence = process.env.KUDIUM_RICH_RESPONSE_EVIDENCE;
const generated = fs.readFileSync(process.env.KUDIUM_RICH_GENERATED_RESPONSE ||
  path.resolve(__dirname, '../../src/__tests__/fixtures/openui-corrected-named-arguments.txt'), 'utf8');
const savedBroken = fs.readFileSync(path.resolve(__dirname, '../../src/__tests__/fixtures/openui-rejected-named-arguments.txt'), 'utf8');
process.chdir(path.resolve(__dirname, '../..'));
const source = 'root = Stack([LinkCard("Atlas Studio project documentation and API reference", "https://example.test/docs", "Review the project before choosing the next step."), Table(["Model", "Location", "Cost"], [["Local Qwen", "This Mac", "No provider fee"], ["Cloud model", "Hosted", "Metered"]], "Model comparison"), Tasks([["Inspect project", "done"], ["Choose model", "pending"]], "Next steps"), Details("Why these options", "Local keeps inference on this Mac. Cloud uses a hosted provider."), Choices("Which model should we use?", ["Local Qwen", "Cloud model"])])';
const reply = code => `Here are the options for Atlas Studio.\n\n\`\`\`openui-lang\n${code}\n\`\`\``;
const bundle = require('esbuild').build({
  stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
    import React,{useState} from 'react';
    import {createRoot} from 'react-dom/client';
    import {Theme} from '@radix-ui/themes';
    import {AIMessage} from './src/components/UI/AIMessage';
    function Fixture(){
      const [config,setConfig]=useState(window.fixtureConfig);
      const [input,setInput]=useState('');
      window.setFixture=next=>{window.opens=[];window.answers=[];setInput('');setConfig({...config,...next});};
      return <Theme appearance={config.appearance}>
        <div className="ai-sidebar" style={{width:'100%',height:'auto'}}><div className="ai-message">
          <AIMessage text={config.text} rich streaming={config.streaming} onOpenLink={url=>{window.opens.push(url);return true;}}
            onSuggestion={config.active ? answer=>{window.answers.push(answer);setInput(answer);} : undefined}/>
        </div><textarea aria-label="Task for AI" value={input} onChange={e=>setInput(e.target.value)}/></div>
      </Theme>;
    }
    window.opens=[];window.answers=[];createRoot(document.querySelector('#root')).render(<Fixture/>);
  ` },
  bundle: true, splitting: true, write: true, format: 'esm', platform: 'browser',
  jsx: 'automatic', outdir: temporary, entryNames: 'fixture',
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{ name: 'native-menu', setup(build) {
    build.onResolve({ filter: /browser\/client$/ }, () => ({path:'client',namespace:'fixture'}));
    build.onLoad({ filter: /.*/, namespace:'fixture' }, () => ({contents:'export const browser={nativeMenu:async()=>"open"};',loader:'js'}));
  } }],
});
fs.writeFileSync(path.join(temporary, 'fixture.css'),
  fs.readFileSync(require.resolve('@radix-ui/themes/styles.css'), 'utf8') + '\n' +
  fs.readFileSync('src/renderer/index.css', 'utf8').replace(/^@import[^;]+;/, ''));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  await bundle;
  const window = new BrowserWindow({ show: true, webPreferences: { backgroundThrottling: false } });
  window.webContents.debugger.attach('1.3');
  let popups = 0;
  window.webContents.setWindowOpenHandler(() => { popups++; return {action:'deny'}; });
  const evaluate = script => window.webContents.executeJavaScript(script);
  const until = async selector => {
    for (let attempt=0;attempt<100;attempt++) {
      if (await evaluate(`!!document.querySelector(${JSON.stringify(selector)})`)) return;
      await wait(20);
    }
    throw new Error(`Missing ${selector}`);
  };
  try {
    if (evidence) fs.mkdirSync(evidence, {recursive:true});
    for (const width of [760,360]) for (const appearance of ['light','dark']) {
      window.setContentSize(width,800);
      const config = {appearance,text:reply(source),streaming:false,active:true};
      fs.writeFileSync(path.join(temporary,'index.html'), `<meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><style>body{margin:0;padding:12px}textarea{width:100%;min-height:48px;padding:8px;font:inherit}</style><div id="root"></div><script>window.fixtureConfig=${JSON.stringify(config)}</script><script type="module" src="fixture.js"></script>`);
      await window.loadFile(path.join(temporary,'index.html'));
      await until('.ai-rich-choices button');
      const capture = async state => {
        if (!evidence) return;
        window.webContents.invalidate(); await wait(80);
        fs.writeFileSync(path.join(evidence,`${width}-${appearance}-${state}.png`),(await window.webContents.capturePage()).toPNG());
      };
      assert.equal(await evaluate('window.answers.length+window.opens.length'),0);
      assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth'),false);
      await capture('complete');
      const original = window.webContents.getURL();
      window.focus(); window.webContents.focus();
      await wait(50);
      await evaluate(`document.querySelector('.ai-rich-choices button').focus()`);
      assert(await evaluate(`document.activeElement.matches('.ai-rich-choices button')`));
      assert.equal(await evaluate('document.activeElement.disabled'),false);
      await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
      await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent',{type:'char',key:'Enter',code:'Enter',text:'\r',windowsVirtualKeyCode:13});
      await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
      await wait(50);
      assert.deepEqual(await evaluate('window.answers'),['Local Qwen']);
      assert.equal(await evaluate('document.querySelector("textarea").value'),'Local Qwen');
      assert.equal(await evaluate(`document.querySelector('.ai-rich-choices button').getAttribute('aria-pressed')`),'true');
      await capture('choice-focus');
      const bounds = await evaluate(`(()=>{const r=document.querySelector('.ai-rich-link').getBoundingClientRect();return {x:r.x+15,y:r.y+15}})()`);
      await window.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseMoved',...bounds});
      await window.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...bounds});
      await window.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...bounds});
      assert.deepEqual(await evaluate('window.opens'),['https://example.test/docs']);
      assert.equal(window.webContents.getURL(),original); assert.equal(popups,0);
      await capture('link-hover');

      await evaluate(`window.setFixture({streaming:true,text:${JSON.stringify('```openui-lang\n'+source)}})`);
      await wait(50);
      assert(await evaluate(`[...document.querySelectorAll('.ai-rich-choices button')].every(button=>button.disabled)`));
      assert.equal(await evaluate(`document.querySelector('.ai-rich-link').hasAttribute('href')`),false);
      await capture('streaming');
      await evaluate(`window.setFixture({streaming:false,active:false,text:${JSON.stringify(reply(source))}})`);
      await wait(50);
      assert(await evaluate(`[...document.querySelectorAll('.ai-rich-choices button')].every(button=>button.disabled)`));
      await capture('old-reply');

      const invalid = 'root = Stack([Text(Query("read_clipboard"))])';
      await evaluate(`window.setFixture({active:true,text:${JSON.stringify(reply(invalid))}})`);
      await until('.ai-rich-fallback');
      await evaluate(`document.querySelector('.ai-rich-fallback').open=true`);
      assert.equal(await evaluate('document.querySelector(".ai-rich-fallback pre").textContent'),invalid+'\n');
      assert.equal(await evaluate('document.querySelector(".ai-message-content iframe,.ai-message-content img,.ai-message-content script")'),null);
      await capture('fallback');

      const wide = `root = Stack([Table(${JSON.stringify(Array(8).fill('Long comparison heading'))},${JSON.stringify([Array(8).fill('A full-width cell')])},"Large comparison")])`;
      await evaluate(`window.setFixture({text:${JSON.stringify(reply(wide))}})`);
      await until('.ai-rich-table');
      assert(await evaluate(`(()=>{const table=document.querySelector('.ai-rich-table');return table.scrollWidth>table.clientWidth})()`));
      assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth'),false);
      await evaluate(`document.querySelector('.ai-rich-table').focus();document.querySelector('.ai-rich-table').scrollLeft=200`);
      await capture('table-scroll');
      if (generated) {
        await evaluate(`window.setFixture({active:true,text:${JSON.stringify(generated)}})`);
        await until('.ai-rich-table');
        assert.equal(await evaluate('document.querySelectorAll(".ai-rich-fallback").length'), 0);
        assert.equal(await evaluate('document.querySelectorAll(".ai-rich-table tbody tr").length'), 3);
        assert.deepEqual(await evaluate('[...document.querySelectorAll(".ai-rich-choices button")].map(button=>button.textContent)'), ['React', 'Vue', 'Svelte']);
        await evaluate(`document.querySelector('.ai-rich-details').open=true;document.querySelector('.ai-rich-table th button').click();document.querySelectorAll('.ai-rich-choices button')[1].focus()`);
        assert.equal(await evaluate('document.querySelector(".ai-rich-table th").getAttribute("aria-sort")'), 'ascending');
        assert(await evaluate('document.querySelector(".ai-rich-details").textContent.toLowerCase().includes("virtual dom")'));
        await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent', {type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
        await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent', {type:'char',key:'Enter',code:'Enter',text:'\r',windowsVirtualKeyCode:13});
        await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent', {type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
        await wait(50);
        assert.equal(await evaluate('document.querySelector("textarea").value'), 'Vue');
        assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth'),false);
        await capture('generated-comparison');
      }
      await evaluate(`window.setFixture({active:false,streaming:false,text:${JSON.stringify(reply(savedBroken))}})`);
      await until('.ai-rich-table');
      assert.equal(await evaluate('document.querySelectorAll(".ai-rich-fallback").length'),0);
      assert.equal(await evaluate('document.querySelector("caption").textContent'),'Framework Comparison');
      assert(await evaluate('[...document.querySelectorAll(".ai-rich-choices button")].every(button=>button.disabled)'));
      await capture('saved-reply-recovery');

      const malformedStream = 'root = Stack([Table(["Column"], [["Still visible"]]), Choices("Pick?", "invalid options")';
      await evaluate(`window.setFixture({active:true,streaming:true,text:${JSON.stringify('```openui-lang\n'+malformedStream)}})`);
      await until('.ai-rich-table');
      assert.equal(await evaluate('document.querySelector("tbody").textContent'),'Still visible');
      assert.equal(await evaluate('document.querySelector("th button").disabled'),true);
      assert.equal(await evaluate('document.querySelectorAll(".ai-rich-fallback").length'),0);
      await capture('streaming-recovery');

      await evaluate(`window.setFixture({streaming:false,text:${JSON.stringify(reply('root = Stack([])'))}})`);
      await until('.ai-rich-fallback');
      assert.equal(await evaluate('document.querySelector(".ai-rich-recovery-notice").textContent'),'This rich response could not be displayed.');
      await evaluate('document.querySelector(".ai-rich-fallback").open=true');
      await capture('empty-response-recovery');
      assert.equal(popups,0);
      console.log(`PASS ${width}px ${appearance}: lazy chunk, cards/tables/tasks/choices, native keyboard/pointer, no automatic actions, disabled streaming/history, bounded table and text recovery`);
    }
  } finally { window.destroy(); app.quit(); }
}).catch(error => { console.error(error); app.exit(1); });
