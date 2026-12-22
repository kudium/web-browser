import {
  type PasskeyAnswer,
  adaptPasskeyRequests,
  passkeyFailureMessage,
} from '../browser/passkeyFeedback';

const flush = async () => {
  for (let n = 0; n < 10; n++) await Promise.resolve();
};
function setup({ phones = 'none' as 'system' | 'kudium' | 'none' } = {}) {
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
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: 'visible',
  });
  let answer!: (value?: PasskeyAnswer) => void;
  const ask = jest.fn(
    (_report: any) =>
      new Promise<PasskeyAnswer>((resolve) => {
        answer = resolve;
      }),
  );
  const release = jest.fn();
  adaptPasskeyRequests(ask, release, phones);
  return {
    get,
    create,
    ask,
    release,
    answer: (value?: PasskeyAnswer) => answer(value),
  };
}
const refused = () => new DOMException('sensitive text', 'NotAllowedError');
const publicKey = (extra = {}): any => ({
  publicKey: { challenge: new Uint8Array([1, 2]), ...extra },
});
afterEach(() => {
  jest.restoreAllMocks();
  for (const name of [
    'PublicKeyCredential',
    'AuthenticatorAssertionResponse',
    'AuthenticatorAttestationResponse',
  ])
    delete (globalThis as any)[name];
});

it('preserves successful assertions, request arguments and receiver', async () => {
  const s = setup();
  const assertion = { type: 'public-key', response: { signature: 'private' } };
  s.get.mockResolvedValue(assertion);
  const options = publicKey();
  expect(await navigator.credentials.get(options)).toBe(assertion);
  expect(s.get.mock.calls[0][0]).toBe(options);
  expect(s.get.mock.contexts[0]).toBe(navigator.credentials);
  expect(s.ask).not.toHaveBeenCalled();
});

it.each([true, false])(
  'holds an instant rejection until the user answers (activation: %s)',
  async (isActive) => {
    const s = setup();
    (navigator.userActivation as any).isActive = isActive;
    const failure = refused();
    s.get.mockRejectedValue(failure);
    const settled = jest.fn();
    const request = navigator.credentials.get(publicKey({ timeout: 60000 }));
    request.then(settled, settled);
    await flush();
    expect(settled).not.toHaveBeenCalled();
    // No challenge, credential, username or vendor text leaves the page.
    expect(s.ask).toHaveBeenCalledWith({
      id: 1,
      operation: 'get',
      error: 'NotAllowedError',
      hold: true,
      remote: false,
      detached: false,
      timeout: 60000,
    });
    s.answer();
    await expect(request).rejects.toBe(failure);
    expect(s.release).toHaveBeenCalledWith(1);
  },
);

it('does not ask again after a native prompt was already answered', async () => {
  const s = setup();
  const failure = refused();
  let now = 0;
  jest.spyOn(performance, 'now').mockImplementation(() => now);
  s.get.mockImplementation(async () => {
    now = 4000;
    throw failure;
  });
  await expect(navigator.credentials.get(publicKey())).rejects.toBe(failure);
  expect(s.ask).not.toHaveBeenCalled();
});

it('stops waiting as soon as the website aborts a held request', async () => {
  const s = setup();
  s.get.mockRejectedValue(refused());
  const controller = new AbortController();
  const request = navigator.credentials.get({
    ...publicKey(),
    signal: controller.signal,
  });
  await flush();
  expect(s.ask).toHaveBeenCalledTimes(1);
  const outcome = expect(request).rejects.toBe('site stopped');
  controller.abort('site stopped');
  await outcome;
  expect(s.release).toHaveBeenCalledWith(1);
});

it('waits for a background page to become visible before asking', async () => {
  const s = setup();
  s.get.mockRejectedValue(refused());
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: 'hidden',
  });
  const request = navigator.credentials.get(publicKey());
  await flush();
  expect(s.ask).not.toHaveBeenCalled();
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: 'visible',
  });
  document.dispatchEvent(new Event('visibilitychange'));
  await flush();
  expect(s.ask).toHaveBeenCalledTimes(1);
  s.answer();
  await expect(request).rejects.toThrow();
});

