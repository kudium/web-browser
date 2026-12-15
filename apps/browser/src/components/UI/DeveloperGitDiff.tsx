import {
  CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Diff,
  Hunk,
  parseDiff,
  tokenize,
  markEdits,
  getChangeKey,
} from 'react-diff-view';
import { common, createLowlight } from 'lowlight';
import { ChevronUp, ChevronDown, Search, X } from 'lucide-react';
import 'react-diff-view/style/index.css';
import { SidebarResizeHandle } from './SidebarResizeHandle';
import { frameResizeObserver } from '../../utils/frameResizeObserver';
import { LocalStorage } from '../../utils/LocalStorage';
import { useDeveloperFind } from '../../utils/developerFind';
import {
  menuSeparator,
  showDeveloperContextMenu,
  type DeveloperMenuItem,
} from './developerContextMenu';
const ratioKey = 'kudiumbrowser-git-before-after-ratio';
const wrapKey = 'kudiumbrowser-git-diff-wrap';
const lowlight = createLowlight(common);
const languageAliases: Record<string, string> = {
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  tsx: 'typescript',
  h: 'c',
  hpp: 'cpp',
  yml: 'yaml',
};
export default function DeveloperGitDiff({
  text,
  mode,
  onError,
  actions = [],
  scopeKey = '',
}: {
  text: string;
  mode: 'unified' | 'split';
  onError?: (message: string) => void;
  actions?: DeveloperMenuItem[];
  scopeKey?: string;
}) {
  const files = useMemo(
    () => parseDiff(text).filter((file) => file.hunks.length),
    [text],
  );
  // Tokenize each side as a whole so multiline comments and strings retain context.
  // Sparse patches can contain very large line numbers. Bound the tokenizer's
  // line-indexed allocation and leave large or unsupported files as plain text.
  const tokens = useMemo(
    () =>
      files.map((file) => {
        const path = file.type === 'delete' ? file.oldPath : file.newPath;
        const extension = path.split('.').pop()?.toLowerCase() || '';
        const language = languageAliases[extension] || extension;
        if (
          text.length > 500_000 ||
          file.hunks.some(
            (hunk) =>
              Math.max(
                hunk.oldStart + hunk.oldLines,
                hunk.newStart + hunk.newLines,
              ) > 20_000,
          )
        )
          return undefined;
        try {
          return tokenize(file.hunks, {
            ...(lowlight.registered(language)
              ? {
                  highlight: true as const,
                  language,
                  refractor: {
                    highlight: (source: string, syntax: string) =>
                      lowlight.highlight(syntax, source).children,
                  },
                }
              : { highlight: false as const }),
            enhancers: [markEdits(file.hunks, { type: 'block' })],
          });
        } catch {
          return undefined;
        }
      }),
    [files, text],
  );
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
  const code = useRef<HTMLDivElement>(null);
  const identity = useRef({ text, mode, scopeKey });
  identity.current = useMemo(
    () => ({ text, mode, scopeKey }),
    [text, mode, scopeKey],
  );
  const changeStarts = useMemo(
    () =>
      files.map((file) => {
        const starts = new Set<string>();
        for (const hunk of file.hunks) {
          let changing = false;
          for (const change of hunk.changes) {
            if (change.type === 'normal') changing = false;
            else {
              if (!changing) starts.add(getChangeKey(change));
              changing = true;
            }
          }
        }
        return starts;
      }),
    [files],
  );
  const changeCount = changeStarts.reduce(
    (count, starts) => count + starts.size,
    0,
  );
  const [changeIndex, setChangeIndex] = useState(0);
  const changeRows = () => [
    ...(code.current?.querySelectorAll<HTMLElement>(
      '.developer-diff-change-start',
    ) || []),
  ];
  const scrollTo = (target?: HTMLElement) => {
    const viewport = code.current;
    if (viewport && target)
      viewport.scrollTop = Math.max(
        0,
        viewport.scrollTop +
          target.getBoundingClientRect().top -
          viewport.getBoundingClientRect().top -
          viewport.clientHeight / 3,
      );
  };
  const navigateChange = (direction: number) => {
    const rows = changeRows();
    const next = Math.max(
      0,
      Math.min(rows.length - 1, changeIndex + direction),
    );
    setChangeIndex(next);
    scrollTo(rows[next]);
  };
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const matches = useRef<HTMLElement[]>([]);
  const [matchCount, setMatchCount] = useState(0);
  const [matchIndex, setMatchIndex] = useState(0);
  const openFind = () => {
    setSearchOpen(true);
    searchInput.current?.focus();
    searchInput.current?.select();
  };
  const findTarget = useCallback(() => root.current, []);
  useDeveloperFind(findTarget, openFind);
  useEffect(() => {
    if (searchOpen) searchInput.current?.focus();
  }, [searchOpen]);
  const closeFind = () => {
    setSearchOpen(false);
    code.current?.focus();
  };
  const navigateMatch = (direction: number) => {
    const results = matches.current;
    if (!results.length) return;
    const next = (matchIndex + direction + results.length) % results.length;
    results[matchIndex]?.classList.remove('developer-diff-search-active');
    results[next].classList.add('developer-diff-search-active');
    setMatchIndex(next);
    scrollTo(results[next]);
  };

  const [wrap, setWrap] = useState(() => LocalStorage.get(wrapKey) !== 'false');
  const [menuError, setMenuError] = useState('');
  const menu = () => {
    const viewport = code.current;
    if (!viewport) return;
    const current = identity.current;
    const active = () =>
      code.current === viewport && identity.current === current;
    const selection = window.getSelection();
    const selected =
      selection &&
      viewport.contains(selection.anchorNode) &&
      viewport.contains(selection.focusNode)
        ? selection.toString()
        : '';
    setMenuError('');
    void showDeveloperContextMenu(
      [
        { label: 'Changes preview', disabled: true },
        {
          label: 'Copy',
          disabled: !selected,
          run: () => navigator.clipboard.writeText(selected),
        },
        {
          label: 'Select all',
          disabled: !files.length,
          run: () => {
            viewport.focus();
            const range = document.createRange();
            range.selectNodeContents(viewport);
            const selection = window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(range);
          },
        },
        {
          label: 'Copy diff',
          disabled: !text,
          run: () => navigator.clipboard.writeText(text),
        },
        menuSeparator,
        {
          label: wrap ? 'Disable line wrapping' : 'Enable line wrapping',
          run: () => {
            setWrap(!wrap);
            LocalStorage.set(wrapKey, String(!wrap));
            viewport.focus();
          },
        },
        { label: 'Find…', disabled: !files.length, run: openFind },
        {
          label: 'Previous change',
          disabled: !changeCount || changeIndex === 0,
          run: () => navigateChange(-1),
        },
        {
          label: 'Next change',
          disabled: changeIndex >= changeCount - 1,
          run: () => navigateChange(1),
        },
        ...(actions.length ? [menuSeparator, ...actions] : []),
      ],
      active,
      onError || setMenuError,
    );
  };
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
  useLayoutEffect(() => {
    const viewport = code.current;
    if (!viewport) return;
    const change = viewport.querySelector(
      '.diff-code-insert, .diff-code-delete',
    );
    viewport.scrollTop = change
      ? Math.max(
          0,
          viewport.scrollTop +
            change.getBoundingClientRect().top -
            viewport.getBoundingClientRect().top -
            viewport.clientHeight / 3,
        )
      : 0;
    viewport.scrollLeft = 0;
    setChangeIndex(0);
  }, [text, mode]);
  useLayoutEffect(() => {
    const cells = [
      ...(code.current?.querySelectorAll<HTMLElement>('.diff-code') || []),
    ];
    const needle = searchOpen ? query.toLocaleLowerCase() : '';
    matches.current = cells.filter((cell) => {
      cell.classList.remove(
        'developer-diff-search-match',
        'developer-diff-search-active',
      );
      const match =
        !!needle &&
        (cell.textContent || '').toLocaleLowerCase().includes(needle);
      if (match) cell.classList.add('developer-diff-search-match');
      return match;
    });
    setMatchCount(matches.current.length);
    setMatchIndex(0);
    matches.current[0]?.classList.add('developer-diff-search-active');
    if (needle) scrollTo(matches.current[0]);
  }, [query, searchOpen, text, mode]);
  return (
    <div
      ref={root}
      className={`developer-git-diff-shell ${mode} ${both ? 'both-sides' : 'one-side'} ${wrap ? 'wrap-lines' : 'nowrap-lines'}`}
      style={{ '--after-width': `${width * ratio}px` } as CSSProperties}
    >
      <div className="developer-diff-toolbar">
        <button
          type="button"
          className="chrome-icon-button"
          aria-label="Find in diff"
          title="Find in diff (⌘F / Ctrl+F)"
          disabled={!files.length}
          onClick={openFind}
        >
          <Search size={14} />
        </button>
        <span role="status">
          {changeCount
            ? changeCount === 1
              ? '1 change'
              : `${changeIndex + 1} of ${changeCount} changes`
            : 'No changes'}
        </span>
        <button
          type="button"
          className="chrome-icon-button"
          aria-label="Previous change"
          title="Previous change (Shift+F7)"
          disabled={!changeCount || changeIndex === 0}
          onClick={() => navigateChange(-1)}
        >
          <ChevronUp size={14} />
        </button>
        <button
          type="button"
          className="chrome-icon-button"
          aria-label="Next change"
          title="Next change (F7)"
          disabled={changeIndex >= changeCount - 1}
          onClick={() => navigateChange(1)}
        >
          <ChevronDown size={14} />
        </button>
      </div>
      {searchOpen && (
        <div
          className="developer-diff-search"
          role="search"
          aria-label="Search diff"
        >
          <input
            ref={searchInput}
            type="text"
            role="searchbox"
            aria-label="Find in diff"
            placeholder="Find in diff"
            value={query}
            maxLength={200}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                closeFind();
              } else if (event.key === 'Enter') {
                event.preventDefault();
                event.stopPropagation();
                navigateMatch(event.shiftKey ? -1 : 1);
              }
            }}
          />
          <span role="status" title="Matching lines">
            {query
              ? matchCount
                ? `${matchIndex + 1}/${matchCount}`
                : 'No results'
              : ''}
          </span>
          <button
            type="button"
            className="chrome-icon-button"
            aria-label="Previous match"
            disabled={!matchCount}
            onClick={() => navigateMatch(-1)}
          >
            <ChevronUp size={14} />
          </button>
          <button
            type="button"
            className="chrome-icon-button"
            aria-label="Next match"
            disabled={!matchCount}
            onClick={() => navigateMatch(1)}
          >
            <ChevronDown size={14} />
          </button>
          <button
            type="button"
            className="chrome-icon-button"
            aria-label="Close diff search"
            onClick={closeFind}
          >
            <X size={14} />
          </button>
        </div>
      )}
      <div className="developer-diff-body">
        {mode === 'split' && (
          <div className="developer-git-diff-labels">
            {before && <span>Before</span>}
            {after && <span>After</span>}
          </div>
        )}
        {/* The focusable scroll region also exposes its native menu to keyboard users. */}
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
        <div
          ref={code}
          className="developer-git-diff-code"
          // Keyboard users need to focus this region to scroll through the file.
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
          role="region"
          aria-label="File diff"
          onContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
            menu();
          }}
          onKeyDown={(event) => {
            if (
              event.key === 'F7' &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.altKey
            ) {
              event.preventDefault();
              event.stopPropagation();
              navigateChange(event.shiftKey ? -1 : 1);
              return;
            }
            if (
              event.key === 'ContextMenu' ||
              (event.shiftKey && event.key === 'F10')
            ) {
              event.preventDefault();
              event.stopPropagation();
              menu();
            }
          }}
        >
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
              tokens={tokens[index]}
              renderGutter={({ change, side, renderDefault }) => {
                if (mode !== 'unified') return renderDefault();
                if (side === 'old') return null;
                return change.type === 'normal'
                  ? change.newLineNumber
                  : change.lineNumber;
              }}
              generateLineClassName={({ changes, defaultGenerate }) =>
                `${defaultGenerate()} ${changes.some((change) => change && changeStarts[index].has(getChangeKey(change))) ? 'developer-diff-change-start' : ''}`
              }
            >
              {(hunks) =>
                hunks.map((hunk) => <Hunk key={hunk.content} hunk={hunk} />)
              }
            </Diff>
          ))}
        </div>
        {menuError && <p role="alert">{menuError}</p>}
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
    </div>
  );
}
