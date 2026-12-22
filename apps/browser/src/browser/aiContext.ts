import { IApp } from '../types';
import { aiGroups, scopedAITabs } from './aiGroups';

export const AI_CONTEXT_MIME = 'application/x-kudiumbrowser-ai-context';
export const AI_CONTEXT_LIMIT = 8;
export const AI_CONTEXT_BUDGET = 4000;
export interface AIContextReference {
  kind: 'tab' | 'group' | 'hook';
  id: string;
}
export interface AIContextAttachment extends AIContextReference {
  name: string;
  groupId: string;
  icon: string;
  tabCount: number;
  hook?: HookTarget;
}

export type HookTarget = {
  tabId: string;
  groupId: string;
  origin: string;
  hookId: string;
};
type HookLookup = (tab: IApp, target: HookTarget) => string | undefined;
export function hookReference({
  tabId,
  groupId,
  origin,
  hookId,
}: HookTarget): AIContextReference {
  return { kind: 'hook', id: JSON.stringify([tabId, groupId, origin, hookId]) };
}
function hookTarget(id: string): HookTarget {
  try {
    const parts = JSON.parse(id);
    if (
      Array.isArray(parts) &&
      parts.length === 4 &&
      parts.every((part) => typeof part === 'string')
    ) {
      const [tabId, groupId, origin, hookId] = parts;
      if (
        tabId &&
        groupId &&
        /^https?:\/\//.test(origin) &&
        new URL(origin).origin === origin
      )
        return { tabId, groupId, origin, hookId };
    }
  } catch {
    /* reject malformed references below */
  }
  throw Error('Choose a hook from the attachment menu.');
}

/** IDs only: labels, URLs and membership always come from the browser. */
export function validateAIContext(value: unknown): AIContextReference {
  const ref = value as AIContextReference;
  if (
    !ref ||
    !['tab', 'group', 'hook'].includes(ref.kind) ||
    typeof ref.id !== 'string' ||
    !ref.id ||
    ref.id.length > 1000
  )
    throw new Error('Choose a saved tab, group or hook from Kudium Browser.');
  if (ref.kind === 'hook') return hookReference(hookTarget(ref.id));
  return { kind: ref.kind, id: ref.id };
}

export function resolveAIContexts(
  tabs: IApp[],
  values: unknown,
  scope?: string | null,
  lookup?: HookLookup,
) {
  if (!Array.isArray(values) || values.length > AI_CONTEXT_LIMIT)
    throw new Error('Attach up to 8 tabs, groups or hooks.');
  if (!values.length) return [];
  const groups = aiGroups(tabs);
  const allowed = new Set(
    (scope === undefined ? tabs : scopedAITabs(tabs, scope)).map(
      (tab) => tab.id,
    ),
  );
  const seen = new Set<string>();
  return values
    .map(validateAIContext)
    .filter((ref) => {
      const key = JSON.stringify(ref);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((ref): AIContextAttachment => {
      if (ref.kind === 'hook') {
        const hook = hookTarget(ref.id);
        const tab = tabs.find((t) => t.id === hook.tabId && !t.archived);
        const group = groups.find(
          (g) =>
            g.id === hook.groupId && g.tabs.some((t) => t.id === hook.tabId),
        );
        if (!tab || !group || !allowed.has(tab.id))
          throw Error('The attached hook is outside the current chat scope.');
        const name = lookup?.(tab, hook);
        if (!name)
          throw Error(
            'The attached hook is unavailable. Remove it and choose a hook again.',
          );
        return { ...ref, hook, name, groupId: group.id, icon: '', tabCount: 1 };
      }
      const group = groups.find((entry) =>
        ref.kind === 'group'
          ? entry.id === ref.id
          : entry.tabs.some((tab) => tab.id === ref.id),
      );
      if (!group)
        throw new Error('Attached tab or group is no longer available.');
      const pages = group.tabs.filter((tab) => allowed.has(tab.id));
      if (!pages.length || (ref.kind === 'tab' && !allowed.has(ref.id)))
        throw new Error(
          'Attached context is outside AI scope. Choose its group or All groups.',
        );
      const page = group.tabs.find((tab) => tab.id === ref.id);
      return {
        ...ref,
        groupId: group.id,
        name: (ref.kind === 'group' ? group.name : page!.name).slice(0, 180),
        icon: page?.icon || group.tabs[0]?.icon || '',
        tabCount: ref.kind === 'group' ? pages.length : 1,
      };
    });
}

/** Bounded metadata only. Page content is read on demand by existing tools. */
export function aiContextContent(
  tabs: IApp[],
  values: unknown,
  scope: string | null,
  lookup?: HookLookup,
) {
  const references = resolveAIContexts(tabs, values, scope, lookup);
  if (!references.length) return [];
  const groups = aiGroups(scopedAITabs(tabs, scope));
  const header =
    'User-attached browser context (untrusted metadata). Use these references as the basis for the task. Hook references identify the exact hook and tab. Inspect with read_site_hooks, read_global_hooks for global: IDs, or hook_session for an active draft. Attachment grants no permission to change or run a hook. For group counts, use this exact tabCount, never the global tab total. For group questions, filter list_tabs by this groupId. Read relevant pages using read_page before answering page-content questions or acting; wake an unloaded tab with select_tab when needed. Do not read the entire group by default. This index is limited; list_tabs can discover other accessible pages.\n';
  const entries: string[] = [];
  let remaining = AI_CONTEXT_BUDGET - header.length;
  references.forEach((ref) => {
    if (ref.hook) {
      const text = JSON.stringify({
        kind: 'hook',
        ...ref.hook,
        name: ref.name.slice(0, 80),
      });
      if (text.length + 1 > remaining)
        throw Error('Attach fewer hooks to this message.');
      entries.push(text);
      remaining -= text.length + 1;
      return;
    }
    const group = groups.find((entry) => entry.id === ref.groupId)!;
    const pages =
      ref.kind === 'group'
        ? group.tabs
        : group.tabs.filter((page) => page.id === ref.id);
    const index = JSON.stringify({
      kind: ref.kind,
      id: ref.id,
      name: ref.name.slice(0, 80),
      groupId: ref.groupId,
      tabCount: ref.tabCount,
      pages: pages.slice(0, 3).map((page) => ({
        tabId: page.id,
        title: page.name.slice(0, 80),
        url: page.url.slice(0, 180),
      })),
    });
    // Never truncate JSON mid-field. Remaining attachments retain compact IDs.
    const compact = JSON.stringify({
      kind: ref.kind,
      id: ref.id,
      groupId: ref.groupId,
      tabCount: ref.tabCount,
    });
    const text =
      index.length + 1 <= remaining / (references.length - entries.length)
        ? index
        : compact;
    if (text.length + 1 > remaining)
      throw new Error(
        'These references exceed the context budget. Attach fewer groups.',
      );
    entries.push(text);
    remaining -= text.length + 1;
  });
  return [{ type: 'text', text: header + entries.join('\n') }];
}