it('keeps conditional requests pending until the website aborts them', async () => {
  const s = setup();
  const settled = jest.fn();
  const controller = new AbortController();
  const request = navigator.credentials.get({
    ...publicKey(),
    mediation: 'conditional',
    signal: controller.signal,
  });
  request.then(settled, settled);
  await flush();
  expect(settled).not.toHaveBeenCalled();
  expect(s.get).not.toHaveBeenCalled();
  const outcome = expect(request).rejects.toBe('done');
  controller.abort('done');
  await outcome;
  expect(s.ask).not.toHaveBeenCalled();
});

it('never prompts for automatic passkey creation', async () => {
  const s = setup();
  await expect(
    navigator.credentials.create({
      ...publicKey(),
      mediation: 'conditional',
    } as any),
  ).rejects.toMatchObject({ name: 'NotAllowedError' });
  expect(s.create).not.toHaveBeenCalled();
  expect(s.ask).not.toHaveBeenCalled();
});

it('explains phone-only passkeys instead of waiting silently', async () => {
  const phone = publicKey({
    allowCredentials: [{ id: new Uint8Array([1]), transports: ['hybrid'] }],
  });
  const s = setup();
  const request = navigator.credentials.get(phone);
  await flush();
  expect(s.get).not.toHaveBeenCalled();
  expect(s.ask.mock.calls[0][0]).toMatchObject({ remote: true, hold: true });
  s.answer();
  await expect(request).rejects.toMatchObject({ name: 'NotAllowedError' });

  const native = setup({ phones: 'system' });
  native.get.mockResolvedValue('from phone');
  expect(await navigator.credentials.get(phone)).toBe('from phone');
});

it('still offers security keys when only some passkeys are on a phone', async () => {
  const s = setup();
  s.get.mockResolvedValue('from key');
  const options = publicKey({
    allowCredentials: [
      { id: new Uint8Array([1]), transports: ['hybrid'] },
      { id: new Uint8Array([2]), transports: ['usb'] },
    ],
  });
  expect(await navigator.credentials.get(options)).toBe('from key');
});

it('reports when a password manager has detached from the page', async () => {
  const s = setup();
  s.get.mockRejectedValue(refused());
  navigator.credentials.get = navigator.credentials.get.bind(
    navigator.credentials,
  );
  const request = navigator.credentials.get(publicKey());
  await flush();
  expect(s.ask.mock.calls[0][0]).toMatchObject({ detached: true });
  s.answer();
  await expect(request).rejects.toThrow();
  expect(
    passkeyFailureMessage('NotAllowedError', 'get', { detached: true }).detail,
  ).toContain('Excluded domains');
});

it('returns configuration errors at once and reports only explicit requests', async () => {
  const s = setup();
  const failure = new DOMException('', 'SecurityError');
  s.create.mockRejectedValue(failure);
  await expect(navigator.credentials.create(publicKey())).rejects.toBe(failure);
  expect(s.ask.mock.calls[0][0]).toMatchObject({
    operation: 'create',
    error: 'SecurityError',
    hold: false,
  });
  (navigator.userActivation as any).isActive = false;
  await expect(navigator.credentials.create(publicKey())).rejects.toBe(failure);
  expect(s.ask).toHaveBeenCalledTimes(1);
  expect(passkeyFailureMessage('SecurityError', 'create').providerAction).toBe(
    false,
  );
  expect(passkeyFailureMessage('InvalidStateError', 'create').message).toBe(
    'A passkey may already exist',
  );
});

it('leaves ordinary credential requests alone', async () => {
  const s = setup();
  s.get.mockRejectedValue(refused());
  await expect(
    navigator.credentials.get({ password: true } as any),
  ).rejects.toThrow();
  expect(s.ask).not.toHaveBeenCalled();
});

