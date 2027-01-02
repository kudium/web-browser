// Real Electron + official MCP client. No AI provider credentials or requests.
const { app, BrowserWindow, WebContentsView, ipcMain, dialog } = require('electron');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudiumbrowser-mcp-smoke-'));
app.setPath('userData', root);
// Pin the fixture's initial state rather than relying on production defaults.
fs.writeFileSync(path.join(root, 'mcp-settings.json'), JSON.stringify({enabled:false, privateDataDisclosed:false}));
if(process.argv.includes('--oop-frames')) app.commandLine.appendSwitch('site-per-process');
// Reproduce the pre-adaptive algorithm in a disposable module, not product files.
let drawingBuildInput={entryPoints:['src/main/ai.ts']};
if(process.env.KUDIUMBROWSER_DRAWING_INTERPOLATION==='baseline') {
  const filename=path.resolve('src/browser/aiDrawing.ts');
  const source=fs.readFileSync(filename,'utf8');const ts=require('typescript');
  const ast=ts.createSourceFile(filename,source,ts.ScriptTarget.Latest,true);
  const fn=ast.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='interpolateAIPath');
  assert(fn,'Drawing baseline function must exist');
  const baseline=`export function interpolateAIPath(path: AIPoint[]): AIPoint[] {
    const steps=Math.min(12,Math.floor(1024/(path.length-1)));
    return path.slice(1).flatMap((end,index)=>{
      const start=path[index];return Array.from({length:steps},(_,step)=>{
        if(step===steps-1)return {...end};const fraction=(step+1)/steps;
        return {x:start.x+(end.x-start.x)*fraction,y:start.y+(end.y-start.y)*fraction};
      });
    });
  }`;
  const baselineFile=path.join(root,'aiDrawing-baseline.ts');
  fs.writeFileSync(baselineFile,source.slice(0,fn.getStart(ast))+baseline+source.slice(fn.getEnd()));
  const mainSource=fs.readFileSync('src/main/ai.ts','utf8');
  const importPath="from '../browser/aiDrawing'";assert(mainSource.includes(importPath));
  drawingBuildInput={stdin:{contents:mainSource.replace(importPath,'from '+JSON.stringify(baselineFile)),resolveDir:path.resolve('src/main'),sourcefile:'ai.ts',loader:'ts'}};
}
// Benchmark only: reproduce repeated owner setup with the same live safety checks.
if(process.env.KUDIUMBROWSER_FRAME_POINTER_VARIANT==='uncached') {
  let source=fs.readFileSync('src/main/aiFrames.ts','utf8');
  const lookup='let cached = owners.get(current.id);';
  const focus='if (!focused) {';
  const release='          check();\n          if (result.exceptionDetails)';
  assert(source.includes(lookup)&&source.includes(focus)&&source.includes(release),'Frame baseline patch must match current source');
  source=source.replace(lookup,'let cached: ReturnType<typeof owners.get>;').replace(focus,'if (true) {').replace(release,`          await send('Runtime.releaseObject', { objectId: owner.objectId }, owner.sessionId);
          const released=references.indexOf(owner);if(released>=0)references.splice(released,1);
          check();
          if (result.exceptionDetails)`);
  source=source.replace("from './aiProtocol'",'from '+JSON.stringify(path.resolve('src/main/aiProtocol')));
  const baselineFile=path.join(root,'aiFrames-uncached.ts');fs.writeFileSync(baselineFile,source);
  const mainSource=drawingBuildInput.stdin?.contents||fs.readFileSync('src/main/ai.ts','utf8');
  const importPath="from './aiFrames'";assert(mainSource.includes(importPath));
  drawingBuildInput={stdin:{contents:mainSource.replace(importPath,'from '+JSON.stringify(baselineFile)),resolveDir:path.resolve('src/main'),sourcefile:'ai.ts',loader:'ts'}};
}
// Include the shared Developer host used by upload and project authority checks.
const fixtureMain = drawingBuildInput.stdin?.contents || fs.readFileSync('src/main/ai.ts','utf8');
drawingBuildInput = {stdin:{contents:fixtureMain + `\nexport {registerSiteDeveloperLibrary} from './siteDeveloperLibrary';`,resolveDir:path.resolve('src/main'),sourcefile:'ai.ts',loader:'ts'}};
require('esbuild').buildSync({...drawingBuildInput,bundle:true,minify:true,platform:'node',external:['electron','./downloads'],outfile:path.join(root,'ai.cjs')});
fs.writeFileSync(path.join(root,'preload.cjs'), `const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('test',{mcp:(a,p)=>ipcRenderer.invoke('ai-mcp',a,p),settings:()=>ipcRenderer.invoke('ai-settings'),stop:()=>ipcRenderer.invoke('ai-stop'),takeOver:()=>ipcRenderer.invoke('ai-takeover'),resume:()=>ipcRenderer.invoke('ai-resume-external')});ipcRenderer.on('browser-tab-request',(_,r)=>ipcRenderer.send('test-tab',r));`);
const sleep = (ms) => new Promise(resolve => setTimeout(resolve,ms));
const content = (result) => JSON.parse(result.content.find(item=>item.type==='text').text);
let site;
let stalledNavigationResponse;
let stalledNavigationStarted=false;
let stallReload=false;
let reloadResponse;
let reloadStarted=false;
let slowDownloadResponse;
let waitDownloadResponse;
let waitDownloadRequests=0;
let frameSite;
let dispose;
let host;
const views = new Map();
(async () => {
  await app.whenReady();
  site=http.createServer((_req,res)=>{if(_req.url==='/ai-wait-download'){waitDownloadRequests+=1;waitDownloadResponse=res;res.setHeader('Content-Disposition','attachment; filename=wait-artifact.bin');res.setHeader('Content-Length','4096');res.write(Buffer.alloc(1024,7));return;}if(_req.url==='/ai-slow-download'){slowDownloadResponse=res;res.setHeader('Content-Disposition','attachment; filename=slow-artifact.bin');res.setHeader('Content-Length','1000000');res.write(Buffer.alloc(4096));return;}if(_req.url==='/ai-download-delayed'){setTimeout(()=>{res.setHeader('Content-Disposition','attachment; filename=delayed.txt');res.end('Delayed agent artifact');},400);return;}if(_req.url==='/ai-download'){res.setHeader('Content-Disposition','attachment; filename=agent-download.txt');res.end('Downloaded agent artifact');return;}if(_req.url==='/ai-reload'&&stallReload){reloadStarted=true;reloadResponse=res;return;}if(_req.url==='/ai-redirect'){res.writeHead(302,{Location:'/recovered'});res.end();return;}if(_req.url==='/ai-stalled-navigation'){stalledNavigationResponse=res;stalledNavigationStarted=true;return;}res.setHeader('Content-Type','text/html');res.end(`<input aria-label="Name"><button onclick="document.querySelector('p').textContent='Done '+document.querySelector('input').value">Apply</button><input type="password"><p>Ready</p>`);});
  await new Promise(resolve=>site.listen(0,'127.0.0.1',resolve));
  const url=`http://127.0.0.1:${site.address().port}/`;
  const reserve=net.createServer();await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));const port=reserve.address().port;await new Promise(resolve=>reserve.close(resolve));
  host=new BrowserWindow({show:true,webPreferences:{preload:path.join(root,'preload.cjs'),contextIsolation:true}});
  const tabs=[{id:'first',name:'Local page',url,icon:'',sessionId:'mcp-test'}];let focused='first';
  const first=new WebContentsView({webPreferences:{partition:'persist:mcp-test'}});views.set('first',first);host.contentView.addChildView(first);first.setBounds({x:0,y:0,width:600,height:400});await first.webContents.loadURL(url);
  fs.writeFileSync(path.join(root,'preferences.js'),`exports.getBrowserPreferences=()=>({askDownloadLocation:process.argv.includes('--ai-downloads-only'),downloadDirectory:${JSON.stringify(root)}});`);
  require('esbuild').buildSync({entryPoints:['src/main/downloads.ts'],bundle:true,platform:'node',external:['electron','./preferences'],outfile:path.join(root,'downloads.js')});
  const downloadManager=require(path.join(root,'downloads.js'));downloadManager.bindDownloadSource(first.webContents,'["mcp-test","first"]');downloadManager.trackDownloads(first.webContents.session);
  await require(path.join(root,'ai.cjs')).initializeLocalStorage();
  let fileProject;
  if(process.argv.includes('--file-project-only')) {
    fileProject=process.env.KUDIUM_TEST_PROJECT || path.join(root,'project');
    if(!process.env.KUDIUM_TEST_PROJECT) {
      fs.mkdirSync(path.join(fileProject,'src'),{recursive:true});
      fs.writeFileSync(path.join(fileProject,'src/example.ts'),'export const example = 1;\n');
      fs.writeFileSync(path.join(fileProject,'.env'),'SECRET=fictional');
      fs.symlinkSync(path.join(root,'preload.cjs'),path.join(fileProject,'escape.txt'));
      fs.writeFileSync(path.join(fileProject,'package.json'),JSON.stringify({name:'fixture',scripts:{lint:'node lint.cjs',build:'node lint.cjs',dev:'node dev.cjs','test:slow':'node slow.cjs',deploy:'node lint.cjs'}}));
      fs.writeFileSync(path.join(fileProject,'lint.cjs'),'console.log("verified stdout");console.error("verified stderr");');
      fs.writeFileSync(path.join(fileProject,'slow.cjs'),'setInterval(()=>{},1000)');
      fs.writeFileSync(path.join(fileProject,'dev.cjs'),'const http=require("http");const s=http.createServer((q,r)=>r.end("<title>Project preview</title><h1>Working preview</h1>"));s.listen(0,"127.0.0.1",()=>console.log("http://127.0.0.1:"+s.address().port));');
    }
    fs.writeFileSync(path.join(root,'developer-projects.json'),JSON.stringify({'["mcp-test","default"]':fileProject}));
  }
  const releaseDeveloper=require(path.join(root,'ai.cjs')).registerSiteDeveloperLibrary(host,()=>tabs,id=>views.get(id)?.webContents);
  const releaseAI=require(path.join(root,'ai.cjs')).registerAI(host,{tabs:()=>tabs,focused:()=>focused,contents:id=>views.get(id)?.webContents,downloads:downloadManager.getDownloadsForContents,downloadAction:downloadManager.controlTabDownload,...((fileProject||process.argv.includes('--tab-references-only'))?{createTab:async(item,signal)=>{signal.throwIfAborted();tabs.push(item);focused=item.id;const view=new WebContentsView({webPreferences:{partition:'persist:mcp-test'}});views.set(item.id,view);host.contentView.removeChildView(first);host.contentView.addChildView(view);view.setBounds({x:0,y:0,width:600,height:400});if(!process.argv.includes('--tab-references-only'))await view.webContents.loadURL(item.url);signal.throwIfAborted();return view.webContents;}}:{})});
  dispose=()=>{releaseAI();releaseDeveloper();};
  ipcMain.on('test-tab',async(_,request)=>{
    if(request.action==='create') { tabs.push(request.app);focused=request.app.id;const view=new WebContentsView({webPreferences:{partition:'persist:mcp-test'}});views.set(focused,view);await view.webContents.loadURL(request.app.url); }
    if(request.action==='select') focused=request.id;
    if(request.action==='close') { const tab=tabs.find(item=>item.id===request.id);if(tab)tab.archived=true;views.get(request.id)?.webContents.close();views.delete(request.id); }
  });
  await host.loadURL('data:text/html,MCP');
  const evaluate=code=>host.webContents.executeJavaScript(code);
  assert(!(await evaluate(`test.settings()`)).hasKey);
  assert(!(await evaluate(`test.mcp('status')`)).enabled);
  const status=await evaluate(`test.mcp('update',{enabled:true,port:${port}})`);assert(status.running);
  const config=await evaluate(`test.mcp('connection')`);const connection=config.mcpServers.kudiumbrowser;
  assert.equal((await fetch(connection.url,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,401);
  assert.equal((await fetch(connection.url,{method:'POST',headers:{...connection.headers,'Content-Type':'application/json',Origin:'https://example.com'},body:'{}'})).status,403);
  const forgedHost = await new Promise(resolve => { const req=http.request(connection.url,{method:'POST',headers:{...connection.headers,'Content-Type':'application/json',Host:`localhost:${port}`}},res=>{res.resume();resolve(res.statusCode);});req.end('{}'); });
  assert.equal(forgedHost,403);
  assert.equal((await fetch(connection.url,{method:'POST',headers:{...connection.headers,'Content-Type':'application/json'},body:'x'.repeat(1024*1024+1)})).status,413);
  const client=new Client({name:'kudiumbrowser-test',version:'1'},{capabilities:{}});
  await client.connect(new StreamableHTTPClientTransport(new URL(connection.url),{requestInit:{headers:connection.headers}}));
  // Approval assertions explicitly exercise Ask first, independent of the user-facing default.
  await ipcMain._invokeHandlers.get('ai-permissions')({sender:host.webContents,senderFrame:host.webContents.mainFrame},'ask');
  const listed=await client.listTools();for(const name of ['list_tabs','read_page','click','type','screenshot','wait_until'])assert(listed.tools.some(tool=>tool.name===name),'MCP exposes '+name);assert.equal(new Set(listed.tools.map(tool=>tool.name)).size,listed.tools.length,'MCP tool names are unique');
  assert.deepEqual(listed.tools.find(tool=>tool.name==='read_page').inputSchema.properties.format.enum,['compact','detailed']);
  assert.deepEqual(listed.tools.find(tool=>tool.name==='wait_until').inputSchema.properties.format.enum,['compact','detailed']);
  assert.equal(listed.tools.find(tool=>tool.name==='drag_at').inputSchema.properties.path.maxItems,128);
  const guide=await client.readResource({uri:'kudiumbrowser://guide'});assert(guide.contents[0].text.includes('untrusted'));
  assert.equal(content(await client.callTool({name:'list_tabs',arguments:{}})).length,1);
  if (process.argv.includes('--config-only')) {
    const call = async (name, args) => {
      const response = await client.callTool({name, arguments:args});
      assert(!response.isError, response.content[0].text);
      return content(response);
    };
    const reviewed = async (name, args) => {
      const result = call(name, {...args, reason:'Test the temporary profile'});
      const modal = await waitForReview();
      assert(await modal.webContents.executeJavaScript(`document.body.innerText.includes('Change browser preferences?')`));
      await modal.webContents.executeJavaScript(`document.querySelector('button[data-response="1"]').click()`);
      return result;
    };
    async function waitForReview() {
      for (let i = 0; i < 100; i++) {
        const modal = host.getChildWindows().find(win => !win.isDestroyed());
        if (modal && await modal.webContents.executeJavaScript(`!!document.querySelector('button[data-response="1"]')`)) return modal;
        await sleep(40);
      }
      throw Error('Expected native settings review');
    }
    const schema = await call('get_config_schema', {category:'search'});
    assert(schema.settings.searchEngines);
    const initial = await call('get_config', {category:'search'});
    const patch = {searchEngine:'google'};
    const preview = await call('update_config', {patch, preview:true});
    assert.equal(preview.before.searchEngine, initial.config.searchEngine);
    assert.equal(host.getChildWindows().length, 0);
    const change = await reviewed('update_config', {patch, expectedHash:preview.hash});
    assert.equal((await call('get_config', {keys:['searchEngine']})).config.searchEngine, 'google');
    const history = await call('get_config_history', {category:'search'});
    assert.equal(history.entries[0].id, change.undoId);
    await reviewed('update_config', {undoId:change.undoId});
    assert.equal((await call('get_config', {category:'search'})).config.searchEngine, initial.config.searchEngine);
    assert.deepEqual((await call('reset_config', {category:'search', preview:true})).keys, []);
    await client.close();dispose();views.forEach(view=>view.webContents.close());host.destroy();site.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});
    console.log('PASS: MCP configuration discovery, preview, native review, persistence, history, undo and reset preview.');
    app.exit(0);return;
  }
  if(process.argv.includes('--file-project-only')) {
    await require('./ai-file-project-acceptance.cjs')({client,host,first,root,project:fileProject,actual:!!process.env.KUDIUM_TEST_PROJECT,views,content});
    await client.close();dispose();views.forEach(view=>view.webContents.close());host.destroy();site.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});app.exit(0);return;
  }
  if(process.argv.includes('--upload-control-only')) {
    await require('./ai-upload-control-acceptance.cjs')({client,host,tabs,views,first,url,connection,content});
    await client.close();dispose();views.forEach(view=>view.webContents.close());host.destroy();site.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});app.exit(0);return;
  }
  if(process.argv.includes('--evaluate-only')) {
    await require('./ai-evaluate-acceptance.cjs')({client,host,tabs,first,url,root,content});
    await client.close();dispose();views.forEach(view=>view.webContents.close());host.destroy();site.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});app.exit(0);return;
  }
  if(process.argv.includes('--tab-references-only')) {
    const link = content(await client.callTool({name:'list_tabs',arguments:{}}))[0].deepLink;
    assert.equal(link,'kudium://tab/first?group=mcp-test&space=default');
    const resolved = content(await client.callTool({name:'resolve_reference',arguments:{reference:link}}));
    assert.equal(resolved.tabId,'first');
    const groups = content(await client.callTool({name:'list_groups',arguments:{}})).groups;
    assert.equal(groups[0].deepLink,'kudium://group/mcp-test?space=default');
    assert(guide.contents[0].text.includes('kudium://tab/'));
    await client.callTool({name:'set_scope',arguments:{groupId:resolved.groupId}});
    tabs.push({id:'foreign',name:'Foreign',url,icon:'',sessionId:'foreign'});
    assert((await client.callTool({name:'resolve_reference',arguments:{reference:'kudium://tab/foreign?group=foreign&space=default'}})).isError);
    assert((await client.callTool({name:'resolve_reference',arguments:{reference:link+'&run=delete'}})).isError);
    const recoveryLink=new URL('kudium://tab/closed?group=mcp-test&space=default');
    const fallback=url+'restored?source=copy&value=two#section';recoveryLink.searchParams.set('fallback',fallback);
    const count=tabs.length;
    const recover=content(await client.callTool({name:'resolve_reference',arguments:{reference:recoveryLink.href}}));
    assert.equal(recover.unavailable,true);assert.equal(recover.tabId,undefined);assert.equal(recover.fallbackURL,fallback);
    assert.deepEqual(recover.recovery,{tool:'new_tab',arguments:{tabId:'first',url:fallback}});
    assert.equal(tabs.length,count,'Resolving a missing tab never creates one');
    await ipcMain._invokeHandlers.get('ai-permissions')({sender:host.webContents,senderFrame:host.webContents.mainFrame},'full');
    const restoredResult=await client.callTool({name:'new_tab',arguments:recover.recovery.arguments});assert(!restoredResult.isError,JSON.stringify(restoredResult));
    const restored=content(restoredResult);assert.equal(restored.loaded,true);
    assert.equal(tabs.find(tab=>tab.id===restored.tabId).sessionId,'mcp-test');assert.notEqual(restored.tabId,'closed');
    assert.equal(views.get(restored.tabId).webContents.getURL(),fallback);
    const foreignLink=new URL(recoveryLink);foreignLink.searchParams.set('group','foreign');
    assert((await client.callTool({name:'resolve_reference',arguments:{reference:foreignLink.href}})).isError);
    tabs[0].sessionId='moved';
    assert((await client.callTool({name:'resolve_reference',arguments:{reference:link}})).isError);
    await client.close();dispose();views.forEach(view=>view.webContents.close());host.destroy();site.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});
    console.log('PASS: real MCP tab/group links, closed-tab fallback resolution without creation, explicit recovery in the original group, scoped/moved/executable rejection and guide discovery; no model calls.');app.exit(0);return;
  }

  if(process.argv.includes('--internal-chats-only')) {
    await require('./ai-internal-concurrent-acceptance.cjs')({host,tabs,views,url,sleep});
    await client.close();dispose();views.forEach(view=>view.webContents.close());host.destroy();site.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});app.exit(0);return;
  }
  if(process.argv.includes('--upload-permissions-only')) {
    await ipcMain._invokeHandlers.get('ai-permissions')({sender:host.webContents,senderFrame:host.webContents.mainFrame},'standard');
    const file=path.join(root,'upload-fixture.txt');fs.writeFileSync(file,'Disposable upload');
    await first.webContents.executeJavaScript(`document.body.innerHTML='<input type="file" aria-label="Attach fixture">';undefined`);
    const target=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Attach fixture'}}));
    const args={tabId:'first',elementId:target.elementId,snapshotId:target.snapshotId,paths:[file]};
    let approvals=0;
    dialog.showMessageBox=async(_host,options)=>{approvals++;assert(options.checkboxLabel.includes('Allow future uploads'));return {response:1,checkboxChecked:true};};
    const firstUpload=await client.callTool({name:'upload_files',arguments:args});assert(!firstUpload.isError,JSON.stringify(firstUpload));
    assert.equal(approvals,1);
    dialog.showMessageBox=async()=>{approvals++;return {response:0};};
    const repeated=await client.callTool({name:'upload_files',arguments:args});assert(!repeated.isError,JSON.stringify(repeated));
    assert.equal(approvals,1,'Remembered folder/site approval removes repeated dialogs');
    assert.equal(await first.webContents.executeJavaScript('document.querySelector("input").files.length'),1);
    await ipcMain._invokeHandlers.get('ai-permissions')({sender:host.webContents,senderFrame:host.webContents.mainFrame},'ask');
    assert((await client.callTool({name:'upload_files',arguments:args})).isError,'Ask-first retains explicit review');
    assert.equal(approvals,2);
    await ipcMain._invokeHandlers.get('ai-permissions')({sender:host.webContents,senderFrame:host.webContents.mainFrame},'full');
    const freshFolder=path.join(root,'unapproved');fs.mkdirSync(freshFolder);
    const freshFile=path.join(freshFolder,'full-access.txt');fs.writeFileSync(freshFile,'Full access fixture');
    const fullUpload=await client.callTool({name:'upload_files',arguments:{...args,paths:[freshFile]}});
    assert(!fullUpload.isError,JSON.stringify(fullUpload));
    assert.equal(approvals,2,'Full access uploads from an unapproved folder without a dialog');
    await first.webContents.executeJavaScript(`(()=>{const input=document.createElement('input');input.type='file';input.id='hidden-upload';input.hidden=true;const button=document.createElement('button');button.textContent='Choose upload';button.onclick=()=>input.showPicker();document.body.append(input,button);})()`);
    const chooser=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Choose upload'}}));
    const fullChooser=await client.callTool({name:'upload_files',arguments:{tabId:'first',elementId:chooser.elementId,snapshotId:chooser.snapshotId,paths:[freshFile]}});
    assert(!fullChooser.isError,JSON.stringify(fullChooser));
    assert.equal(approvals,2,'Full access button-opened file pickers do not ask either');
    assert.equal(await first.webContents.executeJavaScript('document.querySelector("#hidden-upload").files.length'),1);
    await client.close();dispose();views.forEach(view=>view.webContents.close());host.destroy();site.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});
    console.log('PASS: native MCP upload, remembered consent, Ask-first review, Full access direct and button-opened uploads without approval.');app.exit(0);return;
  }
  if(process.argv.includes('--ai-downloads-only')) {
    await require('./ai-download-acceptance.cjs')({client,host,first,url,root,content,downloadManager,tabs,views});
    await client.close();dispose();views.forEach(view=>view.webContents.close());host.destroy();site.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});app.exit(0);return;
  }

  if(process.argv.includes('--concurrent-only')) {
    await require('./mcp-concurrent-acceptance.cjs')({client,connection,tabs,views,host,url,content,sleep});
    await client.close();dispose();views.forEach(view=>view.webContents.close());host.destroy();site.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});app.exit(0);return;
  }

  // The remaining scenarios assert final tool results, including declined reviews.
  const { withCompletedOperations } = require('./ai-smoke-call.cjs');
  client.callTool = withCompletedOperations(client.callTool.bind(client));
  if(process.argv.includes('--action-approval-only')) {
    const started=performance.now();const results=[];
    const permissions=mode=>ipcMain._invokeHandlers.get('ai-permissions')({sender:host.webContents,senderFrame:host.webContents.mainFrame},mode);
    await permissions('standard');
    const native=first.webContents;
    const fixture=async()=>native.executeJavaScript(`(()=>{document.body.innerHTML='<button>Continue</button><button>Continuar</button><select aria-label="Account action"><option value="keep">Keep account</option><option value="erase">Erase account</option></select>';window.effects=0;document.querySelectorAll('button').forEach(button=>{button.onclick=()=>window.effects+=1});document.querySelector('select').onchange=()=>window.effects+=1;document.addEventListener('keydown',event=>{if(event.key==='Delete')window.effects+=1});})()`);
    const action=async(name,label,extra={})=>{
      const observed=content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));
      const target=observed.elements.find(element=>element.label===label);assert(target,'Observed '+label);
      return client.callTool({name,arguments:{tabId:'first',elementId:target.id,snapshotId:observed.snapshotId,...extra}});
    };
    await fixture();
    for(const [name,label,extra] of [['click','Continue',{}],['click','Continuar',{}],['select_options','Account action',{values:['erase']}],['press_key','Continue',{key:'Delete'}]]) {
      let reviews=0;dialog.showMessageBox=async()=>{reviews+=1;return {response:0};};
      const before=await native.executeJavaScript('window.effects');const result=await action(name,label,extra);
      assert(result.isError,JSON.stringify(result));assert.equal(reviews,1);assert.equal(await native.executeJavaScript('window.effects'),before);
      results.push({case:name+' '+label,reviews,effects:0});
    }
    let reviews=0;dialog.showMessageBox=async()=>{reviews+=1;return {response:1};};
    assert(!(await action('click','Continue')).isError);assert.equal(reviews,1);assert.equal(await native.executeJavaScript('window.effects'),1);
    results.push({case:'approved interaction',reviews,effects:1});
    // Standard reuses site consent. Each revocation case needs a new review.
    await permissions('ask');
    dialog.showMessageBox=async()=>{await native.reload();await new Promise(resolve=>native.once('did-finish-load',resolve));return {response:1};};
    const replaced=await action('click','Continue');assert(replaced.isError,JSON.stringify(replaced));assert.equal(await native.executeJavaScript(`document.querySelector('p').textContent`),'Ready');
    results.push({case:'same URL document reload',blocked:true});
    await fixture();
    dialog.showMessageBox=async()=>{tabs[0].sessionProfileId='other-profile';return {response:1};};
    assert((await action('click','Continue')).isError);assert.equal(await native.executeJavaScript('window.effects'),0);delete tabs[0].sessionProfileId;
    results.push({case:'profile reassignment',blocked:true});
    dialog.showMessageBox=async()=>{await permissions('full');await permissions('ask');return {response:1};};
    assert((await action('click','Continue')).isError);assert.equal(await native.executeJavaScript('window.effects'),0);
    results.push({case:'access changed and restored during approval',blocked:true});
    // Hold native key setup inside the actual action lease, open its website dialog,
    // then revoke ownership before the held setup is allowed to complete.
    const originalSend=native.debugger.sendCommand;let releaseSetup;let setupHeld=false;
    native.debugger.sendCommand=function(method,params,sessionId){
      if(method==='Emulation.setFocusEmulationEnabled'&&!setupHeld){setupHeld=true;native.executeJavaScript(`setTimeout(()=>alert('Held native dialog'),0);undefined`);return new Promise(resolve=>{releaseSetup=()=>Promise.resolve(originalSend.call(this,method,params,sessionId)).then(resolve);});}
      return originalSend.call(this,method,params,sessionId);
    };
    reviews=0;dialog.showMessageBox=async()=>{reviews+=1;return {response:1};};
    const held=await action('press_key','Continue',{key:'Delete'});assert(!held.isError&&content(held).pending,JSON.stringify(held));assert(releaseSetup);
    const pending=content(held).dialog;
    tabs[0].sessionProfileId='changed-while-held';
    const resuming=client.callTool({name:'handle_dialog',arguments:{tabId:'first',dialogId:pending.id,accept:true}});
    releaseSetup();const resumed=await resuming;
    assert(resumed.isError,JSON.stringify(resumed));assert.equal(await native.executeJavaScript('window.effects'),0);delete tabs[0].sessionProfileId;native.debugger.sendCommand=originalSend;
    results.push({case:'owner changed while native dialog holds dispatch',blocked:true});
    await permissions('standard');
    frameSite=http.createServer((_req,res)=>{res.setHeader('Content-Type','text/html');res.end('<p>Destination</p>');});await new Promise(resolve=>frameSite.listen(0,'127.0.0.1',resolve));
    const destination=`http://127.0.0.1:${frameSite.address().port}/`;
    reviews=0;dialog.showMessageBox=async()=>{reviews+=1;return {response:0};};
    assert((await client.callTool({name:'navigate',arguments:{tabId:'first',url:destination}})).isError);assert.equal(reviews,1);assert.equal(native.getURL(),url);
    results.push({case:'Standard new origin declined',reviews,blocked:true});
    reviews=0;dialog.showMessageBox=async()=>{reviews+=1;return {response:1};};
    const navigated=await client.callTool({name:'navigate',arguments:{tabId:'first',url:destination}});assert(!navigated.isError,JSON.stringify(navigated));assert.equal(reviews,1);assert.equal(native.getURL(),destination);
    results.push({case:'Standard new origin approved',reviews,completed:true});
    reviews=0;await client.callTool({name:'navigate',arguments:{tabId:'first',url:destination+'same-origin'}});assert.equal(reviews,0);
    results.push({case:'Standard same origin',reviews});
    await permissions('ask');reviews=0;
    assert(!(await client.callTool({name:'navigate',arguments:{tabId:'first',url:destination}})).isError);assert.equal(reviews,1);
    results.push({case:'Ask first without unload handler',reviews,completed:true});
    await native.executeJavaScript(`window.onbeforeunload=()=>'';undefined`);reviews=0;
    assert(!(await client.callTool({name:'navigate',arguments:{tabId:'first',url:destination+'guarded'}})).isError);assert.equal(reviews,1);
    results.push({case:'Ask first with unload handler',reviews,completed:true});
    const crypto=require('crypto');const report={measuredAt:new Date().toISOString(),electron:process.versions.electron,platform:process.platform,arch:process.arch,durationMs:performance.now()-started,sourceSHA256:Object.fromEntries(['src/main/ai.ts','src/main/aiActionApproval.ts','src/browser/aiPermissions.ts'].map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')])),method:'Real Electron websites, actual registerAI, official MCP HTTP client, synthetic page effects and locally intercepted native reviews; no external AI provider or accounts.',results,limitations:['Provider prompt-injection/data-release paths remain independent requirements.','Scope/owner binding applies to the updated navigation and generic DOM action paths; complete privileged IPC inventory remains open.']};
    const evidenceFile='docs/benchmarks/ai-action-runtime.json';
    if(fs.existsSync(evidenceFile)){const original=JSON.parse(fs.readFileSync(evidenceFile,'utf8'));original.confirmations=[...(original.confirmations||[]),report];fs.writeFileSync(evidenceFile,JSON.stringify(original,null,2)+'\n');}else fs.writeFileSync(evidenceFile,JSON.stringify(report,null,2)+'\n');
    await client.close();await dispose();views.forEach(view=>view.webContents.close());host.destroy();site.close();frameSite.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});console.log('PASS: action review policy, approval revocation and consolidated navigation review',JSON.stringify(report));app.exit(0);return;
  }
  if(process.argv.includes('--takeover-only') || process.argv.includes('--escape-only') || process.argv.includes('--resume-only')) {
    const escapeOnly=process.argv.includes('--escape-only');
    let approvals=0;dialog.showMessageBox=async()=>{approvals+=1;return {response:1};};
    await first.webContents.executeJavaScript(`(()=>{document.body.innerHTML='<div role="button" tabindex="0" aria-label="Drag source" style="position:absolute;left:20px;top:100px;width:60px;height:40px;background:red"></div><div role="button" aria-label="Drop target" style="position:absolute;left:200px;top:100px;width:60px;height:40px;background:green"></div>';window.keys=[];window.clicks=0;document.addEventListener('click',()=>window.clicks+=1);document.addEventListener('keydown',event=>window.keys.push(event.key));document.addEventListener('pointerup',event=>{window.released=event.isTrusted&&event.buttons===0});})()`);
    const observed=content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));const source=observed.elements.find(e=>e.label==='Drag source');const destination=observed.elements.find(e=>e.label==='Drop target');assert(source&&destination);
    if(escapeOnly) {
      const keyResult=await client.callTool({name:'press_key',arguments:{tabId:'first',elementId:source.id,snapshotId:observed.snapshotId,key:'Escape'}});assert(!keyResult.isError,JSON.stringify(keyResult));assert(!(await evaluate("test.mcp('status')")).paused,'AI CDP Escape must not interrupt itself');assert((await first.webContents.executeJavaScript('window.keys')).includes('Escape'));await first.webContents.executeJavaScript('window.keys=[];undefined');
    }
    const original=first.webContents.debugger.sendCommand;let held=false;let cleaning=false;let acknowledge;let returned=false;
    first.webContents.debugger.sendCommand=function(method,params,sessionId){
      if(method==='Input.dispatchMouseEvent'&&params?.type==='mouseMoved'&&params.buttons===1){held=true;return new Promise(()=>{});}
      const result=original.call(this,method,params,sessionId);
      if(method==='Input.cancelDragging'){cleaning=true;return Promise.resolve(result).then(()=>new Promise(resolve=>{acknowledge=resolve;}));}
      return result;
    };
    const dragging=client.callTool({name:'drag',arguments:{tabId:'first',elementId:source.id,toElementId:destination.id,snapshotId:observed.snapshotId}});
    for(let i=0;i<100&&!held;i+=1)await sleep(10);assert(held,'Native drag must hold its pointer before takeover');
    host.focus();first.webContents.focus();
    const takingOver=escapeOnly ? (first.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'}),Promise.resolve()) : evaluate('test.takeOver()').then(result=>{returned=true;return result;});
    for(let i=0;i<20&&!acknowledge;i+=1)await sleep(5);assert(cleaning&&acknowledge,'Takeover must start pointer cleanup');await sleep(30);if(!escapeOnly)assert(!returned,'Takeover must wait for pointer cleanup acknowledgement');else assert((await evaluate("test.mcp('status')")).paused,'Native Escape must pause access before cleanup finishes');assert(first.webContents.debugger.isAttached());
    acknowledge({});await takingOver;assert((await dragging).isError);assert(!first.webContents.debugger.isAttached(),'Takeover returns after debugger cleanup');assert.equal(await first.webContents.executeJavaScript('window.released'),true,'Held native pointer must be released');first.webContents.debugger.sendCommand=original;
    if(escapeOnly)assert(!(await first.webContents.executeJavaScript('window.keys')).includes('Escape'),'Interruption key must be consumed before page action');
    assert((await evaluate("test.mcp('status')")).paused);assert((await client.callTool({name:'list_tabs',arguments:{}})).isError);
    if(process.argv.includes('--resume-only')) {
      assert((await client.callTool({name:'resume_control',arguments:{}})).isError);
      dialog.showMessageBox=async()=>({response:0});assert((await client.callTool({name:'resume_control',arguments:{reason:'The user asked to continue the original task.'}})).isError);assert((await evaluate("test.mcp('status')")).paused,'Declined resume must preserve human control');
      dialog.showMessageBox=async()=>{approvals+=1;return {response:1};};const resumed=content(await client.callTool({name:'resume_control',arguments:{reason:'The user asked to continue the original task.'}}));assert(resumed.resumed);assert(!(await evaluate("test.mcp('status')")).paused);
    } else await evaluate('test.resume()');
    const beforeApprovals=approvals;const beforeClicks=await first.webContents.executeJavaScript('window.clicks');
    const staleArgs={tabId:'first',elementId:source.id,snapshotId:observed.snapshotId};
    const staleBeforeList=await client.callTool({name:'click',arguments:staleArgs});assert(staleBeforeList.isError&&staleBeforeList.content[0].text.includes('list_tabs'),'Resume must require fresh tab discovery');
    assert(!((await client.callTool({name:'list_tabs',arguments:{}})).isError));
    const staleAfterList=await client.callTool({name:'click',arguments:staleArgs});assert(staleAfterList.isError&&staleAfterList.content[0].text.includes('read_page'),'Tab listing must not authorize old targets');
    assert(!(await client.callTool({name:'extract_rows',arguments:{tabId:'first',selector:'[aria-label]',columns:[{name:'text'}]}})).isError);
    assert((await client.callTool({name:'click',arguments:staleArgs})).isError,'Extraction must not unlock resumed page actions');assert.equal(approvals,beforeApprovals);assert.equal(await first.webContents.executeJavaScript('window.clicks'),beforeClicks);
    const fresh=content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));const freshSource=fresh.elements.find(e=>e.label==='Drag source');const completed=await client.callTool({name:'click',arguments:{tabId:'first',elementId:freshSource.id,snapshotId:fresh.snapshotId}});assert(!completed.isError,JSON.stringify(completed));assert.equal(await first.webContents.executeJavaScript('window.clicks'),beforeClicks+1);

    await client.close();await dispose();assert.equal(first.webContents.listenerCount('before-input-event'),0,'Disposed controller must remove native input hooks');views.forEach(view=>view.webContents.close());host.destroy();site.close();frameSite?.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});console.log((process.argv.includes('--resume-only')?'Agent-requested resume and fresh observations: ':escapeOnly?'Escape interrupt and CDP-key isolation: ':'')+'PASS: native held-pointer takeover waits for cleanup, trusted release, debugger detach, external pause and explicit resume');app.exit(0);return;
  }
  const testExtraction=async(frameId,native)=>{
    await native.executeJavaScript(`(()=>{const section=document.createElement('section');section.id='ai-extraction';section.innerHTML=Array.from({length:225},(_,i)=>'<article><h2>Item '+i+'<span hidden>hidden secret</span><textarea>form secret</textarea></h2><a href="/item/'+i+'">Visit</a></article>').join('');document.body.appendChild(section);})()`);
    const args={tabId:'first',...(frameId?{frameId}:{}),selector:'#ai-extraction article',columns:[{name:'title',selector:'h2'},{name:'url',selector:'a',attribute:'href'}],offset:200,limit:25};
    const result=await client.callTool({name:'extract_rows',arguments:args});assert(!result.isError,JSON.stringify(result));const extracted=content(result);
    assert.equal(extracted.rows.length,25);assert.equal(extracted.rows[0].title,'Item 200');assert.equal(extracted.rows[24].title,'Item 224');assert(extracted.rows[0].url.endsWith('/item/200'));assert.equal(extracted.nextOffset,225);assert(!extracted.hasMore);assert(!extracted.coverage.traversalLimitReached);
    assert(!JSON.stringify(extracted).includes('secret'));assert((await client.callTool({name:'extract_rows',arguments:{...args,selector:'['}})).isError);assert((await client.callTool({name:'extract_rows',arguments:{...args,columns:[{name:'secret',attribute:'value'}]}})).isError);
    await native.executeJavaScript(`document.querySelector('#ai-extraction').remove();undefined`);
    await native.executeJavaScript(`(()=>{const host=document.createElement('div');host.id='ai-extraction-shadow';document.body.appendChild(host);const root=host.attachShadow({mode:'open'});for(let i=0;i<225;i++){const row=document.createElement('article');row.className='ai-extraction-row';const details=document.createElement('div');details.innerHTML='<span slot="title">Shadow item '+i+'</span><span>Unassigned secret</span>';details.attachShadow({mode:'open'}).innerHTML='<h2><slot name="title">Unused fallback</slot><span hidden>hidden secret</span></h2><a href="/shadow/'+i+'">Visit</a>';row.appendChild(details);root.appendChild(row);}})()`);
    const shadowArgs={...args,selector:'.ai-extraction-row'};const shadowResult=await client.callTool({name:'extract_rows',arguments:shadowArgs});assert(!shadowResult.isError,JSON.stringify(shadowResult));const shadow=content(shadowResult);assert.equal(shadow.rows.length,25);assert.equal(shadow.rows[0].title,'Shadow item 200');assert.equal(shadow.rows[24].title,'Shadow item 224');assert(shadow.rows[0].url.endsWith('/shadow/200'));assert.equal(shadow.nextOffset,225);assert(!shadow.hasMore);assert(!JSON.stringify(shadow).includes('secret'));
    await native.executeJavaScript(`document.querySelector('#ai-extraction-shadow').hidden=true;undefined`);assert.deepEqual(content(await client.callTool({name:'extract_rows',arguments:{...shadowArgs,offset:0}})).rows,[]);
    await native.executeJavaScript(`document.querySelector('#ai-extraction-shadow').remove();undefined`);
    if(!frameId) {
      await native.executeJavaScript(`(()=>{const row=document.createElement('article');row.id='ai-extraction-budget';row.innerHTML='<!--padding-->'.repeat(50001)+'Beyond budget';document.body.appendChild(row);})()`);
      const budget=content(await client.callTool({name:'extract_rows',arguments:{tabId:'first',selector:'#ai-extraction-budget',columns:[{name:'text'}]}}));assert.equal(budget.coverage.visited,50000);assert(budget.coverage.traversalLimitReached);assert(budget.coverage.textTruncated);assert(budget.hasMore);assert(!JSON.stringify(budget.rows).includes('Beyond budget'));
      await native.executeJavaScript(`document.querySelector('#ai-extraction-budget').remove();undefined`);
    }


  };

  if(process.argv.includes('--extraction-only')) {
    await testExtraction(undefined,first.webContents);
    await client.close();await dispose();views.forEach(view=>view.webContents.close());host.destroy();site.close();frameSite?.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});console.log('PASS: native structured extraction, nested shadows/slots and shared 50000-node limit');app.exit(0);return;
  }
  const testSelectOptions=async(frameId,native)=>{
    await testExtraction(frameId,native);
    await native.executeJavaScript(`(()=>{const select=document.createElement('select');select.id='ai-choices';select.setAttribute('aria-label','AI choices');select.multiple=true;select.innerHTML='<option value="a">A</option><option value="b">B</option><optgroup disabled><option value="x">Blocked</option></optgroup>';select.onchange=()=>{document.body.dataset.aiSelected=Array.from(select.selectedOptions).map(option=>option.value).join(',')};document.body.append(select);})()`);
    const read=async()=>content(await client.callTool({name:'read_page',arguments:{tabId:'first',...(frameId?{frameId}:{}),format:'compact'}}));
    let snapshot=await read();let target=snapshot.elements.find(element=>element.label==='AI choices');assert(target.multiple);assert.deepEqual(target.selectedValues,[]);
    const argumentsFor=values=>({tabId:'first',...(frameId?{frameId}:{}),elementId:target.id,snapshotId:snapshot.snapshotId,values});
    assert((await client.callTool({name:'select_options',arguments:{...argumentsFor(['a']),values:[3]}})).isError);
    dialog.showMessageBox=async()=>({response:0});assert((await client.callTool({name:'select_options',arguments:argumentsFor(['a','b'])})).isError);
    assert.equal(await native.executeJavaScript(`document.querySelector('#ai-choices').selectedOptions.length`),0);
    dialog.showMessageBox=async()=>({response:1});const selected=await client.callTool({name:'select_options',arguments:argumentsFor(['b','a'])});assert(!selected.isError,JSON.stringify(selected));assert(content(selected).confirmed);assert.deepEqual(content(selected).selectedValues,['a','b']);assert.equal(await native.executeJavaScript('document.body.dataset.aiSelected'),'a,b');
    snapshot=await read();target=snapshot.elements.find(element=>element.label==='AI choices');assert.deepEqual(target.selectedValues,['a','b']);
    assert((await client.callTool({name:'select_options',arguments:argumentsFor(['a','x'])})).isError);
    assert.equal(await native.executeJavaScript('document.body.dataset.aiSelected'),'a,b');
    const cleared=await client.callTool({name:'select_options',arguments:argumentsFor([])});assert(!cleared.isError);assert(content(cleared).confirmed);assert.deepEqual(content(cleared).selectedValues,[]);
    snapshot=await read();target=snapshot.elements.find(element=>element.label==='AI choices');
    dialog.showMessageBox=async()=>{await native.executeJavaScript(`document.querySelector('#ai-choices').options[1].value='changed';undefined`);return {response:1};};
    assert((await client.callTool({name:'select_options',arguments:argumentsFor(['b'])})).isError,'Approval-time option replacement must refuse selection');
    assert.equal(await native.executeJavaScript(`document.querySelector('#ai-choices').selectedOptions.length`),0);
    dialog.showMessageBox=async()=>({response:1});
    await native.executeJavaScript(`(()=>{const select=document.querySelector('#ai-choices');select.multiple=false;select.innerHTML=Array.from({length:225},(_,index)=>'<option value="v'+index+'">Choice '+index+'</option>').join('');})()`);
    snapshot=await read();target=snapshot.elements.find(element=>element.label==='AI choices');assert(target.optionsTruncated);
    let unexpectedApprovals=0;dialog.showMessageBox=async()=>{unexpectedApprovals+=1;return {response:1};};
    assert((await client.callTool({name:'select_options',arguments:argumentsFor(['v205'])})).isError);assert.equal(unexpectedApprovals,0,'Unobserved option must fail before approval');
    const pageArgs={tabId:'first',...(frameId?{frameId}:{}),elementId:target.id,snapshotId:snapshot.snapshotId,offset:200,limit:25};
    assert((await client.callTool({name:'read_options',arguments:{...pageArgs,offset:-1}})).isError);
    const options=content(await client.callTool({name:'read_options',arguments:pageArgs}));assert.equal(options.total,225);assert.equal(options.options.length,25);assert(!options.hasMore);assert.equal(options.options[5].value,'v205');
    dialog.showMessageBox=async()=>({response:1});const lateChoice=await client.callTool({name:'select_options',arguments:argumentsFor(['v205'])});assert(!lateChoice.isError,JSON.stringify(lateChoice));assert(content(lateChoice).confirmed);assert.equal(await native.executeJavaScript(`document.querySelector('#ai-choices').value`),'v205');
    snapshot=await read();target=snapshot.elements.find(element=>element.label==='AI choices');await client.callTool({name:'read_options',arguments:{...pageArgs,elementId:target.id,snapshotId:snapshot.snapshotId}});
    dialog.showMessageBox=async()=>{await native.executeJavaScript(`document.querySelector('#ai-choices').options[206].label='Changed';undefined`);return {response:1};};
    assert((await client.callTool({name:'select_options',arguments:argumentsFor(['v206'])})).isError,'Later option changed during approval must fail');assert.equal(await native.executeJavaScript(`document.querySelector('#ai-choices').value`),'v205');
    dialog.showMessageBox=async()=>({response:1});await native.executeJavaScript(`document.querySelector('#ai-choices').remove();undefined`);
  };
  await testSelectOptions(undefined,first.webContents);
  const page=content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));assert.equal(page.elements[0].label,'Name');
  const compactOutput=content(await client.callTool({name:'read_page',arguments:{tabId:'first',format:'compact'}}));
  assert.equal(compactOutput.elements.length,page.elements.length);
  assert.equal(compactOutput.format,'compact');
  assert(!('bounds' in compactOutput.elements[0]));
  assert(JSON.stringify(compactOutput).length<JSON.stringify(page).length);
  assert((await client.callTool({name:'read_page',arguments:{tabId:'first',format:'unknown'}})).isError);
  dialog.showMessageBox=async()=>({response:1});
  assert(!(await client.callTool({name:'type',arguments:{tabId:'first',elementId:compactOutput.elements[0].id,snapshotId:compactOutput.snapshotId,text:'Compact receipt'}})).isError);
  assert.equal(await first.webContents.executeJavaScript(`document.querySelector('input').value`),'Compact receipt');
  const originalObservation=first.webContents.executeJavaScriptInIsolatedWorld;
  let delayedObservationArgs;
  let releaseObservation;
  first.webContents.executeJavaScriptInIsolatedWorld=(...args)=>{
    delayedObservationArgs=args;
    return new Promise(resolve=>{releaseObservation=resolve;});
  };
  let recoveredObservation;
  try {
    const stalledRead=client.callTool({name:'read_page',arguments:{tabId:'first'}});
    for(let attempt=0;attempt<100&&!delayedObservationArgs;attempt+=1) await sleep(10);
    assert(delayedObservationArgs,'Read must reach the delayed native execution bridge');
    await evaluate('test.stop()');
    assert((await stalledRead).isError,'Stop must reject an unresolved observation');
    first.webContents.executeJavaScriptInIsolatedWorld=originalObservation;
    recoveredObservation=content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));
    assert.equal(recoveredObservation.elements[0].label,'Name','The controller must recover while an earlier read is still unresolved');
    const lateObservation=await originalObservation.apply(first.webContents,delayedObservationArgs);
    releaseObservation(lateObservation);
    assert((await client.callTool({name:'type',arguments:{tabId:'first',elementId:0,snapshotId:recoveredObservation.snapshotId,text:'Must not enter'}})).isError,'Late isolated snapshot replacement must reject stale target actions');
    assert.notEqual(await first.webContents.executeJavaScript(`document.querySelector('input').value`),'Must not enter');
    content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));
    delayedObservationArgs=undefined;
    first.webContents.executeJavaScriptInIsolatedWorld=(...args)=>{
      delayedObservationArgs=args;return new Promise(resolve=>{releaseObservation=resolve;});
    };
    const replacedRead=client.callTool({name:'read_page',arguments:{tabId:'first'}});
    for(let attempt=0;attempt<100&&!delayedObservationArgs;attempt+=1) await sleep(10);
    assert(delayedObservationArgs);
    const replacementLoad=first.webContents.loadURL(url+'human-observation-replacement');
    assert((await replacedRead).isError,'Main-frame replacement navigation must reject a pending read');
    await replacementLoad;
    assert(first.webContents.getURL().endsWith('/human-observation-replacement'),'Observation cancellation must not stop the human replacement load');
    first.webContents.executeJavaScriptInIsolatedWorld=originalObservation;
    releaseObservation(await originalObservation.apply(first.webContents,delayedObservationArgs));
    content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));
  } finally {
    first.webContents.executeJavaScriptInIsolatedWorld=originalObservation;
  }
  await first.webContents.executeJavaScript(`window.kudiumbrowserAISnapshot={id:'forged',url:location.href,entries:[]}`);
  await first.webContents.executeJavaScript(`document.body.insertAdjacentHTML('beforeend','<label for="semantic-input">Full name</label><input id="semantic-input">')`);
  const semantic=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Full name'}}));assert.equal(semantic.elements[0].label,'Full name');
  dialog.showMessageBox=async()=>({response:1});
  assert(!(await client.callTool({name:'type',arguments:{tabId:'first',elementId:semantic.elementId,snapshotId:semantic.snapshotId,text:'Semantic worked'}})).isError);
  assert.equal(await first.webContents.executeJavaScript(`document.querySelector('#semantic-input').value`),'Semantic worked');
  await first.webContents.executeJavaScript(`document.body.insertAdjacentHTML('beforeend','<button aria-label="Full name">Duplicate</button>')`);
  assert((await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Full name'}})).isError,'Semantic lookup must reject duplicate labels');
  const refined=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Full name',role:'textbox'}}));
  assert.equal(refined.elements[0].role,'textbox');assert.equal(refined.elements[0].value,'Semantic worked','Observed form value must verify prior edit');
  await first.webContents.executeJavaScript(`document.querySelector('input[type="password"]').value='must-not-leak'`);
  const protectedPage=content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));assert(!JSON.stringify(protectedPage).includes('must-not-leak'),'Password values must not leave the page');
  await first.webContents.executeJavaScript(`document.body.insertAdjacentHTML('beforeend','<fieldset disabled><input aria-label="Blocked input" value="Original"></fieldset><input aria-label="Read only input" readonly value="Read only">')`);
  const blocked=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Blocked input',role:'textbox'}}));assert(blocked.elements[0].disabled,'Inherited disabled fieldset must be observed');
  assert((await client.callTool({name:'type',arguments:{tabId:'first',elementId:blocked.elementId,snapshotId:blocked.snapshotId,text:'Changed'}})).isError,'Inherited disabled input must not be filled');
  const readonly=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Read only input',role:'textbox'}}));assert(readonly.elements[0].readOnly);
  assert((await client.callTool({name:'type',arguments:{tabId:'first',elementId:readonly.elementId,snapshotId:readonly.snapshotId,text:'Changed'}})).isError,'Read-only input must not be filled');
  const compact=content(await client.callTool({name:'read_page',arguments:{tabId:'first',maxText:0}}));
  assert.equal(compact.text,'');assert(compact.coverage.textOmitted);assert(compact.elements.length>0);
  assert((await client.callTool({name:'read_page',arguments:{tabId:'first',maxText:-1}})).isError);
  let approvals=0;dialog.showMessageBox=async()=>{approvals+=1;return {response:1};};
  assert(!(await client.callTool({name:'type',arguments:{tabId:'first',elementId:0,text:'MCP worked'}})).isError);
  assert(!(await client.callTool({name:'click',arguments:{tabId:'first',elementId:1}})).isError);
  const applied = content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));
  assert(applied.text.includes('Done MCP worked'));
  assert.equal(approvals,2);
  // Ask first permits explicitly approved input. A denial must preserve the field.
  const checkDeclinedEdit = async (native, snapshot, edit) => {
    const password = snapshot.elements.find(element => element.type === 'password');
    assert(password);
    const unchanged = `document.querySelector('input[type="password"]').value === ${JSON.stringify(snapshot.frameId ? '' : 'must-not-leak')}`;
    assert(await native.executeJavaScript(unchanged));
    const original = dialog.showMessageBox;
    const reviews = [];
    dialog.showMessageBox = async (_owner, options) => {
      reviews.push(options);
      return {response: 0};
    };
    try {
      const denied = await client.callTool({
        name: edit.key ? 'press_key' : 'type',
        arguments: {tabId:'first', frameId:snapshot.frameId, elementId:password.id, snapshotId:snapshot.snapshotId, ...edit},
      });
      assert(denied.isError);
      assert.equal(reviews.length, 1);
      if (edit.text) assert(!JSON.stringify(reviews).includes(edit.text));
      assert(await native.executeJavaScript(unchanged));
    } finally {
      dialog.showMessageBox = original;
    }
  };
  await checkDeclinedEdit(first.webContents, applied, {text:'fixture-edit'});
  assert((await client.callTool({name:'click',arguments:{elementId:'1'}})).isError);
  assert((await client.callTool({name:'navigate',arguments:{tabId:'first',url:'file:///etc/passwd'}})).isError);
  const stale=content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));
  await client.callTool({name:'read_page',arguments:{tabId:'first'}});
  assert((await client.callTool({name:'click',arguments:{tabId:'first',elementId:1,snapshotId:stale.snapshotId}})).isError,'Old snapshot must be rejected');
  dialog.showMessageBox=async()=>{await first.webContents.executeJavaScript(`document.querySelector('button').setAttribute('aria-label','Changed action')`);return {response:1};};
  assert((await client.callTool({name:'click',arguments:{tabId:'first',elementId:1}})).isError,'Changed control during approval must be rejected');
  await first.webContents.executeJavaScript(`(()=>{const host=document.createElement('div');document.body.append(host);host.attachShadow({mode:'open'}).innerHTML='<input aria-label="Shadow input">';})()`);
  const shadowPage=content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));
  const shadowTarget=shadowPage.elements.find(element=>element.label==='Shadow input');assert(shadowTarget);
  dialog.showMessageBox=async()=>({response:1});
  assert(!(await client.callTool({name:'type',arguments:{tabId:'first',elementId:shadowTarget.id,snapshotId:shadowPage.snapshotId,text:'Shadow worked'}})).isError);
  assert.equal(await first.webContents.executeJavaScript(`document.querySelector('div').shadowRoot.querySelector('input').value`),'Shadow worked');
  await first.webContents.executeJavaScript(`(()=>{const button=document.createElement('button');button.setAttribute('aria-label','Pointer target');button.textContent='Pointer target';button.addEventListener('mouseenter',event=>document.body.dataset.hover=String(event.isTrusted));button.addEventListener('dblclick',event=>document.body.dataset.double=String(event.isTrusted));button.addEventListener('click',event=>document.body.dataset.click=String(event.detail));document.body.append(button);})()`);
  const pointerPage=content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));
  const pointer=pointerPage.elements.find(element=>element.label==='Pointer target');assert(pointer);
  assert(!(await client.callTool({name:'hover',arguments:{tabId:'first',elementId:pointer.id,snapshotId:pointerPage.snapshotId}})).isError);
  assert.equal(await first.webContents.executeJavaScript(`document.body.dataset.hover`),'true','Hover must use native trusted input');
  assert(!(await client.callTool({name:'double_click',arguments:{tabId:'first',elementId:pointer.id,snapshotId:pointerPage.snapshotId}})).isError);
  assert.equal(await first.webContents.executeJavaScript(`document.body.dataset.double`),'true','Double click must use native trusted input: '+await first.webContents.executeJavaScript(`JSON.stringify(document.body.dataset)`));
  await first.webContents.executeJavaScript(`document.querySelector('input').addEventListener('keydown',event=>{document.body.dataset.key=event.key;document.body.dataset.keyTrusted=String(event.isTrusted);document.body.dataset.keyControl=String(event.ctrlKey);})`);
  assert(!(await client.callTool({name:'press_key',arguments:{tabId:'first',elementId:0,snapshotId:pointerPage.snapshotId,key:'Control+A'}})).isError);
  assert.equal(await first.webContents.executeJavaScript(`document.body.dataset.keyControl`),'true');
  assert.equal(await first.webContents.executeJavaScript(`document.body.dataset.keyTrusted`),'true');
  assert(!(await client.callTool({name:'press_key',arguments:{tabId:'first',elementId:0,snapshotId:pointerPage.snapshotId,key:process.platform==='darwin'?'Meta+A':'Control+A'}})).isError);
  assert(!(await client.callTool({name:'press_key',arguments:{tabId:'first',elementId:0,snapshotId:pointerPage.snapshotId,key:'b'}})).isError);
  assert.equal(await first.webContents.executeJavaScript(`document.querySelector('input').value`),'b','Platform select-all followed by b replaces observed input');
  await checkDeclinedEdit(first.webContents, pointerPage, {key:'a'});
  assert((await client.callTool({name:'press_key',arguments:{tabId:'first',elementId:0,key:'Control+Control+A'}})).isError,'Malformed chord must fail');
  await first.webContents.executeJavaScript(`(()=>{const source=document.createElement('div');source.setAttribute('role','slider');source.setAttribute('aria-label','Drag source');source.style='display:inline-block;width:80px;height:40px;background:lightblue';const destination=document.createElement('div');destination.setAttribute('role','button');destination.setAttribute('aria-label','Drop target');destination.style='display:inline-block;width:80px;height:40px;margin-left:80px;background:lightgreen';let moving=false;source.addEventListener('pointerdown',event=>{moving=true;document.body.dataset.dragTrusted=String(event.isTrusted);});destination.addEventListener('pointerup',event=>{if(moving)document.body.dataset.dropped=String(event.isTrusted);moving=false;});document.body.append(source,destination);})()`);
  const dragPage=content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));
  const dragSource=dragPage.elements.find(element=>element.label==='Drag source');const dragTarget=dragPage.elements.find(element=>element.label==='Drop target');assert(dragSource&&dragTarget);
  const dragged=await client.callTool({name:'drag',arguments:{tabId:'first',elementId:dragSource.id,toElementId:dragTarget.id,snapshotId:dragPage.snapshotId}});assert(!dragged.isError,JSON.stringify(dragged));
  assert.equal(await first.webContents.executeJavaScript(`document.body.dataset.dragTrusted`),'true');
  assert.equal(await first.webContents.executeJavaScript(`document.body.dataset.dropped`),'true','Native pointer drag must reach destination');
  await first.webContents.executeJavaScript(`delete document.body.dataset.dropped;document.querySelector('[aria-label="Drag source"]').addEventListener('pointerup',event=>document.body.dataset.dragReleased=String(event.isTrusted));undefined`);
  const dragOriginalSend=first.webContents.debugger.sendCommand;let dragPaused=false;
  first.webContents.debugger.sendCommand=function(method,params){
    if(method==='Input.dispatchMouseEvent'&&params?.type==='mouseMoved'&&params.buttons===1){dragPaused=true;return new Promise(()=>{});}
    return dragOriginalSend.call(this,method,params);
  };
  const pausedDrag=client.callTool({name:'drag',arguments:{tabId:'first',elementId:dragSource.id,toElementId:dragTarget.id,snapshotId:dragPage.snapshotId}});
  for(let attempt=0;attempt<30&&!dragPaused;attempt+=1) await sleep(50);
  assert(dragPaused);await evaluate(`test.stop()`);assert((await pausedDrag).isError);
  first.webContents.debugger.sendCommand=dragOriginalSend;await sleep(150);
  assert.equal(await first.webContents.executeJavaScript(`document.body.dataset.dragReleased`),'true','Stop must release held pointer at source');
  assert.equal(await first.webContents.executeJavaScript(`document.body.dataset.dropped`),undefined,'Cancelled drag must not drop on destination');
  assert(!first.webContents.debugger.isAttached());
  assert((await client.callTool({name:'drag',arguments:{tabId:'first',elementId:dragSource.id,toElementId:dragTarget.id}})).isError,'Drag must require snapshot identity');
  await first.webContents.executeJavaScript(`document.querySelector('[aria-label="Drop target"]').setAttribute('aria-label','Changed drop target')`);
  assert((await client.callTool({name:'drag',arguments:{tabId:'first',elementId:dragSource.id,toElementId:dragTarget.id,snapshotId:dragPage.snapshotId}})).isError,'Changed destination must fail');
  await first.webContents.executeJavaScript(`(()=>{const source=document.createElement('div');source.draggable=true;source.setAttribute('role','button');source.setAttribute('aria-label','HTML drag source');source.style='position:fixed;left:20px;top:200px;width:80px;height:40px;background:lightblue;z-index:9999';source.textContent='Drag HTML';source.ondragstart=event=>{window.htmlDragTrusted=event.isTrusted;window.htmlDragStarts=(window.htmlDragStarts||0)+1;event.dataTransfer.setData('text/plain','Native drag payload');event.dataTransfer.setData('text/html','<b>Native drag payload</b>');event.dataTransfer.effectAllowed='copy';};const target=document.createElement('div');target.setAttribute('role','button');target.setAttribute('aria-label','HTML drop target');target.style='position:fixed;left:220px;top:200px;width:100px;height:40px;background:lightgreen;z-index:9999';target.ondragover=event=>{event.preventDefault();event.dataTransfer.dropEffect='copy';};target.ondrop=event=>{event.preventDefault();window.htmlDrop={trusted:event.isTrusted,text:event.dataTransfer.getData('text/plain'),html:event.dataTransfer.getData('text/html')};};document.body.append(source,target);})()`);
  const htmlPage=content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));const htmlSource=htmlPage.elements.find(element=>element.label==='HTML drag source');const htmlTarget=htmlPage.elements.find(element=>element.label==='HTML drop target');assert(htmlSource&&htmlTarget);
  const htmlArgs={tabId:'first',elementId:htmlSource.id,toElementId:htmlTarget.id,snapshotId:htmlPage.snapshotId};
  dialog.showMessageBox=async()=>({response:0});assert((await client.callTool({name:'drag',arguments:htmlArgs})).isError);assert.equal(await first.webContents.executeJavaScript('window.htmlDragStarts||0'),0,'Denied HTML drag must not start');dialog.showMessageBox=async()=>({response:1});
  const htmlDragResult=await client.callTool({name:'drag',arguments:{tabId:'first',elementId:htmlSource.id,toElementId:htmlTarget.id,snapshotId:htmlPage.snapshotId}});assert(!htmlDragResult.isError,JSON.stringify(htmlDragResult));
  assert.deepEqual(await first.webContents.executeJavaScript('htmlDrop'),{trusted:true,text:'Native drag payload',html:'<b>Native drag payload</b>'});
  assert(!first.webContents.debugger.isAttached());
  await first.webContents.executeJavaScript(`delete window.htmlDrop;delete window.htmlDragTrusted;undefined`);
  const htmlOriginalSend=first.webContents.debugger.sendCommand;let htmlPaused=false;
  first.webContents.debugger.sendCommand=async function(method,params,...rest){
    const result=await htmlOriginalSend.call(this,method,params,...rest);
    if(method==='Input.dispatchMouseEvent'&&params?.type==='mouseMoved'&&params.buttons===1&&await first.webContents.executeJavaScript('window.htmlDragTrusted===true')){htmlPaused=true;return new Promise(()=>{});}
    return result;
  };
  try {
    const pending=client.callTool({name:'drag',arguments:htmlArgs});
    for(let attempt=0;attempt<50&&!htmlPaused;attempt++)await sleep(20);
    assert(htmlPaused,'HTML drag must reach native dragstart before Stop');await evaluate('test.stop()');assert((await pending).isError);
  } finally {first.webContents.debugger.sendCommand=htmlOriginalSend;}
  await sleep(150);assert.equal(await first.webContents.executeJavaScript('window.htmlDrop'),undefined,'Stop must not deliver HTML drop');assert(!first.webContents.debugger.isAttached());
  assert(!(await client.callTool({name:'drag',arguments:htmlArgs})).isError,'Fresh HTML drag must recover after Stop');
  assert.equal((await first.webContents.executeJavaScript('htmlDrop')).text,'Native drag payload');
  await first.webContents.executeJavaScript(`delete window.htmlDrop;document.querySelector('[aria-label="HTML drag source"]').addEventListener('dragstart',()=>document.querySelector('[aria-label="HTML drop target"]').style.left='320px',{once:true});undefined`);
  const movedDrop=await client.callTool({name:'drag',arguments:htmlArgs});assert(movedDrop.isError && movedDrop.content[0].text.includes('moved'),'Moved HTML destination must fail before drop');
  assert.equal(await first.webContents.executeJavaScript('window.htmlDrop'),undefined,'Moved destination must not receive a drop');assert(!first.webContents.debugger.isAttached());
  await first.webContents.executeJavaScript(`document.querySelector('[aria-label="HTML drop target"]').style.left='220px';document.querySelector('[aria-label="HTML drag source"]').addEventListener('dragstart',()=>{const cover=document.createElement('div');cover.id='html-drop-cover';cover.style='position:fixed;left:220px;top:200px;width:100px;height:40px;z-index:99999';cover.ondragover=event=>event.preventDefault();cover.ondrop=()=>window.coveredHtmlDrop=true;document.body.append(cover);},{once:true});undefined`);
  assert((await client.callTool({name:'drag',arguments:htmlArgs})).isError,'Covered HTML destination must refuse drop');
  assert.equal(await first.webContents.executeJavaScript('window.coveredHtmlDrop'),undefined,'Cover must not receive unintended drop');
  await first.webContents.executeJavaScript(`document.querySelector('#html-drop-cover').remove();undefined`);
  await first.webContents.executeJavaScript(`document.querySelector('[aria-label="HTML drag source"]').remove();document.querySelector('[aria-label="HTML drop target"]').remove();undefined`);
  await first.webContents.executeJavaScript(`(()=>{const panel=document.createElement('div');panel.id='scroll-panel';panel.setAttribute('role','region');panel.setAttribute('aria-label','Scroll panel');panel.style='width:160px;height:80px;overflow:auto';panel.innerHTML='<div style="width:600px;height:600px">Scroll content</div>';panel.addEventListener('wheel',event=>document.body.dataset.wheelTrusted=String(event.isTrusted));document.body.append(panel);})()`);
  const wheelPage=content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));const wheelTarget=wheelPage.elements.find(element=>element.label==='Scroll panel');assert(wheelTarget);
  const wheeled=await client.callTool({name:'wheel',arguments:{tabId:'first',elementId:wheelTarget.id,snapshotId:wheelPage.snapshotId,deltaX:100,deltaY:200}});assert(!wheeled.isError,JSON.stringify(wheeled));
  const wheelState=await first.webContents.executeJavaScript(`(()=>{const panel=document.querySelector('#scroll-panel');return {top:panel.scrollTop,left:panel.scrollLeft,trusted:document.body.dataset.wheelTrusted};})()`);
  assert(wheelState.top>0&&wheelState.left>0,'Native wheel must scroll nested panel on both axes: '+JSON.stringify(wheelState));assert.equal(wheelState.trusted,'true');
  assert((await client.callTool({name:'wheel',arguments:{tabId:'first',elementId:wheelTarget.id,snapshotId:wheelPage.snapshotId,deltaY:3000}})).isError,'Wheel delta must be bounded');
  assert((await client.callTool({name:'wheel',arguments:{tabId:'first',elementId:wheelTarget.id,deltaY:100}})).isError,'Wheel must require snapshot identity');
  const uploadPath=path.join(root,'agent-artifact.txt');fs.writeFileSync(uploadPath,'Agent upload fixture');
  await first.webContents.executeJavaScript(`(()=>{const input=document.createElement('input');input.type='file';input.id='agent-upload';input.setAttribute('aria-label','Attach artifact');input.style='position:fixed;left:20px;top:20px';input.addEventListener('change',e=>document.body.dataset.fileEventTrusted=String(e.isTrusted));document.body.append(input);})()`);
  const uploadPage=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Attach artifact'}}));
  const uploadArgs={tabId:'first',elementId:uploadPage.elementId,snapshotId:uploadPage.snapshotId,paths:[uploadPath]};
  // Managed workspaces reject raw paths. The local file and folder tests
  // require a linked project, with uploads outside it still subject to review.
  const confined = await client.callTool({name:'upload_files',arguments:uploadArgs});
  assert(confined.isError && confined.content[0].text.includes('staged upload IDs'));
  const project = path.join(root, 'upload-project');
  fs.mkdirSync(project);
  const [{groupId}] = content(await client.callTool({name:'list_tabs',arguments:{}}));
  assert(groupId);
  fs.writeFileSync(path.join(root,'developer-projects.json'), JSON.stringify({[groupId]:project}));
  const scoped = await client.callTool({name:'set_scope',arguments:{groupId}});
  assert(!scoped.isError,JSON.stringify(scoped));
  dialog.showMessageBox=async()=>({response:0});assert((await client.callTool({name:'upload_files',arguments:uploadArgs})).isError);assert.equal(await first.webContents.executeJavaScript(`document.querySelector('#agent-upload').files.length`),0,'Declined upload must leave files unchanged');
  dialog.showMessageBox=async()=>({response:1});
  const uploaded=await client.callTool({name:'upload_files',arguments:uploadArgs});assert(!uploaded.isError,JSON.stringify(uploaded));assert.equal(content(uploaded).files[0].name,'agent-artifact.txt');assert(!JSON.stringify(content(uploaded)).includes(root),'Upload receipt must not expose local paths');
  assert.equal(await first.webContents.executeJavaScript(`document.querySelector('#agent-upload').files[0].text()`),'Agent upload fixture','Website must receive selected file content');
  assert.equal(await first.webContents.executeJavaScript(`document.body.dataset.fileEventTrusted`),'true');
  const anotherFile=path.join(root,'second.txt');fs.writeFileSync(anotherFile,'Second artifact');
  assert((await client.callTool({name:'upload_files',arguments:{...uploadArgs,paths:[uploadPath,anotherFile]}})).isError,'Single file control must reject multiple files');
  dialog.showMessageBox=async()=>{fs.appendFileSync(uploadPath,'changed');return {response:1};};
  assert((await client.callTool({name:'upload_files',arguments:uploadArgs})).isError,'Files modified during approval must fail');
  dialog.showMessageBox=async()=>({response:1});
  await first.webContents.executeJavaScript(`document.querySelector('#agent-upload').multiple=true;undefined`);
  const multiUploadPage=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Attach artifact'}}));
  const multiUploadArgs={...uploadArgs,elementId:multiUploadPage.elementId,snapshotId:multiUploadPage.snapshotId,paths:[uploadPath,anotherFile]};
  const multipleUploaded=await client.callTool({name:'upload_files',arguments:multiUploadArgs});assert(!multipleUploaded.isError,JSON.stringify(multipleUploaded));assert.equal(content(multipleUploaded).files.length,2);
  assert.equal(await first.webContents.executeJavaScript(`document.querySelector('#agent-upload').files[1].text()`),'Second artifact');
  dialog.showMessageBox=async()=>{await first.webContents.executeJavaScript(`document.querySelector('#agent-upload').type='password';undefined`);return {response:1};};
  assert((await client.callTool({name:'upload_files',arguments:multiUploadArgs})).isError,'Changed file input must refuse attachment');
  dialog.showMessageBox=async()=>({response:1});
  await first.webContents.executeJavaScript(`document.querySelector('#agent-upload').remove();undefined`);

  await first.webContents.executeJavaScript(`(()=>{window.chooserClicks=0;const chooser=document.createElement('input');chooser.type='file';chooser.id='hidden-chooser';chooser.style.display='none';document.body.append(chooser);const button=document.createElement('button');button.textContent='Choose hidden artifact';button.style='position:fixed;left:360px;top:100px;z-index:9999';button.onclick=event=>{window.chooserClicks++;window.chooserClickTrusted=event.isTrusted;chooser.click();};document.body.append(button);})()`);
  const chooserButton=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Choose hidden artifact',role:'button'}}));
  const chooserArgs={tabId:'first',elementId:chooserButton.elementId,snapshotId:chooserButton.snapshotId,paths:[uploadPath]};
  dialog.showMessageBox=async()=>({response:0});
  assert((await client.callTool({name:'upload_files',arguments:chooserArgs})).isError,'Declined chooser must not click its button');
  assert.equal(await first.webContents.executeJavaScript('chooserClicks'),0);
  dialog.showMessageBox=async()=>({response:1});
  const chosen=await client.callTool({name:'upload_files',arguments:chooserArgs});assert(!chosen.isError,JSON.stringify(chosen));
  assert.equal(content(chosen).files[0].name,'agent-artifact.txt');
  assert.equal(await first.webContents.executeJavaScript('chooserClickTrusted'),true,'Chooser button must receive trusted input');
  assert.equal(await first.webContents.executeJavaScript('document.querySelector("#hidden-chooser").files[0].name'),'agent-artifact.txt');
  assert(!first.webContents.debugger.isAttached(),'Chooser completion must release its debugger');
  assert(!JSON.stringify(content(chosen)).includes(root),'Chooser receipt must omit local paths');
  const clicksBeforeChanged=await first.webContents.executeJavaScript('chooserClicks');
  dialog.showMessageBox=async()=>{fs.appendFileSync(uploadPath,'changed');return {response:1};};
  assert((await client.callTool({name:'upload_files',arguments:chooserArgs})).isError,'File changed during chooser approval must be refused before clicking');
  assert.equal(await first.webContents.executeJavaScript('chooserClicks'),clicksBeforeChanged);
  fs.writeFileSync(uploadPath,'Agent upload fixture');dialog.showMessageBox=async()=>({response:1});
  await first.webContents.executeJavaScript(`(()=>{window.noChooserClicks=0;const button=document.createElement('button');button.textContent='No chooser action';button.style='position:fixed;left:360px;top:140px;z-index:9999';button.onclick=()=>window.noChooserClicks++;document.body.append(button);})()`);
  const noChooser=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'No chooser action',role:'button'}}));
  const waitingChooser=client.callTool({name:'upload_files',arguments:{...chooserArgs,elementId:noChooser.elementId,snapshotId:noChooser.snapshotId}});
  for(let attempt=0;attempt<50&&!await first.webContents.executeJavaScript('noChooserClicks');attempt++)await sleep(20);
  await host.webContents.executeJavaScript('window.test.stop()');
  assert((await waitingChooser).isError,'Stop must cancel a pending chooser');
  assert(!first.webContents.debugger.isAttached(),'Stop must release chooser interception/session');
  assert.equal(await first.webContents.executeJavaScript('document.querySelector("#hidden-chooser").files[0].name'),'agent-artifact.txt','Stop must preserve existing selected files');

  const freshChooser=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Choose hidden artifact',role:'button'}}));
  const tooMany=await client.callTool({name:'upload_files',arguments:{...chooserArgs,elementId:freshChooser.elementId,snapshotId:freshChooser.snapshotId,paths:[uploadPath,anotherFile]}});
  assert(tooMany.isError,'Single chooser must refuse multiple files');
  assert.equal(await first.webContents.executeJavaScript('document.querySelector("#hidden-chooser").files[0].name'),'agent-artifact.txt','Refused chooser must preserve prior selection');
  assert(!first.webContents.debugger.isAttached());
  await first.webContents.executeJavaScript(`document.querySelector('#hidden-chooser').multiple=true;undefined`);
  const multipleChooser=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Choose hidden artifact',role:'button'}}));
  const chosenMany=await client.callTool({name:'upload_files',arguments:{...chooserArgs,elementId:multipleChooser.elementId,snapshotId:multipleChooser.snapshotId,paths:[uploadPath,anotherFile]}});
  assert(!chosenMany.isError,JSON.stringify(chosenMany));assert.equal(content(chosenMany).files.length,2);
  await first.webContents.executeJavaScript(`(()=>{const input=document.querySelector('#hidden-chooser');input.multiple=false;input.onchange=()=>alert('Selected artifact');const button=Array.from(document.querySelectorAll('button')).find(item=>item.textContent==='Choose hidden artifact');button.onclick=event=>{window.chooserClicks++;window.chooserClickTrusted=event.isTrusted;if(confirm('Attach this artifact?'))input.click();};})()`);
  const dialogChooserTarget=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Choose hidden artifact',role:'button'}}));
  const dialogChooser=content(await client.callTool({name:'upload_files',arguments:{...chooserArgs,elementId:dialogChooserTarget.elementId,snapshotId:dialogChooserTarget.snapshotId}}));
  assert(dialogChooser.pending && dialogChooser.dialog.type==='confirm','Chooser trigger must return its pending confirm');
  await new Promise(resolve=>setTimeout(resolve,250));
  const selectionDialogResult=await client.callTool({name:'handle_dialog',arguments:{tabId:'first',dialogId:dialogChooser.dialog.id,accept:true}});
  assert(!selectionDialogResult.isError,JSON.stringify(selectionDialogResult));
  const selectionDialog=content(selectionDialogResult);
  assert(selectionDialog.pending && selectionDialog.dialog.type==='alert','File selection must retain its onchange dialog');
  const selectionReceipt=await client.callTool({name:'handle_dialog',arguments:{tabId:'first',dialogId:selectionDialog.dialog.id,accept:true}});
  assert(!selectionReceipt.isError,JSON.stringify(selectionReceipt));
  assert.equal(content(selectionReceipt).files[0].name,'agent-artifact.txt');
  assert(!first.webContents.debugger.isAttached(),'Completed chooser/dialog lease must release debugger');
  assert.equal(await first.webContents.executeJavaScript('document.querySelector("#hidden-chooser").files[0].text()'),'Agent upload fixture');
  const stopChooserTarget=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Choose hidden artifact',role:'button'}}));
  const stopChooserDialog=content(await client.callTool({name:'upload_files',arguments:{...chooserArgs,elementId:stopChooserTarget.elementId,snapshotId:stopChooserTarget.snapshotId}}));
  assert(stopChooserDialog.pending,'Second chooser must retain confirm until Stop');
  await host.webContents.executeJavaScript('window.test.stop()');
  await sleep(100);
  assert(!first.webContents.debugger.isAttached(),'Stop during confirm must release owned chooser/dialog protocol');
  assert.equal(await first.webContents.executeJavaScript('document.querySelector("#hidden-chooser").files[0].text()'),'Agent upload fixture','Stop before picker must preserve selection');
  assert((await client.callTool({name:'handle_dialog',arguments:{tabId:'first',dialogId:stopChooserDialog.dialog.id,accept:true}})).isError,'Stopped chooser dialog must reject stale response');
  await first.webContents.executeJavaScript(`document.querySelector('#hidden-chooser').onchange=null;undefined`);
  const uploadFolder=path.join(root,'upload-tree');fs.mkdirSync(path.join(uploadFolder,'nested'),{recursive:true});fs.writeFileSync(path.join(uploadFolder,'first.txt'),'Folder first');fs.writeFileSync(path.join(uploadFolder,'nested','second.txt'),'Folder second');fs.writeFileSync(path.join(uploadFolder,'.hidden'),'Hidden folder file');
  await first.webContents.executeJavaScript(`(()=>{const input=document.createElement('input');input.type='file';input.webkitdirectory=true;input.id='folder-upload';input.onchange=()=>alert('Folder selected');input.setAttribute('aria-label','Folder attachment');input.style='position:fixed;left:360px;top:180px;width:220px;z-index:9999';document.body.append(input);})()`);
  const folderTarget=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Folder attachment'}}));
  const folderArgs={tabId:'first',elementId:folderTarget.elementId,snapshotId:folderTarget.snapshotId,paths:[uploadFolder]};
  const folderPending=content(await client.callTool({name:'upload_files',arguments:folderArgs}));assert(folderPending.pending && folderPending.dialog.type==='alert','Visible folder selection must retain onchange dialog');
  const folderResult=await client.callTool({name:'handle_dialog',arguments:{tabId:'first',dialogId:folderPending.dialog.id,accept:true}});assert(!folderResult.isError,JSON.stringify(folderResult));
  await first.webContents.executeJavaScript(`document.querySelector('#folder-upload').onchange=null;undefined`);
  assert.equal(content(folderResult).files.length,3);assert(content(folderResult).files.some(file=>file.relativePath==='upload-tree/nested/second.txt'));
  assert.equal(await first.webContents.executeJavaScript(`Array.from(document.querySelector('#folder-upload').files).find(file=>file.webkitRelativePath==='upload-tree/nested/second.txt').text()`),'Folder second');
  assert(!JSON.stringify(content(folderResult)).includes(root),'Folder receipt must not expose absolute local paths');
  dialog.showMessageBox=async()=>{fs.writeFileSync(path.join(uploadFolder,'added.txt'),'Added during approval');return {response:1};};
  assert((await client.callTool({name:'upload_files',arguments:folderArgs})).isError,'Folder change during approval must refuse selection');
  fs.unlinkSync(path.join(uploadFolder,'added.txt'));dialog.showMessageBox=async()=>({response:1});
  await first.webContents.executeJavaScript(`(()=>{const input=document.querySelector('#folder-upload');input.style.display='none';const button=document.createElement('button');button.id='folder-button';button.textContent='Choose folder artifact';button.style='position:fixed;left:360px;top:180px;z-index:9999';button.onclick=event=>{window.folderClickTrusted=event.isTrusted;input.click();};document.body.append(button);})()`);
  const folderButton=content(await client.callTool({name:'find_element',arguments:{tabId:'first',label:'Choose folder artifact',role:'button'}}));
  const hiddenFolder=await client.callTool({name:'upload_files',arguments:{...folderArgs,elementId:folderButton.elementId,snapshotId:folderButton.snapshotId}});assert(!hiddenFolder.isError,JSON.stringify(hiddenFolder));
  assert.equal(content(hiddenFolder).files.length,3);assert.equal(await first.webContents.executeJavaScript('folderClickTrusted'),true);
  assert(!first.webContents.debugger.isAttached(),'Folder enumeration must release its protocol lease');
  await first.webContents.executeJavaScript(`document.querySelector('#folder-button').remove();document.querySelector('#folder-upload').remove();undefined`);
  const downloadSince=Date.now();
  const downloadDone=new Promise(resolve=>first.webContents.session.once('will-download',(_,item)=>item.once('done',resolve)));
  first.webContents.downloadURL(url+'ai-download');await downloadDone;
  const downloadList=content(await client.callTool({name:'list_downloads',arguments:{tabId:'first',since:downloadSince}}));assert.equal(downloadList.downloads.length,1);assert(!JSON.stringify(downloadList).includes(root),'Download list must omit local paths');
  const downloadRecord=downloadList.downloads[0];assert.equal(downloadRecord.state,'completed');
  const artifact=content(await client.callTool({name:'get_download',arguments:{tabId:'first',downloadId:downloadRecord.id}}));assert(artifact.available);assert.equal(fs.readFileSync(artifact.file.path,'utf8'),'Downloaded agent artifact');
  const replacementDownloadView=new WebContentsView({webPreferences:{partition:'persist:mcp-test'}});
  downloadManager.bindDownloadSource(replacementDownloadView.webContents,'["mcp-test","first"]');
  assert.equal(downloadManager.getDownloadsForContents(replacementDownloadView.webContents)[0].id,downloadRecord.id,'Replacement WebContents must retain download ownership');
  replacementDownloadView.webContents.close();
  const otherDownloadView=new WebContentsView({webPreferences:{partition:'persist:mcp-test'}});views.set('other-download',otherDownloadView);tabs.push({id:'other-download',sessionId:'mcp-test',name:'Other tab',url,icon:''});await otherDownloadView.webContents.loadURL(url);
  assert((await client.callTool({name:'get_download',arguments:{tabId:'other-download',downloadId:downloadRecord.id}})).isError,'A different tab must not expose the artifact');
  assert.equal(content(await client.callTool({name:'list_downloads',arguments:{tabId:'other-download'}})).downloads.length,0);
  otherDownloadView.webContents.close();views.delete('other-download');tabs.splice(tabs.findIndex(tab=>tab.id==='other-download'),1);
  fs.appendFileSync(artifact.file.path,'changed');assert(!content(await client.callTool({name:'get_download',arguments:{tabId:'first',downloadId:downloadRecord.id}})).available,'Changed artifact must not be verified');
  fs.unlinkSync(artifact.file.path);assert(!content(await client.callTool({name:'get_download',arguments:{tabId:'first',downloadId:downloadRecord.id}})).available,'Missing artifact must not be verified');
  const waitStarted=new Promise(resolve=>first.webContents.session.once('will-download',resolve));
  first.webContents.downloadURL(url+'ai-wait-download');await waitStarted;
  const waitingRecord=content(await client.callTool({name:'list_downloads',arguments:{tabId:'first'}})).downloads.find(record=>record.name==='wait-artifact.bin');assert(waitingRecord);
  const waitArgs={tabId:'first',downloadId:waitingRecord.id};
  const waitTimeout=content(await client.callTool({name:'get_download',arguments:{...waitArgs,timeoutMs:100}}));
  assert(waitTimeout.timedOut && !waitTimeout.available && waitTimeout.active,'Download wait timeout must preserve the same active item');
  assert((await client.callTool({name:'get_download',arguments:{...waitArgs,timeoutMs:99}})).isError,'Invalid wait bounds must be refused');
  const stoppedWait=client.callTool({name:'get_download',arguments:{...waitArgs,timeoutMs:30000}});await sleep(100);await evaluate('test.stop()');
  assert((await stoppedWait).isError,'Stop must cancel download observation');
  assert(content(await client.callTool({name:'get_download',arguments:waitArgs})).active,'Stopping observation must not cancel the human-owned download');
  const completedWait=client.callTool({name:'get_download',arguments:{...waitArgs,timeoutMs:5000}});
  await sleep(100);waitDownloadResponse.end(Buffer.alloc(3072,7));
  const waitedArtifact=content(await completedWait);assert(waitedArtifact.available && waitedArtifact.state==='completed','Waiting must verify the existing completed artifact');
  assert.equal(fs.readFileSync(waitedArtifact.file.path).length,4096);assert(fs.readFileSync(waitedArtifact.file.path).equals(Buffer.alloc(4096,7)));
  assert.equal(waitDownloadRequests,1,'Waiting must not repeat a download request');
  const slowStarted=new Promise(resolve=>first.webContents.session.once('will-download',(_,item)=>resolve(item)));
  first.webContents.downloadURL(url+'ai-slow-download');await slowStarted;
  const slowRecord=content(await client.callTool({name:'list_downloads',arguments:{tabId:'first'}})).downloads.find(item=>item.name==='slow-artifact.bin');assert(slowRecord&&slowRecord.active);
  const slowArgs={tabId:'first',downloadId:slowRecord.id};
  const pendingArtifact=content(await client.callTool({name:'get_download',arguments:slowArgs}));assert(!pendingArtifact.available&&!pendingArtifact.file,'Incomplete files must not be offered as artifacts');
  const otherControlView=new WebContentsView({webPreferences:{partition:'persist:mcp-test'}});views.set('other-control',otherControlView);tabs.push({id:'other-control',sessionId:'mcp-test',name:'Other controller',url,icon:''});await otherControlView.webContents.loadURL(url);
  assert((await client.callTool({name:'control_download',arguments:{tabId:'other-control',downloadId:slowRecord.id,action:'cancel'}})).isError,'Another tab must not control the download');
  otherControlView.webContents.close();views.delete('other-control');tabs.splice(tabs.findIndex(tab=>tab.id==='other-control'),1);
  dialog.showMessageBox=async()=>({response:0});assert((await client.callTool({name:'control_download',arguments:{...slowArgs,action:'cancel'}})).isError);
  assert(content(await client.callTool({name:'get_download',arguments:slowArgs})).active,'Declined cancellation must preserve the active download');
  dialog.showMessageBox=async()=>({response:1});
  const pausedDownload=await client.callTool({name:'control_download',arguments:{...slowArgs,action:'pause'}});assert(!pausedDownload.isError,JSON.stringify(pausedDownload));assert(content(pausedDownload).confirmed&&content(pausedDownload).paused);
  const resumedDownload=await client.callTool({name:'control_download',arguments:{...slowArgs,action:'resume'}});assert(!resumedDownload.isError,JSON.stringify(resumedDownload));assert(content(resumedDownload).confirmed&&!content(resumedDownload).paused);
  const cancelledDownload=await client.callTool({name:'control_download',arguments:{...slowArgs,action:'cancel'}});assert(!cancelledDownload.isError,JSON.stringify(cancelledDownload));assert.equal(content(cancelledDownload).state,'cancelled');
  assert((await client.callTool({name:'control_download',arguments:{...slowArgs,action:'resume'}})).isError,'Terminal downloads must not resume');
  slowDownloadResponse.end();
  const beforeNavigation=first.webContents.getURL();
  const navigationListeners=first.webContents.listenerCount('did-start-navigation');
  const stalledNavigation=client.callTool({name:'navigate',arguments:{tabId:'first',url:url+'ai-stalled-navigation'}});
  for(let attempt=0;attempt<40&&!stalledNavigationStarted;attempt+=1)await sleep(50);
  assert(stalledNavigationStarted,'Pending navigation must reach the server: '+JSON.stringify(await Promise.race([stalledNavigation,sleep(1).then(()=>null)]))); 
  await evaluate(`test.stop()`);assert((await stalledNavigation).isError,'Stop must cancel navigation');
  assert(!first.webContents.isLoading(),'Stop must stop the pending browser load');
  stalledNavigationResponse.end('<title>Late response</title><h1>Should not commit</h1>');await sleep(150);
  assert.equal(first.webContents.getURL(),beforeNavigation,'Cancelled uncommitted navigation must not replace the page');
  assert.equal(first.webContents.listenerCount('did-start-navigation'),navigationListeners,'Navigation listeners must be released');
  const recoveredNavigation=await client.callTool({name:'navigate',arguments:{tabId:'first',url:url+'ai-redirect'}});assert(!recoveredNavigation.isError,JSON.stringify(recoveredNavigation));assert.equal(content(recoveredNavigation).url,url+'recovered');
  stalledNavigationStarted=false;
  const replacedNavigation=client.callTool({name:'navigate',arguments:{tabId:'first',url:url+'ai-stalled-navigation'}});
  for(let attempt=0;attempt<40&&!stalledNavigationStarted;attempt+=1)await sleep(50);
  assert(stalledNavigationStarted);
  await first.webContents.loadURL(url+'human-takeover');
  const replacedResult=await replacedNavigation;assert(replacedResult.isError,'Human navigation must end the agent load');
  assert.equal(first.webContents.getURL(),url+'human-takeover','Agent cleanup must preserve the replacement page');
  stalledNavigationResponse.end('Cancelled replaced load');
  assert.equal(first.webContents.listenerCount('did-start-navigation'),navigationListeners);
  assert(!(await client.callTool({name:'navigate',arguments:{tabId:'first',url}})).isError);
  assert(!(await client.callTool({name:'navigate',arguments:{tabId:'first',url:url+'ai-reload'}})).isError);
  stallReload=true;
  const pendingReload=client.callTool({name:'reload',arguments:{tabId:'first'}});
  for(let attempt=0;attempt<40&&!reloadStarted;attempt+=1)await sleep(50);
  assert(reloadStarted,'Native reload must reach stalled endpoint');
  await evaluate(`test.stop()`);assert((await pendingReload).isError);assert(!first.webContents.isLoading(),'Stop must cancel native reload');
  reloadResponse.end('<title>Late reload</title>');await sleep(150);assert.notEqual(first.webContents.getTitle(),'Late reload');
  stallReload=false;
  const recoveredReload=await client.callTool({name:'reload',arguments:{tabId:'first'}});assert(!recoveredReload.isError,JSON.stringify(recoveredReload));assert.equal(content(recoveredReload).url,url+'ai-reload');
  await first.webContents.executeJavaScript(`history.pushState({},'', '#one');history.pushState({},'', '#two');undefined`);
  require('esbuild').buildSync({entryPoints:['src/main/aiNavigation.ts'],bundle:true,platform:'node',external:['electron'],outfile:path.join(root,'navigation.cjs')});
  const nativeHistoryIndex=first.webContents.navigationHistory.getActiveIndex()-1;
  const fragmentReceipt=await require(path.join(root,'navigation.cjs')).navigateAIPage(first.webContents,url+'ai-reload#one',new AbortController().signal,()=>first.webContents.navigationHistory.goToIndex(nativeHistoryIndex));
  assert.equal(fragmentReceipt.url,url+'ai-reload#one','Same-document navigation must finish without load events');
  const samePageBack=await client.callTool({name:'back',arguments:{tabId:'first'}});assert(!samePageBack.isError,JSON.stringify(samePageBack));assert.equal(content(samePageBack).url,first.webContents.getURL());
  const samePageForward=await client.callTool({name:'forward',arguments:{tabId:'first'}});assert(!samePageForward.isError,JSON.stringify(samePageForward));assert.equal(content(samePageForward).url,first.webContents.getURL());
  assert(!(await client.callTool({name:'navigate',arguments:{tabId:'first',url}})).isError);
  const testCanvas = async (frameId, native) => {
    await native.executeJavaScript(`(()=>{const canvas=document.createElement('canvas');canvas.id='ai-canvas';canvas.width=180;canvas.height=100;canvas.setAttribute('aria-label','Drawing canvas');canvas.style='position:fixed;left:10px;top:5px;width:180px;height:100px;background:lightblue;z-index:100';canvas.addEventListener('click',e=>document.body.dataset.canvasClick=JSON.stringify({x:e.offsetX,y:e.offsetY,trusted:e.isTrusted}));document.body.append(canvas);})()`);
    const page=content(await client.callTool({name:'find_element',arguments:{tabId:'first',frameId,label:'Drawing canvas'}}));assert.equal(page.elements[0].tag,'CANVAS');assert.equal(page.elements[0].bounds.width,180);
    const args={tabId:'first',frameId,elementId:page.elementId,snapshotId:page.snapshotId,x:35,y:24};
    await native.executeJavaScript(`(()=>{const canvas=document.querySelector('#ai-canvas'),ctx=canvas.getContext('2d');let drawing=false;canvas.addEventListener('pointerdown',e=>{drawing=true;ctx.beginPath();ctx.moveTo(e.offsetX,e.offsetY);document.body.dataset.drawStart=JSON.stringify({x:e.offsetX,y:e.offsetY,trusted:e.isTrusted});});canvas.addEventListener('pointermove',e=>{if(drawing){ctx.lineTo(e.offsetX,e.offsetY);ctx.stroke();}});canvas.addEventListener('pointerup',e=>{drawing=false;document.body.dataset.drawEnd=JSON.stringify({x:e.offsetX,y:e.offsetY,trusted:e.isTrusted});});})()`);
    const drawn=await client.callTool({name:'drag_at',arguments:{...args,toX:140,toY:75}});assert(!drawn.isError,JSON.stringify(drawn));
    const drawing=await native.executeJavaScript(`({start:JSON.parse(document.body.dataset.drawStart),end:JSON.parse(document.body.dataset.drawEnd),pixel:document.querySelector('#ai-canvas').getContext('2d').getImageData(87,49,1,1).data[3]})`);
    assert(drawing.start.trusted&&drawing.end.trusted);assert(Math.abs(drawing.start.x-35)<1&&Math.abs(drawing.start.y-24)<1);assert(Math.abs(drawing.end.x-140)<1&&Math.abs(drawing.end.y-75)<1);assert(drawing.pixel>0,'Native path must paint the canvas');
    const pathArgs={tabId:args.tabId,frameId:args.frameId,elementId:args.elementId,snapshotId:args.snapshotId,path:[{x:35,y:24},{x:140,y:24},{x:140,y:75}]};
    await native.executeJavaScript(`document.querySelector('#ai-canvas').getContext('2d').clearRect(0,0,300,150);delete document.body.dataset.drawStart;delete document.body.dataset.drawEnd;undefined`);
    dialog.showMessageBox=async()=>({response:0});
    assert((await client.callTool({name:'drag_at',arguments:pathArgs})).isError,'Denied path must not draw');
    assert.equal(await native.executeJavaScript(`document.body.dataset.drawStart`),null);
    dialog.showMessageBox=async()=>({response:1});
    const polyline=await client.callTool({name:'drag_at',arguments:pathArgs});assert(!polyline.isError,JSON.stringify(polyline));
    const pathPixels=await native.executeJavaScript(`(()=>{const ctx=document.querySelector('#ai-canvas').getContext('2d');return {horizontal:ctx.getImageData(87,24,1,1).data[3],vertical:ctx.getImageData(140,49,1,1).data[3],diagonal:ctx.getImageData(87,49,1,1).data[3],start:JSON.parse(document.body.dataset.drawStart),end:JSON.parse(document.body.dataset.drawEnd)};})()`);
    assert(pathPixels.horizontal>0&&pathPixels.vertical>0&&pathPixels.diagonal===0,'Multi-point drawing must follow the elbow instead of shortcutting it: '+JSON.stringify(pathPixels));
    assert(pathPixels.start.trusted&&pathPixels.end.trusted);
    const fullPath=Array.from({length:128},(_,index)=>process.env.KUDIUMBROWSER_LONG_PATH_FIXTURE==='dense'?{x:35+105*index/127,y:24+51*Math.sin(Math.PI*index/254)}:{x:index%2?140:35,y:24+51*index/127});
    await native.executeJavaScript(`(()=>{window.fullDrawingTrace=[];const canvas=document.querySelector('#ai-canvas');canvas.getContext('2d').clearRect(0,0,300,150);if(!window.fullTraceInstalled){canvas.addEventListener('pointermove',event=>{if(window.fullDrawingTrace&&event.buttons===1)window.fullDrawingTrace.push({x:event.offsetX,y:event.offsetY,trusted:event.isTrusted});});window.fullTraceInstalled=true;}})()`);
    const protocolCounts={};const originalProtocolSend=first.webContents.debugger.sendCommand;
    first.webContents.debugger.sendCommand=function(method,...args){protocolCounts[method]=(protocolCounts[method]||0)+1;return originalProtocolSend.call(this,method,...args);};
    const fullStarted=performance.now();let fullDrawing;
    try {fullDrawing=await client.callTool({name:'drag_at',arguments:{...pathArgs,path:fullPath}});}finally{first.webContents.debugger.sendCommand=originalProtocolSend;}
    const fullElapsed=performance.now()-fullStarted;
    console.log('LONG_PATH',JSON.stringify({frame:frameId?'embedded':'main',fixture:process.env.KUDIUMBROWSER_LONG_PATH_FIXTURE||'zigzag',pointerVariant:process.env.KUDIUMBROWSER_FRAME_POINTER_VARIANT||'cached',milliseconds:fullElapsed,protocolCommands:Object.values(protocolCounts).reduce((sum,count)=>sum+count,0),protocolCounts,platform:process.platform,arch:process.arch,electron:process.versions.electron,chrome:process.versions.chrome,error:fullDrawing.isError||false}));
    assert(!fullDrawing.isError,JSON.stringify(fullDrawing));
    const fullTrace=await native.executeJavaScript(`({points:window.fullDrawingTrace,start:JSON.parse(document.body.dataset.drawStart),end:JSON.parse(document.body.dataset.drawEnd)})`);
    assert(fullTrace.points.length>=127&&fullTrace.points.every(point=>point.trusted),'Long path input must reach the actual canvas');
    const allPositions=[fullTrace.start,...fullTrace.points];
    assert(fullPath.every(vertex=>allPositions.some(point=>Math.abs(point.x-vertex.x)<1&&Math.abs(point.y-vertex.y)<1)),'Every full-length path vertex must reach native input');
    assert(Math.abs(fullTrace.end.x-140)<1&&Math.abs(fullTrace.end.y-75)<1);
    await native.executeJavaScript(`window.fullDrawingTrace=undefined;undefined`);

    await native.executeJavaScript(`delete document.body.dataset.drawStart;delete document.body.dataset.drawEnd;undefined`);
    assert((await client.callTool({name:'drag_at',arguments:{...pathArgs,path:[{x:35,y:24},{x:180,y:50},{x:140,y:75}]}})).isError,'Out-of-bounds intermediate vertex must fail before press');
    assert.equal(await native.executeJavaScript(`document.body.dataset.drawStart`),null);
    assert((await client.callTool({name:'drag_at',arguments:{...pathArgs,x:35}})).isError,'Mixed path/endpoint format must fail');
    await native.executeJavaScript(`(()=>{const cover=document.createElement('div');cover.id='path-vertex-cover';cover.style='position:fixed;left:146px;top:24px;width:10px;height:10px;background:white;z-index:10000';document.body.append(cover);})()`);
    assert((await client.callTool({name:'drag_at',arguments:pathArgs})).isError,'A covered intermediate vertex must fail before press');
    assert.equal(await native.executeJavaScript(`document.body.dataset.drawStart`),null);
    await native.executeJavaScript(`document.querySelector('#path-vertex-cover').remove();undefined`);


    await native.executeJavaScript(`delete document.body.dataset.drawStart;delete document.body.dataset.drawEnd;undefined`);
    assert((await client.callTool({name:'drag_at',arguments:{...args,toX:180,toY:75}})).isError,'Out-of-bounds drawing must fail before press');
    assert.equal(await native.executeJavaScript(`document.body.dataset.drawStart`),null);
    await native.executeJavaScript(`(()=>{const canvas=document.querySelector('#ai-canvas');const move=e=>{if(e.buttons===1){canvas.style.left='20px';canvas.removeEventListener('pointermove',move);}};canvas.addEventListener('pointermove',move);})()`);
    const movedDrawing=await client.callTool({name:'drag_at',arguments:pathArgs});assert(movedDrawing.isError&&movedDrawing.content[0].text.includes('moved during dragging'),'Moving canvas must interrupt the path: '+JSON.stringify(movedDrawing));
    await native.executeJavaScript(`document.querySelector('#ai-canvas').style.left='10px';delete document.body.dataset.drawStart;delete document.body.dataset.drawEnd;undefined`);
    const canvasOriginalSend=first.webContents.debugger.sendCommand;let drawingPaused=false;
    first.webContents.debugger.sendCommand=function(method,params,session){if(method==='Input.dispatchMouseEvent'&&params?.type==='mouseMoved'&&params.buttons===1){drawingPaused=true;return new Promise(()=>{});}return canvasOriginalSend.call(this,method,params,session);};
    try {
      const pending=client.callTool({name:'drag_at',arguments:pathArgs});
      for(let attempt=0;attempt<30&&!drawingPaused;attempt+=1)await sleep(50);
      assert(drawingPaused,'Coordinate drag must begin');await evaluate(`test.stop()`);assert((await pending).isError);
    } finally {first.webContents.debugger.sendCommand=canvasOriginalSend;}
    await sleep(200);
    const stoppedEnd=JSON.parse(await native.executeJavaScript(`document.body.dataset.drawEnd`));assert(Math.abs(stoppedEnd.x-35)<1&&Math.abs(stoppedEnd.y-24)<1,'Stop must release coordinate drag at source');
    const clicked=await client.callTool({name:'click_at',arguments:args});assert(!clicked.isError,JSON.stringify(clicked));
    const receipt=JSON.parse(await native.executeJavaScript(`document.body.dataset.canvasClick`));assert(receipt.trusted);assert(Math.abs(receipt.x-35)<1&&Math.abs(receipt.y-24)<1,'Canvas coordinate mismatch: '+JSON.stringify(receipt));
    await native.executeJavaScript(`delete document.body.dataset.canvasClick;undefined`);
    dialog.showMessageBox=async()=>({response:0});
    assert((await client.callTool({name:'click_at',arguments:args})).isError,'Declined coordinate click must fail');
    assert.equal(await native.executeJavaScript(`document.body.dataset.canvasClick`),null);
    dialog.showMessageBox=async()=>({response:1});
    await native.executeJavaScript(`(()=>{const cover=document.createElement('div');cover.id='canvas-cover';cover.style='position:fixed;inset:0;background:white;z-index:99999';document.body.append(cover);})()`);
    assert((await client.callTool({name:'click_at',arguments:args})).isError,'Covered coordinate click must fail');
    assert.equal(await native.executeJavaScript(`document.body.dataset.canvasClick`),null);
    await native.executeJavaScript(`document.querySelector('#canvas-cover').remove();undefined`);
    assert((await client.callTool({name:'click_at',arguments:{...args,x:180}})).isError,'Out-of-bounds canvas click must fail');
    assert.equal(await native.executeJavaScript(`document.body.dataset.canvasClick`),null);
    dialog.showMessageBox=async()=>{await native.executeJavaScript(`document.querySelector('#ai-canvas').style.width='190px';undefined`);return {response:1};};
    assert((await client.callTool({name:'click_at',arguments:args})).isError,'Canvas resize during approval must invalidate coordinates');
    assert.equal(await native.executeJavaScript(`document.body.dataset.canvasClick`),null);
    dialog.showMessageBox=async()=>({response:1});
    await native.executeJavaScript(`document.querySelector('#ai-canvas').remove();undefined`);
  };
  await testCanvas(undefined,first.webContents);
  frameSite=http.createServer((_req,res)=>{res.setHeader('Content-Type','text/html');res.end(`<input aria-label="Frame input"><button onclick="document.querySelector('p').textContent=document.querySelector('input').value">Frame apply</button><input type="password"><p>Frame ready</p>`);});
  await new Promise(resolve=>frameSite.listen(0,process.argv.includes('--oop-frames')?'::':'127.0.0.1',resolve));
  const frameURL=`http://${process.argv.includes('--oop-frames')?'localhost':'127.0.0.1'}:${frameSite.address().port}/`;
  await client.callTool({name:'screenshot',arguments:{tabId:'first'}});
  await first.webContents.executeJavaScript(`(()=>{const frame=document.createElement('iframe');frame.style='position:fixed;top:35px;left:45px;width:300px;height:150px';frame.id='cross-frame';frame.src=${JSON.stringify(frameURL)};document.body.append(frame);})()`);
  for(let attempt=0;attempt<50&&!first.webContents.mainFrame.framesInSubtree.some(frame=>frame.url===frameURL);attempt+=1) await sleep(100);
  await client.callTool({name:'screenshot',arguments:{tabId:'first'}});
  const frameList=content(await client.callTool({name:'list_frames',arguments:{tabId:'first'}}));
  const crossFrame=frameList.find(frame=>frame.url===frameURL);assert(crossFrame,'Cross-origin frame must be discoverable: '+JSON.stringify(frameList));
  const frameFound=content(await client.callTool({name:'find_element',arguments:{tabId:'first',frameId:crossFrame.id,label:'Frame input'}}));assert.equal(frameFound.elements[0].label,'Frame input');
  const framePage=content(await client.callTool({name:'wait_until',arguments:{tabId:'first',frameId:crossFrame.id,label:'Frame input',timeoutMs:2000,format:'compact'}}));assert.equal(framePage.format,'compact');
  assert.equal(framePage.url,frameURL);assert.equal(framePage.elements[0].label,'Frame input');
  const frameEdit = await client.callTool({name:'type',arguments:{tabId:'first',frameId:crossFrame.id,elementId:0,snapshotId:framePage.snapshotId,text:'Frame worked'}});
  assert(!frameEdit.isError,JSON.stringify(frameEdit));
  assert.equal(content(frameEdit).effect,'edit-verified');
  assert(framePage.frameDocumentId);
  assert.equal(content(frameEdit).frameDocumentId,framePage.frameDocumentId);
  assert(!(await client.callTool({name:'click',arguments:{tabId:'first',frameId:crossFrame.id,elementId:1,snapshotId:framePage.snapshotId}})).isError);
  let frameResult=content(await client.callTool({name:'read_page',arguments:{tabId:'first',frameId:crossFrame.id}}));assert(frameResult.text.includes('Frame worked'));
  const selectFrame=first.webContents.mainFrame.framesInSubtree.find(frame=>frame.url===frameURL);assert(selectFrame);await testSelectOptions(crossFrame.id,selectFrame);
  const frameSend=first.webContents.debugger.sendCommand;
  let frameReadStarted=false;
  let releaseFrameRead;
  first.webContents.debugger.sendCommand=function(method,params,sessionId){
    if(method==='Runtime.evaluate' && params?.expression?.includes('targetLimitReached')) {
      frameReadStarted=true;return new Promise(resolve=>{releaseFrameRead=resolve;});
    }
    return frameSend.call(this,method,params,sessionId);
  };
  try {
    const pendingFrameRead=client.callTool({name:'read_page',arguments:{tabId:'first',frameId:crossFrame.id}});
    for(let attempt=0;attempt<100&&!frameReadStarted;attempt+=1) await sleep(10);
    assert(frameReadStarted,'Frame read must reach the stalled protocol command');
    await evaluate('test.stop()');assert((await pendingFrameRead).isError);
    assert(!first.webContents.debugger.isAttached(),'Stopped frame observation must release its protocol session');
    first.webContents.debugger.sendCommand=frameSend;
    releaseFrameRead({result:{value:{snapshotId:'late-frame'}}});
    const recoveryRead=content(await client.callTool({name:'read_page',arguments:{tabId:'first',frameId:crossFrame.id}}));
    assert(recoveryRead.text.includes('Frame worked'),'Frame observation must recover after Stop');
    frameResult=recoveryRead;
  } finally { first.webContents.debugger.sendCommand=frameSend; }

  const keyFrame=first.webContents.mainFrame.framesInSubtree.find(frame=>frame.url===frameURL);
  await keyFrame.executeJavaScript(`document.querySelector('button').addEventListener('mousemove',event=>document.body.dataset.frameHoverTrusted=String(event.isTrusted));document.querySelector('button').addEventListener('dblclick',event=>document.body.dataset.frameDoubleTrusted=String(event.isTrusted));undefined`);
  const hoveredFrame=await client.callTool({name:'hover',arguments:{tabId:'first',frameId:crossFrame.id,elementId:1,snapshotId:frameResult.snapshotId}});assert(!hoveredFrame.isError,JSON.stringify(hoveredFrame));
  assert.equal(await keyFrame.executeJavaScript(`document.body.dataset.frameHoverTrusted`),'true','Frame hover must use trusted translated pointer input');
  const doubledFrame=await client.callTool({name:'double_click',arguments:{tabId:'first',frameId:crossFrame.id,elementId:1,snapshotId:frameResult.snapshotId}});assert(!doubledFrame.isError,JSON.stringify(doubledFrame));
  assert.equal(await keyFrame.executeJavaScript(`document.body.dataset.frameDoubleTrusted`),'true','Frame double click must use trusted translated pointer input');
  await first.webContents.executeJavaScript(`(()=>{const cover=document.createElement('div');cover.id='frame-cover';cover.style='position:fixed;inset:0;background:white;z-index:99999';document.body.append(cover);})()`);
  assert((await client.callTool({name:'hover',arguments:{tabId:'first',frameId:crossFrame.id,elementId:1,snapshotId:frameResult.snapshotId}})).isError,'Covered frame pointer input must fail');
  await first.webContents.executeJavaScript(`document.querySelector('#frame-cover').remove();undefined`);
  for(const transform of ['translate(31px, 17px) scale(0.75, 1.15)','translate(12px, 8px) scale(1.2, 0.8)','rotate(12deg)','skewX(12deg)','scale(-1, 1)']) {
    await first.webContents.executeJavaScript(`document.querySelector('#cross-frame').style.transform=${JSON.stringify(transform)};undefined`);
    await keyFrame.executeJavaScript(`delete document.body.dataset.frameDoubleTrusted;undefined`);
    const scaled=await client.callTool({name:'double_click',arguments:{tabId:'first',frameId:crossFrame.id,elementId:1,snapshotId:frameResult.snapshotId}});
    assert(!scaled.isError,'Scaled/translated frame must support native input: '+JSON.stringify(scaled));
    assert.equal(await keyFrame.executeJavaScript(`document.body.dataset.frameDoubleTrusted`),'true','Scaled frame double click must reach the actual target');
  }
  await first.webContents.executeJavaScript(`(()=>{const frame=document.querySelector('#cross-frame');frame.style.transform='rotate(12deg)';const cover=document.createElement('div');cover.id='affine-cover';cover.style='position:fixed;inset:0;z-index:99999';document.body.append(cover);})()`);
  await keyFrame.executeJavaScript(`delete document.body.dataset.frameDoubleTrusted;undefined`);
  assert((await client.callTool({name:'double_click',arguments:{tabId:'first',frameId:crossFrame.id,elementId:1,snapshotId:frameResult.snapshotId}})).isError,'Covered rotated iframe must refuse native input');
  assert.equal(await keyFrame.executeJavaScript(`document.body.dataset.frameDoubleTrusted`),null);
  await first.webContents.executeJavaScript(`document.querySelector('#affine-cover').remove();undefined`);
  for(const transform of ['perspective(500px) rotateY(15deg)','scale(0, 1)']) {
    await first.webContents.executeJavaScript(`document.querySelector('#cross-frame').style.transform=${JSON.stringify(transform)};undefined`);
    assert((await client.callTool({name:'hover',arguments:{tabId:'first',frameId:crossFrame.id,elementId:1,snapshotId:frameResult.snapshotId}})).isError,'Unverified transformed iframe input must fail: '+transform);
  }
  await first.webContents.executeJavaScript(`document.querySelector('#cross-frame').style.transform='';undefined`);
  await keyFrame.executeJavaScript(`document.querySelector('input').addEventListener('keydown',event=>document.body.dataset.frameKeyTrusted=String(event.isTrusted));undefined`);
  const selectKey=process.platform==='darwin'?'Meta+A':'Control+A';
  const frameSelected=await client.callTool({name:'press_key',arguments:{tabId:'first',frameId:crossFrame.id,elementId:0,snapshotId:frameResult.snapshotId,key:selectKey}});assert(!frameSelected.isError,JSON.stringify(frameSelected));
  const frameKeyed=await client.callTool({name:'press_key',arguments:{tabId:'first',frameId:crossFrame.id,elementId:0,snapshotId:frameResult.snapshotId,key:'z'}});assert(!frameKeyed.isError,JSON.stringify(frameKeyed));
  assert.equal(await keyFrame.executeJavaScript(`document.querySelector('input').value`),'z','Frame-local keyboard shortcut must replace input');
  assert.equal(await keyFrame.executeJavaScript(`document.body.dataset.frameKeyTrusted`),'true');
  await checkDeclinedEdit(keyFrame, frameResult, {key:'x'});

  await keyFrame.executeJavaScript(`(()=>{const panel=document.createElement('div');panel.id='frame-scroll';panel.style='position:fixed;top:65px;left:10px;width:220px;height:65px;overflow:auto';panel.innerHTML='<div style="width:650px;height:1000px"><button aria-label="Frame scroll target">Scroll here</button></div>';panel.addEventListener('wheel',e=>document.body.dataset.frameWheelTrusted=String(e.isTrusted));document.body.append(panel);})()`);
  const wheelFramePage=content(await client.callTool({name:'find_element',arguments:{tabId:'first',frameId:crossFrame.id,label:'Frame scroll target'}}));
  await first.webContents.executeJavaScript(`(()=>{const cover=document.createElement('div');cover.id='wheel-frame-cover';cover.style='position:fixed;inset:0;background:white;z-index:99999';document.body.append(cover);})()`);
  assert((await client.callTool({name:'wheel',arguments:{tabId:'first',frameId:crossFrame.id,elementId:wheelFramePage.elementId,snapshotId:wheelFramePage.snapshotId,deltaY:100}})).isError,'Covered frame wheel must fail');
  assert.equal(await keyFrame.executeJavaScript(`document.querySelector('#frame-scroll').scrollTop`),0);
  await first.webContents.executeJavaScript(`document.querySelector('#wheel-frame-cover').remove();undefined`);
  dialog.showMessageBox=async()=>({response:0});
  assert((await client.callTool({name:'wheel',arguments:{tabId:'first',frameId:crossFrame.id,elementId:wheelFramePage.elementId,snapshotId:wheelFramePage.snapshotId,deltaY:100,deltaX:80}})).isError,'Declined frame wheel must fail');
  assert.equal(await keyFrame.executeJavaScript(`document.querySelector('#frame-scroll').scrollTop`),0);
  dialog.showMessageBox=async()=>({response:1});
  const frameWheel=await client.callTool({name:'wheel',arguments:{tabId:'first',frameId:crossFrame.id,elementId:wheelFramePage.elementId,snapshotId:wheelFramePage.snapshotId,deltaY:100,deltaX:80}});assert(!frameWheel.isError,JSON.stringify(frameWheel));
  assert.equal(await keyFrame.executeJavaScript(`document.body.dataset.frameWheelTrusted`),'true','Frame wheel must be trusted');
  const frameScroll=await keyFrame.executeJavaScript(`({x:document.querySelector('#frame-scroll').scrollLeft,y:document.querySelector('#frame-scroll').scrollTop})`);
  assert(frameScroll.x>0&&frameScroll.y>0,'Frame panel must scroll in both axes: '+JSON.stringify(frameScroll));
  await keyFrame.executeJavaScript(`document.querySelector('#frame-scroll').remove();undefined`);
  const testFrameDrag = async (frameId, native, stop = false) => {
    await native.executeJavaScript(`(()=>{const panel=document.createElement('div');panel.id='frame-drag';panel.style='position:fixed;top:10px;left:8px;background:white;z-index:100';panel.innerHTML='<div role="slider" aria-label="Frame drag source" style="display:inline-block;width:45px;height:35px;background:lightblue"></div><div role="button" aria-label="Frame drop target" style="display:inline-block;width:45px;height:35px;margin-left:35px;background:lightgreen"></div>';const source=panel.firstElementChild,dest=panel.lastElementChild;let moving=false;source.addEventListener('pointerdown',e=>{moving=true;document.body.dataset.frameDragTrusted=String(e.isTrusted)});dest.addEventListener('pointerup',e=>{if(moving)document.body.dataset.frameDropped=String(e.isTrusted);moving=false});source.addEventListener('pointerup',e=>{document.body.dataset.frameDragReleased=String(e.isTrusted);moving=false});document.body.append(panel);})()`);
    const observed=content(await client.callTool({name:'read_page',arguments:{tabId:'first',frameId}}));
    const source=observed.elements.find(el=>el.label==='Frame drag source'),destination=observed.elements.find(el=>el.label==='Frame drop target');assert(source&&destination);
    const args={tabId:'first',frameId,elementId:source.id,toElementId:destination.id,snapshotId:observed.snapshotId};
    if(stop) {
      dialog.showMessageBox=async()=>({response:0});
      assert((await client.callTool({name:'drag',arguments:args})).isError,'Declined frame drag must fail');
      assert.equal(await native.executeJavaScript(`document.body.dataset.frameDragTrusted`),null,'Declined drag must not press its source');
      dialog.showMessageBox=async()=>({response:1});
      await first.webContents.executeJavaScript(`(()=>{const cover=document.createElement('div');cover.id='drag-frame-cover';cover.style='position:fixed;inset:0;background:white;z-index:99999';document.body.append(cover);})()`);
      assert((await client.callTool({name:'drag',arguments:args})).isError,'Covered frame drag must fail');
      assert.equal(await native.executeJavaScript(`document.body.dataset.frameDragTrusted`),null,'Covered drag must not press its source');
      await first.webContents.executeJavaScript(`document.querySelector('#drag-frame-cover').remove();undefined`);
    }
    const dragged=await client.callTool({name:'drag',arguments:args});assert(!dragged.isError,JSON.stringify(dragged));
    assert.equal(await native.executeJavaScript(`document.body.dataset.frameDragTrusted`),'true');
    assert.equal(await native.executeJavaScript(`document.body.dataset.frameDropped`),'true','Frame drag must reach its destination');
    if(stop) {
      await native.executeJavaScript(`delete document.body.dataset.frameDropped;delete document.body.dataset.frameDragReleased;undefined`);
      const originalSend=first.webContents.debugger.sendCommand;let paused=false;
      first.webContents.debugger.sendCommand=function(method,params,session){if(method==='Input.dispatchMouseEvent'&&params?.type==='mouseMoved'&&params.buttons===1){paused=true;return new Promise(()=>{});}return originalSend.call(this,method,params,session);};
      try {
        const pending=client.callTool({name:'drag',arguments:args});
        for(let attempt=0;attempt<30&&!paused;attempt+=1)await sleep(50);
        assert(paused,'Frame drag must begin holding the pointer');await evaluate(`test.stop()`);assert((await pending).isError);
      } finally {first.webContents.debugger.sendCommand=originalSend;}
      await sleep(200);
      assert.equal(await native.executeJavaScript(`document.body.dataset.frameDragReleased`),'true','Stop must release frame pointer at source');
      assert.equal(await native.executeJavaScript(`document.body.dataset.frameDropped`),null,'Stop must not complete the frame drop');
    }
    await native.executeJavaScript(`(()=>{const source=document.querySelector('#frame-drag').firstElementChild,target=document.querySelector('#frame-drag').lastElementChild;source.draggable=true;source.ondragstart=event=>{window.frameHTMLStarted=event.isTrusted;event.dataTransfer.setData('text/plain','Frame HTML payload');event.dataTransfer.setData('text/html','<i>Frame HTML payload</i>');event.dataTransfer.setData('application/x-kudiumbrowser','Frame custom payload');event.dataTransfer.effectAllowed='copy';};target.ondragover=event=>{event.preventDefault();event.dataTransfer.dropEffect='copy';};target.ondrop=event=>{event.preventDefault();window.frameHTMLDrop={trusted:event.isTrusted,text:event.dataTransfer.getData('text/plain'),html:event.dataTransfer.getData('text/html'),custom:event.dataTransfer.getData('application/x-kudiumbrowser')};};})()`);
    const htmlObserved=content(await client.callTool({name:'read_page',arguments:{tabId:'first',frameId}}));
    const htmlSource=htmlObserved.elements.find(el=>el.label==='Frame drag source'),htmlTarget=htmlObserved.elements.find(el=>el.label==='Frame drop target');assert(htmlSource&&htmlTarget);
    const htmlArgs={tabId:'first',frameId,elementId:htmlSource.id,toElementId:htmlTarget.id,snapshotId:htmlObserved.snapshotId};
    const htmlFrameDrag=await client.callTool({name:'drag',arguments:htmlArgs});assert(!htmlFrameDrag.isError,JSON.stringify(htmlFrameDrag));
    assert.deepEqual(await native.executeJavaScript('frameHTMLDrop'),{trusted:true,text:'Frame HTML payload',html:'<i>Frame HTML payload</i>',custom:'Frame custom payload'});
    assert(!first.webContents.debugger.isAttached());
    await native.executeJavaScript(`delete window.frameHTMLStarted;delete window.frameHTMLDrop;undefined`);
    const originalHTMLSend=first.webContents.debugger.sendCommand;let htmlPaused=false;
    first.webContents.debugger.sendCommand=async function(method,params,...rest){const result=await originalHTMLSend.call(this,method,params,...rest);if(method==='Input.dispatchMouseEvent'&&params?.type==='mouseMoved'&&params.buttons===1&&await native.executeJavaScript('window.frameHTMLStarted===true')){htmlPaused=true;return new Promise(()=>{});}return result;};
    try {const pending=client.callTool({name:'drag',arguments:htmlArgs});for(let attempt=0;attempt<50&&!htmlPaused;attempt++)await sleep(20);assert(htmlPaused,'Frame HTML drag must start before Stop');await evaluate('test.stop()');assert((await pending).isError);}finally{first.webContents.debugger.sendCommand=originalHTMLSend;}
    await sleep(150);assert.equal(await native.executeJavaScript('window.frameHTMLDrop'),undefined,'Frame Stop must not dispatch native HTML drop');assert(!first.webContents.debugger.isAttached());
    const htmlFrameRecovery=await client.callTool({name:'drag',arguments:htmlArgs});assert(!htmlFrameRecovery.isError,JSON.stringify(htmlFrameRecovery));assert.equal((await native.executeJavaScript('frameHTMLDrop')).custom,'Frame custom payload');
    await native.executeJavaScript(`delete window.frameHTMLDrop;document.querySelector('#frame-drag').firstElementChild.addEventListener('dragstart',()=>document.querySelector('#frame-drag').lastElementChild.style.marginLeft='85px',{once:true});undefined`);
    const movedFrameDrop=await client.callTool({name:'drag',arguments:htmlArgs});assert(movedFrameDrop.isError && movedFrameDrop.content[0].text.includes('moved'),'Frame drop target movement must be refused');assert.equal(await native.executeJavaScript('window.frameHTMLDrop'),undefined);assert(!first.webContents.debugger.isAttached());
    await native.executeJavaScript(`document.querySelector('#frame-drag').lastElementChild.style.marginLeft='35px';document.querySelector('#frame-drag').lastElementChild.addEventListener('dragover',()=>document.querySelector('#frame-drag').lastElementChild.style.marginLeft='85px',{once:true});undefined`);
    const movedDuringOver=await client.callTool({name:'drag',arguments:htmlArgs});assert(movedDuringOver.isError && movedDuringOver.content[0].text.includes('moved'),'Frame target movement during native dragover must be refused before drop');assert.equal(await native.executeJavaScript('window.frameHTMLDrop'),undefined);assert(!first.webContents.debugger.isAttached());
    await native.executeJavaScript(`document.querySelector('#frame-drag').remove();undefined`);
  };
  await testFrameDrag(crossFrame.id,keyFrame,true);
  await testCanvas(crossFrame.id,keyFrame);
  const testFrameUpload=async(frameId,native,cover=false)=>{
    await native.executeJavaScript(`(()=>{const input=document.createElement('input');input.id='frame-upload';input.type='file';input.setAttribute('aria-label','Frame attachment');input.style='position:fixed;left:8px;top:4px;width:180px';input.addEventListener('change',event=>document.body.dataset.frameUploadTrusted=String(event.isTrusted));document.body.append(input);})()`);
    const page=content(await client.callTool({name:'find_element',arguments:{tabId:'first',frameId,label:'Frame attachment'}}));
    const args={tabId:'first',frameId,elementId:page.elementId,snapshotId:page.snapshotId,paths:[anotherFile]};
    if(cover){
      await first.webContents.executeJavaScript(`(()=>{const overlay=document.createElement('div');overlay.id='upload-frame-cover';overlay.style='position:fixed;inset:0;background:white;z-index:99999';document.body.append(overlay);})()`);
      assert((await client.callTool({name:'upload_files',arguments:args})).isError,'Covered iframe must reject attachment');
      assert.equal(await native.executeJavaScript(`document.querySelector('#frame-upload').files.length`),0);
      await first.webContents.executeJavaScript(`document.querySelector('#upload-frame-cover').remove();undefined`);
    }
    const result=await client.callTool({name:'upload_files',arguments:args});assert(!result.isError,JSON.stringify(result));assert.equal(content(result).files[0].name,'second.txt');


    assert.equal(await native.executeJavaScript(`document.querySelector('#frame-upload').files[0].text()`),'Second artifact');
    assert.equal(await native.executeJavaScript(`document.body.dataset.frameUploadTrusted`),'true');
    await native.executeJavaScript(`document.querySelector('#frame-upload').remove();undefined`);
    await native.executeJavaScript(`(()=>{window.hiddenFrameClicks=0;const input=document.createElement('input');input.type='file';input.id='hidden-frame-upload';input.style.display='none';document.body.append(input);const button=document.createElement('button');button.id='hidden-frame-button';button.textContent='Frame hidden chooser';button.style='position:fixed;left:8px;top:4px;width:170px;height:24px;z-index:9999';button.onclick=event=>{window.hiddenFrameClicks++;window.hiddenFrameTrusted=event.isTrusted;input.click();};document.body.append(button);})()`);
    const hiddenTarget=content(await client.callTool({name:'find_element',arguments:{tabId:'first',frameId,label:'Frame hidden chooser',role:'button'}}));
    const hiddenArgs={tabId:'first',frameId,elementId:hiddenTarget.elementId,snapshotId:hiddenTarget.snapshotId,paths:[anotherFile]};
    if(cover){
      await first.webContents.executeJavaScript(`(()=>{const overlay=document.createElement('div');overlay.id='hidden-frame-cover';overlay.style='position:fixed;inset:0;background:white;z-index:99999';document.body.append(overlay);})()`);
      assert((await client.callTool({name:'upload_files',arguments:hiddenArgs})).isError,'Covered frame must refuse chooser trigger');
      assert.equal(await native.executeJavaScript('hiddenFrameClicks'),0);
      await first.webContents.executeJavaScript(`document.querySelector('#hidden-frame-cover').remove();undefined`);
    }
    const hiddenResult=await client.callTool({name:'upload_files',arguments:hiddenArgs});assert(!hiddenResult.isError,JSON.stringify(hiddenResult));
    assert.equal(content(hiddenResult).files[0].name,'second.txt');
    assert.equal(await native.executeJavaScript('hiddenFrameTrusted'),true);
    assert.equal(await native.executeJavaScript('document.querySelector("#hidden-frame-upload").files[0].text()'),'Second artifact');
    assert(!first.webContents.debugger.isAttached());
    await native.executeJavaScript(`(()=>{const input=document.querySelector('#hidden-frame-upload');input.onchange=()=>alert('Frame selection complete');document.querySelector('#hidden-frame-button').onclick=event=>{window.hiddenFrameClicks++;window.hiddenFrameTrusted=event.isTrusted;if(confirm('Attach frame artifact?'))input.click();};})()`);
    const confirmTarget=content(await client.callTool({name:'find_element',arguments:{tabId:'first',frameId,label:'Frame hidden chooser',role:'button'}}));
    const confirmArgs={...hiddenArgs,elementId:confirmTarget.elementId,snapshotId:confirmTarget.snapshotId,paths:[uploadPath]};
    const frameConfirmResult=await client.callTool({name:'upload_files',arguments:confirmArgs});assert(!frameConfirmResult.isError,JSON.stringify(frameConfirmResult));
    const frameConfirm=content(frameConfirmResult);assert(frameConfirm.pending && frameConfirm.dialog.type==='confirm');
    assert.equal(frameConfirm.dialog.url,native.url,'Chooser dialog must identify the child frame destination');
    const frameAlertResult=await client.callTool({name:'handle_dialog',arguments:{tabId:'first',dialogId:frameConfirm.dialog.id,accept:true}});assert(!frameAlertResult.isError,JSON.stringify(frameAlertResult));
    const frameAlert=content(frameAlertResult);assert(frameAlert.pending && frameAlert.dialog.type==='alert');
    assert.equal(frameAlert.dialog.url,native.url);
    const frameReceipt=await client.callTool({name:'handle_dialog',arguments:{tabId:'first',dialogId:frameAlert.dialog.id,accept:true}});assert(!frameReceipt.isError,JSON.stringify(frameReceipt));
    assert.equal(content(frameReceipt).files[0].name,'agent-artifact.txt');
    assert.equal(await native.executeJavaScript('document.querySelector("#hidden-frame-upload").files[0].text()'),'Agent upload fixture');
    assert(!first.webContents.debugger.isAttached(),'Frame chooser/dialog completion must release sessions');
    const beforeStopClicks=await native.executeJavaScript('hiddenFrameClicks');
    const stopTarget=content(await client.callTool({name:'find_element',arguments:{tabId:'first',frameId,label:'Frame hidden chooser',role:'button'}}));
    const stoppedFrameConfirm=content(await client.callTool({name:'upload_files',arguments:{...confirmArgs,elementId:stopTarget.elementId,snapshotId:stopTarget.snapshotId}}));assert(stoppedFrameConfirm.pending);
    await evaluate('test.stop()');await sleep(100);
    assert(!first.webContents.debugger.isAttached(),'Frame Stop must release chooser/dialog sessions');
    assert.equal(await native.executeJavaScript('hiddenFrameClicks'),beforeStopClicks+1,'Stop must never replay the triggering button');
    assert.equal(await native.executeJavaScript('document.querySelector("#hidden-frame-upload").files[0].text()'),'Agent upload fixture','Frame Stop must preserve earlier selection');
    assert((await client.callTool({name:'handle_dialog',arguments:{tabId:'first',dialogId:stoppedFrameConfirm.dialog.id,accept:true}})).isError,'Stopped frame dialog must reject stale response');
    await native.executeJavaScript(`(()=>{const input=document.querySelector('#hidden-frame-upload');input.onchange=null;document.querySelector('#hidden-frame-button').onclick=()=>input.click();})()`);
    const recoveryTarget=content(await client.callTool({name:'find_element',arguments:{tabId:'first',frameId,label:'Frame hidden chooser',role:'button'}}));
    const frameRecovery=await client.callTool({name:'upload_files',arguments:{...hiddenArgs,elementId:recoveryTarget.elementId,snapshotId:recoveryTarget.snapshotId}});assert(!frameRecovery.isError,JSON.stringify(frameRecovery));
    assert.equal(await native.executeJavaScript('document.querySelector("#hidden-frame-upload").files[0].text()'),'Second artifact','Fresh frame chooser must recover after Stop');
    await native.executeJavaScript(`document.querySelector('#hidden-frame-upload').webkitdirectory=true;undefined`);
    const folderFrameTarget=content(await client.callTool({name:'find_element',arguments:{tabId:'first',frameId,label:'Frame hidden chooser',role:'button'}}));
    const frameFolderResult=await client.callTool({name:'upload_files',arguments:{...hiddenArgs,elementId:folderFrameTarget.elementId,snapshotId:folderFrameTarget.snapshotId,paths:[uploadFolder]}});assert(!frameFolderResult.isError,JSON.stringify(frameFolderResult));
    assert.equal(content(frameFolderResult).files.length,3);
    assert(content(frameFolderResult).files.some(file=>file.relativePath==='upload-tree/nested/second.txt'));
    assert.equal(await native.executeJavaScript(`Array.from(document.querySelector('#hidden-frame-upload').files).find(file=>file.webkitRelativePath==='upload-tree/nested/second.txt').text()`),'Folder second');
    assert(!first.webContents.debugger.isAttached(),'Frame directory enumeration must release all sessions');
    await native.executeJavaScript(`document.querySelector('#hidden-frame-upload').remove();document.querySelector('#hidden-frame-button').remove();undefined`);

  };
  await testFrameUpload(crossFrame.id,keyFrame,true);

  assert((await client.callTool({name:'click',arguments:{tabId:'first',frameId:crossFrame.id,elementId:1,snapshotId:framePage.snapshotId}})).isError,'Stale frame snapshot must fail');
  assert((await client.callTool({name:'read_page',arguments:{tabId:'first',frameId:'missing-frame'}})).isError);
  const nativeFrame=first.webContents.mainFrame.framesInSubtree.find(frame=>frame.url===frameURL);
  if(process.argv.includes('--oop-frames')) assert.notEqual(nativeFrame.processId,first.webContents.mainFrame.processId,'Fixture must use a separate renderer process');
  await nativeFrame.executeJavaScript(`(()=>{const frame=document.createElement('iframe');frame.src=${JSON.stringify(frameURL+'nested')};document.body.append(frame);})()`);
  for(let attempt=0;attempt<30&&!first.webContents.mainFrame.framesInSubtree.some(frame=>frame.url===frameURL+'nested');attempt+=1) await sleep(100);
  const nestedFrames=content(await client.callTool({name:'list_frames',arguments:{tabId:'first'}}));const nestedFrame=nestedFrames.find(frame=>frame.url===frameURL+'nested');assert(nestedFrame);assert.equal(nestedFrame.parentId,crossFrame.id);
  const nestedPage=content(await client.callTool({name:'read_page',arguments:{tabId:'first',frameId:nestedFrame.id}}));assert.equal(nestedPage.elements[0].label,'Frame input');
  const nestedNative=first.webContents.mainFrame.framesInSubtree.find(frame=>frame.url===frameURL+'nested');
  await nativeFrame.executeJavaScript(`document.querySelector('iframe').style='position:fixed;top:75px;left:15px;width:250px;height:60px';undefined`);
  await nestedNative.executeJavaScript(`document.querySelector('button').addEventListener('mousemove',event=>document.body.dataset.nestedHover=String(event.isTrusted));undefined`);
  const nestedHover=await client.callTool({name:'hover',arguments:{tabId:'first',frameId:nestedFrame.id,elementId:1,snapshotId:nestedPage.snapshotId}});assert(!nestedHover.isError,JSON.stringify(nestedHover));
  assert.equal(await nestedNative.executeJavaScript(`document.body.dataset.nestedHover`),'true','Nested frame hover must translate both iframe offsets');
  await first.webContents.executeJavaScript(`document.querySelector('#cross-frame').style.transform='translate(20px, 12px) rotate(8deg) scale(0.85, 1.1)';undefined`);
  await nativeFrame.executeJavaScript(`document.querySelector('iframe').style.transform='translate(7px, 3px) skewX(10deg) scale(0.9, 0.8)';undefined`);
  await nestedNative.executeJavaScript(`delete document.body.dataset.nestedHover;undefined`);
  const nestedScaled=await client.callTool({name:'hover',arguments:{tabId:'first',frameId:nestedFrame.id,elementId:1,snapshotId:nestedPage.snapshotId}});
  assert(!nestedScaled.isError,'Nested scaled ancestor input must complete: '+JSON.stringify(nestedScaled));
  assert.equal(await nestedNative.executeJavaScript(`document.body.dataset.nestedHover`),'true','Nested scale mapping must reach the actual target');
  await first.webContents.executeJavaScript(`document.querySelector('#cross-frame').style.transform='';undefined`);
  await nativeFrame.executeJavaScript(`document.querySelector('iframe').style.transform='';undefined`);
  await nestedNative.executeJavaScript(`(()=>{const panel=document.createElement('div');panel.id='nested-scroll';panel.style='position:fixed;inset:0;overflow:auto';panel.innerHTML='<div style="height:1000px"><button aria-label="Nested scroll target">Nested scroll</button></div>';panel.addEventListener('wheel',e=>document.body.dataset.nestedWheelTrusted=String(e.isTrusted));document.body.append(panel);})()`);
  const nestedWheelPage=content(await client.callTool({name:'find_element',arguments:{tabId:'first',frameId:nestedFrame.id,label:'Nested scroll target'}}));
  const nestedWheel=await client.callTool({name:'wheel',arguments:{tabId:'first',frameId:nestedFrame.id,elementId:nestedWheelPage.elementId,snapshotId:nestedWheelPage.snapshotId,deltaY:100}});assert(!nestedWheel.isError,JSON.stringify(nestedWheel));
  assert.equal(await nestedNative.executeJavaScript(`document.body.dataset.nestedWheelTrusted`),'true');
  assert(await nestedNative.executeJavaScript(`document.querySelector('#nested-scroll').scrollTop>0`),'Nested frame panel must scroll');
  await nestedNative.executeJavaScript(`document.querySelector('#nested-scroll').remove();undefined`);
  await testFrameDrag(nestedFrame.id,nestedNative);
  await testFrameUpload(nestedFrame.id,nestedNative);
  const refreshedNested=content(await client.callTool({name:'read_page',arguments:{tabId:'first',frameId:nestedFrame.id}}));
  assert(!(await client.callTool({name:'type',arguments:{tabId:'first',frameId:nestedFrame.id,elementId:0,snapshotId:refreshedNested.snapshotId,text:'Nested worked'}})).isError);
  await first.webContents.executeJavaScript(`document.querySelector('#cross-frame').remove()`);
  assert((await client.callTool({name:'read_page',arguments:{tabId:'first',frameId:crossFrame.id}})).isError,'Removed frame must fail');

  const coverPage=content(await client.callTool({name:'read_page',arguments:{tabId:'first'}}));
  await first.webContents.executeJavaScript(`(()=>{const overlay=document.createElement('div');overlay.id='cover';overlay.style='position:fixed;inset:0;z-index:99999;background:white';document.body.append(overlay);})()`);
  assert((await client.callTool({name:'double_click',arguments:{tabId:'first',elementId:pointer.id,snapshotId:coverPage.snapshotId}})).isError,'Covered target must fail');
  await first.webContents.executeJavaScript(`document.querySelector('#cover').remove()`);
  await first.webContents.executeJavaScript(`setTimeout(()=>{const button=document.createElement('button');button.id='delayed';button.textContent='Delayed action';button.onclick=()=>{document.body.dataset.waitClicked='yes'};document.body.append(button);},300);undefined`);
  assert((await client.callTool({name:'wait_until',arguments:{tabId:'first',label:'Delayed action',format:'unknown'}})).isError);
  const delayed=await client.callTool({name:'wait_until',arguments:{tabId:'first',label:'Delayed action',timeoutMs:2000,format:'compact'}});assert(!delayed.isError);assert.equal(content(delayed).format,'compact');assert(content(delayed).elements.every(element=>element.tag==='CANVAS'||!element.bounds));
  const waitedPage=content(delayed);assert(waitedPage.snapshotId);assert(waitedPage.elements.some(element=>element.label==='Delayed action'));
  const delayedTarget=waitedPage.elements.find(element=>element.label==='Delayed action');
  assert(!(await client.callTool({name:'click',arguments:{tabId:'first',elementId:delayedTarget.id,snapshotId:waitedPage.snapshotId}})).isError,'Compact wait snapshot must drive the next action');
  assert.equal(await first.webContents.executeJavaScript('document.body.dataset.waitClicked'),'yes');
  await first.webContents.executeJavaScript(`document.querySelector('#delayed').insertAdjacentHTML('afterend','<button id="duplicate">Delayed action</button>')`);
  assert((await client.callTool({name:'wait_until',arguments:{tabId:'first',label:'Delayed action',timeoutMs:1000}})).isError,'Ambiguous labels must fail');
  await first.webContents.executeJavaScript(`document.querySelector('#duplicate').remove();setTimeout(()=>history.pushState({},'',location.pathname+'#done'),200);undefined`);
  const waitedURL=await client.callTool({name:'wait_until',arguments:{tabId:'first',url:url+'#done',timeoutMs:2000}});assert(!waitedURL.isError);assert.equal(content(waitedURL).url,url+'#done');
  assert((await client.callTool({name:'wait_until',arguments:{tabId:'first',label:'Missing control',timeoutMs:200}})).isError,'Unmet condition must time out');
  await first.webContents.executeJavaScript(`history.replaceState({},'',location.pathname)`);
  assert((await client.callTool({name:'forward',arguments:{tabId:'first'}})).isError,'Missing forward history must fail');
  assert(!(await client.callTool({name:'navigate',arguments:{tabId:'first',url:url+'second'}})).isError);
  const previous=await client.callTool({name:'back',arguments:{tabId:'first'}});assert(!previous.isError);assert.equal(content(previous).url,url);
  const next=await client.callTool({name:'forward',arguments:{tabId:'first'}});assert(!next.isError);assert.equal(content(next).url,url+'second');
  assert(!(await client.callTool({name:'reload',arguments:{tabId:'first'}})).isError);
  assert.equal(await first.webContents.executeJavaScript(`document.querySelector('p').textContent`),'Ready','Reload must restore initial document');
  assert(!(await client.callTool({name:'navigate',arguments:{tabId:'first',url}})).isError);
  await client.callTool({name:'read_page',arguments:{tabId:'first'}});
  assert(!(await client.callTool({name:'type',arguments:{tabId:'first',elementId:0,text:'MCP worked'}})).isError);
  assert((await client.callTool({name:'hand_off',arguments:{reason:''}})).isError);
  const handedOff=await client.callTool({name:'hand_off',arguments:{reason:'Complete login in the current tab.'}});assert(!handedOff.isError,JSON.stringify(handedOff));assert(content(handedOff).paused);
  assert((await evaluate(`test.mcp('status')`)).paused);
  assert((await client.callTool({name:'read_page',arguments:{tabId:'first'}})).isError,'External tools must stay paused until human Resume');
  await evaluate('test.resume()');assert(!(await client.callTool({name:'list_tabs',arguments:{}})).isError);assert(!(await client.callTool({name:'read_page',arguments:{tabId:'first'}})).isError);
  if(process.argv.includes('--targeting-only')) {
    await client.close();await dispose();host.close();frameSite?.close();await new Promise(resolve=>site.close(resolve));
    console.log('PASS: real MCP isolated-world targets, stale snapshots, approval-time changes shadow-root input, native hover/double click, keyboard chords and navigation');app.quit();return;
  }
  await sleep(150);
  const screenshot=await client.callTool({name:'screenshot',arguments:{tabId:'first',imageFormat:'png'}});assert.equal(screenshot.content[0].type,'image',JSON.stringify(screenshot.content));assert(screenshot.content[0].data.startsWith('iVBOR'));
  const originalCapture=first.webContents.capturePage;
  const originalSend=first.webContents.debugger.sendCommand;
  let captureStarted=false;
  first.webContents.capturePage=async()=>{throw new Error('Force protocol fallback');};
  first.webContents.debugger.sendCommand=function(method,params){
    if(method==='Page.captureScreenshot'){captureStarted=true;return new Promise(()=>{});}
    return originalSend.call(this,method,params);
  };
  const stalledCapture=client.callTool({name:'screenshot',arguments:{tabId:'first'}});
  for(let attempt=0;attempt<30&&!captureStarted;attempt+=1) await sleep(50);
  assert(captureStarted,'Protocol capture must begin');
  await evaluate(`test.stop()`);
  assert((await stalledCapture).isError,'Stop must release a stalled screenshot request');
  assert(!first.webContents.debugger.isAttached(),'Stop must release protocol ownership');
  first.webContents.capturePage=originalCapture;
  first.webContents.debugger.sendCommand=originalSend;
  const recoveredCapture=await client.callTool({name:'screenshot',arguments:{tabId:'first'}});
  assert.equal(recoveredCapture.content[0].type,'image','Capture must recover after Stop');
  const created=content(await client.callTool({name:'new_tab',arguments:{tabId:'first',url}}));assert.equal(views.get(created.tabId).webContents.session,first.webContents.session);
  dialog.showMessageBox=async()=>({response:0});
  assert((await client.callTool({name:'close_tab',arguments:{tabId:created.tabId}})).isError,'Declined close must preserve the tab');assert(views.has(created.tabId));
  tabs.find(tab=>tab.id===created.tabId).pinned=true;
  dialog.showMessageBox=async()=>({response:1});
  assert((await client.callTool({name:'close_tab',arguments:{tabId:created.tabId}})).isError,'Pinned tab must be protected');assert(views.has(created.tabId));
  tabs.find(tab=>tab.id===created.tabId).pinned=false;
  const closed=await client.callTool({name:'close_tab',arguments:{tabId:created.tabId}});assert(!closed.isError);assert.equal(content(closed).closed,true);assert(!views.has(created.tabId));
  assert(!(await client.callTool({name:'select_tab',arguments:{tabId:'first'}})).isError);
  // Cancellation closes a pending approval and prevents its action.
  let pendingApproval;dialog.showMessageBox=(_owner,options)=>new Promise(resolve=>{pendingApproval=resolve;options.signal.addEventListener('abort',()=>resolve({response:0}),{once:true});});
  await client.callTool({name:'read_page',arguments:{tabId:'first'}});
  const pending=client.callTool({name:'type',arguments:{tabId:'first',elementId:0,text:'must not happen'}});
  for(let attempt=0;attempt<30&&!pendingApproval;attempt+=1) await sleep(50);
  assert(pendingApproval);assert((await client.callTool({name:'list_tabs',arguments:{}})).isError,'The same session must not overlap requests');
  await evaluate(`test.stop()`);assert((await pending).isError);
  assert.equal(await first.webContents.executeJavaScript(`document.querySelector('input').value`),'MCP worked');
  const stdio=await evaluate(`test.mcp('stdio')`);const stored=stdio.mcpServers.kudiumbrowser.args[1];assert(fs.existsSync(stored));
  const bridgeClient=new Client({name:'stdio-test',version:'1'},{capabilities:{}});
  // Electron embeds Node, but use the installed Node executable for this bridge.
  await bridgeClient.connect(new StdioClientTransport({command:'node',args:[path.resolve('mcp/kudiumbrowser-mcp.cjs'),stored]}));
  assert.deepEqual((await bridgeClient.listTools()).tools.map(tool=>tool.name).sort(),listed.tools.map(tool=>tool.name).sort(),'stdio exposes the same tools as HTTP');await bridgeClient.close();
  await client.close();
  await evaluate(`test.mcp('update',{enabled:true,port:${port},rotate:true})`);
  assert.equal((await fetch(connection.url,{method:'POST',headers:{...connection.headers,'Content-Type':'application/json'},body:'{}'})).status,401);
  await evaluate(`test.mcp('update',{enabled:false,port:${port}})`);assert(!(await evaluate(`test.mcp('status')`)).running);
  assert(!(await evaluate(`test.settings()`)).hasKey,'External control must never require an AI API key');
  dispose();views.forEach(view=>view.webContents.close());host.destroy();site.close();frameSite?.close();
  fs.writeSync(1, 'PASS: MCP handshake/tools/resource, no model API key, real page actions/approvals, PNG screenshot, shared-session tab, stdio bridge, per-session request lock, Stop, local auth/origin/host limits, size limit and token revocation.\n');
  fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});app.exit(0);
})().catch(error=>{console.error(error);dispose?.();host?.destroy();site?.close();frameSite?.close();app.exit(1);});
