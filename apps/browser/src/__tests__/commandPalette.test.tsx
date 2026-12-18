import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { CommandPalette } from '../components/UI/CommandPalette';
import { AppManager } from '../utils/AppManager';
import { browser } from '../browser/client';
import { IApp } from '../types';

jest.mock('../utils/EventBus', () => ({
  eventBus: { on: jest.fn(() => () => {}), dispatch: jest.fn() },
}));
jest.mock('../browser/client', () => ({
  browser: {
    onShortcut: jest.fn(() => () => {}),
    preferences: jest.fn(() => Promise.resolve()),
    preferenceAction: jest.fn(() => Promise.resolve()),
    searchSuggestions: jest.fn(() => Promise.resolve([])),
    history: jest.fn(() => Promise.resolve([])),
    onHistory: jest.fn(() => () => {}),
    command: jest.fn(),
  },
}));
Object.assign(global, {
  ResizeObserver: jest.fn(() => ({
    observe: jest.fn(),
    unobserve: jest.fn(),
    disconnect: jest.fn(),
  })),
});
HTMLElement.prototype.scrollIntoView = jest.fn();
const source: IApp = {
  id: 'account',
  name: 'Work account',
  sessionName: 'Work account',
  sessionId: 'work',
  url: 'https://example.com/',
  icon: '',
};
beforeEach(() => {
  localStorage.clear();
  AppManager.set([source]);
  jest.clearAllMocks();
  (browser.history as jest.Mock).mockResolvedValue([]);
});
afterEach(async () => {
  await act(async () => {});
});
const mount = (initialGroup?: IApp) => {
  const select = jest.fn();
  render(
    <Theme>
      <CommandPalette
        open
        onOpenChange={jest.fn()}
        apps={[source]}
        select={select}
        groupSource={source}
        initialGroup={initialGroup}
        newSpace={jest.fn()}
      />
    </Theme>
  );
  return {
    select,
    input: screen.getByRole('combobox', {
      name: 'Search tabs or enter a website',
    }),
  };
};

it('completes a group name with Tab and prioritizes matching tabs inside it',()=>{
  const faq={...source,id:'faq',name:'Trading FAQ',url:'https://example.com/faq'};
  const other={...source,id:'other',sessionId:'other',name:'Foreign FAQ',sessionName:'Other',url:'https://other.test/faq'};
  AppManager.set([source,faq,other]);const select=jest.fn();
  render(<Theme><CommandPalette open onOpenChange={jest.fn()} apps={[source,faq,other]} select={select} groupSource={source} newSpace={jest.fn()}/></Theme>);
  const input=screen.getByRole('combobox');
  fireEvent.change(input,{target:{value:'@Work acc'}});fireEvent.keyDown(input,{key:'Tab'});
  expect(screen.getByRole('button',{name:'Clear group scope'})).toBeInTheDocument();
  fireEvent.change(input,{target:{value:'faq'}});
  expect(screen.queryByRole('option',{name:/Foreign FAQ/})).not.toBeInTheDocument();
  fireEvent.submit(input.closest('form')!);
  expect(select).toHaveBeenCalledWith(faq);
});

it.each([
  ['kudium://tab/6ffa6653-d165-4021-a85d-f88a1159fe35?group=3f7f8729-2d0e-495a-a284-2e8bd0f9505a&space=default', 'Focus tab', 'submit'],
  ['kudium://group/3f7f8729-2d0e-495a-a284-2e8bd0f9505a?space=default', 'Focus group', 'submit'],
  ['kudium://tab/6ffa6653-d165-4021-a85d-f88a1159fe35?group=3f7f8729-2d0e-495a-a284-2e8bd0f9505a&space=default', 'Focus tab', 'click'],
  ['kudium://group/3f7f8729-2d0e-495a-a284-2e8bd0f9505a?space=default', 'Focus group', 'click'],
])('routes %s through %s (%s) to native reference focus', (url, label, activation) => {
  const {input, select}=mount();
  const before=AppManager.getAll();
  fireEvent.change(input,{target:{value:url}});
  expect(screen.getByText(label)).toBeInTheDocument();
  if (activation === 'click') fireEvent.click(screen.getByRole('option', {name: new RegExp(label)}));
  else fireEvent.submit(input.closest('form')!);
  expect(browser.command).toHaveBeenCalledWith({id:'',action:'open-reference',url});
  expect(AppManager.getAll()).toEqual(before);
  expect(select).not.toHaveBeenCalled();
});

