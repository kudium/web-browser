import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  renderHook,
} from '@testing-library/react';
import { useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { browser } from '../browser/client';
import { SidebarPageColumns } from '../components/UI/SidebarPageColumns';
import { AssistantPageHeader } from '../components/UI/AssistantPageHeader';
import {
  nativeSidebarPage,
  useSidebarPages,
  type SidebarPage,
} from '../utils/hooks/useSidebarPages';
import { useSidebarPageDocks } from '../utils/hooks/useSidebarPageDocks';
import { useSidebarPageWidths } from '../utils/hooks/useSidebarPageWidths';
jest.mock('../browser/client', () => ({ browser: { nativeMenu: jest.fn() } }));
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  jest.clearAllMocks();
  Object.assign(global, {
    innerWidth: 1400,
    innerHeight: 1000,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  });
});
function pointer(element: Element, type: string, x = 0, y = 0) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    screenX: x + 100,
    screenY: y + 50,
  });
  Object.defineProperties(event, {
    pointerId: { value: 1 },
    isPrimary: { value: true },
  });
  fireEvent(element, event);
}
function beginDrag(element: Element, distance = 20) {
  Object.assign(element, {
    setPointerCapture: jest.fn(),
    hasPointerCapture: () => true,
    releasePointerCapture: jest.fn(),
  });
  pointer(element, 'pointerdown', 450, 400);
  pointer(element, 'pointermove', 450 + distance, 400);
}
/** Lay the docks out around a website and drop at a point, as a pointer would. */
function dropAt(element: Element, point: { clientX: number; clientY: number }) {
  const box = (left: number, top: number, right: number, bottom: number) =>
    ({
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
    }) as DOMRect;
  jest
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function measure(this: HTMLElement) {
      const dock = this.closest<HTMLElement>('[data-testid$="-dock"]')?.dataset
        .testid;
      if (this.classList.contains('sidebar-panel-drop-host'))
        return box(0, 0, 1400, 1000);
      if (!this.matches('.sidebar-page-column')) return box(400, 300, 800, 700);
      const row = this.closest(
        '[data-testid$="-dock"], .sidebar-page-columns',
      )!;
      const peers = [
        ...row.querySelectorAll('.sidebar-page-column:not([hidden])'),
      ];
      const start = peers.indexOf(this) * 200;
      if (dock === 'left-dock') return box(start, 0, start + 192, 1000);
      if (dock === 'top-dock') return box(400 + start, 0, 592 + start, 292);
      if (dock === 'bottom-dock')
        return box(400 + start, 708, 592 + start, 1000);
      return box(808 + start, 0, 1000 + start, 1000);
    });
  pointer(element, 'pointerup', point.clientX, point.clientY);
  jest.mocked(HTMLElement.prototype.getBoundingClientRect).mockRestore();
}
const edge = {
  left: { clientX: 410, clientY: 500 },
  right: { clientX: 790, clientY: 500 },
  top: { clientX: 600, clientY: 310 },
  bottom: { clientX: 600, clientY: 690 },
};

it('reorders from the header by keyboard or drag without losing drafts and builds layout menus only on click', async () => {
  const balance = jest.fn(),
    reset = jest.fn();
  function Host({ panel }: { panel: SidebarPage }) {
    return (
      <>
        <AssistantPageHeader />
        <input aria-label={panel} />
      </>
    );
  }
  function Fixture() {
    const sidebar = useSidebarPages(false, 'assistant');
    return (
      <Theme>
        <button
          onClick={() => {
            sidebar.openPage('developer');
            sidebar.openPage('email');
          }}
        >
          Open
        </button>
        <SidebarPageColumns
          pages={sidebar.pages}
          onReorder={sidebar.reorder}
          onBalance={balance}
          onReset={reset}
        >
          <Host panel="developer" />
          <Host panel="email" />
        </SidebarPageColumns>
      </Theme>
    );
  }
  const view = render(<Fixture />);
  fireEvent.click(screen.getByText('Open'));
  const draft = screen.getByLabelText('developer');
  fireEvent.change(draft, { target: { value: 'Keep this' } });
  const order = () =>
    [
      ...view.container.querySelectorAll<HTMLElement>(
        '.sidebar-page-column:not([hidden])',
      ),
    ].map((node) => node.dataset.sidebarPage);
  expect(browser.nativeMenu).not.toHaveBeenCalled();
  fireEvent.keyDown(
    screen.getAllByRole('button', { name: 'Panel options' })[1],
    { altKey: true, key: 'ArrowLeft' },
  );
  expect(order()).toEqual(['email', 'developer']);
  const target = view.container.querySelector(
    '[data-sidebar-page="email"] .sidebar-page-retained-content',
  )!;
  beginDrag(
    draft
      .closest('[data-sidebar-page]')!
      .querySelector('.assistant-page-header')!,
  );
  dropAt(target, { clientX: 820, clientY: 500 });
  expect(order()).toEqual(['developer', 'email']);
  expect(screen.getByLabelText('developer')).toBe(draft);
  expect(draft).toHaveValue('Keep this');
  (browser.nativeMenu as jest.Mock)
    .mockResolvedValueOnce('balance')
    .mockResolvedValueOnce('reset');
  await act(async () =>
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Panel options' })[0],
    ),
  );
  expect(balance).toHaveBeenCalledWith('right');
  await act(async () =>
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Panel options' })[0],
    ),
  );
  expect(reset).toHaveBeenCalledTimes(1);
});
it('keeps page-owned hooks in one stable area while extensions retain independent columns', () => {
  expect(
    nativeSidebarPage({
      id: 'hook-a',
      kind: 'hook',
      sourceId: 'a',
      key: 'hook:a',
    }),
  ).toBe('panels');
  expect(
    nativeSidebarPage({
      id: 'hook-b',
      kind: 'hook',
      sourceId: 'b',
      key: 'hook:b',
    }),
  ).toBe('panels');
  expect(
    nativeSidebarPage({ id: 'extension', kind: 'extension', key: 'extension' }),
  ).not.toBe('panels');
});

