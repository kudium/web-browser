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
