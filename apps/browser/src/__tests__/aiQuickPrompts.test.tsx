import { fireEvent, render, screen } from '@testing-library/react';
import { AIQuickPrompts, quickPrompts } from '../components/UI/AIQuickPrompts';

const url = 'https://example.org/episode-22/';
const reply =
  'Done.\n```kudium-suggestions\n["Try compact mode","Check todos"]\n```';
test('prioritizes relevant suggestions and avoids duplicates', () => {
  const labels = quickPrompts(reply, url, [{ name: 'Focus' }]).map(
    (item) => item.label,
  );
  expect(labels.slice(0, 4)).toEqual([
    'Try compact mode',
    'Check todos',
    'Manage Focus',
    'Edit hook',
  ]);
  expect(labels).toContain('Improve playback');
  expect(labels.filter((label) => label === 'Check todos')).toHaveLength(1);
  expect(quickPrompts('', '', []).map((item) => item.label)).toEqual([
    'Check todos',
    'Plan my day',
  ]);
  expect(
    quickPrompts('', url, []).some((item) => item.label === 'Edit hook'),
  ).toBe(false);
  expect(quickPrompts('', url, [{ name: 'A' }, { name: 'B' }])[0].label).toBe(
    'Manage 2 hooks',
  );
});
test('page-specific actions use the path and leave private query data out of prompts', () => {
  for (const [path, label] of [
    ['/pull/32', 'Review changes'],
    ['/dp/23', 'Compare options'],
    ['/manual.pdf', 'Extract key points'],
  ]) {
    const items = quickPrompts(
      '',
      'https://example.org' + path + '?private=/episode-123',
      [],
    );
    expect(items.some((item) => item.label === label)).toBe(true);
    expect(
      items.some(
        (item) =>
          item.label === 'Improve playback' || item.text.includes('private'),
      ),
    ).toBe(false);
  }
});
test('assistant prompts remain inert and the newest reply starts at the beginning of the row', () => {
  const choose = jest.fn();
  const view = render(<AIQuickPrompts url={url} reply="" onChoose={choose} />);
  const first = screen.getByRole('button', { name: 'Create new hook' });
  fireEvent.keyDown(first, { key: 'End' });
  expect(document.activeElement?.textContent).toEqual('Translate page');
  const list = first.parentElement!;
  list.scrollLeft = 100;
  view.rerender(<AIQuickPrompts url={url} reply={reply} onChoose={choose} />);
  expect(choose).not.toHaveBeenCalled();
  expect(list.scrollLeft).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Try compact mode' }));
  expect(choose).toHaveBeenCalledWith('Try compact mode', false);
  fireEvent.click(first);
  expect(choose).toHaveBeenLastCalledWith(
    expect.stringContaining('live preview'),
    true,
  );
});
