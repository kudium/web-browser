import { workspaceThemePreset } from '../browser/workspaceAppearance';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { SpaceSettingsForm } from '../components/UI/SpaceSettingsForm';

beforeAll(() => {
  global.ResizeObserver = jest.fn().mockImplementation(() => ({
    observe: jest.fn(),
    unobserve: jest.fn(),
    disconnect: jest.fn(),
  })) as unknown as typeof ResizeObserver;
});

it('offers an optional website colors setting', () => {
  const onChange = jest.fn();
  render(
    <Theme>
      <SpaceSettingsForm
        value={{ name: 'Work', color: 'iris', useWebsiteColors: false }}
        creating={false}
        onChange={onChange}
        onSave={jest.fn()}
        onCancel={jest.fn()}
      />
    </Theme>,
  );
  const tidy = screen.getByRole('switch', {name: 'Auto tidy tabs'});
  expect(tidy).toBeChecked();
  fireEvent.click(tidy);
  expect(onChange).toHaveBeenCalledWith({autoTidyTabs:false});
  fireEvent.click(screen.getByText('Customize'));
  const toggle = screen.getByRole('switch', { name: 'Match website color' });
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  expect(onChange).toHaveBeenCalledWith({ useWebsiteColors: true });
});

it('labels the saved color as a default below the background and keeps details in the hint', () => {
  render(
    <Theme>
      <SpaceSettingsForm
        value={{ name: 'Work', color: 'iris', useWebsiteColors: true }}
        creating={false}
        onChange={jest.fn()}
        onSave={jest.fn()}
        onCancel={jest.fn()}
      />
    </Theme>,
  );
  const color = screen.getByText('Default color');
  const presets = screen.getByRole('group', { name: 'Background presets' });
  expect(presets.compareDocumentPosition(color) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(color.compareDocumentPosition(screen.getByText('Customize')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByText('Primary color')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Customize'));
  expect(
    screen.getByRole('switch', { name: 'Use primary color for frame' }),
  ).toBeChecked();
  expect(
    screen.queryByRole('button', { name: 'Frame color' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText(/Keeps the last website color/)).not.toBeInTheDocument();
  fireEvent.click(
    screen.getByRole('button', { name: 'About Match website color' }),
  );
  expect(screen.getByText(/Keeps the last website color/)).toHaveTextContent(
    'focused pane',
  );
});

it('keeps ambient opt-in separate from website color and exposes only enabled controls', () => {
  const onChange = jest.fn();
  const form = (ambient?: import('../browser/ambient').AmbientSettings) => (
    <Theme>
      <SpaceSettingsForm
        value={{ name: 'Studio', color: 'iris', ambient }}
        creating={false}
        onSave={jest.fn()}
        onCancel={jest.fn()}
        onChange={onChange}
      />
    </Theme>
  );
  const { rerender } = render(form());
  fireEvent.click(screen.getByText('Customize'));
  const toggle = screen.getByRole('switch', { name: '3D ambient' });
  expect(toggle).not.toBeChecked();
  expect(screen.queryByRole('slider')).toBeNull();
  fireEvent.click(toggle);
  const { ambient } = onChange.mock.calls[0][0];
  rerender(form(ambient));
  expect(
    screen.getByRole('slider', { name: 'Ambient intensity' }),
  ).toHaveAttribute('aria-valuenow', '60');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Toolbar' }));
  expect(onChange).toHaveBeenLastCalledWith({
    ambient: { ...ambient, toolbar: false },
  });
  fireEvent.click(toggle);
  expect(onChange).toHaveBeenLastCalledWith({ ambient: undefined });
});

it('saves the same gradient draft with Apply and Save, keeping only Apply open', () => {
  const onSave = jest.fn();
  const onCancel = jest.fn();
  const value = {
    name: 'Studio',
    color: 'iris' as const,
    customColor: '#ff0000',
    useWebsiteColors: true,
    appearance: workspaceThemePreset('forest'),
  };
  render(
    <Theme>
      <SpaceSettingsForm
        value={value}
        creating={false}
        onChange={jest.fn()}
        onCancel={onCancel}
        onSave={onSave}
      />
    </Theme>,
  );
  fireEvent.click(screen.getByText('Customize'));
  expect(screen.queryByText('Default color')).toBeNull();
  expect(screen.queryByLabelText('Frame background color')).toBeNull();
  expect(screen.getByLabelText('Gradient color 2')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
  expect(onSave).toHaveBeenCalledWith(true, value);
  expect(screen.getByText('Saved')).toBeVisible();
  expect(onCancel).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(onSave).toHaveBeenCalledTimes(2);
  expect(onSave).toHaveBeenLastCalledWith(false, value);
});
