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
  `const {contextBridge,ipcRenderer}=require('electron');ipcRenderer.on('browser-tab-request',(_event,request)=>ipcRenderer.send('wake-fixture',request));contextBridge.exposeInMainWorld('test',{mcp:(a,p)=>ipcRenderer.invoke('ai-mcp',a,p),permissions:m=>ipcRenderer.invoke('ai-permissions',m),sessions:()=>ipcRenderer.invoke('ai-external-sessions')});`,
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
        "<title>Form fixture</title><div><label>Dial code</label><div id=\"dial\" role=\"combobox\" aria-expanded=\"false\" onclick=\"this.setAttribute('aria-expanded','true');setTimeout(()=>document.querySelector('#codes').hidden=false,80)\">Select</div><div id=\"codes\" role=\"listbox\" hidden><div role=\"option\" onclick=\"document.querySelector('#dial').textContent='NG +234';this.parentElement.hidden=true\"><span>NG +234</span></div><div style=\"cursor:pointer\" onclick=\"document.querySelector('#dial').textContent='GH +233';this.parentElement.hidden=true\">GH +233</div></div></div><div><label>Country</label><select id=\"country\" onchange=\"document.querySelector('#phone').value='' \"><option value=\"\">Select</option><option value=\"NG\">Nigeria</option><option value=\"GH\">Ghana</option></select></div><div><label>Phone number</label><input id=\"phone\"></div><div><label>Funding stage</label><select><option>Select</option></select></div><div><label>Business type</label><select><option>Select</option></select></div><div><input type=\"checkbox\" id=\"terms\"><span>I agree to the terms</span></div>",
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
  let sleeping=false,wakeRequests=0;
  require('electron').ipcMain.on('wake-fixture',(_event,request)=>{if(request.action==='select'&&request.id==='page'){sleeping=false;wakeRequests++;}});
  dispose = main.registerAI(host, {
    tabs: () => [tab],
    focused: () => tab.id,
    contents: (id) => (id === tab.id && !sleeping ? view.webContents : undefined),
  });
  const reviews = [];
  let holdActionReview = false;
  dialog.showMessageBox = async (_host, options) => {
    reviews.push(options);
    if (holdActionReview && options.message.startsWith('Allow AI to type')) {
      return new Promise((resolve,reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), {once:true});
      });
    }
    return { response: 1, checkboxChecked: false };
  };
  const evaluate = (code) => host.webContents.executeJavaScript(code);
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
  const initial=await call(full,'read_page',{tabId:'page'});
  assert.deepEqual(initial.elements.filter(e=>e.tag==='SELECT').map(e=>e.label),['Country','Funding stage','Business type']);
  const terms=initial.elements.find(e=>e.role==='checkbox'); assert.equal(terms.label,'I agree to the terms'); assert.equal(terms.checked,false);
  const dial=initial.elements.find(e=>e.label==='Dial code'); assert(dial);
  await call(full,'click',{tabId:'page',selector:'role=combobox[name=Dial code]'});
  const options=await call(full,'wait_until',{tabId:'page',label:'NG +234',timeoutMs:3000});
  assert(options.elements.some(e=>e.label==='NG +234'&&e.role==='option'));
  assert(options.elements.some(e=>e.label==='GH +233'),'Plain pointer-styled option is discoverable');
  await call(full,'click',{tabId:'page',selector:'text=NG +234'});
  assert.equal(await view.webContents.executeJavaScript(`document.querySelector('#dial').textContent`),'NG +234');
  await call(full,'click',{tabId:'page',selector:'role=combobox[name=Dial code]'});
  const shown=await call(full,'wait_until',{tabId:'page',selector:'text=GH +233',timeoutMs:3000});
  const row=shown.elements.find(e=>e.label==='GH +233');
  const point={x:row.bounds.x+row.bounds.width/2,y:row.bounds.y+row.bounds.height/2};
  await call(full,'click_at',{tabId:'page',snapshotId:shown.snapshotId,coordinateSpace:'viewport',...point});
  assert.equal(await view.webContents.executeJavaScript(`document.querySelector('#dial').textContent`),'GH +233');
  const batch=await call(full,'fill_form',{tabId:'page',fields:[{selector:'role=combobox[name=Country]',values:['NG']},{selector:'css=#phone',text:'5551234'},{selector:'css=#terms',checked:true}]});
  assert(batch.ok,JSON.stringify(batch)); assert.equal(batch.verification.length,3); assert(batch.verification.every(e=>e.verified));
  assert.equal(batch.snapshot.elements.find(e=>e.label==='Phone number').value,'5551234');
  assert.equal(batch.snapshot.elements.find(e=>e.role==='checkbox').checked,true);
  const reset=await call(full,'fill_form',{tabId:'page',fields:[{selector:'css=#phone',text:'5559999'},{selector:'css=#country',values:['GH']}]});
  assert.equal(reset.ok,false); assert.equal(reset.verification[0].verified,false); assert.equal(reset.verification[1].verified,true);
  const asleep=await call(full,'read_page',{tabId:'page'}); // establish previous observations first
  sleeping=true;
  const awakened=await call(full,'read_page',{tabId:'page'});
  assert(awakened.elements.length);assert.equal(wakeRequests,1);
  assert.equal(reviews.length,0,'Full form operations add no extra approval');
  console.log('PASS real MCP forms: labelled custom/native selects, role and plain pointer options, event-condition waits, viewport coordinate click, verified batch fill and cascade-reset detection, labelled checkbox state, sleeping-tab wake through select_tab.');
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
