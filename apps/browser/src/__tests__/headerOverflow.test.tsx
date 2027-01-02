import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { AssistantPageHeader } from '../components/UI/AssistantPageHeader';
import { AssistantPanelWindowContext } from '../components/UI/AssistantPanelContext';
import { SidebarPageDockContext } from '../components/UI/SidebarPageDockContext';
import { SidebarPageLayoutContext } from '../components/UI/SidebarPageLayoutContext';
import { PanelDockButton } from '../components/UI/PanelDockButton';
import { browser } from '../browser/client';
jest.mock('../browser/client', () => ({
  browser: {
    nativeMenu: jest.fn(),
    tooltip: jest.fn().mockResolvedValue(undefined),
  },
}));
let width = 180;
let resized!: ResizeObserverCallback;
beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  width = 180;
  Object.assign(global, {
    ResizeObserver: class {
      constructor(callback: ResizeObserverCallback) {
        resized = callback;
      }
      observe() {}
      disconnect() {}
    },
  });
  jest
    .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
    .mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('assistant-page-header') ? width : 0;
    });
  jest
    .spyOn(HTMLElement.prototype, 'scrollWidth', 'get')
    .mockImplementation(function (this: HTMLElement) {
      if (!this.classList.contains('assistant-page-header')) return 0;
      return (
        100 +
        [
          ...this.querySelectorAll<HTMLElement>('button, .panel-dock-button'),
        ].filter((node) => !node.hidden).length *
          40
      );
    });
});
afterEach(() => jest.restoreAllMocks());

it('keeps primary controls visible, opens More lazily, invokes original actions and restores controls when widened', async () => {
  const action = jest.fn(),
    close = jest.fn();
  const view = render(
    <Theme>
      <AssistantPageHeader>
        <h2>Activity</h2>
        <button onClick={action}>Mark all read</button>
        <button disabled>Clear all</button>
        <PanelDockButton />
        <button data-header-essential onClick={close}>
          Close
        </button>
      </AssistantPageHeader>
    </Theme>,
  );
  const mark = screen.getByText('Mark all read'),
    more = screen.getByRole('button', { name: 'More panel options' });
  expect(screen.getByText('Close')).toBeVisible();
  expect(mark).not.toBeVisible();
  expect(browser.nativeMenu).not.toHaveBeenCalled();
  (browser.nativeMenu as jest.Mock).mockImplementation((items) =>
    Promise.resolve(
      items.find((item: { label: string }) => item.label === 'Mark all read')
        ?.id,
    ),
  );
  await act(async () => fireEvent.click(more));
  expect(action).toHaveBeenCalledTimes(1);
  expect(browser.nativeMenu).toHaveBeenCalledWith(
    expect.arrayContaining([
      expect.objectContaining({ label: 'Clear all', enabled: false }),
    ]),
  );
  width = 600;
  act(() => resized([], {} as ResizeObserver));
  await waitFor(() => expect(more).not.toBeVisible());
  expect(screen.getByText('Mark all read')).toBe(mark);
  expect(mark).toBeVisible();
  view.unmount();
});

it('routes dock choices through the existing select change handler', async () => {
  width = 150;
  render(
    <Theme>
      <AssistantPageHeader>
        <h2>Chat</h2>
        <PanelDockButton />
        <button data-header-essential>Close</button>
      </AssistantPageHeader>
    </Theme>,
  );
  (browser.nativeMenu as jest.Mock).mockImplementation((items) =>
    Promise.resolve(
      items
        .flatMap(
          (item: { submenu?: Array<{ id: string; label: string }> }) =>
            item.submenu || [],
        )
        .find((item: { label: string }) => item.label === 'Dock panels bottom')
        ?.id,
    ),
  );
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: 'More panel options' })),
  );
  expect(localStorage.getItem('kudium-panel-dock')).toBe('bottom');
});

it('ignores stale choices after a control disappears or becomes disabled', async () => {
  let choose!: (choice: string) => void;
  const action = jest.fn();
  (browser.nativeMenu as jest.Mock).mockImplementation(
    () =>
      new Promise((resolve) => {
        choose = resolve;
      }),
  );
  const page = (disabled: boolean) => (
    <Theme>
      <AssistantPageHeader>
        <h2>Chat</h2>
        <button onClick={action} disabled={disabled}>
          Create
        </button>
        <button data-header-essential>Close</button>
        <button>Secondary</button>
      </AssistantPageHeader>
    </Theme>
  );
  const view = render(page(false));
  fireEvent.click(screen.getByRole('button', { name: 'More panel options' }));
  const items = (browser.nativeMenu as jest.Mock).mock.calls[0][0];
  view.rerender(page(true));
  await act(async () =>
    choose(items.find((item: { label: string }) => item.label === 'Create').id),
  );
  expect(action).not.toHaveBeenCalled();
});

