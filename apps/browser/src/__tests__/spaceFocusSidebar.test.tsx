import '@testing-library/jest-dom';
import React from 'react';
import { ChromeIconButton } from '../components/UI/ChromeIconButton';
import { EMPTY_SPACE_SCOPE } from '../utils/spaceScope';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import ts from 'typescript';
import { fireEvent, render, screen } from '@testing-library/react';

// Render Main's real sidebar branches without starting unrelated shell IPC.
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
function findNode(predicate: (node: ts.Node) => boolean) {
  let found: ts.Node | undefined;
  function visit(node: ts.Node) {
    if (predicate(node)) found = node;
    else ts.forEachChild(node, visit);
  }
  visit(tree);
  if (!found) throw new Error('Missing sidebar branch');
  return found;
}
const list = findNode(
  (node) =>
    ts.isJsxElement(node) &&
    node.openingElement.attributes
      .getText(tree)
      .includes('id="space-group-list"'),
);
const favorites = findNode(
  (node) =>
    ts.isJsxElement(node) &&
    node.openingElement.tagName.getText(tree) === 'nav' &&
    node.openingElement.attributes
      .getText(tree)
      .includes('className="favorites-grid"'),
);
const items = [
  { id: 'one', sessionId: 'one', name: 'Pinned', pinned: true },
  { id: 'two', sessionId: 'two', name: 'Unpinned', pinned: false },
];
function fixture(node: ts.Node, extra: Record<string, unknown> = {}) {
  const icon = () => null;
  const changeScope = jest.fn(),
    openGroupTab = jest.fn();
  const context = vm.createContext({
    React,
    ChromeIconButton,
    EMPTY_SPACE_SCOPE,
    scopeActive: true,
    scopeList: { current: null },
    active: { id: 'default', name: 'Personal' },
    searchingGroups: false,
    collapsedSpaces: [],
    filteringGroups: false,
    filteringTree: false,
    filteringColumn: false,
    groupSearchGroupId: undefined,
    listingSpaceTabs: false,
    tabResultHandlers: {},
    spaceSearchModes: null,
    Search: icon,
    spaceSearchSuggestionsOpen: false,
    compact: false,
    groupView: false,
    showInlineSections: false,
    scopedGroups: items,
    filteredGroups: items,
    tabGroups: items,
    scopedCollections: [],
    dragged: undefined,
    showUnpinnedGroups: false,
    dropTarget: undefined,
    selected: items[1],
    resolvedScope: { scope: { groupIds: ['one', 'two'], collectionIds: [] } },
    renderApp: (item: (typeof items)[0]) => (
      <button key={item.id}>{item.name}</button>
    ),
    sectionDropProps: () => ({}),
    windowWorkspace: { state: () => ({}) },
    SpaceScopePicker: () => <button>Add to focus</button>,
    Plus: icon,
    X: icon,
    FolderPlus: icon,
    lockedGroup: () => false,
    groupKey: (item: any) => item.sessionId,
    openGroupTab,
    changeScope,
    closePreview: jest.fn(),
    revealSearchTab: jest.fn(),
    favoriteDropHandlers: {},
    favoriteDrag: { current: undefined },
    items: items.map(tab => ({ tab, kind: 'group' })),
    openNewGroup: jest.fn(),
    SpaceSearchResults: ({ tabs }: any) => (
      <div>
        {tabs.map((tab: any) => (
          <span key={tab.id}>{tab.name}</span>
        ))}
      </div>
    ),
    ...extra,
  });
  vm.runInContext(
    ts.transpileModule(
      `const ${findNode((node) => ts.isVariableDeclaration(node) && node.name.getText(tree) === 'addTabInFocus').getText(tree)}; function Fixture() { return (${node.getText(tree)}); }`,
      {
        compilerOptions: {
          jsx: ts.JsxEmit.React,
          target: ts.ScriptTarget.ES2022,
        },
      },
    ).outputText,
    context,
  );
  return {
    Component: context.Fixture as React.ComponentType,
    context,
    changeScope,
    openGroupTab,
  };
}

test('focus reveals included unpinned groups once and keeps all three bottom controls during search', () => {
  const { Component, context, changeScope, openGroupTab } = fixture(list);
  const view = render(<Component />);
  expect(screen.getByRole('button', { name: 'Unpinned' })).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Unpinned' })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Add tab' }));
  expect(openGroupTab).toHaveBeenCalledWith(items[1]);
  context.filteringGroups = true;
  context.filteringTree = true;
  context.searchResults = [{ id: 'result', name: 'Matching tab' }];
  view.rerender(<Component />);
  expect(screen.queryByText('Matching tab')).toBeNull();
  expect(screen.getByRole('button', { name: 'Unpinned' })).toBeInTheDocument();
  context.groupSearchGroupId = 'two';
  view.rerender(<Component />);
  expect(screen.getByText('Matching tab')).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Add to focus' }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Exit focus' }));
  expect(changeScope).toHaveBeenCalledWith({ groupIds: [], collectionIds: [] });
});

