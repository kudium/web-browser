import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { StorageSettings } from '../components/View/Settings/StorageSettings';
import { browser } from '../browser/client';
import type { StorageReport } from '../browser/siteStorage';
jest.mock('../browser/client', () => ({
  browser: { preferenceAction: jest.fn(), nativeMenu: jest.fn() },
}));
jest.mock('../utils/AppManager', () => ({ AppManager: { getAll: () => [] } }));
const action = browser.preferenceAction as jest.Mock;
const report: StorageReport = {
  kind: 'storage-report',
  notices: [],
  profiles: [
    {
      id: 'shared',
      name: 'Shared login',
      groups: ['Atlas', 'Roadmap'],
      reviewId: 'review',
      diskBytes: 4096,
      cacheBytes: 1024,
      partial: false,
      sites: [
        {
          origin: 'https://small.example',
          usageBytes: 10,
          cookies: 1,
          breakdown: [],
        },
        {
          origin: 'https://large.example',
          usageBytes: 2048,
          cookies: 2,
          breakdown: [{ label: 'IndexedDB', bytes: 2048 }],
        },
      ],
    },
  ],
};
const view = () => (
  <Theme>
    <StorageSettings
      profiles={[
        {
          id: 'shared',
          name: 'Shared login',
          extensions: 0,
          groups: ['Atlas', 'Roadmap'],
        },
      ]}
    />
  </Theme>
);
beforeEach(() => {
  jest.clearAllMocks();
  action.mockImplementation(async (name, _id, input) =>
    name === 'storage-list'
      ? report
      : name === 'storage-site'
        ? {
            kind: 'storage-site',
            site: {
              ...report.profiles[0].sites.find(
                (site) => site.origin === input.origin,
              ),
              detailsLoaded: true,
            },
          }
        : { kind: 'storage-cleared', cleared: true },
  );
});
it('shows largest websites first, filters locally and exposes shared-group breakdowns', async () => {
  const rendered = render(view());
  expect(screen.getByText('Measuring storage…')).toBeInTheDocument();
  await screen.findByText('large.example');
  const names = [
    ...rendered.container.querySelectorAll('.storage-website-copy strong'),
  ].map((element) => element.textContent);
  expect(names).toEqual(['large.example', 'small.example']);
  expect(screen.getAllByText('Shared by: Atlas, Roadmap')).toHaveLength(2);
  fireEvent.change(
    screen.getByRole('textbox', { name: 'Search stored websites' }),
    { target: { value: 'large' } },
  );
  expect(screen.queryByText('small.example')).toBeNull();
  expect(
    action.mock.calls.filter(([name]) => name === 'storage-list'),
  ).toHaveLength(1);
});
it('builds clear menus on demand and uses the reviewed profile and origin', async () => {
  render(view());
  await screen.findByText('large.example');
  expect(browser.nativeMenu).not.toHaveBeenCalled();
  (browser.nativeMenu as jest.Mock).mockResolvedValue('0');
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Storage actions for https://large.example',
    }),
  );
  await waitFor(() =>
    expect(action).toHaveBeenCalledWith('storage-clear', 'shared', {
      kind: 'cache',
      reviewId: 'review',
      origin: 'https://large.example',
    }),
  );
  await waitFor(() =>
    expect(action).toHaveBeenCalledWith('storage-list', 'shared', {
      refresh: true,
    }),
  );
  expect(
    screen.getByText('Cached files cleared for large.example.'),
  ).toBeInTheDocument();
});
it.each([0, 4096])(
  'automatically measures a zero summary before displaying %i bytes',
  async (usageBytes) => {
    const zeroSite = {
      origin: 'https://local.example',
      usageBytes: 0,
      cookies: 1,
      breakdown: [],
    };
    const zeroReport = {
      ...report,
      profiles: [
        {
          ...report.profiles[0],
          diskBytes: 13 * 1024 * 1024,
          cacheBytes: 10 * 1024 * 1024,
          sites: [zeroSite],
        },
      ],
    };
    let finish!: (result: any) => void;
    action.mockImplementation(async (name) =>
      name === 'storage-list'
        ? zeroReport
        : new Promise((resolve) => {
            finish = resolve;
          }),
    );
    const rendered = render(view());
    await screen.findByText('local.example');
    expect(screen.getAllByText('13 MB')).toHaveLength(2);
    expect(screen.getByText('10 MB')).toBeInTheDocument();
    expect(screen.getByText('Total on disk')).toBeInTheDocument();
    expect(screen.getByText('Included cache')).toBeInTheDocument();
    expect(
      screen.getByText('Website data (excludes HTTP cache)'),
    ).toBeInTheDocument();
    expect(screen.getByText('Measuring website data…')).toBeInTheDocument();
    expect(screen.queryByText('0 B')).toBeNull();
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith('storage-site', 'shared', {
        reviewId: 'review',
        origin: zeroSite.origin,
      }),
    );
    expect(
      rendered.container.querySelector('.storage-website-row details'),
    ).not.toHaveAttribute('open');
    expect(screen.queryByText('0 B')).toBeNull();
    finish({
      kind: 'storage-site',
      site: { ...zeroSite, usageBytes, detailsLoaded: true },
    });
    await screen.findByText(usageBytes ? '4.0 KB' : '0 B');
    expect(screen.queryByText('Measuring website data…')).toBeNull();
  },
);
it('keeps the list during refresh and ignores a response after leaving the page', async () => {
  const rendered = render(view());
  await screen.findByText('large.example');
  let finish!: (report: StorageReport) => void;
  action.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Refresh storage usage' }),
  );
  expect(screen.getByText('large.example')).toBeInTheDocument();
  expect(screen.getByText('Measuring storage…')).toBeInTheDocument();
  rendered.unmount();
  await act(async () => finish({ ...report, profiles: [] }));
  expect(
    action.mock.calls.filter(([name]) => name === 'storage-list'),
  ).toHaveLength(2);
});
it('bounds automatic measurements across refreshes and stops scheduling after leaving', async () => {
  const sites = Array.from({ length: 250 }, (_, index) => ({
    origin: `https://auto-${index}.example`,
    usageBytes: 0,
    cookies: 0,
    breakdown: [],
  }));
  let review = 'review';
  const pending: { input: any; finish: (value: any) => void }[] = [];
  action.mockImplementation((name, _id, input) => {
    if (name === 'storage-list')
      return Promise.resolve({
        ...report,
        profiles: [{ ...report.profiles[0], reviewId: review, sites }],
      });
    return new Promise((finish) => pending.push({ input, finish }));
  });
  const rendered = render(view());
  await waitFor(() => expect(pending).toHaveLength(2));
  expect(
    rendered.container.querySelectorAll('.storage-website-row'),
  ).toHaveLength(100);
  expect(screen.getByText('0/250')).toBeInTheDocument();
  review = 'new-review';
  fireEvent.click(
    screen.getByRole('button', { name: 'Refresh storage usage' }),
  );
  await waitFor(() =>
    expect(
      action.mock.calls.filter(([name]) => name === 'storage-list'),
    ).toHaveLength(2),
  );
  expect(pending).toHaveLength(2);
  await act(async () =>
    pending[0].finish({
      kind: 'storage-site',
      site: { ...sites[0], usageBytes: 99999, detailsLoaded: true },
    }),
  );
  await waitFor(() => expect(pending).toHaveLength(3));
  expect(pending[2].input.reviewId).toBe('new-review');
  expect(screen.queryByText('98 KB')).toBeNull();
  rendered.unmount();
  await act(async () => {
    pending[1].finish({
      kind: 'storage-site',
      site: { ...sites[1], detailsLoaded: true },
    });
    pending[2].finish({
      kind: 'storage-site',
      site: { ...sites[0], detailsLoaded: true },
    });
  });
  expect(pending).toHaveLength(3);
});
it('shows completed profiles immediately while limiting concurrent reads to two', async () => {
  const pending = new Map<string, (value: StorageReport) => void>();
  action.mockImplementation(
    (_name, id) => new Promise((resolve) => pending.set(id, resolve)),
  );
  render(
    <Theme>
      <StorageSettings
        profiles={['a', 'b', 'c'].map((id) => ({
          id,
          name: id,
          extensions: 0,
        }))}
      />
    </Theme>,
  );
  expect(action).toHaveBeenCalledTimes(2);
  await act(async () =>
    pending.get('a')!({
      ...report,
      profiles: [{ ...report.profiles[0], id: 'a' }],
    }),
  );
  expect(screen.getByText('large.example')).toBeInTheDocument();
  expect(screen.getByText('Measuring storage…')).toBeInTheDocument();
  expect(screen.getByText('1/3')).toBeInTheDocument();
  expect(action).toHaveBeenCalledTimes(3);
  await act(async () => {
    pending.get('b')!({ ...report, profiles: [] });
    pending.get('c')!({ ...report, profiles: [] });
  });
  await waitFor(() =>
    expect(screen.queryByText('Measuring storage…')).toBeNull(),
  );
});
it('renders 100 websites initially, searches the full list and measures sizes automatically', async () => {
  const bulk = {
    ...report,
    profiles: [
      {
        ...report.profiles[0],
        sites: Array.from({ length: 250 }, (_, index) => ({
          origin: `https://site-${index}.example`,
          usageBytes: 250 - index,
          cookies: 0,
          breakdown: [],
        })),
      },
    ],
  };
  action.mockImplementation(async (name, _id, input) =>
    name === 'storage-list'
      ? bulk
      : {
          kind: 'storage-site',
          site: {
            ...bulk.profiles[0].sites.find(
              (site) => site.origin === input.origin,
            ),
            detailsLoaded: true,
          },
        },
  );
  const rendered = render(view());
  await screen.findByText('site-0.example');
  expect(
    rendered.container.querySelectorAll('.storage-website-row'),
  ).toHaveLength(100);
  expect(
    action.mock.calls.filter(([name]) => name === 'storage-list'),
  ).toHaveLength(1);
  fireEvent.click(
    rendered.container.querySelector('.storage-website-row summary')!,
  );
  await waitFor(() =>
    expect(action).toHaveBeenCalledWith('storage-site', 'shared', {
      reviewId: 'review',
      origin: 'https://site-0.example',
    }),
  );
  fireEvent.change(
    screen.getByRole('textbox', { name: 'Search stored websites' }),
    { target: { value: 'site-249.example' } },
  );
  expect(screen.getByText('site-249.example')).toBeInTheDocument();
  expect(
    rendered.container.querySelectorAll('.storage-website-row'),
  ).toHaveLength(1);
});
