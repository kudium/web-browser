module.exports = async ({client,host,first,url,root,content,downloadManager}) => {
  const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path');
  const {ipcMain,dialog} = require('electron');
  const invoke = (name,...args) => ipcMain._invokeHandlers.get(name)({sender:host.webContents,senderFrame:host.webContents.mainFrame},...args);
  const call = (name,args) => client.callTool({name,arguments:{tabId:'first',...args}});
  await invoke('ai-permissions','full');
  const start = content(await call('download_file',{url:url+'ai-download'}));
  assert(start.downloadId && start.aiManaged, JSON.stringify(start));
  const file = content(await call('get_download',{downloadId:start.downloadId,timeoutMs:30000}));
  assert(file.available && file.aiManaged && !file.awaitingSaveLocation, JSON.stringify(file));
  assert(file.file.path.startsWith(path.join(root,'ai-downloads')+path.sep));
  assert.equal(fs.readFileSync(file.file.path,'utf8'),'Downloaded agent artifact');
  const read = content(await call('read_download',{downloadId:start.downloadId,maxText:10}));
  assert.equal(read.text,'Downloaded'); assert.equal(read.nextOffset,10); assert(read.untrusted);
  const rest = content(await call('read_download',{downloadId:start.downloadId,offset:10}));
  assert.equal(rest.text,' agent artifact'); assert.equal(rest.nextOffset,null);
  assert((await call('read_download',{downloadId:'unowned-id'})).isError);
  assert((await call('read_download',{downloadId:start.downloadId,offset:-1})).isError);
  const next = content(await call('download_file',{url:url+'ai-download'}));
  const second = content(await call('get_download',{downloadId:next.downloadId,timeoutMs:30000}));
  assert.notEqual(file.file.path,second.file.path,'Repeated filenames cannot overwrite a prior output');
  // Ordinary approved page clicks use the same manager and destination policy.
  await first.webContents.executeJavaScript(`document.body.insertAdjacentHTML('beforeend','<a href="/ai-download" download>Download owned file</a>')`);
  const before = new Set(downloadManager.getDownloadsForContents(first.webContents).map(record=>record.id));
  const page = content(await call('read_page',{})); const link=page.elements.find(element=>element.label==='Download owned file'); assert(link);
  assert(!(await call('click',{elementId:link.id,snapshotId:page.snapshotId})).isError);
  let clicked;
  for(let i=0;i<100 && !clicked;i++) {clicked=downloadManager.getDownloadsForContents(first.webContents).find(record=>!before.has(record.id));if(!clicked)await new Promise(resolve=>setTimeout(resolve,20));}
  assert(clicked?.aiManaged && !clicked.awaitingSaveLocation,'Approved clicks save without another Save dialog');
  await call('get_download',{downloadId:clicked.id,timeoutMs:30000});
  // Observe a new download from page code while the agent waits for its event.
  const waitingEvent=call('wait_event',{event:'download',timeoutMs:5000});
  await new Promise(resolve=>setTimeout(resolve,100));
  // Simulate the human's save destination for this page-authored download.
  first.webContents.session.once('will-download',(_event,item)=>item.setSavePath(path.join(root,'event-download.txt')));
  await first.webContents.executeJavaScript('document.querySelector("a[download]").click();undefined');
  const downloadEvent=content(await waitingEvent);
  assert.equal(downloadEvent.event,'download');assert(downloadEvent.downloadId);
  const eventFile=content(await call('get_download',{downloadId:downloadEvent.downloadId,timeoutMs:30000}));
  assert(eventFile.available && !eventFile.aiManaged && !eventFile.awaitingSaveLocation,'Observation does not authorize AI-managed saving');
  const deleted = content(await call('control_download',{downloadId:start.downloadId,action:'delete'}));
  assert(deleted.deleted && !fs.existsSync(file.file.path));
  assert((await call('read_download',{downloadId:start.downloadId})).isError);
  const savedIds = downloadManager.getDownloadsForContents(first.webContents).map(record=>record.id);
  const pending = call('download_file',{url:url+'ai-download-delayed'});
  await new Promise(resolve=>setTimeout(resolve,100));
  await invoke('ai-stop');
  assert((await pending).isError,'Stop cancels a download waiting for response headers');
  await new Promise(resolve=>setTimeout(resolve,600));
  assert.deepEqual(downloadManager.getDownloadsForContents(first.webContents).map(record=>record.id),savedIds,'A late response cannot create an unapproved download or Save dialog');
  await invoke('ai-permissions','ask');
  let reviews=0;dialog.showMessageBox=async()=>{reviews++;return {response:0};};
  const declined = await call('download_file',{url:url+'ai-download'});
  let denied = declined.isError;
  if (!denied) {
    let operation=content(declined);
    assert(operation.pending && operation.operationId, JSON.stringify(operation));
    const operationId=operation.operationId;
    for(let i=0;i<100 && operation.pending;i++) {
      await new Promise(resolve=>setTimeout(resolve,20));
      operation=content(await client.callTool({name:'get_operation',arguments:{operationId}}));
    }
    denied=!!operation.error;
  }
  assert(denied && reviews===1,'Download creation retains Ask-first permission review');
  assert.deepEqual(downloadManager.getDownloadsForContents(first.webContents).map(record=>record.id),savedIds,'Denied requests create no download');
  console.log('PASS: real AI downloads bypass the Save picker only after authorization; download events, unique files, read pagination, click downloads, owned deletion, delayed-response Stop and declined requests are verified.');
};
