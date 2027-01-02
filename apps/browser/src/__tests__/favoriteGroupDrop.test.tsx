import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import ts from 'typescript';
import { moveGroupToSection } from '../utils/tabMoves';
import { IApp } from '../types';
import { SpaceHeading } from '../components/UI/SpaceHeading';
import { setTabFavorite, reorderFavorites, favoriteKey } from '../utils/tabFavorites';

// Exercise Main's real drop handlers and target without mounting native views.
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
let handler: ts.VariableDeclaration;
const favoriteHandlers: ts.VariableDeclaration[] = [];
let target: ts.JsxElement;
let heading: ts.JsxElement;
const visit = (node: ts.Node) => {
  if (ts.isVariableDeclaration(node) && ['favoritePlacement', 'favoriteDestination', 'isFolderTabDrop', 'favoriteDropHandlers'].includes(node.name.getText(tree))) favoriteHandlers.push(node);
  if (
    ts.isVariableDeclaration(node) &&
    node.name.getText(tree) === 'sectionDropProps'
  )
    handler = node;
  if (
    ts.isJsxElement(node) &&
    node.openingElement.attributes.properties.some(
      (attribute) =>
        ts.isJsxAttribute(attribute) &&
        attribute.getText(tree) === 'className="favorites-grid"'
    )
  )
    target = node;
  if (
    ts.isJsxElement(node) &&
    node.openingElement.tagName.getText(tree) === 'SpaceHeading'
  )
    heading = node;
  ts.forEachChild(node, visit);
};
visit(tree);

const tabs: IApp[] = [
  {
    id: 'one',
    sessionId: 'work',
    sessionName: 'Work',
    name: 'Docs',
    url: 'https://example.com',
    icon: '',
    spaceId: 'default',
  },
  {
    id: 'two',
    sessionId: 'work',
    name: 'Inbox',
    url: 'https://example.com/inbox',
    icon: '',
    spaceId: 'default',
  },
  {
    id: 'other',
    sessionId: 'personal',
    name: 'Personal',
    url: 'https://example.org',
    icon: '',
    spaceId: 'default',
  },
];
function fixture(favorites: IApp[] = []) {
  const set = jest.fn();
  const finishDrag = jest.fn();
  const setMoveMessage = jest.fn();
  const setDropTarget = jest.fn();
  const childDrop = jest.fn();
  const context = vm.createContext({
    React,
    SpaceHeading,
    SpaceGroupSearch: () => null,
    groupSearchValue: '',
    spaceSearchFocusRequest: 0,
    searchSuggestionGroups: [],
    scopedSearchTabs: tabs,
    groupSearchGroupId: undefined,
    listingSpaceTabs: false,
    tabResultHandlers: {},
    spaceSearchModes: null,
    setSpaceSearchSuggestionsOpen: jest.fn(),
    scopeActive: false,
    quickAccessOpen: false,
    Error,
    favorites,
    favoriteTabs: [],
    items: favorites.map(tab => ({ key: favoriteKey(tab, 'group'), kind: 'group', tab })),
    favoriteDrag: { current: undefined },
    reorderFavorites,
    favoriteKey,
    dragged: undefined,
    dropTarget: undefined,
    list: true,
    renderGroup: (item: IApp) => (
      <div key={item.id}>
        <button onDrop={childDrop}>{item.name}</button>
        <div className="sidebar-group-content" onDrop={childDrop}>Nested tab</div>
      </div>
    ),
    active: { id: 'default' },
    AppManager: { getAll: () => tabs, set },
    moveGroupToSection,
    setTabFavorite,
    finishDrag,
    setMoveMessage,
    setDropTarget,
  });
  vm.runInContext(
    ts.transpileModule(
      `const ${handler.getText(
        tree
      )}; ${favoriteHandlers.map(node => `const ${node.getText(tree)};`).join('\n')} function Target() { return (<>${target.getText(
        tree
      )}${heading.openingElement.getText(
        tree
      )}<button>Space header</button></SpaceHeading></>); }`,
      {
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.React,
        },
      }
    ).outputText,
    context
  );
  const Target = vm.runInContext('Target', context);
  const view = render(<Target />);
  const start = (axis: 'vertical' | 'horizontal' = 'vertical') => {
    context.dragged = { id: 'one', axis };
    view.rerender(<Target />);
  };
  const dataTransfer = { getData: () => 'one', dropEffect: 'none' };
  return {
    set,
    finishDrag,
    setMoveMessage,
    setDropTarget,
    start,
    dataTransfer,
    childDrop,
  };
}

