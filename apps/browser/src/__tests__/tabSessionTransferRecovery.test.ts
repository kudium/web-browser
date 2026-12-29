import { prepareTabSessionTransfer, tabTransferMessage } from '../browser/tabSessionTransfer';

const failure = () => new Error("Error invoking remote method 'browser-transfer-tab-session': Error: The website session could not be copied. The tab was not moved.");
const client = () => ({ transferTabSession: jest.fn(), confirm: jest.fn(), choose: jest.fn() });

it('keeps successful session copies automatic', async () => {
  const api = client();
  api.transferTabSession.mockResolvedValue({ result: 'copied' });
  await expect(prepareTabSessionTransfer(api, 'source', 'target')).resolves.toEqual({ result: 'copied' });
  expect(api.confirm).not.toHaveBeenCalled();
});

it('offers a guarded move with the destination session after copying fails', async () => {
  const api = client();
  api.transferTabSession.mockRejectedValueOnce(failure()).mockResolvedValueOnce({ result: 'empty' });
  api.confirm.mockResolvedValue(true);
  await expect(prepareTabSessionTransfer(api, 'source', 'target')).resolves.toEqual({ result: 'empty' });
  expect(api.confirm).toHaveBeenCalledWith(expect.objectContaining({
    message: 'Move tab without copying its sign-in session?', confirm: 'Move without session',
    detail: expect.stringContaining('You may need to sign in again.'),
  }));
  expect(api.confirm.mock.calls[0][0].detail).not.toContain('remote method');
  expect(api.transferTabSession.mock.calls).toEqual([['source', 'target'], ['source', 'target', false]]);
});

it('cancelling recovery does not attempt a move without session data', async () => {
  const api = client();
  api.transferTabSession.mockRejectedValue(failure());
  api.confirm.mockResolvedValue(false);
  await expect(prepareTabSessionTransfer(api, 'source', 'target')).resolves.toBeUndefined();
  expect(api.transferTabSession).toHaveBeenCalledTimes(1);
});

it('also recovers Copy and Move to New Group with clear session consequences', async () => {
  for (const copy of [false, true]) {
    const api = client();
    api.transferTabSession.mockRejectedValueOnce(failure()).mockResolvedValueOnce({ result: 'empty', sessionId: 'fresh' });
    api.confirm.mockResolvedValue(true);
    await expect(prepareTabSessionTransfer(api, 'source', undefined, copy)).resolves.toMatchObject({ sessionId: 'fresh' });
    expect(api.confirm.mock.calls[0][0].confirm).toBe(copy ? 'Copy without session' : 'Move without session');
    expect(api.confirm.mock.calls[0][0].detail).toContain('fresh session');
  }
});

it('does not offer recovery for untrusted, closed or stale targets and revalidates after approval', async () => {
  for (const message of ['Untrusted tab move.', 'This tab or group is no longer available.', 'The tab or group changed. Try the move again.']) {
    const api = client();
    api.transferTabSession.mockRejectedValue(new Error(message));
    await expect(prepareTabSessionTransfer(api, 'source', 'target')).rejects.toThrow();
    expect(api.confirm).not.toHaveBeenCalled();
  }
  const api = client();
  api.transferTabSession.mockRejectedValueOnce(failure()).mockRejectedValueOnce(new Error('This tab or group is no longer available.'));
  api.confirm.mockResolvedValue(true);
  await expect(prepareTabSessionTransfer(api, 'source', 'target')).rejects.toThrow('no longer available');
});

it('never displays native storage payloads or IPC implementation details', () => {
  expect(tabTransferMessage(new Error('fictional-secret-value'))).not.toContain('fictional-secret-value');
  expect(tabTransferMessage(failure())).toBe('The website session could not be copied. The tab was not moved.');
});

it('offers the same recovery for a safe failure from a specific storage phase', async () => {
  const api = client();
  api.transferTabSession.mockRejectedValueOnce(new Error('The website’s stored data could not be read.')).mockResolvedValueOnce({ result: 'empty' });
  api.confirm.mockResolvedValue(true);
  await expect(prepareTabSessionTransfer(api, 'source', 'target')).resolves.toEqual({ result: 'empty' });
  expect(api.confirm.mock.calls[0][0].detail).toContain('The website’s stored data could not be read.');
});