it('places a new tab immediately after the triggering tab rather than at the end', () => {
  const later = { ...source, id: 'later', url: 'https://example.com/later', name: 'Later' };
  AppManager.set([source, later]);
  const { input, select } = mount();
  fireEvent.change(input, { target: { value: 'https://example.com/new-page' } });
  fireEvent.submit(input.closest('form')!);
  const tabs = AppManager.getAll();
  expect(tabs.map(tab => tab.url)).toEqual([source.url, 'https://example.com/new-page', later.url]);
  expect(select).toHaveBeenCalledWith(expect.objectContaining({ id: tabs[1].id }));
});
it('opens a history suggestion with arrow keys and Enter in the current group', async () => {
  (browser.history as jest.Mock).mockResolvedValue([
    {
      id: 'docs',
      url: 'https://docs.example.com/guide?q=one',
      title: 'Developer guide',
      visitedAt: Date.now(),
      profile: 'work',
    },
  ]);
  const { input, select } = mount();
  fireEvent.change(input, { target: { value: 'docs.example' } });
  const suggestion = await screen.findByRole('option', {
    name: /Developer guide History/,
  });
  const index = screen.getAllByRole('option').indexOf(suggestion);
  for (let n = 0; n < index; n += 1)
    fireEvent.keyDown(input, { key: 'ArrowDown' });
  fireEvent.submit(input.closest('form')!);
  expect(select).toHaveBeenCalledWith(
    expect.objectContaining({
      url: 'https://docs.example.com/guide?q=one',
      sessionId: 'work',
    })
  );
});

it('does not let an older history load restore entries removed by a live update', async () => {
  let finish: (records: unknown[]) => void = () => {};
  (browser.history as jest.Mock).mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    })
  );
  const { input } = mount();
  fireEvent.change(input, { target: { value: 'docs' } });
  const record = {
    id: 'docs',
    url: 'https://docs.example.com/',
    title: 'Docs',
    visitedAt: Date.now(),
    profile: 'work',
  };
  act(() => (browser.onHistory as jest.Mock).mock.calls.at(-1)[0]([record]));
  expect(screen.getByRole('option', { name: /Docs History/ })).toBeVisible();
  act(() => (browser.onHistory as jest.Mock).mock.calls.at(-1)[0]([]));
  await act(async () => finish([record]));
  expect(
    screen.queryByRole('option', { name: /Docs History/ })
  ).not.toBeInTheDocument();
});

it('limits group-scoped suggestions to that group history and removes tab duplicates', async () => {
  (browser.history as jest.Mock).mockResolvedValue([
    {
      id: 'tab',
      url: source.url,
      title: 'Existing history',
      visitedAt: Date.now(),
      profile: 'work',
    },
    {
      id: 'work',
      url: 'https://example.com/docs',
      title: 'Work docs',
      visitedAt: Date.now(),
      profile: 'work',
    },
    {
      id: 'other',
      url: 'https://example.com/private',
      title: 'Other docs',
      visitedAt: Date.now(),
      profile: 'other',
    },
  ]);
  const { input } = mount(source);
  fireEvent.change(input, { target: { value: 'example.com' } });
  expect(
    await screen.findByRole('option', { name: /Work docs History/ })
  ).toBeVisible();
  expect(
    screen.queryByRole('option', { name: /Other docs History/ })
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('option', { name: /Existing history History/ })
  ).not.toBeInTheDocument();
});
it('keeps navigation usable when history cannot be loaded', async () => {
  (browser.history as jest.Mock).mockRejectedValue(
    new Error('History unavailable')
  );
  const { input, select } = mount();
  await act(async () => {});
  fireEvent.change(input, { target: { value: 'example.com/new' } });
  fireEvent.submit(input.closest('form')!);
  expect(select).toHaveBeenCalledWith(
    expect.objectContaining({
      url: 'https://example.com/new',
      sessionId: 'work',
    })
  );
});

