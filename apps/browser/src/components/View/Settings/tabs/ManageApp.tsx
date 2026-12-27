import { useMemo, useState } from 'react';
import { Checkbox, AlertDialog, Button, Text } from '@radix-ui/themes';
import { ArrowDown, ArrowUp, Archive, Lock, Plus } from 'lucide-react';
import { BulkActions } from './BulkActions';
import { ADD_APP_WINDOW } from '../../../../utils/constant';
import { useAppList } from '../../../../utils/hooks/useAppList';
import { AppManager } from '../../../../utils/AppManager';
import { lockedGroup, useGroupAccess } from '../../../../utils/groupAccess';
import { groupKey } from '../../../../utils/groups';
import { isQuickTab } from '../../../../utils/quickTabs';
import { useSpaces } from '../../../../utils/SpaceManager';
import type { IApp } from '../../../../types';
import { GroupIcon } from '../../../UI/GroupIcon';
import { ChromeIconButton } from '../../../UI/ChromeIconButton';

const identity = (tab: IApp) =>
  JSON.stringify([tab.spaceId || 'default', groupKey(tab)]);
const eligible = (tab: IApp) => !tab.archived && !isQuickTab(tab);

export function workspaceGroups(tabs: IApp[]) {
  const groups = new Map<string, IApp[]>();
  for (const tab of tabs) {
    if (!eligible(tab)) continue;
    const id = identity(tab);
    const members = groups.get(id) || [];
    members.push(tab);
    groups.set(id, members);
  }
  return [...groups].map(([id, members]) => ({
    id,
    members,
    space: members[0].spaceId || 'default',
    locked: members.some((tab) => lockedGroup(tab)),
  }));
}

function archive(ids: string[]) {
  const tabs = AppManager.getAll();
  const selected = new Set(ids);
  const targets = new Set(
    workspaceGroups(tabs)
      .filter((g) => !g.locked && selected.has(g.id))
      .flatMap((g) => g.members.map((t) => t.id)),
  );
  if (targets.size)
    AppManager.set(
      tabs.map((tab) =>
        targets.has(tab.id) ? { ...tab, archived: true } : tab,
      ),
    );
}

export function moveWorkspaceGroup(tabs: IApp[], id: string, offset: number) {
  const groups = workspaceGroups(tabs);
  const source = groups.find((g) => g.id === id);
  if (!source || source.locked) return tabs;
  const siblings = groups.filter((g) => g.space === source.space);
  const destination = siblings[siblings.indexOf(source) + offset];
  if (!destination || destination.locked) return tabs;
  const pair = offset < 0 ? [source, destination] : [destination, source];
  const ordered = pair.flatMap((group) => group.members);
  const moved = new Set(ordered);
  let index = 0;
  return tabs.map((tab, position) =>
    moved.has(tab) ? { ...ordered[index++], position: position + 1 } : tab,
  );
}

export function ManageApp() {
  const { appList } = useAppList();
  const access = useGroupAccess();
  const { spaces } = useSpaces();
  const [selected, setSelected] = useState<string[]>([]);
  const groups = useMemo(() => workspaceGroups(appList), [appList, access]);
  const sections = new Map<string, typeof groups>(
    spaces.map((space) => [space.id, []]),
  );
  for (const group of groups) {
    const section = sections.get(group.space) || [];
    section.push(group);
    sections.set(group.space, section);
  }
  const move = (id: string, offset: number) => {
    const tabs = AppManager.getAll();
    const next = moveWorkspaceGroup(tabs, id, offset);
    if (next !== tabs) AppManager.set(next);
  };
  return (
    <section className="tab-content">
      <div className="section-heading">
        <strong>Your groups</strong>
        <Button
          onClick={() =>
            window.electron.ipcRenderer.sendMessage('ipc-create-window', [
              { ...ADD_APP_WINDOW, intent: 'new-session' },
            ])
          }
        >
          <Plus size={16} />
          New group
        </Button>
      </div>
      <BulkActions
        ids={groups.filter((g) => !g.locked).map((g) => g.id)}
        selected={selected}
        onSelect={setSelected}
        action="Archive"
        description="Move all tabs in the selected groups to Archive. You can restore them there."
        onRemove={archive}
      />
      <div className="app-list workspace-groups">
        {[...sections].map(([space, rows]) =>
          rows.map(({ id, members, locked }, index) => {
            const item = members[0];
            const name = locked
              ? 'Locked group'
              : item.sessionName || item.name;
            return (
              <article className="app-row" key={id}>
                <Checkbox
                  aria-label={`Select ${name}`}
                  disabled={locked}
                  checked={!locked && selected.includes(id)}
                  onCheckedChange={(checked) =>
                    setSelected((previous) =>
                      checked
                        ? [...previous, id]
                        : previous.filter((key) => key !== id),
                    )
                  }
                />
                {locked ? (
                  <Lock size={18} />
                ) : (
                  <GroupIcon item={item} tabs={members} sidebarStack />
                )}
                <div className="app-row-copy">
                  <strong>{name}</strong>
                  <Text as="p" size="1" color="gray">
                    {spaces.find((s) => s.id === space)?.name || 'Workspace'}
                    {!locked &&
                      ` · ${members.length} ${members.length === 1 ? 'tab' : 'tabs'}`}
                  </Text>
                </div>
                {!locked && (
                  <div className="workspace-group-actions">
                    <ChromeIconButton
                      className="workspace-row-action"
                      icon={ArrowUp}
                      label={`Move ${name} up`}
                      disabled={!index || rows[index - 1].locked}
                      onClick={() => move(id, -1)}
                    />
                    <ChromeIconButton
                      className="workspace-row-action"
                      icon={ArrowDown}
                      label={`Move ${name} down`}
                      disabled={
                        index === rows.length - 1 || rows[index + 1].locked
                      }
                      onClick={() => move(id, 1)}
                    />
                    <AlertDialog.Root>
                      <AlertDialog.Trigger>
                        <ChromeIconButton
                          className="workspace-row-action"
                          icon={Archive}
                          label={`Archive ${name}`}
                        />
                      </AlertDialog.Trigger>
                      <AlertDialog.Content maxWidth="400px">
                        <AlertDialog.Title>Archive {name}?</AlertDialog.Title>
                        <AlertDialog.Description>
                          All tabs in this group will move to Archive. You can
                          restore them there.
                        </AlertDialog.Description>
                        <div className="dialog-actions">
                          <AlertDialog.Cancel>
                            <Button variant="soft" color="gray">
                              Cancel
                            </Button>
                          </AlertDialog.Cancel>
                          <AlertDialog.Action>
                            <Button onClick={() => archive([id])}>
                              Archive group
                            </Button>
                          </AlertDialog.Action>
                        </div>
                      </AlertDialog.Content>
                    </AlertDialog.Root>
                  </div>
                )}
              </article>
            );
          }),
        )}
        {!groups.length && (
          <p className="empty-message">
            Your workspace is ready for its first group.
          </p>
        )}
      </div>
    </section>
  );
}
