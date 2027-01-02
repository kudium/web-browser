import { useMemo, useRef, useState } from 'react';
import { Checkbox } from '@radix-ui/themes';
import { Globe2, FolderPlus, LockKeyhole, Zap } from 'lucide-react';
import { CommandDialog } from './CommandDialog';
import { cachedWebsiteIcon } from '../../browser/siteIcons';
import { loginProfileKey } from '../../utils/groups';
import { normalizeSearchText } from '../../utils/spaceGroupSearch';
import type { IApp } from '../../types';
import type { Space } from '../../utils/SpaceManager';
import { lockedGroup, type useGroupAccess } from '../../utils/groupAccess';
import {
  isQuickTab,
  quickTabSource,
  QUICK_TABS_NAME,
} from '../../utils/quickTabs';
import {
  filterGroupSuggestions,
  groupSuggestions,
  webHostname,
  type GroupSiteIndex,
  type GroupSuggestion,
} from '../../utils/groupSiteIndex';
import { EmptyState } from './EmptyState';
import { GroupIcon } from './GroupIcon';

export function OpenInDialog({
  url,
  index,
  active,
  current,
  access,
  getRecentTabs,
  pending,
  choose,
  dismiss,
  canRemember,
}: {
  url: URL;
  index: GroupSiteIndex;
  active: Space;
  current: IApp | undefined;
  access: ReturnType<typeof useGroupAccess>;
  getRecentTabs: (limit: number) => IApp[];
  pending: number;
  choose: (
    source: IApp | undefined,
    spaceId: string,
    remember: boolean,
  ) => Promise<void>;
  dismiss: () => void;
  canRemember: boolean;
}) {
  const host = webHostname(url);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [remember, setRemember] = useState(false);
  const [progress, setProgress] = useState('');
  const busy = !!progress;
  const [error, setError] = useState('');
  const rows = useMemo(() => {
    const groups = groupSuggestions(
      index,
      host,
      current,
      getRecentTabs(50),
      (tab) => lockedGroup(tab, access),
    );
    const space = active;
    const quick: GroupSuggestion = {
      id: 'quick',
      name: QUICK_TABS_NAME,
      alias: '',
      space,
      source: quickTabSource(active.id),
      text: normalizeSearchText(QUICK_TABS_NAME + ' ' + active.name),
      locked: false,
      reason: current && isQuickTab(current) ? 'Current' : '',
    };
    groups.splice(groups[0]?.reason === 'Current' ? 1 : 0, 0, quick);
    if (!index.groups.size)
      groups.push({
        id: 'new',
        name: 'New group',
        alias: '',
        space,
        text: 'new group',
        locked: false,
        reason: '',
      });
    return groups;
  }, [index, host, current, active, access, getRecentTabs]);
  const results = useMemo(
    () => filterGroupSuggestions(rows, query),
    [rows, query],
  );
  const icon = useMemo(() => {
    // Only use a locally cached icon from an unlocked, exact-origin match.
    for (const id of index.byHost.get(host) || []) {
      const group = index.groups.get(id);
      if (!group || lockedGroup(group.source, access)) continue;
      const cached = cachedWebsiteIcon(
        group.tabs,
        url.href,
        loginProfileKey(group.source),
      );
      if (cached) return cached;
    }
    return '';
  }, [index, host, url, access]);
  const open = async (row: GroupSuggestion) => {
    if (busy) return;
    setProgress(row.locked ? 'Unlocking group…' : 'Opening link…');
    setError('');
    try {
      await choose(
        row.source,
        row.space.id,
        remember && canRemember && row.id !== 'quick',
      );
    } catch (failure) {
      setProgress('');
      setError(
        failure instanceof Error
          ? failure.message
          : 'Could not open this link.',
      );
      input.current?.focus();
    }
  };
  return (
    <CommandDialog
      id="open-in"
      title="Open in"
      description={host}
      label="Search tab groups"
      closeLabel="Cancel opening link"
      resultsLabel="Destinations"
      heading={
        <>
          <span className="command-host" title={host}>
            {icon ? (
              <img alt="" src={icon} width={18} height={18} />
            ) : (
              <Globe2 size={17} />
            )}
            <b>{host}</b>
            <span>Open in…</span>
          </span>
          {pending > 1 && <small>{pending - 1} more</small>}
        </>
      }
      placeholder="Search groups, @aliases or websites…"
      inputRef={input}
      query={query}
      onChange={(event) => {
        setQuery(event.target.value);
        setError('');
      }}
      results={results}
      progress={progress}
      error={error}
      dismiss={dismiss}
      select={open}
      empty={
        <EmptyState
          title="No matching groups"
          description="Try another name, alias or website."
        />
      }
      row={(item, i) => {
        const quick = item.id === 'quick';
        const other =
          !item.reason &&
          !quick &&
          !query &&
          i > 0 &&
          (results[i - 1].reason || results[i - 1].id === 'quick');
        return {
          title: item.name,
          detail: [item.alias, item.space.name].filter(Boolean).join(' · '),
          badge: item.locked ? 'Locked' : item.reason,
          section: other && item.source ? 'Other groups' : undefined,
          icon: item.locked ? (
            <LockKeyhole size={16} />
          ) : quick ? (
            <Zap size={16} />
          ) : item.source ? (
            <GroupIcon item={item.source} tabs={[item.source]} />
          ) : (
            <FolderPlus size={16} />
          ),
        };
      }}
      footer={(choice) => {
        if (!canRemember) return null;
        const enabled = !!choice && choice.id !== 'quick';
        const destination =
          choice?.id === 'new' ? 'the new group' : choice?.name;
        const label = enabled
          ? `Always open in ${destination}`
          : 'Always open in this group';
        return (
          <label
            htmlFor="remember-link-group"
            title={
              enabled
                ? `Always open ${host} in ${destination}`
                : 'Choose a saved group to remember this website'
            }
          >
            <Checkbox
              id="remember-link-group"
              size="1"
              checked={enabled && remember}
              disabled={!enabled}
              onCheckedChange={(value) => setRemember(value === true)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && choice && enabled) {
                  event.preventDefault();
                  void open(choice);
                }
              }}
            />
            <span>{label}</span>
          </label>
        );
      }}
    />
  );
}