it('opens history in a fresh group when the user chose New group', async () => {
  (browser.history as jest.Mock).mockResolvedValue([
    {
      id: 'docs',
      url: 'https://docs.example.com/',
      title: 'Docs',
      visitedAt: Date.now(),
      profile: 'work',
    },
  ]);
  const { input } = mount();
  act(() =>
    (browser.onShortcut as jest.Mock).mock.calls.at(-1)[0]('new-session')
  );
  fireEvent.change(input, { target: { value: 'docs' } });
  fireEvent.click(await screen.findByRole('option', { name: /Docs History/ }));
  expect(AppManager.getAll().at(-1)?.url).toBe('https://docs.example.com/');
  expect(AppManager.getAll().at(-1)?.sessionId).not.toBe('work');
});
it('uses arrow keys and Enter to switch to a matching tab without duplicating it', () => {
  const { input, select } = mount();
  fireEvent.change(input, { target: { value: 'Work account' } });
  const tabIndex = screen
    .getAllByRole('option')
    .findIndex((option) => option.textContent?.includes('Switch to tab'));
  expect(tabIndex).toBeGreaterThanOrEqual(0);
  for (let index = 0; index < tabIndex; index += 1)
    fireEvent.keyDown(input, { key: 'ArrowDown' });
  fireEvent.submit(input.closest('form')!);
  expect(select).toHaveBeenCalledWith(expect.objectContaining(source));
  expect(AppManager.getAll()).toHaveLength(1);
});
it('creates a same-origin tab and allows an explicit fresh group for an existing URL', () => {
  const { input } = mount();
  fireEvent.change(input, { target: { value: 'example.com/messages' } });
  fireEvent.submit(input.closest('form')!);
  expect(AppManager.getAll().at(-1)?.sessionId).toBe('work');
  fireEvent.change(input, { target: { value: 'example.com' } });
  fireEvent.click(
    screen.getByRole('option', { name: /New group · Separate cookies/ })
  );
  expect(AppManager.getAll().at(-1)?.sessionId).not.toBe('work');
});
it('runs a settings command instead of searching the web for it', async () => {
  const { input } = mount();
  fireEvent.change(input, { target: { value: 'settings' } });
  fireEvent.submit(input.closest('form')!);
  await waitFor(() => expect(browser.preferences).toHaveBeenCalledWith('open'));
  expect(AppManager.getAll()).toHaveLength(1);
});

it('accepts a site-search name with Tab, encodes the query and uses the selected current group', () => {
  const jira: IApp = {
    ...source,
    id: 'jira',
    name: 'Jira',
    sessionId: 'jira-account',
    sessionName: 'Jira Work',
    url: 'https://jira.example.com/dashboard',
    spaceId: 'default',
  };
  const search = 'https://jira.example.com/issues?text=release%20%26%2042';
  const other: IApp = {
    ...jira,
    id: 'other-jira',
    sessionId: 'other-account',
    url: search,
  };
  localStorage.setItem(
    'kudiumbrowser-search-engines',
    JSON.stringify([
      {
        id: 'jira-search',
        name: 'Jira Search',
        keyword: 'jira',
        url: 'https://jira.example.com/issues?text=%s',
      },
    ])
  );
  AppManager.set([source, jira, other]);
  const { input, select } = mount();
  fireEvent.change(input, { target: { value: 'JiRa' } });
  fireEvent.keyDown(input, { key: 'Tab' });
  expect(input).toHaveValue('');
  expect(input).toHaveAttribute('placeholder', 'Search Jira Search…');
  expect(
    screen.getByRole('button', { name: 'Clear search scope' })
  ).toBeVisible();
  fireEvent.submit(input.closest('form')!);
  expect(AppManager.getAll()).toHaveLength(3);
  fireEvent.change(input, { target: { value: 'release & 42' } });
  fireEvent.submit(input.closest('form')!);
  const created = AppManager.getAll().find(tab => tab.url === search && tab.sessionId === source.sessionId)!;
  expect(created.url).toBe(search);
  expect(created.sessionId).toBe(source.sessionId);
  expect(select).toHaveBeenCalledWith(
    expect.objectContaining({
      id: created.id,
      url: search,
      sessionId: source.sessionId,
    })
  );
  expect(select).not.toHaveBeenCalledWith(other);
});
it('accepts a partial engine name and lets Backspace or the clear button leave scoped search', () => {
  const { input } = mount();
  fireEvent.change(input, { target: { value: 'Goog' } });
  fireEvent.keyDown(input, { key: 'Tab' });
  expect(input).toHaveAttribute('placeholder', 'Search Google…');
  fireEvent.keyDown(input, { key: 'Backspace' });
  expect(input).toHaveValue('google');
  expect(
    screen.queryByRole('button', { name: 'Clear search scope' })
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('option', { name: /Search Google/ }));
  expect(input).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Clear search scope' }));
  expect(
    screen.queryByRole('button', { name: 'Clear search scope' })
  ).not.toBeInTheDocument();
});
it('preserves fresh-group choice when performing a named site search', () => {
  const { input } = mount();
  localStorage.setItem('kudiumbrowser-search-engine', 'google');
  fireEvent.change(input, { target: { value: 'google' } });
  fireEvent.keyDown(input, { key: 'Tab' });
  fireEvent.change(input, { target: { value: 'example.com' } });
  fireEvent.click(
    screen.getByRole('option', { name: /New group · Separate cookies/ })
  );
  expect(AppManager.getAll().at(-1)?.url).toBe(
    'https://www.google.com/search?q=example.com'
  );
  expect(AppManager.getAll().at(-1)?.sessionId).not.toBe(source.sessionId);
});

