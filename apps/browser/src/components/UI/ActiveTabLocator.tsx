import { activityDescription, type TabActivity } from './TabActivityRing';
import { useLayoutEffect, useState, type RefObject } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { IApp } from '../../types';
import { TabIcon } from './TabIcon';

type Direction = 'above' | 'below';

/** Observe only the selected row. Scroll/resize/expansion work is coalesced per frame. */
export function ActiveTabLocator({ tab, activity, aiLabel, groupId, list, onReveal }: {
  tab: IApp;
  activity?: TabActivity;
  aiLabel?: string;
  groupId: string;
  list: RefObject<HTMLElement | null>;
  onReveal: () => void;
}) {
  const [location, setLocation] = useState<{ tabId: string; direction: Direction }>();
  useLayoutEffect(() => {
    const root = list.current;
    if (!root || tab.favorite || tab.tabFavorite) return undefined;
    const owner = root.ownerDocument.defaultView!;
    let frame: number | undefined;
    let observed: HTMLElement | undefined;
    const resize = new ResizeObserver(() => schedule());
    const update = () => {
      frame = undefined;
      const groupRow = root.querySelector<HTMLElement>(`[data-sidebar-group-id="${CSS.escape(groupId)}"]`);
      const row = root.querySelector<HTMLElement>(`[data-sidebar-tab-id="${CSS.escape(tab.id)}"]`) || groupRow;
      if (observed !== row) {
        if (observed) resize.unobserve(observed);
        observed = row || undefined;
        if (observed) resize.observe(observed);
      }
      const viewport = root.getBoundingClientRect();
      const bounds = row?.getBoundingClientRect();
      const visible = !!row && !row.closest('[inert], [aria-hidden="true"]') &&
        !!bounds?.height && bounds.top >= viewport.top - 1 && bounds.bottom <= viewport.bottom + 1;
      const anchor = bounds?.height ? bounds : groupRow?.getBoundingClientRect();
      const direction: Direction = anchor?.height && anchor.top < viewport.top - 1 ? 'above' : 'below';
      setLocation(previous => visible ? undefined :
        previous?.tabId === tab.id && previous.direction === direction ? previous : {tabId:tab.id,direction});
    };
    function schedule() {
      if (frame === undefined) frame = owner.requestAnimationFrame(update);
    }
    const mutations = new MutationObserver(schedule);
    mutations.observe(root, {childList:true, subtree:true, attributes:true,
      attributeFilter:['data-expanded', 'data-collapsed', 'aria-hidden', 'inert']});
    resize.observe(root);
    root.addEventListener('scroll', schedule, {passive:true});
    root.addEventListener('transitionend', schedule);
    root.addEventListener('transitioncancel', schedule);
    update();
    return () => {
      if (frame !== undefined) owner.cancelAnimationFrame(frame);
      root.removeEventListener('scroll', schedule);
      root.removeEventListener('transitionend', schedule);
      root.removeEventListener('transitioncancel', schedule);
      mutations.disconnect();
      resize.disconnect();
    };
  }, [tab.id, tab.favorite, tab.tabFavorite, groupId, list]);
  if (tab.favorite || tab.tabFavorite || !location || location.tabId !== tab.id) return null;
  const Chevron = location.direction === 'above' ? ChevronUp : ChevronDown;
  const label = `Show active tab: ${tab.customName || tab.name}`;
  return (
    <button type="button" className="active-tab-locator" data-direction={location.direction}
      aria-label={label} aria-describedby={activityDescription(activity)} title={aiLabel ? `${label}\n${aiLabel}` : label} onClick={onReveal}>
      <TabIcon tab={tab} activity={activity} />
      <Chevron size={10} aria-hidden="true" />
    </button>
  );
}
