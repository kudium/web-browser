import { ReactNode, useRef } from 'react';
import {
  Group,
  Panel,
  Separator,
  PanelImperativeHandle,
  useDefaultLayout,
} from 'react-resizable-panels';

/** Reuse the editor's splitter library; resizing retains the diff and draft. */
export function DeveloperGitCommitLayout({
  preview,
  commit,
}: {
  preview: ReactNode;
  commit: ReactNode;
}) {
  const previewPanel = useRef<PanelImperativeHandle>(null);
  const layout = useDefaultLayout({
    id: 'kudiumbrowser-developer-git-commit-layout',
    panelIds: ['preview', 'commit'],
  });
  const reset = () => previewPanel.current?.resize('75%');
  return (
    <Group
      orientation="vertical"
      className="developer-git-commit-layout"
      defaultLayout={layout.defaultLayout}
      onLayoutChanged={layout.onLayoutChanged}
    >
      <Panel
        id="preview"
        panelRef={previewPanel}
        defaultSize="75%"
        minSize="25%"
        className="developer-git-preview-pane"
      >
        {preview}
      </Panel>
      <Separator
        className="developer-git-commit-divider"
        aria-label="Resize Git preview and commit message"
        title="Drag to resize. Double-click to reset."
        onDoubleClick={reset}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            reset();
          }
        }}
      >
        <span />
      </Separator>
      <Panel
        id="commit"
        defaultSize="25%"
        minSize="160px"
        maxSize="75%"
        className="developer-git-message-pane"
      >
        {commit}
      </Panel>
    </Group>
  );
}
