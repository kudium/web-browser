import { useEffect, useRef, useState } from 'react';
import { Popover } from '@radix-ui/themes';
import type { BrowserState, IApp } from '../../types';
import type { TabThumbnail as Thumbnail } from '../../browser/tabThumbnails';
import { TabThumbnail } from './TabThumbnail';
import { tabGroupLabel } from '../../utils/tabTooltip';
import { favoriteTilePreviewPlacement, isFavoriteIconTile } from '../../utils/favoritePreviewAnchor';

export const TAB_HOVER_PREVIEW_DELAY = 180;
type Target = { id: string; anchor: HTMLElement };

/** One delegated hover listener and popup for every tab in the workspace. */
export function TabHoverPreview({
  enabled,
  blocked,
  scope,
  tabs,
  states,
  thumbnails,
  isAllowed,
  aiLabelFor,
}: {
  enabled: boolean;
  blocked: boolean;
  scope: string;
  tabs: IApp[];
  states: Record<string, BrowserState>;
  thumbnails: Record<string, Thumbnail>;
  aiLabelFor?: (tab: IApp) => string | undefined;
  isAllowed: (tab: IApp) => boolean;
}) {
  const [target, setTarget] = useState<Target>();
  const latest = useRef({ tabs, isAllowed });
  latest.current = { tabs, isAllowed };
  const close = () => setTarget(undefined);
  useEffect(() => {
    setTarget(undefined);
    if (!enabled || blocked) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let candidate: HTMLElement | undefined;
    const cancel = () => {
      clearTimeout(timer);
      candidate = undefined;
      setTarget(undefined);
    };
    const anchorFor = (node: EventTarget | null) =>
      node instanceof Element
        ? node.closest<HTMLElement>('[data-tab-hover-id]')
        : null;
    const enter = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const anchor = anchorFor(event.target);
      if (
        !anchor ||
        anchor === candidate ||
        !anchor.closest('.workspace') ||
        (event.relatedTarget instanceof Node &&
          anchor.contains(event.relatedTarget))
      )
        return;
      cancel();
      candidate = anchor;
      timer = setTimeout(() => {
        const id = anchor.dataset.tabHoverId;
        const tab = latest.current.tabs.find((item) => item.id === id);
        if (
          candidate === anchor &&
          anchor.isConnected &&
          tab &&
          latest.current.isAllowed(tab)
        )
          setTarget({ id: tab.id, anchor });
      }, TAB_HOVER_PREVIEW_DELAY);
    };
    const leave = (event: PointerEvent) => {
      if (
        candidate &&
        event.target instanceof Node &&
        candidate.contains(event.target) &&
        !(
          event.relatedTarget instanceof Node &&
          candidate.contains(event.relatedTarget)
        )
      )
        cancel();
    };
    document.addEventListener('pointerover', enter);
    document.addEventListener('pointerout', leave);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', cancel, true);
    document.addEventListener('scroll', cancel, true);
    window.addEventListener('blur', cancel);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerover', enter);
      document.removeEventListener('pointerout', leave);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', cancel, true);
      document.removeEventListener('scroll', cancel, true);
      window.removeEventListener('blur', cancel);
    };
  }, [enabled, blocked, scope]);
  const tab = target && tabs.find((item) => item.id === target.id);
  if (
    !enabled ||
    blocked ||
    !target?.anchor.isConnected ||
    !tab ||
    !isAllowed(tab)
  )
    return null;
  const state = states[tab.id];
  const aiLabel = aiLabelFor?.(tab);
  // Favorites icon tiles preview beside the sidebar so the popup never covers
  // neighbouring favorites or the group list below them.
  const tile = isFavoriteIconTile(target.anchor)
    ? favoriteTilePreviewPlacement(target.anchor, 240)
    : undefined;
  const side = tile?.side ?? (target.anchor.closest('.horizontal-tabs') ? 'bottom' : 'right');
  return (
    <Popover.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Popover.Anchor virtualRef={{ current: tile?.anchor ?? target.anchor }} />
      <Popover.Content
        className="tab-hover-preview"
        role="tooltip"
        side={side}
        align="start"
        sideOffset={6}
        collisionPadding={8}
        size="1"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <div className="tab-hover-preview-image">
          <TabThumbnail
            tab={tab}
            url={state?.url || tab.url}
            thumbnail={thumbnails[tab.id]}
          />
        </div>
        <div className="tab-hover-preview-title">
          {tab.customName || state?.title || tab.name || tab.url}
        </div>
        {aiLabel && <div className="tab-hover-preview-agent">{aiLabel}</div>}
        {tabGroupLabel(tab) && (
          <div className="tab-hover-preview-group">{tabGroupLabel(tab)}</div>
        )}
      </Popover.Content>
    </Popover.Root>
  );
}
