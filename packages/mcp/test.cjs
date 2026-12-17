const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { configure, installBridge, bridgeFile, caPath } = require('./cli.cjs');
test('JSON setup launches the local bridge copy and preserves other servers without secrets', () => {
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-mcp-'));
 try {
 fs.writeFileSync(path.join(root, '.mcp.json'), JSON.stringify({ mcpServers: { other: { command: 'other' } } }));
 configure('claude', root, root); configure('claude', root, root);
 const value = JSON.parse(fs.readFileSync(path.join(root, '.mcp.json')));
 assert.equal(value.mcpServers.other.command, 'other'); assert.equal(Object.keys(value.mcpServers).length, 2);
 assert.equal(value.mcpServers.kudiumbrowser.command, process.execPath);
 assert.deepEqual(value.mcpServers.kudiumbrowser.args, [bridgeFile(root), path.join(root, '.kudium', 'mcp-connection.json')]);
 assert.ok(!JSON.stringify(value).includes('npx'));
 assert.ok(!JSON.stringify(value).includes('Bearer'));
 } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test('Codex setup preserves following sections and is repeatable', () => {
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-mcp-'));
 try {
 fs.mkdirSync(path.join(root, '.codex'));
 fs.writeFileSync(path.join(root, '.codex/config.toml'), 'model = "test"\n[mcp_servers.kudiumbrowser]\ncommand = "old"\n[projects.example]\ntrust_level = "trusted"\n');
 configure('codex', root, root); configure('codex', root, root);
 const text = fs.readFileSync(path.join(root, '.codex/config.toml'), 'utf8');
 assert.equal(text.split('[mcp_servers.kudiumbrowser]').length, 2); assert.ok(text.includes('[projects.example]')); assert.ok(text.includes('model = "test"'));
 assert.ok(text.includes(`command = ${JSON.stringify(process.execPath)}`));
 assert.ok(text.includes(JSON.stringify(bridgeFile(root))));
 } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test('--https setup points stdio bridges at the local CA through NODE_EXTRA_CA_CERTS', () => {
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-mcp-'));
 try {
 configure('claude', root, root, { https: true });
 const value = JSON.parse(fs.readFileSync(path.join(root, '.mcp.json')));
 assert.deepEqual(value.mcpServers.kudiumbrowser.env, { NODE_EXTRA_CA_CERTS: caPath(root) });
 fs.mkdirSync(path.join(root, '.codex'));
 configure('codex', root, root, { https: true }); configure('codex', root, root, { https: true });
 const text = fs.readFileSync(path.join(root, '.codex/config.toml'), 'utf8');
 assert.equal(text.split('[mcp_servers.kudiumbrowser]').length, 2);
 assert.ok(text.includes(`env = { NODE_EXTRA_CA_CERTS = ${JSON.stringify(caPath(root))} }`));
 configure('claude', root, root);
 assert.equal(JSON.parse(fs.readFileSync(path.join(root, '.mcp.json'))).mcpServers.kudiumbrowser.env, undefined);
 } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test('installBridge writes a private identical copy once and refreshes a stale one', () => {
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-mcp-'));
 try {
 const file = installBridge(root);
 assert.equal(file, bridgeFile(root));
 assert.ok(fs.readFileSync(file).equals(fs.readFileSync(path.join(__dirname, 'bridge.cjs'))));
 if (process.platform !== 'win32') {
  assert.equal(fs.statSync(path.dirname(file)).mode & 0o777, 0o700);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
 }
 const first = fs.statSync(file).mtimeMs;
 installBridge(root);
 assert.equal(fs.statSync(file).mtimeMs, first);
 fs.writeFileSync(file, '// stale');
 installBridge(root);
 assert.ok(fs.readFileSync(file).equals(fs.readFileSync(path.join(__dirname, 'bridge.cjs'))));
 assert.equal(fs.readdirSync(path.dirname(file)).length, 1);
 } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test('skill prints the agent skill with the contract version and pair sends only the client name', () => {
 const { skillText, skillContractVersion } = require('./cli.cjs');
 const text = skillText();
 assert.ok(text.startsWith('---\nname: kudium-browser'));
 assert.match(skillContractVersion(), /^\d+\.\d+\.\d+$/);
 assert.ok(text.includes(`Contract version: **${skillContractVersion()}**`));
 assert.ok(text.includes('run_script') && text.includes('kudium.workspace.json') && text.includes('Taint rule'));
 assert.ok(!/Bearer [a-f0-9]{64}/.test(text));
 const browserCopy = fs.readFileSync(path.join(__dirname, '..', '..', 'apps', 'browser', 'mcp', 'SKILL.md'), 'utf8');
 assert.equal(browserCopy, text, 'apps/browser/mcp/SKILL.md must match packages/mcp/SKILL.md');
 const source = fs.readFileSync(path.join(__dirname, 'cli.cjs'), 'utf8');
 assert.ok(source.includes("body: JSON.stringify({ name })"));
});

test('stdio authentication failure returns a readable browser action without credentials', async () => {
 const http = require('http'); const {spawn} = require('child_process');
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-mcp-auth-'));
 const server = http.createServer((_request,response) => {response.writeHead(401, {'Content-Type':'application/json'});response.end(JSON.stringify({error:'Reconnect'}));});
 let child;
 try {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const file = path.join(root,'connection.json');
  fs.writeFileSync(file, JSON.stringify({mcpServers:{kudiumbrowser:{url:`http://127.0.0.1:${server.address().port}/mcp`,headers:{Authorization:`Bearer ${'a'.repeat(64)}`}}}}));
  child = spawn(process.execPath, [path.join(__dirname,'bridge.cjs'),file], {stdio:['pipe','pipe','pipe']});
  const reply = new Promise((resolve,reject) => {
   let output='';const timer=setTimeout(()=>reject(new Error('No bridge error response')),5000);
   child.stdout.on('data',data=>{output+=data; if(output.includes('\n')){clearTimeout(timer);resolve(JSON.parse(output.split('\n')[0]));}});
   child.once('error',reject);
  });
  child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{}})+'\n');
  const response=await reply;
  assert.equal(response.id,1);
  assert.equal(response.error.data.approvalAction.url,'kudium://mcp-approval');
  assert.ok(response.error.message.includes('npx @kudiumbrowser/mcp setup'));
  assert.ok(!JSON.stringify(response).includes('a'.repeat(64)));
 } finally {
  if(child){const closed=new Promise(resolve=>child.once('close',resolve));child.kill();await closed;}
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  fs.rmSync(root,{recursive:true,force:true});
 }
});

test('stdio bridge keeps its session and reopens it once after the browser restarts', async () => {
 const http = require('http'); const {spawn} = require('child_process'); const readline = require('readline');
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-mcp-session-'));
 let live; let opened = 0; let down = false; const seen = [];
 const server = http.createServer((request,response) => {
  let raw=''; request.on('data',chunk=>raw+=chunk); request.on('end',()=>{
   const body=JSON.parse(raw); const session=request.headers['mcp-session-id'];
   const reply=(status,value,headers={})=>{response.writeHead(status,{'Content-Type':'application/json',...headers});response.end(JSON.stringify(value));};
   if(body.method==='initialize') { if(down) return reply(503,{}); live=`session-${++opened}`; return reply(200,{jsonrpc:'2.0',id:body.id,result:{}},{'mcp-session-id':live}); }
   if(session!==live) return reply(404,{error:'Unknown MCP session.'});
   if(body.id===undefined) return reply(202,{});
   seen.push([body.id,session]); reply(200,{jsonrpc:'2.0',id:body.id,result:{session}});
  });
 });
 let child;
 try {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const file = path.join(root,'connection.json');
  fs.writeFileSync(file, JSON.stringify({mcpServers:{kudiumbrowser:{url:`http://127.0.0.1:${server.address().port}/mcp`,headers:{Authorization:`Bearer ${'a'.repeat(64)}`}}}}));
  child = spawn(process.execPath, [path.join(__dirname,'bridge.cjs'),file], {stdio:['pipe','pipe','pipe']});
  const waiting = new Map(); const stray = [];
  readline.createInterface({input:child.stdout}).on('line',line=>{const value=JSON.parse(line);const done=waiting.get(value.id);if(done){waiting.delete(value.id);done(value);}else stray.push(value);});
  const ask=(id,method)=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error(`No reply to ${id}`)),5000);waiting.set(id,value=>{clearTimeout(timer);resolve(value);});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params:{}})+'\n');});
  await ask(1,'initialize');
  assert.equal((await ask(2,'tools/call')).result.session,'session-1');
  live='restarted';
  const replies=await Promise.all([ask(3,'tools/call'),ask(4,'tools/call')]);
  assert.deepEqual(replies.map(reply=>reply.result.session),['session-2','session-2']);
  assert.equal(opened,2,'Simultaneous requests share one reconnection');
  assert.deepEqual(seen.map(([id])=>id).sort(),[2,3,4],'Each request runs once');
  live='restarted again'; down=true;
  assert.ok((await ask(5,'tools/call')).error);
  down=false;
  assert.equal((await ask(6,'tools/call')).result?.session,'session-3','A failed reconnection is tried again');
  assert.deepEqual(stray,[],'The bridge handshake stays private');
 } finally {
  if(child){const closed=new Promise(resolve=>child.once('close',resolve));child.kill();await closed;}
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  fs.rmSync(root,{recursive:true,force:true});
 }
});
