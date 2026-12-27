import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { SpaceIconPicker } from '../components/UI/SpaceIcon';

it('suggests neutral symbols and clears custom icons when choosing one', () => {
  const onChange = jest.fn();
  render(
    <Theme>
      <SpaceIconPicker
        icon="work"
        emoji="💼"
        image=""
        label="Space icon"
        onChange={onChange}
      />
    </Theme>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Space icon' }));
  expect(
    screen.getByRole('group', { name: 'Suggested icons' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('group', { name: 'Suggested emojis' }),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText('Emoji for Space icon')).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole('button', { name: 'Use home icon for Space icon' }),
  );
  expect(onChange).toHaveBeenCalledWith({
    icon: 'home',
    iconImage: undefined,
    iconEmoji: undefined,
  });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('opens on the saved category and searches across all symbols', () => {
  const onChange = jest.fn();
  render(
    <Theme>
      <SpaceIconPicker
        icon="open-folder"
        emoji=""
        image=""
        label="Space icon"
        onChange={onChange}
      />
    </Theme>,
  );
  const trigger = screen.getByRole('button', { name: 'Space icon' });
  fireEvent.click(trigger);
  expect(
    screen.getByLabelText('Use open folder icon for Space icon'),
  ).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(
    screen.getByText('Media', { selector: 'span:not([aria-hidden])' }),
  );
  expect(
    screen.getByLabelText('Use podcast icon for Space icon'),
  ).toBeInTheDocument();
  const input = screen.getByLabelText('Search icons');
  fireEvent.change(input, { target: { value: 'no match xyz' } });
  expect(screen.getByText('Try another icon name.')).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Clear icon search'));
  expect(input).toHaveFocus();
  fireEvent.change(input, { target: { value: 'PDF' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onChange).toHaveBeenCalledWith({
    icon: 'text-file',
    iconImage: undefined,
    iconEmoji: undefined,
  });
  fireEvent.click(trigger);
  expect(screen.getByLabelText('Search icons')).toHaveValue('');
  expect(
    screen.getByLabelText('Use open folder icon for Space icon'),
  ).toHaveAttribute('aria-pressed', 'true');
});
