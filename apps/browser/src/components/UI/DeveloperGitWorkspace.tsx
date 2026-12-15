import { ReactNode, useEffect, useRef, useState } from 'react';
import {
  Group,
  GroupImperativeHandle,
  Panel,
  Separator,
  useDefaultLayout,
} from 'react-resizable-panels';
import { frameResizeObserver } from '../../utils/frameResizeObserver';

/** Keep the tree mounted while adapting the splitter to the actual panel width. */
export function DeveloperGitWorkspace({
  changes,
  preview,
}: {
  changes: ReactNode;
  preview: ReactNode;
}) {
  const element = useRef<HTMLDivElement>(null);
  const group = useRef<GroupImperativeHandle>(null);
  const [wide, setWide] = useState(false);
  const orientation = wide ? 'horizontal' : 'vertical';
  const layout = useDefaultLayout({
    id: `kudiumbrowser-git-diff-${orientation}`,
    panelIds: ['changes', 'diff'],
    onlySaveAfterUserInteractions: true,
  });
  const present = !!preview;
  useEffect(() => {
    const update = () => setWide((element.current?.clientWidth || 0) >= 680);
    update();
    const observer = frameResizeObserver(update);
    if (element.current) observer.observe(element.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    // Conditional Panels register after the parent's render. Apply only after
    // registration, and never send a two-panel layout to a one-panel Group.
    const frame = requestAnimationFrame(() => {
      const current = group.current;
      if (!current || (current.getLayout().diff !== undefined) !== present)
        return;
      current.setLayout(
        present
          ? layout.defaultLayout || {
              changes: 32,
              diff: 68,
            }
          : { changes: 100 },
      );
    });
    return () => cancelAnimationFrame(frame);
    // Layout is restored on orientation/selection changes, not during each drag.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orientation, present]);
  const reset = () =>
    group.current?.setLayout({ changes: 32, diff: 68 });
  return (
    <Group
      elementRef={element}
      groupRef={group}
      orientation={orientation}
      className={`developer-git-workspace developer-git-resizable-workspace ${present ? 'has-diff' : ''}`}
      onLayoutChanged={(next, meta) => {
        if (present && next.diff !== undefined)
          layout.onLayoutChanged(next, meta);
      }}
    >
      <Panel
        id="changes"
        minSize="20%"
        defaultSize={present ? '32%' : '100%'}
        className="developer-git-changes-pane"
        style={{ overflow: 'hidden' }}
      >
        {changes}
      </Panel>
      {present && (
        <>
          <Separator
            className={`developer-git-diff-divider ${orientation}`}
            aria-label="Resize changes and diff preview"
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
            id="diff"
            minSize="20%"
            className="developer-git-file-pane"
            style={{ overflow: 'hidden' }}
          >
            {preview}
          </Panel>
        </>
      )}
    </Group>
  );
}
