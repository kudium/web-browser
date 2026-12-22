import type { BrowserWindow } from 'electron';
import { AI_ACCESS_MODES } from '../browser/aiPermissions';
import { RELAY_CEILINGS, RELAY_DEFAULT_CEILING } from '../browser/mcpRelay';
import type { MCPRelayOptions } from './mcpRelay';
import { showBrowserDialog } from './dialogs';
import { requesterName } from './aiReview';
import { focusMCPApproval } from './mcpApproval';

/** Human connection approval chooses the relay limit, using the shared access modes. */
export async function approveMCPRelayConsent(
  host: BrowserWindow,
  client: Parameters<MCPRelayOptions['approveConsent']>[0],
  headerImage?: string,
): ReturnType<MCPRelayOptions['approveConsent']> {
  if (host.isDestroyed()) return { approved: false };
  focusMCPApproval(host);
  const answer = await showBrowserDialog(host, {
    headerImage,
    message: `Connect “${requesterName({ external: true, name: client.name })}” to Kudium?`,
    eyebrow: `Returns to ${client.redirectHost}`,
    icon: 'shield',
    detail: 'Change or revoke this connection in External AI settings.',
    buttons: ['Cancel', 'Connect'],
    confirmLabel: 'Connect',
    scopeLabel: 'Browser access',
    scope: RELAY_CEILINGS.map((mode, index) => {
      const access = AI_ACCESS_MODES.find((entry) => entry.id === mode)!;
      return { label: access.name, detail: access.detail, response: index + 1 };
    }),
    technicalDetailLabel: 'Connection details',
    technicalDetail: `Return website: ${client.redirectHost}\nScope: ${client.scope}\nFiles, scripts and terminals require Project tools to be enabled separately.`,
    defaultId: RELAY_CEILINGS.indexOf(RELAY_DEFAULT_CEILING) + 1,
    cancelId: 0,
    noLink: true,
  });
  const ceiling = RELAY_CEILINGS[answer.response - 1];
  if (host.isDestroyed() || !ceiling) return { approved: false };
  return { approved: true, name: client.name, ceiling };
}
