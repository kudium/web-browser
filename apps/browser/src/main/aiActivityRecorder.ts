import path from 'path';
import type { IApp } from '../types';
import { AIActivityLogStore, type AIActivityLogEntry } from '../browser/aiActivityLog';
import { aiGroupId } from '../browser/aiGroups';
import { AIActivityLogFile } from './aiActivityLogFile';
import { safeStorage } from './localStorage';
import { getBrowserPreferences } from './preferences';

type AIActivityEntry = Parameters<AIActivityLogStore['append']>[0];

export interface AIActivityRecorderDependencies {
  privateMode: boolean;
  dataRoot: string;
  isDisposed: () => boolean;
  /** The tab lifecycle and inference entries belong to when they name none. */
  scopeTab: () => string | undefined;
  /** In-scope cached tab metadata, never page probes. */
  scopedTabs: () => IApp[];
  /** Send a new or updated entry to the window. */
  send: (entry: AIActivityLogEntry) => void;
}

/** The AI activity log, its encrypted persistence and entry recording. */
export function createAIActivityRecorder({
  privateMode,
  dataRoot,
  isDisposed,
  scopeTab,
  scopedTabs,
  send,
}: AIActivityRecorderDependencies) {
  const activityLog = new AIActivityLogStore();
  // Activity is kept across restarts (encrypted); private windows keep it in memory only.
  const activityFile = privateMode
    ? undefined
    : new AIActivityLogFile(path.join(dataRoot, 'ai-activity.bin'), safeStorage, () => getBrowserPreferences().auditRetentionDays);
  if (activityFile) activityLog.restore(activityFile.load());
  const persistActivity = () => activityFile?.schedule(() => activityLog.readMetadata());
  const flushActivity = () => activityFile?.flush(() => activityLog.readMetadata());
  const recordActivity = (value: AIActivityEntry) => {
    if (isDisposed()) return;
    // Capture display names once from in-scope cached metadata, never page probes.
    const tabId = value.tabId || (['lifecycle', 'inference'].includes(value.kind) ? scopeTab() : undefined);
    const tabs = scopedTabs();
    const tab = tabId ? tabs.find((item) => item.id === tabId) : undefined;
    const groupId = tab ? aiGroupId(tab) : value.groupId;
    const group = tab || (groupId ? tabs.find((item) => aiGroupId(item) === groupId) : undefined);
    const displayName = (name: string | undefined) => name?.replace(/[\u0000-\u001f]/g, '').slice(0, 180) || undefined;
    const entry = activityLog.append({ ...value, ...(tab ? { tabId: tab.id, tabName: displayName(tab.customName || tab.name) } : {}),
      groupId, groupName: displayName(group?.sessionName) || (!groupId ? 'All groups' : undefined) });
    send(entry);
    persistActivity();
    return entry;
  };
  const finishActivity = (id: number | undefined, value: AIActivityEntry) => {
    if (isDisposed()) return;
    const entry = id === undefined ? undefined : activityLog.update(id, value);
    if (!entry) {
      // Finishing an action that was cleared must not restore its old log row.
      if (id !== undefined && id <= activityLog.clearedThrough) return;
      recordActivity(value); return;
    }
    send(entry);
    persistActivity();
  };
  return { activityLog, activityFile, persistActivity, flushActivity, recordActivity, finishActivity };
}
