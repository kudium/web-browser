export interface PasskeyFailureReport {
  id: number;
  operation: 'get' | 'create';
  error: string;
  /** The website is still waiting, so release it only after the user answers. */
  hold: boolean;
  /** Every accepted passkey lives on a phone or tablet. */
  remote: boolean;
  /** A password manager attached to this page, then removed itself. */
  detached: boolean;
  timeout?: number;
  /** Ask before starting a native sign-in that may wait indefinitely. */
  choose?: boolean;
  /** Chromium is waiting for a security key while the sheet is open. */
  roaming?: boolean;
  /** Present only when a phone may answer this request. */
  request?: Record<string, unknown>;
}

/** A native choice continues the original browser request unchanged. */
export type PasskeyAnswer =
  | 'native'
  | { credential: Record<string, any>; error?: undefined }
  | { error: 'InvalidStateError'; credential?: undefined }
  | undefined;

/**
 * Runs in the page world, before extension content scripts, so a password
 * manager can still answer first and fall back to this native path.
 *
 * Electron has no passkey UI: it rejects a request it cannot serve within a few
 * milliseconds. Browsers wait for the user instead, and websites depend on it.
 * Google, for example, retries an instant failure by redirecting forever.
 * Must stay self-contained: it is serialized into the session preload.
 */
