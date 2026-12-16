import { useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SpaceGroupSearch } from '../components/UI/SpaceGroupSearch';
import { SpaceHeading } from '../components/UI/SpaceHeading';
import { SpaceSearchResults } from '../components/UI/SpaceSearchResults';
import {
  filterSpaceGroups,
  searchSpaceGroupTabs,
  suggestSearchGroups,
} from '../utils/spaceGroupSearch';
import type { IApp } from '../types';

const groups = [
  {
    id: 'one',
    name: 'Home tab',
    sessionName: 'Café Research',
    folderId: 'work',
  },
  { id: 'two', name: 'Shopping', sessionSlug: 'shopping-list' },
  { id: 'three', name: 'Old tab', sessionName: 'Planning', folderId: 'work' },
] as IApp[];
const folders = [{ id: 'work', name: 'Atlas Studio' }];

test('results render only the matching tabs and allow opening or managing each tab', () => {
  const select = jest.fn();
  const context = jest.fn();
  const tab = {
    id: 'faq',
    name: 'Trading FAQ',
    sessionName: 'Research',
    sessionSlug: 'research',
    url: 'https://example.test/faq',
    icon: '',
  } as IApp;
  const view = render(
    <SpaceSearchResults
      tabs={[tab]}
      onSelect={select}
      onContextMenu={context}
    />
  );
  expect(screen.getAllByRole('button')).toHaveLength(1);
  expect(screen.getByText('Research · @research').getAttribute('title')).toBe('Research · @research');
  fireEvent.click(screen.getByRole('button', { name: 'Trading FAQ' }));
  expect(select).toHaveBeenCalledWith(tab);
  fireEvent.keyDown(screen.getByRole('button'), { key: 'F10', shiftKey: true });
  expect(context).toHaveBeenCalledWith(tab);
  view.rerender(
    <SpaceSearchResults tabs={[]} onSelect={select} onContextMenu={context} />
  );
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.getByRole('status').textContent).toBe('No matching tabs');
});

test('finds tab titles and URLs within their owning group and exposes matching tabs', () => {
  const group = { ...groups[0], sessionId: 'research' };
  const tabs = [
    {
      ...group,
      id: 'faq',
      name: 'Trading availability FAQ',
      url: 'https://docs.example.test/trading',
    },
    {
      ...group,
      id: 'article',
      customName: 'Candlestick guide',
      name: 'Unnamed',
      url: 'https://example.test/article',
    },
    { ...group, id: 'archive', name: 'Hidden archive', archived: true },
    { ...group, id: 'foreign', spaceId: 'other', name: 'Foreign page' },
  ] as IApp[];
  expect(filterSpaceGroups([group], folders, 'availability', tabs)).toEqual([
    group,
  ]);
  expect(
    filterSpaceGroups([group], folders, 'docs.example.test', tabs)
  ).toEqual([group]);
  expect(filterSpaceGroups([group], folders, 'candlestick', tabs)).toEqual([
    group,
  ]);
  expect(filterSpaceGroups([group], folders, 'Hidden archive', tabs)).toEqual(
    []
  );
  expect(filterSpaceGroups([group], folders, 'Foreign page', tabs)).toEqual([]);
  expect(
    searchSpaceGroupTabs(group, tabs.slice(0, 2), folders, 'research FAQ').map(
      (t) => t.id
    )
  ).toEqual(['faq']);
  expect(
    searchSpaceGroupTabs(group, tabs.slice(0, 2), folders, 'atlas').map(
      (t) => t.id
    )
  ).toEqual(['faq', 'article']);
});