test('favorites are omitted while focused and return on exit', () => {
  const { Component, context } = fixture(favorites, {
    favorites: items, list: true,
    renderGroup: (item: (typeof items)[0]) => <button key={item.id}>{item.name}</button>,
  });
  const view = render(<Component />);
  expect(screen.queryByRole('button', { name: 'Pinned' })).toBeNull();
  context.scopeActive = false;
  view.rerender(<Component />);
  expect(screen.getByRole('button', { name: 'Pinned' })).toBeInTheDocument();
});

test('compact collection preview uses the same visibility scope as the sidebar rows', () => {
  const declaration = findNode(
    (node) =>
      ts.isVariableDeclaration(node) &&
      node.name.getText(tree) === 'previewItems',
  );
  const context = vm.createContext({
    useMemo: (fn: () => unknown) => fn(),
    previewTarget: { kind: 'folder', id: 'collection' },
    previewIndex: { folders: new Map([['collection', items]]) },
    scopeActive: true,
    resolvedScope: { included: new Set(['two']) },
    groupKey: (item: any) => item.sessionId,
  });
  vm.runInContext(
    ts.transpileModule(`const ${declaration.getText(tree)};`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText,
    context,
  );
  expect(vm.runInContext('previewItems', context)).toEqual([items[1]]);
});

test('footer menu uses cached metadata and defers workspace work until an action is chosen', async () => {
  const declaration = findNode(
    (node) =>
      ts.isVariableDeclaration(node) &&
      node.name.getText(tree) === 'showGroupListTools',
  );
  let finish!: (choice: string | undefined) => void;
  const nativeMenu = jest.fn(
    () =>
      new Promise<string | undefined>((resolve) => {
        finish = resolve;
      }),
  );
  const apply = jest.fn();
  const context = vm.createContext({
    active: { id: 'default' },
    tabGroups: items,
    showUnpinnedGroups: true,
    windowWorkspace: { state: () => ({}) },
    lockedGroup: () => false,
    browser: { nativeMenu },
    applySpaceMenuChoice: apply,
  });
  vm.runInContext(
    ts.transpileModule(`const ${declaration.getText(tree)};`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText,
    context,
  );
  const pending = vm.runInContext('showGroupListTools()', context);
  expect(nativeMenu).toHaveBeenCalledTimes(1);
  expect(apply).not.toHaveBeenCalled();
  finish('sort');
  await pending;
  expect(apply).toHaveBeenCalledWith('sort', { id: 'default' });
});

test('Clear confirms first and does not archive tabs that become pinned, locked or move during confirmation', async () => {
  const declaration = findNode(
    (node) =>
      ts.isVariableDeclaration(node) &&
      node.name.getText(tree) === 'archiveUnpinnedGroups',
  );
  let tabs = [
    { ...items[1], id: 'normal', sessionId: 'normal' },
    { ...items[1], id: 'pinned', sessionId: 'pinned' },
    { ...items[1], id: 'locked', sessionId: 'locked' },
    { ...items[1], id: 'moved', sessionId: 'moved', spaceId: 'default' },
  ];
  const set = jest.fn();
  const context = vm.createContext({
    getTabGroups: (all: any[]) => all,
    groupKey: (tab: any) => tab.sessionId,
    lockedGroup: (tab: any) => tab.id === 'locked' && tab.name === 'Protected',
    AppManager: { getAll: () => tabs, set },
    browser: {
      confirm: jest.fn(async () => {
        expect(set).not.toHaveBeenCalled();
        tabs = tabs.map((tab) =>
          tab.id === 'pinned'
            ? { ...tab, pinned: true }
            : tab.id === 'locked'
              ? { ...tab, name: 'Protected' }
              : tab.id === 'moved'
                ? { ...tab, spaceId: 'other' }
                : tab,
        );
        return true;
      }),
    },
  });
  vm.runInContext(
    ts.transpileModule(`const ${declaration.getText(tree)};`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText,
    context,
  );
  await vm.runInContext("archiveUnpinnedGroups('default')", context);
  expect(
    set.mock.calls[0][0]
      .filter((tab: any) => tab.archived)
      .map((tab: any) => tab.id),
  ).toEqual(['normal']);
});