it('restores native page IDs, independent widths and docks in a new session and resets their preferences', () => {
  const page = nativeSidebarPage({
    id: 'extension:temporary',
    key: 'extension:profile-a:temporary',
  });
  const first = renderHook(() => ({
    pages: useSidebarPages(false, 'assistant'),
    widths: useSidebarPageWidths(),
    docks: useSidebarPageDocks('right'),
  }));
  act(() => {
    first.result.current.pages.openPage(page);
    first.result.current.widths.changeWidths({ [page]: 540 });
    first.result.current.docks.changeDock(page, 'bottom');
  });
  first.unmount();
  sessionStorage.clear();
  const restored = renderHook(() => ({
    pages: useSidebarPages(false, 'assistant'),
    widths: useSidebarPageWidths(),
    docks: useSidebarPageDocks('right'),
  }));
  expect(restored.result.current.pages.pages).toEqual([page]);
  expect(restored.result.current.widths.widths[page]).toBe(540);
  expect(restored.result.current.docks.position(page)).toBe('bottom');
  act(() => {
    restored.result.current.widths.resetWidths();
    restored.result.current.docks.resetDocks();
  });
  expect(restored.result.current.widths.widths).toEqual({});
  expect(restored.result.current.docks.position(page)).toBe('right');
});

it('drags the header between docks without remounting, protects controls and cancels stale drops', () => {
  const dragging = jest.fn();
  function Host({ panel }: { panel: SidebarPage }) {
    return (
      <>
        <AssistantPageHeader>
          <button aria-haspopup="dialog">Choose {panel} group</button>
        </AssistantPageHeader>
        <input aria-label={`${panel} content`} defaultValue="Draft" />
      </>
    );
  }
  function Fixture() {
    const sidebar = useSidebarPages(true, 'developer');
    const dock = useSidebarPageDocks('right');
    const [bottom, setBottom] = useState<HTMLDivElement | null>(null);
    const [left, setLeft] = useState<HTMLDivElement | null>(null),
      [top, setTop] = useState<HTMLDivElement | null>(null);
    return (
      <Theme>
        <button onClick={() => sidebar.openPage('email')}>Open Email</button>
        <button onClick={() => sidebar.closePage('developer')}>
          Hide Developer
        </button>
        <div className="browser-body">
          <aside data-testid="right-dock">
            <SidebarPageColumns
              pages={sidebar.visiblePages}
              onReorder={sidebar.reorder}
              pageDocks={dock.docks}
              onPageDockChange={dock.changeDock}
              onDraggingChange={dragging}
              bottomTarget={bottom}
              leftTarget={left}
              topTarget={top}
            >
              <Host panel="developer" />
              <Host panel="email" />
            </SidebarPageColumns>
          </aside>
          <aside data-testid="left-dock">
            <div ref={setLeft} />
          </aside>
          <aside data-testid="top-dock">
            <div ref={setTop} />
          </aside>
          <aside data-testid="bottom-dock">
            <div ref={setBottom} />
          </aside>
        </div>
      </Theme>
    );
  }
  const view = render(<Fixture />);
  fireEvent.click(screen.getByText('Open Email'));
  const draft = screen.getByLabelText('developer content');
  fireEvent.change(draft, { target: { value: 'Keep work' } });
  const header = () =>
    draft
      .closest('[data-sidebar-page]')!
      .querySelector('.assistant-page-header')!;
  const body = () => view.container.querySelector('.browser-body')!;
  expect(header()).toHaveAttribute('data-panel-draggable', 'true');
  beginDrag(header());
  expect(
    view.container.querySelector('.sidebar-panel-drop-overlay'),
  ).toBeInTheDocument();
  pointer(header(), 'pointercancel');
  dragging.mockClear();
  beginDrag(screen.getByText('Choose developer group'));
  expect(dragging).not.toHaveBeenCalled();
  beginDrag(header());
  expect(dragging).toHaveBeenLastCalledWith(true);
  dropAt(body(), edge.bottom);
  expect(screen.getByTestId('bottom-dock')).toContainElement(draft);
  expect(screen.getByTestId('right-dock')).toContainElement(
    screen.getByLabelText('email content'),
  );
  expect(draft).toHaveValue('Keep work');
  expect(screen.getByLabelText('developer content')).toBe(draft);
  expect(dragging).toHaveBeenLastCalledWith(false);
  expect(
    view.container.querySelector('.sidebar-panel-drop-overlay'),
  ).toBeNull();
  beginDrag(header());
  dropAt(body(), edge.right);
  expect(screen.getByTestId('right-dock')).toContainElement(draft);
  beginDrag(header());
  dropAt(body(), edge.bottom);
  for (const dock of ['left', 'top', 'bottom'] as const) {
    beginDrag(header());
    dropAt(body(), edge[dock]);
    expect(screen.getByTestId(`${dock}-dock`)).toContainElement(draft);
    expect(screen.getByLabelText('developer content')).toBe(draft);
    expect(draft).toHaveValue('Keep work');
  }
  const emailDraft = screen.getByLabelText('email content');
  beginDrag(
    emailDraft
      .closest('[data-sidebar-page]')!
      .querySelector('.assistant-page-header')!,
  );
  dropAt(draft, { clientX: 420, clientY: 900 });
  expect(screen.getByTestId('bottom-dock')).toContainElement(emailDraft);
  expect(
    [
      ...screen
        .getByTestId('bottom-dock')
        .querySelectorAll<HTMLElement>('[data-sidebar-page]'),
    ].map((column) => column.dataset.sidebarPage),
  ).toEqual(['email', 'developer']);
  expect(screen.getByLabelText('email content')).toBe(emailDraft);
  // The far half of a panel places the dragged one after it.
  beginDrag(
    emailDraft
      .closest('[data-sidebar-page]')!
      .querySelector('.assistant-page-header')!,
  );
  dropAt(draft, { clientX: 780, clientY: 900 });
  expect(
    [
      ...screen
        .getByTestId('bottom-dock')
        .querySelectorAll<HTMLElement>('[data-sidebar-page]'),
    ].map((column) => column.dataset.sidebarPage),
  ).toEqual(['developer', 'email']);
  // Changing side keeps the dropped order even when the saved order is unchanged.
  beginDrag(header());
  dropAt(body(), edge.right);
  beginDrag(header());
  dropAt(emailDraft, { clientX: 420, clientY: 900 });
  expect(
    [
      ...screen
        .getByTestId('bottom-dock')
        .querySelectorAll<HTMLElement>('[data-sidebar-page]'),
    ].map((column) => column.dataset.sidebarPage),
  ).toEqual(['developer', 'email']);
  expect(screen.getByLabelText('developer content')).toBe(draft);
  beginDrag(header());
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(
    view.container.querySelector('.sidebar-panel-drop-overlay'),
  ).toBeNull();
  beginDrag(header());
  fireEvent.click(screen.getByText('Hide Developer'));
  expect(dragging).toHaveBeenLastCalledWith(false);
  expect(
    view.container.querySelector('.sidebar-panel-drop-overlay'),
  ).toBeNull();
  expect(screen.getByLabelText('email content')).toBeInTheDocument();
});