test('reveals a matching tab through a separate accessible action', () => {
  const select = jest.fn();
  const reveal = jest.fn();
  const tab = { id: 'nested', name: 'Nested page', url: 'https://example.test', icon: '' } as IApp;
  render(<SpaceSearchResults tabs={[tab]} onSelect={select}
    onReveal={reveal} onContextMenu={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Reveal Nested page in group' }));
  expect(reveal).toHaveBeenCalledWith(tab);
  expect(select).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Nested page' }));
  expect(select).toHaveBeenCalledWith(tab);
});

test('matches group names, slugs and collections regardless of case or accents', () => {
  expect(
    filterSpaceGroups(groups, folders, ' CAFE research ').map((g) => g.id)
  ).toEqual(['one']);
  expect(
    filterSpaceGroups(groups, folders, 'studio atlas').map((g) => g.id)
  ).toEqual(['one', 'three']);
  expect(
    filterSpaceGroups(groups, folders, 'SHOPPING-LIST').map((g) => g.id)
  ).toEqual(['two']);
  expect(filterSpaceGroups(groups, folders, 'Home tab')).toEqual([]);
  expect(filterSpaceGroups(groups, folders, 'missing')).toEqual([]);
  expect(filterSpaceGroups(groups, folders, '  ')).toBe(groups);
});

function Fixture() {
  const [value, setValue] = useState<string | null>(null);
  return <SpaceHeading search={<SpaceGroupSearch name="Personal" value={value} onChange={setValue} />} />;
}

test('the labeled search area opens a focused input; clear keeps it open and Escape restores button focus', async () => {
  render(<Fixture />);
  fireEvent.click(screen.getByRole('button', { name: 'Search Personal' }));
  const input = screen.getByRole('searchbox', {
    name: 'Search Personal',
  });
  expect(document.activeElement).toBe(input);
  fireEvent.change(input, { target: { value: 'research' } });
  fireEvent.click(screen.getByRole('button', { name: 'Clear group search' }));
  expect((input as HTMLInputElement).value).toBe('');
  expect(document.activeElement).toBe(input);
  fireEvent.change(input, { target: { value: 'shopping' } });
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(screen.queryByRole('searchbox')).toBeNull();
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Search Personal' })
    )
  );
});

test('the search field and filter stay mounted on blur until explicitly closed', () => {
  render(<Fixture />);
  fireEvent.click(screen.getByRole('button'));
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'research' },
  });
  fireEvent.blur(screen.getByRole('searchbox'));
  expect(screen.getByRole('searchbox')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Clear group search' }));
  fireEvent.blur(screen.getByRole('searchbox'));
  expect(screen.getByRole('searchbox')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Close group search' }));
  expect(screen.queryByRole('searchbox')).toBeNull();
});

test('keyboard focus can reach the close control without unmounting the empty field', async () => {
  render(<Fixture />);
  fireEvent.click(screen.getByRole('button', { name: 'Search Personal' }));
  const input = screen.getByRole('searchbox');
  const close = screen.getByRole('button', { name: 'Close group search' });
  close.focus();
  expect(screen.getByRole('searchbox')).toBe(input);
  expect(document.activeElement).toBe(close);
  fireEvent.keyDown(close, { key: 'Enter' });
  fireEvent.click(close);
  await waitFor(() => expect(screen.queryByRole('searchbox')).toBeNull());
});

test('a shortcut request refocuses and selects the existing query without clearing it', () => {
  const change = jest.fn();
  const view = (request: number) => <SpaceGroupSearch name="Personal" value="research" onChange={change} focusRequest={request}/>;
  const {rerender} = render(view(0));
  const input = screen.getByRole('searchbox') as HTMLInputElement;
  input.setSelectionRange(2,2);
  input.blur();
  rerender(view(1));
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe('research');
  expect([input.selectionStart,input.selectionEnd]).toEqual([0,8]);
  expect(input.getAttribute('aria-keyshortcuts')).toMatch(/^(Meta|Control)\+Alt\+F$/);
  expect(change).not.toHaveBeenCalled();
  input.setSelectionRange(4,4);
  rerender(view(2));
  expect([input.selectionStart,input.selectionEnd]).toEqual([0,8]);
});

