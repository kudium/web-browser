import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TaskTextEditor } from '../components/UI/TaskTextEditor';

jest.mock('../components/UI/MarkdownNoteEditor', () => ({
  MarkdownNoteEditor: ({ markdown, label, onChange }: any) => (
    <textarea
      aria-label={label}
      defaultValue={markdown}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));

it('opens the shared formatting editor on Alt+Enter and saves Markdown with a plain title', async () => {
  const save = jest.fn();
  render(
    <TaskTextEditor
      plain
      title="Buy milk"
      markdown="Buy milk"
      disabled={false}
      onSave={save}
    />,
  );
  const plain = screen.getByRole('textbox');
  fireEvent.change(plain, { target: { value: 'Buy milk and bread' } });
  fireEvent.keyDown(plain, { key: 'Enter', altKey: true });
  await waitFor(() => expect(screen.getByRole('textbox')).not.toBe(plain));
  const formatted = screen.getByRole('textbox');
  expect(formatted).toHaveValue('Buy milk and bread');
  expect(save).not.toHaveBeenCalled();
  fireEvent.change(formatted, { target: { value: '**Buy milk**\nand bread' } });
  fireEvent.blur(formatted);
  expect(save).toHaveBeenCalledWith(
    expect.stringContaining('Buy milk'),
    '**Buy milk**\nand bread',
  );
  expect(save.mock.calls[0][0]).not.toContain('**');
});

it('keeps Shift+Enter in the plain editor and saves multiline text on Enter', () => {
  const save = jest.fn();
  render(
    <TaskTextEditor
      plain
      title="First"
      markdown="First"
      disabled={false}
      onSave={save}
    />,
  );
  const input = screen.getByRole('textbox');
  input.focus();
  expect(fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })).toBe(true);
  expect(screen.getByRole('textbox')).toBe(input);
  expect(save).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: 'First\nSecond' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(save).toHaveBeenCalledWith('First\nSecond');
});

it('preserves simple blur saving and does not treat IME confirmation as a shortcut', () => {
  const save = jest.fn();
  render(
    <TaskTextEditor
      plain
      title="First"
      markdown="First"
      disabled={false}
      onSave={save}
    />,
  );
  const input = screen.getByRole('textbox');
  fireEvent.keyDown(input, { key: 'Enter', shiftKey: true, isComposing: true });
  expect(screen.getByRole('textbox')).toBe(input);
  fireEvent.change(input, { target: { value: 'Updated' } });
  fireEvent.blur(input);
  expect(save).toHaveBeenCalledWith('Updated');
});

test('shows safe links and formatting and saves rich edits without raw syntax in the title', async () => {
  const save = jest.fn();
  render(
    <TaskTextEditor
      title="Visit España"
      markdown="Visit **[España](https://example.com/Spain)**"
      disabled={false}
      onSave={save}
    />,
  );
  expect(
    screen.getByRole('link', { name: 'España' }).closest('strong'),
  ).not.toBeNull();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  fireEvent.click(
    screen.getByRole('button', { name: 'Edit task: Visit España' }),
  );
  const editor = await screen.findByRole('textbox', {
    name: 'Task title: Visit España',
  });
  fireEvent.change(editor, {
    target: { value: 'Visit **[Cataluña](https://example.com/Catalonia)**' },
  });
  fireEvent.blur(editor, { relatedTarget: null });
  expect(save).toHaveBeenCalledWith(
    'Visit Cataluña',
    'Visit **[Cataluña](https://example.com/Catalonia)**',
  );
});
