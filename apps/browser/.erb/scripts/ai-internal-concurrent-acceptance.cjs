// Actual internal provider loop, history store, native pages and trusted IPC.
module.exports = async ({ host, tabs, views, url, sleep }) => {
  const assert = require('node:assert/strict');
  const http = require('node:http');
  const { ipcMain, WebContentsView } = require('electron');
  const invoke = (name, ...args) =>
    ipcMain._invokeHandlers.get(name)(
      { sender: host.webContents, senderFrame: host.webContents.mainFrame },
      ...args,
    );
  const until = async (test) => {
    for (let i = 0; i < 200; i++) {
      if (await test()) return;
      await sleep(20);
    }
    throw new Error('Internal chat fixture deadline');
  };
  const second = new WebContentsView({
    webPreferences: { partition: 'persist:internal-chat-two' },
  });
  views.set('second', second);
  tabs.push({
    id: 'second',
    name: 'Second chat page',
    url,
    icon: '',
    sessionId: 'internal-chat-two',
  });
  await second.webContents.loadURL(url);
  const held = new Map();
  const reads = new Map();
  const provider = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      const body = JSON.parse(raw);
      res.setHeader('Content-Type', 'application/json');
      if (!body.tools?.length)
        return res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: 'Internal chat fixture',
                },
              },
            ],
          }),
        );
      const text = body.messages
        .filter((message) => message.role === 'user')
        .map((message) =>
          typeof message.content === 'string'
            ? message.content
            : JSON.stringify(message.content),
        )
        .join(' ');
      const id = text.includes('CHAT_TWO') ? 'second' : 'first';
      const calls = body.messages.flatMap(
        (message) => message.tool_calls || [],
      );
      if (calls.some((call) => call.function.name === 'read_page')) {
        held.set(id, res);
        reads.set(id, (reads.get(id) || 0) + 1);
        return;
      }
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'read-' + id,
                    type: 'function',
                    function: {
                      name: 'read_page',
                      arguments: JSON.stringify({ tabId: id }),
                    },
                  },
                ],
              },
            },
          ],
        }),
      );
    });
  });
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
  const finish = (id, text) => {
    const response = held.get(id);
    assert(response);
    held.delete(id);
    response.end(
      JSON.stringify({
        choices: [{ message: { role: 'assistant', content: text } }],
      }),
    );
  };
  try {
    await invoke('ai-permissions', 'full');
    await invoke('ai-settings', {
      endpoint: `http://127.0.0.1:${provider.address().port}/v1`,
      model: 'fixture',
      key: 'fixture-only',
      remember: false,
    });
    const firstChat = (await invoke('ai-conversations', { action: 'list' }))
      .selectedId;
    assert(await invoke('ai-run', 'CHAT_ONE: read the first tab and report.'));
    await until(() => held.has('first'));
    const two = await invoke('ai-conversations', {
      action: 'create',
      draft: 'First chat draft',
    });
    assert.notEqual(two.selectedId, firstChat);
    assert.equal(two.busy, false);
    assert.deepEqual(two.history, []);
    assert.equal(two.draft, '');
    assert.deepEqual(two.queue.messages, []);
    const secondChat = two.selectedId;
    assert(await invoke('ai-run', 'CHAT_TWO: read the second tab and report.'));
    await until(() => held.has('second'));
    const status = await invoke('ai-task-status');
    assert.equal(status.activities.length, 2);
    assert.deepEqual(
      new Set(status.activities.map((item) => item.conversationId)),
      new Set([firstChat, secondChat]),
    );
    assert.deepEqual(
      new Set(status.activities.flatMap((item) => item.workingTabIds)),
      new Set(['first', 'second']),
    );
    const one = await invoke('ai-conversations', {
      action: 'select',
      id: firstChat,
      draft: 'Second chat draft',
    });
    assert(one.busy);
    assert.equal(one.draft, 'First chat draft');
    assert(one.history.some((item) => item.text.includes('CHAT_ONE')));
    assert(!one.history.some((item) => item.text.includes('CHAT_TWO')));
    assert.equal(
      await invoke('ai-run', 'Follow up on CHAT_ONE when done.'),
      false,
    );
    assert.equal(
      (await invoke('ai-queue', { action: 'list' })).messages.length,
      1,
    );
    const selectedTwo = await invoke('ai-conversations', {
      action: 'select',
      id: secondChat,
    });
    assert(selectedTwo.busy);
    assert.equal(selectedTwo.queue.messages.length, 0);
    assert.equal(selectedTwo.draft, 'Second chat draft');
    await assert.rejects(
      () => invoke('ai-conversations', { action: 'delete', id: firstChat }),
      /Stop this conversation/,
    );
    await invoke('ai-stop', secondChat);
    await until(async () => !(await invoke('ai-task-status')).busy);
    await invoke('ai-conversations', { action: 'select', id: firstChat });
    assert(
      (await invoke('ai-task-status')).busy,
      'Stopping the second chat leaves the first running',
    );
    const blank = await invoke('ai-conversations', { action: 'create' });
    assert(
      !blank.busy && !blank.history.length && !blank.queue.messages.length,
    );
    finish('first', 'Only the first conversation result.');
    await until(() => reads.get('first') === 2);
    assert.equal(
      (await invoke('ai-conversations', { action: 'list' })).selectedId,
      blank.selectedId,
      'Queued follow-up runs in its original chat without selecting it',
    );
    finish('first', 'Only the first follow-up result.');
    await until(
      async () => !(await invoke('ai-task-status')).activities.length,
    );
    const finishedOne = await invoke('ai-conversations', {
      action: 'select',
      id: firstChat,
    });
    assert(
      finishedOne.history.some(
        (item) => item.text === 'Only the first conversation result.',
      ),
    );
    assert(
      finishedOne.history.some(
        (item) => item.text === 'Only the first follow-up result.',
      ),
    );
    assert(!finishedOne.history.some((item) => item.text.includes('CHAT_TWO')));
    const finishedTwo = await invoke('ai-conversations', {
      action: 'select',
      id: secondChat,
    });
    assert(finishedTwo.history.some((item) => item.text.includes('CHAT_TWO')));
    assert(
      !finishedTwo.history.some(
        (item) => item.text === 'Only the first conversation result.',
      ),
    );
    console.log(
      'PASS: two internal chats execute concurrently with separate tabs/histories/queues/drafts; New Chat stays ready, history switching preserves work, selective Stop and background queued follow-ups remain isolated.',
    );
  } finally {
    await invoke('ai-stop').catch(() => {});
    provider.closeAllConnections();
    await new Promise((resolve) => provider.close(resolve));
  }
};
