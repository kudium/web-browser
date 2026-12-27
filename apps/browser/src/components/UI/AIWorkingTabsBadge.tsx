/* Optional activity details use parameter defaults. */
/* eslint-disable react/require-default-props */
import {
  cloneElement,
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactElement,
} from 'react';
import { Popover } from '@radix-ui/themes';
import { Popover as PrimitivePopover } from 'radix-ui';
import {
  LoaderCircle,
  MessageCircle,
  ScrollText,
  Smartphone,
  Sparkles,
  Square,
} from 'lucide-react';
import { AppIcon } from './AppIcon/AppIcon';
import { PanelPopoverContent } from './PanelDialog';
import { TabThumbnail } from './TabThumbnail';
import type { IApp } from '../../types';
import type { TabThumbnail as Thumbnail } from '../../browser/tabThumbnails';

export interface AIWorkingTab {
  id: string;
  name: string;
  icon?: string;
  tab?: IApp;
  url?: string;
  thumbnail?: Thumbnail;
  agentName?: string;
  agentIds?: string[];
  conversationId?: string;
  active?: boolean;
  waitingForReply?: boolean;
  /** Work inside a built-in panel instead of a tab. */
  panel?: 'devices';
}

export function AIWorkingTabsBadge({
  tabs,
  activeTabId,
  waitingForReply = false,
  onSelect,
  onStop,
  onViewActivityLog,
  children,
}: {
  tabs: AIWorkingTab[];
  activeTabId?: string;
  waitingForReply?: boolean;
  onSelect: (id: string) => void;
  onStop?: (tab: AIWorkingTab) => Promise<void>;
  onViewActivityLog?: () => void;
  children?: ReactElement<HTMLAttributes<HTMLButtonElement>>;
}) {
  const [open, setOpen] = useState(false);
  const [stopping, setStopping] = useState<Set<string>>(() => new Set());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pinned = useRef(false);
  const hovering = useRef(false);
  const close = () => {
    clearTimeout(timer.current);
    setOpen(false);
    pinned.current = false;
  };
  const enter = () => {
    hovering.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(true), 180);
  };
  const leave = () => {
    hovering.current = false;
    clearTimeout(timer.current);
    if (!pinned.current) timer.current = setTimeout(() => setOpen(false), 160);
  };
  useEffect(() => {
    window.addEventListener('blur', close);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener('blur', close);
    };
  }, []);
  useEffect(() => {
    if (!tabs.length && !waitingForReply) close();
  }, [tabs.length, waitingForReply]);
  const kind = tabs.some((tab) => tab.panel) ? 'page' : 'tab';
  const working =
    !waitingForReply &&
    tabs.some((tab) => tab.active || tab.id === activeTabId);
  if (!tabs.length && !waitingForReply) return children || null;
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (!children) pinned.current = next;
        setOpen(next);
      }}
    >
      {children ? (
        <PrimitivePopover.Anchor asChild>
          {cloneElement(children, {
            onPointerEnter: (event) => {
              children.props.onPointerEnter?.(event);
              if (event.pointerType !== 'touch') enter();
            },
            onPointerLeave: (event) => {
              children.props.onPointerLeave?.(event);
              leave();
            },
            onClick: (event) => {
              close();
              children.props.onClick?.(event);
            },
            onKeyDown: (event) => {
              children.props.onKeyDown?.(event);
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                pinned.current = true;
                setOpen(true);
              }
              if (event.key === 'Escape') close();
            },
          })}
        </PrimitivePopover.Anchor>
      ) : (
        <Popover.Trigger>
          <button
            type="button"
            className="ai-working-tabs-banner"
            data-working={working || undefined}
            data-waiting={waitingForReply || undefined}
            title={
              waitingForReply
                ? 'AI needs your reply'
                : `Active AI (${tabs.length})`
            }
            aria-label={
              waitingForReply
                ? 'AI needs your reply'
                : `View active AI (${tabs.length})`
            }
          >
            {waitingForReply ? (
              <MessageCircle size={13} aria-hidden="true" />
            ) : working ? (
              <LoaderCircle
                size={13}
                className="loading-spinner"
                aria-hidden="true"
              />
            ) : (
              <Sparkles size={13} aria-hidden="true" />
            )}
            <span className="ai-working-tabs-label">
              {waitingForReply ? 'Needs your reply' : 'Active AI'}
            </span>
            <span className="ai-working-tabs-count" aria-hidden="true">
              {tabs.length > 99 ? '99+' : tabs.length}
            </span>
          </button>
        </Popover.Trigger>
      )}
      <PanelPopoverContent
        className="ai-working-tabs-popover"
        side={children ? 'bottom' : 'top'}
        align="end"
        sideOffset={8}
        aria-label="Active AI"
        onPointerEnter={() => {
          hovering.current = true;
          clearTimeout(timer.current);
        }}
        onPointerLeave={leave}
        onFocusCapture={() => {
          if (!hovering.current) pinned.current = true;
        }}
        onOpenAutoFocus={(event) => {
          if (children && !pinned.current) event.preventDefault();
        }}
        onCloseAutoFocus={(event) => {
          // Closing activity is informational and must never request focus.
          // Disable Radix's default restoration as well as explicit restoration.
          event.preventDefault();
          pinned.current = false;
        }}
      >
        <div className="ai-working-tabs-heading">
          <strong>Active AI</strong>
          <span>
            {tabs.length} {kind + (tabs.length === 1 ? '' : 's')}
          </span>
        </div>
        <div className="ai-working-tabs-list">
          {tabs.map((tab) => (
            <div
              className="ai-working-tab-row"
              data-active={tab.active || tab.id === activeTabId || undefined}
              key={tab.id}
            >
              <button
                type="button"
                className="ai-working-tab-open"
                aria-label={`Open ${tab.name}`}
                onClick={() => {
                  pinned.current = false;
                  close();
                  onSelect(tab.id);
                }}
              >
                {tab.tab ? (
                  <span className="ai-working-tab-preview">
                    <TabThumbnail
                      tab={tab.tab}
                      url={tab.url || tab.tab.url}
                      thumbnail={tab.thumbnail}
                    />
                  </span>
                ) : tab.panel ? (
                  <span className="ai-working-tab-panel">
                    <Smartphone size={16} aria-hidden="true" />
                  </span>
                ) : (
                  <AppIcon
                    icon={tab.icon || ''}
                    title={tab.name}
                    url={tab.url}
                  />
                )}
                <span className="ai-working-tab-details">
                  <span className="ai-working-tab-title">{tab.name}</span>
                  <span
                    className="ai-working-tab-status"
                    data-active={
                      tab.active || tab.id === activeTabId || undefined
                    }
                  >
                    {(tab.waitingForReply ?? waitingForReply)
                      ? tab.panel
                        ? 'Waiting for your review'
                        : 'Waiting for your reply'
                      : tab.agentName ||
                        (tab.id === activeTabId
                          ? 'Active now'
                          : 'Used in this run')}
                  </span>
                </span>
              </button>
              <span
                className="ai-working-tab-actions"
                data-stoppable={
                  (!!onStop && !!tab.agentIds?.length) || undefined
                }
              >
                {!(tab.waitingForReply ?? waitingForReply) &&
                  (tab.active || tab.id === activeTabId) && (
                    <LoaderCircle
                      size={13}
                      className="ai-working-tab-indicator loading-spinner"
                      aria-label="Working"
                    />
                  )}
                {onStop && !!tab.agentIds?.length && (
                  <button
                    type="button"
                    className="ai-working-tab-stop chrome-icon-button workspace-row-action"
                    aria-label={`Stop AI on ${tab.name}`}
                    title={`Stop ${tab.agentName || 'AI'} browser work`}
                    disabled={stopping.has(tab.id)}
                    onClick={async (event) => {
                      event.stopPropagation();
                      setStopping((previous) => new Set(previous).add(tab.id));
                      try {
                        await onStop(tab);
                      } finally {
                        setStopping((previous) => {
                          const next = new Set(previous);
                          next.delete(tab.id);
                          return next;
                        });
                      }
                    }}
                  >
                    {stopping.has(tab.id) ? (
                      <LoaderCircle
                        size={13}
                        className="loading-spinner"
                        aria-label="Stopping"
                      />
                    ) : (
                      <Square
                        size={12}
                        fill="currentColor"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                )}
              </span>
            </div>
          ))}
        </div>
        {onViewActivityLog && (
          <button
            type="button"
            className="ai-working-tabs-log"
            onClick={() => {
              close();
              onViewActivityLog();
            }}
          >
            <ScrollText size={14} aria-hidden="true" />
            View Activity log
          </button>
        )}
      </PanelPopoverContent>
    </Popover.Root>
  );
}