it('keeps empty Favorites hidden without inserting a placeholder during dragging', () => {
  const { start } = fixture();
  expect(
    screen.queryByRole('navigation', { name: 'Favorites' })
  ).toBeNull();
  const header = screen.getByText('Space header');
  start();
  expect(
    screen.queryByRole('navigation', { name: 'Favorites' })
  ).toBeNull();
  expect(screen.getByText('Space header')).toBe(header);
  expect(screen.queryByText(/Drag groups|Drop to favorite/)).toBeNull();
});

it.each([{ favorites: [] }, { favorites: [tabs[2]] }])(
  'drops the whole group into Favorites with $favorites',
  ({ favorites }) => {
    const { start, dataTransfer, set, finishDrag, setDropTarget } =
      fixture(favorites);
    start();
    const area = screen.getByText('Space header');
    fireEvent.dragOver(area, { dataTransfer });
    expect(dataTransfer.dropEffect).toBe('move');
    expect(setDropTarget).toHaveBeenCalledWith('section-favorites');
    fireEvent.drop(area, { dataTransfer });
    const moved: IApp[] = set.mock.calls[0][0];
    expect(moved.slice(0, 2).every((tab) => tab.favorite && tab.pinned)).toBe(
      true
    );
    expect(moved.map((tab) => tab.sessionId)).toEqual(
      tabs.map((tab) => tab.sessionId)
    );
    expect(moved[2]).toBe(tabs[2]);
    expect(finishDrag).toHaveBeenCalled();
  }
);

it('reports a rejected drop and ends the drag', () => {
  const { start, dataTransfer, set, finishDrag, setMoveMessage } = fixture();
  set.mockImplementation(() => {
    throw new Error('Unlock this group before changing it.');
  });
  start();
  fireEvent.drop(screen.getByText('Space header'), {
    dataTransfer,
  });
  expect(setMoveMessage).toHaveBeenCalledWith(
    'Unlock this group before changing it.'
  );
  expect(finishDrag).toHaveBeenCalled();
});

it('still accepts drops directly into existing Favorites', () => {
  const { start, dataTransfer, set } = fixture([tabs[2]]);
  start();
  fireEvent.drop(screen.getByRole('navigation', { name: 'Favorites' }), {
    dataTransfer,
  });
  expect(set.mock.calls[0][0][0].favorite).toBe(true);
});

it('drops an individual tab into existing Favorites without moving its group', () => {
  const { start, dataTransfer, set } = fixture([tabs[2]]);
  start('horizontal');
  fireEvent.drop(screen.getByRole('navigation', { name: 'Favorites' }), { dataTransfer });
  expect(set.mock.calls[0][0]).toEqual([{ ...tabs[0], tabFavorite: true }, tabs[1], tabs[2]]);
});

it('captures drops over favorite group tiles before their move-into-group handler', () => {
  const { start, dataTransfer, set, childDrop } = fixture([tabs[2]]);
  start('horizontal');
  fireEvent.drop(screen.getByRole('button', { name: 'Personal' }), { dataTransfer });
  expect(set.mock.calls[0][0]).toEqual([{ ...tabs[0], tabFavorite: true }, tabs[1], tabs[2]]);
  expect(childDrop).not.toHaveBeenCalled();
});

it('leaves drops inside a favorite folder to the tab list', () => {
  const { start, dataTransfer, set, childDrop } = fixture([tabs[2]]);
  start('horizontal');
  fireEvent.drop(screen.getByText('Nested tab'), { dataTransfer });
  expect(childDrop).toHaveBeenCalledTimes(1);
  expect(set).not.toHaveBeenCalled();
});

it('drops one tab on the empty favorite target without favoriting its folder', () => {
  const { start, dataTransfer, set, setDropTarget } = fixture();
  start('horizontal');
  const header = screen.getByText('Space header');
  fireEvent.dragOver(header, { dataTransfer });
  fireEvent.drop(header, { dataTransfer });
  expect(setDropTarget).toHaveBeenCalledWith('section-favorites');
  expect(set.mock.calls[0][0]).toEqual([{ ...tabs[0], tabFavorite: true }, tabs[1], tabs[2]]);
  expect(header.closest('.space-heading')).toHaveAttribute('data-empty-favorite-drop', 'true');
});
