import type { DeviceState } from './devices';

/** AI work inside a panel, listed beside working tabs under a reserved ID. */
export interface PanelActivity {
  id: `panel:${string}`;
  name: string;
  agentName: string;
  waitingForReply?: boolean;
}
export const DEVICES_PANEL_ACTIVITY = 'panel:devices';

export function devicePanelActivity(
  activity: DeviceState['activity'],
): PanelActivity | undefined {
  return (
    activity && {
      id: DEVICES_PANEL_ACTIVITY,
      name: activity.device || 'Devices',
      agentName: activity.who,
      waitingForReply: activity.waiting,
    }
  );
}
export function samePanelActivity(a?: PanelActivity, b?: PanelActivity) {
  return (
    a?.id === b?.id &&
    a?.name === b?.name &&
    a?.agentName === b?.agentName &&
    !!a?.waitingForReply === !!b?.waitingForReply
  );
}
