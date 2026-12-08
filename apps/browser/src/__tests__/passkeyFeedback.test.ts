import {
  observePasskeyFailures,
  passkeyFailureMessage,
} from '../browser/passkeyFeedback';

function setup() {
  const get = jest.fn();
  const create = jest.fn();
  Object.defineProperty(globalThis, 'isSecureContext', {
    configurable: true,
    value: true,
  });
  Object.defineProperty(navigator, 'credentials', {
    configurable: true,
    value: { get, create },
  });
  Object.defineProperty(navigator, 'userActivation', {
    configurable: true,
    value: { isActive: true },
  });
  const report = jest.spyOn(window, 'postMessage').mockImplementation(() => {});
  observePasskeyFailures();
  return { get, create, report };
}
afterEach(() => jest.restoreAllMocks());

it('preserves successful assertions, request arguments and receiver', async () => {
  const s = setup();
  const assertion = { type: 'public-key', response: { signature: 'private' } };
  s.get.mockResolvedValue(assertion);
  const options = { publicKey: { challenge: new Uint8Array([1, 2]) } };
  expect(await navigator.credentials.get(options)).toBe(assertion);
  expect(s.get.mock.calls[0][0]).toBe(options);
  expect(s.get.mock.contexts[0]).toBe(navigator.credentials);
  expect(s.report).not.toHaveBeenCalled();
});

it('reports explicit failures without copying credential data or changing the error', async () => {
  const s = setup();
  const failure = new DOMException('sensitive vendor text', 'NotAllowedError');
  s.get.mockRejectedValue(failure);
  await expect(
    navigator.credentials.get({
      publicKey: { challenge: new Uint8Array([1]) },
    }),
  ).rejects.toBe(failure);
  expect(s.report).toHaveBeenCalledWith(
    {
      type: 'kudium-passkey-failure',
      operation: 'get',
      error: 'NotAllowedError',
    },
    location.origin,
  );
});

it.each(['conditional', 'aborted', 'no activation', 'ordinary credential'])(
  'does not show feedback for %s requests',
  async (kind) => {
    const s = setup();
    s.get.mockRejectedValue(new DOMException('', 'NotAllowedError'));
    const options: any = { publicKey: { challenge: new Uint8Array([1]) } };
    if (kind === 'conditional') options.mediation = 'conditional';
    if (kind === 'aborted') options.signal = { aborted: true };
    if (kind === 'no activation')
      (navigator.userActivation as any).isActive = false;
    if (kind === 'ordinary credential') delete options.publicKey;
    await expect(navigator.credentials.get(options)).rejects.toThrow();
    expect(s.report).not.toHaveBeenCalled();
  },
);

it('observes registration failures and keeps security errors distinct', async () => {
  const s = setup();
  s.create.mockRejectedValue(new DOMException('', 'SecurityError'));
  await expect(
    navigator.credentials.create({ publicKey: {} as any }),
  ).rejects.toThrow();
  expect(s.report.mock.calls[0][0]).toMatchObject({
    operation: 'create',
    error: 'SecurityError',
  });
  expect(
    passkeyFailureMessage('SecurityError', 'create', false).providerAction,
  ).toBe(false);
  expect(
    passkeyFailureMessage('InvalidStateError', 'create', false).message,
  ).toBe('A passkey may already exist');
});
