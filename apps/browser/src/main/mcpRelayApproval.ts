import type { BrowserWindow } from 'electron';
import { AI_ACCESS_MODES } from '../browser/aiPermissions';
import { RELAY_CEILINGS, RELAY_DEFAULT_CEILING } from '../browser/mcpRelay';
import type { MCPRelayOptions } from './mcpRelay';
import { showBrowserDialog } from './dialogs';
import { focusMCPApproval } from './mcpApproval';

/** Human connection approval chooses the relay limit, using the shared access modes. */
export async function approveMCPRelayConsent(
  host: BrowserWindow,
  client: Parameters<MCPRelayOptions['approveConsent']>[0],
): ReturnType<MCPRelayOptions['approveConsent']> {
  if (host.isDestroyed()) return { approved: false };
  focusMCPApproval(host);
  const answer = await showBrowserDialog(host, {
    message: `Allow “${client.name}” to control this browser through the relay?`,
    detail: `Redirects to ${client.redirectHost} · scope ${client.scope}\n\nUses your browser’s permissions. Enable Project tools for files, scripts and terminals. Change or revoke access in External AI.`,
    buttons: [
      'Cancel',
      ...RELAY_CEILINGS.map(
        (mode) =>
          `Allow (${AI_ACCESS_MODES.find((entry) => entry.id === mode)!.name})`,
      ),
    ],
    defaultId: RELAY_CEILINGS.indexOf(RELAY_DEFAULT_CEILING) + 1,
    cancelId: 0,
    noLink: true,
  });
  const ceiling = RELAY_CEILINGS[answer.response - 1];
  if (host.isDestroyed() || !ceiling) return { approved: false };
  return { approved: true, name: client.name, ceiling };
}
