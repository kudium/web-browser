// Real MCP/Electron controls, using private fictional bytes and disposable pages.
const assert = require('assert');
const {ipcMain,dialog} = require('electron');
const {createHash} = require('crypto');
const {Client} = require('@modelcontextprotocol/sdk/client/index.js');
const {StreamableHTTPClientTransport} = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
module.exports = async ({client,host,tabs,views,first,url,connection,content}) => {
  const native=first.webContents, originalDialog=dialog.showMessageBox;
  const permissions=mode=>ipcMain._invokeHandlers.get('ai-permissions')({sender:host.webContents,senderFrame:host.webContents.mainFrame},mode);
  const call=async(name,args)=>{
    let response=await client.callTool({name,arguments:args});
    const block=response.content.find(item=>item.type==='text');
    let value;try {value=JSON.parse(block.text);}catch{throw new Error(block.text);}
    if(value.pending&&value.operationId) {
      const id=value.operationId;
      for(let i=0;i<200&&value.pending;i++) {
        await new Promise(resolve=>setTimeout(resolve,20));
        value=content(await client.callTool({name:'get_operation',arguments:{operationId:id}}));
      }
      assert(!value.pending,'operation settles');assert(!value.error,value.error);return value.result;
    }
    assert(!response.isError,JSON.stringify(response));return value;
  };
  const denied=async(name,args)=>{
    const response=await client.callTool({name,arguments:args});
    if(response.isError) return;
    let value=content(response);
    if(value.pending&&value.operationId) {
      const id=value.operationId;
      for(let i=0;i<200&&value.pending;i++){await new Promise(resolve=>setTimeout(resolve,20));value=content(await client.callTool({name:'get_operation',arguments:{operationId:id}}));}
      assert(value.error||value.result?.ok===false,JSON.stringify(value));return;
    }
    assert(value.ok===false,JSON.stringify(value));
  };
  const bytes=Buffer.from('Private upload fixture\n'), sha256=createHash('sha256').update(bytes).digest('hex');
  const stage=async()=>{
    const start=await call('stage_upload',{uploadAction:'start',name:'private-fixture.txt'});
    await call('stage_upload',{uploadAction:'append',uploadId:start.uploadId,offset:0,data:bytes.toString('base64')});
    const ready=await call('stage_upload',{uploadAction:'finish',uploadId:start.uploadId,size:bytes.length,sha256});assert(ready.ready);
    return start.uploadId;
  };
  let challenger;
  try {
    dialog.showMessageBox=async()=>({response:1,checkboxChecked:false});await permissions('full');
    const uploadId=await stage();
    await native.executeJavaScript(`document.body.innerHTML='<input id="private-upload" type="file" style="display:none" aria-label="Private attachment"><button id="choose">Choose attachment</button>';document.querySelector('input').onchange=e=>window.uploadTrusted=e.isTrusted;document.querySelector('button').onclick=()=>document.querySelector('input').click();undefined`);
    const args={tabId:'first',selector:'css=#private-upload',uploadIds:[uploadId]};
    let receipt=await call('upload_files',args);assert.equal(receipt.files[0].name,'private-fixture.txt');
    assert.equal(await native.executeJavaScript('document.querySelector("input").files[0].text()'),bytes.toString());
    assert.equal(await native.executeJavaScript('window.uploadTrusted'),true);
    const read=await call('read_page',{tabId:'first'});assert(!read.elements.some(element=>element.label==='Private attachment'),'ordinary snapshots still omit hidden file inputs');
    // Visible picker/button path remains supported.
    receipt=await call('upload_files',{...args,selector:'css=#choose'});assert.equal(receipt.files[0].name,'private-fixture.txt');
    await denied('upload_files',{...args,selector:'css=#missing'});
    await native.executeJavaScript('document.querySelector("input").disabled=true;undefined');await denied('upload_files',args);
    await native.executeJavaScript('document.querySelector("input").disabled=false;document.body.append(document.querySelector("input").cloneNode());undefined');
    await denied('upload_files',{...args,selector:'css=input[type=file]'});
    await native.executeJavaScript('document.querySelector("input").remove();undefined');
    const script=await call('run_script',{tabId:'first',intent:'Attach private fixture with Page API',source:`const s=await session();return await s.page().upload('css=#private-upload',{uploadIds:[${JSON.stringify(uploadId)}]});`});
    assert(script.ok,script.error);assert.equal(script.value.files[0].name,'private-fixture.txt');
    // Open shadow root input uses the existing selector traversal.
    await native.executeJavaScript(`(()=>{const host=document.createElement('div');host.id='upload-shadow';host.attachShadow({mode:'open'}).innerHTML='<input id="shadow-file" type="file" hidden>';document.body.append(host);})()`);
    receipt=await call('upload_files',{...args,selector:'css=#shadow-file'});assert.equal(receipt.fileCount,1);
    // srcdoc and cross-process hidden inputs.
    await native.executeJavaScript(`(()=>{const frame=document.createElement('iframe');frame.name='hidden-srcdoc';frame.srcdoc='<input id="frame-file" type="file" hidden>';document.body.append(frame);const cross=document.createElement('iframe');cross.name='hidden-cross';cross.src=${JSON.stringify(url.replace('127.0.0.1','localhost'))};document.body.append(cross);})()`);
    await new Promise(resolve=>setTimeout(resolve,250));
    const frames=await call('list_frames',{tabId:'first'});
    const srcdoc=frames.find(frame=>frame.name==='hidden-srcdoc');assert(srcdoc&&srcdoc.url==='about:srcdoc');
    receipt=await call('upload_files',{...args,frameId:srcdoc.id,selector:'css=#frame-file'});assert.equal(receipt.fileCount,1);
    const frameScript=await call('run_script',{tabId:'first',intent:'Attach private fixture in srcdoc',source:`const s=await session();return await s.page().frame(${JSON.stringify(srcdoc.id)}).upload('css=#frame-file',{uploadIds:[${JSON.stringify(uploadId)}]});`});
    assert(frameScript.ok,frameScript.error);assert.equal(frameScript.value.fileCount,1);
    await denied('upload_files',{...args,frameId:'missing-frame'});
    const cross=frames.find(frame=>frame.name==='hidden-cross');assert(cross&&cross.url.startsWith('http://localhost'));
    const made=await call('evaluate',{tabId:'first',frameId:cross.id,intent:'Prepare fictional hidden upload',source:'const input=document.createElement("input");input.id="cross-file";input.type="file";input.hidden=true;document.body.append(input);return true'});assert(made.ok,made.error);
    receipt=await call('upload_files',{...args,frameId:cross.id,selector:'css=#cross-file'});assert.equal(receipt.fileCount,1);
    // Standard denial and replacement during approval prevent attachment.
    await permissions('standard');dialog.showMessageBox=async()=>({response:0,checkboxChecked:false});
    await denied('upload_files',{...args,selector:'css=#shadow-file'});
    await native.executeJavaScript('document.querySelector("input").value="";undefined');
    dialog.showMessageBox=async()=>{await native.executeJavaScript('document.querySelector("input").replaceWith(document.querySelector("input").cloneNode());undefined');return {response:1,checkboxChecked:false};};
    await denied('upload_files',args);assert.equal(await native.executeJavaScript('document.querySelector("input").files.length'),0);
    dialog.showMessageBox=async()=>({response:1,checkboxChecked:false});await permissions('full');
    receipt=await call('upload_files',args);assert.equal(receipt.fileCount,1);
    const ownTab=(await call('list_tabs',{})).find(tab=>tab.id==='first');
    await call('set_scope',{groupId:ownTab.groupId});
    tabs.push({id:'foreign-upload',name:'Foreign upload',url,icon:'',sessionId:'foreign-upload'});
    const scoped=await client.callTool({name:'upload_files',arguments:{...args,tabId:'foreign-upload'}});
    assert(scoped.isError && /scope/i.test(scoped.content[0].text),JSON.stringify(scoped));
    tabs.pop();await call('set_scope',{groupId:null});
    // Private upload handles cannot cross authenticated sessions.
    challenger=new Client({name:'Upload challenger',version:'1'},{capabilities:{}});
    const transport=new StreamableHTTPClientTransport(new URL(connection.url),{requestInit:{headers:connection.headers}});await challenger.connect(transport);
    assert((await challenger.callTool({name:'upload_files',arguments:args})).isError);
    assert(!(await challenger.callTool({name:'read_page',arguments:{tabId:'first'}})).isError,'completed uploads release their tab claim');
    // Real native pointer and keyboard input supplies trusted events.
    await native.executeJavaScript(`document.body.innerHTML='<button id="trusted-button" style="position:fixed;left:20px;top:20px;width:180px;height:35px">Trusted target</button><input id="trusted-input" aria-label="Trusted text" style="position:fixed;left:20px;top:70px">';document.querySelector('button').onclick=e=>window.clickTrusted=e.isTrusted;document.querySelector('input').onkeydown=e=>window.keyTrusted=e.isTrusted;document.querySelector('input').oninput=e=>window.inputTrusted=e.isTrusted;undefined`);
    const target=await call('find_element',{tabId:'first',selector:'css=#trusted-button'});
    await call('click_at',{tabId:'first',elementId:target.elementId,snapshotId:target.snapshotId,x:10,y:10});assert.equal(await native.executeJavaScript('window.clickTrusted'),true);
    await native.executeJavaScript('document.querySelector("input").focus();undefined');
    await call('press_key',{tabId:'first',key:'x'});assert.equal(await native.executeJavaScript('window.keyTrusted'),true);
    await call('type',{tabId:'first',selector:'css=#trusted-input',text:'native text',mode:'insert'});assert.equal(await native.executeJavaScript('window.inputTrusted'),true);
    const screenshot=await client.callTool({name:'screenshot',arguments:{tabId:'first'}});assert(screenshot.content.some(block=>block.type==='image'));
    // Website dialog retains a legitimate lock until answered, then releases it.
    await native.executeJavaScript(`document.querySelector('button').onclick=()=>{window.dialogAnswered=confirm('Fictional confirmation');};undefined`);
    const pending=await call('click',{tabId:'first',selector:'css=#trusted-button'});assert(pending.pending&&pending.dialog);
    assert((await challenger.callTool({name:'read_page',arguments:{tabId:'first'}})).isError,'pending website dialog owns the tab');
    await call('handle_dialog',{tabId:'first',dialogId:pending.dialog.id,accept:true});assert.equal(await native.executeJavaScript('window.dialogAnswered'),true);
    assert(!(await challenger.callTool({name:'read_page',arguments:{tabId:'first'}})).isError,'answered website dialog releases the claim');
    console.log('PASS: private stage transfer, hidden uploads in main/shadow/srcdoc/OOPIF, picker and Page API paths, denial/replacement/ambiguity, session isolation, trusted native input, screenshots, dialogs and released tab claims.');
  } finally {if(challenger)await challenger.close();dialog.showMessageBox=originalDialog;}
};
