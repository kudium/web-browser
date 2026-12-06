import '@testing-library/jest-dom';
import {
  act,
  renderHook,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { PanelDockButton } from '../components/UI/PanelDockButton';
import { usePanelDockHeight } from '../utils/hooks/usePanelDockHeight';
import { panelDockMaxWidth, panelDockMaxHeight } from '../utils/panelDock';
import { usePanelDock } from '../utils/hooks/usePanelDock';
function Container() {
  const { position } = usePanelDock();
  return (
    <div data-testid="container" data-dock={position}>
      <PanelDockButton />
      <input aria-label="Panel draft" defaultValue="Keep this draft" />
    </div>
  );
}
beforeEach(() => localStorage.clear());
it('changes the shared dock without replacing panel content and remembers the selection', () => {
  const view = render(<Container />);
  const draft = screen.getByRole('textbox');
  fireEvent.change(draft, { target: { value: 'Unsaved editor changes' } });
  fireEvent.change(screen.getByLabelText('Panel dock position'), {
    target: { value: 'bottom' },
  });
  expect(screen.getByTestId('container')).toHaveAttribute(
    'data-dock',
    'bottom',
  );
  expect(screen.getByRole('textbox')).toBe(draft);
  expect(draft).toHaveValue('Unsaved editor changes');
  expect(localStorage.getItem('kudium-panel-dock')).toBe('bottom');
  view.unmount();
  render(<Container />);
  expect(screen.getByTestId('container')).toHaveAttribute(
    'data-dock',
    'bottom',
  );
  fireEvent.change(screen.getByLabelText('Panel dock position'), {
    target: { value: 'right' },
  });
  expect(screen.getByTestId('container')).toHaveAttribute('data-dock', 'right');
  for (const position of ['left', 'top', 'bottom', 'right']) {
    fireEvent.change(screen.getByLabelText('Panel dock position'), {
      target: { value: position },
    });
    expect(screen.getByTestId('container')).toHaveAttribute(
      'data-dock',
      position,
    );
    expect(screen.getByRole('textbox')).toHaveValue('Keep this draft');
  }
});

it('preserves the legacy bottom height while saving top height independently', () => {
  localStorage.setItem('kudium-panel-height', '450');
  const first = renderHook(() => ({
    top: usePanelDockHeight('top'),
    bottom: usePanelDockHeight('bottom'),
  }));
  expect(first.result.current.bottom.height).toBe(450);
  expect(first.result.current.top.height).toBe(320);
  act(() => first.result.current.top.change(280));
  first.unmount();
  const restored = renderHook(() => ({
    top: usePanelDockHeight('top'),
    bottom: usePanelDockHeight('bottom'),
  }));
  expect(restored.result.current.top.height).toBe(280);
  expect(restored.result.current.bottom.height).toBe(450);
  expect(panelDockMaxWidth(1200, 2) * 2).toBeLessThanOrEqual(1200 - 248);
  expect(panelDockMaxHeight(800, 2) * 2).toBeLessThanOrEqual(800 * 0.65);
});