export function adaptPasskeyRequests(
  ask: (report: PasskeyFailureReport) => Promise<PasskeyAnswer>,
  release: (id: number) => void,
  phones: 'system' | 'kudium' | 'none',
) {
  if (!globalThis.isSecureContext || !navigator.credentials) return;
  const credentials = navigator.credentials;
  let sequence = 0;

  const publicKeyCredential = (globalThis as any).PublicKeyCredential;
  const capabilities = publicKeyCredential?.getClientCapabilities;
  if (typeof capabilities === 'function') {
    // Chromium reports its own features, including ones Electron has no UI for.
    Object.defineProperty(publicKeyCredential, 'getClientCapabilities', {
      configurable: true,
      writable: true,
      value: async function getClientCapabilities() {
        const native: Record<string, boolean> = await Reflect.apply(
          capabilities,
          publicKeyCredential,
          [],
        );
        return {
          ...native,
          conditionalCreate: false,
          immediateGet: false,
          ...(phones !== 'system' && {
            hybridTransport: phones === 'kudium',
            passkeyPlatformAuthenticator:
              phones === 'kudium' ||
              native.userVerifyingPlatformAuthenticator === true,
          }),
        };
      },
    });
  }

  const encode = (source: BufferSource) => {
    const view = ArrayBuffer.isView(source)
      ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
      : new Uint8Array(source);
    let binary = '';
    view.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    return btoa(binary)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  };
  const decode = (text: string) =>
    Uint8Array.from(
      atob(text.replace(/-/g, '+').replace(/_/g, '/')),
      (character) => character.charCodeAt(0),
    ).buffer;

  /** Only what a phone needs. Undefined keeps the phone option hidden. */
  const phoneRequest = (operation: 'get' | 'create', publicKey: any) => {
    if (phones !== 'kudium') return undefined;
    const ids = (list: any) =>
      Array.from(list || [], (item: any) => encode(item.id));
    const level = (value: unknown) =>
      value === 'required' || value === 'discouraged' ? value : 'preferred';
    try {
      const common = {
        operation,
        challenge: encode(publicKey.challenge),
      };
      if (operation === 'get')
        return {
          ...common,
          ...(publicKey.rpId !== undefined && { rpId: String(publicKey.rpId) }),
          allow: ids(publicKey.allowCredentials),
          userVerification: level(publicKey.userVerification),
        };
      const selection = publicKey.authenticatorSelection || {};
      // The website asked for a passkey on this device.
      if (selection.authenticatorAttachment === 'platform') return undefined;
      const algorithms = Array.from(
        publicKey.pubKeyCredParams || [],
        (item: any) => Number(item.alg),
      );
      return {
        ...common,
        ...(publicKey.rp.id !== undefined && { rpId: String(publicKey.rp.id) }),
        rpName: String(publicKey.rp.name),
        userId: encode(publicKey.user.id),
        userName: String(publicKey.user.name),
        userDisplayName: String(publicKey.user.displayName),
        algorithms: algorithms.length ? algorithms : [-7, -257],
        exclude: ids(publicKey.excludeCredentials),
        residentKey: ['required', 'preferred', 'discouraged'].includes(
          selection.residentKey,
        )
          ? selection.residentKey
          : selection.requireResidentKey
            ? 'required'
            : 'discouraged',
        userVerification: level(selection.userVerification),
        credProps: publicKey.extensions?.credProps === true,
      };
    } catch {
      return undefined;
    }
  };

  const phoneCredential = (
    operation: 'get' | 'create',
    answer: Record<string, any>,
    credProps: boolean,
  ) => {
    const world = globalThis as any;
    const create = (
      type: any,
      fields: Record<string, unknown>,
      methods: Record<string, () => unknown>,
    ) => {
      const object = Object.create(type.prototype);
      for (const [name, value] of Object.entries(fields))
        Object.defineProperty(object, name, { value, enumerable: true });
      for (const [name, value] of Object.entries(methods))
        Object.defineProperty(object, name, { value });
      return object;
    };
    const transports = ['hybrid', 'internal'];
    const extensions =
      operation === 'create' && credProps
        ? { credProps: { rk: answer.residentKey === true } }
        : {};
    const clientDataJSON = decode(answer.clientDataJSON);
    const authenticatorData = decode(answer.authenticatorData);
    const response =
      operation === 'get'
        ? create(
            world.AuthenticatorAssertionResponse,
            {
              clientDataJSON,
              authenticatorData,
              signature: decode(answer.signature),
              userHandle: answer.userHandle ? decode(answer.userHandle) : null,
            },
            {},
          )
        : create(
            world.AuthenticatorAttestationResponse,
            {
              clientDataJSON,
              attestationObject: decode(answer.attestationObject),
            },
            {
              getAuthenticatorData: () => authenticatorData,
              getPublicKey: () => decode(answer.publicKey),
              getPublicKeyAlgorithm: () => answer.publicKeyAlgorithm,
              getTransports: () => [...transports],
            },
          );
    const shared = {
      id: answer.id,
      type: 'public-key',
      authenticatorAttachment: 'cross-platform',
    };
    return create(
      world.PublicKeyCredential,
      { ...shared, rawId: decode(answer.id), response },
      {
        getClientExtensionResults: () => ({ ...extensions }),
        toJSON: () => ({
          ...shared,
          rawId: answer.id,
          clientExtensionResults: { ...extensions },
          response: {
            clientDataJSON: answer.clientDataJSON,
            authenticatorData: answer.authenticatorData,
            ...(operation === 'get'
              ? {
                  signature: answer.signature,
                  ...(answer.userHandle && { userHandle: answer.userHandle }),
                }
              : {
                  attestationObject: answer.attestationObject,
                  publicKey: answer.publicKey,
                  publicKeyAlgorithm: answer.publicKeyAlgorithm,
                  transports: [...transports],
                }),
          },
        }),
      },
    );
  };

  for (const operation of ['get', 'create'] as const) {
    const original = credentials[operation];
    if (typeof original !== 'function') continue;
    Object.defineProperty(credentials, operation, {
      configurable: true,
      writable: true,
      value: async function (this: CredentialsContainer, ...args: any[]) {
        const options = args[0];
        const publicKey = options?.publicKey;
        if (!publicKey) return Reflect.apply(original, this, args);
        const signal: AbortSignal | undefined = options.signal;
        const untilAborted = () =>
          new Promise<never>((_resolve, reject) => {
            if (signal?.aborted) reject(signal.reason);
            else
              signal?.addEventListener('abort', () => reject(signal.reason), {
                once: true,
              });
          });

        if (options.mediation === 'conditional') {
          // An autofill request is never an error: it waits until the website
          // aborts it. Rejecting would also win the race against a password
          // manager that is still offering its own passkeys.
          if (operation === 'get') return untilAborted();
          throw new DOMException(
            'Automatic passkey creation is not supported.',
            'NotAllowedError',
          );
        }

        // Never turn silent or immediate requests into an interactive sheet.
        if (operation === 'get' && phones === 'kudium' && (
          options.mediation === 'silent' || options.mediation === 'immediate' ||
          publicKey.extensions?.appid || publicKey.extensions?.prf ||
          publicKey.extensions?.largeBlob ||
          (document as any).featurePolicy?.allowsFeature('publickey-credentials-get') === false
        )) return Reflect.apply(original, this, args);

        let remote = false;
        let phoneEligible = false;
        let roaming = false;
        if (phones !== 'system') {
          try {
            if (operation === 'get') {
              const lists = Array.from(
                publicKey.allowCredentials || [],
                (item: any) => Array.from(item.transports || []) as string[],
              );
              const phone = (name: string) =>
                name === 'hybrid' || name === 'cable';
              phoneEligible = !lists.length || lists.some(names => !names.length || names.some(phone));
              const elsewhere =
                lists.length > 0 &&
                lists.every(
                  (names) => names.length > 0 && !names.includes('internal'),
                );
              remote = elsewhere && lists.every((names) => names.every(phone));
              roaming =
                !remote &&
                elsewhere &&
                lists.some((names) => names.some(phone));
            } else
              roaming =
                publicKey.authenticatorSelection?.authenticatorAttachment ===
                'cross-platform';
            if (publicKey.hints?.[0] === 'security-key') roaming = false;
          } catch {
            // Let the native call report malformed options.
          }
        }
        const request = phoneRequest(operation, publicKey);
        // Without another choice, Chromium's own wait for a key is enough.
        if (!request) roaming = false;
        const choose = operation === 'get' && !!request && phoneEligible &&
          (remote || publicKey.hints?.[0] !== 'security-key');
        const credProps = publicKey.extensions?.credProps === true;
        const explicit = navigator.userActivation.isActive;
        const started = performance.now();

        const id = ++sequence;
        const report = (error: string) => ({
          id,
          operation,
          error,
          remote,
          // Extensions restore a bound copy of this function when detaching.
          detached: /^bound /.test(credentials[operation]?.name || ''),
          ...(Number.isFinite(publicKey.timeout) && {
            timeout: Number(publicKey.timeout),
          }),
        });
        let settled = false;
        /** Waits for the user. Returns a phone's answer, if there is one. */
        const answered = async (error: string) => {
          if (document.visibilityState === 'hidden')
            await new Promise<void>((resolve) => {
              const visible = () => {
                if (document.visibilityState === 'hidden') return;
                document.removeEventListener('visibilitychange', visible);
                resolve();
              };
              document.addEventListener('visibilitychange', visible);
            });
          if (signal?.aborted || settled) return undefined;
          let answer: PasskeyAnswer;
          try {
            answer = await ask({
              ...report(error),
              hold: true,
              ...(choose ? { choose: true } : roaming && { roaming }),
              ...(request && { request }),
            });
          } catch {
            if (choose) return 'native' as const;
            // The website still gets its original error.
          }
          if (answer === 'native') return choose ? answer : undefined;
          if (answer?.error)
            throw new DOMException(
              'The authenticator was previously registered.',
              answer.error,
            );
          return (
            answer?.credential &&
            phoneCredential(operation, answer.credential, credProps)
          );
        };
        const refused = () =>
          new DOMException(
            'The operation either timed out or was not allowed.',
            'NotAllowedError',
          );

        if (choose && !signal?.aborted) {
          // Do not start a competing native prompt while the QR code is open.
          let choice;
          try {
            choice = await Promise.race([answered('NotAllowedError'), untilAborted()]);
          } finally {
            settled = true;
            release(id);
          }
          if (signal?.aborted) throw signal.reason;
          if (choice === 'native') return Reflect.apply(original, this, args);
          if (!choice) throw refused();
          return choice;
        }

        if (roaming && !signal?.aborted) {
          // A security key and a phone are both possible. The first one wins.
          const native = new AbortController();
          const stop = () => native.abort(signal?.reason);
          signal?.addEventListener('abort', stop, { once: true });
          try {
            return await Promise.race([
              Reflect.apply(original, this, [
                { ...options, signal: native.signal },
                ...args.slice(1),
              ]),
              answered('NotAllowedError').then((credential) => {
                if (credential) return credential;
                throw refused();
              }),
              untilAborted(),
            ]);
          } finally {
            settled = true;
            release(id);
            signal?.removeEventListener('abort', stop);
            native.abort();
          }
        }

        try {
          // Nothing here can answer, and the native call would wait silently.
          if (remote && !signal?.aborted) throw refused();
          return await Reflect.apply(original, this, args);
        } catch (error) {
          const name = (error as Error)?.name;
          if (signal?.aborted) throw error;
          if (name === 'NotAllowedError') {
            // A slower rejection means the user already answered a native
            // prompt, or the request used its full timeout.
            if (!remote && performance.now() - started >= 1500) throw error;
            let credential;
            try {
              credential = await Promise.race([answered(name), untilAborted()]);
            } finally {
              release(id);
            }
            if (credential) return credential;
          } else if (
            explicit &&
            [
              'NotSupportedError',
              'OperationError',
              'UnknownError',
              'SecurityError',
              'InvalidStateError',
            ].includes(name)
          ) {
            void ask({ ...report(name), hold: false }).catch(() => {});
          }
          throw error;
        }
      },
    });
  }
}

