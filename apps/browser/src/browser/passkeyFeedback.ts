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
  _system: boolean,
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
      detail:
        'Try signing in with your existing passkey.',
      providerAction: false,
    };
  return {
    message:
      operation === 'create'
        ? 'Passkey was not added'
        : 'No passkey available',
    // A generic failure does not establish whether a particular vault has one.
    detail: operation === 'create'
      ? 'Try again, or use another sign-in method.'
      : 'Try another sign-in method, or unlock your password manager and try again.',
    providerAction: true,
  };
}