it('enables isolation when opened by the New group action', () => {
  const { input } = mount();
  act(() => {
    (browser.onShortcut as jest.Mock).mock.calls.at(-1)[0]('new-session');
  });
  fireEvent.change(input, { target: { value: source.url } });
  fireEvent.submit(input.closest('form')!);
  expect(AppManager.getAll().at(-1)?.sessionId).not.toBe(source.sessionId);
});

it('shows current and new group as separate suggestions without a destination toggle', () => {
  const { input } = mount();
  fireEvent.change(input, { target: { value: 'other.com' } });
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  expect(
    screen.getByRole('option', { name: /New group · Separate cookies/ })
  ).toBeVisible();
  fireEvent.click(
    screen.getByRole('option', { name: /Current group · Work account/ })
  );
  expect(AppManager.getAll().find(tab => tab.url === 'https://other.com/' && tab.sessionId === source.sessionId)).toMatchObject({
    sessionId: source.sessionId,
    url: 'https://other.com/',
  });
});

it('opens a matching suggestion from another group in the selected current group', () => {
  const elsewhere = {
    ...source,
    id: 'elsewhere',
    sessionId: 'elsewhere',
    name: 'Other page',
    url: 'https://other.com/',
  };
  AppManager.set([source, elsewhere]);
  render(
    <Theme>
      <CommandPalette
        open
        onOpenChange={jest.fn()}
        apps={[source, elsewhere]}
        select={jest.fn()}
        groupSource={source}
        newSpace={jest.fn()}
      />
    </Theme>
  );
  fireEvent.change(screen.getByRole('combobox'), {
    target: { value: 'other.com' },
  });
  fireEvent.click(screen.getByRole('option', { name: /Other page/ }));
  expect(AppManager.getAll().find(tab => tab.url === elsewhere.url && tab.sessionId === source.sessionId)).toMatchObject({
    sessionId: source.sessionId,
    url: elsewhere.url,
  });
});

it('opens the configured home in its own group and reuses an existing home tab', () => {
  const homeSource = {
    ...source,
    sessionHomeURL: 'https://other.example/home',
  };
  const select = jest.fn();
  AppManager.set([homeSource]);
  const { rerender } = render(
    <Theme>
      <CommandPalette
        open
        onOpenChange={jest.fn()}
        apps={[homeSource]}
        select={select}
        groupSource={homeSource}
        newSpace={jest.fn()}
      />
    </Theme>
  );
  fireEvent.click(screen.getByRole('option', { name: /Group home/ }));
  const home = AppManager.getAll().find(
    (tab) => tab.url === homeSource.sessionHomeURL
  )!;
  expect(home.sessionId).toBe(source.sessionId);
  expect(select).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: home.id })
  );
  rerender(
    <Theme>
      <CommandPalette
        open
        onOpenChange={jest.fn()}
        apps={AppManager.getAll()}
        select={select}
        groupSource={homeSource}
        newSpace={jest.fn()}
      />
    </Theme>
  );
  fireEvent.click(screen.getByRole('option', { name: /Group home/ }));
  expect(AppManager.getAll()).toHaveLength(2);
  expect(select).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: home.id })
  );
});

