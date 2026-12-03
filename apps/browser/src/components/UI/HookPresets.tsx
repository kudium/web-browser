/* eslint-disable react/require-default-props */
import { useState } from 'react';
import {
  Check,
  ChevronDown,
  Code2,
  Palette,
  PanelTop,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { EmptyState } from './EmptyState';
import { Button, Dialog, TextField } from '@radix-ui/themes';
import { HookExamples } from './HookExamples';
import type { HookStage } from '../../browser/hookExamples';
import { HookAISetup } from './HookAISetup';
import { hookExamples, HookExample } from '../../browser/hookExamples';

const descriptions: Record<string, string> = {
  'battery-toast':
    'Read battery status and show a browser toast with an action and custom closing time.',
  'dark-mode': 'A dark theme for pages without one. Results vary by site.',
  'accent-colors': 'Change link and control colors.',
  'panel-markdown': 'Render formatted output in the shared sidebar.',
  'panel-table': 'Inspect page links in a full-width output table.',
  'panel-json':
    'Inspect structured page data without injecting a page overlay.',
  'panel-status': 'Publish status updates and a reusable Refresh action.',
  'panel-media':
    'Browse page images, videos and audio with local thumbnails, source links and paging.',
  'panel-html':
    'Build a sandboxed dashboard with retained inputs and hook actions.',
  'auto-scroll': 'A floating scroll control, with pause and Escape support.',
  'image-urls':
    'Show source links beneath images, including newly loaded images.',
  'page-activity': 'Record the page in Activity on each load or route change.',
  'layout-outlines': 'Outline page elements to inspect their layout.',
  'page-note': 'Save a linked page summary to Notes.',
  starting: 'A starting point for code that runs before page load.',
  reading: 'More comfortable spacing for articles.',
  'reduce-motion': 'Reduce page animations and transitions.',
  'decoration-space-widgets':
    'Interactive calendar and timezone widgets with a browser-owned Show tabs control.',
  'decoration-space':
    'Paint a quiet garden over the sidebar; hover restores your tabs.',
  'decoration-glutton':
    'A silent, mischievous cat with crumbs, naps and playful gestures.',
  'appearance-forest': 'A forest-colored app frame and panel backgrounds.',
  'appearance-image': 'Add a local image to panel backgrounds.',
};

const searchableExamples = hookExamples.map((item) => ({
  ...item,
  description:
    descriptions[item.id] ||
    `${item.stage === 'css' ? 'CSS' : item.stage === 'before' ? 'Before load' : 'After load'} example`,
}));

export function HookPresets({
  disabled,
  stage,
  source,
  canRun,
  onInsert,
  onEnable,
  onAsk,
  workspaceOnly = false,
}: {
  disabled: boolean;
  stage: HookStage;
  source: string;
  canRun: boolean;
  onInsert: (exampleSource: string, targetStage?: HookStage) => void;
  onEnable?: (example: HookExample) => void;
  onAsk?: (outcome: string) => void;
  workspaceOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState('dark-mode');
  const [query, setQuery] = useState('');
  const [accent, setAccent] = useState('#5aaca8');
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const visible = searchableExamples.filter((item) =>
    (!workspaceOnly || /^(appearance|decoration)-/.test(item.id)) && terms.every((term) =>
      `${item.name} ${item.description} ${item.stage}`
        .toLowerCase()
        .includes(term),
    ),
  );
  const example = visible.find((item) => item.id === selected) || visible[0];
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setQuery('');
      }}
    >
      <Dialog.Trigger>
        <Button size="1" variant="ghost" color="gray" disabled={disabled}>
          Examples <ChevronDown size={12} aria-hidden="true" />
        </Button>
      </Dialog.Trigger>
      <Dialog.Content className="hook-presets-dialog" maxWidth="440px" size="2">
        <Dialog.Title size="3">Hook examples</Dialog.Title>
        <Dialog.Description size="2">
          {workspaceOnly ? 'Choose a browser or space design.' : 'Choose a page, panel or sidebar design.'}
        </Dialog.Description>
        <TextField.Root
          size="2"
          type="search"
          aria-label="Search hook examples"
          placeholder="Search examples…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        >
          <TextField.Slot>
            <Search size={15} aria-hidden="true" />
          </TextField.Slot>
          {query && (
            <TextField.Slot>
              <button
                type="button"
                className="hook-preset-clear"
                aria-label="Clear example search"
                onClick={() => setQuery('')}
              >
                <X size={14} />
              </button>
            </TextField.Slot>
          )}
        </TextField.Root>
        <div className="hook-preset-count" role="status">
          {visible.length} {visible.length === 1 ? 'example' : 'examples'}
        </div>
        <div className="hook-preset-list" aria-label="Hook examples">
          {visible.map((item) => {
            const Icon = item.id.startsWith('appearance-')
              ? Palette
              : item.id.startsWith('decoration-')
                ? Sparkles
                : item.id.startsWith('panel-')
                  ? PanelTop
                  : Code2;
            return (
              <button
                type="button"
                key={item.id}
                aria-label={item.name}
                aria-pressed={example?.id === item.id}
                onClick={() => setSelected(item.id)}
              >
                <Icon
                  size={18}
                  className="hook-preset-icon"
                  aria-hidden="true"
                />
                <div className="hook-preset-copy">
                  <strong>
                    {item.name.replace(
                      /^(Panel|Appearance|Decoration|Sidebar space): /,
                      '',
                    )}
                  </strong>
                  <span title={item.description}>{item.description}</span>
                </div>
                {example?.id === item.id && (
                  <Check
                    size={15}
                    className="hook-preset-check"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
          {!visible.length && (
            <EmptyState
              className="hook-preset-empty"
              title="No matching examples"
              description="Try a different name or keyword."
            />
          )}
        </div>
        {example?.id === 'decoration-space' && (
          <p className="hook-preset-hint">
            Move onto the web page for 4 seconds to see the garden. Hover over
            the sidebar to restore your tabs.
          </p>
        )}
        {example?.id === 'accent-colors' && (
          <TextField.Root
            aria-label="Accent color"
            value={accent}
            onChange={(event) => setAccent(event.target.value)}
            placeholder="#5aaca8"
          />
        )}
        <div className="hook-preset-tools">
          {onAsk && (
            <HookAISetup
              disabled={disabled}
              onAsk={(outcome) => {
                onAsk(outcome);
                setOpen(false);
              }}
            />
          )}
          <HookExamples
            stage={stage}
            source={source}
            disabled={disabled}
            onInsert={(code) => {
              onInsert(code);
              setOpen(false);
            }}
          />
          <Button asChild size="1" variant="ghost" color="gray">
            <a
              href="https://browser.kudium.com/tutorials/website-hooks"
              target="_blank"
              rel="noreferrer"
            >
              Help
            </a>
          </Button>
        </div>
        <div className="site-hook-enable-actions">
          <Dialog.Close>
            <Button size="1" color="gray" variant="soft">
              Cancel
            </Button>
          </Dialog.Close>
          <Button
            size="1"
            color="gray"
            variant="soft"
            disabled={
              disabled ||
              !example ||
              (example?.id === 'accent-colors' &&
                !/^#[\da-f]{6}$/i.test(accent))
            }
            onClick={() => {
              if (!example) return;
              onInsert(
                example.id === 'accent-colors'
                  ? example.source.replaceAll('#a855f7', accent)
                  : example.source,
                example.stage,
              );
              setOpen(false);
            }}
          >
            Insert code
          </Button>
          {onEnable && (
            <Button
              size="1"
              disabled={
                disabled ||
                !example ||
                !canRun ||
                (example?.id === 'accent-colors' &&
                  !/^#[\da-f]{6}$/i.test(accent))
              }
              onClick={() => {
                if (!example) return;
                onEnable({
                  ...example,
                  source:
                    example.id === 'accent-colors'
                      ? example.source.replaceAll('#a855f7', accent)
                      : example.source,
                });
                setOpen(false);
              }}
            >
              Enable &amp; run
            </Button>
          )}
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}
