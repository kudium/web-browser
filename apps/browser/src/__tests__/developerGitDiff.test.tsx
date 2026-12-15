import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import DeveloperGitDiff from '../components/UI/DeveloperGitDiff';
import { requestFocusedDeveloperFind } from '../utils/developerFind';
jest.mock('../utils/frameResizeObserver', () => ({
  frameResizeObserver: () => ({ observe() {}, disconnect() {} }),
}));
const added =
  'diff --git a/a.txt b/a.txt\nnew file mode 100644\n--- /dev/null\n+++ b/a.txt\n@@ -0,0 +1 @@\n+new content\n';
const removed =
  'diff --git a/a.txt b/a.txt\ndeleted file mode 100644\n--- a/a.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-old content\n';
const modified =
  'diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-old content\n+new content\n';
const nativeMenu = jest.fn();
const writeText = jest.fn();
beforeEach(() => {
  localStorage.clear();
  nativeMenu.mockReset();
  writeText.mockReset().mockResolvedValue(undefined);
  Object.assign(window, { electron: { browser: { nativeMenu } } });
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  window.getSelection()?.removeAllRanges();
});
it('uses the whole preview for new or deleted files instead of an empty opposite column', () => {
  const view = render(<DeveloperGitDiff text={added} mode="split" />);
  expect(screen.queryByText('Before')).not.toBeInTheDocument();
  expect(screen.getByText('After')).toBeInTheDocument();
  expect(view.container.querySelectorAll('col')).toHaveLength(2);
  view.rerender(<DeveloperGitDiff text={removed} mode="split" />);
  expect(screen.getByText('Before')).toBeInTheDocument();
  expect(screen.queryByText('After')).not.toBeInTheDocument();
  expect(view.container.querySelectorAll('col')).toHaveLength(2);
});
it('renders both columns for modifications and supports switching to a combined patch', () => {
  const view = render(<DeveloperGitDiff text={modified} mode="split" />);
  expect(screen.getByText('Before')).toBeInTheDocument();
  expect(screen.getByText('After')).toBeInTheDocument();
  expect(view.container.querySelectorAll('col')).toHaveLength(4);
  view.rerender(<DeveloperGitDiff text={modified} mode="unified" />);
  expect(view.container.querySelector('.diff-unified')).toBeInTheDocument();
  expect(view.container.querySelectorAll('col')).toHaveLength(3);
});
it('opens at the first change while retaining the complete file and keyboard scrolling', () => {
  const bounds = jest
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: Element) {
      return {
        top: this.classList.contains('diff-code-delete') ? 800 : 0,
      } as DOMRect;
    });
  const text =
    'diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1,5 +1,5 @@\n first line\n context before\n-old content\n+new content\n context after\n last line\n';
  try {
    const view = render(<DeveloperGitDiff text={text} mode="split" />);
    const viewport = screen.getByRole('region', { name: 'File diff' });
    expect(viewport).toHaveAttribute('tabindex', '0');
    expect(viewport.scrollTop).toBe(800);
    expect(viewport).toHaveTextContent('first line');
    expect(viewport).toHaveTextContent('last line');
    viewport.scrollTop = 0;
    view.rerender(<DeveloperGitDiff text={text} mode="split" />);
    expect(viewport.scrollTop).toBe(0);
    view.rerender(<DeveloperGitDiff text={added} mode="split" />);
    expect(viewport.scrollTop).toBe(0);
  } finally {
    bounds.mockRestore();
  }
});

it.each(['split', 'unified'] as const)(
  'highlights code on both sides in %s and leaves unknown languages readable',
  (mode) => {
    const patch =
      'diff --git a/app.tsx b/app.tsx\n--- a/app.tsx\n+++ b/app.tsx\n@@ -1,3 +1,3 @@\n /* multiline\n  comment */\n-const label = "Before";\n+const label = "After";\n';
    const view = render(<DeveloperGitDiff text={patch} mode={mode} />);
    expect(view.container.querySelectorAll('.hljs-keyword')).toHaveLength(2);
    expect(
      [...view.container.querySelectorAll('.hljs-string')]
        .map((node) => node.textContent)
        .join(''),
    ).toBe('"Before""After"');
    expect(
      [...view.container.querySelectorAll('.diff-code-edit')].map(
        (node) => node.textContent,
      ),
    ).toEqual(['Before', 'After']);
    expect(
      view.container.querySelectorAll('.hljs-comment').length,
    ).toBeGreaterThanOrEqual(2);
    view.rerender(<DeveloperGitDiff text={modified} mode={mode} />);
    expect(view.container.querySelector('.hljs-keyword')).toBeNull();
    expect(screen.getByRole('region')).toHaveTextContent('new content');
  },
);