it('advertises only capabilities this browser can complete', async () => {
  const native = {
    hybridTransport: true,
    immediateGet: true,
    conditionalCreate: true,
    conditionalGet: true,
    passkeyPlatformAuthenticator: true,
    userVerifyingPlatformAuthenticator: false,
    relatedOrigins: true,
  };
  (globalThis as any).PublicKeyCredential = {
    getClientCapabilities: async () => native,
  };
  setup();
  expect(
    await (globalThis as any).PublicKeyCredential.getClientCapabilities(),
  ).toEqual({
    ...native,
    hybridTransport: false,
    immediateGet: false,
    conditionalCreate: false,
    passkeyPlatformAuthenticator: false,
  });
});

const bytes = (...values: number[]) => new Uint8Array(values);
const phoneAnswer = {
  id: 'AQI',
  clientDataJSON: 'e30',
  authenticatorData: 'Aw',
};
function credentialTypes() {
  for (const name of [
    'PublicKeyCredential',
    'AuthenticatorAssertionResponse',
    'AuthenticatorAttestationResponse',
  ])
    (globalThis as any)[name] = class {};
}

it('offers the phone before a native prompt for synced credentials', async () => {
  credentialTypes();
  const s = setup({ phones: 'kudium' });
  s.get.mockRejectedValue(refused());
  const request = navigator.credentials.get(
    publicKey({
      rpId: 'google.com',
      allowCredentials: [
        { id: bytes(1, 2).buffer, transports: ['hybrid', 'internal'] },
      ],
    }),
  );
  await flush();
  expect(s.get).not.toHaveBeenCalled();
  expect(s.ask.mock.calls[0][0].choose).toBe(true);
  expect(s.ask.mock.calls[0][0].request).toEqual({
    operation: 'get',
    challenge: 'AQI',
    rpId: 'google.com',
    allow: ['AQI'],
    userVerification: 'preferred',
  });
  s.answer({
    credential: { ...phoneAnswer, signature: 'BA', userHandle: 'BQ' },
  });
  const credential = (await request) as any;
  expect(credential).toBeInstanceOf((globalThis as any).PublicKeyCredential);
  expect(credential.response).toBeInstanceOf(
    (globalThis as any).AuthenticatorAssertionResponse,
  );
  expect([...new Uint8Array(credential.rawId)]).toEqual([1, 2]);
  expect([...new Uint8Array(credential.response.signature)]).toEqual([4]);
  expect(credential.getClientExtensionResults()).toEqual({});
  expect(JSON.parse(JSON.stringify(credential))).toMatchObject({
    id: 'AQI',
    type: 'public-key',
    response: { signature: 'BA', userHandle: 'BQ' },
  });
  expect(s.release).toHaveBeenCalledWith(1);
});