export function passkeyFailureMessage(
  error: string,
  operation: 'get' | 'create',
  context: {
    remote?: boolean;
    detached?: boolean;
    roaming?: boolean;
    phone?: boolean;
  } = {},
) {
  if (error === 'SecurityError')
    return {
      message: 'This website could not request a passkey',
      detail: 'Try another sign-in method, or contact the website for help.',
      providerAction: false,
    };
  if (error === 'InvalidStateError' && operation === 'create')
    return {
      message: 'A passkey may already exist',
      detail: 'Try signing in with your existing passkey.',
      providerAction: false,
    };
  // Extensions detach from a page for several reasons, so do not state one as fact.
  const detached = context.detached
    ? 'Bitwarden may be turned off for this website. Check Excluded domains in its settings, then reload the page.'
    : undefined;
  if (context.roaming)
    return {
      message: 'Use a phone or security key',
      detail: 'Insert your security key and touch it, or use your phone.',
      providerAction: false,
    };
  if (operation === 'create')
    return {
      message: 'Passkey was not added',
      detail: detached || 'Try again, or use another sign-in method.',
      providerAction: true,
    };
  return {
    message: context.remote
      ? 'This passkey is on another device'
      : 'No passkey available',
    // A generic failure does not establish whether a particular vault has one.
    detail:
      detached ||
      (context.remote
        ? context.phone
          ? 'Use your phone to sign in, or try another sign-in method.'
          : 'Kudium can’t use a passkey from a phone or tablet here. Try another sign-in method.'
        : context.phone
          ? 'If your passkey is on a phone or tablet, you can use it here.'
          : 'Try another sign-in method, or unlock your password manager and try again.'),
    providerAction: true,
  };
}
