import type { BrowserClient, TabSessionTransferReply } from './contracts';

export const tabSessionFailureReasons = {
  sourceCookies: 'The website’s sign-in cookies could not be read.',
  destinationCookies: 'The destination group’s sign-in cookies could not be checked.',
  sourceStorage: 'The website’s stored data could not be read.',
  destinationStorage: 'The destination group’s stored data could not be checked.',
  writeCookies: 'The website’s sign-in cookies could not be saved in the destination group.',
  writeStorage: 'The website’s stored data could not be saved in the destination group.',
  restore: 'The session could not be replaced, and the destination group’s previous session could not be fully restored. You may need to sign in there again.',
} as const;

const copyFailures = new Set([
  ...Object.values(tabSessionFailureReasons),
  'The website session could not be copied. The tab was not moved.',
  'This site contains storage that cannot be transferred safely.',
  'This site has too much storage to transfer safely.',
  'Destination site storage changed during the move.',
  'Site session transfer timed out. The tab was not moved.',
]);
const guardFailures = new Set([
  'The tab or group changed. Try the move again.',
  'This tab or group is no longer available.',
]);

export function tabTransferMessage(error: unknown): string {
  const message = (error instanceof Error ? error.message : String(error))
    .replace(/^(?:Error: )?Error invoking remote method '[^']+': (?:Error: )?/, '');
  return copyFailures.has(message) || guardFailures.has(message)
    ? message
    : 'This tab could not be transferred. Please try again.';
}

/** A failed session copy must never silently discard a login or bypass native guards. */
export async function prepareTabSessionTransfer(
  client: Pick<BrowserClient, 'transferTabSession' | 'confirm' | 'choose'>,
  sourceId: string,
  targetId?: string,
  copy = false,
  group = 'The destination group',
): Promise<TabSessionTransferReply | undefined> {
  const withoutSession = async (error: unknown, replacing = false) => {
    const message = tabTransferMessage(error);
    if (!copyFailures.has(message)) throw new Error(message);
    const verb = copy ? 'Copy' : 'Move';
    const approved = await client.confirm({
      message: `${verb} tab without copying its sign-in session?`,
      detail: `${message.replace(' The tab was not moved.', '')} ${targetId
        ? 'The tab can use the destination group’s existing session instead.'
        : 'The tab can open in a fresh session instead.'} You may need to sign in again. The original group’s website storage will be kept.`,
      confirm: replacing ? 'Use existing session' : `${verb} without session`,
    });
    if (!approved) return undefined;
    // Revalidate ownership, locks and availability in main, even after approval.
    try {
      return await client.transferTabSession(sourceId, targetId, false);
    } catch (failure) {
      throw new Error(tabTransferMessage(failure));
    }
  };
  let result: TabSessionTransferReply;
  try {
    result = await client.transferTabSession(sourceId, targetId);
  } catch (error) {
    return withoutSession(error);
  }
  const { origin } = result;
  if (!targetId || result.result !== 'existing' || !origin) return result;

  // An origin keeps paths, credentials and query strings out of the prompt.
  const site = new URL(origin).hostname;
  const choice = await client.choose({
    message: 'Which session should this tab use?',
    detail: `${group.trim().slice(0, 100)} already has cookies and site data for ${site}. Replacing them with this tab’s session changes the account for that whole group and reloads its open ${site} tabs. This can’t be undone.`,
    confirm: 'Use existing session',
    alternative: 'Replace session',
  });
  if (choice === 'cancel') return undefined;
  if (choice === 'alternative') {
    try {
      return await client.transferTabSession(sourceId, targetId, { replace: origin });
    } catch (error) {
      return withoutSession(error, true);
    }
  }
  try {
    // The destination may have closed or been locked while the dialog was open.
    await client.transferTabSession(sourceId, targetId, false);
    return result;
  } catch (error) {
    throw new Error(tabTransferMessage(error));
  }
}