const registration = (selection: object, extra = {}): any => ({
  publicKey: {
    challenge: bytes(1),
    rp: { name: 'Example' },
    user: { id: bytes(1), name: 'alice', displayName: 'Alice' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    authenticatorSelection: selection,
    ...extra,
  },
});

it('lets a phone and a security key race, and cancels the loser', async () => {
  credentialTypes();
  const s = setup({ phones: 'kudium' });
  let native!: AbortSignal;
  s.create.mockImplementation(({ signal }: any) => {
    native = signal;
    return new Promise(() => {});
  });
  const selection = { authenticatorAttachment: 'cross-platform' };
  const request = navigator.credentials.create(
    registration(selection, { extensions: { credProps: true } }),
  );
  await flush();
  expect(s.ask.mock.calls[0][0]).toMatchObject({
    roaming: true,
    hold: true,
    request: { residentKey: 'discouraged', credProps: true },
  });
  s.answer({
    credential: {
      ...phoneAnswer,
      attestationObject: 'AQ',
      publicKey: 'Ag',
      publicKeyAlgorithm: -7,
      residentKey: true,
    },
  });
  const credential = (await request) as any;
  expect(credential.response.getPublicKeyAlgorithm()).toBe(-7);
  expect(credential.response.getTransports()).toEqual(['hybrid', 'internal']);
  expect(credential.getClientExtensionResults()).toEqual({
    credProps: { rk: true },
  });
  expect(native.aborted).toBe(true);

  const key = { type: 'public-key' };
  s.create.mockResolvedValue(key);
  expect(await navigator.credentials.create(registration(selection))).toBe(key);
  expect(s.release).toHaveBeenLastCalledWith(2);
});

it('ends the security key wait when the user cancels the choice', async () => {
  const s = setup({ phones: 'kudium' });
  let native!: AbortSignal;
  s.create.mockImplementation(({ signal }: any) => {
    native = signal;
    return new Promise(() => {});
  });
  const request = navigator.credentials.create(
    registration({ authenticatorAttachment: 'cross-platform' }),
  );
  await flush();
  s.answer();
  await expect(request).rejects.toMatchObject({ name: 'NotAllowedError' });
  expect(native.aborted).toBe(true);
});

it('does not offer a phone when the website wants a passkey on this device', async () => {
  const s = setup({ phones: 'kudium' });
  s.create.mockRejectedValue(refused());
  void navigator.credentials
    .create(registration({ authenticatorAttachment: 'platform' }))
    .catch(() => {});
  await flush();
  expect(s.ask.mock.calls[0][0].request).toBeUndefined();
});

it('reports a passkey that already exists on the phone', async () => {
  const s = setup({ phones: 'kudium' });
  s.create.mockRejectedValue(refused());
  const request = navigator.credentials.create(registration({}));
  await flush();
  s.answer({ error: 'InvalidStateError' });
  await expect(request).rejects.toMatchObject({ name: 'InvalidStateError' });
});

it('advertises phone passkeys when Kudium can complete them', async () => {
  (globalThis as any).PublicKeyCredential = {
    getClientCapabilities: async () => ({
      hybridTransport: true,
      userVerifyingPlatformAuthenticator: false,
    }),
  };
  setup({ phones: 'kudium' });
  expect(
    await (globalThis as any).PublicKeyCredential.getClientCapabilities(),
  ).toMatchObject({
    hybridTransport: true,
    passkeyPlatformAuthenticator: true,
  });
});


it('defers native sign-in until chosen and passes the original options exactly once', async () => {
  const s = setup({ phones: 'kudium' });
  const options = publicKey();
  const credential = { type: 'public-key' };
  s.get.mockResolvedValue(credential);
  const result = navigator.credentials.get(options);
  await flush();
  expect(s.get).not.toHaveBeenCalled();
  expect(s.ask.mock.calls[0][0]).toMatchObject({ choose: true, request: { allow: [] } });
  s.answer('native');
  expect(await result).toBe(credential);
  expect(s.get).toHaveBeenCalledTimes(1);
  expect(s.get.mock.calls[0][0]).toBe(options);
  expect(s.ask).toHaveBeenCalledTimes(1);
});

it('cancel and website abort both close the chooser without launching native sign-in', async () => {
  const s = setup({ phones: 'kudium' });
  const first = navigator.credentials.get(publicKey());
  await flush();
  s.answer();
  await expect(first).rejects.toMatchObject({ name: 'NotAllowedError' });
  const abort = new AbortController();
  const second = navigator.credentials.get({ ...publicKey(), signal: abort.signal });
  await flush();
  abort.abort();
  await expect(second).rejects.toMatchObject({ name: 'AbortError' });
  s.answer('native');
  await flush();
  expect(s.get).not.toHaveBeenCalled();
  expect(s.release.mock.calls).toEqual([[1], [2]]);
});

it.each(['silent', 'immediate'])('keeps %s requests out of the QR picker', async mediation => {
  const s = setup({ phones: 'kudium' });
  s.get.mockRejectedValue(refused());
  await expect(navigator.credentials.get({ ...publicKey(), mediation })).rejects.toMatchObject({ name: 'NotAllowedError' });
  expect(s.ask).not.toHaveBeenCalled();
});