it.each([true, false])('offers both sessions and leaves both tabs alone on cancel (copy: %s)', async (copy) => {
  const api = client();
  api.transferTabSession.mockResolvedValue({ result: 'existing', origin: 'https://mail.example.com' });
  api.choose.mockResolvedValue('cancel');
  await expect(prepareTabSessionTransfer(api, 'a', 'b', copy, 'Work')).resolves.toBeUndefined();
  expect(api.choose).toHaveBeenCalledWith(expect.objectContaining({
    detail: expect.stringContaining('Work already has cookies and site data for mail.example.com'),
    confirm: 'Use existing session', alternative: 'Replace session',
  }));
  expect(api.transferTabSession).toHaveBeenCalledTimes(1);
});

it('rechecks the destination and never writes when the existing session is chosen', async () => {
  const api = client();
  api.choose.mockResolvedValue('confirm');
  api.transferTabSession.mockResolvedValueOnce({result:'existing',origin:'https://mail.example.com'}).mockResolvedValueOnce({result:'empty'});
  await expect(prepareTabSessionTransfer(api, 'a', 'b', true)).resolves.toEqual({result:'existing',origin:'https://mail.example.com'});
  expect(api.transferTabSession.mock.calls).toEqual([['a','b'],['a','b',false]]);
  api.transferTabSession.mockResolvedValueOnce({result:'existing',origin:'https://mail.example.com'}).mockRejectedValueOnce(new Error('This tab or group is no longer available.'));
  await expect(prepareTabSessionTransfer(api, 'a', 'b', true)).rejects.toThrow('no longer available');
  expect(api.choose).toHaveBeenCalledTimes(2);
});

it.each([true, false])('replaces the destination session only after that choice (copy: %s)', async (copy) => {
  const api = client();
  api.choose.mockResolvedValue('alternative');
  api.transferTabSession.mockResolvedValueOnce({result:'existing',origin:'https://mail.example.com'}).mockResolvedValueOnce({result:'copied'});
  await expect(prepareTabSessionTransfer(api, 'a', 'b', copy)).resolves.toEqual({result:'copied'});
  expect(api.transferTabSession.mock.calls).toEqual([['a','b'],['a','b',{replace:'https://mail.example.com'}]]);
  expect(api.confirm).not.toHaveBeenCalled();
});

it('offers the existing session when replacement fails, but not for a stale target', async () => {
  const api = client();
  api.choose.mockResolvedValue('alternative');
  api.confirm.mockResolvedValue(true);
  api.transferTabSession.mockResolvedValueOnce({result:'existing',origin:'https://mail.example.com'})
    .mockRejectedValueOnce(new Error('This site has too much storage to transfer safely.')).mockResolvedValueOnce({result:'empty'});
  await expect(prepareTabSessionTransfer(api, 'a', 'b', true)).resolves.toEqual({result:'empty'});
  expect(api.confirm.mock.calls[0][0]).toMatchObject({confirm:'Use existing session', detail: expect.stringContaining('too much storage')});
  api.transferTabSession.mockResolvedValueOnce({result:'existing',origin:'https://mail.example.com'}).mockRejectedValueOnce(new Error('This tab or group is no longer available.'));
  await expect(prepareTabSessionTransfer(api, 'a', 'b', true)).rejects.toThrow('no longer available');
  expect(api.confirm).toHaveBeenCalledTimes(1);
});

it('leaves shared logins and empty destinations free of a conflict prompt', async () => {
  const api = client();
  for (const result of ['shared', 'copied', 'empty']) {
    api.transferTabSession.mockResolvedValue({result});
    await expect(prepareTabSessionTransfer(api, 'a', 'b')).resolves.toEqual({result});
    await expect(prepareTabSessionTransfer(api, 'a', 'b', true)).resolves.toEqual({result});
  }
  expect(api.choose).not.toHaveBeenCalled();
  expect(api.confirm).not.toHaveBeenCalled();
});
