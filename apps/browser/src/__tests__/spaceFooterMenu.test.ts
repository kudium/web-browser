import fs from 'fs';
import path from 'path';
import vm from 'vm';
import ts from 'typescript';
import { spaceFooterMenu, spaceCreateMenu } from '../browser/spaceFooterMenu';
import { parseNativeMenu } from '../main/nativeMenu';

const spaces = [
  { id: 'personal', name: 'Personal' },
  { id: 'work', name: 'Work' },
];

it('offers custom spaces, system spaces, and relevant footer actions in a valid native menu', () => {
  const menu = parseNativeMenu(spaceFooterMenu(spaces, 'work', false));
  expect(menu.find((item) => item.label === 'Spaces')?.submenu).toEqual([
    { id: 'space:personal', label: 'Personal', enabled: true },
    { id: 'space:work', label: 'Work (Current)', enabled: true },
  ]);
  expect(
    menu
      .find((item) => item.label === 'System Spaces')
      ?.submenu?.map((item) => item.label)
  ).toEqual(['Downloads', 'History', 'Archive']);
  expect(menu.some((item) => item.label === 'Inspect')).toBe(false);
  expect(menu.some((item) => item.id === 'manage')).toBe(true);
});

it.each([
  'space:work',
  'system:downloads',
  'system:history',
  'system:archive',
  'rename',
  'suggestions-toggle',
])('routes %s from the footer to its intended destination', async (choice) => {
  const source = fs.readFileSync(
    path.join(__dirname, '../components/View/Main/Main.tsx'),
    'utf8'
  );
  const tree = ts.createSourceFile(
    'Main.tsx',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  let declaration: ts.VariableDeclaration | undefined;
  function visit(node: ts.Node) {
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText(tree) === 'showFooterMenu'
    )
      declaration = node;
    ts.forEachChild(node, visit);
  }
  visit(tree);
  expect(declaration).toBeDefined();
  const activate = jest.fn();
  const preferences = jest.fn();
  const apply = jest.fn();
  const context = vm.createContext({
    spaces,
    active: spaces[0],
    sidebarPage: 'personal',
    compact: false,
    showSpaceSuggestions: true,
    spaceLayout: { menu: () => ({ label: "Sidebar Layout" }) },
    browser: { nativeMenu: jest.fn().mockResolvedValue(choice), preferences },
    spaceFooterMenu,
    activateSidebarPage: activate,
    applySpaceMenuChoice: apply,
    DOWNLOADS_PAGE: 'downloads-page',
    HISTORY_PAGE: 'history-page',
    ARCHIVE_PAGE: 'archive-page',
    setCompact: jest.fn(),
    setSidebarHidden: jest.fn(),
  });
  const code = ts.transpileModule(
    `const ${declaration!.getText(tree)}; showFooterMenu('work');`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }
  ).outputText;
  await vm.runInContext(code, context);
  if (choice === 'system:archive') {
    expect(activate).toHaveBeenCalledWith('archive-page');
    expect(preferences).not.toHaveBeenCalled();
  } else if (choice === 'suggestions-toggle') {
    expect(preferences).toHaveBeenCalledWith('update',{showSpaceSuggestions:false});
    expect(activate).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
  } else if (choice === 'rename')
    expect(apply).toHaveBeenCalledWith('rename', spaces[1]);
  else
    expect(activate).toHaveBeenCalledWith(
      choice === 'space:work'
        ? 'work'
        : choice === 'system:downloads'
        ? 'downloads-page'
        : 'history-page'
    );
});

it('offers a reversible suggestions visibility option without loading banner contents', () => {
  expect(parseNativeMenu(spaceFooterMenu(spaces,'work',false,true)).find(item=>item.id==='suggestions-toggle')?.label).toBe('Hide Suggestions');
  expect(parseNativeMenu(spaceFooterMenu(spaces,'work',false,false)).find(item=>item.id==='suggestions-toggle')?.label).toBe('Show Suggestions');
});

it('shares the Create shortcuts with the footer context menu without duplicate entries', () => {
  const menu = parseNativeMenu(spaceFooterMenu(spaces, 'work', false));
  for (const id of [
    'new-tab',
    'new-group',
    'folder',
    'new-note',
    'new-todo',
    'today-todos',
    'new-chat',
    'create',
  ]) {
    expect(menu.filter((item) => item.id === id)).toHaveLength(1);
  }
});

