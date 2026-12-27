import { useCallback, useLayoutEffect, useState } from 'react';
import { browser } from '../../browser/client';
import type { SidebarPanelState } from '../../browser/sidebarPanels';
import {
  nativeSidebarPage,
  type SidebarPage,
} from '../../utils/hooks/useSidebarPages';
import { ASSISTANT_PANEL_NAMES } from './AssistantPanelHost';
import { panelChoices } from './SidebarPanels';
import { PinnedPanelTabs, usePanelPins } from './PinnedPanelTabs';

// One shared host owns Devices, Recent tabs, Autofill and page hooks. Keep
// their open tabs separate from the persisted list of physical columns.
export function useSidebarPageTabs({
  enabled,
  pages,
  active,
  state,
  devices,
  onOpenDevices,
  recent,
  open,
  close,
}: {
  enabled: boolean;
  pages: readonly SidebarPage[];
  active?: SidebarPage;
  state: SidebarPanelState;
  devices: boolean;
  onOpenDevices?: () => void;
  recent: boolean;
  open: (page: SidebarPage) => void;
  close?: (page: SidebarPage) => void;
}) {
  const pins = usePanelPins();
  const [visited, setVisited] = useState<string[]>([]);
  const [selected, setSelected] = useState('');
  const [requested, setRequested] = useState<string>();
  const sharedOpen = pages.includes('panels');
  useLayoutEffect(() => {
    if (!sharedOpen) {
      setVisited((previous) => (previous.length ? [] : previous));
      setSelected('');
      setRequested(undefined);
    }
  }, [sharedOpen]);
  const onPanelSelection = useCallback((id: string) => {
    setRequested(undefined);
    setSelected(id);
    if (id)
      setVisited((previous) =>
        previous.includes(id) ? previous : [...previous, id],
      );
  }, []);
  if (!enabled) return {};
  const catalog = panelChoices(state, devices, true, recent);
  const builtins = Object.entries({
    ...ASSISTANT_PANEL_NAMES,
    panels: 'Panels',
  }).map(([page, title]) => ({
    id: 'page:' + page,
    key: 'page:' + page,
    title,
    page: page as SidebarPage,
  }));
  const choices = [...builtins, ...catalog];
  const native = state.panels.map((info) => ({
    info,
    page: nativeSidebarPage(info),
  }));
  const shared = visited.filter((id) =>
    catalog.some((choice) => choice.id === id),
  );
  const tabFor = (page?: SidebarPage) =>
    page === 'panels'
      ? selected || 'page:panels'
      : native.find((item) => item.page === page)?.info.id || 'page:' + page;
  const opened = pages.flatMap((page) =>
    page === 'panels' && shared.length ? shared : [tabFor(page)],
  );
  const select = (id: string) => {
    if (id === 'devices' && onOpenDevices) return onOpenDevices();
    const builtin = builtins.find((item) => item.id === id);
    if (builtin) return open(builtin.page);
    const entry = native.find((item) => item.info.id === id);
    if (entry) {
      if (entry.page !== 'panels' && pages.includes(entry.page))
        open(entry.page);
      else
        void browser.sidebarPanels({ action: 'activate', id }).catch(() => {});
      return;
    }
    setRequested(id);
    open('panels');
  };
  const closeTab = (id: string) => {
    const builtin = builtins.find((item) => item.id === id);
    if (builtin) return close?.(builtin.page);
    const entry = native.find((item) => item.info.id === id);
    if (entry) {
      void browser.sidebarPanels({ action: 'close', id }).catch(() => {});
      if (entry.page !== 'panels') return close?.(entry.page);
    }
    const remaining = shared.filter((item) => item !== id);
    setVisited(remaining);
    if (!remaining.length) close?.('panels');
    else if (selected === id) {
      const next = remaining.at(-1)!;
      if (active === 'panels') select(next);
      else setRequested(next);
    }
  };
  return {
    closeSelected:
      selected && sharedOpen ? () => closeTab(selected) : undefined,
    deviceTabOpen: shared.includes('devices'),
    requestedPanel: requested,
    onPanelSelection,
    tabs: (
      <PinnedPanelTabs
        choices={choices}
        selected={tabFor(active)}
        pins={pins}
        opened={opened}
        onSelect={select}
        onClose={closeTab}
      />
    ),
  };
}
