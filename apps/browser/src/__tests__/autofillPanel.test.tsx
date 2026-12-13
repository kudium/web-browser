import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { AutofillPanel } from '../components/UI/AutofillPanel';
const tabs = [
  {
    id: 'tab',
    name: 'Example',
    url: 'https://example.com/login',
    sessionId: 'one',
    icon: '',
  },
] as any;
const state = {
  status: {
    initialized: true,
    enabled: true,
    autofill: true,
    locked: true,
    items: [
      {
        id: 'account',
        title: 'Example account',
        username: 'demo@example.com',
        origin: 'https://example.com',
        kind: 'login',
        fieldCount: 0,
        fieldNames: ['email', 'password'],
      },
      {
        id: 'other',
        title: 'Other site',
        username: 'other@example.com',
        origin: 'https://other.com',
        kind: 'login',
        fieldCount: 0,
      },
      {
        id: 'note',
        title: 'Private note',
        username: '',
        origin: '',
        kind: 'note',
        fieldCount: 0,
      },
    ],
  },
  target: {
    pageId: 23,
    tabId: 'tab',
    url: 'https://example.com/login',
    scope: 'group:one',
  },
};
let api: jest.Mock;
let changed: () => void;
beforeEach(() => {
  Object.assign(global, {
    ResizeObserver: jest.fn(() => ({
      observe: jest.fn(),
      disconnect: jest.fn(),
      unobserve: jest.fn(),
    })),
  });
  api = jest.fn(async (request) =>
    request.action === 'autofillPanel' ? state : { filled: 2 },
  );
  Object.assign(window, {
    electron: {
      passwordManager: api,
      onPasswordManagerChanged: (listener: any) => {
        changed = listener;
        return () => {};
      },
      onPasswordManagerLock: () => () => {},
      browser: {
        preferences: jest.fn(async () => ({})),
        tooltip: jest.fn(async () => {}),
      },
    },
  });
});
const panel = (props: any = {}) => (
  <Theme>
    <AutofillPanel
      tabs={tabs}
      currentTabId="tab"
      currentURL="https://example.com/login"
      {...props}
    />
  </Theme>
);
it('browses metadata, searches and prioritizes matching items and permits explicit reuse on another site', async () => {
  render(panel());
  await screen.findByText('Example account');
  expect(screen.getByTitle('Email · Password')).toBeVisible();
  expect(screen.queryByText(/saved fields/)).toBeNull();
  expect(api).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Private note')).toBeNull();
  expect(screen.queryByText('Other site')).toBeNull();
  const savedItems = screen.getByRole('button', { name: /Saved items/ });
  expect(savedItems).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(savedItems);
  expect(savedItems).toHaveAttribute('aria-expanded', 'true');
  expect(
    screen.getByRole('button', { name: /Other site other@example.com/ }),
  ).toBeEnabled();
  fireEvent.click(
    screen.getAllByRole('button', { name: /Fill Example account/ })[0],
  );
  await waitFor(() => expect(screen.getAllByRole('button', {name:/Fill Example account/})[0]).toBeEnabled());
  expect(screen.queryByText('Filled 2 fields.')).toBeNull();
  expect(api).toHaveBeenCalledWith(
    expect.objectContaining({
      action: 'fill',
      pageId: 23,
      tabId: 'tab',
      expectedURL: 'https://example.com/login',
      id: 'account',
    }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: /Other site other@example.com/ }),
  );
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'fill',
        id: 'other',
        reuse: true,
        scope: 'group:one',
      }),
    ),
  );
  fireEvent.change(screen.getByRole('textbox', { name: 'Search Autofill' }), {
    target: { value: 'Other' },
  });
  expect(screen.queryByText('Example account')).toBeNull();
  expect(screen.getByText('Other site')).toBeInTheDocument();
});
it('ignores stale loads and retains search while hidden', async () => {
  let finish: any;
  api.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const view = render(panel());
  view.rerender(panel({ currentTabId: 'new', currentURL: 'https://new.com/' }));
  await screen.findByText('Example account');
  await act(async () =>
    finish({
      ...state,
      status: {
        ...state.status,
        items: [{ ...state.status.items[0], title: 'Stale' }],
      },
    }),
  );
  expect(screen.queryByText('Stale')).toBeNull();
  fireEvent.change(screen.getByRole('textbox', { name: 'Search Autofill' }), {
    target: { value: 'Example' },
  });
  view.rerender(panel({ active: false }));
  const calls = api.mock.calls.length;
  await act(async () => {
    changed();
  });
  expect(api.mock.calls.length).toBe(calls);
  view.rerender(panel());
  await waitFor(() =>
    expect(
      screen.getByRole('textbox', { name: 'Search Autofill' }),
    ).toHaveValue('Example'),
  );
});
it('shows disabled and failed load states with a retry', async () => {
  api.mockRejectedValueOnce(new Error('Could not load saved data.'));
  render(panel());
  await screen.findByRole('alert');
  api.mockResolvedValueOnce({
    ...state,
    status: { ...state.status, autofill: false },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText('Autofill is turned off');
});

it('prioritizes URL matches over generic profiles, then current-group matches', async () => {
  api.mockResolvedValue({
    ...state,
    status: {
      ...state.status,
      items: [
        {
          ...state.status.items[0],
          id: 'profile',
          title: 'Personal Profile',
          origin: '',
          kind: 'profile',
        },
        {
          ...state.status.items[0],
          id: 'group-profile',
          title: 'Group Profile',
          origin: '',
          scope: 'group:three',
          kind: 'profile',
        },
        {
          ...state.status.items[0],
          id: 'foreign',
          title: 'Another group',
          scope: 'group:two',
        },
        {
          ...state.status.items[0],
          id: 'local',
          title: 'Current group',
          scope: 'group:one',
        },
      ],
    },
  });
  const view = render(panel());
  await screen.findByText('Current group');
  const rows = view.container.querySelectorAll('.autofill-record-primary');
  expect(rows[0]).toHaveTextContent('Current group');
  expect(rows[1]).toHaveTextContent('Another group');
  expect(rows[2]).toHaveTextContent('Personal Profile');
  expect(rows[3]).toHaveTextContent('Group Profile');
  fireEvent.click(rows[1]);
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'fill',
        id: 'foreign',
        sourceScope: 'group:two',
        scope: 'group:one',
        reuse: false,
      }),
    ),
  );
});