it('builds menus only on request, copies the exact patch, and persists wrapping across layouts and remounts', async () => {
  const view = render(<DeveloperGitDiff text={modified} mode="split" />);
  expect(nativeMenu).not.toHaveBeenCalled();
  nativeMenu.mockResolvedValue('3');
  fireEvent.contextMenu(screen.getByRole('region'));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(modified));
  expect(nativeMenu.mock.calls[0][0][1]).toMatchObject({
    label: 'Copy',
    enabled: false,
  });
  nativeMenu.mockResolvedValue('5');
  fireEvent.keyDown(screen.getByRole('region'), { key: 'F10', shiftKey: true });
  await waitFor(() =>
    expect(view.container.querySelector('.nowrap-lines')).toBeInTheDocument(),
  );
  expect(localStorage.getItem('kudiumbrowser-git-diff-wrap')).toBe('false');
  view.rerender(<DeveloperGitDiff text={modified} mode="unified" />);
  expect(view.container.querySelector('.nowrap-lines')).toBeInTheDocument();
  view.unmount();
  const next = render(<DeveloperGitDiff text={modified} mode="unified" />);
  expect(next.container.querySelector('.nowrap-lines')).toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole('region'), { key: 'ContextMenu' });
  await waitFor(() =>
    expect(next.container.querySelector('.wrap-lines')).toBeInTheDocument(),
  );
});

it('selects and copies preview text and reports clipboard errors', async () => {
  render(<DeveloperGitDiff text={modified} mode="unified" />);
  nativeMenu.mockResolvedValue('2');
  fireEvent.contextMenu(screen.getByRole('region'));
  await waitFor(() =>
    expect(window.getSelection()?.toString()).toContain('old content'),
  );
  nativeMenu.mockResolvedValue('1');
  fireEvent.contextMenu(screen.getByRole('region'));
  await waitFor(() =>
    expect(writeText).toHaveBeenCalledWith(window.getSelection()?.toString()),
  );
  writeText.mockRejectedValue(new Error('Clipboard unavailable'));
  fireEvent.contextMenu(screen.getByRole('region'));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Clipboard unavailable',
  );
});

it('ignores menu results when the preview changes or unmounts', async () => {
  let resolveMenu!: (id: string) => void;
  nativeMenu.mockImplementation(
    () =>
      new Promise<string>((resolve) => {
        resolveMenu = resolve;
      }),
  );
  const view = render(<DeveloperGitDiff text={modified} mode="split" />);
  fireEvent.contextMenu(screen.getByRole('region'));
  view.rerender(<DeveloperGitDiff text={added} mode="split" />);
  await act(async () => resolveMenu('3'));
  expect(writeText).not.toHaveBeenCalled();
  fireEvent.contextMenu(screen.getByRole('region'));
  view.unmount();
  await act(async () => resolveMenu('3'));
  expect(writeText).not.toHaveBeenCalled();
});

it('keeps sparse patches with very large line numbers readable without token allocation', () => {
  const patch =
    'diff --git a/app.ts b/app.ts\n--- a/app.ts\n+++ b/app.ts\n@@ -999999999 +999999999 @@\n-const label = "Before";\n+const label = "After";\n';
  const view = render(<DeveloperGitDiff text={patch} mode="unified" />);
  expect(screen.getByRole('region')).toHaveTextContent(
    'const label = "After";',
  );
  expect(view.container.querySelector('.hljs-keyword')).toBeNull();
});

const twoChanges =
  'diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1,3 +1,3 @@\n-old first\n+new first\n middle\n-old second\n+new second\n';
