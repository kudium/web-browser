import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import ts from 'typescript';
import { GroupIcon } from '../components/UI/GroupIcon';
import { SidebarFolderLabel } from '../components/UI/SidebarFolderLabel';
import { TabIcon } from '../components/UI/TabIcon';
import FolderTabBranch from '../components/UI/FolderTabBranch';
import { folderTabBranches } from '../browser/tabBranches';

// Exercise Main's actual row and click handlers, isolating unrelated shell IPC.
const source = fs.readFileSync(
  path.join(__dirname, '../components/View/Main/Main.tsx'),
  'utf8',
);
const tree = ts.createSourceFile(
  'Main.tsx',
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const declarations: string[] = [];
function visit(node: ts.Node) {
  if (ts.isVariableDeclaration(node) && ['renderTerminalButton', 'renderGroup', 'renderApp'].includes(node.name.getText(tree)))
    declarations.push(`const ${node.getText(tree)};`);
  ts.forEachChild(node, visit);
}
visit(tree);
const item = {
  id: 'one',
  sessionId: 'work',
  sessionName: 'Work',
  name: 'Docs',
  url: 'https://example.com',
  icon: '',
  groupDisplay: 'folder' as const,
  sessionChromeCollapsed: false,
};
const tabs = [
  item,
  { ...item, id: 'two', name: 'Inbox', url: 'https://example.org' },
];

it('keeps an expanded folder group in one compact stack, opens its shared preview, and restores inline tabs outside compact mode', () => {
  const passthrough = ({ children }: any) => <>{children}</>;
  const icon = () => null;
  const preview = {
    target: null as any,
    open: jest.fn(),
    close: jest.fn(),
    leave: jest.fn(),
  };
  preview.open.mockImplementation((target) => {
    preview.target = target;
  });
  preview.close.mockImplementation(() => {
    preview.target = null;
  });
  const set = jest.fn(),
    expand = jest.fn(),
    select = jest.fn();
  const context = vm.createContext({
    React,
    compact: true,
    groupView: false,
    section: 'group',
    chooseSystem: jest.fn(),
    GroupIcon,
    SidebarFolderLabel,
    TabIcon,
    FolderTabBranch,
    folderTabBranches,
    nestedLinkTabs: true,
    states: {},
    ContextMenu: { Root: passthrough, Trigger: passthrough },
    ChevronDown: icon,
    Terminal: icon,
    Plus: icon,
    X: icon,
    LockKeyhole: icon,
    sidebarLabel: (name: string) => name,
    labelsFor: (_item: any, list: any[]) => new Map(list.map((tab) => [tab.id, tab.name])),
    shownBeside: new Set(),
    groupsShownBeside: new Set(),
    favoriteMarks: new Map(),
    favoriteKey: (tab: any) => tab.id,
    groupKey: (tab: any) => tab.sessionId,
    aiGroupId: (tab: any) => tab.sessionId,
    lockedGroup: () => false,
    aiAttentionGroup: undefined,
    groupAccess: { protected: [] },
    appList: tabs,
    selected: item,
    focusedTab: item,
    groupExpansion: {
      isExpanded: (tab: any) => !tab.sessionChromeCollapsed,
      setExpanded: expand,
    },
    renameTarget: undefined,
    rapidRename: { record: jest.fn(), consume: jest.fn(() => false) },
    tabDisplayMode: 'horizontal-only',
    hoverTabPreviews: true,
    preview,
    tabsForPreview: () => tabs,
    closePreview: preview.close,
    AppManager: { getAll: () => tabs, set },
    selectGroup: select,
    itemFocusColor: () => undefined,
    focusColorStyle: () => ({}),
    dragged: undefined,
    menuOpen: false,
    quickAccessOpen: false,
    dropTarget: undefined,
    closedGroups: new Set(),
    renderGroupMenu: jest.fn(),
    setMenuOpen: jest.fn(),
    endWindowDrag: jest.fn(),
  });
  vm.runInContext(
    ts.transpileModule(declarations.join('\n'), {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    context,
  );
  const row = () => vm.runInContext('renderApp(appList[0])', context);
  const view = render(row());
  expect(view.container.querySelector('.compact-group-stack')).not.toBeNull();
  expect(view.container.querySelector('.sidebar-group-content')).toBeNull();
  const button = screen.getByRole('button', { name: 'Work' });
  fireEvent.click(button);
  view.rerender(row());
  expect(preview.open).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: 'session',
      id: 'one',
      interaction: 'click',
    }),
  );
  expect(button).toHaveAttribute('aria-expanded', 'true');
  expect(button).not.toHaveAttribute('aria-controls');
  expect(set).not.toHaveBeenCalled();
  expect(expand).not.toHaveBeenCalled();
  expect(select).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(preview.close).toHaveBeenCalled();
  context.compact = false;
  view.rerender(row());
  expect(
    view.container.querySelector('.sidebar-group-content'),
  ).toHaveAttribute('data-expanded', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Work' }));
  expect(set).not.toHaveBeenCalled();
  expect(expand).toHaveBeenCalledWith(item, false);
  preview.open.mockClear();
  fireEvent.keyDown(screen.getByRole('button', { name: 'Work' }), {
    key: 'ArrowRight',
  });
  expect(expand).toHaveBeenLastCalledWith(item, true);
  fireEvent.keyDown(screen.getByRole('button', { name: 'Work' }), {
    key: 'ArrowLeft',
  });
  expect(expand).toHaveBeenLastCalledWith(item, false);
  expect(preview.open).not.toHaveBeenCalled();
  context.groupExpansion.isExpanded = () => false;
  view.rerender(row());
  expect(
    view.container.querySelector('.sidebar-group-content'),
  ).toHaveAttribute('inert');

  context.groupView = true;
  expand.mockClear();
  view.rerender(row());
  expect(view.container.querySelector('.group-icon-slot > svg')).not.toBeNull();
  expect(view.container.querySelector('.compact-group-stack')).toBeNull();
  expect(view.container.querySelector('.sidebar-group-content')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Work' }));
  expect(select).toHaveBeenCalledWith(item);
  expect(expand).not.toHaveBeenCalled();
  view.rerender(vm.runInContext('renderGroup(appList[0], true)', context));
  expect(view.container.querySelectorAll('.sidebar-group-tab')).toHaveLength(2);
  expect(view.container.querySelector('.sidebar-app-row')).toBeNull();
  context.lockedGroup = () => true;
  view.rerender(vm.runInContext('renderGroup(appList[0], true)', context));
  expect(view.container).toBeEmptyDOMElement();
});
