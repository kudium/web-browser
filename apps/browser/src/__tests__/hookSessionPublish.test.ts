/** @jest-environment node */
import { createHash } from 'crypto';
import {
  prepareHookPublication,
  publishPrepared,
} from '../main/hookSessionPublish';

jest.mock('../main/hookMarketplace', () => ({
  hookPublisher: () => mockPublisher,
}));
const author = { id: 'alice' };
const accountId = createHash('sha256')
  .update('better-auth\0alice')
  .digest('hex');
const account = { email: 'alice@example.test', signedIn: true, accountId };
const mockPublisher = {
  account,
  publish: jest.fn(async (_input: any) => ({ id: 'demo', version: 4 })),
  uploadImage: jest.fn(async () => 'a/b'),
};
const hook = {
  name: 'Focus',
  id: 'one',
  enabled: true,
  before: '',
  after: '',
  css: 'main{color:green}',
  path: '/*',
};
const origin = 'https://example.org',
  signal = new AbortController().signal;
const shots = new Map([
  [
    'picture',
    {
      width: 100,
      height: 100,
      png: Buffer.from('preview'),
      preview: 'data:image/jpeg;base64,cA==',
    },
  ],
]);
const response = (data: unknown) =>
  ({ ok: true, json: async () => data }) as Response;
const original = global.fetch;
beforeEach(() => {
  jest.clearAllMocks();
  mockPublisher.account = account;
  global.fetch = jest.fn(async (url: any) =>
    String(url).includes('?')
      ? response({ items: [{ hook: { id: 'demo', name: 'Focus' }, author }] })
      : String(url).endsWith('package')
        ? response({
            publisher: author,
            version: 4,
            package: mockPublisher.publish.mock.calls[0][0].package,
          })
        : response({
            author,
            hook: { version: 3 },
            package: {
              schemaVersion: 1,
              minimumBrowserVersion: '1.0.24',
              name: 'Focus',
              description: 'Saved description',
              license: 'MIT',
              applicability: 'site',
              sites: [{ host: 'example.org', includeSubdomains: false }],
              path: '/*',
              lifecycle: { before: '', after: '', css: 'main{}' },
            },
          }),
  );
});
afterEach(() => {
  global.fetch = original;
});
test('preparation is read only and automatically finds the owned listing, then verifies the public package', async () => {
  const plan = await prepareHookPublication(
    hook,
    origin,
    { screenshots: ['picture'] },
    shots,
    signal,
  );
  expect(plan.summary).toMatchObject({
    listingId: 'demo',
    version: 4,
    description: 'Saved description',
  });
  expect(mockPublisher.uploadImage).not.toHaveBeenCalled();
  expect(mockPublisher.publish).not.toHaveBeenCalled();
  const result = await publishPrepared(plan, signal, () => {});
  expect(result).toMatchObject({
    version: 4,
    published: true,
    submitted: true,
  });
  expect(mockPublisher.publish.mock.calls[0][0]).toMatchObject({
    id: 'demo',
    expectedVersion: 3,
    images: ['a/b'],
  });
});
test('does not replace existing screenshots when omitted, and never reports a pending release as public', async () => {
  const plan = await prepareHookPublication(hook, origin, {}, shots, signal);
  global.fetch = jest.fn(async () => response({ version: 3 }));
  const result = await publishPrepared(plan, signal, () => {});
  expect(result.published).toBe(false);
  expect(mockPublisher.publish.mock.calls[0][0]).not.toHaveProperty('images');
});
test('stale versions and changed account abort before upload', async () => {
  await expect(
    prepareHookPublication(
      hook,
      origin,
      { listingId: 'demo', expectedVersion: 2 },
      shots,
      signal,
    ),
  ).rejects.toThrow('changed');
  const plan = await prepareHookPublication(
    hook,
    origin,
    { screenshots: ['picture'] },
    shots,
    signal,
  );
  mockPublisher.account = { ...account, accountId: 'other' };
  await expect(publishPrepared(plan, signal, () => {})).rejects.toThrow(
    'changed',
  );
  expect(mockPublisher.uploadImage).not.toHaveBeenCalled();
  expect(mockPublisher.publish).not.toHaveBeenCalled();
});
test('explicit alternate login is bound to the reviewed publisher during writes', async () => {
  const session = {
    fetch: jest.fn(async (url: string, _init: any) =>
      url.endsWith('publishing-account')
        ? response({ email: account.email, id: author.id })
        : response({ id: 'demo', version: 4 }),
    ),
  };
  const plan = await prepareHookPublication(
    hook,
    origin,
    { account: account.email },
    shots,
    signal,
    session as any,
  );
  await publishPrepared(plan, signal, () => {});
  expect(session.fetch.mock.calls[1][1].headers['X-Kudium-Publisher']).toBe(
    'alice',
  );
  expect(mockPublisher.publish).not.toHaveBeenCalled();
});