it('floats on center and outside drops only after a deliberate drag, and honours disabled window actions', () => {
  const float = jest.fn(),
    dragging = jest.fn(),
    dock = jest.fn();
  function Host({ disabled }: { panel: SidebarPage; disabled: boolean }) {
    return (
      <AssistantPageHeader
        windowAction={{ floating: false, disabled, onToggle: float }}
      />
    );
  }
  const fixture = (disabled = false) => (
    <Theme>
      <div className="browser-body">
        <div className="browser-viewport" />
        <SidebarPageColumns
          pages={['developer']}
          onPageDockChange={dock}
          onDraggingChange={dragging}
        >
          <Host panel="developer" disabled={disabled} />
        </SidebarPageColumns>
      </div>
    </Theme>
  );
  const view = render(fixture());
  const header = view.container.querySelector('.assistant-page-header')!;
  const center = { clientX: 600, clientY: 500 };
  const outside = { clientX: -200, clientY: 400 };
  beginDrag(header, 3);
  dropAt(header, center);
  expect(dragging).not.toHaveBeenCalled();
  for (const type of [
    'pointercancel',
    'lostpointercapture',
    'blur',
    'Escape',
  ]) {
    beginDrag(header);
    if (type === 'Escape') fireEvent.keyDown(document, { key: type });
    else if (type === 'blur') fireEvent(window, new Event(type));
    else pointer(header, type);
    dropAt(header, outside);
    expect(dragging).toHaveBeenLastCalledWith(false);
  }
  expect(float).not.toHaveBeenCalled();
  beginDrag(header);
  dropAt(header, edge.bottom);
  expect(dock).toHaveBeenCalledWith('developer', 'bottom');
  beginDrag(header);
  dropAt(header, center);
  beginDrag(header);
  dropAt(header, outside);
  expect(float.mock.calls).toEqual([
    [{ x: 700, y: 550 }],
    [{ x: -100, y: 450 }],
  ]);
  beginDrag(header);
  view.rerender(fixture(true));
  dropAt(header, outside);
  beginDrag(header);
  dropAt(header, outside);
  expect(float).toHaveBeenCalledTimes(2);
});
