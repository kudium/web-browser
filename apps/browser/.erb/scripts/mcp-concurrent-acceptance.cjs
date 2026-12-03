// Runs against the same real Electron/MCP fixture as the safety acceptance tests.
module.exports = async ({ client, connection, tabs, views, host, url, content, sleep }) => {
  const assert = require('assert');
  const { WebContentsView, ipcMain } = require('electron');
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const invoke = (name, ...args) => ipcMain._invokeHandlers.get(name)({ sender:host.webContents, senderFrame:host.webContents.mainFrame }, ...args);
  await invoke('ai-permissions', 'full');
  for (const id of ['second', 'third']) {
    tabs.push({ id, name:id, url, icon:'', sessionId:`mcp-${id}` });
    const view = new WebContentsView({ webPreferences:{partition:`persist:mcp-${id}`} });
    views.set(id, view);
    await view.webContents.loadURL(url);
  }
  const transports = new Map();
  const connect = async name => {
    const next = new Client({name,version:'1'}, {capabilities:{}});
    const transport = new StreamableHTTPClientTransport(new URL(connection.url), {requestInit:{headers:connection.headers}});
    transports.set(next, transport);
    await next.connect(transport);
    return next;
  };
  const second = await connect('Agent Two');
  const third = await connect('Agent Three');
  const call = (owner, name, args) => owner.callTool({name,arguments:args});
  const primaryScope = await invoke('ai-groups');
  const groups = content(await call(client, 'list_groups', {})).groups;
  const firstGroup = groups.find(group => group.name === 'Local page');
  const secondGroup = groups.find(group => group.name === 'second');
  assert(firstGroup && secondGroup);
  assert(!(await call(client, 'switch_group', {groupId:firstGroup.id})).isError);
  assert(!(await call(second, 'switch_group', {groupId:secondGroup.id})).isError);
  assert.deepEqual(content(await call(client, 'list_tabs', {})).map(tab => tab.id), ['first']);
  assert.deepEqual(content(await call(second, 'list_tabs', {})).map(tab => tab.id), ['second']);
  assert.deepEqual(await invoke('ai-groups'), primaryScope, 'External scope changes leave built-in Chat untouched');
  const observed = await call(second, 'read_page', {tabId:'first'});
  assert(observed.isError, 'An agent cannot read outside its chosen group');
  const wait = (owner, tabId, label) => call(owner, 'wait_until', {tabId,label,timeoutMs:10000});
  const until = async test => { for(let i=0;i<100;i+=1) { if(await test()) return; await sleep(30); } throw new Error('Concurrent fixture deadline'); };
  const firstWork = wait(client, 'first', 'First complete');
  const secondWork = wait(second, 'second', 'Second complete');
  await until(async () => (await invoke('ai-task-status')).activities.length === 2);
  let activity = (await invoke('ai-task-status')).activities;
  assert.equal(new Set(activity.map(item => item.agentId)).size, 2);
  assert(activity.some(item => item.agentName === 'Agent Two'), 'Client handshake names are display metadata');
  assert.deepEqual(activity.flatMap(item => item.workingTabIds).sort(), ['first','second']);
  assert((await call(third, 'read_page', {tabId:'first'})).isError, 'A competing agent cannot take an occupied tab');
  await views.get('first').webContents.executeJavaScript(`document.body.insertAdjacentHTML('beforeend','<button>First complete</button>')`);
  assert(!(await firstWork).isError);
  activity = (await invoke('ai-task-status')).activities;
  assert.deepEqual(activity.flatMap(item => item.workingTabIds), ['second'], 'Finishing one agent leaves the other active');
  assert(!(await call(third, 'read_page', {tabId:'first'})).isError, 'The finished tab becomes available');
  await views.get('second').webContents.executeJavaScript(`document.body.insertAdjacentHTML('beforeend','<button>Second complete</button>')`);
  assert(!(await secondWork).isError);
  assert.equal((await invoke('ai-task-status')).activities.length, 0);
  // A local provider exercises the actual built-in engine alongside MCP.
  const http = require('node:http');
  let heldAnswer;
  const provider = http.createServer((req,res) => {
    let raw=''; req.on('data',chunk=>raw+=chunk);req.on('end',()=>{
      const body=JSON.parse(raw);res.setHeader('Content-Type','application/json');
      if (!body.tools?.length) return res.end(JSON.stringify({choices:[{message:{role:'assistant',content:'Concurrent fixture'}}]}));
      const calls=body.messages.flatMap(message=>message.tool_calls || []);
      if (calls.some(call=>call.function.name==='read_page')) {heldAnswer=res;return;}
      res.end(JSON.stringify({choices:[{message:{role:'assistant',content:null,tool_calls:[{id:'read-third',type:'function',function:{name:'read_page',arguments:JSON.stringify({tabId:'third'})}}]}}]}));
    });
  });
  await new Promise(resolve=>provider.listen(0,'127.0.0.1',resolve));
  try {
    await invoke('ai-settings',{endpoint:`http://127.0.0.1:${provider.address().port}/v1`,model:'local-fixture',key:'fixture-only',remember:false});
    assert(await invoke('ai-run','Read the third page and report its text.'));
    await until(async()=>heldAnswer && (await invoke('ai-task-status')).activities.some(activity=>!!activity.conversationId && activity.workingTabIds.includes('third')));
    const work=[wait(client,'first','Concurrent first'),wait(second,'second','Concurrent second')];
    await until(async()=>(await invoke('ai-task-status')).activities.length===3);
    assert((await invoke('ai-task-status')).busy,'Built-in Chat remains busy while external sessions run');
    await views.get('first').webContents.executeJavaScript(`document.body.insertAdjacentHTML('beforeend','<button>Concurrent first</button>')`);
    assert(!(await work[0]).isError);
    assert((await invoke('ai-task-status')).busy,'External completion cannot stop built-in Chat');
    heldAnswer.end(JSON.stringify({choices:[{message:{role:'assistant',content:'Read the third page.'}}]}));
    await until(async()=>!(await invoke('ai-task-status')).busy);
    assert.deepEqual((await invoke('ai-task-status')).activities.flatMap(activity=>activity.workingTabIds),['second'],'Built-in completion cannot stop an external session');
    await views.get('second').webContents.executeJavaScript(`document.body.insertAdjacentHTML('beforeend','<button>Concurrent second</button>')`);
    assert(!(await work[1]).isError);
  } finally { provider.closeAllConnections();await new Promise(resolve=>provider.close(resolve)); }
  const stopped = [wait(client, 'first', 'Never one'), wait(second, 'second', 'Never two')];
  await until(async () => (await invoke('ai-task-status')).activities.length === 2);
  await invoke('ai-stop');
  assert((await Promise.all(stopped)).every(result => result.isError), 'Stop cancels every active controller');
  assert.equal((await invoke('ai-task-status')).activities.length, 0);
  const closing = wait(second, 'second', 'Never closed').catch(error => ({isError:true,error}));
  await until(async () => (await invoke('ai-task-status')).activities.length === 1);
  await transports.get(second).terminateSession();
  await second.close();
  await closing;
  await until(async () => (await invoke('ai-task-status')).activities.length === 0);
  assert(!(await call(third, 'read_page', {tabId:'second'})).isError, 'Closing a session releases only its own tab');
  await transports.get(third).terminateSession();
  await third.close();
  console.log('PASS: built-in AI and real MCP sessions run on separate tabs concurrently; scopes, ownership, activity, Stop and session-close cleanup remain isolated.');
};
