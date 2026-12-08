/** Runs in the page world. Observes failures without changing WebAuthn requests. */
export function observePasskeyFailures() {
  if (!globalThis.isSecureContext || !navigator.credentials) return;
  const credentials = navigator.credentials;
  const report = window.postMessage.bind(window);
  for (const operation of ['get', 'create'] as const) {
    const original = credentials[operation];
    if (typeof original !== 'function') continue;
    // Install before extension content scripts, so their provider can still
    // intercept a request and bypass the native fallback when it succeeds.
    Object.defineProperty(credentials, operation, {
      configurable: true,
      writable: true,
      value: async function (this: CredentialsContainer, ...args: any[]) {
        const options = args[0];
        const explicit =
          !!options?.publicKey &&
          options.mediation !== 'conditional' &&
          navigator.userActivation.isActive;
        try {
          return await Reflect.apply(original, this, args);
        } catch (error) {
          const name = (error as Error)?.name;
          if (
            explicit &&
            !options?.signal?.aborted &&
            [
              'NotAllowedError',
              'NotSupportedError',
              'OperationError',
              'UnknownError',
              'SecurityError',
              'InvalidStateError',
            ].includes(name)
          ) {
            // Never export challenges, credential IDs, usernames or assertions.
            report(
              { type: 'kudium-passkey-failure', operation, error: name },
              location.origin,
            );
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
  system: boolean,
) {
  if (error === 'SecurityError')
    return {
      message: 'This website could not request a passkey',
      detail:
        'The request did not meet WebAuthn security requirements. Use another sign-in method or contact the website. Kudium cannot override these checks.',
      providerAction: false,
    };
  if (error === 'InvalidStateError' && operation === 'create')
    return {
      message: 'A passkey may already exist',
      detail:
        'The authenticator rejected this registration because a matching credential already exists. Try signing in with that passkey or use another sign-in method.',
      providerAction: false,
    };
  return {
    message:
      operation === 'create'
        ? 'Passkey was not added'
        : 'Passkey sign-in did not complete',
    detail: [
      error === 'NotSupportedError'
        ? 'The available authenticator could not support this request.'
        : ['OperationError', 'UnknownError'].includes(error)
          ? 'The passkey provider could not complete the request. Try again or use another sign-in method.'
          : 'No passkey was returned. The request may have been cancelled, timed out, or found no matching passkey.',
      !system
        ? 'iCloud Keychain and phone pairing are not available in this version of Kudium.'
        : '',
      'For Bitwarden, open and unlock your vault, then retry on this website.',
    ]
      .filter(Boolean)
      .join('\n\n'),
    providerAction: true,
  };
}