it('collapses overlapping flex controls even when scrollWidth says the header fits', () => {
  width = 600;
  jest
    .spyOn(HTMLElement.prototype, 'getClientRects')
    .mockImplementation(function (this: HTMLElement) {
      return (this.hidden
        ? []
        : [this.getBoundingClientRect()]) as unknown as DOMRectList;
    });
  jest
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      const name = this.getAttribute('aria-label') || this.textContent;
      const left =
        this.tagName === 'H2'
          ? 0
          : name === 'Close'
            ? 565
            : name === 'More panel options'
              ? 530
              : name === 'Secondary'
                ? 550
                : 0;
      const size = this.classList.contains('assistant-page-header')
        ? 600
        : this.tagName === 'H2'
          ? 80
          : 26;
      return {
        x: left,
        y: 0,
        left,
        right: left + size,
        top: 0,
        bottom: 26,
        width: size,
        height: 26,
        toJSON: () => ({}),
      };
    });
  render(
    <Theme>
      <AssistantPageHeader>
        <h2>Activity</h2>
        <button>Secondary</button>
        <button data-header-essential>Close</button>
      </AssistantPageHeader>
    </Theme>,
  );
  expect(screen.getByText('Secondary')).not.toBeVisible();
  expect(
    screen.getByRole('button', { name: 'More panel options' }),
  ).toBeVisible();
  expect(screen.getByText('Close')).toBeVisible();
});

it('keeps an explicit feature close action outside the flexible picker area and avoids a second close button', () => {
  const close = jest.fn();
  render(
    <Theme>
      <AssistantPageHeader
        closeAction={{ label: 'Close sidebar panel', onClick: close }}
      >
        <button className="group-picker-trigger" aria-haspopup="dialog">
          Choose a panel
        </button>
        <button className="group-picker-trigger" aria-haspopup="dialog">
          Auto · current group
        </button>
        <button>Undock panel</button>
      </AssistantPageHeader>
    </Theme>,
  );
  const button = screen.getByRole('button', { name: 'Close sidebar panel' });
  expect(button.closest('.assistant-page-header-controls')).not.toBeNull();
  expect(button.closest('.assistant-page-header-actions')).toBeNull();
  expect(button).toBeVisible();
  expect(screen.getAllByRole('button', { name: /^Close/ })).toHaveLength(1);
  fireEvent.click(button);
  expect(close).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Choose a panel')).toBeVisible();
  expect(screen.getByText('Auto · current group')).toBeVisible();
});

it('combines placement and layout and switches from Close to Dock back when floating', async () => {
  width = 600;
  const toggle = jest.fn(),
    close = jest.fn(),
    change = jest.fn(),
    select = jest.fn();
  const page = (floating: boolean) => (
    <Theme>
      <AssistantPanelWindowContext.Provider
        value={{ title: 'Developer', floating, toggle, close }}
      >
        <SidebarPageDockContext.Provider value={{ position: 'right', change }}>
          <SidebarPageLayoutContext.Provider
            value={{
              page: 'developer',
              move: jest.fn(),
              items: () => [
                {
                  label: 'Panel layout',
                  submenu: [
                    {
                      id: 'single',
                      label: 'Single panel',
                      type: 'checkbox',
                      checked: true,
                    },
                  ],
                },
                { id: 'balance', label: 'Balance panel widths' },
              ],
              select,
            }}
          >
            <AssistantPageHeader />
          </SidebarPageLayoutContext.Provider>
        </SidebarPageDockContext.Provider>
      </AssistantPanelWindowContext.Provider>
    </Theme>
  );
  const view = render(page(false));
  expect(screen.getAllByRole('button')).toHaveLength(2);
  expect(screen.getByRole('button', { name: 'Panel options' })).toBeVisible();
  expect(browser.nativeMenu).not.toHaveBeenCalled();
  (browser.nativeMenu as jest.Mock).mockResolvedValueOnce('single');
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: 'Panel options' })),
  );
  expect(select).toHaveBeenCalledWith('single');
  const items = (browser.nativeMenu as jest.Mock).mock.calls[0][0];
  expect(items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        label: 'Dock position',
        submenu: expect.arrayContaining([
          expect.objectContaining({ id: 'dock-right', checked: true }),
          expect.objectContaining({ id: 'dock-left', checked: false }),
          expect.objectContaining({ id: 'dock-top', checked: false }),
          expect.objectContaining({ id: 'dock-bottom', checked: false }),
        ]),
      }),
      expect.objectContaining({ label: 'Open in window' }),
      expect.objectContaining({ label: 'Panel layout' }),
      expect.objectContaining({ label: 'Balance panel widths' }),
    ]),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Close Developer' }));
  expect(close).toHaveBeenCalledTimes(1);
  view.rerender(page(true));
  expect(
    screen
      .getByRole('button', { name: 'Panel options' })
      .closest('.assistant-page-header'),
  ).toHaveAttribute('data-floating-titlebar', 'true');
  expect(screen.queryByRole('button', { name: 'Close Developer' })).toBeNull();
  (browser.nativeMenu as jest.Mock).mockResolvedValueOnce('dock-bottom');
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: 'Panel options' })),
  );
  expect(change).toHaveBeenCalledWith('bottom');
  expect(toggle).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Dock panel back' }));
  expect(toggle).toHaveBeenCalledTimes(2);
  expect(toggle).toHaveBeenLastCalledWith();
  expect(close).toHaveBeenCalledTimes(1);
});
