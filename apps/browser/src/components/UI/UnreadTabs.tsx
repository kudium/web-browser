import { useState } from 'react';
import { Check, CheckCheck, ChevronRight } from 'lucide-react';
import type { IApp } from '../../types';
import { groupKey } from '../../utils/groups';
import { isQuickTab } from '../../utils/quickTabs';
import { GroupTabFilter } from './GroupTabFilter';
import { TabIcon } from './TabIcon';
import type { TabActivity } from './TabActivityRing';

export function UnreadTabs({
  inline = false,
  tabs,
  title,
  search,
  activity,
  open,
  clear,
  menu,
}: {
  inline?: boolean;
  tabs: IApp[];
  title: (tab: IApp) => string;
  search: (tab: IApp) => string;
  activity: (tab: IApp) => TabActivity | undefined;
  open: (tab: IApp) => void;
  clear: (ids: string[]) => void;
  menu: (tab: IApp) => void;
}) {
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const label = (tab: IApp) =>
    isQuickTab(tab) ? 'Quick Tabs' : tab.sessionName || tab.name;
  return (
    <GroupTabFilter
      kind="unread tabs"
      title={inline ? 'Filter unread tabs' : 'Unread'}
      items={tabs}
      reveal={false}
      searchableText={(tab) => label(tab) + ' ' + search(tab)}
      actions={
        <button
          type="button"
          className="chrome-icon-button"
          title="Mark all as read"
          aria-label="Mark all as read"
          onClick={() => clear(tabs.map((tab) => tab.id))}
        >
          <CheckCheck size={16} />
        </button>
      }
    >
      {(items, filtering) => {
        const sections = new Map<string, IApp[]>();
        for (const item of items) {
          const key = groupKey(item);
          const list = sections.get(key);
          if (list) list.push(item);
          else sections.set(key, [item]);
        }
        return Array.from(sections, ([key, members]) => {
          const expanded = filtering || !collapsed.has(key);
          return (
            <section className="unread-section" key={key}>
              <button
                type="button"
                className="unread-heading"
                aria-expanded={expanded}
                disabled={filtering}
                onClick={() => {
                  const next = new Set(collapsed);
                  if (expanded) next.add(key);
                  else next.delete(key);
                  setCollapsed(next);
                }}
              >
                <ChevronRight size={13} aria-hidden />
                <span>{label(members[0])}</span>
                <small>{members.length}</small>
              </button>
              {expanded && (
                <div className="sidebar-group-tabs">
                  {members.map((tab) => (
                    <div
                      key={tab.id}
                      className="sidebar-group-tab"
                      onContextMenu={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        menu(tab);
                      }}
                    >
                      <button
                        type="button"
                        className="sidebar-group-tab-select"
                        data-sidebar-tab-id={inline ? undefined : tab.id}
                        data-unread-tab-id={tab.id}
                        title={title(tab)}
                        onClick={() => open(tab)}
                      >
                        <TabIcon tab={tab} activity={activity(tab)} />
                        <span>{title(tab)}</span>
                      </button>
                      <button
                        type="button"
                        className="sidebar-group-tab-close"
                        title="Mark as read"
                        aria-label={'Mark as read: ' + title(tab)}
                        onClick={() => clear([tab.id])}
                      >
                        <Check size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        });
      }}
    </GroupTabFilter>
  );
}
