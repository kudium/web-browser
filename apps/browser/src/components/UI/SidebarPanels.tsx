import { Button, Popover } from '@radix-ui/themes';
import { DevicesPanel } from './DevicesPanel';
import type { SidebarPage } from '../../utils/hooks/useSidebarPages';
import {
  useLayoutEffect,
  useEffectEvent,
  useRef,
  useEffect,
  useState,
  useContext,
  type ReactNode,
} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  SquareStack,
  LocateFixed,
  CircleAlert,
  ArrowUpRight,
  History,
  Smartphone,
  KeyRound,
} from 'lucide-react';
import { browser } from '../../browser/client';
import {
  RECENT_TABS_PANEL_ID,
  rememberedBuiltinPanel,
  SIDEBAR_PANEL_SELECTION_KEY,
} from '../../browser/sidebarPanels';
import { RecentTabsPanel, type RecentTabsSource } from './RecentTabsPanel';
import {
  AssistantPanelWindowContext,
  useAssistantPanelVisible,
} from './AssistantPanelContext';
import type { SidebarPanelState } from '../../browser/sidebarPanels';
import { AssistantPageHeader } from './AssistantPageHeader';
import { ChromeIconButton } from './ChromeIconButton';
import { GroupPicker } from './GroupPicker';
import { EmptyState } from './EmptyState';
import { useAppList } from '../../utils/hooks/useAppList';
import {
  CURRENT_HOOK_PAGE,
  type PanelHookList,
  type PanelHookChoice,
} from '../../browser/hookMarketplace';
import { HookIcon } from './HookIcon';
import { HOOKS_CHANGED, OPEN_HOOK_MARKETPLACE } from './HookMarketplaceDialog';
import { PinnedPanelTabs, usePanelPins } from './PinnedPanelTabs';

export function panelChoices(state: SidebarPanelState, hasDevices: boolean, hasAutofill: boolean, hasRecent: boolean) {
  return [
    ...(hasDevices ? [{ id: 'devices', key: 'devices', title: 'Devices' }] : []),
    ...(hasAutofill
      ? [{ id: 'autofill', key: 'autofill', title: 'Autofill' }]
      : []),
    ...(hasRecent
      ? [
          {
            id: RECENT_TABS_PANEL_ID,
            key: RECENT_TABS_PANEL_ID,
            title: 'Recent tabs',
          },
        ]
      : []),
    ...state.panels.map((item) => ({
      id: item.id,
      key: item.key || item.id,
      title: item.title,
    })),
  ];
}

