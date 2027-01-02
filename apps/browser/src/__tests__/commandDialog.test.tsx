import { Theme } from '@radix-ui/themes';
import { fireEvent, render, screen } from '@testing-library/react';
import { CommandDialog } from '../components/UI/CommandDialog';

const items = Array.from({ length: 90 }, (_, i) => ({ id: 'Group ' + i }));
const row = jest.fn(({ id }: { id: string }) => ({
  title: id,
  detail: '',
  icon: null,
}));
const select = jest.fn();
function dialog(results = items, progress = '', error = '') {
  return (
    <Theme>
      <CommandDialog
        title="Open in"
        description="example.org"
        label="Search"
        placeholder="Search"
        query=""
        onChange={jest.fn()}
        dismiss={jest.fn()}
        results={results}
        row={row}
        select={select}
        progress={progress}
        error={error}
      />
    </Theme>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  HTMLElement.prototype.scrollIntoView = jest.fn();
});
afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
});

test('renders in batches, reuses row data on movement and tracks the highlighted id across updates', () => {
  const view = render(dialog());
  const input = screen.getByRole('combobox');
  const options = () => screen.getAllByRole('option');
  expect(options()).toHaveLength(40);
  fireEvent.mouseMove(options()[39]);
  expect(row).toHaveBeenCalledTimes(40);
  view.rerender(dialog([{ id: 'New result' }, ...items]));
  const active = () =>
    document.getElementById(input.getAttribute('aria-activedescendant') || '');
  expect(active()?.textContent).toBe('Group 39');
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  expect(active()?.textContent).toBe('Group 40');
  expect(options()).toHaveLength(80);
  fireEvent.change(input, { target: { value: 'test' } });
  expect(options()).toHaveLength(40);
  expect(active()?.textContent).toBe('New result');
});

test('keeps the chosen group active during a pending action and after a failed attempt', () => {
  const view = render(dialog());
  fireEvent.click(screen.getAllByRole('option')[3]);
  expect(select).toHaveBeenCalledWith(items[3]);
  view.rerender(dialog(items, 'Unlocking…'));
  const form = screen.getByRole('combobox').closest('form')!;
  fireEvent.submit(form);
  expect(select).toHaveBeenCalledTimes(1);
  view.rerender(dialog(items, '', 'Still locked'));
  expect(screen.getByRole('option', { selected: true }).textContent).toBe(
    'Group 3',
  );
  fireEvent.submit(form);
  expect(select).toHaveBeenLastCalledWith(items[3]);
});