test('the space search trigger teaches its shortcut and focuses the revealed field', () => {
  const {rerender} = render(<SpaceGroupSearch name="Work" value={null} onChange={jest.fn()}/>);
  const trigger = screen.getByRole('button',{name:'Search Work'});
  expect(trigger.getAttribute('aria-keyshortcuts')).toMatch(/^(Meta|Control)\+Alt\+F$/);
  expect(trigger.querySelector('.shortcut-hint-anchor')).not.toBeNull();
  rerender(<SpaceGroupSearch name="Work" value="" onChange={jest.fn()} focusRequest={1}/>);
  expect(document.activeElement).toBe(screen.getByRole('searchbox',{name:'Search Work'}));
});

test('a native-page focus transition keeps empty search available and finishes the request on activation', () => {
  const focused = jest.spyOn(document,'hasFocus').mockReturnValue(false);
  const change = jest.fn();
  const {unmount} = render(<SpaceGroupSearch name="Work" value="" onChange={change} focusRequest={1}/>);
  const field = screen.getByRole('searchbox');
  fireEvent.blur(field);
  expect(change).not.toHaveBeenCalled();
  focused.mockReturnValue(true);
  fireEvent.focus(window);
  expect(document.activeElement).toBe(field);
  fireEvent.blur(field);
  expect(change).not.toHaveBeenCalled();
  unmount();focused.mockRestore();
});

test('an empty search remains mounted when the user leaves chrome after focus is established', () => {
  const focused = jest.spyOn(document,'hasFocus').mockReturnValue(true);
  const change = jest.fn();
  const {unmount} = render(<SpaceGroupSearch name="Work" value="" onChange={change} focusRequest={1}/>);
  focused.mockReturnValue(false);
  fireEvent.blur(screen.getByRole('searchbox'));
  expect(change).not.toHaveBeenCalled();
  unmount();focused.mockRestore();
});

const research = {id:'research',sessionId:'research',spaceId:'default',name:'Home',sessionName:'Café Research',sessionSlug:'cafe',url:'https://research.test',icon:''} as IApp;
const planning = {id:'planning',sessionId:'planning',spaceId:'default',name:'Planning',sessionName:'Planning',url:'https://planning.test',icon:''} as IApp;
const faq = {...research,id:'faq',name:'Trading FAQ',url:'https://research.test/faq'};
const docs = {...research,id:'docs',name:'Release notes',url:'https://research.test/releases'};
function SuggestionsFixture({select}:{select:(tab:IApp)=>void}) {
  const [value,setValue]=useState<string|null>('');
  const [group,setGroup]=useState<string>();
  return <Theme><SpaceHeading search={<SpaceGroupSearch name="Personal" value={value} onChange={setValue} groups={[research,planning]} tabs={[faq,docs,planning]} groupId={group} onGroupChange={setGroup} onSelectTab={select}/>}/></Theme>;
}
test('group suggestions normalize names, deduplicate members and omit archived groups',()=>{
  expect(suggestSearchGroups([research,faq,docs,planning,{...planning,id:'archived',sessionId:'gone',archived:true}],'@cafe')).toEqual([research]);
  expect(suggestSearchGroups([planning,research],'cafe research')).toEqual([research]);
});
test('Tab completes a group and searches only its tabs; Enter selects the match',()=>{
  Object.assign(global,{ResizeObserver:class{observe(){} unobserve(){} disconnect(){}}});
  const select=jest.fn();render(<SuggestionsFixture select={select}/>);
  const input=screen.getByRole('combobox',{name:'Search Personal'});
  fireEvent.change(input,{target:{value:'cafe'}});
  expect(screen.queryByRole('listbox')).toBeNull();
  fireEvent.keyDown(input,{key:'ArrowDown'});
  expect(screen.getByRole('option',{name:/^Café Research Group/})).toBeTruthy();
  fireEvent.keyDown(input,{key:'Tab'});
  expect((input as HTMLInputElement).value).toBe('');
  expect(screen.getByRole('button',{name:'Clear group filter'})).toBeTruthy();
  expect(screen.queryByRole('option',{name:/^Planning/})).toBeNull();
  fireEvent.change(input,{target:{value:'faq'}});
  fireEvent.keyDown(input,{key:'Enter'});
  expect(select).toHaveBeenCalledWith(faq);
});
test('arrow keys select tabs and Backspace leaves an empty group filter',()=>{
  const select=jest.fn();render(<SuggestionsFixture select={select}/>);
  const input=screen.getByRole('combobox');
  fireEvent.change(input,{target:{value:'cafe'}});fireEvent.keyDown(input,{key:'ArrowDown'});fireEvent.keyDown(input,{key:'Tab'});
  fireEvent.keyDown(input,{key:'ArrowDown'});fireEvent.keyDown(input,{key:'Enter'});
  expect(select).toHaveBeenCalledWith(docs);
  fireEvent.keyDown(input,{key:'Backspace'});
  expect(screen.queryByRole('button',{name:'Clear group filter'})).toBeNull();
});