it('prefills a group for explicit new-tab entry and keeps a different website in that group', () => {
  const { input, select } = mount(source);
  expect(
    screen.getByRole('button', { name: 'Clear group scope' })
  ).toBeInTheDocument();
  expect(
    screen.getByText('Work account', { selector: '.command-search-scope span' })
  ).toBeInTheDocument();
  expect(input).toHaveValue('');
  fireEvent.change(input, { target: { value: 'different-site.example/path' } });
  expect(
    screen.queryByRole('option', { name: /New group · Separate cookies/ })
  ).not.toBeInTheDocument();
  fireEvent.submit(input.closest('form')!);
  expect(select).toHaveBeenCalledWith(
    expect.objectContaining({
      url: 'https://different-site.example/path',
      sessionId: 'work',
      sessionName: 'Work account',
    })
  );
});

it('leaves the prefilled group through the back button before opening a website', () => {
  const { input, select } = mount(source);
  fireEvent.change(input, { target: { value: 'different-site.example/path' } });
  fireEvent.click(screen.getByRole('button', { name: 'Clear group scope' }));
  expect(
    screen.queryByRole('button', { name: 'Clear group scope' })
  ).not.toBeInTheDocument();
  expect(input).toHaveValue('different-site.example/path');
  fireEvent.submit(input.closest('form')!);
  expect(select.mock.calls[0][0].sessionId).not.toBe('work');
});

it('Backspace on an empty group-scoped input clears the destination', () => {
  const { input, select } = mount(source);
  fireEvent.keyDown(input, { key: 'Backspace' });
  expect(
    screen.queryByRole('button', { name: 'Clear group scope' })
  ).not.toBeInTheDocument();
  fireEvent.change(input, { target: { value: 'different-site.example' } });
  fireEvent.submit(input.closest('form')!);
  expect(select.mock.calls[0][0].sessionId).not.toBe('work');
});


it('keeps one navigation action first in a scoped group and opens a duplicate URL as a new tab', () => {
  const { input, select } = mount(source);
  fireEvent.change(input, { target: { value: 'example.com' } });
  const options = screen.getAllByRole('option');
  expect(options[0]).toHaveTextContent('Visit example.com');
  expect(options.filter(option => option.textContent?.includes('Visit example.com'))).toHaveLength(1);
  expect(screen.queryByRole('option', { name: /Search the web/ })).toBeNull();
  expect(options.some(option => option.textContent?.includes('Switch to tab'))).toBe(true);
  fireEvent.submit(input.closest('form')!);
  expect(AppManager.getAll()).toHaveLength(2);
  expect(select).toHaveBeenCalledWith(expect.objectContaining({ url: source.url, sessionId: source.sessionId }));
  expect(select.mock.calls[0][0].id).not.toBe(source.id);
});

it('automatically searches non-address text with the default engine', () => {
  const { input, select } = mount(source);
  fireEvent.change(input, { target: { value: 'example productivity' } });
  fireEvent.click(screen.getByRole('option', { name: /Search for “example productivity”/ }));
  const selected = select.mock.calls[0][0];
  expect(new URL(selected.url).searchParams.get('q')).toBe('example productivity');
  expect(selected.sessionId).toBe(source.sessionId);
  expect(selected.id).not.toBe(source.id);
});

it('uses the configured default search engine for the single text action', () => {
  localStorage.setItem('kudiumbrowser-search-engine', 'google');
  const { input, select } = mount(source);
  fireEvent.change(input, { target: { value: 'productivity browser' } });
  fireEvent.submit(input.closest('form')!);
  expect(select).toHaveBeenCalledWith(expect.objectContaining({
    url: 'https://www.google.com/search?q=productivity%20browser',
    sessionId: source.sessionId,
  }));
});

