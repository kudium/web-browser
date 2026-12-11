// Default WebSocket in the actual Electron main runtime, with disposable credentials.
const {app}=require('electron'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http'),crypto=require('crypto'),assert=require('assert');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'kudium-relay-restart-'));app.setPath('userData',path.join(root,'profile'));
let client,server,stalled=false,upgrades=0;const sockets=new Set();
const wait=async check=>{const end=Date.now()+5000;while(!check()){if(Date.now()>end)throw Error('Fixture deadline');await new Promise(r=>setTimeout(r,10))}};
(async()=>{
await require('esbuild').build({entryPoints:[path.resolve(__dirname,'../../src/main/mcpRelay.ts')],bundle:true,platform:'node',format:'cjs',outfile:path.join(root,'relay.cjs')});
const {createMCPRelayClient}=require(path.join(root,'relay.cjs'));server=http.createServer();server.on('connection',s=>{sockets.add(s);s.on('close',()=>sockets.delete(s))});
server.on('upgrade',(req,s)=>{upgrades++;assert.equal(req.headers.authorization,'Bearer kd_disposable_restart_fixture');assert.equal(req.url,'/relay/device');if(stalled)return;const accept=crypto.createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');const data=Buffer.from(JSON.stringify({type:'hello',version:1,deviceId:'fixture',urls:{path:'http://127.0.0.1/relay/d/fixture/mcp'},pingIntervalMs:20000,idleTimeoutMs:1800000}));s.write(Buffer.concat([Buffer.from([0x81,126,data.length>>8,data.length&255]),data]));});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const filename=path.join(root,'mcp-relay.json');fs.writeFileSync(filename,JSON.stringify({enabled:true,deviceToken:'kd_disposable_restart_fixture',deviceId:'fixture',relayUrl:`http://127.0.0.1:${server.address().port}`,connectors:{}}));
const create=()=>createMCPRelayClient({filename,endpoint:()=>({url:'http://127.0.0.1/mcp',token:'fixture',port:43187}),changed:()=>{},approveConsent:async()=>({approved:false}),cloudflaredPath:()=>undefined,connectTimeoutMs:250,reconnectDelay:()=>20});
client=create();await client.mcpChanged(true);await wait(()=>client.status().connected);await client.dispose();client=create();await client.mcpChanged(true);await wait(()=>client.status().connected);assert.equal(upgrades,2);
stalled=true;await client.command({action:'retry'});await wait(()=>!!client.status().reconnectInMs);assert.equal(client.status().connected,false);assert(client.status().error.includes('did not respond'));stalled=false;await wait(()=>client.status().connected);
await client.dispose();client=undefined;console.log('PASS real Electron: authenticated socket, saved pairing after restart, bounded stalled upgrade recovery, immediate retry and disposal.');
})().then(()=>cleanup(0),e=>{console.error(e);cleanup(1)});
async function cleanup(code){await client?.dispose();sockets.forEach(s=>s.destroy());server?.close();fs.rmSync(root,{recursive:true,force:true});app.exit(code)}