test('dismissing suggestions retains the query and group, with one trailing clear control',()=>{
  render(<SuggestionsFixture select={jest.fn()}/>);
  const input=screen.getByRole('combobox');
  fireEvent.change(input,{target:{value:'cafe'}});fireEvent.keyDown(input,{key:'ArrowDown'});fireEvent.keyDown(input,{key:'Tab'});
  fireEvent.change(input,{target:{value:'Release'}});
  expect(screen.getByRole('option',{name:'Release notes'})).toBeTruthy();
  fireEvent.keyDown(input,{key:'Escape'});
  expect((input as HTMLInputElement).value).toBe('Release');
  expect(screen.getByRole('button',{name:'Clear group filter'}).textContent).toBe('@cafe');
  expect(screen.getByRole('button',{name:'Clear group search'})).toBeTruthy();
  expect(input.getAttribute('aria-expanded')).toBe('false');
  fireEvent.focus(input);
  expect(screen.queryByRole('listbox')).toBeNull();
  fireEvent.keyDown(input,{key:'ArrowDown'});
  expect(screen.getByRole('option',{name:'Release notes'})).toBeTruthy();
});

test('typing, focus changes and window reactivation do not reopen suggestions', () => {
  render(<SuggestionsFixture select={jest.fn()}/>);
  const input = screen.getByRole('combobox');
  fireEvent.change(input, { target: { value: 'cafe' } });
  expect(input.getAttribute('aria-expanded')).toBe('false');
  const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  input.dispatchEvent(tab);
  expect(tab.defaultPrevented).toBe(false);
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  expect(screen.getByRole('listbox')).toBeTruthy();
  fireEvent.blur(input);
  expect(screen.queryByRole('listbox')).toBeNull();
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'planning' } });
  expect(screen.queryByRole('listbox')).toBeNull();
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  fireEvent.blur(window);
  fireEvent.focus(window);
  expect(screen.queryByRole('listbox')).toBeNull();
  expect((input as HTMLInputElement).value).toBe('planning');
});

test('IME composition does not select a group, open suggestions or dismiss a query', () => {
  const select = jest.fn();
  render(<SuggestionsFixture select={select} />);
  const input = screen.getByRole('combobox');
  fireEvent.change(input, { target: { value: 'cafe' } });
  for (const key of ['ArrowDown', 'Enter', 'Tab', 'Escape'])
    fireEvent.keyDown(input, { key, isComposing: true });
  expect(screen.queryByRole('listbox')).toBeNull();
  expect((input as HTMLInputElement).value).toBe('cafe');
  expect(select).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Clear group filter' })).toBeNull();
});

test('a removed selected group clears its scope without selecting a stale tab', () => {
  const change = jest.fn();
  const select = jest.fn();
  const props = { name: 'Personal', value: 'faq', onChange: jest.fn(), groupId: 'research', onGroupChange: change, onSelectTab: select };
  const view = render(<Theme><SpaceGroupSearch {...props} groups={[research]} tabs={[faq]} /></Theme>);
  fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' });
  expect(screen.getByRole('option', { name: 'Trading FAQ' })).toBeTruthy();
  view.rerender(<Theme><SpaceGroupSearch {...props} groups={[]} tabs={[]} /></Theme>);
  expect(change).toHaveBeenCalledWith(undefined);
  fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
  expect(select).not.toHaveBeenCalled();
  expect(screen.queryByRole('option')).toBeNull();
});