function mainAction(name: string) {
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
  let declaration!: ts.VariableDeclaration;
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(tree) === name)
      declaration = node;
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return ts.transpileModule(`const ${declaration.getText(tree)};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

it('dispatches a quick-access creation through the existing space action path', async () => {
  const apply = jest.fn(), activate = jest.fn(), close = jest.fn();
  const context = vm.createContext({
    active: spaces[1],
    setQuickAccessOpen: close,
    applySpaceMenuChoice: apply,
    activateSidebarPage: activate,
  });
  vm.runInContext(mainAction('createFromQuickAccess'), context);
  await vm.runInContext('createFromQuickAccess("new-note")', context);
  expect(close).toHaveBeenCalledWith(false);
  expect(activate).toHaveBeenCalledWith('work');
  expect(apply).toHaveBeenCalledWith('new-note', spaces[1]);
});

it('rechecks recent-tab availability, scope and locks before selecting an existing tab', () => {
  const tab = { id:'recent', sessionId:'research', spaceId:'work', name:'Docs' };
  const select = jest.fn(), activate = jest.fn();
  const context = vm.createContext({
    active: spaces[1],
    setQuickAccessOpen: jest.fn(),
    activateSidebarPage: activate,
    select,
    AppManager: { getBy: jest.fn(() => tab) },
    availableTabs: [tab],
    scopeActive: true,
    resolvedScope: { included: new Set(['research']) },
    groupKey: (item: typeof tab) => item.sessionId,
    lockedGroup: jest.fn(() => false),
  });
  vm.runInContext(mainAction('selectRecentTab'), context);
  vm.runInContext('selectRecentTab("recent")', context);
  expect(select).toHaveBeenCalledWith(tab);
  expect(activate).toHaveBeenCalledWith('work');
  select.mockClear();
  for (const patch of [
    { archived:true }, { spaceId:'personal' }, { sessionId:'hidden' }, { favorite:true },
  ]) {
    context.AppManager.getBy.mockReturnValue({ ...tab, ...patch });
    vm.runInContext('selectRecentTab("recent")', context);
    expect(select).not.toHaveBeenCalled();
  }
  context.AppManager.getBy.mockReturnValue(tab);
  context.lockedGroup.mockReturnValue(true);
  vm.runInContext('selectRecentTab("recent")', context);
  expect(select).not.toHaveBeenCalled();
  context.lockedGroup.mockReturnValue(false);
  context.availableTabs = [];
  vm.runInContext('selectRecentTab("recent")', context);
  expect(select).not.toHaveBeenCalled();
  context.AppManager.getBy.mockReturnValue(undefined);
  vm.runInContext('selectRecentTab("recent")', context);
  expect(select).not.toHaveBeenCalled();
});

it.each([
  ['new-note', 'note'],
  ['new-todo', 'todo'],
  ['today-todos', 'today'],
  ['new-chat', 'chat'],
])(
  'routes %s through the retained sidebar with a fresh scoped target',
  async (choice, creation) => {
    const live = [
      { id: 'live', sessionId: 'included', name: 'Included' },
      { id: 'hidden', sessionId: 'hidden', name: 'Hidden' },
    ];
    const mounted = jest.fn(),
      pane = jest.fn();
    let request: any;
    const context = vm.createContext({
      active: spaces[1],
      scopeActive: true,
      selected: live[1],
      resolvedScope: { scope: { groupIds: ['included'], collectionIds: [] } },
      AppManager: { getAll: jest.fn(() => live) },
      getTabGroups: (tabs: any[]) => tabs,
      groupKey: (tab: any) => tab.sessionId,
      lockedGroup: () => false,
      personalDataScope: (tab: any) => `group:${tab.sessionId}`,
      setAIMounted: mounted,
      setAIPane: pane,
      setMenuPaneRequest: (update: any) => {
        request = update({ token: 10 });
      },
    });
    vm.runInContext(mainAction('applySpaceMenuChoice'), context);
    await vm.runInContext(`applySpaceMenuChoice('${choice}')`, context);
    expect(mounted).toHaveBeenCalledWith(true);
    expect(pane).toHaveBeenCalledWith(
      creation === 'chat' ? 'assistant' : 'notes',
    );
    expect(request).toEqual({
      pane: creation === 'chat' ? 'assistant' : 'notes',
      creation,
      token: 11,
      ...(creation !== 'chat' ? { notesScope: 'group:included' } : {}),
    });
  },
);