/** Shared slot for isolated native feature content; geometry belongs to this shell. */
export function SidebarPanels({
  state,
  active,
  retained = active,
  sharedTabs = false,
  deviceTabOpen = true,
  requestedPanel,
  onPanelSelection,
  onClose,
  layoutVersion,
  panel,
  recentTabs,
  renderAutofill,
  deviceRequest,
  onOpenDevices,
  onOpenAutofill,
  onOpenRecentTabs,
  autofillRequest = 0,
  recentTabsRequest = 0,
}: {
  state: SidebarPanelState;
  active: boolean;
  retained?: boolean;
  sharedTabs?: boolean;
  deviceTabOpen?: boolean;
  requestedPanel?: string;
  onPanelSelection?: (id: string) => void;
  onClose: () => void;
  layoutVersion?: string;
  panel?: SidebarPage;
  recentTabs?: RecentTabsSource;
  renderAutofill?: (
    renderHeader: (children: ReactNode) => ReactNode,
    active: boolean,
  ) => ReactNode;
  /** Native columns reveal built-in content in the existing React panel host. */
  deviceRequest?: number;
  onOpenDevices?: () => void;
  onOpenAutofill?: () => void;
  onOpenRecentTabs?: () => void;
  autofillRequest?: number;
  recentTabsRequest?: number;
}) {
  const hostPlacement = useContext(AssistantPanelWindowContext);
  const hostVisible = useAssistantPanelVisible();
  const [recentSelected, setRecentSelected] = useState(() => {
    if (!recentTabs) return false;
    try {
      const saved = localStorage.getItem(SIDEBAR_PANEL_SELECTION_KEY);
      return saved === RECENT_TABS_PANEL_ID || (!saved && !state.activeId);
    } catch {
      return !state.activeId;
    }
  });
  const [autofillSelected, setAutofillSelected] = useState(() => {
    try {
      return (
        !!renderAutofill &&
        localStorage.getItem(SIDEBAR_PANEL_SELECTION_KEY) === 'autofill'
      );
    } catch {
      return false;
    }
  });
  const [autofillVisited, setAutofillVisited] = useState(autofillSelected);
  const hasDevices = deviceRequest !== undefined || !!onOpenDevices;
  const [devicesSelected, setDevicesSelected] = useState(() => {
    try { return deviceRequest !== undefined && localStorage.getItem(SIDEBAR_PANEL_SELECTION_KEY) === 'devices'; }
    catch { return false; }
  });
  const showDevices = deviceRequest !== undefined && devicesSelected;
  const devicesVisible = showDevices && (active || !!hostPlacement?.floating) && hostVisible;
  const keepDevices = deviceRequest !== undefined && ((retained && deviceTabOpen) || !!hostPlacement?.floating);
  const [devicesVisited, setDevicesVisited] = useState(false);
  useEffect(() => {
    if (!keepDevices || devicesVisible) setDevicesVisited(devicesVisible);
  }, [keepDevices, devicesVisible]);
  // Request counters outlive the host. A remount must not replay old clicks
  // in effect order over the preference recorded by the most recent choice.
  const [restoreSelection] = useState(() => {
    try { return !!localStorage.getItem(SIDEBAR_PANEL_SELECTION_KEY); }
    catch { return false; }
  });
  const lastDeviceRequest = useRef(restoreSelection ? deviceRequest ?? 0 : 0);
  useEffect(() => {
    if (!deviceRequest || deviceRequest <= lastDeviceRequest.current) return;
    lastDeviceRequest.current = deviceRequest;
    setDevicesSelected(true);
    setAutofillSelected(false);
    setRecentSelected(false);
  }, [deviceRequest]);
  useEffect(() => {
    if (showDevices) {
      try { localStorage.setItem(SIDEBAR_PANEL_SELECTION_KEY, 'devices'); } catch { /* Optional preference. */ }
    }
  }, [showDevices]);
  const lastAutofillRequest = useRef(restoreSelection ? autofillRequest : 0);
  const lastRecentTabsRequest = useRef(restoreSelection ? recentTabsRequest : 0);
  useEffect(() => {
    if (autofillRequest <= lastAutofillRequest.current) return;
    lastAutofillRequest.current = autofillRequest;
    setDevicesSelected(false);
    setAutofillSelected(true);
    setRecentSelected(false);
    try { localStorage.setItem(SIDEBAR_PANEL_SELECTION_KEY, 'autofill'); } catch { /* Optional preference. */ }
    setAutofillVisited(true);
  }, [autofillRequest]);
  useEffect(() => {
    if (!recentTabs || recentTabsRequest <= lastRecentTabsRequest.current) return;
    lastRecentTabsRequest.current = recentTabsRequest;
    setDevicesSelected(false);
    setAutofillSelected(false);
    setRecentSelected(true);
    try { localStorage.setItem(SIDEBAR_PANEL_SELECTION_KEY, RECENT_TABS_PANEL_ID); } catch { /* Optional preference. */ }
  }, [recentTabsRequest, recentTabs]);
  const hasAutofill = !!renderAutofill || !!onOpenAutofill;
  const hasRecent = !!recentTabs || !!onOpenRecentTabs;
  const showAutofill = !!renderAutofill && autofillSelected;
  const showRecent =
    !showDevices && !showAutofill && !!recentTabs && (recentSelected || !state.activeId);
  const nativeRequest = useRef(state.openRequest);
  useEffect(() => {
    if (state.openRequest <= nativeRequest.current) return;
    nativeRequest.current = state.openRequest;
    if (state.automaticHook && rememberedBuiltinPanel()) return;
    if (state.activeId) {
      if (hostPlacement?.floating) hostPlacement.toggle();
      setDevicesSelected(false);
      setRecentSelected(false);
      setAutofillSelected(false);
      const choice = state.panels.find((panel) => panel.id === state.activeId);
      if (recentTabs && choice && !state.automaticHook) {
        try {
          localStorage.setItem(
            SIDEBAR_PANEL_SELECTION_KEY,
            choice.key || choice.id,
          );
        } catch {
          /* Optional preference. */
        }
      }
    }
  }, [
    state.automaticHook,
    state.openRequest,
    state.activeId,
    state.panels,
    recentTabs,
    hostPlacement,
  ]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerTrigger = useRef<HTMLButtonElement>(null);
  const [canInstallHooks] = useState(() =>
    !!window.electron?.hookMarketplace &&
    !new URLSearchParams(window.location.search).has('private'),
  );
  const [hookList, setHookList] = useState<PanelHookList>();
  const [hookError, setHookError] = useState('');
  const [loadingHooks, setLoadingHooks] = useState(false);
  const { appList, lastIndex } = useAppList();
  const currentPage = appList[lastIndex];
  const pageId = currentPage?.id;
  const pageURL = currentPage?.url;
  useEffect(() => {
    if (pickerOpen) setHookError('');
    setHookList(undefined);
    setLoadingHooks(false);
    if (!pickerOpen || !pageId || !window.electron?.hookMarketplace) return;
    let revision = 0;
    const refresh = async () => {
      const request = ++revision;
      setLoadingHooks(true);
      try {
        const result: PanelHookList = await window.electron.hookMarketplace.request({
          action: 'panel-hooks', id: CURRENT_HOOK_PAGE,
        });
        if (revision === request) {
          setHookList(result);
          setHookError('');
        }
      } catch (error) {
        if (revision === request) {
          setHookList(undefined);
          setHookError(String(error).replace(/^Error: /, ''));
        }
      } finally {
        if (revision === request) setLoadingHooks(false);
      }
    };
    void refresh();
    window.addEventListener(HOOKS_CHANGED, refresh);
    return () => {
      revision++;
      window.removeEventListener(HOOKS_CHANGED, refresh);
    };
  }, [pickerOpen, pageId, pageURL]);
  const manageHook = (choice: PanelHookChoice) => {
    void window.electron.hookMarketplace.request(choice.preferences ? { action: 'global-preferences' } : {
      action: 'global-editor-open', id: CURRENT_HOOK_PAGE,
      hookId: choice.id, allGroups: choice.allGroups,
    }).catch(error => setHookError(String(error)));
  };
  const slot = useRef<HTMLDivElement>(null);
  const restoredTarget = useRef(false);
  const layoutUpdate = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    if (restoredTarget.current || !state.targets?.length) return;
    restoredTarget.current = true;
    try {
      const saved = localStorage.getItem('kudium-sidebar-panel-target');
      if (saved && state.targets.some((target) => target.id === saved))
        void browser
          .sidebarPanels({ action: 'target', groupId: saved })
          .catch(() => {});
    } catch {
      /* Optional target preference. */
    }
  }, [state.targets]);
  useLayoutEffect(() => {
    const id = state.activeId;
    if (!id) return undefined;
    const element = slot.current;
    let frame = 0;
    let lastLayout = '';
    const update = () => {
      const rect = element?.getBoundingClientRect();
      let bounds =
        active &&
        !showDevices &&
        !showRecent &&
        !showAutofill &&
        !state.floating &&
        rect &&
        rect.width > 0 &&
        rect.height > 0
          ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
          : null;
      // Clip native content to the scrolling panel area, not just the window.
      const scroller = element?.closest('.ai-sidebar-multi');
      if (bounds && scroller) {
        const area = scroller.getBoundingClientRect();
        const x = Math.max(bounds.x, area.left),
          y = Math.max(bounds.y, area.top);
        const right = Math.min(bounds.x + bounds.width, area.right),
          bottom = Math.min(bounds.y + bounds.height, area.bottom);
        bounds =
          right > x && bottom > y
            ? { x, y, width: right - x, height: bottom - y }
            : null;
      }
      const signature = JSON.stringify(bounds);
      if (signature === lastLayout) return;
      lastLayout = signature;
      void browser.sidebarPanels({ action: 'layout', id, bounds }).catch(() => {
        if (lastLayout === signature) lastLayout = '';
      });
    };
    const moving = new Map<EventTarget, Set<string>>();
    let motionDeadline = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        update();
        if (performance.now() >= motionDeadline) moving.clear();
        if (moving.size) schedule();
      });
    };
    layoutUpdate.current = schedule;
    // Position-only motion does not trigger ResizeObserver. Follow ancestors
    // while they move, with a deadline if a cancelled/removed node emits no end.
    const motionKey = (event: Event) =>
      event.type.startsWith('transition')
        ? `transition:${(event as TransitionEvent).propertyName || ''}`
        : `animation:${(event as AnimationEvent).animationName || ''}`;
    const relevantMotion = (event: Event) =>
      event.target instanceof Element &&
      element &&
      event.target.contains(element);
    const motionStart = (event: Event) => {
      if (!relevantMotion(event)) return;
      const keys = moving.get(event.target!) || new Set<string>();
      keys.add(motionKey(event));
      moving.set(event.target!, keys);
      motionDeadline = performance.now() + 1500;
      schedule();
    };
    const motionEnd = (event: Event) => {
      if (!relevantMotion(event)) return;
      const keys = moving.get(event.target!);
      keys?.delete(motionKey(event));
      if (!keys?.size) moving.delete(event.target!);
      schedule();
    };
    document.addEventListener('transitionrun', motionStart);
    document.addEventListener('animationstart', motionStart);
    document.addEventListener('transitionend', motionEnd);
    document.addEventListener('transitioncancel', motionEnd);
    document.addEventListener('animationend', motionEnd);
    document.addEventListener('animationcancel', motionEnd);
    const observer = new ResizeObserver(schedule);
    if (element) observer.observe(element);
    window.addEventListener('resize', schedule);
    document.addEventListener('scroll', schedule, true);
    update();
    return () => {
      layoutUpdate.current = undefined;
      cancelAnimationFrame(frame);
      observer.disconnect();
      moving.clear();
      document.removeEventListener('transitionrun', motionStart);
      document.removeEventListener('animationstart', motionStart);
      document.removeEventListener('animationcancel', motionEnd);
      document.removeEventListener('transitionend', motionEnd);
      document.removeEventListener('transitioncancel', motionEnd);
      document.removeEventListener('animationend', motionEnd);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('scroll', schedule, true);
      void browser
        .sidebarPanels({ action: 'layout', id, bounds: null })
        .catch(() => {});
    };
  }, [
    active,
    showDevices,
    showRecent,
    showAutofill,
    state.activeId,
    state.openRequest,
    state.floating,
  ]);
  useLayoutEffect(() => {
    layoutUpdate.current?.();
  }, [layoutVersion]);
  // Metadata refreshes can require layout, but must not hide or detach the view.
  useLayoutEffect(() => {
    layoutUpdate.current?.();
  }, [state.panels]);
  const selectPanel = (id: string) => {
    if (id === 'devices' && hasDevices) {
      if (onOpenDevices) onOpenDevices();
      else {
        setRecentSelected(false);
        setAutofillSelected(false);
        setDevicesSelected(true);
      }
      return;
    }
    const independent = recentTabs && state.openedPanels && state.panels.some(
      choice => choice.id === id && !(choice.kind === 'hook' && choice.sourceId),
    );
    if (independent) {
      void browser.sidebarPanels({ action: 'activate', id }).catch(() => {});
      return;
    }
    setDevicesSelected(false);
    if (id === 'autofill' && hasAutofill) {
      if (renderAutofill) {
        setAutofillSelected(true);
        setRecentSelected(false);
        setAutofillVisited(true);
      } else onOpenAutofill?.();
      try {
        localStorage.setItem(SIDEBAR_PANEL_SELECTION_KEY, id);
      } catch {
        /* Optional preference. */
      }
      return;
    }
    setAutofillSelected(false);
    if (id === RECENT_TABS_PANEL_ID && hasRecent) {
      if (recentTabs) setRecentSelected(true);
      else onOpenRecentTabs?.();
      try {
        localStorage.setItem(SIDEBAR_PANEL_SELECTION_KEY, id);
      } catch {
        /* Optional preference. */
      }
      return;
    }
    const choice = state.panels.find((panel) => panel.id === id);
    // Independent extensions open their own column. Keep this area's
    // Recent tabs selection when opening one from the shared picker.
    if (
      !recentTabs ||
      !state.openedPanels ||
      (choice?.kind === 'hook' && choice.sourceId)
    ) {
      if (hostPlacement?.floating) hostPlacement.toggle();
      setRecentSelected(false);
      if (choice)
        try {
          localStorage.setItem(
            SIDEBAR_PANEL_SELECTION_KEY,
            choice.key || choice.id,
          );
        } catch {
          /* Optional preference. */
        }
    }
    void browser.sidebarPanels({ action: 'activate', id }).catch(() => {});
  };
  const selectRequestedPanel = useEffectEvent(selectPanel);
  const choices = panelChoices(state,hasDevices,hasAutofill,hasRecent);
  const pins = usePanelPins();
  const selectedPanel = showDevices ? 'devices' : showAutofill
    ? 'autofill'
    : showRecent
      ? RECENT_TABS_PANEL_ID
      : state.activeId || '';
  useLayoutEffect(() => {
    if (!retained || !onPanelSelection || hostPlacement?.floating) return;
    if (requestedPanel && requestedPanel !== selectedPanel) {
      selectRequestedPanel(requestedPanel);
      return;
    }
    onPanelSelection(selectedPanel);
  }, [retained, hostPlacement?.floating, onPanelSelection, requestedPanel, selectedPanel]);
  const pinnedTabs = (!sharedTabs || hostPlacement?.floating) && (
    <PinnedPanelTabs
      choices={choices}
      selected={selectedPanel}
      pins={pins}
      onSelect={selectPanel}
    />
  );
  // Match the exact runtime identity and owning tab. A hook can publish
  // several distinct panels, so merge only the first matching output.
  const merged = new Set<string>();
  const runs = new Map<string, PanelHookChoice>();
  const pageHooks = hookList?.choices || [];
  const hooks = pageHooks.map(choice => {
    const output = state.panels.find(item => item.kind === 'hook' &&
      item.sourceId === hookList?.tabId && item.hookId === choice.hookId);
    if (output) merged.add(output.id);
    const id = output?.id || `run:${choice.hookId}`;
    runs.set(id, choice);
    const sameName = pageHooks.some(other => other !== choice && other.name === choice.name);
    const scope = sameName ? (choice.allGroups ? ' · All groups' : ' · This group') : '';
    const action = choice.manageOnly ? `${choice.manageOnly} · Manage`
      : !choice.enabled ? 'Enable here and run' : output ? 'Run again' : 'Run on this page';
    return {
      id, name: choice.name, detail: action + scope, section: 'Page hooks',
      canPin: !!output, canManage: true, leadingIcon: <HookIcon size={15} />,
    };
  });
  const chooseOption = (id: string) => {
    const choice = runs.get(id);
    if (!choice || !hookList) return selectPanel(id);
    if (choice.manageOnly) return manageHook(choice);
    setHookError('');
    void window.electron.hookMarketplace.request({
      action: 'global-run', id: CURRENT_HOOK_PAGE, hookId: choice.hookId,
      allGroups: choice.allGroups, expectedTabId: hookList.tabId, expectedURL: hookList.url,
    }).catch(error => setHookError(String(error).replace(/^Error: /, '')));
  };
  const panelPicker = (
    <GroupPicker
      label="Sidebar panel"
      triggerRef={pickerTrigger}
      contentClassName="panel-picker-menu"
      unselectedLabel={
        showDevices ? 'Devices' : showAutofill
          ? 'Autofill'
          : showRecent
            ? 'Recent tabs'
            : state.panels.find((panel) => panel.id === state.activeId)
                ?.title || 'Choose a panel'
      }
      placeholder="Search panels and hooks…"
      onOpenChange={setPickerOpen}
      loading={loadingHooks}
      footer={
        <>
          {loadingHooks ? <p role="status">Loading hooks…</p> :
            hookError && <p role="alert">{hookError}</p>}
          {canInstallHooks && (
            <div className="tab-group-picker-footer">
              <Popover.Close>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    window.dispatchEvent(
                      new CustomEvent(OPEN_HOOK_MARKETPLACE, {
                        detail: { mode: 'import', returnFocus: pickerTrigger.current },
                      }),
                    );
                  }}
                >
                  <Download size={14} aria-hidden="true" />
                  Install new hook
                </Button>
              </Popover.Close>
            </div>
          )}
        </>
      }
      options={[
        ...(hasRecent ? [{ id: RECENT_TABS_PANEL_ID, name: 'Recent tabs', leadingIcon: <History size={15} /> }] : []),
        ...(hasDevices ? [{ id: 'devices', name: 'Devices', leadingIcon: <Smartphone size={15} /> }] : []),
        ...(hasAutofill ? [{ id: 'autofill', name: 'Autofill', leadingIcon: <KeyRound size={15} /> }] : []),
        ...state.panels.filter(item => !merged.has(item.id)).map(item => ({
          id: item.id, name: item.title, detail: item.detail, canManage: item.canManage,
          leadingIcon: item.kind === 'hook' ? <HookIcon size={15} /> : <SquareStack size={15} />,
        })),
      ].map(option => ({ ...option, section: 'Panels' })).concat(hooks)}
      pinnedIds={choices
        .filter((choice) => pins.ids.includes(choice.key))
        .map((choice) => choice.id)}
      onPin={(option) => {
        const choice = choices.find(item => item.id === option.id);
        if (choice) pins.toggle(choice.key);
      }}
      onManage={(option) => {
        const hook = runs.get(option.id);
        if (hook) manageHook(hook);
        else void browser.sidebarPanels({ action: 'manage', id: option.id }).catch(() => {});
      }}
      value={selectedPanel}
      disabled={
        !hasDevices && !hasAutofill && !hasRecent && !state.panels.length && !currentPage && !canInstallHooks
      }
      triggerClassName="sidebar-feature-panel-picker"
      onChange={chooseOption}
    />
  );
  return (
    <section
      className="ai-sidebar-pane sidebar-feature-pane"
      hidden={!active && !hostPlacement?.floating}
      aria-label="Sidebar panels"
    >
      {!showAutofill && (
        <AssistantPageHeader
          edgeToEdge
          closeAction={
            (showRecent || showDevices) && hostPlacement
              ? undefined
              : { label: 'Close sidebar panel', onClick: onClose }
          }
          windowAction={
            (showRecent || showDevices) && hostPlacement
              ? undefined
              : {
                  floating: Boolean(state.floating),
                  disabled:
                    showDevices || showRecent || !state.activeId || Boolean(state.error),
                  onToggle: (point) => {
                    void browser
                      .sidebarPanels(state.floating
                        ? { action: 'dock', id: state.activeId }
                        : { action: 'undock', id: state.activeId, ...(point && { point }) })
                      .catch(() => {});
                  },
                }
          }
        >
          {!showDevices && !showRecent && (state.canGoBack || state.canGoForward) && (
            <>
              <ChromeIconButton
                icon={ChevronLeft}
                label="Previous panel"
                disabled={!state.canGoBack}
                onClick={() => {
                  void browser
                    .sidebarPanels({ action: 'back' })
                    .catch(() => {});
                }}
              />
              <ChromeIconButton
                icon={ChevronRight}
                label="Next panel"
                disabled={!state.canGoForward}
                onClick={() => {
                  void browser
                    .sidebarPanels({ action: 'forward' })
                    .catch(() => {});
                }}
              />
            </>
          )}
          {panelPicker}
          {!showDevices && <GroupPicker
            label="Panel tab group"
            value={state.targetGroup || ''}
            disabled={!state.targets?.length}
            options={[
              {
                id: '',
                name: showRecent ? 'All groups' : 'Auto · current group',
                leadingIcon: <LocateFixed size={14} />,
              },
              ...(state.targets || []).map((target) => ({
                id: target.id,
                name: target.title,
              })),
            ]}
            triggerClassName="sidebar-feature-group-picker"
            onChange={(id) => {
              const groupId = id || undefined;
              try {
                groupId
                  ? localStorage.setItem('kudium-sidebar-panel-target', groupId)
                  : localStorage.removeItem('kudium-sidebar-panel-target');
              } catch {
                /* Optional preference. */
              }
              void browser
                .sidebarPanels({ action: 'target', groupId })
                .catch(() => {});
            }}
          />}
        </AssistantPageHeader>
      )}
      {!showAutofill && pinnedTabs}
      {(devicesVisible || (keepDevices && devicesVisited)) && (
        <div hidden={!devicesVisible} className="sidebar-feature-react-content">
          <DevicesPanel active={devicesVisible} />
        </div>
      )}
      {autofillVisited && renderAutofill && (
        <div hidden={!showAutofill} className="sidebar-feature-react-content">
          {renderAutofill(
            (children) => (
              <>
                <AssistantPageHeader
                  edgeToEdge
                  closeAction={
                    hostPlacement
                      ? undefined
                      : { label: 'Close sidebar panel', onClick: onClose }
                  }
                >
                  {panelPicker}
                  {children}
                </AssistantPageHeader>
                {showAutofill && pinnedTabs}
              </>
            ),
            showAutofill &&
              (active || !!hostPlacement?.floating) &&
              hostVisible,
          )}
        </div>
      )}
      {recentTabs && (
        <RecentTabsPanel
          source={recentTabs}
          active={
            showRecent && (active || !!hostPlacement?.floating) && hostVisible
          }
          groupId={state.targetGroup}
        />
      )}
      {showDevices || showAutofill || showRecent ? null : state.error ? (
        <div role="alert">
          <EmptyState
            icon={<CircleAlert size={24} />}
            title="Panel couldn't load"
            description={state.error}
            action={
              state.activeId
                ? {
                    label: 'Try again',
                    onClick: () => {
                      void browser
                        .sidebarPanels({
                          action: 'activate',
                          id: state.activeId!,
                        })
                        .catch(() => {});
                    },
                  }
                : undefined
            }
          />
        </div>
      ) : !state.activeId ? (
        <EmptyState
          icon={<SquareStack size={24} />}
          title={
            state.panels.length ? 'Your side panels' : 'No panels in this group'
          }
          description={
            state.panels.length
              ? 'Open an extension or tool here. It will use the tab group selected above.'
              : 'Choose another tab group, or install an extension that supports side panels.'
          }
          action={
            state.panels[0]
              ? {
                  label: `Open ${state.panels[0].title}`,
                  onClick: () => {
                    void browser
                      .sidebarPanels({
                        action: 'activate',
                        id: state.panels[0].id,
                      })
                      .catch(() => {});
                  },
                }
              : undefined
          }
        />
      ) : state.floating ? (
        <EmptyState
          icon={<ArrowUpRight size={24} />}
          title="Panel is in its own window"
          description="Bring it back here to keep working in the sidebar."
          action={{
            label: 'Dock panel back',
            onClick: () => {
              void browser
                .sidebarPanels({ action: 'dock', id: state.activeId })
                .catch(() => {});
            },
          }}
        />
      ) : null}
      {hookError && !pickerOpen && (
        <p role="alert" className="site-hook-import-error">
          {hookError}
        </p>
      )}
      <div
        className="sidebar-feature-content"
        hidden={showDevices || showRecent || showAutofill}
        ref={slot}
        style={{ position: 'relative' }}
      >
        {state.snapshot && (
          <img
            className="sidebar-panel-snapshot"
            src={state.snapshot.image}
            data-presentation-id={state.snapshot.presentationId}
            alt=""
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'fill',
              pointerEvents: 'none',
              borderRadius: 8,
            }}
          />
        )}
      </div>
    </section>
  );
}
