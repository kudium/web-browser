import { activityDescription, type TabActivity } from './TabActivityRing';
import { useLayoutEffect, useRef } from 'react';
import type { IApp } from '../../types';
import type { TabThumbnail as Thumbnail } from '../../browser/tabThumbnails';
import { tabThumbnailIdentity } from '../../browser/tabThumbnails';
import type { PanelRect } from '../../browser/panelFrame';
import { PANEL_RADIUS } from '../../browser/panelFrame';
import type { NativeMenuItem } from '../../browser/nativeUi';
import { browser } from '../../browser/client';
import { loginProfileKey } from '../../utils/groups';
import { TabIcon } from './TabIcon';
import { TabThumbnail } from './TabThumbnail';

export interface MinimizedPageItem {
  tab: IApp;
  activity?: TabActivity;
  aiLabel?: string;
  title: string;
  url: string;
  thumbnail?: Thumbnail;
}
export type MinimizedPageAction = 'restore' | 'open' | 'dismiss' | 'close';

export const minimizedPageElement = (id: string) =>
  document.querySelector<HTMLElement>(
    `[data-minimized-page="${CSS.escape(id)}"]`,
  );

/** Pages set aside from a split, ready to return to their place. */
export function MinimizedPages({
  items,
  flying,
  onAction,
  onError,
}: {
  items: MinimizedPageItem[];
  /** The item whose preview is still in flight. */
  flying?: string;
  onAction: (tab: IApp, action: MinimizedPageAction) => void;
  onError: (error: unknown) => void;
}) {
  if (!items.length) return null;
  const menu = (tab: IApp) => {
    const choices: NativeMenuItem[] = [
      { id: 'restore', label: 'Restore to Split' },
      { id: 'open', label: 'Open on Its Own' },
      { type: 'separator' },
      { id: 'dismiss', label: 'Remove From Toolbar' },
      { id: 'close', label: 'Close Tab' },
    ];
    browser
      .nativeMenu(choices)
      .then((choice) => {
        if (choice) onAction(tab, choice as MinimizedPageAction);
        return null;
      })
      .catch(onError);
  };
  return (
    <div className="minimized-pages" role="group" aria-label="Minimized pages">
      {items.map(({ tab, title, url, thumbnail, activity, aiLabel }) => (
        <button
          key={tab.id}
          type="button"
          className="minimized-page"
          data-minimized-page={tab.id}
          data-flying={flying === tab.id || undefined}
          aria-label={`Restore ${title}`}
          aria-describedby={activityDescription(activity)}
          title={aiLabel ? `${title}\n${aiLabel}` : title}
          onClick={() => onAction(tab, 'restore')}
          onContextMenu={(event) => {
            event.preventDefault();
            menu(tab);
          }}
        >
          <TabThumbnail tab={tab} url={url} thumbnail={thumbnail} />
          <span className="minimized-page-badge" aria-hidden="true">
            <TabIcon tab={tab} activity={activity} />
          </span>
        </button>
      ))}
    </div>
  );
}
MinimizedPages.defaultProps = { flying: undefined };

export interface PageFlightState {
  item: MinimizedPageItem;
  panel: PanelRect;
  /** The page's place among the split's columns during the journey. */
  index: number;
  weights: readonly number[];
  direction: 'minimize' | 'restore';
  /** Where a restored page leaves from; a minimized page finds its new place. */
  tray?: PanelRect;
}
export const PAGE_FLIGHT_MS = 300;

/** One picture travelling between a panel and its toolbar preview. */
export function PageFlight({
  flight,
  onFinish,
}: {
  flight: PageFlightState;
  onFinish: () => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const finish = useRef(onFinish);
  finish.current = onFinish;
  const { item, panel, direction } = flight;
  useLayoutEffect(() => {
    const node = element.current;
    const tray =
      flight.tray ||
      minimizedPageElement(item.tab.id)?.getBoundingClientRect();
    if (!node || !tray || !panel.width) {
      finish.current();
      return undefined;
    }
    const scale = tray.width / panel.width;
    // Crop to the preview's shape instead of squashing the page.
    const crop = Math.max(0, panel.height - tray.height / scale);
    const frames = [
      {
        transform: 'translate(0, 0) scale(1)',
        clipPath: `inset(0 0 0 0 round ${PANEL_RADIUS}px)`,
        opacity: 1,
      },
      {
        transform: `translate(${tray.x - panel.x}px, ${tray.y - panel.y}px) scale(${scale})`,
        clipPath: `inset(0 0 ${crop}px 0 round ${6 / scale}px)`,
        opacity: 1,
      },
    ];
    const animation = node.animate(
      direction === 'minimize' ? frames : frames.reverse(),
      {
        duration: PAGE_FLIGHT_MS,
        easing: 'cubic-bezier(.4,0,.1,1)',
        fill: 'both',
      },
    );
    let live = true;
    animation.finished
      .then(() => {
        if (live) finish.current();
        return null;
      })
      .catch(() => {});
    return () => {
      live = false;
      animation.cancel();
    };
    // One flight object is one journey; later renders must not restart it.
  }, [flight]);
  const identity = tabThumbnailIdentity(loginProfileKey(item.tab), item.url);
  const image =
    identity && item.thumbnail?.identity === identity
      ? item.thumbnail.image
      : undefined;
  return (
    <div
      ref={element}
      className="page-flight"
      aria-hidden="true"
      style={{
        left: panel.x,
        top: panel.y,
        width: panel.width,
        height: panel.height,
      }}
    >
      {image ? <img src={image} alt="" /> : <TabIcon tab={item.tab} />}
    </div>
  );
}
