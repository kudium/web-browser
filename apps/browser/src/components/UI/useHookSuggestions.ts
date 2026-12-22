import { useEffect, useMemo, useState } from 'react';
import type { AIGroup } from '../../browser/aiGroups';
import type { AIHookHint } from '../../browser/hookSession';

function tabPaths(groups: AIGroup[]) {
  const paths = new Map<string, { path: string; group: string }>();
  for (const group of groups)
    for (const tab of group.tabs)
      paths.set(tab.id, { path: group.slug + '/' + tab.slug, group: group.id });
  return paths;
}

export function hookCommands(
  query: string,
  groups: AIGroup[],
  tabId: string | undefined,
  hooks: AIHookHint[],
  paths = tabPaths(groups),
) {
  const needle = query.toLowerCase();
  const search = needle.replace(/^hooks?(?:\/|$)/, '');
  const result = [];
  const allowed = new Set(groups.map((group) => group.id));
  for (const hook of hooks) {
    const id = hook.tabId || tabId;
    const prefix = id && paths.get(id);
    if (!prefix || !allowed.has(prefix.group)) continue;
    const slug =
      hook.name
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-|-$/g, '') || 'hook';
    const path = prefix.path + '/' + slug;
    if (
      ![path, hook.name, hook.id, hook.origin || ''].some((field) =>
        field.toLowerCase().includes(search),
      )
    )
      continue;
    const command = '/' + path;
    result.push({
      kind: 'hook' as const,
      hook,
      id: JSON.stringify([id, hook.id]),
      name: hook.name,
      command,
      description: 'Hook · ' + command,
    });
    if (result.length >= (needle ? 10 : 3)) break;
  }
  return result;
}

export function useHookSuggestions(
  scope: string,
  query: string | undefined,
  groups: AIGroup[],
  tabId: string | undefined,
  hooks: AIHookHint[],
  storedGroups: AIGroup[],
) {
  const [more, setMore] = useState<{ scope: string; hooks: AIHookHint[] }>();
  const open = query !== undefined;
  const paths = useMemo(
    () => (open ? tabPaths(storedGroups) : undefined),
    [open, storedGroups],
  );
  useEffect(() => {
    if (!open) {
      setMore(undefined);
      return;
    }
    let current = true;
    const browse = window.electron.siteDeveloper?.browseHookHints;
    if (browse)
      void browse()
        .then((value) => {
          if (current) setMore({ scope, hooks: value });
        })
        .catch(() => {});
    return () => {
      current = false;
    };
  }, [scope, open]);
  return useMemo(
    () =>
      query === undefined
        ? []
        : hookCommands(
            query,
            groups,
            tabId,
            [...hooks, ...(more?.scope === scope ? more.hooks : [])],
            paths,
          ),
    [query, scope, groups, tabId, hooks, more, paths],
  );
}
