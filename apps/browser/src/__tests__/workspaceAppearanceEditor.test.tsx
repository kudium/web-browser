import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { WorkspaceAppearanceEditor } from '../components/UI/WorkspaceAppearanceEditor';
import { emptyWorkspaceAppearance, workspaceThemePreset } from '../browser/workspaceAppearance';

beforeAll(() => { global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as any; });

test('keeps advanced controls collapsed and offers inherited, preset and reset choices', () => {
  const change = jest.fn();
  render(<Theme><WorkspaceAppearanceEditor inherited onChange={change} /></Theme>);
  expect(screen.getByText('Customize').closest('details')).not.toHaveAttribute('open');
  expect(screen.getByLabelText('Allow page hooks to customize appearance')).not.toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Aurora background' }));
  expect(change).toHaveBeenCalledWith(workspaceThemePreset('aurora'));
  fireEvent.click(screen.getByRole('button', { name: 'Use browser theme' }));
  expect(change).toHaveBeenLastCalledWith(undefined);
});

test('opens the shared workspace hook editor instead of rendering a second source editor', async () => {
  const request = jest.fn(async () => ({ global: { enabled: true, hooks: [] }, globalHash: 'saved' }));
  (window as any).electron = { hookMarketplace: { request } };
  render(<Theme><WorkspaceAppearanceEditor value={emptyWorkspaceAppearance()} onChange={jest.fn()} /></Theme>);
  fireEvent.click(screen.getByText('Customize'));
  fireEvent.click(screen.getByRole('button', { name: 'Create workspace hook' }));
  await waitFor(() => expect(request).toHaveBeenCalledWith({ action: 'global-editor-open', id: '@all-groups', allGroups: true, workspace: true }));
  expect(screen.queryByLabelText('Workspace hook source')).not.toBeInTheDocument();
});

test('offers every gradient stop and does not save unchanged color controls on blur', () => {
  const change = jest.fn();
  render(<Theme><WorkspaceAppearanceEditor value={workspaceThemePreset('aurora')} onChange={change} /></Theme>);
  fireEvent.click(screen.getByText('Customize'));
  expect(screen.getByLabelText('Gradient color 3')).toBeVisible();
  expect(screen.queryByLabelText('Theme preview')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Frame background color')).not.toBeInTheDocument();
  fireEvent.blur(screen.getByLabelText('Gradient color 2'));
  expect(change).not.toHaveBeenCalled();
});

test('solid backgrounds replace gradients and keep independent panel choices', () => {
  const value = workspaceThemePreset('forest');
  const panels = { target: 'panels' as const, background: {color:'#314159'} };
  value.appearances.push(panels);
  const onChange = jest.fn();
  render(<Theme><WorkspaceAppearanceEditor inherited value={value} onChange={onChange}/></Theme>);
  fireEvent.click(screen.getByText('Solid color',{selector:'span:not([aria-hidden])'}));
  fireEvent.click(screen.getByLabelText('Pine solid background'));
  expect(onChange.mock.calls[0][0].appearances).toEqual([panels, {target:'frame',background:{color:'#284e42'}}]);
  fireEvent.change(screen.getByLabelText('Custom solid color'),{target:{value:'#123456'}});
  expect(onChange.mock.calls[1][0].appearances).toContainEqual({target:'frame',background:{color:'#123456'}});
});

test('explains page styling and distinguishes automatic matching from custom colors', () => {
  const { rerender } = render(<Theme><WorkspaceAppearanceEditor value={workspaceThemePreset('forest')} onChange={jest.fn()} /></Theme>);
  fireEvent.click(screen.getByText('Customize'));
  expect(screen.getByRole('combobox', { name: 'Panel background' })).toHaveTextContent('Match background');
  expect(screen.queryByLabelText('Panel background color')).toBeNull();
  const value = workspaceThemePreset('forest');
  value.appearances.push({ target: 'panels', background: { color: '#314159' } });
  rerender(<Theme><WorkspaceAppearanceEditor value={value} onChange={jest.fn()} /></Theme>);
  expect(screen.getByLabelText('Panel background color')).toHaveValue('#314159');
  expect(screen.getByLabelText('Allow page hooks to customize appearance')).not.toBeChecked();
  fireEvent.click(screen.getByLabelText('About page styling'));
  expect(screen.getByText(/Workspace hooks work with this off/)).toBeVisible();
});
