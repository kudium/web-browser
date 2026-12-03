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
  expect(screen.getByLabelText('Allow page styling')).not.toBeVisible();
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
  fireEvent.blur(screen.getByLabelText('Frame background color'));
  expect(change).not.toHaveBeenCalled();
});
