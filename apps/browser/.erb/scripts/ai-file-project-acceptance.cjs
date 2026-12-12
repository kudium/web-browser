// Real Electron and official external MCP client. No real social publishing.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const { dialog, ipcMain, nativeImage, BrowserWindow } = require('electron');
module.exports = async ({
  client,
  host,
  first,
  root,
  project,
  actual,
  views,
  content,
}) => {
  const original = dialog.showMessageBox;
  const call = async (name, args) => {
    const response = await client.callTool({ name, arguments: args });
    if (response.isError)
      throw new Error(
        response.content.find((item) => item.type === 'text').text,
      );
    let value = content(response);
    if (response.isError) throw new Error(JSON.stringify(value));
    if (value.pending && value.operationId) {
      const id = value.operationId;
      for (let i = 0; i < 600 && value.pending; i++) {
        await new Promise((r) => setTimeout(r, 25));
        value = content(
          await client.callTool({
            name: 'get_operation',
            arguments: { operationId: id },
          }),
        );
      }
      assert(!value.pending, 'tool operation settles');
      assert(!value.error, value.error);
      return value.result;
    }
    return value;
  };
  const file = (request) =>
    call('project_files', { tabId: 'first', fileRequest: request });
  const terminal = (request) =>
    call('project_terminal', { tabId: 'first', ...request });
  const wait = async (id) => {
    let result;
    for (let i = 0; i < 6000; i++) {
      result = await terminal({ terminalAction: 'read', terminalId: id });
      if (!result.execution.running) return result.execution;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('command did not finish');
  };
  try {
    dialog.showMessageBox = async () => ({
      response: 1,
      checkboxChecked: false,
    });
    await ipcMain._invokeHandlers.get('ai-permissions')(
      { sender: host.webContents, senderFrame: host.webContents.mainFrame },
      'full',
    );
    // Generated image lives in this external test client, never on the browser page or at a Mac input path.
    const bytes = nativeImage
      .createFromBitmap(Buffer.alloc(80 * 100 * 4, 128), {
        width: 80,
        height: 100,
      })
      .toJPEG(90);
    assert(bytes.length > 100);
    const ready = await call('stage_upload', {
      uploadAction: 'transfer',
      name: 'instagram-4x5.jpg',
      sourceFile: { type: 'base64', data: bytes.toString('base64') },
      size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });
    assert(ready.ready);
    assert.equal(ready.size, bytes.length);
    assert.equal(
      (
        await call('stage_upload', {
          uploadAction: 'status',
          uploadId: ready.uploadId,
        })
      ).sha256,
      ready.sha256,
    );
    assert(
      (
        await call('evaluate', {
          tabId: 'first',
          intent: 'Prepare disposable image input',
          source:
            'document.body.innerHTML="<input type=file id=image hidden accept=image/jpeg>";return true',
        })
      ).ok,
    );
    const attached = await call('upload_files', {
      tabId: 'first',
      selector: 'css=#image',
      uploadIds: [ready.uploadId],
    });
    assert.equal(attached.files[0].name, 'instagram-4x5.jpg');
    const received = await first.webContents.executeJavaScript(
      `(async()=>{const f=document.querySelector('input').files[0];const b=await f.arrayBuffer();const im=await createImageBitmap(f);return {size:f.size,width:im.width,height:im.height,bytes:Array.from(new Uint8Array(b))};})()`,
    );
    assert.deepEqual(Buffer.from(received.bytes), bytes);
    assert.equal(received.width, 80);
    assert.equal(received.height, 100);
    const linked = await call('get_project', { tabId: 'first' });
    assert(linked.linked);
    assert.equal(fs.realpathSync(linked.path), fs.realpathSync(project));
    const list = await file({ action: 'list', path: '' });
    assert(list.entries.some((entry) => entry.name === 'package.json'));
    const source = actual
      ? 'apps/dashboard/src/app/dashboard/business/payroll/page.tsx'
      : 'src/example.ts';
    assert(
      (
        await file({
          action: 'list',
          path: actual ? 'apps/dashboard/src' : 'src',
        })
      ).entries.length,
    );
    const before = await file({ action: 'preview', path: source });
    assert(before.file.text && before.file.version);
    const originalBytes = fs.readFileSync(path.join(project, source));
    let changed;
    try {
      changed = await file({
        action: 'save',
        path: source,
        version: before.file.version,
        text:
          before.file.text +
          '\n// Reversible Kudium project integration verification.\n',
      });
      assert.equal(
        (await file({ action: 'preview', path: source })).file.text,
        changed.file.text,
      );
      await assert.rejects(
        file({
          action: 'save',
          path: source,
          version: before.file.version,
          text: 'stale',
        }),
        /changed/,
      );
    } finally {
      if (changed)
        await file({
          action: 'save',
          path: source,
          version: changed.file.version,
          text: before.file.text,
        });
      assert.deepEqual(
        fs.readFileSync(path.join(project, source)),
        originalBytes,
        'source restored exactly',
      );
    }
    await assert.rejects(
      file({ action: 'preview', path: '../outside' }),
      /inside|relative/,
    );
    await assert.rejects(
      file({ action: 'preview', path: '.env' }),
      /Sensitive/,
    );
    if (!actual)
      await assert.rejects(
        file({ action: 'preview', path: 'escape.txt' }),
        /inside|outside/,
      );
    const discovered = await terminal({ terminalAction: 'discover' });
    assert(discovered.commands.length);
    await assert.rejects(
      terminal({ terminalAction: 'run', command: 'sudo true; echo bypass' }),
      /registry/,
    );
    const choose = (name) => {
      const cmd = discovered.commands.find(
        (entry) =>
          entry.source ===
            (actual ? 'apps/dashboard/package.json' : 'package.json') &&
          entry.args[1] === name,
      );
      assert(cmd, `discover ${name}`);
      return cmd;
    };
    for (const name of ['lint', actual ? 'build:production' : 'build']) {
      const start = await terminal({
        terminalAction: 'run',
        commandId: choose(name).id,
        timeoutMs: 600000,
      });
      const result = await wait(start.execution.executionId);
      console.log(
        JSON.stringify({
          project: actual ? 'KudiTrust' : 'fixture',
          script: name,
          status: result.status,
          exitCode: result.exitCode,
          stdoutBytes: result.stdout.length,
          stderrBytes: result.stderr.length,
        }),
      );
      fs.writeFileSync(
        path.join(root, `${name.replace(':', '-')}.log`),
        result.stdout + '\n' + result.stderr,
        { mode: 0o600 },
      );
      if (!actual) assert.equal(result.exitCode, 0);
    }
    const start = await terminal({
      terminalAction: 'run',
      commandId: choose('dev').id,
      timeoutMs: 180000,
    });
    const id = start.execution.executionId;
    try {
      let preview;
      for (let i = 0; i < 100; i++) {
        preview = await terminal({ terminalAction: 'preview', terminalId: id });
        if (preview.ready) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      assert(preview.ready, JSON.stringify(preview));
      assert(preview.opened && preview.tabId);
      const page = views.get(preview.tabId).webContents;
      assert(page.getURL().startsWith(preview.url));
      assert(
        (await call('read_page', { tabId: preview.tabId })).url.startsWith(
          preview.url,
        ),
      );
      assert(
        (
          await call('evaluate', {
            tabId: preview.tabId,
            intent: 'Verify project preview DOM',
            source:
              'return {title:document.title,text:document.body.innerText.slice(0,500)}',
          })
        ).ok,
      );
      console.log(
        JSON.stringify({
          project: actual ? 'KudiTrust' : 'fixture',
          preview: preview.url,
          title: page.getTitle(),
          opened: true,
        }),
      );
    } finally {
      await terminal({ terminalAction: 'stop', terminalId: id });
      assert.equal((await wait(id)).running, false);
    }
    if (!actual) {
      const timeout = await terminal({
        terminalAction: 'run',
        commandId: choose('test:slow').id,
        timeoutMs: 100,
      });
      assert.equal(
        (await wait(timeout.execution.executionId)).status,
        'timed_out',
      );
      dialog.showMessageBox = async () => ({
        response: 0,
        checkboxChecked: false,
      });
      const dismiss = setInterval(
        () =>
          BrowserWindow.getAllWindows()
            .filter(
              (window) => window !== host && window.getParentWindow() === host,
            )
            .forEach((window) => window.close()),
        20,
      );
      try {
        await assert.rejects(
          terminal({ terminalAction: 'run', commandId: choose('deploy').id }),
          /declined/,
        );
      } finally {
        clearInterval(dismiss);
      }
    }
    console.log(
      'PASS: external MCP verified JPEG transfer/native hidden attachment/image decode, nested project list/read/atomic edit/stale conflict/restoration, scoped registry commands, structured output, reachable preview/tab/DOM, process stop.',
    );
  } finally {
    dialog.showMessageBox = original;
  }
};
