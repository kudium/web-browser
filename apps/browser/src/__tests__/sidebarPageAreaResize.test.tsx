import '@testing-library/jest-dom';
import { useRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { SidebarResizeHandle } from '../components/UI/SidebarResizeHandle';
import { SidebarPageAreaResizeHandle } from '../components/UI/SidebarPageAreaResizeHandle';
import { SidebarPageColumns } from '../components/UI/SidebarPageColumns';
import {
  useSidebarPageWidths,
  fittedSidebarPageWidth,
} from '../utils/hooks/useSidebarPageWidths';

beforeEach(() => {
  localStorage.clear();
  jest.useFakeTimers();
  Object.assign(global, {
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  });
  Object.defineProperty(window, 'PointerEvent', {
    configurable: true,
    value: MouseEvent,
  });
  HTMLElement.prototype.setPointerCapture = jest.fn();
});
afterEach(() => jest.useRealTimers());

it('clears outer drag overrides so later divider resizing and preference resets take effect', () => {
  function Host({ panel }: { panel: 'developer' | 'email' }) {
    return <input aria-label={panel} />;
  }
  function Fixture() {
    const target = useRef<HTMLDivElement>(null),
      state = useSidebarPageWidths();
    const width = state.widths.developer ?? 368,
      total = width + (state.widths.email ?? 368) + 8;
    return (
      <div
        ref={target}
        data-testid="workspace"
        style={{ '--right-panels-width': `${total}px` } as React.CSSProperties}
      >
        <button onClick={state.resetWidths}>Reset</button>
        <SidebarPageAreaResizeHandle
          page="developer"
          width={width}
          totalWidth={total}
          maxAreaWidth={1000}
          target={target}
          onChange={(next) => state.changeWidths({ developer: next })}
          onResizingChange={() => {}}
        />
        <SidebarPageColumns
          pages={['developer', 'email']}
          widths={state.widths}
          onWidthsChange={state.changeWidths}
        >
          <Host panel="developer" />
          <Host panel="email" />
        </SidebarPageColumns>
      </div>
    );
  }
  const view = render(<Fixture />),
    workspace = screen.getByTestId('workspace');
  const edge = screen.getByRole('separator', { name: 'Resize panel' });
  fireEvent.pointerDown(edge, { button: 0, clientX: 600 });
  fireEvent.pointerMove(window, { clientX: 500 });
  act(() => jest.advanceTimersByTime(20));
  expect(
    workspace.style.getPropertyValue('--sidebar-page-developer-width'),
  ).toBe('468px');
  fireEvent.pointerUp(window, { clientX: 500 });
  expect(
    workspace.style.getPropertyValue('--sidebar-page-developer-width'),
  ).toBe('');
  fireEvent.keyDown(
    screen.getByRole('separator', { name: 'Resize Developer and Email' }),
    { key: 'ArrowRight' },
  );
  expect(
    view.container.querySelector('.sidebar-page-column-shell'),
  ).toHaveStyle({ width: 'var(--sidebar-page-developer-width, 478px)' });
  expect(
    JSON.parse(localStorage.getItem('kudium-sidebar-page-widths')!),
  ).toEqual({ developer: 478, email: 358 });
  fireEvent.click(screen.getByText('Reset'));
  expect(
    view.container.querySelector('.sidebar-page-column-shell'),
  ).toHaveStyle({ width: 'var(--sidebar-page-developer-width, 368px)' });
  expect(workspace.style.getPropertyValue('--right-panels-width')).toBe(
    '744px',
  );
});

it('fits saved widths to the available dock while preserving their preference for a wider window', () => {
  const widths = { developer: 1100 };
  expect(fittedSidebarPageWidth('developer', widths, 368, 636)).toBe(636);
  expect(fittedSidebarPageWidth('developer', widths, 368, 1200)).toBe(1100);
  expect(widths.developer).toBe(1100);
});

it('grows the left area from its inner edge without starting from the combined area width', () => {
  const change = jest.fn();
  function Fixture() {
    const target = useRef<HTMLDivElement>(null);
    return (
      <div ref={target} data-testid="left-area">
        <SidebarPageAreaResizeHandle
          side="left"
          page="developer"
          width={300}
          totalWidth={600}
          maxAreaWidth={900}
          target={target}
          onChange={change}
          onResizingChange={() => {}}
        />
      </div>
    );
  }
  render(<Fixture />);
  const edge = screen.getByRole('separator', { name: 'Resize left panels' });
  fireEvent.pointerDown(edge, { button: 0, clientX: 300 });
  fireEvent.pointerMove(window, { clientX: 350 });
  act(() => jest.advanceTimersByTime(20));
  expect(
    screen
      .getByTestId('left-area')
      .style.getPropertyValue('--left-panels-width'),
  ).toBe('650px');
  fireEvent.pointerUp(window, { clientX: 350 });
  expect(change).toHaveBeenCalledWith(350);
  expect(
    screen
      .getByTestId('left-area')
      .style.getPropertyValue('--sidebar-page-developer-width'),
  ).toBe('');
});

it('resizes a top dock by its height and grows downwards', () => {
  const change = jest.fn();
  function Fixture() {
    const target = useRef<HTMLDivElement>(null);
    return (
      <div ref={target} data-testid="top-area">
        <SidebarResizeHandle
          side="left"
          axis="vertical"
          label="Resize top panels"
          width={240}
          minWidth={180}
          maxWidth={500}
          onChange={change}
          onResizingChange={() => {}}
          liveResize={{ target, property: '--panel-top-height' }}
        />
      </div>
    );
  }
  render(<Fixture />);
  const edge = screen.getByRole('separator', { name: 'Resize top panels' });
  fireEvent.pointerDown(edge, { button: 0, clientY: 240 });
  fireEvent.pointerMove(window, { clientY: 280 });
  act(() => jest.advanceTimersByTime(20));
  expect(
    screen.getByTestId('top-area').style.getPropertyValue('--panel-top-height'),
  ).toBe('280px');
  fireEvent.pointerUp(window, { clientY: 280 });
  expect(change).toHaveBeenCalledWith(280);
});
