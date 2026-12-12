/** @jest-environment node */
import { runInNewContext } from 'vm';
import { TextEncoder, TextDecoder } from 'util';
import { aiEvaluateRequest, evaluateExpression } from '../main/aiEvaluate';
import { mcpArguments } from '../main/mcp';
import { aiToolParameters } from '../browser/aiToolSchemas';
import { AIScriptAPI } from '../main/aiScriptApi';
const request = {
  tabId: 't1',
  source: 'return args.n + 1',
  intent: 'Read exact page state',
  args: { n: 41 },
};

it('requires explicit tab, source and intent on each entry path', () => {
  expect(aiEvaluateRequest(request).timeoutMs).toBe(10000);
  expect(mcpArguments('evaluate', request).args).toEqual(request);
  expect(aiToolParameters('evaluate').required).toEqual([
    'tabId',
    'source',
    'intent',
  ]);
  for (const missing of ['tabId', 'source', 'intent']) {
    const invalid = { ...request, [missing]: undefined };
    expect(() => aiEvaluateRequest(invalid)).toThrow();
    expect(() => mcpArguments('evaluate', invalid)).toThrow();
  }
  expect(() => aiEvaluateRequest({ ...request, timeoutMs: 30001 })).toThrow(
    'timeoutMs',
  );
  expect(() => aiEvaluateRequest({ ...request, intent: '\n' })).toThrow(
    'intent',
  );
  expect(() =>
    aiEvaluateRequest({ ...request, args: 'x'.repeat(110000) }),
  ).toThrow('args');
});

it('serializes async results, reports invalid JSON and bounds UTF-8 output', async () => {
  class Node {}
  const execute = (source: string, args?: unknown) =>
    runInNewContext(evaluateExpression(source, args), {
      Node,
      window: {},
      document: { body: new Node() },
      TextEncoder,
      TextDecoder,
    });
  await expect(
    execute('return args.n+1 // trailing comment', { n: 41 }),
  ).resolves.toEqual({ ok: true, value: 42 });
  await expect(
    execute('await Promise.resolve();return "done"'),
  ).resolves.toEqual({ ok: true, value: 'done' });
  await expect(execute('throw new Error("boom")')).resolves.toMatchObject({
    ok: false,
    error: expect.stringContaining('boom'),
  });
  for (const source of [
    'return undefined',
    'return ()=>{}',
    'return 1n',
    'return document.body',
    'const a={};a.a=a;return a',
  ]) {
    await expect(execute(source)).resolves.toMatchObject({
      ok: false,
      error: expect.any(String),
    });
  }
  const result = await execute('return "🙂".repeat(60000)');
  expect(result.ok).toBe(true);
  expect(result.truncated).toBe(true);
  expect(Buffer.byteLength(result.value)).toBeLessThanOrEqual(100 * 1024);
});

it('routes Page.evaluate through the same tool with frame, args and consent intent', async () => {
  const dispatch = jest.fn(async () => ({ ok: true, value: 42 }));
  const api = new AIScriptAPI(dispatch, { scopeTab: () => 't1' });
  await api.invoke('evaluate', {
    ...request,
    frameId: 'editor',
    timeoutMs: 500,
  });
  expect(dispatch).toHaveBeenCalledWith(
    'evaluate',
    { ...request, frameId: 'editor', timeoutMs: 500 },
    expect.anything(),
  );
});
