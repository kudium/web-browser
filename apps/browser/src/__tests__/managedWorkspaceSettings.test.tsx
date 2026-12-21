import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { ManagedWorkspaceSettings } from '../components/View/Settings/ManagedWorkspaceSettings';
import { browser } from '../browser/client';

jest.mock('../browser/client', () => ({
  browser: { managedWorkspace: jest.fn() },
}));
test('measures on demand, updates access and confirms temporary deletion', async () => {
  const info = {
    path: '/example/Kudium Workspace',
    retentionDays: 7,
    groupAccess: 'ask',
  } as const;
  const call = jest.mocked(browser.managedWorkspace).mockResolvedValue(info);
  render(
    <Theme>
      <ManagedWorkspaceSettings />
    </Theme>,
  );
  expect(call).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Kudium Workspace'));
  await screen.findByText(info.path);
  expect(call).toHaveBeenCalledWith('get');
  call.mockResolvedValueOnce({
    ...info,
    usage: [{ name: 'Research', bytes: 42 }],
  });
  fireEvent.click(screen.getByText('Measure storage'));
  await screen.findByText('Research');
  call.mockResolvedValueOnce({ ...info, groupAccess: 'off' });
  fireEvent.change(
    screen.getByLabelText('Browser-wide AI access to group files'),
    { target: { value: 'off' } },
  );
  await waitFor(() =>
    expect(
      screen.getByLabelText('Browser-wide AI access to group files'),
    ).toHaveValue('off'),
  );
  expect(call).toHaveBeenLastCalledWith({ groupAccess: 'off' });
  fireEvent.click(screen.getByText('Clear AI downloads…'));
  fireEvent.click(screen.getByText('Cancel'));
  expect(call).not.toHaveBeenCalledWith('clear');
  fireEvent.click(screen.getByText('Clear AI downloads…'));
  call.mockRejectedValueOnce(new Error('A file is busy.'));
  fireEvent.click(screen.getByText('Delete downloads'));
  expect(await screen.findByRole('alert')).toHaveTextContent('A file is busy.');
  expect(call).toHaveBeenLastCalledWith('clear');
});
