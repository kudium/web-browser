import { CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { Diff, Hunk, parseDiff } from 'react-diff-view';
import 'react-diff-view/style/index.css';
import { SidebarResizeHandle } from './SidebarResizeHandle';
import { frameResizeObserver } from '../../utils/frameResizeObserver';
const ratioKey = 'kudiumbrowser-git-before-after-ratio';
export default function DeveloperGitDiff({
  text,
  mode,
}: {
  text: string;
  mode: 'unified' | 'split';
}) {
  const files = useMemo(() => parseDiff(text), [text]);
  const before = files.some(
    (file) =>
      file.type !== 'add' && file.hunks.some((hunk) => hunk.oldLines > 0),
  );
  const after = files.some(
    (file) =>
      file.type !== 'delete' && file.hunks.some((hunk) => hunk.newLines > 0),
  );
  const both = before && after;
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [ratio, setRatio] = useState(() => {
    const saved = Number(localStorage.getItem(ratioKey));
    return saved >= 0.2 && saved <= 0.8 ? saved : 0.5;
  });
  useEffect(() => {
    const update = () => setWidth(root.current?.clientWidth || 0);
    update();
    const observer = frameResizeObserver(update);
    if (root.current) observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={root}
      className={`developer-git-diff-shell ${mode} ${both ? 'both-sides' : 'one-side'}`}
      style={{ '--after-width': `${width * ratio}px` } as CSSProperties}
    >
      {mode === 'split' && (
        <div className="developer-git-diff-labels">
          {before && <span>Before</span>}
          {after && <span>After</span>}
        </div>
      )}
      <div className="developer-git-diff-code">
        {files.map((file, index) => (
          <Diff
            key={`${file.newPath}:${index}`}
            viewType={mode}
            className={both ? 'two-sided' : 'single-sided'}
            diffType={
              mode === 'split'
                ? both
                  ? 'modify'
                  : before
                    ? 'delete'
                    : 'add'
                : file.type
            }
            hunks={file.hunks}
          >
            {(hunks) =>
              hunks.map((hunk) => <Hunk key={hunk.content} hunk={hunk} />)
            }
          </Diff>
        ))}
      </div>
      {mode === 'split' && width > 0 && both && files.length > 0 && (
        <SidebarResizeHandle
          width={width * ratio}
          side="right"
          label="Resize before and after diff"
          className="developer-git-before-after-divider"
          minWidth={width * 0.2}
          maxWidth={width * 0.8}
          resetWidth={width * 0.5}
          liveResize={{ target: root, property: '--after-width' }}
          onResizingChange={() => {}}
          onChange={(next) => {
            const value = next / width;
            setRatio(value);
            localStorage.setItem(ratioKey, String(value));
          }}
        />
      )}
    </div>
  );
}