it('groups identical accounts by source name and canonical AI slug, and searches those identities', async () => {
  const sourceTabs = [
    { ...tabs[0], sessionName: 'Delivery', sessionSlug: 'delivery' },
    {
      ...tabs[0],
      id: 'sales-tab',
      sessionId: 'two',
      sessionName: 'Sales',
      sessionSlug: 'sales',
    },
  ];
  api.mockResolvedValue({
    ...state,
    status: {
      ...state.status,
      items: [
        { ...state.status.items[0], id: 'delivery-one', scope: 'group:one' },
        { ...state.status.items[0], id: 'delivery-two', scope: 'group:one' },
        { ...state.status.items[0], id: 'sales', scope: 'group:two' },
        { ...state.status.items[0], id: 'browser' },
      ],
    },
  });
  const view = render(panel({ tabs: sourceTabs }));
  const delivery = await screen.findByRole('region', {
    name: 'Suggestions for this page: Delivery @delivery',
  });
  const sales = screen.getByRole('region', {
    name: 'Suggestions for this page: Sales @sales',
  });
  expect(within(delivery).getAllByText('Example account')).toHaveLength(2);
  expect(within(sales).getAllByText('Example account')).toHaveLength(1);
  expect(
    screen.getByRole('region', {
      name: 'Suggestions for this page: Browser data',
    }),
  ).toBeVisible();
  expect(
    view.container.querySelectorAll('.autofill-source-heading'),
  ).toHaveLength(3);
  expect(screen.queryByText('Group data')).toBeNull();
  fireEvent.change(screen.getByRole('textbox', { name: 'Search Autofill' }), {
    target: { value: '@sales' },
  });
  expect(
    screen.queryByRole('region', {
      name: 'Suggestions for this page: Delivery @delivery',
    }),
  ).toBeNull();
  expect(
    screen.getByRole('region', {
      name: 'Suggestions for this page: Sales @sales',
    }),
  ).toBeVisible();
});

 test('Add new opens the shared editor with the current group and no fill request', async () => {
  render(panel());
  await screen.findByText('Example account');
  fireEvent.click(screen.getByRole('button', { name: 'Add new' }));
  expect(window.electron.browser.preferences).toHaveBeenCalledWith('open', {
    section: 'passwords', personalDataScope: 'group:one', personalDataAction: 'add',
  });
  expect(api.mock.calls.some(([request]) => request.action === 'fill')).toBe(false);
});

it('shows identical cross-group data once and fills the current group copy', async () => {
  const same = 'a'.repeat(64);
  api.mockResolvedValue({ ...state, status: { ...state.status, items: [
    { ...state.status.items[0], id: 'foreign', title: 'Foreign duplicate', scope: 'group:two', dedupeKey: same },
    { ...state.status.items[0], id: 'browser', title: 'Browser duplicate', dedupeKey: same },
    { ...state.status.items[0], id: 'local', title: 'Current account', scope: 'group:one', dedupeKey: same },
    { ...state.status.items[0], id: 'different', title: 'Different password', scope: 'group:two', dedupeKey: 'b'.repeat(64) },
  ] } });
  const view = render(panel());
  await screen.findByText('Current account');
  expect(screen.queryByText('Foreign duplicate')).not.toBeInTheDocument();
  expect(screen.queryByText('Browser duplicate')).not.toBeInTheDocument();
  expect(screen.getByText('Different password')).toBeInTheDocument();
  expect(view.container.querySelectorAll('.autofill-record-primary')).toHaveLength(2);
  fireEvent.click(screen.getByText('Current account'));
  await waitFor(() => expect(api).toHaveBeenCalledWith(expect.objectContaining({
    action: 'fill', id: 'local', sourceScope: 'group:one',
  })));
});
