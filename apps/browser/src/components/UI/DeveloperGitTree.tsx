import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useEffect,
  useState,
} from 'react';
import { Tree, NodeRendererProps } from 'react-arborist';
import {
  ChevronRight,
  File,
  Folder,
  GitBranch,
  Minus,
  Plus,
} from 'lucide-react';
import type {
  GitSide,
  ProjectGitFile,
  ProjectGitState,
} from '../../browser/projectGit';
import { fileTreeBackend } from './DeveloperFileTree';
import { frameResizeObserver } from '../../utils/frameResizeObserver';
import { NativeContextMenu } from './NativeContextMenu';

interface GitNode {
  id: string;
  name: string;
  side: GitSide;
  files: ProjectGitFile[];
  file?: ProjectGitFile;
  children?: GitNode[];
  repository?: boolean;
}
const statusLabels: Record<string, string> = {
  M: 'Modified',
  A: 'Added',
  D: 'Deleted',
  R: 'Renamed',
  C: 'Copied',
  U: 'Merge conflict',
  '?': 'New file',
};
const Actions = createContext({
  busy: false,
  select: (_file: ProjectGitFile) => {},
  move: (_side: GitSide, _paths: string[]) => {},
  more: (_action: string, _side: GitSide, _files: ProjectGitFile[]) => {},
});
function Row({ node, style }: NodeRendererProps<GitNode>) {
  const actions = useContext(Actions);
  const { file, side, files } = node.data;
  const section = node.data.id === side;
  const move = () =>
    actions.move(
      side,
      files.filter((entry) => !entry.restricted).map((entry) => entry.path),
    );
  const canMove = !actions.busy && files.some((entry) => !entry.restricted);
  return (
    <NativeContextMenu.Root
      menu={() => (
        <NativeContextMenu.Content>
          <NativeContextMenu.Item disabled={!canMove} onSelect={move}>
            {side === 'staged' ? 'Unstage' : 'Stage'}
            {section ? ' all changes' : file ? ' file' : ' folder'}
          </NativeContextMenu.Item>
          <NativeContextMenu.Item
            disabled={!canMove}
            onSelect={() => actions.more('stash', side, files)}
          >
            Stash changes
          </NativeContextMenu.Item>
          {side === 'unstaged' && (
            <NativeContextMenu.Item
              disabled={
                !canMove ||
                files.some((entry) => entry.status === '?' || entry.restricted)
              }
              onSelect={() => actions.more('discard', side, files)}
            >
              Discard unstaged changes…
            </NativeContextMenu.Item>
          )}
          {file && (
            <>
              <NativeContextMenu.Separator />
              <NativeContextMenu.Item onSelect={() => actions.select(file)}>
                Show diff
              </NativeContextMenu.Item>
              <NativeContextMenu.Item
                disabled={file.status === 'D' || !!file.restricted}
                onSelect={() => actions.more('source', side, files)}
              >
                Jump to source
              </NativeContextMenu.Item>
              <NativeContextMenu.Item
                disabled={actions.busy || !!file.restricted}
                onSelect={() => actions.more('copy-patch', side, files)}
              >
                Copy as patch
              </NativeContextMenu.Item>
              <NativeContextMenu.Item
                disabled={actions.busy || !!file.restricted}
                onSelect={() => actions.more('save-patch', side, files)}
              >
                Save patch…
              </NativeContextMenu.Item>
              <NativeContextMenu.Item
                disabled={actions.busy || !!file.restricted}
                onSelect={() => actions.more('history', side, files)}
              >
                Show Git history
              </NativeContextMenu.Item>
              <NativeContextMenu.Separator />
              <NativeContextMenu.Item
                disabled={file.status === 'D' || !!file.restricted}
                onSelect={() => actions.more('reveal', side, files)}
              >
                Reveal in Finder
              </NativeContextMenu.Item>
              <NativeContextMenu.Item
                disabled={
                  actions.busy || file.status === 'D' || !!file.restricted
                }
                onSelect={() => actions.more('trash', side, files)}
              >
                Move to Trash…
              </NativeContextMenu.Item>
            </>
          )}
          {!file && (
            <>
              <NativeContextMenu.Separator />
              <NativeContextMenu.Item onSelect={() => node.toggle()}>
                {node.isOpen ? 'Collapse' : 'Expand'}{' '}
                {section ? 'section' : 'folder'}
              </NativeContextMenu.Item>
            </>
          )}
          {!section && (
            <>
              <NativeContextMenu.Separator />
              <NativeContextMenu.Item
                onSelect={() => {
                  void navigator.clipboard
                    .writeText(
                      file?.path ||
                        node.data.id
                          .slice(side.length + 1)
                          .replace(/\/$/, '') ||
                        '.',
                    )
                    .catch(() => {});
                }}
              >
                Copy relative path
              </NativeContextMenu.Item>
            </>
          )}
        </NativeContextMenu.Content>
      )}
    >
      <div
        style={style}
        className={`developer-git-tree-row ${section || node.data.repository ? 'developer-git-tree-section' : ''} ${node.isSelected ? 'selected' : ''}`}
        data-depth={node.level}
      >
        <button
          type="button"
          className="developer-git-tree-label"
          aria-expanded={file ? undefined : node.isOpen}
          onClick={(event) => {
            // Arborist's outer row also activates on click. Stop propagation so
            // a section toggles once and action buttons do not toggle it at all.
            event.stopPropagation();
            if (file) {
              node.select();
              actions.select(file);
            } else {
              node.focus();
              node.toggle();
            }
          }}
          title={file?.path}
        >
          {file ? (
            <span
              className="developer-git-tree-toggle-space"
              aria-hidden="true"
            />
          ) : (
            <ChevronRight size={13} className={node.isOpen ? 'open' : ''} />
          )}
          {!section &&
            (file ? (
              <File size={14} />
            ) : node.data.repository ? (
              <GitBranch size={15} />
            ) : (
              <Folder size={15} />
            ))}
          <span>{node.data.name}</span>
          <small
            title={
              file
                ? statusLabels[file.status] || file.status
                : `${files.length} files`
            }
            aria-label={
              file
                ? statusLabels[file.status] || file.status
                : `${files.length} files`
            }
          >
            {file ? statusLabels[file.status] || file.status : files.length}
          </small>
        </button>
        <button
          type="button"
          className="developer-git-move"
          disabled={!canMove}
          aria-label={`${side === 'staged' ? 'Unstage' : 'Stage'} ${node.data.name}`}
          title={side === 'staged' ? 'Unstage' : 'Stage'}
          onClick={(event) => {
            event.stopPropagation();
            move();
          }}
        >
          {side === 'staged' ? <Minus size={16} /> : <Plus size={16} />}
        </button>
      </div>
    </NativeContextMenu.Root>
  );
}
function branch(
  side: GitSide,
  files: ProjectGitFile[],
  roots = new Map<string, string>(),
): GitNode {
  const root: GitNode = {
    id: side,
    name: side === 'staged' ? 'Staged' : 'Unstaged',
    side,
    files,
    children: [],
  };
  const folders = new Map<string, GitNode>();
  const repositories = new Map<string, GitNode>();
  files.forEach((file) => {
    const parts = (
      file.repository ? file.path.slice(file.repository.length + 1) : file.path
    ).split('/');
    let parent = root;
    let prefix = file.repository ? file.repository + '/' : '';
    if (file.repository !== undefined) {
      let group = repositories.get(file.repository);
      if (!group) {
        group = {
          id: `${side}:${file.repository}/`,
          name: file.repository || roots.get('') || 'Project',
          side,
          files: [],
          children: [],
          repository: true,
        };
        repositories.set(file.repository, group);
        root.children!.push(group);
      }
      group.files.push(file);
      parent = group;
    }
    parts.slice(0, -1).forEach((part) => {
      prefix += `${part}/`;
      let next = folders.get(`${side}:${prefix}`);
      if (!next) {
        next = {
          id: `${side}:${prefix}`,
          name: part,
          side,
          files: [],
          children: [],
        };
        parent.children!.push(next);
        folders.set(next.id, next);
      }
      next.files.push(file);
      parent = next;
    });
    parent.children!.push({
      id: `${side}:${file.path}`,
      name: parts.at(-1)!,
      side,
      files: [file],
      file,
    });
  });
  return root;
}
export function DeveloperGitTree({
  state,
  busy,
  onSelect,
  onMove,
  onAction = () => {},
}: {
  state: ProjectGitState;
  busy: boolean;
  onSelect: (file: ProjectGitFile) => void;
  onMove: (side: GitSide, paths: string[]) => void;
  onAction?: (action: string, side: GitSide, files: ProjectGitFile[]) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 260, height: 320 });
  useEffect(() => {
    const element = host.current;
    if (!element) return undefined;
    const observer = frameResizeObserver(() =>
      setSize({ width: element.clientWidth, height: element.clientHeight }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const data = useMemo(() => {
    const roots = new Map(
      state.repositories?.map((root) => [root.path, root.name]),
    );
    return [
      branch('staged', state.staged, roots),
      branch('unstaged', state.unstaged, roots),
    ];
  }, [state.staged, state.unstaged, state.repositories]);
  const actions = useMemo(
    () => ({ busy, select: onSelect, move: onMove, more: onAction }),
    [busy, onSelect, onMove, onAction],
  );
  return (
    <Actions.Provider value={actions}>
      <div className="developer-git-tree" ref={host} aria-label="Git changes">
        <Tree
          className="developer-git-tree-viewport"
          data={data}
          width={size.width}
          height={size.height}
          rowHeight={32}
          indent={18}
          padding={4}
          openByDefault={false}
          initialOpenState={{ staged: true, unstaged: true }}
          disableDrag
          disableDrop
          disableEdit
          disableMultiSelection
          onSelect={(nodes) => {
            const file = nodes[0]?.data.file;
            if (file) onSelect(file);
          }}
          onActivate={(node) => {
            if (node.data.file) onSelect(node.data.file);
            else node.toggle();
          }}
          dndBackend={fileTreeBackend}
        >
          {Row}
        </Tree>
      </div>
    </Actions.Provider>
  );
}