it('uses one combined line number, with previous numbers for deleted lines', () => {
  const patch =
    'diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -4,2 +7,2 @@\n context\n-old\n+new\n';
  const view = render(<DeveloperGitDiff text={patch} mode="unified" />);
  const rows = [...view.container.querySelectorAll('.diff-line')];
  expect(
    rows.map((row) => row.querySelectorAll('.diff-gutter')[0].textContent),
  ).toEqual(['', '', '']);
  expect(
    rows.map((row) => row.querySelectorAll('.diff-gutter')[1].textContent),
  ).toEqual(['7', '5', '8']);
  view.rerender(<DeveloperGitDiff text={patch} mode="split" />);
  expect(view.container.querySelector('.diff-gutter-normal')).toHaveTextContent(
    '4',
  );
});
it.each(['split', 'unified'] as const)(
  'navigates contiguous change blocks with buttons and F7 in %s',
  (mode) => {
    const view = render(<DeveloperGitDiff text={twoChanges} mode={mode} />);
    expect(screen.getByText('1 of 2 changes')).toBeInTheDocument();
    expect(
      view.container.querySelectorAll('.developer-diff-change-start'),
    ).toHaveLength(2);
    expect(
      screen.getByRole('button', { name: 'Previous change' }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Next change' }));
    expect(screen.getByText('2 of 2 changes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next change' })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole('region'), {
      key: 'F7',
      shiftKey: true,
    });
    expect(screen.getByText('1 of 2 changes')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('region'), { key: 'F7' });
    expect(screen.getByText('2 of 2 changes')).toBeInTheDocument();
  },
);

it('finds matching lines across syntax tokens, navigates results and keeps the query across layout changes', () => {
  const patch =
    'diff --git a/app.ts b/app.ts\n--- a/app.ts\n+++ b/app.ts\n@@ -1 +1 @@\n-const label = "Before";\n+const label = "After";\n';
  const view = render(<DeveloperGitDiff text={patch} mode="split" />);
  const viewport = screen.getByRole('region');
  viewport.focus();
  act(() => {
    expect(requestFocusedDeveloperFind()).toBe(true);
  });
  const input = screen.getByRole('searchbox', { name: 'Find in diff' });
  fireEvent.change(input, { target: { value: 'CONST LABEL' } });
  expect(
    view.container.querySelectorAll('.developer-diff-search-match'),
  ).toHaveLength(2);
  expect(screen.getByText('1/2')).toBeInTheDocument();
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(screen.getByText('2/2')).toBeInTheDocument();
  view.rerender(<DeveloperGitDiff text={patch} mode="unified" />);
  expect(input).toHaveValue('CONST LABEL');
  expect(
    view.container.querySelectorAll('.developer-diff-search-match'),
  ).toHaveLength(2);
  fireEvent.change(input, { target: { value: 'missing' } });
  expect(screen.getByText('No results')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Next match' })).toBeDisabled();
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  expect(viewport).toHaveFocus();
  expect(
    view.container.querySelector('.developer-diff-search-match'),
  ).toBeNull();
  fireEvent.keyDown(viewport, { key: 'f', metaKey: true });
  expect(screen.getByRole('searchbox')).toHaveFocus();
});

it('routes enabled file actions and ignores results after their scope changes', async () => {
  const stage = jest.fn();
  const view = render(
    <DeveloperGitDiff
      text={modified}
      mode="split"
      scopeKey="file:ready"
      actions={[{ label: 'Stage file', run: stage }]}
    />,
  );
  nativeMenu.mockResolvedValue('10');
  fireEvent.contextMenu(screen.getByRole('region'));
  await waitFor(() => expect(stage).toHaveBeenCalledTimes(1));
  let resolveMenu!: (id: string) => void;
  nativeMenu.mockImplementation(
    () =>
      new Promise<string>((resolve) => {
        resolveMenu = resolve;
      }),
  );
  fireEvent.contextMenu(screen.getByRole('region'));
  view.rerender(
    <DeveloperGitDiff
      text={modified}
      mode="split"
      scopeKey="file:pending"
      actions={[{ label: 'Stage file', disabled: true, run: stage }]}
    />,
  );
  await act(async () => resolveMenu('10'));
  expect(stage).toHaveBeenCalledTimes(1);
});