describe('known websites and live searches', () => {
  const visits = (url: string) => [1, 2].map((id) => ({ id: `${url}${id}`, url, title: 'Page', profile: 'other', visitedAt: Date.now() - id }));
  const typeText = (input: HTMLElement, value: string) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    (input as HTMLInputElement).setSelectionRange(value.length, value.length);
    fireEvent(input, new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  };
  it('finishes a visited address, keeps the search second and opens the site', async () => {
    (browser.history as jest.Mock).mockResolvedValue(visits('https://github.com/kudium'));
    const { input, select } = mount();
    await act(async () => {});
    typeText(input, 'gith');
    expect(input).toHaveValue('github.com');
    const titles = screen.getAllByRole('option').map((item) => item.querySelector('strong')?.textContent);
    expect(titles.slice(0, 3)).toEqual(['Visit github.com', 'Visit github.com', 'Search for “gith”']);
    fireEvent.submit(input.closest('form')!);
    expect(select).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://github.com/', sessionId: 'work' }));
  });
  it('lets a group name win over a similar website', async () => {
    (browser.history as jest.Mock).mockResolvedValue(visits('https://workday.com/'));
    const { input } = mount();
    await act(async () => {});
    typeText(input, 'work');
    expect(input).toHaveValue('work');
    const rows = screen.getAllByRole('option').map((item) => item.textContent || '');
    const site = rows.findIndex((text) => text.includes('workday.com'));
    expect(rows.findIndex((text) => text.startsWith('Work account'))).toBeLessThan(site);
  });
  it('opens a search-engine suggestion in the current group', async () => {
    (browser.searchSuggestions as jest.Mock).mockResolvedValue(['weather london']);
    const { input, select } = mount();
    typeText(input, 'weather');
    fireEvent.click(await screen.findByRole('option', { name: 'weather london' }));
    expect(select).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://duckduckgo.com/?q=weather%20london', sessionId: 'work' }));
  });
});

it('finds Quick tabs like any group, opens a quick tab in it, and Back clears it', () => {
  window.electron = { ...(window.electron || {}), ipcRenderer: { ...(window.electron?.ipcRenderer || {}), sendMessage: jest.fn() } } as typeof window.electron;
  const { input, select } = mount();
  fireEvent.change(input, { target: { value: 'quick' } });
  expect(screen.getByRole('option', { name: /Quick tabs.*Group · Closes when unused/ })).toBeInTheDocument();
  fireEvent.keyDown(input, { key: 'Tab' });
  expect(screen.getByText('Quick tabs', { selector: '.command-search-scope span' })).toBeInTheDocument();
  fireEvent.keyDown(input, { key: 'Backspace' });
  expect(screen.queryByRole('button', { name: 'Clear group scope' })).not.toBeInTheDocument();
  fireEvent.change(input, { target: { value: 'quick' } });
  fireEvent.keyDown(input, { key: 'Tab' });
  fireEvent.change(input, { target: { value: 'lisbon.example' } });
  expect(screen.getByRole('option', { name: /Current group · Quick tabs/ })).toBeInTheDocument();
  fireEvent.submit(input.closest('form')!);
  expect(select).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://lisbon.example/', sessionId: expect.stringMatching(/^quick:/) }));
  expect(JSON.parse(localStorage.getItem('user_apps') || '[]').map((tab: IApp) => tab.id)).toEqual(['account']);
});

it('fills an empty Quick tabs bar with recent searches and frequent websites from every unlocked group', async () => {
  (browser.history as jest.Mock).mockResolvedValue([
    { id: '1', url: 'https://www.google.com/search?q=flights+to+lisbon', title: 'flights', profile: 'work', visitedAt: Date.now() - 10 },
    { id: '2', url: 'https://github.com/kudium', title: 'GitHub', profile: 'work', visitedAt: Date.now() - 20 },
    { id: '3', url: 'https://github.com/other', title: 'GitHub', profile: 'work', visitedAt: Date.now() - 30 },
  ]);
  window.electron = { ...(window.electron || {}), ipcRenderer: { ...(window.electron?.ipcRenderer || {}), sendMessage: jest.fn() } } as typeof window.electron;
  const { quickTabSource } = jest.requireActual('../utils/quickTabs');
  const { input, select } = mount(quickTabSource('default'));
  expect(await screen.findByRole('option', { name: /flights to lisbon.*Recent search/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('option', { name: /GitHub.*Frequently visited · github.com/ }));
  expect(select).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://github.com/', sessionId: expect.stringMatching(/^quick:/) }));
  fireEvent.change(input, { target: { value: 'flights' } });
  expect(screen.queryByRole('option', { name: /Recent search/ })).not.toBeInTheDocument();
});
