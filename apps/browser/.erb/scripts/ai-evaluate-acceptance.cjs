const assert = require('assert');
const {ipcMain,dialog} = require('electron');
const fs = require('fs');
const path = require('path');
// Real Electron + MCP, fictional compose content. Does not send email.
module.exports = async ({client,host,tabs,first,url,root,content}) => {
  const native=first.webContents, original=dialog.showMessageBox;
  const permissions=mode=>ipcMain._invokeHandlers.get('ai-permissions')({sender:host.webContents,senderFrame:host.webContents.mainFrame},mode);
  let prompts=[];
  const allow=()=>{dialog.showMessageBox=async(_host,options)=>{prompts.push(options);return {response:1,checkboxChecked:false};};};
  const call=async(source,args,extra={})=>{
    let result=content(await client.callTool({name:'evaluate',arguments:{tabId:'first',source,intent:'Verify page evaluation',...(args===undefined?{}:{args}),...extra}}));
    if(result.pending && result.operationId) {
      const operationId=result.operationId;
      for(let i=0;i<100&&result.pending;i++) {
        await new Promise(resolve=>setTimeout(resolve,20));
        result=content(await client.callTool({name:'get_operation',arguments:{operationId}}));
      }
      assert(!result.pending);assert(!result.error,result.error);result=result.result;
    }
    return result;
  };
  try {
    allow();await permissions('full');
    const schema=(await client.listTools()).tools.find(tool=>tool.name==='evaluate');assert(schema);
    assert.deepEqual(schema.inputSchema.required,['tabId','source','intent']);assert.equal(schema.inputSchema.properties.timeoutMs.default,10000);
    let result=await call('return document.title');assert(result.ok,result.error);assert.equal(result.value,await native.executeJavaScript('document.title'));
    result=await call('const node=document.createElement("div");node.textContent="Evaluation inserted content";document.body.append(node);return node.textContent');
    assert.equal(result.value,'Evaluation inserted content');assert(content(await client.callTool({name:'read_page',arguments:{tabId:'first'}})).text.includes(result.value));
    assert.equal((await call('return args.n+1',{n:41})).value,42);
    assert.equal((await call('await new Promise(r=>setTimeout(r,100));return "done"')).value,'done');
    result=await call('throw new Error("boom")');assert(!result.ok);assert(result.error.includes('boom'));
    await native.executeJavaScript('window.siteFrameworkState={answer:73};window.originalConsole=console.log;undefined');
    assert.equal((await call('return window.siteFrameworkState.answer')).value,73);
    result=await call('console.log("hello");console.warn("warning");console.error("failure");return true');assert.equal(result.logs.length,3);assert(result.logs[0].includes('hello'));
    assert(await native.executeJavaScript('console.log===window.originalConsole'));
    assert.equal((await call('for(let i=0;i<75;i++)console.log(i);return true')).logs.length,50);
    result=await call('const value={};value.self=value;return value');assert(!result.ok);assert(/circular|JSON-serializable/i.test(result.error));
    result=await call('return document.body');assert(!result.ok);assert(result.error.includes('JSON-serializable'));
    result=await call('return "x".repeat(150000)');assert(result.ok);assert(result.truncated);assert(Buffer.byteLength(result.value)<=100*1024);
    result=await call('await new Promise(()=>{});return "late"',undefined,{timeoutMs:200});assert(!result.ok);assert(/timed out/i.test(result.error),result.error);
    result=await call('while(true){}',undefined,{timeoutMs:200});assert(!result.ok);assert(/timed out|terminated/i.test(result.error),result.error);
    assert.equal((await call('return 42')).value,42);
    
    await native.executeJavaScript(`(()=>{const frame=document.createElement('iframe');frame.name='compose-editor';frame.srcdoc='<html><body contenteditable="true"><div>Existing signature</div></body></html>';document.body.append(frame);})()`);
    await new Promise(resolve=>setTimeout(resolve,100));
    const frames=content(await client.callTool({name:'list_frames',arguments:{tabId:'first'}}));
    const editor=frames.find(frame=>frame.url==='about:srcdoc'&&frame.name==='compose-editor');assert(editor);
    const text='Hello Samson,\n\nParagraph two.\n\nRegards,\nLuna\n\n';
    result=await call(`document.body.focus();const range=document.createRange();range.selectNodeContents(document.body);range.collapse(true);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);document.execCommand('insertText',false,args.text);document.body.dispatchEvent(new Event('input',{bubbles:true}));return document.body.innerText`,{text},{frameId:editor.id,intent:'Insert fictional email body'});
    assert(result.ok,result.error);assert(/Hello Samson,\n{2,}Paragraph two\./.test(result.value),JSON.stringify(result.value));assert(result.value.indexOf('Existing signature')>result.value.indexOf('Luna'));
    const body=result.value;
    assert.equal((await call('return Object.keys(window).filter(key=>key.startsWith("__kudiumEvaluate_")).length')).value,1,'only current temporary binding remains');
    assert.equal(content(await client.callTool({name:'read_page',arguments:{tabId:'first',frameId:editor.id}})).text,body);
    await native.executeJavaScript(`(()=>{const frame=document.createElement('iframe');frame.name='cross-site-editor';frame.src=${JSON.stringify(url.replace('127.0.0.1','localhost'))};document.body.append(frame);})()`);
    await new Promise(resolve=>setTimeout(resolve,250));
    const crossFrames=content(await client.callTool({name:'list_frames',arguments:{tabId:'first'}}));
    const crossFrame=crossFrames.find(frame=>frame.name==='cross-site-editor');assert(crossFrame);assert(crossFrame.url.startsWith('http://localhost'),crossFrame.url);
    result=await call('window.frameState={value:73};return {title:document.title,value:window.frameState.value}',undefined,{frameId:crossFrame.id});assert(result.ok,result.error);assert.equal(result.value.value,73);
    result=await call('return document.title',undefined,{frameId:'missing-frame'});assert(!result.ok);
    let script=content(await client.callTool({name:'run_script',arguments:{tabId:'first',intent:'Verify Page evaluate',source:`const s=await session();return await s.page().evaluate('return args.n+1',{n:41},{intent:'Calculate answer'});`}}));
    assert(script.ok,script.error);assert.equal(script.value.value,42);
    script=content(await client.callTool({name:'run_script',arguments:{tabId:'first',intent:'Read compose frame',source:`const s=await session();return await s.page().frame(${JSON.stringify(editor.id)}).evaluate('return document.body.innerText',undefined,{intent:'Read editor'});`}}));
    assert(script.ok,script.error);assert.equal(script.value.value,body);
    
    await permissions('standard');prompts=[];
    await call('return 1',undefined,{intent:'First DOM run'});await call('return 2',undefined,{intent:'Second DOM run'});
    assert.equal(prompts.length,2);assert(prompts[0].message.includes('First DOM run'));assert(prompts[0].message.includes('Script can read and change page content'));assert(prompts[0].detail.includes(url));
    dialog.showMessageBox=async()=>({response:0,checkboxChecked:false});
    result=await call('window.deniedEvaluationRan=true;return true');assert(!result.ok);assert(result.error.includes('declined'));assert.equal(await native.executeJavaScript('window.deniedEvaluationRan===true'),false);
    allow();await permissions('full');
    const groups=content(await client.callTool({name:'list_groups',arguments:{}})).groups;
    await client.callTool({name:'set_scope',arguments:{groupId:groups[0].id}});
    tabs[0].aiTrusted=true;await permissions('standard');prompts=[];
    result=await call('return 7');assert(result.ok,result.error);assert.equal(prompts.length,0,'eligible trusted group runs automatically');
    tabs[0].aiTrusted=false;await permissions('full');
    tabs.push({id:'outside-evaluate',name:'Outside',url,icon:'',sessionId:'outside'});
    result=await call('window.outsideEvaluationRan=true;return true',undefined,{tabId:'outside-evaluate'});assert(!result.ok);assert(result.error.includes('scope'));assert.equal(await native.executeJavaScript('window.outsideEvaluationRan===true'),false);
    await client.callTool({name:'set_scope',arguments:{groupId:null}});
    result=await call('location.href=args.url;await new Promise(()=>{});',{url:url+'?evaluated-navigation=1'});assert(!result.ok);assert.equal(result.error,'frame navigated');
    await new Promise(resolve=>setTimeout(resolve,100));await call('return args.secret',{secret:'evaluation-secret-marker'});
    await permissions('standard');
    let finishApproval;
    dialog.showMessageBox=()=>new Promise(resolve=>{finishApproval=resolve;});
    const pending=content(await client.callTool({name:'evaluate',arguments:{tabId:'first',intent:'Cancel pending evaluation',source:'window.cancelledEvaluationRan=true;return true'}}));
    assert(pending.pending&&pending.operationId);
    let cancelled=content(await client.callTool({name:'get_operation',arguments:{operationId:pending.operationId,cancel:true}}));
    finishApproval({response:1,checkboxChecked:false});
    for(let i=0;i<100&&cancelled.pending;i++) {
      await new Promise(resolve=>setTimeout(resolve,20));
      cancelled=content(await client.callTool({name:'get_operation',arguments:{operationId:pending.operationId}}));
    }
    assert(!cancelled.pending);assert.equal(cancelled.status,'cancelled');
    assert.equal(await native.executeJavaScript('window.cancelledEvaluationRan===true'),false,'late approval cannot execute cancelled source');
    allow();await permissions('full');
    const audit=fs.readFileSync(path.join(root,'ai-audit.jsonl'),'utf8');assert(!audit.includes('evaluation-secret-marker'));
    const entries=audit.trim().split('\n').map(JSON.parse).filter(entry=>entry.kind==='evaluate');assert(entries.length>=20);assert(entries.every(entry=>/^[a-f0-9]{64}$/.test(entry.sourceSha256)));assert(entries.some(entry=>entry.url==='about:srcdoc'));assert(entries.some(entry=>!entry.ok&&entry.error.includes('declined')));
    console.log('PASS: evaluate MCP/main-world/args/async/errors, console/JSON limits, timeouts/recovery, srcdoc compose/signature, Page API, consent/denial, scope, navigation, private audit.');
  } finally {dialog.showMessageBox=original;}
};
