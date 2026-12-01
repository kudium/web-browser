// Native attention fixture. Never opens the personal workspace or grants permissions.
const fs = require('fs'),
  path = require('path'),
  os = require('os');
const { spawnSync } = require('child_process');
const esbuild = require('esbuild');
const root = path.resolve(__dirname, '../..');
const temporary = fs.mkdtempSync(
  path.join(os.tmpdir(), 'kudium-mcp-attention-'),
);
(async () => {
  try {
    await esbuild.build({
      entryPoints: [path.join(root, 'src/main/mcpApproval.ts')],
      outfile: path.join(temporary, 'approval.cjs'),
      bundle: true,
      platform: 'node',
      format: 'cjs',
      external: ['electron'],
    });
    fs.writeFileSync(
      path.join(temporary, 'main.cjs'),
      `
      const {app,BrowserWindow}=require('electron');
      const {focusMCPApproval,MCPAccessReview}=require('./approval.cjs');
      app.setPath('userData',require('path').join(__dirname,'profile'));
      app.on('window-all-closed',()=>{});
      process.on('uncaughtException',error=>{console.error(error);app.exit(1);});
      app.whenReady().then(async()=>{
        const owner=new BrowserWindow({show:false,width:700,height:450});
        await owner.loadURL('about:blank');
        const modal=new BrowserWindow({parent:owner,modal:true,show:false,width:400,height:260});
        await modal.loadURL('data:text/html,<h1>Fixture approval</h1>');
        let signal;const pending=new MCPAccessReview();
        const result=pending.start(async value=>{signal=value;return new Promise(()=>{});});
        if(result.status!=='pending'||!result.approvalAction.url)throw new Error('No immediate review action');
        focusMCPApproval(owner);
        await new Promise(resolve=>setTimeout(resolve,300));
        if(!owner.isVisible()||owner.isMinimized()||!modal.isVisible())throw new Error('Owner or modal is hidden');
        pending.cancel();if(!signal.aborted)throw new Error('Review not cancelled');
        modal.destroy();owner.destroy();focusMCPApproval(owner);
        console.log('PASS: native browser/modal visibility, immediate pending action, cancellation and destroyed-window guard');
        app.exit(0);
      }).catch(error=>{console.error(error);app.exit(1);});
    `,
    );
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = spawnSync(
      require('electron'),
      [path.join(temporary, 'main.cjs')],
      { env, encoding: 'utf8', timeout: 30000 },
    );
    console.log(result.stdout || '');
    if (result.error || result.status !== 0)
      throw result.error || new Error(result.stderr || 'Native fixture failed');
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
