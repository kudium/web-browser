import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import DeveloperGitDiff from '../components/UI/DeveloperGitDiff';
jest.mock('../utils/frameResizeObserver', () => ({
  frameResizeObserver: () => ({ observe() {}, disconnect() {} }),
}));
const added =
  'diff --git a/a.txt b/a.txt\nnew file mode 100644\n--- /dev/null\n+++ b/a.txt\n@@ -0,0 +1 @@\n+new content\n';
const removed =
  'diff --git a/a.txt b/a.txt\ndeleted file mode 100644\n--- a/a.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-old content\n';
const modified =
  'diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-old content\n+new content\n';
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
