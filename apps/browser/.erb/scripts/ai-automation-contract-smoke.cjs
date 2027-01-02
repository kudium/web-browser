// Real main-process policy and official MCP clients, synthetic pages/files only.
const {
  app,
  BrowserWindow,
  WebContentsView,
  dialog,
  session,
} = require('electron');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const {
  StreamableHTTPClientTransport,
} = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  net = require('net'),
  assert = require('assert');
const root = fs.mkdtempSync(
  path.join(os.tmpdir(), 'kudium-permission-policy-'),
);
app.setPath('userData', root);
const build = require('esbuild').build({
  entryPoints: ['src/main/ai.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron'],
  outfile: path.join(root, 'ai.cjs'),
  plugins: [
    {
      name: 'review-response',
      setup(build) {
        build.onLoad({ filter: /\/dialogs\.ts$/ }, () => ({
          contents:
            "export async function showBrowserDialog(host,options){return require('electron').dialog.showMessageBox(host,options);} export function websitePermissionDialog(){throw new Error('Unexpected website permission');}",
          loader: 'ts',
        }));
      },
    },
  ],
});
fs.writeFileSync(
  path.join(root, 'preload.cjs'),
  `const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('test',{settings:p=>ipcRenderer.invoke('ai-settings',p),mcp:(a,p)=>ipcRenderer.invoke('ai-mcp',a,p),permissions:m=>ipcRenderer.invoke('ai-permissions',m),sessions:()=>ipcRenderer.invoke('ai-external-sessions')});`,
);
let host, view, dispose;
const clients = [];
(async () => {
  await build;
  await app.whenReady();
  const socket = net.createServer();
  await new Promise((resolve) => socket.listen(0, '127.0.0.1', resolve));
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const limitedToken = 'f'.repeat(64);
  fs.writeFileSync(
    path.join(root, 'mcp-settings.json'),
    JSON.stringify({
      enabled: true,
      port,
      privateDataDisclosed: true,
      clients: [
        {
          id: 'limited',
          name: 'Limited Muse',
          token: limitedToken,
          ceiling: 'standard',
          createdAt: Date.now(),
        },
      ],
    }),
  );
  await session.defaultSession.protocol.handle(
    'https',
    () =>
      new Response(
        '<title>Permission fixture</title><iframe srcdoc="&lt;div contenteditable=&quot;true&quot; aria-label=&quot;Message&quot;&gt;&lt;p&gt;Draft&lt;/p&gt;&lt;blockquote&gt;Quoted message&lt;/blockquote&gt;&lt;p&gt;Signature&lt;/p&gt;&lt;/div&gt;"></iframe><span id="plain" onclick="this.dataset.clicked=String(Number(this.dataset.clicked||0)+1)">Send Verification Link</span><button onclick="this.dataset.clicked=String(Number(this.dataset.clicked||0)+1)">Continue</button><input type="text" aria-label="Name server 1"><input type="file" aria-label="DNS zone file">',
        { headers: { 'Content-Type': 'text/html' } },
      ),
  );
  const url = 'https://permission.fixture.test/';
  host = new BrowserWindow({
    show: false,
    webPreferences: { preload: path.join(root, 'preload.cjs') },
  });
  await host.loadURL('data:text/html,Permission policy fixture');
  view = new WebContentsView({
    webPreferences: { sandbox: true, contextIsolation: true },
  });
  host.contentView.addChildView(view); view.setBounds({x:0,y:0,width:800,height:600});
  view.webContents.on('console-message', event=>{ if(event.level==='error') console.log('page-console',event.message); });
  await view.webContents.loadURL(url);
  const main = require(path.join(root, 'ai.cjs'));
  await main.initializeLocalStorage();
  const tab = {
    id: 'page',
    name: 'Permission fixture',
    sessionId: 'work',
    sessionName: 'Work',
    sessionSlug: 'work',
    url,
    icon: '',
  };
  dispose = main.registerAI(host, {
    tabs: () => [tab],
    focused: () => tab.id,
    contents: (id) => (id === tab.id ? view.webContents : undefined),
  });
  const reviews = [];
  let holdActionReview = false;
  dialog.showMessageBox = async (_host, options) => {
    reviews.push(options);
    if (holdActionReview && options.message.startsWith('Allow Limited Muse to type')) {
      return new Promise((resolve,reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), {once:true});
      });
    }
    return { response: 1, checkboxChecked: false };
  };
  const evaluate = (code) => host.webContents.executeJavaScript(code);
  await evaluate(`test.settings({endpoint:'https://api.openai.com/v1',model:'synthetic-openai-model',key:'synthetic-openai-key',remember:false})`);
  await evaluate(`test.settings({endpoint:'https://api.anthropic.com/v1',model:'synthetic-claude-model',key:'synthetic-claude-key',remember:false})`);
  await evaluate(`test.settings({endpoint:'http://localhost:11434/v1',model:'synthetic-local-model'})`);
  const switchedBack = await evaluate(`test.settings({endpoint:'https://api.openai.com/v1',model:'synthetic-openai-model'})`);
  assert.equal(switchedBack.hasKey, true, 'Switching back restores the endpoint-scoped credential');
  assert.equal(switchedBack.remembered, false, 'Session-only credentials stay session-only');
  assert(!JSON.stringify(switchedBack).includes('synthetic-openai-key'), 'Renderer metadata never exposes credentials');
  await assert.rejects(evaluate(`test.settings({endpoint:'https://api.deepseek.com',model:'synthetic-model'})`), /API key/, 'Unconfigured providers must never inherit another provider key');
  await evaluate(`test.settings({endpoint:'http://localhost:11434/v1',model:'synthetic-local-model'})`);
  console.log('PASS provider switching: endpoint-scoped credential retention, safe metadata and no cross-provider key reuse');
  await evaluate("test.permissions('full')");
  const configuration = (await evaluate("test.mcp('connection')")).mcpServers
    .kudiumbrowser;
  const connect = async (headers) => {
    const client = new Client({ name: 'Muse', version: '1' });
    clients.push(client);
    await client.connect(
      new StreamableHTTPClientTransport(new URL(configuration.url), {
        requestInit: { headers },
      }),
    );
    return client;
  };
  const full = await connect(configuration.headers);
  const call = async (client, name, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    assert(!result.isError, JSON.stringify(result));
    return JSON.parse(result.content.find((item) => item.type === 'text').text);
  };
  const click = async (client) => {
    const page = await call(client, 'read_page', { tabId: 'page' });
    const control = page.elements.find((item) => item.label === 'Continue');
    assert(control, 'Fixture button is visible');
    return call(client, 'click', {
      tabId: 'page',
      elementId: control.id,
      snapshotId: page.snapshotId,
    });
  };
  await require('./ai-observation-acceptance.cjs')({view, full, call});
  await require('./ai-editor-smoke.cjs')(view, full);
  const frameList = await call(full,'list_frames',{tabId:'page'});
  console.log('frames',JSON.stringify(frameList));
  const child=frameList.find(frame=>frame.url==='about:srcdoc');
  assert(child,'srcdoc frame discovered');
  const script=await call(full,'run_script',{tabId:'page',source:`
    const s=await session(); const p=s.page().frame(${JSON.stringify(child?.id)});
    const snap=await p.snapshot();
    const editor=snap.elements.find(e=>e.label==='Message');
    if(!editor) throw new Error('Missing editor');
    await p.click('@'+editor.id);
    await p.keyboard.press('@'+editor.id,'Home');
    await p.keyboard.type('@'+editor.id,'First paragraph');
    await p.keyboard.press('@'+editor.id,'Enter');
    await p.keyboard.type('@'+editor.id,'Second paragraph');
    await s.finish(); return 'done';
  `});
  assert(script.ok,JSON.stringify(script));
  assert(script.receipts.some(r=>r.frameDocumentId && r.documentId && r.generation),JSON.stringify(script.receipts));
  const html=await view.webContents.executeJavaScript(`document.querySelector('iframe').contentDocument.querySelector('[contenteditable]').innerHTML`);
  console.log('editor',html);
  assert(html.includes('First paragraph')&&html.includes('Second paragraph'));
  assert(html.includes('<blockquote')&&html.includes('Quoted message')&&html.includes('Signature'));
  assert(/<div|<br|<p/.test(html),'Newline structure retained');
  const multiline=await call(full,'run_script',{tabId:'page',source:`const s=await session(); const p=s.page().frame(${JSON.stringify(child.id)}); await p.insert('css=[contenteditable]','\\nThird paragraph\\nFourth paragraph'); await s.finish(); return true;`});
  assert(multiline.ok,JSON.stringify(multiline));
  const editorText=await view.webContents.executeJavaScript(`document.querySelector('iframe').contentDocument.querySelector('[contenteditable]').innerText`);
  assert(/\n+Third paragraph\n+Fourth paragraph/.test(editorText),JSON.stringify(editorText));
  const anotherFull=await connect(configuration.headers);
  await click(anotherFull); // No ownerless five-minute lock after script/finish.
  const failed=await call(full,'run_script',{tabId:'page',source:`const s=await session(); await s.page().snapshot(); throw new Error('Intentional fixture failure');`});
  assert.equal(failed.ok,false); await click(anotherFull);
  const writes=[]; require('electron').clipboard.writeText=text=>writes.push(text);
  const clipboardResult=await call(full,'run_script',{source:`const s=await session(); await s.clipboard.write('Synthetic paste text'); return Object.keys(s);`});
  assert(clipboardResult.ok,JSON.stringify(clipboardResult)); assert.deepEqual(writes,['Synthetic paste text']);
  assert(clipboardResult.value.includes('clipboard'));
  await call(full,'click',{tabId:'page',selector:'text=Send Verification Link'});
  assert.equal(await view.webContents.executeJavaScript(`document.querySelector('#plain').dataset.clicked`),'1');
  const input=await call(full,'type',{tabId:'page',selector:'css=input[type=text]',text:'hello'});
  await call(full,'press_key',{tabId:'page',key:'End'});
  await call(full,'type',{tabId:'page',text:' world',mode:'insert'});
  assert.equal(await view.webContents.executeJavaScript(`document.querySelector('input[type=text]').value`),'hello world');
  const content=Buffer.from('Private document, no public URL');
  const staged=await call(full,'stage_upload',{uploadAction:'start',name:'private.txt'});
  await call(full,'stage_upload',{uploadAction:'append',uploadId:staged.uploadId,offset:0,data:content.toString('base64')});
  await call(full,'stage_upload',{uploadAction:'finish',uploadId:staged.uploadId,size:content.length,sha256:require('crypto').createHash('sha256').update(content).digest('hex')});
  const receipt=await call(full,'upload_files',{tabId:'page',selector:'css=input[type=file]',uploadIds:[staged.uploadId]});
  assert.equal(receipt.effect,'file-selection-verified');
  assert(receipt.submissionVerified===false && receipt.documentId && receipt.generation);
  assert.equal(await view.webContents.executeJavaScript(`document.querySelector('input[type=file]').files[0].text()`),content.toString());
  const activity=await call(full,'read_activity_log',{});
  assert(activity.entries.length,'Own scoped activity is readable');
  assert(!activity.entries.some(e=>e.controllerId),'Internal identities omitted');
  assert.equal(reviews.length,0,'Full mode has no action dialogs');
  const limited=await connect({Authorization: 'Bearer '+limitedToken});
  let approve;
  dialog.showMessageBox=async (_host,options)=>new Promise((resolve,reject)=>{
    approve=()=>resolve({response:1,checkboxChecked:false});
    options.signal?.addEventListener('abort',()=>reject(options.signal.reason),{once:true});
  });
  const started=Date.now();
  const pending=await call(limited,'act',{intent:'Click Continue',steps:[{tool:'click',args:{tabId:'page',selector:'css=button'}}]});
  assert.equal(pending.status,'consent_pending',JSON.stringify(pending));
  assert(Date.now()-started<5000,'Consent returns a receipt promptly');
  const count=await view.webContents.executeJavaScript(`document.querySelector('button').dataset.clicked`);
  approve();
  let complete;
  for(let i=0;i<100;i++) {
    complete=await call(limited,'get_operation',{operationId:pending.operationId});
    if(!complete.pending) break;
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.equal(complete.status,'completed',JSON.stringify(complete));
  const step=complete.result.receipts[0];
  assert(step.ok && step.documentId && step.generation && step.targetSnapshotId);
  assert.equal(step.effect,'unverified');
  assert.equal(step.submissionVerified,false);
  assert.equal(await view.webContents.executeJavaScript(`document.querySelector('button').dataset.clicked`),String(Number(count)+1));
  const cancelled=await call(limited,'type',{tabId:'page',selector:'css=input[type=text]',text:'Must not be typed'});
  assert.equal(cancelled.status,'consent_pending');
  await call(limited,'get_operation',{operationId:cancelled.operationId,cancel:true});
  let cancelledStatus;
  for(let i=0;i<100;i++) {
    cancelledStatus=await call(limited,'get_operation',{operationId:cancelled.operationId});
    if(!cancelledStatus.pending) break;
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.equal(cancelledStatus.status,'cancelled',JSON.stringify(cancelledStatus));
  assert.equal(await view.webContents.executeJavaScript(`document.querySelector('input[type=text]').value`),'hello world');
  console.log('PASS real MCP automation: iframe editing preserves quote/signature/newlines, repeated snapshot keyboard calls, finish releases tab ownership, plain text selectors, focused input, private upload and own activity, consent_pending resumes exactly once.');
  await Promise.all(clients.map((client) => client.close()));
  dispose();
  view.webContents.close();
  host.destroy();
  fs.rmSync(root, { recursive: true, force: true });
  app.exit(0);
})().catch(async (error) => {
  console.error(error);
  await Promise.allSettled(clients.map((client) => client.close()));
  dispose?.();
  view?.webContents.close();
  host?.destroy();
  app.exit(1);
});
