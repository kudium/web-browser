import { AmbientLight } from '../../UI/AmbientLight';
import type { AmbientSettings } from '../../../browser/ambient';
import {isDeviceLink} from '../../../browser/devices';
import { useReorderPresentation } from '../../../utils/hooks/useReorderPresentation';
import { ActiveTabLocator } from '../../UI/ActiveTabLocator';
import FolderTabBranch from '../../UI/FolderTabBranch';
import { tidyGroupTabs, dropTabParent, closeTabInTree, nestedTabParent, folderTabBranches, dismissTabLinks, setTabParent, tabParentId, type TabBranch } from '../../../browser/tabBranches';
import { parseTabReference, resolveTabReference, tabDeepLink, tabAIReference, collectionDeepLink, tabLinkMarkdown } from '../../../browser/tabReferences';
import { parseAIFollowUp, aiFollowUpLink } from '../../../browser/aiFollowUps';
import { localDay } from '../../../browser/todos';
import {
  shouldShowOnboarding,
  type OnboardingAction,
} from '../../../browser/onboarding';
import { Tooltip } from '../../UI/Tooltip';
import { useRapidDoubleClick } from '../../../utils/hooks/useRapidDoubleClick';
import type { SidebarMenuRequest } from '../../../browser/sidebarActions';
import { useGroupExpansion, groupExpansionKey } from '../../../utils/hooks/useGroupExpansion';
import { useSpaceScope } from '../../../utils/hooks/useSpaceScope';
import { SpaceScopePicker } from '../../UI/SpaceScopePicker';
import { EMPTY_SPACE_SCOPE, type SpaceScope } from '../../../utils/spaceScope';
import {HookVisuals} from '../../UI/HookVisuals';
import { fittedSidebarPageWidths, sidebarAreaWidth } from '../../../utils/hooks/useSidebarPageWidths';
import { SidebarPageAreaResizeHandle } from '../../UI/SidebarPageAreaResizeHandle';
import { isPanelRow, panelDockMaxWidth, panelDockMaxHeight } from '../../../utils/panelDock';
import { useSidebarLayout } from '../../../utils/hooks/useSidebarLayout';
import { useSidebarPages, nativeSidebarPage, sidebarPagesForLayout, type SidebarPage } from '../../../utils/hooks/useSidebarPages';
import { useSidebarHoverOverlay } from '../../../utils/hooks/useSidebarHoverOverlay';
import { applyWorkspaceMutation } from '../../../utils/workspaceMutation';
import { SuggestionsWidget } from '../../UI/SuggestionsWidget';
import { openTodoNote } from '../../UI/noteNavigation';
import { frameResizeObserver } from '../../../utils/frameResizeObserver';
import { usePanelDock } from '../../../utils/hooks/usePanelDock';
import { PageDevToolsFrame } from '../../UI/PageDevToolsFrame';
import { COLLECTION_DRAG_MIME, reorderCollections } from '../../../utils/collectionOrder';
import { revealHorizontalTab } from '../../../utils/horizontalTabScroll';
import { openActivityDestination, type BrowserActivity } from '../../../browser/activity';
import { focusColorStyle, itemFocusColor } from '../../../utils/focusColor';
import { TabIcon } from '../../UI/TabIcon';
import { activityDescription, TabActivityDescriptions, type TabActivity } from '../../UI/TabActivityRing';
import {
  expiredQuickTabs,
  isQuickTab,
  quickTabSource,
  quickTabStore,
  QUICK_TAB_LIMIT,
  type QuickTabClose,
} from '../../../utils/quickTabs';
import { TabThumbnail } from '../../UI/TabThumbnail';
import { TabHoverPreview } from '../../UI/TabHoverPreview';
import { FavoriteTab } from '../../UI/FavoriteTab';
import { FavoriteRemoveButton } from '../../UI/FavoriteRemoveButton';
import { singleFavoriteTabs, setTabFavorite, orderedFavoriteItems, reorderFavorites, favoriteKey } from '../../../utils/tabFavorites';
import { useTabThumbnails } from '../../../utils/hooks/useTabThumbnails';
import {
  defaultPreferences,
  type BrowserPreferences,
} from '../../../browser/preferences';
import { activeCollectionId } from '../../../utils/collectionGroups';
import { duplicateGroup } from '../../../utils/tabMoves';
import { resolveAppTheme, appThemeStyle } from '../../../utils/appTheme';
import { panelModeFor, randomSpaceBackground, safeWorkspaceAppearance, type WorkspaceAppearance } from '../../../browser/workspaceAppearance';
import { useSpaceWebsiteColor } from '../../../utils/spaceTheme';
import { websiteThemeStyle } from '../../../utils/websiteTheme';
import { sidebarLabel } from '../../../utils/sidebarLabel';
import { BrowserOptionsMenu } from '../../UI/BrowserOptionsMenu';
import {
  CSSProperties,
  lazy,
  Suspense,
  useCallback,
  DragEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Button,
  Dialog,
  Heading,
  IconButton,
  Popover,
  Text,
  TextField,
} from '@radix-ui/themes';
import {
  LockKeyhole,
  Library,
  SquareStack,
  FolderPlus,
  ArrowLeft,
  ArrowRight,
  Volume2,
  VolumeX,
  Play,
  Code2,
  StickyNote,
  Bell,
  Mail,
  ChevronDown,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  BrushCleaning,
  RotateCw,
  MessageCircle,
  Terminal,
  X,
  GripVertical,
  Search,
} from 'lucide-react';
import { HorizontalTabList } from '../../UI/HorizontalTabList';
import { FindBar } from '../../UI/FindBar';
import { rememberedBuiltinPanel, RECENT_TABS_PANEL_ID, SIDEBAR_PANEL_SELECTION_KEY } from '../../../browser/sidebarPanels';
import { useSidebarPanels } from '../../../utils/useSidebarPanels';
import { useArchiveRetention } from '../../../utils/hooks/useArchiveRetention';
import { Archive } from '../Settings/tabs/Archive';
import { useUnreadTabs } from '../../../utils/hooks/useUnreadTabs';
import { UnreadTabs } from '../../UI/UnreadTabs';
import { Inbox, Star, Zap } from 'lucide-react';
import { useSpaceLayout } from '../../../utils/hooks/useSpaceLayout';
import { spaceFooterMenu } from '../../../browser/spaceFooterMenu';
import { SpaceQuickAccess } from '../../UI/SpaceQuickAccess';
import { BrowserNotice } from '../../UI/BrowserNotice';
import { StorageRecoveryBanner } from '../../UI/StorageRecoveryBanner';
import { AppUpdateBanner } from '../../UI/AppUpdateBanner';
import { ApplyButton } from '../../UI/ApplyButton';
import { SpaceSettingsForm } from '../../UI/SpaceSettingsForm';
import { EmptySpaceWelcome } from '../../UI/EmptySpaceWelcome';
import { EmptyState } from '../../UI/EmptyState';
import { BrowserWelcome } from '../../UI/BrowserWelcome';
import { AccountSyncPublisher } from '../../UI/AccountSyncPublisher';
import { ActionSuggestions } from '../../UI/ActionSuggestions';
import { TabSwitcher } from '../../UI/TabSwitcher';
import { useTabSwitcher } from '../../../utils/hooks/useTabSwitcher';
import { extensionStoreTab } from '../../../browser/extensionRecommendations';
import { useNativeOverlayPresentation } from '../../../utils/hooks/useNativeOverlay';
import {
  groupAccessAction,
  lockedGroup,
  useGroupAccess,
} from '../../../utils/groupAccess';
import { GroupAccessGate } from '../../UI/GroupAccessGate';
import {
  personalDataScope,
  compareGroupTabs,
  groupKey,
  loginProfileKey,
  tabGroups as getTabGroups,
  groupTabs,
  newGroupName,
} from '../../../utils/groups';
import {
  OPEN_TERMINAL_LINK,
  terminalLinkTab,
} from '../../../browser/terminalLinks';
import { commandDestination } from '../../../utils/commandNavigation';
import { newPageTab } from '../../../utils/tabMetadata';
import {
  rememberGroupTab,
  rememberedGroupTab,
} from '../../../browser/groupFocus';
import { aiGroupId } from '../../../browser/aiGroups';
import { useExternalLinks, openLinkTab } from '../../../utils/hooks/useExternalLinks';
import { OpenInDialog } from '../../UI/OpenInDialog';
import type { DownloadRecord } from '../../../browser/downloads';
import type { AIContextReference } from '../../../browser/aiContext';
import { AI_CONTEXT_MIME } from '../../../browser/aiContext';
import { lastArchivedTab, nextTabAfterRemoval, insertTabAfter } from '../../../utils/tabNeighbors';
import {
  validTabDefaultURL,
  savedNavigationURL,
  showsBrowserStartPage,
} from '../../../browser/tabDefaults';
import { AISidebar } from '../../UI/AISidebar';
import { focusAssistantPanel } from '../../UI/AssistantPanelHost';
import { hasFloatingAssistantPanels } from '../../../utils/assistantPanelPlacement';
import { HookEditingBar } from '../../UI/HookEditingBar';
import { ChromeIconButton } from '../../UI/ChromeIconButton';
import { sidebarShortcutPages, contextualShortcutActions, triggerShortcutControl, subscribeFeatureShortcuts } from '../../../browser/featureShortcuts';
import { requestFocusedDeveloperFind } from '../../../utils/developerFind';
import { groupDigits, groupLetters, groupSlotAction, groupSlots, isGroupShortcut, type GroupShortcut, type ShortcutAction } from '../../../browser/shortcuts';
import { useGroupSlots } from '../../../utils/hooks/useGroupSlots';
import { getShortcutBindings } from '../../../utils/hooks/useShortcutBinding';
import { ShortcutHint, shortcutPresentation } from '../../UI/ShortcutHint';
import { resetShortcutHints } from '../../../utils/shortcutHints';
import { AIWorkingTabsBadge, type AIWorkingTab } from '../../UI/AIWorkingTabsBadge';
import { usePanelActivities } from '../../../utils/hooks/usePanelActivities';
import { activeAIByTab, updateAIActivities, type AIActivity } from '../../../browser/aiActivities';
import { PictureInPictureButton } from '../../UI/PictureInPictureButton';
import { useCollapsedItems } from '../../../utils/useCollapsedItems';
import { CollectionIcon, CollectionIconPicker } from '../../UI/CollectionIcon';
import { collectionLinks, moveFolder } from '../../../utils/folderActions';
import {
  hasStorageRecovery,
  recoveryData,
} from '../../../utils/storageRecovery';
import { AddressBar } from '../../UI/AddressBar';
import { PagePanelControls } from '../../UI/PagePanelControls';
import { MinimizedPages, PageFlight, minimizedPageElement, type MinimizedPageAction, type PageFlightState } from '../../UI/MinimizedPages';
import { minimizePage, remainingMinimizedPages, type MinimizedPage } from '../../../utils/minimizedPages';
import { PANEL_GAP, PANEL_HEADER_HEIGHT, pageDividerLeft, pageFrameStyle, pageSlots } from '../../../browser/panelFrame';
import { AnchoredTabPreview } from '../../UI/AnchoredTabPreview';
import { BrowserCaptureImage } from '../../UI/BrowserCaptureImage';
import { tabTooltip } from '../../../utils/tabTooltip';
import { useAnchoredPreview } from '../../../utils/useAnchoredPreview';
import {
  DOWNLOADS_PAGE,
  HISTORY_PAGE,
  ARCHIVE_PAGE,
  adjacentSidebarPage,
} from '../../../utils/sidebarNavigation';
import { MediaSession } from '../../UI/SidebarMediaWidget';
import { SidebarReader } from '../../UI/SidebarReader';
import { SidebarWidgets, type WidgetColumns } from '../../UI/SidebarWidgets';
import { SidebarPager } from '../../UI/SidebarPager';
import {
  moveGroupToFolder,
  removeGroupFolder,
} from '../../../utils/sessionFolders';
import { nativeMenuLabels } from '../../../browser/menuLabels';
import {
  type PagePlace,
  type PaneKey,
  type SplitView,
  MIN_PAGE_WIDTH,
  createSplit,
  filterSplit,
  focusedPageId,
  paneAt,
  placeSplitTab,
  repairSplitView,
  restoreSplit,
  resizeSplit,
  selectSplitTab,
  splitCapacity,
  splitIds,
  splitWeights,
} from '../../../utils/splitView';
import { PageDropLayer } from '../../UI/PageDropLayer';
import { SpaceIcon } from '../../UI/SpaceIcon';
import { SpaceGroupSearch } from '../../UI/SpaceGroupSearch';
import { SpaceTitleButton } from '../../UI/SpaceTitleButton';
import { favoriteMarkers } from '../../../utils/favoriteMarkers';
import { SpaceHeading } from '../../UI/SpaceHeading';
import { FavoritesLayout } from '../../UI/FavoritesLayout';
import { GroupTabFilter } from '../../UI/GroupTabFilter';
import { SpaceSearchResults } from '../../UI/SpaceSearchResults';
import { SpaceSearchModes, savedSpaceSearchMode, saveSpaceSearchMode } from '../../UI/SpaceSearchModes';
import {
  filterSpaceGroups,
  searchSpaceTabs,
  searchSpaceGroupTabs,
} from '../../../utils/spaceGroupSearch';
import type { SpaceIconName, Collection } from '../../../utils/SpaceManager';
import {
  NativeContextMenu as ContextMenu,
  showNativeContextMenu,
} from '../../UI/NativeContextMenu';
import {
  SidebarResizeHandle,
  savedSidebarWidth,
} from '../../UI/SidebarResizeHandle';
import { browser } from '../../../browser/client';
import { History } from '../Downloads/History';
import { Downloads } from '../Downloads/Downloads';
import { createTabLabelCache, tabPageTitle } from '../../../utils/smartTabLabels';
import { GroupIcon, groupIconTabs, tabIconKey } from '../../UI/GroupIcon';
import { SidebarFolderLabel } from '../../UI/SidebarFolderLabel';
import { GroupPicker } from '../../UI/GroupPicker';
import { KeepInGroupPicker, PickerAnchor, TabGroupPicker } from '../../UI/KeepInGroupPicker';
import { SpaceDownloadsButton } from '../../UI/SpaceDownloadsButton';
import { SidebarFileDropHint } from '../../UI/SidebarFileDropHint';
import type { SidebarDropResult } from '../../../browser/sidebarDrop';
import { GroupEditor } from '../../UI/GroupEditor';
import { PanelDialogHeader } from '../../UI/PanelDialog';
import { PageStatus } from '../../UI/PageStatus';
import { PageLoading } from '../../UI/PageLoading';
import { SiteSettingsDialog } from '../../UI/SiteSettingsDialog';
import { PageCaptureDialog } from '../../UI/PageCaptureDialog';
import type { PageCaptureMode } from '../../../browser/pageCapture';
import { ExtensionToolbar } from '../../../browser/ExtensionToolbar';
import { resolveAddress } from '../../../utils/navigation';
import { prepareTabSessionTransfer } from '../../../browser/tabSessionTransfer';
import { isLocalFileURL, documentTitle, browserDocumentPath } from '../../../utils/localFileURL';
import {
  moveTab,
  copyTabToGroup,
  reorderTabs,
  moveGroupToSection,
  SidebarSection,
} from '../../../utils/tabMoves';
import { InlineTabName } from '../../UI/InlineTabName';
import { CommandPalette } from '../../UI/CommandPalette';
import {
  SpaceManager,
  newSpaceDefaults,
  useSpaces,
  SpaceColor,
} from '../../../utils/SpaceManager';
import { useAutoTidyTabs } from '../../../utils/hooks/useAutoTidyTabs';
import { useAppList } from '../../../utils/hooks/useAppList';
import { AppManager, ScreenManager } from '../../../utils/AppManager';
import { WINDOW_DRAG_MIME } from '../../../browser/windows';
import { windowWorkspace } from '../../../utils/windowWorkspace';
import { BrowserSnapshot, BrowserState, IApp } from '../../../types';
import { eventBus } from '../../../utils/EventBus';
import { EVENT_KEY } from '../../../utils/constant';

import { useAIPagePreference } from '../../../utils/useAIPagePreference';

const FeatureTour = lazy(() =>
  import('../../UI/FeatureTour').then(module => ({ default: module.FeatureTour }))
);
const BrowserOnboarding = lazy(() =>
  import('../../UI/BrowserOnboarding').then(module => ({
    default: module.BrowserOnboarding,
  }))
);

/** Each split page has its own address field; use the one being worked in. */
function focusAddressField() {
  const input =
    document.querySelector<HTMLInputElement>('.page-panel[data-focused] .address-bar input') ||
    document.querySelector<HTMLInputElement>('.address-bar input');
  if (!input || input.readOnly) return;
  browser.command({ id: '', action: 'focus-chrome' });
  input.focus({ preventScroll: true });
  input.select();
}

/** A sleeping page leaves the split; when it was in use, its split ends with it. */
const withoutSleepingPage = (split: SplitView | null, id: string) =>
  split && focusedPageId(split) !== id ? filterSplit(split, (pane) => pane.id !== id) : split && null;

export function Main() {
  const groupAccess = useGroupAccess();
  useArchiveRetention();
  const [aiActivities, setAIActivities] = useState<Record<string, AIActivity>>({});
  const aiNeedsReply = Object.values(aiActivities).some(activity => activity.feedbackId);
  const activeAI = useMemo(() => activeAIByTab(aiActivities), [aiActivities]);
  const panelActivities = usePanelActivities();
  const aiActivityTab = activeAI.keys().next().value;
  const aiWorkingTabIds = new Set(Object.values(aiActivities).flatMap(activity => activity.workingTabIds));
  // The tab where the AI needs the person (a hand-off or a question about it).
  const [aiAttention, setAIAttention] = useState<string>();
  const aiAttentionRef = useRef(aiAttention);
  aiAttentionRef.current = aiAttention;
  useEffect(() => {
    let activityReceived = false;
    window.electron.ai
      .taskStatus()
      .then((status) => {
        if (!activityReceived) {
          const activities = status.activities || [{agentId:'builtin', agentName:'Kudium AI', activeTabId:status.activeTabId, feedbackId:status.feedbackId, workingTabIds:status.workingTabIds || []}];
          setAIActivities(Object.fromEntries(activities.map(activity => [activity.agentId, activity])));
        }
        return undefined;
      })
      .catch(() => {});
    return window.electron.ai.onEvent((event) => {
      if (event.type === 'attention') setAIAttention(event.tabId);
      if (event.type === 'feedback') {
        activityReceived = true;
        setAIActivities(previous => updateAIActivities(previous, event));
      }
      if (event.type === 'activity') {
        activityReceived = true;
        setAIActivities(previous => updateAIActivities(previous, event));
      }
    });
  }, []);
  const [aiContextRequest, setAIContextRequest] = useState<{
    reference: AIContextReference;
    mode?: 'scope';
    token: number;
  }>();
  const [savedAIOpen, setSavedAIOpen] = useAIPagePreference('open', false);
  const [savedAIPane, setSavedAIPane] = useAIPagePreference('pane', 'assistant');
  const rightPages = useSidebarPages(savedAIOpen, savedAIPane);
  const aiOpen = rightPages.pages.length > 0;
  const aiPane = rightPages.activePage;
  const [aiMounted, setAIMounted] = useState(
    () => aiOpen || hasFloatingAssistantPanels()
  );
  const setAIPane = useCallback((pane: SidebarPage) => {
    if (focusAssistantPanel(pane)) return;
    setAIMounted(true);
    rightPages.openPage(pane);
    if (!pane.startsWith('native-')) setSavedAIPane(pane as import('../../../utils/hooks/useSidebarPages').BuiltinSidebarPage);
    setSavedAIOpen(true);
  }, [rightPages.openPage, setSavedAIPane, setSavedAIOpen]);
  const [panelRequests, setPanelRequests] = useState({ devices: 0, autofill: 0, [RECENT_TABS_PANEL_ID]: 0 });
  const revealDevices = useCallback(() => {
    if (windowWorkspace.state()?.private) return;
    browser.devices({ action: 'reveal' }).catch(error => setMoveMessage(String(error)));
  }, []);
  const openBuiltinPanel = useCallback((id: keyof typeof panelRequests) => {
    if (windowWorkspace.state()?.private) return;
    // The shared host may mount after this request.
    try { localStorage.setItem(SIDEBAR_PANEL_SELECTION_KEY, id); } catch { /* Optional preference. */ }
    setPanelRequests(previous => ({ ...previous, [id]: previous[id] + 1 }));
    setAIPane('panels');
  }, [setAIPane]);
  useEffect(() => {
    const unsubscribe = browser.onDeviceReveal(() => openBuiltinPanel('devices'));
    window.addEventListener('kudium-open-devices', revealDevices);
    return () => {
      unsubscribe();
      window.removeEventListener('kudium-open-devices', revealDevices);
    };
  }, [openBuiltinPanel, revealDevices]);
  const setAIOpen = useCallback((next: boolean | ((previous: boolean) => boolean)) => {
    rightPages.setOpen(next);
  }, [rightPages.setOpen]);
  const closeSidebarPage = useCallback((pane: SidebarPage) => {
    rightPages.closePage(pane);
  }, [rightPages.closePage]);
  useEffect(() => { setSavedAIOpen(aiOpen); }, [aiOpen, setSavedAIOpen]);
  const sidebarPanels = useSidebarPanels(rightPages.pages.includes('panels'));
  const lastPanelRequest = useRef(0);

  useEffect(() => {
    if (sidebarPanels.activeId && sidebarPanels.openRequest > lastPanelRequest.current) {
      lastPanelRequest.current = sidebarPanels.openRequest;
      if (sidebarPanels.automaticHook && rememberedBuiltinPanel()) return;
      setAIMounted(true);
      const info = sidebarPanels.panels.find(panel => panel.id === sidebarPanels.activeId);
      const opened = sidebarPanels.openedPanels?.find(panel => panel.id === info?.id);
      if (info && !(opened?.floating ?? sidebarPanels.floating))
        rightPages.openPage(nativeSidebarPage(info));
    }
  }, [sidebarPanels.activeId, sidebarPanels.openRequest]);
  const restoredNativePanels = useRef(new Set<string>());
  useEffect(() => {
    for (const info of sidebarPanels.panels) {
      if (info.kind === 'hook' && info.sourceId) continue;
      const page = nativeSidebarPage(info);
      if (!rightPages.pages.includes(page) || restoredNativePanels.current.has(info.id) || sidebarPanels.openedPanels?.some(panel => panel.id === info.id)) continue;
      restoredNativePanels.current.add(info.id);
      void browser.sidebarPanels({ action: 'activate', id: info.id, reveal: false }).catch(() => restoredNativePanels.current.delete(info.id));
    }
  }, [sidebarPanels.panels, rightPages.pages, sidebarPanels.openedPanels]);
  const previouslyOpenNativePanels = useRef(new Map<string, { page: SidebarPage; floating: boolean }>());
  useEffect(() => {
    if (!sidebarPanels.openedPanels) return;
    const next = new Map<string, { page: SidebarPage; floating: boolean }>();
    for (const opened of sidebarPanels.openedPanels) {
      const info = sidebarPanels.panels.find(info => info.id === opened.id);
      if (!info) continue;
      if (info.kind === 'hook' && info.sourceId) continue;
      const page = nativeSidebarPage(info);
      next.set(info.id, { page, floating: !!opened.floating });
      if (opened.floating) rightPages.closePage(page);
      else if (previouslyOpenNativePanels.current.get(info.id)?.floating)
        rightPages.openPage(page);
    }
    for (const [id, previous] of previouslyOpenNativePanels.current) {
      if (!next.has(id) && sidebarPanels.panels.some(info => info.id === id))
        rightPages.closePage(previous.page);
    }
    previouslyOpenNativePanels.current = next;
  }, [sidebarPanels.openedPanels, sidebarPanels.panels, rightPages.closePage, rightPages.openPage]);
  const [unreadNotes, setUnreadNotes] = useState(0);
  const [unreadActivity, setUnreadActivity] = useState(0);
  useEffect(() => {
    let active = true;
    const refresh = () =>
      window.electron
        .activity?.({ action: 'list' })
        .then((entries) => {
          if (active)
            setUnreadActivity(
              (entries || []).filter((entry) => !entry.asRead).length
            );
        })
        .catch(() => {});
    refresh();
    const stop = window.electron.onActivityChanged?.(refresh);
    const open = () => {
      setAIMounted(true);
      setAIPane('activity');
      setMenuPaneRequest((previous) => ({
        pane: 'activity',
        token: (previous?.token || 0) + 1,
      }));
    };
    const action = (event: Event) => openActivityDestination((event as CustomEvent<BrowserActivity>).detail);
    window.addEventListener('kudiumbrowser-activity-action', action);
    window.addEventListener('kudiumbrowser-open-activity', open);
    return () => {
      active = false;
      stop?.();
      window.removeEventListener('kudiumbrowser-open-activity', open);
      window.removeEventListener('kudiumbrowser-activity-action', action);
    };
  }, []);
  useEffect(() => {
    let active = true;
    const refresh = () =>
      window.electron
        .passwordManager({ action: 'notes' })
        .then((result) => {
          if (active)
            setUnreadNotes(
              (
                result as import('../../../browser/passwordManager').VaultSummary[]
              ).filter((note) => note.asRead === false).length
            );
        })
        .catch(() => {});
    refresh();
    const stopNotes = window.electron.onPasswordManagerChanged?.(refresh);
    const open = () => {
      setAIMounted(true);
      setAIPane('notes');
      setMenuPaneRequest((previous) => ({
        pane: 'notes',
        token: (previous?.token || 0) + 1,
      }));
    };
    const stopOpenNote = window.electron.onOpenSavedNote?.(openTodoNote);
    window.addEventListener('kudiumbrowser-open-note', open);
    return () => {
      active = false;
      stopNotes?.();
      stopOpenNote?.();
      window.removeEventListener('kudiumbrowser-open-note', open);
    };
  }, []);
  const [developerRequest, setDeveloperRequest] = useState(0);
  const [terminalOpenRequest, setTerminalOpenRequest] = useState<{ groupId: string }>();
  const [menuPaneRequest, setMenuPaneRequest] = useState<SidebarMenuRequest>();
  const toggleSidebarPane = (pane: SidebarPage) => {
    if (focusAssistantPanel(pane)) return;
    setAIMounted(true);
    if (!pane.startsWith('native-')) setSavedAIPane(pane as import('../../../utils/hooks/useSidebarPages').BuiltinSidebarPage);
    rightPages.togglePage(pane);
  };
  const addToAI = (reference: AIContextReference, mode?: 'scope') => {
    setAIMounted(true);
    setAIPane('assistant');
    setAIContextRequest((previous) => ({
      reference,
      mode,
      token: (previous?.token || 0) + 1,
    }));
  };
  const { position: panelDock, change: setDefaultPanelDock } = usePanelDock();
  const retainedSidebarPages = useMemo(() => rightPages.pages.filter(page => !page.startsWith('native-') || sidebarPanels.panels.some(info => nativeSidebarPage(info) === page)), [rightPages.pages, sidebarPanels.panels]);
  const visibleSidebarPages = useMemo(() => sidebarPagesForLayout(retainedSidebarPages, rightPages.activePage, rightPages.layoutMode), [retainedSidebarPages, rightPages.activePage, rightPages.layoutMode]);
  const [aiWidth] = useState(() => {
    const saved = Number(
      localStorage.getItem('kudiumbrowser-ai-sidebar-width')
    );
    return saved >= 240 && Number.isFinite(saved) ? Math.min(saved, 1200) : 368;
  });
  const pageDock = useSidebarLayout({ pages: retainedSidebarPages, activePage: rightPages.activePage, layoutMode: rightPages.layoutMode, defaultPosition: panelDock, defaultWidth: aiWidth });
  const { widths: pageWidths, changeWidths: changePageWidths } = pageDock;
  const rightDockPages = visibleSidebarPages.filter(page => pageDock.position(page) === 'right');
  const leftDockPages = visibleSidebarPages.filter(page => pageDock.position(page) === 'left');
  const topDockPages = visibleSidebarPages.filter(page => pageDock.position(page) === 'top');
  const [leftColumns, setLeftColumns] = useState<HTMLDivElement | null>(null);
  const [topColumns, setTopColumns] = useState<HTMLDivElement | null>(null);
  const bottomDockPages = visibleSidebarPages.filter(page => pageDock.position(page) === 'bottom');
  const [bottomColumns, setBottomColumns] = useState<HTMLDivElement | null>(null);
  const panelHeight = pageDock.bottomHeight, topPanelHeight = pageDock.topHeight;
  const setPanelHeight = (height: number) => pageDock.changeHeight('bottom', height);
  const setTopPanelHeight = (height: number) => pageDock.changeHeight('top', height);
  const [bodyHeight, setBodyHeight] = useState(700);
  const panelMaxHeight = panelDockMaxHeight(bodyHeight, Number(!!topDockPages.length) + Number(!!bottomDockPages.length));
  const effectivePanelHeight = Math.min(panelHeight, panelMaxHeight);
  const effectiveTopPanelHeight = Math.min(topPanelHeight, panelMaxHeight);
  const workspaceResizeTarget = useRef<HTMLDivElement>(null);
  const [aiResizing, setAIResizing] = useState(false);
  const [bodyWidth, setBodyWidth] = useState(800);
  const body = useRef<HTMLDivElement>(null);
  const { appList, lastIndex } = useAppList();
  const [split, setSplit] = useState<SplitView | null>(() => {
    try {
      const raw = sessionStorage.getItem('kudium-window-split');
      return raw ? restoreSplit(raw, appList.filter(tab => !lockedGroup(tab)), appList[lastIndex]?.id) : null;
    } catch { return null; }
  });
  useEffect(() => {
    try {
      if (split) sessionStorage.setItem('kudium-window-split', JSON.stringify(split.panes.map(({ id, weight }) => ({ id, weight }))));
      else sessionStorage.removeItem('kudium-window-split');
    } catch { /* Window storage is optional. */ }
  }, [split]);
  // Side panels give way until every page and panel is at its minimum width.
  const pageCapacity = splitCapacity(bodyWidth - (leftDockPages.length + rightDockPages.length) * 248);
  const aiMaxWidth = panelDockMaxWidth(bodyWidth, Number(!!leftDockPages.length) + Number(!!rightDockPages.length), split?.panes.length);
  const effectiveAIWidth = Math.min(aiWidth, aiMaxWidth);
  const rightPageWidths = fittedSidebarPageWidths(rightDockPages, pageWidths, effectiveAIWidth, aiMaxWidth);
  const rightPanelsWidth = rightDockPages.length ? Math.min(aiMaxWidth, sidebarAreaWidth(rightDockPages, rightPageWidths)) : effectiveAIWidth;
  const leftPageWidths = fittedSidebarPageWidths(leftDockPages, pageWidths, effectiveAIWidth, aiMaxWidth);
  const leftPanelsWidth = leftDockPages.length ? Math.min(aiMaxWidth, sidebarAreaWidth(leftDockPages, leftPageWidths)) : effectiveAIWidth;
  useEffect(() => {
    if (aiResizing) return;
    try {
      localStorage.setItem('kudiumbrowser-ai-sidebar-width', String(aiWidth));
    } catch { /* Docking remains available when storage is unavailable. */ }
  }, [aiWidth, aiResizing]);
  useLayoutEffect(() => {
    const element = body.current;
    if (!element) return undefined;
    const measure = () => {
      const bounds = element.getBoundingClientRect();
      setBodyWidth(bounds.width);
      setBodyHeight(bounds.height);
    };
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    });
    observer.observe(element);
    measure();
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  const aiAttentionTab = aiAttention ? appList.find((tab) => tab.id === aiAttention && !tab.archived) : undefined;
  const aiAttentionGroup = aiAttentionTab ? groupKey(aiAttentionTab) : undefined;
  const aiWorkingTabs = appList.filter(
    (tab) => !tab.archived && !lockedGroup(tab) && aiWorkingTabIds.has(tab.id)
  );
  const { spaces, active } = useSpaces();
  const [scopePickerOpen, setScopePickerOpen] = useState(false);
  const scopeList = useRef<HTMLElement | null>(null);
  const scopeScroll = useRef(new Map<string, number>());
  const [revealRequest, setRevealRequest] = useState<{
    tabId: string; groupId: string; spaceId: string; favorite: boolean;
    inGroup?: boolean; initialize?: boolean;
  }>();
  const [groupSearch, setGroupSearch] = useState<{
    spaceId: string;
    value: string | null;
    groupId?: string;
  }>({ spaceId: active.id, value: null });
  const groupSearchValue =
    groupSearch.spaceId === active.id ? groupSearch.value : null;
  const searchingGroups = groupSearchValue !== null;
  const [spaceSearchFocusRequest, setSpaceSearchFocusRequest] = useState(0);
  const groupSearchGroupId = groupSearch.spaceId === active.id ? groupSearch.groupId : undefined;
  const filteringGroups = !!groupSearchValue?.trim() || !!groupSearchGroupId;
  const [spaceSearchSuggestionsOpen,setSpaceSearchSuggestionsOpen] = useState(false);
  const [spaceSearchMode, setSpaceSearchMode] = useState(savedSpaceSearchMode);
  // A chosen group already narrows the search to its own tabs.
  const listingSpaceTabs = searchingGroups && !groupSearchGroupId && spaceSearchMode === 'tabs';
  useEffect(() => {
    setGroupSearch({ spaceId: active.id, value: null });
    setScopePickerOpen(false);
  }, [active.id]);
  const [spaceFontSize, setSpaceFontSize] = useState(
    defaultPreferences.spaceFontSize
  );
  const [spaceBackground, setSpaceBackground] = useState(true);
  const [showSpaceSuggestions, setShowSpaceSuggestions] = useState(true);
  const [widgetColumns, setWidgetColumns] = useState<WidgetColumns|null>(null);
  const [favoritesLayout, setFavoritesLayout] = useState(defaultPreferences.favoritesLayout);
  const spaceDrag = useRef<string | undefined>(undefined);
  const [translucentChrome, setTranslucentChrome] = useState(true);
  const [translucentAI, setTranslucentAI] = useState(defaultPreferences.translucentAI);
  const [showExtensionIcons, setShowExtensionIcons] = useState(true);
  const [tabOverflowMode, setTabOverflowMode] = useState<'dropdown' | 'scroll'>(
    'scroll'
  );
  const [horizontalTabPreviews, setHorizontalTabPreviews] = useState(false);
  const [hoverTabPreviews, setHoverTabPreviews] = useState(false);
  const tabThumbnails = useTabThumbnails();
  const [tabDisplayMode, setTabDisplayMode] = useState<
    BrowserPreferences['tabDisplayMode']
  >('horizontal');
  const showHorizontalTabs =
    tabDisplayMode === 'horizontal' || tabDisplayMode === 'horizontal-only';
  const [folderHoverPreviews, setFolderHoverPreviews] = useState(true);
  const [nestedLinkTabs, setNestedLinkTabs] = useState(true);
  const [showUnpinnedGroups, setShowUnpinnedGroups] = useState(false);
  const [autoCollapseGroups, setAutoCollapseGroups] = useState<BrowserPreferences['autoCollapseGroups']>('after-inactivity');
  const [autoCollapseGroupsAfterMinutes, setAutoCollapseGroupsAfterMinutes] = useState(60);
  const [quickTabsClose, setQuickTabsClose] = useState<QuickTabClose>('12h');
  const [quickTabsCloseAfterMinutes, setQuickTabsCloseAfterMinutes] = useState(12 * 60);
  const touchGroupActivity = useRef<(item: IApp) => void>(() => {});
  const preview = useAnchoredPreview();
  const { target: previewTarget, close: closePreview } = preview;
  const [preferredAddressBarPlacement, setAddressBarPlacement] = useState<
    'page' | 'sidebar' | 'header'
  >(() => {
    // Last known position, so the address bar does not move while preferences load.
    try {
      const saved = localStorage.getItem('kudiumbrowser-address-placement');
      return saved === 'sidebar' || saved === 'header' ? saved : 'page';
    } catch {
      return 'page';
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('kudiumbrowser-address-placement', preferredAddressBarPlacement);
    } catch { /* Storage can be unavailable; preferences remain authoritative. */ }
  }, [preferredAddressBarPlacement]);
  const [addressBarFullUrl, setAddressBarFullUrl] = useState(false);
  const [showLinkPreview, setShowLinkPreview] = useState(true);
  const [autofillExcludedSites, setAutofillExcludedSites] = useState<string[]>(
    []
  );
  const [addressBarExtensionsExpanded, setAddressBarExtensionsExpanded] =
    useState(false);
  const [extensionToolbarOrder, setExtensionToolbarOrder] = useState<
    string[] | null
  >(null);
  const [recoveryDismissed, setRecoveryDismissed] = useState(false);
  const [recoveryCopyStatus, setRecoveryCopyStatus] =
    useState('Copy recovery data');
  const [paletteQuery, setPaletteQuery] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteGroup, setPaletteGroup] = useState<IApp>();
  useEffect(() => {
    if (paletteOpen) window.electron?.telemetry?.feature('command_opened');
  }, [paletteOpen]);
  const [spaceDialog, setSpaceDialog] = useState(false);
  const [editingSpace, setEditingSpace] = useState<string>();
  const [spaceName, setSpaceName] = useState('');
  const [spaceIcon, setSpaceIcon] = useState<SpaceIconName>('layers');
  const [spaceIconImage, setSpaceIconImage] = useState('');
  const [spaceEmoji, setSpaceEmoji] = useState('');
  const [spaceCustomColor, setSpaceCustomColor] = useState('');
  const [spaceDefaultGradient, setSpaceDefaultGradient] = useState<string>();
  const [spaceFrameTint, setSpaceFrameTint] = useState('');
  const [spaceAppearance, setSpaceAppearance] = useState<WorkspaceAppearance>();
  const [browserAppearance, setBrowserAppearance] = useState<WorkspaceAppearance | undefined>(() => window.electron?.appTheme?.initialAppearance);
  const [spaceAmbient, setSpaceAmbient] = useState<AmbientSettings>();
  const [spaceAutoTidyTabs, setSpaceAutoTidyTabs] = useState(true);
  const [spaceUseWebsiteColors, setSpaceUseWebsiteColors] = useState(false);
  const [spaceColor, setSpaceColor] = useState<SpaceColor>('iris');
  const lastSpaceSuggestion = useRef<WorkspaceAppearance | undefined>(undefined);
  const openCreateSpace = () => {
    setEditingSpace(undefined);
    setSpaceName('');
    setSpaceIcon('layers');
    setSpaceIconImage('');
    setSpaceEmoji('');
    setSpaceColor('iris');
    setSpaceCustomColor('');
    setSpaceDefaultGradient(undefined);
    setSpaceFrameTint('');
    lastSpaceSuggestion.current = randomSpaceBackground(lastSpaceSuggestion.current);
    const defaults = newSpaceDefaults(lastSpaceSuggestion.current);
    setSpaceAppearance(defaults.appearance);
    setSpaceAmbient(defaults.ambient);
    setSpaceAutoTidyTabs(defaults.autoTidyTabs);
    setSpaceUseWebsiteColors(defaults.useWebsiteColors);
    setSpaceDialog(true);
  };
  const [favoriteRename, setFavoriteRename] = useState<IApp>();
  const [favoriteName, setFavoriteName] = useState('');
  const [folderDialog, setFolderDialog] = useState(false);
  const [deletingCollection, setDeletingCollection] = useState<{
    id: string;
    name: string;
    spaceId: string;
  }>();
  const [folderName, setFolderName] = useState('');
  const [folderIcon, setFolderIcon] = useState<{ emoji: string; image: string; focusColor?: string }>({ emoji: '', image: '' });
  const [editingFolder, setEditingFolder] = useState<string>();
  const collectionDraft = (id: string): Collection => ({
    id, name: folderName.trim(), iconEmoji: folderIcon.emoji || undefined,
    iconImage: folderIcon.image || undefined, focusColor: folderIcon.focusColor,
  });
  const openCollectionSettings = (folder: Collection) => {
    preview.close();
    setEditingFolder(folder.id);
    setFolderName(folder.name);
    setFolderIcon({
      emoji: folder.iconEmoji || '',
      image: folder.iconImage || '',
      focusColor: folder.focusColor,
    });
    setFolderDialog(true);
  };

  const [folderFeedback, setFolderFeedback] = useState<{
    id: string;
    text: string;
  }>();
  const [collapsedFolders, setCollapsedFolders] = useCollapsedItems(
    'kudiumbrowser-collapsed-folders'
  );
  const favorites = useMemo(
    () =>
      appList.filter(
        (item, index, all) =>
          item.favorite &&
          !item.archived &&
          all.findIndex(
            (entry) =>
              entry.favorite &&
              !entry.archived &&
              groupKey(entry) === groupKey(item)
          ) === index
      ),
    [appList]
  );
  const favoriteTabs = useMemo(() => singleFavoriteTabs(appList), [appList]);
  const favoriteItems = useMemo(() => orderedFavoriteItems(appList), [appList]);
  const tabLabelCache = useRef(createTabLabelCache());
  const [titleSlot, setTitleSlot] = useState<HTMLDivElement | null>(null);
  // The sidebar can browse another space without changing the window's page.
  // Keep the selection's space for fallback when that page is actually closed.
  const [tabSelection, setTabSelection] = useState(() => {
    const last = appList[lastIndex];
    return {
      spaceId: last && !last.favorite ? last.spaceId || 'default' : active.id,
      id: last?.id || active.selectedAppId,
    };
  });
  const selectedId = tabSelection.id;
  const setSelectedId = useCallback((id: string | undefined, spaceId: string) => {
    setTerminalOpenRequest(undefined);
    setTabSelection(previous => previous.spaceId === spaceId && previous.id === id
      ? previous : { spaceId, id });
  }, []);
  const [minimizedPages, setMinimizedPages] = useState<MinimizedPage[]>([]);
  const [pageFlight, setPageFlight] = useState<PageFlightState | null>(null);
  const [snapshots, setSnapshots] = useState<BrowserSnapshot[]>([]);
  const [windowMirrors, setWindowMirrors] = useState<BrowserSnapshot[]>([]);
  const windowDrag = useRef<
    | {
        token: string;
        handled: boolean;
        cancelled: boolean;
      }
    | undefined
  >(undefined);
  const [states, setStates] = useState<Record<string, BrowserState>>({});
  const tabStatesRef = useRef(states);
  tabStatesRef.current = states;
  const { marks: unreadMarks, update: markTabs } = useUnreadTabs();
  useEffect(() => {
    if (!unreadMarks.size) return;
    const archived = appList.filter(tab => tab.archived && unreadMarks.has(tab.id));
    if (archived.length) markTabs(archived.map(tab => tab.id));
  }, [appList, unreadMarks, markTabs]);
  const unreadTabs = useMemo(() => {
    if (!unreadMarks.size) return [];
    const candidates = new Map(appList.map(tab => [tab.id, tab]));
    const workspace = windowWorkspace.state();
    if (workspace?.kind === 'workspace' && !workspace.private && workspace.reservedIds.length) {
      const reserved = new Set(workspace.reservedIds);
      for (const tab of AppManager.getStored()) {
        if (reserved.has(tab.id) && unreadMarks.has(tab.id) && !candidates.has(tab.id))
          candidates.set(tab.id, tab);
      }
    }
    return Array.from(unreadMarks)
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
      .flatMap(([id, timestamp]) => {
        const tab = candidates.get(id);
        if (!tab || tab.archived || lockedGroup(tab, groupAccess) ||
            (!tab.favorite && (tab.spaceId || 'default') !== active.id) ||
            (timestamp > 0 && activeAI.has(id))) return [];
        return [tab];
      });
  }, [unreadMarks, appList, groupAccess, active.id, activeAI]);
  const tabActivity = useCallback((tab: IApp): TabActivity | undefined => {
    const activity = aiAttention === tab.id ? 'attention'
      : activeAI.has(tab.id) ? 'ai'
      : states[tab.id]?.loading ? 'loading' : unreadMarks.has(tab.id) ? 'unread' : undefined;
    return activity && !lockedGroup(tab, groupAccess) ? activity : undefined;
  }, [aiAttention, activeAI, states, groupAccess, unreadMarks]);
  const aiHoverLabel = (tab: IApp) =>
    activeAI.has(tab.id) && tabActivity(tab) === 'ai' ? activeAI.get(tab.id) : undefined;
  const aiWorkingTabDetails: AIWorkingTab[] = aiWorkingTabs.map(tab => {
    const owners = Object.values(aiActivities).filter(activity => activity.workingTabIds.includes(tab.id));
    return {id:tab.id, name:tab.customName || states[tab.id]?.title || tab.name,
      icon:tab.icon, tab, url:states[tab.id]?.url || tab.url, thumbnail:tabThumbnails[tab.id],
      agentName:owners.map(activity => activity.agentName).join(', '),
      agentIds:owners.map(activity => activity.agentId),
      conversationId:owners.find(activity => activity.conversationId)?.conversationId,
      active:owners.some(activity => activity.activeTabId === tab.id),
      waitingForReply:owners.some(activity => !!activity.feedbackId),
    };
  });
  // Panels follow the tabs. Their IDs are reserved, so they open and stop
  // through the panel that owns the work.
  aiWorkingTabDetails.push(...panelActivities.map(activity => ({
    ...activity, panel:'devices' as const, active:!activity.waitingForReply, agentIds:[activity.id],
  })));
  const stopAIWorkingTab = async (tab: AIWorkingTab) => {
    try {
      if (tab.panel) {
        await browser.devices({ action:'stop-ai' });
        return;
      }
      await window.electron.ai.stopWorkingTab(tab.id, tab.agentIds || []);
    } catch (error) { setMoveMessage(String(error)); }
  };
  const focusAIWorkingTab = (id: string) => {
    if (aiWorkingTabDetails.some(item => item.id === id && item.panel)) {
      setDownloadsOpen(false);
      revealDevices();
      return;
    }
    const tab = AppManager.getAll().find(item => item.id === id);
    if (!tab || tab.archived || lockedGroup(tab)) return;
    setDownloadsOpen(false);
    select(tab);
    const conversationId = aiWorkingTabDetails.find(item => item.id === id)?.conversationId;
    if (conversationId) {
      setAIMounted(true);
      setAIPane('assistant');
      setMenuPaneRequest(previous => ({pane:'assistant', conversationId, token:(previous?.token || 0) + 1}));
    }
  };
  useEffect(() => {
    setStates((previous) =>
      Object.fromEntries(
        Object.entries(previous).filter(([id]) => {
          const item = AppManager.getBy('id', id);
          return item && !lockedGroup(item);
        })
      )
    );
  }, [groupAccess]);

  const [address, setAddress] = useState('');
  const [editingAddress, setEditingAddress] = useState(false);
  const pendingAddressFocus = useRef<string | undefined>(undefined);
  const addressEditingTab = useRef<string | undefined>(undefined);
  const [smartLabelsEnabled, setSmartLabelsEnabled] = useState(true);
  const [groupDialog, setGroupDialog] = useState<{
    item: IApp;
    creating?: boolean;
    project?: Extract<SidebarDropResult, { kind: 'project' }>;
  }>();
  const editingGroup = groupDialog?.item;
  const setEditingGroup = useCallback((item: IApp | undefined) => {
    setGroupDialog(item ? { item } : undefined);
  }, []);
  const [fileDragging, setFileDragging] = useState(false);
  const [panelDragging, setPanelDragging] = useState(false);
  const openNewGroup = useCallback(
    (
      spaceId: string,
      options: {
        folderId?: string;
        project?: Extract<SidebarDropResult, { kind: 'project' }>;
      } = {}
    ) => {
      setGroupDialog({
        creating: true,
        project: options.project,
        item: {
          id: crypto.randomUUID(),
          sessionId: crypto.randomUUID(),
          name: options.project?.name || '',
          sessionName: options.project?.name || '',
          sessionSlug: options.project?.slug,
          url: 'about:blank',
          icon: '',
          spaceId,
          pinned: true,
          ...(options.folderId
            ? {
                folderId: options.folderId,
                groupDisplay: 'folder' as const,
                sessionMode: 'collection' as const,
              }
            : {}),
        },
      });
    },
    []
  );
  const sidebarDropBusy = useRef(false);
  const [groupPersonalData, setGroupPersonalData] = useState(false);
  useEffect(() => setGroupPersonalData(false), [editingGroup?.id]);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [wakeRevision, setWakeRevision] = useState(0);
  const [featureTourOpen, setFeatureTourOpen] = useState(false);
  const [onboardingError, setOnboardingError] = useState('');
  const onboardingCompletion = useRef<Promise<void> | undefined>(undefined);
  const onboardingCompleted = useRef(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [quickAccessOpen, setQuickAccessOpen] = useState(false);
  const [sidebarBoundary, setSidebarBoundary] = useState<HTMLElement | null>(
    null
  );
  const [pageCapture, setPageCapture] = useState<{
    tabId: string;
    mode: PageCaptureMode;
  }>();
  const [siteSettingsOpen, setSiteSettingsOpen] = useState(false);
  const [extensionPickerOpen, setExtensionPickerOpen] = useState(false);
  const closeExtensionPicker = useCallback(
    () => setExtensionPickerOpen(false),
    []
  );
  const [dragged, setDragged] = useState<{
    id: string;
    axis: 'vertical' | 'horizontal';
  }>();
  const [collectionDrag, setCollectionDrag] = useState<{ id: string; spaceId: string }>();
  const favoriteDrag = useRef<string | undefined>(undefined);
  const [collectionDrop, setCollectionDrop] = useState<{ id: string; after: boolean }>();
  const [dropTarget, setDropTarget] = useState<string>();
  const [moveMessage, setMoveMessage] = useState('');
  // Move/Copy to Group open a searchable picker where the tab menu was shown.
  const [tabGroupPicker, setTabGroupPicker] = useState<{ tab: IApp; copy: boolean; x: number; y: number } | null>(null);
  const lastMenuPoint = useRef<{ x: number; y: number; at: number } | null>(null);
  const closeTabGroupPicker = useCallback((open: boolean) => { if (!open) setTabGroupPicker(null); }, []);
  useEffect(() => {
    const remember = (event: MouseEvent) => {
      lastMenuPoint.current = { x: event.clientX, y: event.clientY, at: Date.now() };
    };
    window.addEventListener('contextmenu', remember, true);
    return () => window.removeEventListener('contextmenu', remember, true);
  }, []);
  const [closedGroupUndo, setClosedGroupUndo] = useState<{
    kind: 'group' | 'tab';
    ids: string[];
    selectedId: string;
    name: string;
  }>();
  useEffect(() => {
    if (!closedGroupUndo) return undefined;
    const timer = setTimeout(() => setClosedGroupUndo(undefined), 10000);
    return () => clearTimeout(timer);
  }, [closedGroupUndo]);
  const [renameTarget, setRenameTarget] = useState<{
    id: string;
    axis: 'vertical' | 'horizontal' | 'folder';
  }>();
  const [findOpen, setFindOpen] = useState(false);
  const [aiPromptRequest, setAIPromptRequest] = useState<{
    text: string;
    token: number;
    append?: boolean;
  }>();
  useEffect(
    () => browser.onAIFillForm?.((sourceId) => {
      const source = AppManager.getAll().find(tab => tab.id === sourceId && !tab.archived);
      if (!source || lockedGroup(source)) return;
      setAIMounted(true);
      setAIPane('assistant');
      setAIContextRequest(previous => ({
        reference: { kind: 'tab', id: source.id },
        token: (previous?.token || 0) + 1,
      }));
      setAIPromptRequest(previous => ({
        text: 'Fill this form with my saved Personal Data. Ask me if anything is missing or unclear, and securely save any new details I provide for next time. Don’t submit the form.',
        append: true,
        token: (previous?.token || 0) + 1,
      }));
    }),
    [setAIPane]
  );
  useEffect(
    () =>
      browser.onAISelection?.((text) => {
        setAIMounted(true);
        setAIPane('assistant');
        setAIPromptRequest((previous) => ({
          text,
          append: true,
          token: (previous?.token || 0) + 1,
        }));
      }),
    [setAIPane]
  );
  useEffect(() => {
    const discuss = (event: Event) => {
      const text = (event as CustomEvent).detail;
      if (typeof text !== 'string' || !text.trim() || text.length > 4000) return;
      setAIMounted(true);
      setAIPane('assistant');
      setAIPromptRequest((previous) => ({
        text,
        token: (previous?.token || 0) + 1,
      }));
    };
    window.addEventListener('kudiumbrowser-discuss-todo', discuss);
    return () => window.removeEventListener('kudiumbrowser-discuss-todo', discuss);
  }, [setAIPane]);
  useEffect(
    () =>
      window.electron.siteDeveloper?.onAskAI?.((text) => {
        setAIMounted(true);
        setAIPane('assistant');
        setAIPromptRequest((previous) => ({
          text,
          token: (previous?.token || 0) + 1,
        }));
      }),
    [setAIPane]
  );
  useEffect(() => {
    const reference = (event: Event) => {
      const { detail } = event as CustomEvent;
      if (
        !detail ||
        typeof detail.sourceId !== 'string' ||
        typeof detail.path !== 'string' ||
        !detail.path ||
        detail.path.length > 4000
      )
        return;
      const source = AppManager.getAll().find(
        (tab) => tab.id === detail.sourceId && !tab.archived
      );
      if (!source || lockedGroup(source)) return;
      setAIMounted(true);
      setAIPane('assistant');
      setAIContextRequest((previous) => ({
        reference: { kind: 'tab', id: source.id },
        token: (previous?.token || 0) + 1,
      }));
      setAIPromptRequest((previous) => ({
        text: `Help me edit the project file ${JSON.stringify(
          detail.path
        )} in the attached group’s linked folder. Read its current contents using project_files before making changes.\n\nMy changes: `,
        token: (previous?.token || 0) + 1,
      }));
    };
    window.addEventListener('kudiumbrowser-reference-project-file', reference);
    return () =>
      window.removeEventListener(
        'kudiumbrowser-reference-project-file',
        reference
      );
  }, [setAIPane]);
  const [findValue, setFindValue] = useState('');
  const [libraryTab, setLibraryTab] = useState<
    'downloads' | 'history' | 'archive'
  >('downloads');
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const [downloadRecords, setDownloadRecords] = useState<DownloadRecord[]>([]);
  const unseenDownloads = downloadRecords.filter(
    record => record.state === 'completed' && !record.viewed
  ).length;
  const markDownloadsViewed = useCallback(() => {
    if (unseenDownloads) void browser.downloads('viewed').catch(() => {});
  }, [unseenDownloads]);
  useEffect(() => {
    if (downloadsOpen && libraryTab === 'downloads') markDownloadsViewed();
  }, [downloadsOpen, libraryTab, markDownloadsViewed]);
  useEffect(() => {
    let alive = true;
    let updated = false;
    const updateCount = (records: DownloadRecord[]) => {
      if (alive) {
        setDownloadRecords(records);
      }
    };
    const stop = browser.onDownloads((records) => {
      updated = true;
      updateCount(records);
    });
    browser
      .downloads('get')
      .then((records) => {
        if (!updated) updateCount(records);
        return null;
      })
      .catch(() => {});
    return () => {
      alive = false;
      stop();
    };
  }, []);
  const systemSpacesLabel = 'System spaces';
  const [compact, updateCompact] = useState(() => {
    try {
      return (
        localStorage.getItem('kudiumbrowser-sidebar-visible-mode') === 'compact'
      );
    } catch {
      return false;
    }
  });
  const [sidebarHidden, setSidebarHidden] = useState(() => {
    try {
      return localStorage.getItem('kudiumbrowser-sidebar-hidden') === 'true';
    } catch {
      return false;
    }
  });
  const addressBarPlacement =
    preferredAddressBarPlacement !== 'page' && (sidebarHidden || compact)
      ? 'header'
      : preferredAddressBarPlacement;
  const pageHeaderHeight = addressBarPlacement === 'page' ? PANEL_HEADER_HEIGHT : 0;
  const setCompact = useCallback((value: boolean) => {
    updateCompact(value);
    setSidebarHidden(false);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(
        'kudiumbrowser-sidebar-visible-mode',
        compact ? 'compact' : 'expanded'
      );
      localStorage.setItem(
        'kudiumbrowser-sidebar-hidden',
        String(sidebarHidden)
      );
    } catch {
      /* Keep layout usable when storage is unavailable. */
    }
  }, [compact, sidebarHidden]);
  const [sidebarDirection, setSidebarDirection] = useState(1);
  const libraryPages = {
    downloads: DOWNLOADS_PAGE,
    history: HISTORY_PAGE,
    archive: ARCHIVE_PAGE,
  };
  const libraryPage = libraryPages[libraryTab];
  const sidebarPage = downloadsOpen ? libraryPage : active.id;
  const sidebarPages = useMemo(
    () => [
      DOWNLOADS_PAGE,
      HISTORY_PAGE,
      ARCHIVE_PAGE,
      ...spaces.map((space) => space.id),
    ],
    [spaces]
  );
  const activateSidebarPage = useCallback(
    (page: string) => {
      setSidebarDirection(
        sidebarPages.indexOf(page) >= sidebarPages.indexOf(sidebarPage) ? 1 : -1
      );
      setCompact(false);
      if (
        page === DOWNLOADS_PAGE ||
        page === HISTORY_PAGE ||
        page === ARCHIVE_PAGE
      ) {
        let nextLibraryTab: typeof libraryTab = 'archive';
        if (page === DOWNLOADS_PAGE) nextLibraryTab = 'downloads';
        else if (page === HISTORY_PAGE) nextLibraryTab = 'history';
        setLibraryTab(nextLibraryTab);
        setDownloadsOpen(true);
      } else {
        setDownloadsOpen(false);
        SpaceManager.select(page);
      }
    },
    [sidebarPages, sidebarPage, setCompact]
  );
  const showSystemMenu = async () => {
    const choice = await browser.nativeMenu([
      { id: 'downloads', label: 'Downloads' },
      { id: 'history', label: 'History' },
      { id: 'archive', label: 'Archive' },
      { type: 'separator' },
      { id: 'browse', label: 'Return to browsing', enabled: downloadsOpen },
      { id: 'new-tab', label: 'New tab or group' },
      { id: 'new-space', label: 'Create space…' },
      { id: 'settings', label: 'Settings…' },
    ]);
    if (choice === 'downloads') activateSidebarPage(DOWNLOADS_PAGE);
    if (choice === 'history') activateSidebarPage(HISTORY_PAGE);
    if (choice === 'archive') activateSidebarPage(ARCHIVE_PAGE);
    if (choice === 'browse') activateSidebarPage(active.id);
    if (choice === 'new-tab') setPaletteOpen(true);
    if (choice === 'new-space') openCreateSpace();
    if (choice === 'settings') browser.preferences('open');
  };
  const swipeSidebar = useCallback(
    (direction: number) => {
      activateSidebarPage(
        adjacentSidebarPage(sidebarPages, sidebarPage, direction)
      );
      setSidebarDirection(direction);
    },
    [activateSidebarPage, sidebarPages, sidebarPage]
  );
  const [sidebarWidth, setSidebarWidth] = useState(savedSidebarWidth);
  const [sidebarResizing, setSidebarResizing] = useState(false);
  useEffect(() => {
    if (!sidebarResizing)
      localStorage.setItem('kudiumbrowser-sidebar-width', String(sidebarWidth));
  }, [sidebarWidth, sidebarResizing]);
  const viewport = useRef<HTMLDivElement>(null);
  const [closedGroups, setClosedGroups] = useState<Set<string>>(
    () => new Set()
  );
  const [closedTabs, setClosedTabs] = useState<Set<string>>(() => new Set());
  const [restingSpaces, setRestingSpaces] = useState<Set<string>>(() => new Set());
  const availableTabs = appList.filter(
    (item) => !closedGroups.has(aiGroupId(item)) && !closedTabs.has(item.id)
  );
  const recentTabsReader = useRef<ReturnType<typeof useTabSwitcher>['getRecentTabs'] | undefined>(undefined);
  const previousSelectedTab = useRef<IApp | undefined>(undefined);
  const selectable = (item: IApp) => !lockedGroup(item) &&
    !closedGroups.has(aiGroupId(item)) && !closedTabs.has(item.id);
  const selected = restingSpaces.has(tabSelection.spaceId) ? undefined :
    availableTabs.find(
      (item) =>
        item.id === selectedId && !item.archived && !lockedGroup(item)
    ) ||
    nextTabAfterRemoval(
      appList,
      appList.find(tab => tab.id === selectedId) ||
        (previousSelectedTab.current?.id === selectedId ? previousSelectedTab.current : undefined),
      recentTabsReader.current?.(appList.length).map(tab => tab.id) || [],
      tabSelection.spaceId,
      selectable,
    );
  previousSelectedTab.current = selected;
  useEffect(() => {
    if (!pendingAddressFocus.current || pendingAddressFocus.current !== selected?.id) return;
    pendingAddressFocus.current = undefined;
    const frame = requestAnimationFrame(focusAddressField);
    return () => cancelAnimationFrame(frame);
  }, [selected?.id]);
  const externalSource = useRef(selected);
  externalSource.current = selected;
  const tabGroups = useMemo(
    () => getTabGroups(appList, active.id),
    [appList, active.id]
  );
  const { resolved: resolvedScope, setScope } = useSpaceScope(active.id, tabGroups, active.folders);
  const scopeActive = resolvedScope.active;
  const spaceLayout = useSpaceLayout(active.id, favoritesLayout);
  type SidebarGroup = 'favorites' | 'quick' | 'unread' | { groupId: string };
  const [sidebarSection, setSidebarSection] = useState<Record<string, SidebarGroup | undefined>>({});
  const browsing = sidebarSection[active.id];
  const groupLayout = spaceLayout.layout === 'groups' && !scopeActive && !compact;
  const groupView = groupLayout && !searchingGroups && !filteringGroups;
  useLayoutEffect(() => {
    if (browsing === 'unread' && !unreadTabs.length)
      setSidebarSection(previous => ({ ...previous, [active.id]: undefined }));
  }, [active.id, browsing, unreadTabs.length]);
  // In Group View the chosen folder controls the tab list, not the native page.
  const sidebarTab = useMemo(() => {
    if (!groupView || browsing) return undefined;
    if (selected && (selected.spaceId || 'default') === active.id) return selected;
    return appList.find(tab => tab.id === active.selectedAppId && !tab.archived &&
      (tab.spaceId || 'default') === active.id && !lockedGroup(tab, groupAccess));
  }, [groupView, browsing, selected, appList, active.id, active.selectedAppId, groupAccess]);
  const sidebarGroupId = typeof browsing === 'object' ? browsing.groupId
    : sidebarTab && !isQuickTab(sidebarTab) && !sidebarTab.favorite ? groupKey(sidebarTab) : undefined;
  const selectedGroup = groupView && sidebarGroupId
    ? tabGroups.find(item => groupKey(item) === sidebarGroupId && !lockedGroup(item)) : undefined;
  const section = typeof browsing === 'string' ? browsing
    : selectedGroup ? 'group' : sidebarTab && isQuickTab(sidebarTab) ? 'quick' : 'favorites';
  const chooseSection = (next?: SidebarGroup) => {
    setSidebarSection(previous => previous[active.id] === next ? previous : { ...previous, [active.id]: next });
  };
  const browseSection = (next: SidebarGroup) => {
    closePreview();
    setRevealRequest(undefined);
    chooseSection(next);
  };
  const groupPane = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!groupView || !selected) return;
    groupPane.current?.querySelector<HTMLElement>(`[data-sidebar-tab-id="${CSS.escape(selected.id)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [groupView, selected?.id, section]);
  const lastPage = useRef({ space: active.id, id: selected?.id });
  useLayoutEffect(() => {
    // A favorite shortcut opens its existing tab without leaving the list.
    // Group navigation and Show tab in group clear the list explicitly.
    const current = sidebarSection[active.id];
    if (lastPage.current.space === active.id && lastPage.current.id !== selected?.id &&
        current && !(current === 'favorites' && selected?.tabFavorite)) chooseSection();
    lastPage.current = { space: active.id, id: selected?.id };
  }, [active.id, selected?.id]);
  const groupKeys = useGroupSlots(
    active.id, tabGroups, active.folders,
    showUnpinnedGroups || windowWorkspace.state()?.kind === 'temporary',
    !!windowWorkspace.state()?.private || windowWorkspace.state()?.kind === 'temporary',
  );
  const scopedGroups = resolvedScope.groups;
  const scopedCollections = resolvedScope.collections;
  const scopeSummary = useMemo(() => {
    const collectionNames = new Map(
      active.folders.map((folder) => [folder.id, folder.name]),
    );
    const groupNames = new Map(
      tabGroups.map((group) => [
        groupKey(group),
        group.sessionName || group.name,
      ]),
    );
    const names = [
      ...resolvedScope.scope.collectionIds.map((id) => collectionNames.get(id)),
      ...resolvedScope.scope.groupIds.map((id) => groupNames.get(id)),
    ].filter(Boolean);
    return names.length
      ? `${names[0]}${names.length > 1 ? ` + ${names.length - 1}` : ''}`
      : '';
  }, [resolvedScope, active.folders, tabGroups]);
  const changeScope = (next: SpaceScope) => {
    closePreview();
    const entering =
      !scopeActive && !!(next.groupIds.length + next.collectionIds.length);
    if (entering)
      scopeScroll.current.set(active.id, scopeList.current?.scrollTop || 0);
    setScope(next);
  };
  const focusGroup = (item: IApp) => {
    if (
      (item.spaceId || 'default') !== active.id ||
      item.archived ||
      item.favorite
    )
      return;
    setGroupSearch({ spaceId: active.id, value: null });
    changeScope({ groupIds: [groupKey(item)], collectionIds: [] });
  };
  const focusCollection = (id: string) => {
    if (!active.folders.some((folder) => folder.id === id)) return;
    setGroupSearch({ spaceId: active.id, value: null });
    changeScope({ groupIds: [], collectionIds: [id] });
  };
  useLayoutEffect(() => {
    if (!scopeActive && scopeScroll.current.has(active.id)) {
      if (scopeList.current) scopeList.current.scrollTop = scopeScroll.current.get(active.id) || 0;
      scopeScroll.current.delete(active.id);
    } else if (scopeActive && scopeList.current) scopeList.current.scrollTop = 0;
  }, [scopeActive, active.id]);
  const scopedSearchTabs = useMemo(
    () =>
      appList
        .filter(
          (tab) =>
            !tab.archived &&
            !lockedGroup(tab) &&
            (tab.spaceId || 'default') === active.id &&
            (!scopeActive || resolvedScope.included.has(groupKey(tab))),
        )
        .map((tab) => ({
          ...tab,
          name: states[tab.id]?.title || tab.name,
          url: states[tab.id]?.url || tab.url,
        })),
    [appList, active.id, scopeActive, resolvedScope, states, groupAccess],
  );
  const [columnQuery, setColumnQuery] = useState('');
  useLayoutEffect(() => { setColumnQuery(''); }, [active.id, groupView]);
  const filteringColumn = groupView && !!columnQuery.trim();
  const filteringTree = filteringGroups || filteringColumn;
  const treeQuery = groupView ? columnQuery : groupSearchValue;
  const filteredGroups = useMemo(
    () =>
      filterSpaceGroups(
        (filteringGroups
          ? [
              ...scopedGroups,
              ...(!scopeActive ? favorites : []).filter(
                (item) => (item.spaceId || 'default') === active.id
              ),
            ]
          : scopedGroups).filter(group => !groupSearchGroupId || groupKey(group) === groupSearchGroupId),
        active.folders,
        treeQuery || '',
        groupSearchGroupId ? scopedSearchTabs : []
      ),
    [
      scopedGroups,
      scopeActive,
      active.folders,
      active.id,
      treeQuery,
      groupSearchGroupId,
      filteringGroups,
      favorites,
      scopedSearchTabs,
      groupAccess,
    ]
  );
  const filteredGroupsByCollection = useMemo(() => {
    const index = new Map<string, IApp[]>();
    for (const group of filteredGroups) {
      if (!group.folderId) continue;
      const members = index.get(group.folderId) || [];
      members.push(group);
      index.set(group.folderId, members);
    }
    return index;
  }, [filteredGroups]);
  const spaceTabResults = useMemo(
    () => listingSpaceTabs ? searchSpaceTabs(scopedSearchTabs, active.folders, groupSearchValue || '') : [],
    [listingSpaceTabs, scopedSearchTabs, active.folders, groupSearchValue],
  );
  const searchResults = useMemo(() => {
    if (!filteringGroups || !groupSearchGroupId) return [];
    const byGroup = new Map(
      filteredGroups.map((group) => [groupKey(group), group])
    );
    return scopedSearchTabs
      .filter((tab) => {
        const group = byGroup.get(groupKey(tab));
        return (
          !!group &&
          searchSpaceGroupTabs(
            group,
            [tab],
            active.folders,
            groupSearchValue || ''
          ).length > 0
        );
      });
  }, [
    filteringGroups,
    groupSearchGroupId,
    filteredGroups,
    scopedSearchTabs,
    active.id,
    active.folders,
    states,
    groupSearchValue,
    groupAccess,
  ]);
  const searchSuggestionGroups = useMemo(() => {
    if (!searchingGroups) return [];
    const eligible = new Set(scopedSearchTabs.map(tab=>groupKey(tab)));
    return tabGroups.filter(group=>eligible.has(groupKey(group)) && !lockedGroup(group));
  },[tabGroups,scopedSearchTabs,groupAccess,searchingGroups]);
  const previewIndex = useMemo(() => {
    const byId = new Map<string, IApp>();
    const tabs = new Map<string, IApp[]>();
    const folders = new Map<string, IApp[]>();
    appList.forEach((item) => {
      byId.set(item.id, item);
      if (item.archived) return;
      const key = `${item.spaceId || 'default'}:${groupKey(item)}`;
      const group = tabs.get(key) || [];
      group.push(item);
      tabs.set(key, group);
    });
    // Sort the per-group copies once for both expanded rows and previews.
    for (const group of tabs.values()) {
      if (group.length > 1 && group.some(tab => tab.tabPinned || tab.sessionHomeURL))
        group.sort(compareGroupTabs);
    }
    tabGroups.forEach((item) => {
      if (!item.folderId) return;
      const group = folders.get(item.folderId) || [];
      group.push(item);
      folders.set(item.folderId, group);
    });
    const tabsForGroup = (item: IApp) =>
      tabs.get(`${item.spaceId || 'default'}:${groupKey(item)}`) || [];
    return { byId, tabs, folders, tabsForGroup };
  }, [appList, tabGroups]);
  const { tabsForGroup } = previewIndex;
  const previewItems = useMemo(() => {
    const target = previewTarget;
    if (!target) return [];
    if (target.kind === 'folder')
      return (previewIndex.folders.get(target.id) || []).filter(item => !scopeActive || resolvedScope.included.has(groupKey(item)));
    const item = previewIndex.byId.get(target.id);
    return item ? previewIndex.tabsForGroup(item) : [];
  }, [previewTarget, previewIndex, scopeActive, resolvedScope]);
  const previewEntries = useMemo(
    () =>
      previewItems
        .filter(
          (item) =>
            preview.target?.kind === 'folder' || !lockedGroup(item, groupAccess)
        )
        .map((item) => ({
          id: item.id,
          title:
            preview.target?.kind === 'folder'
              ? item.sessionName || item.name
              : item.customName || item.name,
          detail:
            preview.target?.kind === 'folder'
              ? `${previewIndex.tabsForGroup(item).length} tabs`
              : item.url,
          group: preview.target?.kind === 'folder' ? item : undefined,
          focusColor: itemFocusColor(item, preview.target?.kind === 'folder' ? 'group' : 'tab'),
          customIconEmoji: item.customIconEmoji,
          customIconImage: item.customIconImage,
          icon:
            preview.target?.kind === 'folder'
              ? item.sessionIconImage || item.icon
              : item.icon,
        })),
    [previewItems, preview.target?.kind, previewIndex, groupAccess]
  );
  useEffect(() => {
    if (
      previewTarget &&
      (!previewTarget.anchor.isConnected ||
        !previewItems.length ||
        (previewTarget.kind === 'session' && previewItems.length < 1))
    )
      closePreview();
  }, [previewTarget, previewItems, closePreview]);
  useEffect(
    () => closePreview(),
    [active.id, tabDisplayMode, folderHoverPreviews, closePreview]
  );
  const activeGroupTabs = useMemo(
    () => (selected ? tabsForGroup(selected) : []),
    [tabsForGroup, selected]
  );
  const selectedTabIndex = useMemo(
    () => activeGroupTabs.findIndex(tab => tab.id === selected?.id),
    [activeGroupTabs, selected?.id]
  );
  useEffect(() => {
    const scrollTabs = (event: WheelEvent) => {
      if (event.ctrlKey || !(event.target instanceof Element)) return;
      const list = event.target.closest<HTMLElement>('.horizontal-tabs');
      if (!list || list.scrollWidth <= list.clientWidth) return;
      if (list.dataset.overflow === 'dropdown') {
        event.preventDefault();
        return;
      }
      const delta =
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
          ? event.deltaX
          : event.deltaY;
      const scale =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? list.clientWidth
            : 1;
      event.preventDefault();
      event.stopPropagation();
      list.scrollLeft = Math.max(
        0,
        Math.min(
          list.scrollWidth - list.clientWidth,
          list.scrollLeft + delta * scale
        )
      );
    };
    document.addEventListener('wheel', scrollTabs, { passive: false });
    return () => document.removeEventListener('wheel', scrollTabs);
  }, []);
  useLayoutEffect(() => {
    const ids = split ? splitIds(split) : [selected?.id];
    const observers: ResizeObserver[] = [];
    ids.forEach((id) => {
      const tab = id
        ? document.getElementById(`page-tab-${id}`)?.closest('.horizontal-tab')
        : null;
      if (!tab || tabOverflowMode === 'dropdown') return;
      const reveal = () => revealHorizontalTab(tab as HTMLElement);
      reveal();
      const list = tab.closest('.horizontal-tabs');
      if (list) {
        const observer = frameResizeObserver(reveal);
        observer.observe(list);
        observers.push(observer);
      }
    });
    return () => observers.forEach((observer) => observer.disconnect());
  }, [selected?.id, selectedTabIndex, split, activeGroupTabs.length, tabOverflowMode]);
  const select = useCallback(
    (item: IApp, side?: PaneKey, fromFavorites = false) => {
      if (lockedGroup(item)) {
        groupAccessAction('unlock', item)
          .then(() => {
            if (!lockedGroup(item)) select(item, side, fromFavorites);
            return undefined;
          })
          .catch((error) => setMoveMessage(String(error)));
        return;
      }
      markTabs([item.id]);
      const destination = item.favorite ? active.id : item.spaceId || 'default';
      if (fromFavorites) {
        setSidebarSection(previous => previous[destination] === 'favorites' ? previous
          : { ...previous, [destination]: 'favorites' });
      }
      touchGroupActivity.current(item);
      setRestingSpaces(previous => {
        if (!previous.has(destination)) return previous;
        const next = new Set(previous);
        next.delete(destination);
        return next;
      });
      setClosedTabs((previous) => {
        if (!previous.has(item.id)) return previous;
        const next = new Set(previous);
        next.delete(item.id);
        return next;
      });
      setClosedGroups((previous) => {
        if (!previous.has(aiGroupId(item))) return previous;
        const next = new Set(previous);
        next.delete(aiGroupId(item));
        return next;
      });
      setSplit((previous) =>
        previous ? selectSplitTab(previous, item.id, side) : null
      );
      window.electron?.telemetry?.feature('tab_selected');
      setSelectedId(item.id, destination);
      rememberGroupTab(item);
      ScreenManager.saveLastAppUrl(item.url);
      ScreenManager.saveLastAppId(item.id);
      SpaceManager.update(destination, { selectedAppId: item.id });
      if (destination !== active.id) SpaceManager.select(destination);
    },
    [active.id]
  );
  useEffect(() => {
    const open = (event: Event) => {
      const value = (event as CustomEvent<unknown>).detail;
      if (typeof value !== 'string' || !parseTabReference(value)) return;
      browser.command({ id: '', action: 'open-reference', url: value });
    };
    window.addEventListener('kudiumbrowser-open-tab-reference', open);
    return () => window.removeEventListener('kudiumbrowser-open-tab-reference', open);
  }, [select]);
  useEffect(() => {
    // Follow-ups accepted from an AI reply go into the tab's group, linked back to the tab.
    const add = (event: Event) => {
      const detail = (event as CustomEvent<{ followUp?: unknown; settle?: (added: boolean) => void }>).detail;
      const settle = typeof detail?.settle === 'function' ? detail.settle : () => {};
      const raw = detail?.followUp as { title?: string; date?: string; tabId?: string } | undefined;
      const followUp = raw && typeof raw.title === 'string' ? parseAIFollowUp(aiFollowUpLink({ title: raw.title, date: raw.date, tabId: raw.tabId })) : undefined;
      if (!followUp) return settle(false);
      const tab = followUp.tabId ? AppManager.getAll().find((item) => item.id === followUp.tabId && !item.archived) : undefined;
      const usable = tab && !lockedGroup(tab) ? tab : undefined;
      const first = usable && AppManager.getAll().find((item) => !item.archived && groupKey(item) === groupKey(usable));
      const link = usable ? tabLinkMarkdown(usable, usable.customName || usable.name, first?.sessionName || first?.name || '') : undefined;
      window.electron
        .passwordManager({
          action: 'todoFollowUp',
          title: followUp.title,
          date: followUp.date,
          markdown: link?.markdown,
          scope: usable ? personalDataScope(usable) : undefined,
        })
        .then(() => {
          settle(true);
          setMoveMessage(!followUp.date || followUp.date === localDay() ? 'Added to Today.' : `Added for ${new Date(`${followUp.date}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'medium' })}.`);
        })
        .catch(() => {
          settle(false);
          setMoveMessage('Could not add the todo. Try again.');
        });
    };
    window.addEventListener('kudiumbrowser-add-follow-up', add);
    return () => window.removeEventListener('kudiumbrowser-add-follow-up', add);
  }, []);
  useEffect(() => {
    if (
      selected &&
      selected.id !== selectedId &&
      // A restore can select its ID before the subscribed list has rendered.
      // Consult the authoritative list so the old archived snapshot cannot
      // replace that selection with a neighboring tab.
      !AppManager.getAll().some((tab) => tab.id === selectedId && !tab.archived &&
        !closedTabs.has(tab.id) && !closedGroups.has(aiGroupId(tab)) && !lockedGroup(tab))
    ) {
      select(selected);
    }
  }, [appList, selected, selectedId, select, closedTabs, closedGroups, groupAccess]);
  const archiveUnpinnedGroups = async (spaceId: string) => {
    const unpinned = new Set(
      getTabGroups(AppManager.getAll(), spaceId)
        .filter((item) => item.pinned === false && !lockedGroup(item))
        .map(groupKey),
    );
    if (!unpinned.size) return;
    const approved = await browser.confirm({
      message: 'Clear unpinned groups?',
      detail: `Archive ${unpinned.size} group${unpinned.size === 1 ? '' : 's'} in this space. You can restore them from Archive.`,
      confirm: 'Clear groups',
    });
    if (!approved) return;
    AppManager.set(
      AppManager.getAll().map((item) =>
        !item.archived &&
        !item.favorite &&
        item.pinned === false &&
        !lockedGroup(item) &&
        (item.spaceId || 'default') === spaceId &&
        unpinned.has(groupKey(item))
          ? { ...item, archived: true }
          : item,
      ),
    );
  };
  const applySpaceMenuChoice = async (choice: string, target = active) => {
    if (choice.startsWith('layout:')) {
      spaceLayout.change(target.id, choice.slice(7));
      if (target.id === active.id) setCompact(false);
      return;
    }
    const creation =
      choice === 'new-note'
        ? 'note'
        : choice === 'new-todo'
          ? 'todo'
          : choice === 'today-todos'
            ? 'today'
            : choice === 'new-chat'
              ? 'chat'
              : undefined;
    if (creation) {
      const liveGroups = getTabGroups(AppManager.getAll(), target.id);
      const includedGroups = new Set(resolvedScope.scope.groupIds);
      const includedCollections = new Set(resolvedScope.scope.collectionIds);
      const candidates =
        target.id === active.id && scopeActive
          ? liveGroups.filter(
              (item) =>
                includedGroups.has(groupKey(item)) ||
                (item.folderId && includedCollections.has(item.folderId)),
            )
          : liveGroups;
      const group =
        candidates.find(
          (item) =>
            selected &&
            groupKey(item) === groupKey(selected) &&
            !lockedGroup(item),
        ) || candidates.find((item) => !lockedGroup(item));
      const pane = creation === 'chat' ? 'assistant' : 'notes';
      setAIMounted(true);
      setAIPane(pane);
      setMenuPaneRequest((previous) => ({
        pane,
        creation,
        ...(creation !== 'chat'
          ? { notesScope: group ? personalDataScope(group) : 'all' }
          : {}),
        token: (previous?.token || 0) + 1,
      }));
      return;
    }

    if (choice && ['icon', 'rename', 'color', 'manage'].includes(choice)) {
      setEditingSpace(target.id);
      setSpaceName(target.name);
      setSpaceIcon(target.icon || 'layers');
      setSpaceIconImage(target.iconImage || '');
      setSpaceEmoji(target.iconEmoji || '');
      setSpaceAmbient(target.ambient);
      setSpaceAutoTidyTabs(target.autoTidyTabs !== false);
      setSpaceUseWebsiteColors(target.useWebsiteColors === true);
      setSpaceColor(target.color);
      setSpaceCustomColor(target.customColor || '');
      setSpaceDefaultGradient(target.defaultGradient);
      setSpaceFrameTint(target.frameColor || '');
      setSpaceAppearance(target.appearance);
      setSpaceDialog(true);
    }
    if (choice === 'import-group') {
      const imported = await window.electron.siteDeveloper.transfer(
        'import',
        target.id,
      );
      if (imported) {
        AppManager.set([...AppManager.getAll(), ...imported.tabs]);
        const first = imported.tabs[0];
        select(first);
        setEditingGroup(first);
        if (imported.reviewHooks)
          window.dispatchEvent(
            new CustomEvent('kudiumbrowser-open-group-developer', {
              detail: first.id,
            }),
          );
      }
    }
    if (choice === 'collapse-groups') {
      closePreview();
      groupExpansion.collapseAll(target.id);
    }
    if (choice === 'unload-space') unloadSpaceGroups(target.id);
    if (choice === 'new-group') openNewGroup(target.id);
    if (choice === 'new-tab') {
      if (target.id === active.id && scopeActive) addTabInFocus();
      else setPaletteOpen(true);
    }
    if (choice === 'sort')
      AppManager.set(
        [...AppManager.getAll()].sort((a, b) =>
          (a.sessionName || a.name).localeCompare(b.sessionName || b.name),
        ),
      );
    if (choice === 'archive') await archiveUnpinnedGroups(target.id);
    if (choice === 'folder') {
      setEditingFolder(undefined);
      setFolderName('');
      setFolderIcon({ emoji: '', image: '' });
      setFolderDialog(true);
    }
    if (choice === 'create') openCreateSpace();
    if (choice === 'delete' && spaces.length > 1) {
      if (
        await browser.confirm({
          message: `Delete “${target.name}”?`,
          detail:
            'Apps and tabs will move to another space. Their groups stay intact.',
          confirm: 'Delete space',
        })
      )
        SpaceManager.remove(target.id);
    }
  };
  const showGroupListTools = async () => {
    const target = active;
    const choice = await browser.nativeMenu([
      {
        id: 'sort',
        label: 'Tidy - sort groups by name',
        enabled: !!tabGroups.length,
      },
      {
        id: 'archive',
        label: 'Clear unpinned groups…',
        enabled:
          (showUnpinnedGroups || windowWorkspace.state()?.kind === 'temporary') &&
          tabGroups.some(
            (group) => group.pinned === false && !lockedGroup(group),
          ),
      },
    ]);
    if (choice) await applySpaceMenuChoice(choice, target);
  };
  const showSpaceMenu = async () => {
    const choice = await browser.nativeMenu([
      ...(spaces.length > 1
        ? [
            ...spaces.map((space) => ({
              id: `space:${space.id}`,
              label: space.name,
              type: 'checkbox' as const,
              checked: space.id === active.id,
            })),
            { type: 'separator' as const },
          ]
        : []),
      spaceLayout.menu(active.id),
      {
        id: 'collapse-groups',
        label: 'Collapse Groups',
      },

      { id: 'new-tab', label: 'New Tab…' },
      { id: 'new-group', label: 'Create Group…' },
      { id: 'import-group', label: 'Import Group…' },
      { id: 'folder', label: 'New Collection' },
      { id: 'sort', label: 'Sort Groups by Name' },
      { id:'unload-space', label:'Unload all groups in this space' },
      {
        id: 'archive',
        label: 'Archive Unpinned Groups',
        enabled:
          (showUnpinnedGroups ||
            windowWorkspace.state()?.kind === 'temporary') &&
          appList.some(
            (item) =>
              !item.archived &&
              (item.spaceId || 'default') === active.id &&
              item.pinned === false &&
              !item.favorite
          ),
      },
      { id: 'create', label: 'New Space…' },
      { id: 'manage', label: 'Manage Space…' },
      { type: 'separator' },
      { id: 'delete', label: 'Delete Space…', enabled: spaces.length > 1 },
    ]);
    if (choice?.startsWith('space:')) activateSidebarPage(choice.slice(6));
    else if (choice) await applySpaceMenuChoice(choice);
  };
  const createFromQuickAccess = async (choice: string) => {
    const target = active;
    setQuickAccessOpen(false);
    activateSidebarPage(target.id);
    await applySpaceMenuChoice(choice, target);
  };
  const showFooterMenu = async (spaceId?: string) => {
    const target = spaces.find((space) => space.id === spaceId) || active;
    const choice = await browser.nativeMenu(
      [...spaceFooterMenu(spaces, sidebarPage, compact, showSpaceSuggestions), spaceLayout.menu(target.id)]
    );
    if (!choice) return;
    if (choice.startsWith('space:')) {
      const id = choice.slice('space:'.length);
      if (spaces.some((space) => space.id === id)) activateSidebarPage(id);
    } else if (choice === 'system:downloads')
      activateSidebarPage(DOWNLOADS_PAGE);
    else if (choice === 'system:history') activateSidebarPage(HISTORY_PAGE);
    else if (choice === 'system:archive') activateSidebarPage(ARCHIVE_PAGE);
    else if (choice === 'sidebar-mode') setCompact(!compact);
    else if (choice === 'suggestions-toggle') {
      await browser.preferences('update', {showSpaceSuggestions: !showSpaceSuggestions});
    }
    else if (choice === 'sidebar-hide') setSidebarHidden(true);
    else if (choice === 'settings') await browser.preferences('open');
    else {
      if (['new-tab', 'new-group', 'folder', 'import-group', 'new-note', 'new-todo', 'today-todos', 'new-chat'].includes(choice))
        activateSidebarPage(target.id);
      await applySpaceMenuChoice(choice, target);
    }
  };
  // Quick tabs never enter the archive. Keep nested undo local to this window.
  const quickUndo = useRef<IApp[]>([]);
  const selectGroup = useCallback(
    (item: IApp) => select(rememberedGroupTab(appList, item)),
    [appList, select]
  );

  useEffect(() => {
    if (selected) rememberGroupTab(selected);
  }, [selected]);
  const openGroupTab = (item: IApp, side?: PaneKey) => {
    if (lockedGroup(item)) return;
    if (side && addressBarPlacement === 'page') {
      openPanelTab(item, { pane: side });
      return;
    }
    setPaletteGroup(side ? item : rememberedGroupTab(appList, item));
    if (side) select(item, side);
    preview.close();
    setPaletteOpen(true);
  };
  /** Open the command bar aimed at a new quick tab in this space. */
  const openQuickTab = () => {
    setPaletteGroup(quickTabSource(active.id));
    preview.close();
    setPaletteOpen(true);
  };
  const addTabInFocus = () => {
    const target =
      scopedGroups.find(
        (group) =>
          !lockedGroup(group) &&
          selected &&
          groupKey(group) === groupKey(selected),
      ) || scopedGroups.find((group) => !lockedGroup(group));
    if (target) openGroupTab(target);
    else
      openNewGroup(active.id, { folderId: resolvedScope.scope.collectionIds[0] });
  };
  const switchableTabs = availableTabs.filter(
    (tab) =>
      !tab.archived &&
      !lockedGroup(tab) &&
      ((tab.spaceId || 'default') === active.id || tab.favorite)
  );
  const tabSwitcher = useTabSwitcher(
    switchableTabs,
    selected?.id,
    select,
    active.id,
    new URL(window.location.href).searchParams.has('private') ? undefined : 'kudiumbrowser-recent-tabs'
  );
  recentTabsReader.current = tabSwitcher.getRecentTabs;
  const completeOnboarding = () => {
    if (onboardingCompletion.current) return onboardingCompletion.current;
    const complete = (async () => {
      if (!windowWorkspace.state()?.private && !onboardingCompleted.current) {
        await browser.preferences('update', { setupCompleted: true });
        onboardingCompleted.current = true;
      }
      setOnboardingOpen(false);
    })();
    onboardingCompletion.current = complete;
    void complete
      .finally(() => { onboardingCompletion.current = undefined; })
      .catch(() => {});
    return complete;
  };
  const tryOnboardingFeature = async (action: OnboardingAction) => {
    if (action === 'external' || action === 'panels') {
      await browser.preferences('open', {
        section: action === 'external' ? 'ai' : 'hooks',
      });
    } else if (action === 'terminal' || action === 'email') {
      setAIMounted(true);
      setAIPane(action === 'terminal' ? 'developer' : 'email');
    } else if (action === 'focus') {
      setSidebarHidden(false);
      setCompact(false);
      activateSidebarPage(active.id);
      setScopePickerOpen(true);
    } else {
      activateSidebarPage(active.id);
      await applySpaceMenuChoice(({
        group: 'new-group', collection: 'folder', note: 'new-note',
        todo: 'new-todo', chat: 'new-chat',
      } as const)[action]);
    }
  };
  const selectRecentTab = (id: string) => {
    setQuickAccessOpen(false);
    const tab = AppManager.getBy('id', id);
    if (
      !tab || tab.archived || lockedGroup(tab) ||
      !availableTabs.some(item => item.id === id) ||
      ((tab.spaceId || 'default') !== active.id && !tab.favorite) ||
      (scopeActive && (tab.favorite || !resolvedScope.included.has(groupKey(tab))))
    ) return;
    activateSidebarPage(active.id);
    select(tab);
  };
  useEffect(() => setQuickAccessOpen(false), [active.id, sidebarPage]);
  const tabSwitcherRef = useRef(tabSwitcher);
  tabSwitcherRef.current = tabSwitcher;
  const closePageTab = useCallback((item: IApp, mode: 'close' | 'shortcut' | 'approved' = 'close', expectedParent?: string) => {
    const tabs = AppManager.getAll();
    const current = tabs.find(tab => tab.id === item.id);
    if (!current || current.archived || lockedGroup(current)) return;
    const parent = nestedTabParent(tabs, current);
    if (expectedParent && parent?.id !== expectedParent) return;
    // The native page can veto a close. Recheck its parent after the dialog.
    if (mode !== 'approved' && (parent ||
        (mode === 'close' && tabStatesRef.current[current.id]?.siteSettings?.backgroundNotifications))) {
      browser.command({ id: current.id, action: parent ? 'close-nested-tab' : 'close-page-tab' });
      return;
    }
    if (mode === 'shortcut') {
      tabSwitcherRef.current.remove([current.id], false);
      setClosedTabs(previous => new Set([...previous, current.id]));
      setSplit(previous => withoutSleepingPage(previous, current.id));
      browser.command({ id: current.id, action: 'unload-tab' });
      return;
    }
    AppManager.set(closeTabInTree(tabs, current, parent));
    if (parent && isQuickTab(current)) {
      quickUndo.current = [{ ...current, parentTabId: parent.id, archivedAt: Date.now() },
        ...quickUndo.current.filter(tab => tab.id !== current.id)].slice(0, QUICK_TAB_LIMIT);
    }
    if (!isQuickTab(current)) setClosedGroupUndo({
      kind: 'tab',
      ids: [current.id],
      selectedId: current.id,
      name: current.customName || current.name,
    });
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLButtonElement>(
          '.horizontal-tab.active .horizontal-tab-select'
        )
        ?.focus({ preventScroll: true });
    });
  }, []);
  const tabSwitcherOpen = !!tabSwitcher.shown;
  useEffect(() => {
    if (tabSwitcherOpen) browser.command({ id: '', action: 'focus-chrome' });
  }, [tabSwitcherOpen]);
  useEffect(() => {
    const open = async (event: Event) => {
      const { detail } = event as CustomEvent;
      if (
        !detail ||
        typeof detail.sourceId !== 'string' ||
        typeof detail.path !== 'string'
      )
        return;
      const source = AppManager.getAll().find(
        (tab) => tab.id === detail.sourceId && !tab.archived
      );
      if (!source || lockedGroup(source)) return;
      try {
        const result = await window.electron.siteDeveloper.files(source.id, {
          action: 'open-tab',
          path: detail.path,
        });
        if (
          !result.url ||
          !AppManager.getAll().some(
            (tab) => tab.id === source.id && !tab.archived && !lockedGroup(tab)
          )
        )
          return;
        const destination = commandDestination(
          AppManager.getAll(),
          source,
          result.url,
          false,
          source.spaceId || active.id
        );
        const tab = destination.existing || destination.app;
        if (!tab) return;
        const item = {
          ...tab,
          name: detail.path.split(/[\\/]/).pop() || 'File',
        };
        if (!destination.existing) AppManager.add(item, source.id);
        select(item);
      } catch (reason) {
        setMoveMessage(String(reason));
      }
    };
    window.addEventListener('kudiumbrowser-open-project-file', open);
    return () =>
      window.removeEventListener('kudiumbrowser-open-project-file', open);
  }, [active.id, select]);
  useEffect(() => {
    const open = (event: Event) => {
      const { detail } = event as CustomEvent;
      if (
        !detail ||
        typeof detail.group !== 'string' ||
        typeof detail.url !== 'string'
      )
        return;
      const item = terminalLinkTab(
        AppManager.getAll(),
        detail.group,
        detail.url,
        active.id
      );
      if (!item || lockedGroup(item)) return;
      AppManager.add(item);
      select(item);
    };
    window.addEventListener(OPEN_TERMINAL_LINK, open);
    return () => window.removeEventListener(OPEN_TERMINAL_LINK, open);
  }, [active.id, select]);
  const openDiscoveryLink = (url: string) => {
    if (selected && lockedGroup(selected)) return false;
    const item = commandDestination(
      [],
      selected,
      url,
      false,
      selected?.spaceId || active.id
    ).app;
    if (!item) return false;
    AppManager.add(item, selected?.id);
    select(item);
    return true;
  };
  const selectStartSite = (id: string) => {
    const item = appList.find(tab => tab.id === id && !tab.archived);
    if (item && !lockedGroup(item)) select(item);
  };
  const navigateStartPage = (url: string, target: IApp | undefined) => {
    if (!target) return openDiscoveryLink(url);
    const item = AppManager.getBy('id', target.id);
    if (!item || item.archived || lockedGroup(item)) return false;
    browser.command({ id: item.id, action: 'navigate', url });
    return true;
  };
  const nativeOverlay = useNativeOverlayPresentation('.browser-viewport', 'page', browser.onNativeOverlayReady);
  const nativeOverlayOpen = nativeOverlay.open;
  const panelOverlay = useNativeOverlayPresentation('.sidebar-feature-content', 'panel', browser.onNativeOverlayReady);
  const panelOverlayOpen = panelOverlay.open;
  const { enqueue: enqueueExternalLink, dialog: openIn, setRules: setLinkRules } =
    useExternalLinks(appList, spaces, groupAccess, select, setMoveMessage);
  const overlayOpen =
    !!openIn ||
    !!tabSwitcher.shown ||
    !!editingGroup ||
    !!pageCapture ||
    paletteOpen ||
    spaceDialog ||
    folderDialog ||
    !!favoriteRename ||
    !!dragged || !!collectionDrag || panelDragging;
  const sidebarOverlay = useSidebarHoverOverlay(sidebarHidden, sidebarBoundary, menuOpen || quickAccessOpen || overlayOpen || nativeOverlayOpen || sidebarResizing || fileDragging, browser.onSidebarOverlayReady, browser.onSidebarHoverEdge);
  const pageSuspended = overlayOpen || nativeOverlayOpen || sidebarOverlay.open;
  // Website dialogs and resize/drag state must not blanket-hide an unrelated
  // native sidebar. Only a covering overlay or the panel docking drop surface
  // suspends it; the existing native registrations remain retained.
  const panelSuspended = panelOverlayOpen || panelDragging;
  const state = selected && states[selected.id];
  const focusedTab = split
    ? appList.find((tab) => tab.id === focusedPageId(split))
    : selected;
  const tidyGroupId = groupLayout && browsing
    ? typeof browsing === 'object' ? browsing.groupId : undefined
    : focusedTab && !isQuickTab(focusedTab) ? groupKey(focusedTab) : undefined;
  useAutoTidyTabs(active, tidyGroupId, previewIndex.tabs, nestedLinkTabs, setMoveMessage);
  const focusedCollectionId = activeCollectionId(tabGroups, focusedTab);
  const spaceThemeColor = useSpaceWebsiteColor(
    active,
    split ? states[focusedPageId(split) || '']?.themeColor : state?.themeColor,
  );
  const tabColor = (id: string) =>
    id === focusedTab?.id ? spaceThemeColor : states[id]?.themeColor;
  const theme = resolveAppTheme(active, spaceThemeColor, browserAppearance);
  const startPageAccent = theme.primary;

  useEffect(() => {
    if (state?.pictureInPicture?.error)
      setMoveMessage(state.pictureInPicture.error);
  }, [state?.pictureInPicture?.error]);
  useEffect(() => {
    setSiteSettingsOpen(false);
    setExtensionPickerOpen(false);
  }, [selectedId, state?.siteSettings?.origin]);
  useEffect(() => {
    const save = (preferences: {
      linkRoutingRules?: BrowserPreferences['linkRoutingRules'];
      workspaceAppearance?: WorkspaceAppearance;
      setupCompleted: boolean;
      searchEngine: string;
      searchEngines: unknown;
      smartTabLabels: boolean;
      translucentChrome?: boolean;
      spaceFontSize?: number;
      spaceBackground?: boolean;
      showSpaceSuggestions?: boolean;
      favoritesLayout?: BrowserPreferences['favoritesLayout'];
      translucentAI?: boolean;
      showExtensionIcons?: boolean;
      tabOverflowMode?: 'dropdown' | 'scroll';
      horizontalTabPreviews?: boolean;
      hoverTabPreviews?: boolean;
      tabDisplayMode?: BrowserPreferences['tabDisplayMode'];
      folderHoverPreviews?: boolean;
      nestedLinkTabs?: boolean;
      showUnpinnedGroups?: boolean;
      autoCollapseGroups?: BrowserPreferences['autoCollapseGroups'];
      autoCollapseGroupsAfterMinutes?: number;
      quickTabsClose?: QuickTabClose;
      quickTabsCloseAfterMinutes?: number;
      addressBarPlacement?: 'page' | 'sidebar' | 'header';
      addressBarFullUrl?: boolean;
      showLinkPreview?: boolean;
      personalDataAutofillExcludedSites?: string[];
      addressBarExtensionsExpanded?: boolean;
      extensionToolbarOrder?: string[] | null;
    }) => {
      setLinkRules(preferences.linkRoutingRules || []);
      onboardingCompleted.current = preferences.setupCompleted;
      setShowExtensionIcons(preferences.showExtensionIcons !== false);
      setBrowserAppearance(safeWorkspaceAppearance(preferences.workspaceAppearance));
      setTabOverflowMode(preferences.tabOverflowMode || 'scroll');
      setHorizontalTabPreviews(preferences.horizontalTabPreviews === true);
      setHoverTabPreviews(preferences.hoverTabPreviews === true);
      setTabDisplayMode(preferences.tabDisplayMode || 'horizontal');
      setFolderHoverPreviews(preferences.folderHoverPreviews !== false);
      setNestedLinkTabs(preferences.nestedLinkTabs !== false);
      setAutoCollapseGroups(preferences.autoCollapseGroups || 'after-inactivity');
      setAutoCollapseGroupsAfterMinutes(preferences.autoCollapseGroupsAfterMinutes || 60);
      setQuickTabsClose(preferences.quickTabsClose || '12h');
      setQuickTabsCloseAfterMinutes(preferences.quickTabsCloseAfterMinutes || 12 * 60);
      setShowUnpinnedGroups(
        preferences.showUnpinnedGroups === true ||
          windowWorkspace.state()?.kind === 'temporary'
      );
      setAddressBarPlacement(preferences.addressBarPlacement || 'page');
      setAddressBarFullUrl(preferences.addressBarFullUrl === true);
      setShowLinkPreview(preferences.showLinkPreview !== false);
      setAutofillExcludedSites(
        preferences.personalDataAutofillExcludedSites || []
      );
      setAddressBarExtensionsExpanded(
        preferences.addressBarExtensionsExpanded !== false
      );
      setExtensionToolbarOrder(preferences.extensionToolbarOrder ?? null);
      setSpaceFontSize(
        preferences.spaceFontSize ?? defaultPreferences.spaceFontSize
      );
      setSpaceBackground(preferences.spaceBackground !== false);
      setShowSpaceSuggestions(preferences.showSpaceSuggestions !== false);
      setFavoritesLayout(preferences.favoritesLayout || defaultPreferences.favoritesLayout);
      setTranslucentChrome(preferences.translucentChrome !== false);
      setTranslucentAI(preferences.translucentAI === true);
      setSmartLabelsEnabled(preferences.smartTabLabels !== false);
      localStorage.setItem(
        'kudiumbrowser-search-engine',
        preferences.searchEngine
      );
      localStorage.setItem(
        'kudiumbrowser-search-engines',
        JSON.stringify(preferences.searchEngines)
      );
    };
    let live = true;
    const legacyFavoritesLayout = localStorage.getItem('kudiumbrowser-favorites-layout');
    const loadPreferences = legacyFavoritesLayout === 'icons' || legacyFavoritesLayout === 'list'
      ? browser.preferences('migrate-favorites-layout', { favoritesLayout: legacyFavoritesLayout }).then(preferences => {
        localStorage.removeItem('kudiumbrowser-favorites-layout');
        return preferences;
      })
      : browser.preferences('get');
    Promise.all([
      loadPreferences,
      browser.preferenceAction('info').catch(() => null),
    ])
      .then(([preferences, info]) => {
        if (!live) return null;
        save(preferences);
        if (shouldShowOnboarding(preferences, windowWorkspace.state()?.private))
          setOnboardingOpen(true);
        if (
          info &&
          'extensionCatalog' in info &&
          info.extensionCatalog?.length === 0
        )
          setAddressBarExtensionsExpanded(false);
        return null;
      })
      .catch(() => { if (live) setLinkRules(null); });
    const unsubscribe = browser.onPreferences(save);
    return () => {
      live = false;
      unsubscribe();
    };
  }, [setLinkRules]);
  useEffect(() => browser.onSnapshots(setSnapshots), []);
  useEffect(
    () => window.electron.browser.onWindowMirrors?.(setWindowMirrors),
    []
  );

  useEffect(() => { resetShortcutHints(document); }, [active.id, selected?.id]);
  const navigateGroup = (action: GroupShortcut) => {
    const unread = action === 'show-unread';
    if (unread && !unreadTabs.length) {
      setMoveMessage('No unread tabs in this space.');
      return;
    }
    const quick = action === 'show-quick-tabs';
    const favoritesList = action === 'show-favorites';
    const browse = unread || spaceLayout.layout === 'groups';
    let target: IApp | undefined;
    if (!unread && !quick && !favoritesList) {
      if (action === 'next-group' || action === 'previous-group') {
        const current = browse && sidebarGroupId ? sidebarGroupId : selected && groupKey(selected);
        const available = groupKeys.ordered.filter(item =>
          !lockedGroup(item) && (!scopeActive || resolvedScope.included.has(groupKey(item))));
        const index = available.findIndex(item => groupKey(item) === current);
        const next = action === 'next-group' ? index + 1 : index < 0 ? -1 : index - 1;
        target = available.at(next === available.length ? 0 : next);
      } else {
        const n = groupSlots.find(slot => groupSlotAction(slot) === action);
        if (n) target = groupKeys.slots.get(n);
      }
      if (!target || lockedGroup(target)) {
        setMoveMessage(target ? 'Unlock this group before switching to it.' : 'No group assigned to this shortcut.');
        return;
      }
    }
    closePreview();
    setRevealRequest(undefined);
    setGroupSearch({ spaceId: active.id, value: null });
    setColumnQuery('');
    if (scopeActive && (!target || !resolvedScope.included.has(groupKey(target)))) changeScope(EMPTY_SPACE_SCOPE);
    if (target?.folderId) {
      const folderId = target.folderId;
      setCollapsedFolders(previous => previous.includes(folderId) ? previous.filter(id => id !== folderId) : previous);
    }
    if (target && (!browse || (scopeActive && resolvedScope.included.has(groupKey(target))))) {
      selectGroup(target);
      return;
    }
    setCompact(false);
    setDownloadsOpen(false);
    if (browse) {
      chooseSection(target ? { groupId: groupKey(target) } : unread ? 'unread' : quick ? 'quick' : 'favorites');
    }
    browser.command({ id: '', action: 'focus-chrome' });
    const selector = target
      ? `.favorites-column [data-sidebar-group-id="${CSS.escape(groupKey(target))}"]`
      : unread ? '.unread-trigger'
      : browse ? `.group-view-system [title="${quick ? 'Quick Tabs' : 'Favorites'}"]`
      : quick ? '.quick-tabs-heading' : '.favorites-grid [data-favorite-key]';
    requestAnimationFrame(() => {
      if (SpaceManager.activeId() !== active.id) return;
      const button = document.querySelector<HTMLElement>(selector);
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block: 'nearest' });
    });
  };
  const featureShortcutHandlers = useRef({ toggleSidebarPane, applySpaceMenuChoice, navigateGroup });
  featureShortcutHandlers.current = { toggleSidebarPane, applySpaceMenuChoice, navigateGroup };
  useEffect(
    () =>
      subscribeFeatureShortcuts((action, sourceDocument) => {
        if (action === 'shortcut-hints-start' || action === 'shortcut-hints-end') return;
        if (isGroupShortcut(action)) {
          featureShortcutHandlers.current.navigateGroup(action);
          return;
        }
        if (action === 'space-search') {
          setCompact(false);
          activateSidebarPage(active.id);
          closePreview();
          setGroupSearch(previous => ({spaceId:active.id,value:previous.spaceId === active.id ? previous.value ?? '' : '',groupId:previous.spaceId===active.id ? previous.groupId : undefined}));
          setSpaceSearchFocusRequest(previous => previous + 1);
          browser.command({id:'',action:'focus-chrome'});
          return;
        }
        if (tabSwitcherRef.current.handle(action)) return;
        if (
          action === 'sidebar-or-save' &&
          document.activeElement?.closest('.developer-files')
        ) {
          window.dispatchEvent(new Event('developer-save-file'));
          return;
        }
        const shortcutPage = sidebarShortcutPages[action as ShortcutAction];
        if (shortcutPage) {
          if (shortcutPage === 'developer' && (!selected || lockedGroup(selected))) return;
          featureShortcutHandlers.current.toggleSidebarPane(shortcutPage);
          return;
        }
        if (action === 'today-todos') {
          if (sourceDocument && triggerShortcutControl(sourceDocument, action)) return;
          void featureShortcutHandlers.current.applySpaceMenuChoice('today-todos');
          return;
        }
        if (contextualShortcutActions.has(action as ShortcutAction)) {
          if (!sourceDocument || !triggerShortcutControl(sourceDocument, action as ShortcutAction))
            triggerShortcutControl(document, action as ShortcutAction);
          return;
        }
        if (action === 'new-window')
          window.electron.browser
            .windowRequest({ action: 'new-window' })
            .catch((error) => setMoveMessage(String(error)));
        if (action === 'command') setPaletteOpen(true);
        if (action === 'quick-tab') openQuickTab();
        if (action === 'ai-attention-tab') {
          const tab = AppManager.getAll().find((item) => item.id === aiAttentionRef.current && !item.archived);
          if (tab && !lockedGroup(tab)) select(tab);
          else setMoveMessage('No tab needs you right now.');
        }
        if (action === 'new-session') openNewGroup(active.id);
        if (action === 'new-space') openCreateSpace();
        if (action === 'group-settings' && selected && !isQuickTab(selected)) setEditingGroup(selected);
        if (action === 'site-settings' && selected && !lockedGroup(selected)) setSiteSettingsOpen(true);
        if (['assistant', 'ai-tasks', 'developer'].includes(action)) {
          setAIMounted(true);
          setAIPane(action === 'developer' ? 'developer' : action === 'ai-tasks' ? 'tasks' : 'assistant');
          setMenuPaneRequest((previous) => ({
            pane: (
              {
                assistant: 'assistant',
                'ai-tasks': 'tasks',
                developer: 'developer',
              } as const
            )[action as 'assistant' | 'ai-tasks' | 'developer'],
            token: (previous?.token || 0) + 1,
          }));
        }
        if (action === 'export-group' && selected) {
          window.electron.siteDeveloper
            .transfer('export', selected.id)
            .catch((error) => setMoveMessage(String(error)));
        }
        if (action === 'import-group') {
          window.electron.siteDeveloper
            .transfer('import', active.id)
            .then((imported) => {
              if (!imported) return undefined;
              AppManager.set([...AppManager.getAll(), ...imported.tabs]);
              select(imported.tabs[0]);
              setEditingGroup(imported.tabs[0]);
              if (imported.reviewHooks)
                window.dispatchEvent(
                  new CustomEvent('kudiumbrowser-open-group-developer', {
                    detail: imported.tabs[0].id,
                  })
                );
              return undefined;
            })
            .catch((error) => setMoveMessage(String(error)));
        }
        if (action === 'find') {
          if (requestFocusedDeveloperFind(sourceDocument || document)) return;
          if (!downloadsOpen) setFindOpen(true);
        }
        if (action === 'history')
          activateSidebarPage(
            sidebarPage === HISTORY_PAGE ? active.id : HISTORY_PAGE
          );
        if (action === 'devices-panel') revealDevices();
        if (action === 'downloads')
          activateSidebarPage(
            sidebarPage === DOWNLOADS_PAGE ? active.id : DOWNLOADS_PAGE
          );
        if (action === 'preferences') browser.preferences('open');
        if (action === 'extensions') {
          if (addressBarPlacement === 'sidebar') {
            setCompact(false);
            activateSidebarPage(active.id);
          }
          browser
            .preferences('update', { addressBarExtensionsExpanded: true })
            .catch(() => {});
          setAddressBarExtensionsExpanded(true);
          setExtensionPickerOpen((open) => !open);
        }
        if (
          selected &&
          [
            'back',
            'forward',
            'reload',
            'reload-ignore-cache',
            'page-devtools-panel',
            'page-devtools-right',
            'page-devtools-bottom',
            'page-devtools-window',
            'page-devtools-close',
            'page-devtools',
            'print',
            'copy-clean-link',
            'zoom-in',
            'zoom-out',
            'zoom-reset',
          ].includes(action)
        ) {
          browser.command({
            id: selected.id,
            action: action as
              | 'back'
              | 'forward'
              | 'reload'
              | 'reload-ignore-cache'
              | 'page-devtools-panel'
              | 'page-devtools-right'
              | 'page-devtools-bottom'
              | 'page-devtools-window'
              | 'page-devtools-close'
              | 'page-devtools'
              | 'print'
              | 'copy-clean-link'
              | 'zoom-in'
              | 'zoom-out'
              | 'zoom-reset',
          });
        }
        if (action === 'reopen-tab') {
          const tabs = AppManager.getAll();
          const closed = lastArchivedTab(tabs, active.id);
          const quick = quickUndo.current.find(tab => tab.spaceId === active.id &&
            !tabs.some(open => open.id === tab.id) && nestedTabParent(tabs, tab));
          if (quick && (!closed || (quick.archivedAt || 0) >= (closed.archivedAt || 0))) {
            if (tabs.filter(tab => isQuickTab(tab) && tab.spaceId === active.id).length >= QUICK_TAB_LIMIT) {
              setMoveMessage('Close a Quick Tab before reopening this one.');
              return;
            }
            const restored = { ...quick, archivedAt: undefined, openerTabId: undefined, restorationId: crypto.randomUUID() };
            AppManager.add(restored, quick.parentTabId || undefined);
            quickUndo.current = quickUndo.current.filter(item => item !== quick);
            select(restored);
          } else if (closed) select(AppManager.restore(closed));
        }
        if (action === 'sidebar' || action === 'sidebar-or-save') {
          setDownloadsOpen(false);
          setSidebarHidden((previous) => !previous);
        }
        if (action === 'next-tab' || action === 'previous-tab') {
          tabSwitcherRef.current.handle(
            action === 'next-tab'
              ? 'tab-switcher-next'
              : 'tab-switcher-previous'
          );
          tabSwitcherRef.current.handle('tab-switcher-commit');
        }
        if (action === 'close-tab' && selected) closePageTab(selected, 'shortcut');
        if (action === 'remove-tab' && selected) {
          try {
            AppManager.set(
              AppManager.getAll().filter((tab) => tab.id !== selected.id)
            );
            tabSwitcherRef.current.remove([selected.id], false);
          } catch (error) {
            setMoveMessage(String(error));
          }
        }
        if (action === 'next-space' || action === 'previous-space') {
          swipeSidebar(action === 'next-space' ? 1 : -1);
        }
      }),
    [
      spaces,
      active.id,
      openNewGroup,
      selected,
      closePageTab,
      addressBarPlacement,
      switchableTabs,
      select,
      downloadsOpen,
      activateSidebarPage,
      sidebarPage,
      swipeSidebar,
      setCompact,
      setAIOpen,
      closePreview,
    ]
  );
  useEffect(
    () =>
      browser.onState((next) => {
        if (next.discarded) {
          tabSwitcherRef.current.remove([next.id], false);
          setClosedTabs(previous => previous.has(next.id) ? previous : new Set([...previous, next.id]));
        }
        setStates((previous) => ({ ...previous, [next.id]: next }));
        const item = AppManager.getBy('id', next.id);
        if (
          item &&
          (savedNavigationURL(item, next) !== item.url ||
            (next.title && next.title !== item.name) ||
            (next.icon !== undefined && next.icon !== item.icon))
        ) {
          AppManager.update('id', item.id, {
            ...item,
            name: next.title || item.name,
            url: savedNavigationURL(item, next),
            sessionName:
              !item.sessionNameCustom &&
              !item.customName &&
              item.sessionName === item.name
                ? next.title || item.name
                : item.sessionName,
            icon: next.icon !== undefined ? next.icon : item.icon,
          }, { observedURLTabId: item.id });
        }
      }),
    []
  );
  useEffect(() => {
    if (editingAddress && addressEditingTab.current === selected?.id) return;
    const value = selected && lockedGroup(selected) ? '' : state?.url || selected?.url || '';
    setAddress(
      value === 'about:blank' ? '' : value
    );
  }, [state?.url, selected, groupAccess, editingAddress]);
  useEffect(() => {
    // A page removed while its address was being edited never sends a blur.
    if (!addressEditingTab.current || document.activeElement?.closest('.address-bar, .address-suggestions')) return;
    addressEditingTab.current = undefined;
    setEditingAddress(false);
  }, [split]);
  const browserLayoutApps = useMemo(
    () => appList.filter((item) => !item.archived).map((item) => ({
      ...item,
      collectionName: spaces
        .find((space) => space.id === (item.spaceId || 'default'))
        ?.folders.find((folder) => folder.id === item.folderId)?.name,
    })),
    [appList, spaces]
  );
  // A native page covers the canvas, so it waits until a moving preview lands.
  const held = pageFlight?.direction === 'minimize' && pageFlight.weights.length === (split?.panes.length || 1) + 1
    ? pageFlight
    : undefined;
  const pageWeights = held?.weights || splitWeights(split);
  const syncPageWeights = useRef<(weights: readonly number[]) => void>(() => {});
  /** The remaining pages keep their columns until the leaving one has landed. */
  const pageColumn = (position: number) => position + Number(!!held && position >= held.index);
  const arrivingPage = pageFlight?.direction === 'restore' ? pageFlight.item.tab.id : undefined;
  useEffect(() => {
    const element = viewport.current;
    if (!element) return undefined;
    const ids = (split ? splitIds(split) : [selected?.id]).filter(
      (id, index, all) =>
        id && all.indexOf(id) === index && appList.some((item) => item.id === id)
    ) as string[];
    const sync = (geometryOnly = false, weights: readonly number[] = pageWeights) => {
      const bounds = element.getBoundingClientRect();
      const slots = pageSlots(bounds, weights, pageHeaderHeight);
      browser.sync({
        geometryOnly,
        suspended: pageSuspended,
        sidebarOverlay: sidebarOverlay.open,
        sidebarHidden,
        sidebarOverlayToken: sidebarOverlay.open ? sidebarOverlay.token : undefined,
        nativeOverlayToken: nativeOverlay.open ? nativeOverlay.token : undefined,
        panelOverlayToken: panelOverlay.open ? panelOverlay.token : undefined,
        sidebarSuspended: panelSuspended,
        ambient: !!active.ambient,
        focusedId: geometryOnly ? undefined : selected?.id,
        apps: geometryOnly ? [] : browserLayoutApps,
        // Capture provenance alongside this layout. A page may already have
        // changed its URL again by the time the main process receives it.
        observedURLTabIds: geometryOnly ? undefined : browserLayoutApps
          .filter(item => states[item.id]?.url === item.url)
          .map(item => item.id),
        visible: pageSuspended
          ? []
          : ids.flatMap((id) => {
              const position = split ? split.panes.findIndex((pane) => pane.id === id) : 0;
              const slot = slots[pageColumn(position)];
              return slot && id !== arrivingPage ? [{ id, ...slot }] : [];
            }),
      });
    };
    const resize = () => sync(true);
    const observer = frameResizeObserver(resize);
    observer.observe(element);
    window.addEventListener('resize', resize);
    sync();
    syncPageWeights.current = (weights) => sync(true, weights);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [
    appList,
    browserLayoutApps,
    !!active.ambient,
    selected?.id,
    appList.map(tab=>`${states[tab.id]?.devToolsDock || ''}:${states[tab.id]?.devToolsFraction || .4}`).join('|'),
    split,
    held,
    arrivingPage,
    pageHeaderHeight,
    pageSuspended,
    sidebarOverlay.open,
    sidebarOverlay.token,
    nativeOverlay.token,
    panelOverlay.token,
    panelSuspended,
    tabSwitcher.shown,
    wakeRevision,
    spaces,
    compact,
    sidebarHidden,
    groupAccess,
  ]);
  useEffect(() => () => browser.sync({ apps: [], visible: [] }), []);
  const closeGroupPreview = preview.close;
  const closeGroup = useCallback(
    (item: IApp) => {
      closeGroupPreview();
      tabSwitcherRef.current.remove(
        appList
          .filter((tab) => aiGroupId(tab) === aiGroupId(item))
          .map((tab) => tab.id),
        false,
      );
      setClosedGroups((previous) =>
        previous.has(aiGroupId(item))
          ? previous
          : new Set([...previous, aiGroupId(item)])
      );

      if (
        split &&
        splitIds(split).some((id) =>
          appList.some(
            (tab) => tab.id === id && aiGroupId(tab) === aiGroupId(item)
          )
        )
      )
        setSplit(null);
      AppManager.set(AppManager.getAll().map(tab => aiGroupId(tab) === aiGroupId(item) ? { ...tab, sessionChromeCollapsed: true } : tab));
      browser.command({ id: item.id, action: 'close-group' });
    },
    [closeGroupPreview, split, appList]
  );
  const unloadSpaceGroups = (spaceId: string) => {
    const targets = AppManager.getAll().filter(tab => !tab.archived && (tab.spaceId || 'default') === spaceId);
    closeGroupPreview();
    setRestingSpaces(previous => new Set([...previous, spaceId]));
    SpaceManager.update(spaceId, { selectedAppId: undefined });
    if (spaceId === tabSelection.spaceId) {
      setSelectedId(undefined, spaceId);
      setSplit(null);
    }
    if (!targets.length) return;
    const groups = new Set(targets.map(aiGroupId));
    tabSwitcherRef.current.remove(targets.map(tab => tab.id), false);
    setClosedGroups(previous => new Set([...previous, ...groups]));
    if (spaceId !== tabSelection.spaceId && split && splitIds(split).some(id => targets.some(tab => tab.id === id))) setSplit(null);
    AppManager.set(AppManager.getAll().map(tab => groups.has(aiGroupId(tab)) ? { ...tab, sessionChromeCollapsed:true } : tab));
    browser.command({ id:targets[0].id, action:'unload-space-groups' });
  };
  const unloadOtherGroups = (item: IApp) => {
    const keptGroup = aiGroupId(item);
    const others = AppManager.getAll().filter(tab => !tab.archived && aiGroupId(tab) !== keptGroup);
    const groups = new Set(others.map(aiGroupId));
    if (!groups.size) return;
    closeGroupPreview();
    tabSwitcherRef.current.remove(others.map(tab => tab.id), false);
    setClosedGroups(previous => new Set([...previous, ...groups]));
    if (split && splitIds(split).some(id => others.some(tab => tab.id === id))) setSplit(null);
    AppManager.set(AppManager.getAll().map(tab => groups.has(aiGroupId(tab)) ? { ...tab, sessionChromeCollapsed: true } : tab));
    if (!selected || groups.has(aiGroupId(selected))) select(item);
    browser.command({ id: item.id, action: 'unload-other-groups' });
  };
  useEffect(
    () =>
      browser.onTabRequest(async (request) => {
        if (request.action === 'ai-tab-updated' && request.id) {
          markTabs([request.id], Date.now());
          return;
        }
        if (request.action === 'tabs-seen' && request.ids) {
          markTabs(request.ids);
          return;
        }
        if (request.action === 'open-reference' && request.url) {
          const all = AppManager.getAll();
          const item = resolveTabReference(request.url, all);
          // A link to a tab that was closed since brings it back from Archive.
          const reference = item ? undefined : parseTabReference(request.url);
          const archived = reference?.tab
            ? all.find((tab) => tab.archived && tab.id === reference.tab && groupKey(tab) === reference.group && (tab.spaceId || 'default') === reference.space)
            : undefined;
          if (item) select(item);
          else if (archived && !lockedGroup(archived)) {
            const restored = { ...archived, archived: false, restorationId: crypto.randomUUID() };
            AppManager.set(all.map((tab) => (tab.id === archived.id ? restored : tab)));
            select(restored);
            setMoveMessage('Reopened the tab from Archive.');
          } else setMoveMessage('This tab reference is unavailable. The tab may have moved, been removed, or belong to another browser profile.');
          return;
        }
        if (request.action === 'extension-group-update') {
          let error: string | undefined;
          try {
            applyWorkspaceMutation(request.groupChanges || [], request.groupAdditions, request.groupOrder);
          } catch (failure) { error = String(failure); }
          browser.command({ id: '', action: 'extension-group-result', mutationId: request.mutationId, error });
          return;
        }
        if (request.action === 'task-ended' && request.id) {
          tabSwitcherRef.current.remove([request.id], false);
          setClosedTabs((previous) => new Set([...previous, request.id!]));
          setSplit((previous) => withoutSleepingPage(previous, request.id!));
          return;
        }
        if ((request.action === 'open-external' || request.action === 'open-sidebar') && request.url) {
          try {
            const url = new URL(request.url);
            if (!['http:', 'https:'].includes(url.protocol) && !(request.action === 'open-external' && isLocalFileURL(url.href))) return;
            if (request.action === 'open-external' && !isLocalFileURL(url.href)) {
              enqueueExternalLink(url);
              return;
            }
            const apps = AppManager.getAll();
            const activeSpace = SpaceManager.getAll().find(
              (space) => space.id === SpaceManager.activeId()
            );
            const activeId = request.action === 'open-sidebar'
              ? (request.groupId ? apps.find(app=>groupKey(app) === request.groupId && !app.archived)?.id : externalSource.current?.id || activeSpace?.selectedAppId)
              : activeSpace?.selectedAppId || externalSource.current?.id;
            const source = apps.find(item => item.id === activeId && !item.archived && !closedGroups.has(aiGroupId(item)));
            if (request.groupId && !source) return;
            const item = openLinkTab(apps, source, url, SpaceManager.activeId());
            externalSource.current = item;
            select(item);
          } catch {
            /* Ignore malformed external links. */
          }
          return;
        }
        if (request.action === 'store') {
          const existing = AppManager.getAll().find((app) => {
            try {
              return (
                new URL(app.url).origin === 'https://chromewebstore.google.com'
              );
            } catch {
              return false;
            }
          });
          const store = extensionStoreTab(existing, request.profileId, request.url);
          if (existing) AppManager.update('id', existing.id, store);
          else AppManager.add(store);
          select(store);
        }
        if (request.action === 'create' && request.app) {
          AppManager.add(request.app, request.sourceId || request.app.openerTabId);
          if (!request.background) select(request.app);
        }
        const item = request.id && AppManager.getBy('id', request.id);
        if (request.action === 'reveal-tab') {
          if (item && !item.archived && !lockedGroup(item)) tabResultActions.current.reveal(item, true);
          return;
        }
        if (request.action === 'remove' && request.ids) {
          markTabs(request.ids);
          try {
            AppManager.removeDeleted(request.ids);
          } catch (error) {
            setMoveMessage(String(error));
          }
          return;
        }
        if (request.action === 'collapse-groups' && request.ids) {
          const ids = new Set(request.ids);
          AppManager.set(AppManager.getAll().map(app => ids.has(app.id) ? { ...app, sessionChromeCollapsed: true } : app));
          return;
        }
        if (request.action === 'unload-group' && item) {
          if (!closedGroups.has(aiGroupId(item))) closeGroup(item);
          return;
        }
        if (item && request.action === 'select') select(item);
        if (item && request.action === 'wake' && !item.archived && !lockedGroup(item)) {
          const without = (id: string) => (previous: Set<string>) =>
            previous.has(id) ? new Set([...previous].filter((entry) => entry !== id)) : previous;
          setClosedTabs(without(item.id));
          setClosedGroups(without(aiGroupId(item)));
          setWakeRevision((previous) => previous + 1);
        }
        if (request.action === 'select-group' && request.groupId) {
          const group = AppManager.getAll().find(
            (entry) => !entry.archived && groupKey(entry) === request.groupId
          );
          if (group) selectGroup(group);
        }
        if (item && request.action === 'close') closePageTab(item, 'approved');
        if (item && request.action === 'nested-tab-closed' && request.sourceId)
          closePageTab(item, 'approved', request.sourceId);
      }),
    [select, selectGroup, closedGroups, closeGroup, closePageTab, enqueueExternalLink]
  );
  const closeGroupConfirming = useRef(new Set<string>());
  const closeGroupButton = async (item: IApp) => {
    const group = aiGroupId(item);
    const name = item.sessionName || item.name;
    if (closedGroups.has(group)) {
      if (closeGroupConfirming.current.has(group)) return;
      closeGroupConfirming.current.add(group);
      try {
        const result = await browser.removeGroup(item.id, true);
        if (result.removed) {
          AppManager.removeDeleted(result.ids || []);
          setClosedGroupUndo(undefined);
          return;
        }
        if (!result.archive) return;
      } finally {
        closeGroupConfirming.current.delete(group);
      }
    } else {
      const ids = AppManager.getAll()
        .filter((tab) => !tab.archived && aiGroupId(tab) === group)
        .map((tab) => tab.id);
      closeGroup(item);
      setClosedGroupUndo({
        kind: 'group',
        ids,
        selectedId:
          selected && ids.includes(selected.id) ? selected.id : item.id,
        name,
      });
      return;
    }
    const ids = AppManager.getAll()
      .filter((tab) => !tab.archived && aiGroupId(tab) === aiGroupId(item))
      .map((tab) => tab.id);
    closeGroup(item);
    AppManager.set(
      AppManager.getAll().map((tab) =>
        aiGroupId(tab) === aiGroupId(item) ? { ...tab, archived: true } : tab
      )
    );
    setClosedGroupUndo({
      kind: 'group',
      ids,
      selectedId: selected && ids.includes(selected.id) ? selected.id : item.id,
      name: item.sessionName || item.name,
    });
  };
  const undoCloseGroup = () => {
    if (!closedGroupUndo) return;
    const ids = new Set(closedGroupUndo.ids);
    const restored = AppManager.getAll().map((tab) =>
      ids.has(tab.id) && tab.archived
        ? { ...tab, archived: false, restorationId: crypto.randomUUID() }
        : tab
    );
    AppManager.set(restored);
    const target = restored.find(
      (tab) => tab.id === closedGroupUndo.selectedId && !tab.archived
    );
    setClosedGroupUndo(undefined);
    if (target) {
      select(target);
      if (closedGroupUndo.kind === 'tab')
        requestAnimationFrame(() => {
          document
            .querySelector<HTMLButtonElement>(
              '.horizontal-tab.active .horizontal-tab-select'
            )
            ?.focus({ preventScroll: true });
        });
    }
  };
  const duplicate = (item: IApp, share: boolean) => {
    const copy = {
      ...item,
      customName: undefined,
      tabPinned: share ? item.tabPinned : false,
      id: crypto.randomUUID(),
      name: item.name,
      sessionId: share ? item.sessionId : crypto.randomUUID(),
      sessionProfileId: share ? item.sessionProfileId : undefined,
      aiTrusted: share ? item.aiTrusted : undefined,
      spaceId: active.id,
      favorite: false,
      tabFavorite: false,
      archived: false,
      sessionName: share
        ? item.sessionName || item.name
        : newGroupName(
            AppManager.getAll(),
            item.sessionName || item.name,
            item.sessionNameCustom
          ),
      sessionNameCustom: share ? item.sessionNameCustom : false,
      sessionNameGenerated: share ? item.sessionNameGenerated : true,
    };
    const apps = AppManager.getAll();
    AppManager.set(insertTabAfter(apps, item.id, copy));
    select(copy);
  };
  const command = (
    action: import('../../../types').BrowserCommand['action'],
    url?: string
  ) => {
    if (selected) browser.command({ id: selected.id, action, url });
  };
  const rename = (
    item: IApp,
    axis: 'vertical' | 'horizontal' | 'folder' = 'vertical'
  ) => {
    if (axis === 'vertical' && item.favorite) {
      setFavoriteName(item.sessionName || item.name);
      setFavoriteRename(item);
      return;
    }
    if (axis === 'vertical') setCompact(false);
    setRenameTarget({ id: item.id, axis });
  };
  const saveName = (
    item: IApp,
    axis: 'vertical' | 'horizontal' | 'folder',
    name: string
  ) => {
    AppManager.set(
      AppManager.getAll().map((entry) => {
        if (
          axis === 'vertical' &&
          groupKey(entry) === groupKey(item) &&
          (entry.spaceId || 'default') === (item.spaceId || 'default')
        )
          return {
            ...entry,
            sessionName: name || item.name,
            sessionNameCustom: Boolean(name),
            sessionNameGenerated: false,
          };
        if (axis !== 'vertical' && entry.id === item.id)
          return { ...entry, customName: name || undefined };
        return entry;
      })
    );
    setRenameTarget(undefined);
  };
  const deleteCollection = (deleteGroups: boolean) => {
    if (!deletingCollection) return;
    const { id, spaceId } = deletingCollection;
    if (
      deleteGroups &&
      AppManager.getAll().some(
        (tab) =>
          (tab.spaceId || 'default') === spaceId &&
          tab.folderId === id &&
          lockedGroup(tab)
      )
    ) {
      setMoveMessage(
        'Unlock the groups in this collection before deleting them.'
      );
      return;
    }
    AppManager.set(
      removeGroupFolder(AppManager.getAll(), spaceId, id, deleteGroups)
    );
    const space = SpaceManager.getAll().find((entry) => entry.id === spaceId);
    if (space)
      SpaceManager.update(spaceId, {
        folders: space.folders.filter((folder) => folder.id !== id),
      });
    setDeletingCollection(undefined);
    setFolderDialog(false);
  };
  const edit = (item: IApp) => setEditingGroup(item);
  useEffect(() => {
    if (!split) return;
    // Workspace events may arrive after selecting a freshly created tab.
    const latest = AppManager.getAll();
    const repaired = repairSplitView(split, latest);
    if (repaired === split) return;
    setSplit(repaired);
    const next = latest.find((item) => !item.archived && (repaired
      ? item.id === focusedPageId(repaired)
      : splitIds(split).includes(item.id)));
    if (next) select(next);
  }, [appList, split, select]);
  const showSplit = (next: SplitView) => {
    const id = focusedPageId(next)!;
    setSplit(next);
    const owner = appList.find(tab => tab.id === id);
    const spaceId = owner?.favorite ? active.id : owner?.spaceId || 'default';
    setSelectedId(id, spaceId);
    ScreenManager.saveLastAppId(id);
    SpaceManager.update(spaceId, { selectedAppId: id });
  };
  /** Put a page beside the others, or move one that is already on screen. */
  const openBeside = (item: IApp, place: PagePlace) => {
    if (!selected) {
      select(item);
      return undefined;
    }
    let target = item;
    if (!split && item.id === selected.id) {
      target = {
        ...item,
        id: crypto.randomUUID(),
        pinned: false,
        favorite: false,
        archived: false,
      };
      const apps = AppManager.getAll();
      AppManager.set([...apps, { ...target, position: apps.length + 1 }]);
    }
    const placed = split
      ? placeSplitTab(split, target.id, place, pageCapacity)
      : { split: createSplit(selected.id, target.id, place), replaced: undefined };
    showSplit(placed.split);
    return placed;
  };
  /** Start a tab inside its panel, with the same frame, header and start page. */
  const openPanelTab = (item: IApp, place: { pane: PaneKey } | 'right') => {
    if (lockedGroup(item)) return;
    preview.close();
    const pane = typeof place === 'object' ? paneAt(split, place.pane) : undefined;
    const current = pane && appList.find((tab) => tab.id === pane.id);
    if (pane && current && groupKey(current) === groupKey(item) && showsBrowserStartPage(current, states[current.id])) {
      // An unused start page is already waiting here.
      select(current, pane.key);
      requestAnimationFrame(focusAddressField);
      return;
    }
    const target = newPageTab(item, 'about:blank', crypto.randomUUID());
    AppManager.add(target);
    pendingAddressFocus.current = target.id;
    if (split && pane) showSplit(selectSplitTab(split, target.id, pane.key));
    else openBeside(target, 'right');
  };
  const closeSide = (side: PaneKey) => {
    if (!split) return;
    const next = filterSplit(split, (pane) => pane.key !== side);
    const id = next ? focusedPageId(next) : split.panes.find((pane) => pane.key !== side)?.id;
    setSplit(next);
    const item = appList.find((entry) => entry.id === id);
    if (item) select(item);
  };
  const minimizedPageItem = (tab: IApp) => ({
    tab,
    activity: tabActivity(tab),
    aiLabel: aiHoverLabel(tab),
    title: tab.customName || tabPageTitle(states[tab.id]?.title, tab.name),
    url: states[tab.id]?.url || tab.url,
    thumbnail: tabThumbnails[tab.id],
  });
  const startPageFlight = (tab: IApp, layout: SplitView, direction: PageFlightState['direction']) => {
    const area = viewport.current?.getBoundingClientRect();
    const tray = minimizedPageElement(tab.id)?.getBoundingClientRect();
    if (!area || pageSuspended || (direction === 'restore' && !tray) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const index = layout.panes.findIndex((pane) => pane.id === tab.id);
    const weights = splitWeights(layout);
    setPageFlight({
      item: minimizedPageItem(tab),
      panel: pageSlots(area, weights)[index],
      index,
      weights,
      direction,
      tray: direction === 'restore' ? tray : undefined,
    });
  };
  /** Set a page aside. Its tab stays open and its preview waits in the toolbar. */
  const minimizeSide = (side: PaneKey) => {
    const index = split ? split.panes.findIndex((pane) => pane.key === side) : -1;
    const item = split && appList.find((tab) => tab.id === split.panes[index]?.id);
    if (!item) return;
    preview.close();
    startPageFlight(item, split, 'minimize');
    setMinimizedPages((pages) => minimizePage(pages, { id: item.id, index }));
    closeSide(side);
    if (document.documentElement.dataset.inputModality !== 'pointer')
      requestAnimationFrame(() => minimizedPageElement(item.id)?.focus());
  };
  const minimizedPageAction = (tab: IApp, action: MinimizedPageAction) => {
    const page = minimizedPages.find((entry) => entry.id === tab.id);
    if (!page || lockedGroup(tab)) return;
    const discard = (pages: MinimizedPage[]) => pages.filter((entry) => entry.id !== tab.id);
    if (action === 'dismiss') { setMinimizedPages(discard); return; }
    if (action === 'close') { closePageTab(tab); return; }
    if (action === 'open') { setSplit(null); select(tab); return; }
    const { index } = page;
    const placed = openBeside(tab, index);
    if (placed) startPageFlight(tab, placed.split, 'restore');
    // Without room for another, the page that was here takes the empty place.
    const displaced = placed?.replaced;
    setMinimizedPages((pages) => displaced ? minimizePage(discard(pages), { id: displaced, index }) : discard(pages));
  };
  const trayPages = minimizedPages.flatMap((page) => {
    const tab = switchableTabs.find((entry) => entry.id === page.id);
    return tab ? [minimizedPageItem(tab)] : [];
  });
  useEffect(() => {
    // Reaching the page another way, or closing it, empties its place.
    setMinimizedPages((pages) => remainingMinimizedPages(
      pages,
      split ? splitIds(split) : [selected?.id],
      (id) => appList.some((tab) => tab.id === id && !tab.archived)
    ));
  }, [appList, selected?.id, split]);
  const reorderPreview = useReorderPresentation();
  const dragPreview = useRef<HTMLElement | undefined>(undefined);
  const previousTabBounds = useRef(new Map<string, DOMRect>());
  const tabMotion = useRef(new Map<string, Animation>());
  const dragMotionPending = useRef(false);
  useLayoutEffect(() => {
    tabMotion.current.forEach((animation) => animation.cancel());
    tabMotion.current.clear();
    const animateDrop = dragMotionPending.current && !dragged;
    if (!dragged) dragMotionPending.current = false;
    const next = new Map<string, DOMRect>();
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    document
      .querySelectorAll<HTMLElement>('[data-tab-motion]')
      .forEach((element) => {
        const key = element.dataset.tabMotion || '';
        const bounds = element.getBoundingClientRect();
        const previous = previousTabBounds.current.get(key);
        next.set(key, bounds);
        if (
          animateDrop &&
          !reducedMotion &&
          previous &&
          bounds.width &&
          bounds.height
        ) {
          const x = previous.x - bounds.x;
          const y = previous.y - bounds.y;
          if (Math.abs(x) > 1 || Math.abs(y) > 1)
            tabMotion.current.set(
              key,
              element.animate(
                [
                  { transform: `translate(${x}px, ${y}px)` },
                  { transform: 'translate(0, 0)' },
                ],
                { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' }
              )
            );
        }
      });
    previousTabBounds.current = next;
  }, [appList, dragged]);
  useEffect(() => () => dragPreview.current?.remove(), []);
  const startDrag = (
    event: DragEvent,
    item: IApp,
    axis: 'vertical' | 'horizontal'
  ) => {
    if (renameTarget) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.setData('application/x-kudiumbrowser-tab', item.id);
    favoriteDrag.current = event.currentTarget.closest('.favorite-row')
      ? event.currentTarget.closest<HTMLElement>('[data-favorite-key]')?.dataset.favoriteKey : undefined;
    if (favoriteDrag.current)
      event.dataTransfer.setData('application/x-kudium-favorite', favoriteDrag.current);
    setDropTarget(favoriteDrag.current ? 'section-favorites' : undefined);
    const token = crypto.randomUUID();
    windowDrag.current = { token, handled: false, cancelled: false };
    event.dataTransfer.setData(WINDOW_DRAG_MIME, token);
    window.electron.browser
      .windowRequest({
        action: 'begin-drag',
        token,
        id: item.id,
        kind: axis === 'vertical' ? 'group' : 'tab',
      })
      .catch((error) => setMoveMessage(String(error)));
    event.dataTransfer.setData(
      AI_CONTEXT_MIME,
      JSON.stringify({
        kind: axis === 'vertical' ? 'group' : 'tab',
        id: axis === 'vertical' ? aiGroupId(item) : item.id,
      })
    );
    event.dataTransfer.effectAllowed = 'copyMove';
    dragPreview.current?.remove();
    const dragImage = document.createElement('div');
    dragImage.className = 'tab-drag-preview';
    dragImage.textContent =
      axis === 'vertical'
        ? item.sessionName || item.name
        : item.customName || states[item.id]?.title || item.name;
    document.body.appendChild(dragImage);
    dragPreview.current = dragImage;
    const handle = event.currentTarget as HTMLElement;
    const row = axis === 'vertical' && !favoriteDrag.current
      ? handle.closest<HTMLElement>('.sidebar-group') ?? handle
      : handle;
    if (row.offsetWidth && row.offsetHeight) reorderPreview.begin(event, row);
    else event.dataTransfer.setDragImage?.(dragImage, 20, 18);
    dragMotionPending.current = true;
    setDragged({ id: item.id, axis });
    setMoveMessage('');
  };
  const finishDrag = () => {
    reorderPreview.end();
    favoriteDrag.current = undefined;
    if (windowDrag.current) windowDrag.current.handled = true;
    dragPreview.current?.remove();
    dragPreview.current = undefined;
    setDragged(undefined);
    setDropTarget(undefined);
  };
  const endWindowDrag = () => {
    const drag = windowDrag.current;
    if (drag) {
      window.electron.browser
        .windowRequest(
          drag.handled
            ? { action: 'cancel-drag', token: drag.token }
            : {
                action: 'finish-drag',
                token: drag.token,
                cancelled: drag.cancelled,
              }
        )
        .catch((error) => setMoveMessage(String(error)));
    }
    windowDrag.current = undefined;
    finishDrag();
  };
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && windowDrag.current)
        windowDrag.current.cancelled = true;
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, []);
  const transferTab = async (source: IApp, target?: IApp, copy = false) => {
    if (copy && !target) return;
    const verb = copy ? 'Copy' : 'Move';
    const url = states[source.id]?.url || source.url;
    const approved =
      target && loginProfileKey(source) === loginProfileKey(target)
        ? true
        : await browser.confirm({
            message: target
              ? `${verb} this tab to ${target.sessionName || target.name}?`
              : 'Move this tab to a new group?',
            detail: target
              ? copy
                ? 'The original tab will stay here. Kudium will copy its website session if the other group has no site data. Otherwise, you can choose which session to use.'
                : 'This tab will move out of its current group. Kudium will copy its website session if the other group has no site data. Otherwise, you can choose which session to use.'
              : 'This tab will move out of its current group. Its website session will be copied into a separate session for the new group.',
            confirm: `${verb} tab`,
          });
    if (!approved) return;
    if (
      target &&
      !AppManager.getAll().some((app) => app.id === target.id && !app.archived)
    ) {
      setMoveMessage('This group is no longer open. Choose another group.');
      return;
    }
    let transferredSessionId: string | undefined;
    setMoveMessage(copy ? 'Copying tab…' : 'Moving tab…');
    {
      try {
        const result = await prepareTabSessionTransfer(
          browser, source.id, target?.id, copy,
          target && (target.sessionName || target.name)
        );
        if (!result) {
          setMoveMessage(copy ? 'Copy cancelled' : 'Move cancelled');
          return;
        }
        transferredSessionId = result.sessionId;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setMoveMessage(copy
          ? `Tab was not copied: ${message.replace('The tab was not moved.', '').replace('Try the move again.', 'Try copying again.').trim()}`
          : message);
        return;
      }
      const currentSource = AppManager.getAll().find(app => app.id === source.id && !app.archived);
      const currentTarget = target && AppManager.getAll().find(app => app.id === target.id && !app.archived);
      if (!currentSource || loginProfileKey(currentSource) !== loginProfileKey(source) ||
          (target && (!currentTarget || loginProfileKey(currentTarget) !== loginProfileKey(target))) || (states[source.id]?.url || currentSource.url) !== url) {
        setMoveMessage(`The tab or group changed. Try ${copy ? 'copying' : 'the move'} again.`);
        return;
      }
    }
    const copyId = copy ? crypto.randomUUID() : undefined;
    const currentApps = AppManager.getAll();
    const currentTarget = target && currentApps.find(app => app.id === target.id)!;
    const next = copy && currentTarget
      ? copyTabToGroup(currentApps, source.id, url, currentTarget.id, copyId)
      : moveTab(
      currentApps,
      source.id,
      url,
      currentTarget
        ? { ...currentTarget, url: states[currentTarget.id]?.url || currentTarget.url }
        : undefined,
      active.id
    ).map(item => !copy && transferredSessionId && item.id === source.id ? {...item,sessionId:transferredSessionId} : item);
    AppManager.set(next);
    const moved = next.find((item) => item.id === (copyId || source.id));
    if (moved) select(moved);
    setMoveMessage(
      target
        ? `${copy ? 'Copied' : 'Moved'} to ${currentTarget?.sessionName || currentTarget?.name}`
        : 'Opened in a new group'
    );
  };
  useEffect(() => {
    if (!moveMessage) return undefined;
    const timer = setTimeout(() => setMoveMessage(''), 5000);
    return () => clearTimeout(timer);
  }, [moveMessage]);
  const sectionOf = (item: IApp): SidebarSection => {
    if (item.favorite) return 'favorites';
    return (showUnpinnedGroups ||
      windowWorkspace.state()?.kind === 'temporary') &&
      item.pinned === false
      ? 'regular'
      : 'pinned';
  };
  const dropSidebarFile = async (file: File) => {
    if (sidebarDropBusy.current) return;
    sidebarDropBusy.current = true;
    try {
      const result = await window.electron.siteDeveloper.drop(file, active.id);
      if (result.kind === 'file') {
        const destination = commandDestination(AppManager.getAll(), selected, result.url, false, active.id);
        const item = destination.existing || destination.app;
        if (destination.app) AppManager.add(destination.app);
        if (item) select(item);
      } else if (result.kind === 'project') {
        openNewGroup(active.id, { project: result });
      } else if (result.imported) {
        const { imported } = result;
        AppManager.set([...AppManager.getAll(), ...imported.tabs]);
        const first = imported.tabs[0];
        select(first);
        setEditingGroup(first);
        if (imported.reviewHooks)
          window.dispatchEvent(
            new CustomEvent('kudiumbrowser-open-group-developer', {
              detail: first.id,
            })
          );
      }
    } catch (error) {
      setMoveMessage(error instanceof Error ? error.message : String(error));
    } finally {
      sidebarDropBusy.current = false;
    }
  };
  const dropLocalFiles = async (files: File[]) => {
    if (files.length > 100 || (files.length > 1 && !files.every(file => browserDocumentPath(file.name)))) {
      setMoveMessage('Drop up to 100 documents, or one project folder or group file.');
      return;
    }
    for (const file of files) {
      const detail = await window.electron.siteDeveloper.droppedProjectFile(file);
      if (detail) window.dispatchEvent(new CustomEvent('kudiumbrowser-open-project-file', { detail }));
      else await dropSidebarFile(file);
    }
  };
  const sectionDropProps = (section: SidebarSection) => ({
    'data-drop-target': dropTarget === `section-${section}` || undefined,
    onDragOver: (event: DragEvent) => {
      if (!dragged) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = 'move';
      setDropTarget(`section-${section}`);
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      try {
        if (
          dragged &&
          event.dataTransfer.getData('application/x-kudiumbrowser-tab') ===
            dragged.id
        ) {
          AppManager.set(
            section === 'favorites' && dragged.axis === 'horizontal'
              ? setTabFavorite(AppManager.getAll(), dragged.id, true)
              : moveGroupToSection(
              AppManager.getAll(),
              dragged.id,
              section,
              active.id
            )
          );
        }
      } catch (error) {
        setMoveMessage(error instanceof Error ? error.message : String(error));
      }
      finishDrag();
    },
  });
  const favoritePlacement = (key: string): 'before' | 'after' | undefined =>
    dropTarget === `favorite-before:${key}` ? 'before'
      : dropTarget === `favorite-after:${key}` ? 'after' : undefined;
  const reorderingFavorites = !!favoriteDrag.current &&
    (dropTarget === 'section-favorites' || !!dropTarget?.startsWith('favorite-'));
  const favoriteDestination = (event: DragEvent) => {
    const element = event.target as Element;
    const row = element.closest<HTMLElement>('[data-favorite-key]') ??
      element.closest('.favorite-row')?.querySelector<HTMLElement>('[data-favorite-key]');
    if (!row) return { key: favoriteItems.at(-1)?.key, after: true };
    const bounds = row.getBoundingClientRect();
    const vertical = row.closest('.favorites-space-layout')?.getAttribute('data-layout') === 'list';
    return { row, key: row.dataset.favoriteKey, after: vertical
      ? event.clientY >= bounds.top + bounds.height / 2
      : event.clientX >= bounds.left + bounds.width / 2 };
  };
  // Let expanded folders handle tab moves before the Favorites capture handlers.
  const isFolderTabDrop = (event: DragEvent) =>
    !favoriteDrag.current && dragged?.axis === 'horizontal' &&
    (event.target as Element).closest('.sidebar-group-content');
  const favoriteDropHandlers = {
    onDragOver: (event: DragEvent) => {
      if (isFolderTabDrop(event)) return;
      if (!favoriteDrag.current || !event.dataTransfer.types.includes('application/x-kudium-favorite')) {
        sectionDropProps('favorites').onDragOver(event); return;
      }
      event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'move';
      const target = favoriteDestination(event);
      const tile = target.row;
      if (tile && tile.closest('.favorites-space-layout')?.getAttribute('data-layout') === 'list')
        reorderPreview.place(tile.closest<HTMLElement>('.favorite-row') || tile, target.after ? 'after' : 'before');
      else reorderPreview.clear();
      setDropTarget(target.key && target.key !== favoriteDrag.current
        ? `favorite-${target.after ? 'after' : 'before'}:${target.key}` : 'section-favorites');
    },
    onDrop: (event: DragEvent) => {
      if (isFolderTabDrop(event)) return;
      if (!favoriteDrag.current) { sectionDropProps('favorites').onDrop(event); return; }
      event.preventDefault(); event.stopPropagation();
      const source = favoriteDrag.current;
      const target = favoriteDestination(event);
      try {
        const apps = AppManager.getAll();
        const current = apps.find(tab => tab.id === dragged?.id && !tab.archived);
        if (target.key && dragged && event.dataTransfer.getData('application/x-kudium-favorite') === source &&
          event.dataTransfer.getData('application/x-kudiumbrowser-tab') === dragged.id && current && !lockedGroup(current) &&
          favoriteKey(current, dragged.axis === 'vertical' ? 'group' : 'tab') === source)
          AppManager.set(reorderFavorites(apps, source, target.key, target.after));
      } catch (error) { setMoveMessage(String(error)); }
      finishDrag();
    },
  };
  const removeFavorite = (item: IApp, kind: 'group' | 'tab') => {
    try {
      const apps = AppManager.getAll();
      const current = apps.find(tab => tab.id === item.id);
      if (!current || lockedGroup(current)) return;
      const index = orderedFavoriteItems(apps).findIndex(entry => entry.key === favoriteKey(current, kind));
      const next = kind === 'tab' ? setTabFavorite(apps, current.id, false)
        : apps.map(tab => groupKey(tab) === groupKey(current)
          ? { ...tab, favorite: false, favoriteOrder: undefined } : tab);
      const remaining = orderedFavoriteItems(next);
      const neighbor = remaining[Math.min(index, remaining.length - 1)];
      closePreview(); AppManager.set(next);
      requestAnimationFrame(() => {
        const row = neighbor && document.querySelector<HTMLElement>(`.favorites-grid [data-favorite-key="${CSS.escape(neighbor.key)}"]`);
        const target = row?.matches('button') ? row : row?.querySelector<HTMLButtonElement>('.sidebar-app');
        (target || document.querySelector<HTMLButtonElement>('.favorites-list-heading button, .space-search-trigger'))?.focus();
      });
    } catch (error) { setMoveMessage(String(error)); }
  };
  const dropTab = (
    event: DragEvent,
    target?: IApp,
    axis: 'vertical' | 'horizontal' = 'vertical',
    parentId?: string | null,
    slot = (event.currentTarget as HTMLElement).dataset.reorderSlot,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const token = event.dataTransfer.getData(WINDOW_DRAG_MIME);
    if (token && (!windowDrag.current || token !== windowDrag.current.token)) {
      window.electron.browser
        .windowRequest({ action: 'drop', token, targetId: target?.id })
        .catch((error) => setMoveMessage(String(error)));
      finishDrag();
      return;
    }
    if (
      !dragged ||
      event.dataTransfer.getData('application/x-kudiumbrowser-tab') !==
        dragged.id
    )
      return;
    const apps = AppManager.getAll();
    const source = apps.find((item) => item.id === dragged.id);
    if (!source) {
      finishDrag();
      return;
    }
    try {
      if (
        target &&
        ((dragged.axis === 'vertical' && axis === 'vertical') ||
          groupKey(source) === groupKey(target))
      ) {
        const movingGroup = dragged.axis === 'vertical' && axis === 'vertical';
        let destination = apps;
        if (movingGroup) {
          destination = target.folderId
            ? moveGroupToFolder(apps, source, active.id, target.folderId)
            : moveGroupToSection(apps, source.id, sectionOf(target), active.id);
        } else if (source.tabPinned && !target.tabPinned) {
          finishDrag();
          return;
        } else if (parentId !== undefined) {
          destination = dropTabParent(apps, source, parentId);
        }
        AppManager.set(
          reorderTabs(destination, source.id, target.id, movingGroup,
            slot === 'right' || slot === 'after' ? 'after' : 'before')
        );
      } else if (dragged.axis === 'horizontal' || target) {
        finishDrag();
        transferTab(source, target).catch((error) =>
          setMoveMessage(String(error))
        );
      }
    } catch (error) {
      setMoveMessage((error as Error).message);
    }
    finishDrag();
  };
  const groupSlotMenu = (item: IApp) => {
    const id = groupKey(item);
    const assign = (slot?: typeof groupSlots[number]) => {
      if (SpaceManager.activeId() !== active.id) return;
      try { groupKeys.assign(id, slot); }
      catch { setMoveMessage('Could not save the group shortcut.'); }
    };
    const renderSlot = (slot: typeof groupSlots[number]) => {
      const owner = groupKeys.slots.get(slot);
      const pinned = groupKeys.assignments[slot] === id;
      const binding = shortcutPresentation(getShortcutBindings()[groupSlotAction(slot)]?.[0]);
      const name = owner && (lockedGroup(owner) ? 'Locked group' : owner.sessionName || owner.name);
      return (
        <ContextMenu.Item key={slot} disabled={pinned}
          sublabel={binding?.label || 'Set keys in Keyboard Shortcuts'}
          onSelect={() => assign(slot)}>
          {`${slot}  ${pinned ? 'Assigned here' : owner && groupKey(owner) === id ? 'Pin current shortcut' : name || 'Available'}`}
        </ContextMenu.Item>
      );
    };
    return (
      <ContextMenu.Sub>
        <ContextMenu.SubTrigger>Group shortcut</ContextMenu.SubTrigger>
        <ContextMenu.SubContent>
          {groupDigits.map(renderSlot)}
          <ContextMenu.Sub>
            <ContextMenu.SubTrigger>Letters</ContextMenu.SubTrigger>
            <ContextMenu.SubContent>{groupLetters.map(renderSlot)}</ContextMenu.SubContent>
          </ContextMenu.Sub>
          <ContextMenu.Separator />
          <ContextMenu.Item disabled={!Object.values(groupKeys.assignments).includes(id)} onSelect={() => assign()}>
            Use sidebar order
          </ContextMenu.Item>
        </ContextMenu.SubContent>
      </ContextMenu.Sub>
    );
  };
  const renderGroupMenu = (item: IApp) => {
    const locked = lockedGroup(item);
    const protectedGroup = groupAccess.protected.includes(groupKey(item));
    return (
      <ContextMenu.Content>
        <ContextMenu.Label>{item.sessionName || item.name}</ContextMenu.Label>
        {!item.favorite && (item.spaceId || 'default') === active.id && <ContextMenu.Item onSelect={() => focusGroup(item)}>Focus group</ContextMenu.Item>}
        {!locked && (
          <ContextMenu.Item
            onSelect={() =>
              window.electron.browser
                .windowRequest({ action: 'open-group', id: item.id })
                .catch((error) => setMoveMessage(String(error)))
            }
          >
            Open group in new window
          </ContextMenu.Item>
        )}
        {locked ? (
          <ContextMenu.Item
            onSelect={() =>
              groupAccessAction('unlock', item).catch((error) =>
                setMoveMessage(String(error))
              )
            }
          >
            Unlock group
          </ContextMenu.Item>
        ) : (
          <>
            <ContextMenu.Item onSelect={() => addToAI({ kind: 'group', id: aiGroupId(item) })}>Add to chat</ContextMenu.Item>
            <ContextMenu.Item disabled={!!windowWorkspace.state()?.private} onSelect={() => { void browser.copyForAI(tabDeepLink(item, true)).catch(error => setMoveMessage(String(error))); }}>Copy for AI</ContextMenu.Item>
            <ContextMenu.Item
              onSelect={() => {
                openGroupTab(item);
              }}
            >
              New Tab…
            </ContextMenu.Item>
            {spaces.find(space => space.id === (item.spaceId || 'default'))?.autoTidyTabs === false && (
              <ContextMenu.Item
                disabled={!nestedLinkTabs}
                sublabel={nestedLinkTabs ? undefined : 'Enable Nest opened links in Appearance'}
                onSelect={() => {
                  const tabs = AppManager.getAll();
                  const group = tabs.find(tab => tab.id === item.id && !tab.archived);
                  if (!group || lockedGroup(group) || groupKey(group) !== groupKey(item) ||
                      (group.spaceId || 'default') !== (item.spaceId || 'default')) return;
                  const next = tidyGroupTabs(tabs, group);
                  if (next === tabs) {
                    setMoveMessage('No more tabs from the same site to nest.');
                    return;
                  }
                  AppManager.set(next);
                }}
              >
                Tidy tabs
              </ContextMenu.Item>
            )}
            <ContextMenu.Item
              onSelect={() => {
                const apps = AppManager.getAll();
                const next = duplicateGroup(apps, item.id);
                const existingIds = new Set(apps.map((tab) => tab.id));
                const copy = next.find((tab) => !existingIds.has(tab.id));
                if (!copy) return;
                AppManager.set(next);
                select(copy);
              }}
            >
              Duplicate group
            </ContextMenu.Item>
            <ContextMenu.Item onSelect={() => closeGroup(item)}>
              {nativeMenuLabels.closeGroup}
            </ContextMenu.Item>
            <ContextMenu.Item onSelect={() => unloadOtherGroups(item)}>
              Unload other groups
            </ContextMenu.Item>
            <ContextMenu.Separator />
            <ContextMenu.Sub>
              <ContextMenu.SubTrigger>Move to space</ContextMenu.SubTrigger>
              <ContextMenu.SubContent>
                {spaces
                  .filter((space) => space.id !== (item.spaceId || 'default'))
                  .map((space) => (
                    <ContextMenu.Item
                      key={space.id}
                      onSelect={() => {
                        const apps = AppManager.getAll();
                        const current = apps.find((tab) => tab.id === item.id);
                        if (
                          !current ||
                          lockedGroup(current) ||
                          !SpaceManager.getAll().some(
                            (entry) => entry.id === space.id
                          )
                        )
                          return;
                        AppManager.set(
                          moveGroupToFolder(apps, current, space.id)
                        );
                      }}
                    >
                      {space.name}
                    </ContextMenu.Item>
                  ))}
                {spaces.every(
                  (space) => space.id === (item.spaceId || 'default')
                ) && (
                  <ContextMenu.Item disabled>No other spaces</ContextMenu.Item>
                )}
              </ContextMenu.SubContent>
            </ContextMenu.Sub>
            <ContextMenu.Sub>
              <ContextMenu.SubTrigger>Split View</ContextMenu.SubTrigger>
              <ContextMenu.SubContent>
                <ContextMenu.Item onSelect={() => openBeside(item, 'left')}>
                  {nativeMenuLabels.openOnLeft}
                </ContextMenu.Item>
                <ContextMenu.Item onSelect={() => openBeside(item, 'right')}>
                  {nativeMenuLabels.openOnRight}
                </ContextMenu.Item>
              </ContextMenu.SubContent>
            </ContextMenu.Sub>
            <ContextMenu.Item
              onSelect={() =>
                AppManager.set(
                  appList.map((tab) =>
                    groupKey(tab) === groupKey(item)
                      ? {
                          ...tab,
                          groupDisplay:
                            item.groupDisplay === 'folder' ? 'stack' : 'folder',
                        }
                      : tab
                  )
                )
              }
            >
              {item.groupDisplay === 'folder'
                ? 'Display as stack'
                : 'Display as folder'}
            </ContextMenu.Item>
            <ContextMenu.Item onSelect={() => edit(item)}>
              {nativeMenuLabels.groupSettings}
            </ContextMenu.Item>
            <ContextMenu.Item
              onSelect={() =>
                window.electron.siteDeveloper
                  .transfer('export', item.id)
                  .catch((error) => setMoveMessage(String(error)))
              }
            >
              {nativeMenuLabels.exportGroup}
            </ContextMenu.Item>
            <ContextMenu.Item
              onSelect={() => {
                try {
                  AppManager.set(
                    moveGroupToSection(
                      AppManager.getAll(),
                      item.id,
                      item.favorite ? 'pinned' : 'favorites',
                      item.spaceId || 'default'
                    )
                  );
                } catch (error) {
                  setMoveMessage(
                    error instanceof Error ? error.message : String(error)
                  );
                }
              }}
            >
              {item.favorite ? 'Remove from Favorites' : 'Pin to Favorites'}
            </ContextMenu.Item>
            <ContextMenu.Separator />
            <ContextMenu.Item
              onSelect={() =>
                AppManager.set(
                  appList.map((entry) =>
                    groupKey(entry) === groupKey(item) &&
                    (entry.spaceId || 'default') === (item.spaceId || 'default')
                      ? { ...entry, archived: true }
                      : entry
                  )
                )
              }
            >
              Archive Group
            </ContextMenu.Item>
            <ContextMenu.Item
              color="red"
              onSelect={() => {
                window.electron
                  .passwordManager({
                    action: 'removeScope',
                    scope: personalDataScope(item),
                    disposition: 'ask',
                  })
                  .then((result) => {
                    if ((result as { removed: boolean }).removed)
                      AppManager.set(
                        AppManager.getAll().filter(
                          (entry) =>
                            !(
                              groupKey(entry) === groupKey(item) &&
                              (entry.spaceId || 'default') ===
                                (item.spaceId || 'default')
                            )
                        )
                      );
                    return undefined;
                  })
                  .catch((error) => setMoveMessage(String(error)));
              }}
            >
              {nativeMenuLabels.removeGroup}
            </ContextMenu.Item>
            <ContextMenu.Separator />
            <ContextMenu.Item
              disabled={!groupAccess.available}
              onSelect={() =>
                groupAccessAction(
                  protectedGroup ? 'lock' : 'protect',
                  item
                ).catch((error) => setMoveMessage(String(error)))
              }
            >
              {protectedGroup ? 'Lock now' : 'Lock group'}
            </ContextMenu.Item>
            {protectedGroup && (
              <ContextMenu.Item
                onSelect={() =>
                  groupAccessAction('unprotect', item).catch((error) =>
                    setMoveMessage(String(error))
                  )
                }
              >
                Remove group lock
              </ContextMenu.Item>
            )}
            {!item.favorite && (item.spaceId || 'default') === active.id && groupSlotMenu(item)}
          </>
        )}
      </ContextMenu.Content>
    );
  };
  const rapidRename = useRapidDoubleClick();
  const activeCollapseKeys = useMemo(() => {
    const ids = new Set([selected?.id, ...splitIds(split)].filter(Boolean));
    return [...new Set(appList.filter(tab => ids.has(tab.id)).map(groupExpansionKey))];
  }, [selected?.id, split, appList]);
  const groupExpansion = useGroupExpansion(appList, error => setMoveMessage(String(error)), { mode: autoCollapseGroups, minutes: autoCollapseGroupsAfterMinutes, activeKeys: activeCollapseKeys });
  touchGroupActivity.current = groupExpansion.touch;
  const revealSearchTab = (result: IApp, inGroup = false) => {
    const current = AppManager.getAll();
    const tab = current.find(item => item.id === result.id);
    if (!tab || tab.archived || lockedGroup(tab)) return;
    if (isQuickTab(tab) && inGroup) {
      browseSection('quick');
      select(tab);
      return;
    }
    const members = groupTabs(current, tab);
    const group = members[0];
    const favorite = members.some(item => item.favorite) || (!inGroup && !!tab.tabFavorite);
    if (!favorite && (tab.spaceId || 'default') !== active.id) {
      closePreview(); select(tab);
      setRevealRequest({ tabId: tab.id, groupId: groupKey(tab), spaceId: tab.spaceId || 'default', favorite, inGroup, initialize: true });
      return;
    }
    if (scopeActive && (favorite || !resolvedScope.included.has(groupKey(tab)))) changeScope(EMPTY_SPACE_SCOPE);
    if (group.pinned === false && !showUnpinnedGroups) setShowUnpinnedGroups(true);
    closePreview();
    if (!favorite) {
      const branch = folderTabBranches(members, nestedLinkTabs).find(root =>
        root.tab.id === tab.id || root.children.some(child => child.tab.id === tab.id));
      const rootId = branch?.tab.tabLinksCollapsed ? branch.tab.id : undefined;
      const folderView = groupLayout || group.groupDisplay === 'folder';
      if (!groupLayout) groupExpansion.setExpanded(group, true, true);
      if (!folderView || rootId) {
        const ids = new Set(members.map(item => item.id));
        AppManager.set(current.map(item => !ids.has(item.id) ? item : {
          ...item, ...(!groupLayout && { groupDisplay: 'folder' as const }),
          ...(item.id === rootId ? { tabLinksCollapsed: false } : {}),
        }));
      }
      if (group.folderId) setCollapsedFolders(previous => previous.filter(id => id !== group.folderId));
    }
    if (groupLayout) chooseSection(favorite ? 'favorites' : undefined);
    setGroupSearch({ spaceId: active.id, value: null });
    select(tab);
    setRevealRequest({ tabId: tab.id, groupId: groupKey(tab), spaceId: active.id, favorite, inGroup });
  };
  useLayoutEffect(() => {
    if (!revealRequest || filteringGroups) return;
    if (revealRequest.initialize && revealRequest.spaceId !== active.id && SpaceManager.activeId() === revealRequest.spaceId) return;
    if (revealRequest.spaceId !== active.id) {
      setRevealRequest(undefined);
      return;
    }
    if (revealRequest.initialize) {
      // Selection can still refer to the preceding space in this layout pass.
      // Expand from the current model before checking the rendered selected row.
      const tab = AppManager.getAll().find(item => item.id === revealRequest.tabId);
      setRevealRequest(undefined);
      if (tab) revealSearchTab(tab, revealRequest.inGroup);
      return;
    }
    if (revealRequest.tabId !== selected?.id) {
      // The space selection arrives before the refreshed tab list. Retain the
      // request while that same selection is pending, but cancel a later choice.
      if (active.selectedAppId === revealRequest.tabId) return;
      setRevealRequest(undefined);
      return;
    }
    if (groupView && revealRequest.favorite && section !== 'favorites') {
      chooseSection('favorites');
      return;
    }
    const selector = revealRequest.favorite
      ? !revealRequest.inGroup && favoriteTabs.some(tab => tab.id === revealRequest.tabId)
        ? `.favorites-grid [data-favorite-tab-id="${CSS.escape(revealRequest.tabId)}"]`
        : `.favorites-grid [data-sidebar-group-id="${CSS.escape(revealRequest.groupId)}"]`
      : `.sidebar-group-tab-select[data-sidebar-tab-id="${CSS.escape(revealRequest.tabId)}"]`;
    const element = document.querySelector<HTMLElement>(selector);
    if (!element || !element.offsetHeight || element.closest('[inert]')) return;
    element.scrollIntoView({ block: 'center', inline: 'nearest',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    browser.command({ id: '', action: 'focus-chrome' });
    element.focus({ preventScroll: true });
    setRevealRequest(undefined);
  }, [revealRequest, filteringGroups, groupView, section, selected?.id, active.id, active.selectedAppId, appList, favoriteTabs]);
  // The tab strip and the sidebar name the same tab the same way.
  const labelsFor = (item: IApp, tabs: IApp[]) =>
    tabLabelCache.current(
      groupKey(item),
      tabs.map((tab) => ({
        id: tab.id,
        title: states[tab.id]?.title || tab.name,
        url: states[tab.id]?.url || tab.url,
        customName: tab.customName,
      })),
      smartLabelsEnabled
    );
  const unreadLabels = new Map<string, string>();
  const showInlineSections = !groupView && !filteringGroups && !scopeActive && !compact && !listingSpaceTabs;
  if ((groupView || showInlineSections) && section === 'unread') {
    const groups = new Map<string, IApp[]>();
    for (const tab of unreadTabs) groups.set(groupKey(tab), []);
    for (const tab of appList) {
      if (!tab.archived && !lockedGroup(tab, groupAccess))
        groups.get(groupKey(tab))?.push(tab);
    }
    for (const members of groups.values()) {
      if (!members.length) continue;
      labelsFor(members[0], members).forEach((title, id) => unreadLabels.set(id, title));
    }
  }
  const favoriteMarks = favoriteMarkers(
    favoriteItems.map(({ tab, kind }) => {
      const locked = lockedGroup(tab);
      const icons = kind === 'group' && !locked ? groupIconTabs(tab, tabsForGroup(tab), 2) : [tab];
      return {
        key: favoriteKey(tab, kind),
        name: kind === 'group' ? tab.sessionName || tab.name : tab.customName || tab.name,
        icon: locked
          ? undefined
          : kind === 'group'
            ? tab.sessionIconEmoji || tab.sessionIconImage || (icons.length === 1 ? tabIconKey(icons[0]) : undefined)
            : tabIconKey(tab),
      };
    })
  );
  const shownBeside = new Set(splitIds(split).filter((id) => id !== focusedTab?.id));
  const quickTabs = appList.filter(
    (tab) => isQuickTab(tab) && !tab.archived && (tab.spaceId || 'default') === active.id
  ).sort(compareGroupTabs);
  // A quick tab's close timer counts from when it was last on screen.
  useEffect(() => {
    const id = selected?.id;
    quickTabStore.touch(id);
    return () => quickTabStore.touch(id);
  }, [selected?.id]);
  const onScreen = useRef(new Set<string>());
  onScreen.current = new Set([...splitIds(split), ...(selected ? [selected.id] : [])]);
  useEffect(() => {
    const closeUnused = () => {
      const expired = expiredQuickTabs(AppManager.getAll(), quickTabsClose, onScreen.current, Date.now(), quickTabsCloseAfterMinutes);
      if (expired.length) AppManager.removeDeleted(expired.map((tab) => tab.id));
    };
    closeUnused();
    const timer = window.setInterval(closeUnused, 60_000);
    return () => window.clearInterval(timer);
  }, [quickTabsClose, quickTabsCloseAfterMinutes]);
  const keepDestinations = () =>
    getTabGroups(AppManager.getAll(), active.id).filter((group) => !lockedGroup(group));
  const keepQuickTab = (tab: IApp, group?: IApp) => {
    if (!AppManager.getAll().some((item) => item.id === tab.id && isQuickTab(item))) return;
    transferTab(tab, group).catch((error) => setMoveMessage(String(error)));
  };
  /** Close this space's quick tabs at once; their shared login is kept. */
  const closeAllQuickTabs = () => {
    quickUndo.current = quickUndo.current.filter(tab => tab.spaceId !== active.id);
    const ids = new Set(quickTabs.map((tab) => tab.id));
    if (!ids.size) return;
    try {
      AppManager.set(AppManager.getAll().map((tab) => (ids.has(tab.id) ? { ...tab, archived: true } : tab)));
    } catch (error) {
      setMoveMessage(String(error));
    }
  };
  const searchableTabText = (tab: IApp) => [
    tab.customName, tab.name, states[tab.id]?.title, states[tab.id]?.url || tab.url,
  ].join(' ');
  const setLinksCollapsed = (id: string, collapsed: boolean) => {
    const current = AppManager.getBy('id', id);
    if (current && !current.archived) AppManager.update('id', id, { ...current, tabLinksCollapsed: collapsed });
  };
  const renderQuickTab = ({ tab }: TabBranch) => {
    const title = tab.customName || states[tab.id]?.title || tab.name;
    return (
      <div
        key={tab.id}
        className={`sidebar-group-tab ${selected?.id === tab.id ? 'active' : ''}`}
        data-shown={shownBeside.has(tab.id) || undefined}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          showTabContextMenu(tab.id, false, 'folder');
        }}
        onKeyDown={(event) => {
          if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
            event.preventDefault();
            event.stopPropagation();
            showTabContextMenu(tab.id, false, 'folder');
          }
        }}
      >
        <div
          className="sidebar-group-tab-select"
          data-sidebar-tab-id={tab.id}
          title={[title, aiHoverLabel(tab), states[tab.id]?.url || tab.url].filter(Boolean).join('\n')}
          role="button"
          tabIndex={0}
          aria-current={selected?.id === tab.id ? 'page' : undefined}
          onClick={() => {
            closePreview();
            select(tab);
          }}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              closePreview();
              select(tab);
            }
          }}
        >
          <TabIcon tab={tab} activity={tabActivity(tab)} />
          <span>{sidebarLabel(title)}</span>
        </div>
        <KeepInGroupPicker
          title={title}
          groups={keepDestinations}
          onKeep={(group) => keepQuickTab(tab, group)}
        />
        <button
          type="button"
          className="sidebar-group-tab-close"
          aria-label={`Close ${title}`}
          title="Close"
          onClick={(event) => {
            event.stopPropagation();
            closePageTab(tab);
          }}
        >
          <X size={13} />
        </button>
      </div>
    );
  };
  const quickTabList = (visible: IApp[], filtering = false) => visible.length > 0 && (
    <div className="sidebar-group-tabs quick-tabs-list">
      {folderTabBranches(visible, nestedLinkTabs && !filtering).map(branch => (
        <FolderTabBranch key={branch.tab.id} branch={branch} renderTab={renderQuickTab}
          activeTabId={selected?.id} color={tabColor(branch.tab.id)}
          onCollapsedChange={setLinksCollapsed} />
      ))}
    </div>
  );
  const unreadTrigger = unreadTabs.length > 0 && (
    <button type="button" className="sidebar-app unread-trigger" title="Unread"
      aria-label={`Unread, ${unreadTabs.length}`}
      aria-pressed={groupView ? section === 'unread' : undefined}
      aria-expanded={groupView ? undefined : section === 'unread'}
      onClick={() => {
        if (!groupView && section === 'unread') chooseSection();
        else browseSection('unread');
      }}>
      <Inbox size={17} /><span>Unread</span>
      <span className="unread-count">{unreadTabs.length}</span>
      {!groupView && <ChevronDown size={14} aria-hidden />}
      <ShortcutHint action="show-unread" />
    </button>
  );
  const renderUnreadTabs = () => (
    <UnreadTabs inline={!groupView} tabs={unreadTabs} activity={tabActivity}
      title={tab => tab.customName || sidebarLabel(unreadLabels.get(tab.id) || states[tab.id]?.title || tab.name)}
      search={tab => searchableTabText(tab) + ' ' + (unreadLabels.get(tab.id) || '')} clear={markTabs}
      menu={tab => showTabContextMenu(tab.id, false, 'folder')}
      open={tab => {
        window.electron.browser.windowRequest({ action: 'reveal-tab', id: tab.id })
          .catch(error => setMoveMessage(String(error)));
      }} />
  );
  const renderQuickTabs = () => (
    <section className="quick-tabs" aria-label="Quick tabs" data-empty={!quickTabs.length || undefined}>
      {groupView ? (
        <GroupTabFilter kind="quick tabs" title="Quick tabs" items={quickTabs}
          searchableText={searchableTabText} reveal={!!revealRequest} onAdd={openQuickTab}
          actions={quickTabs.length > 0 && (
            <button type="button" className="chrome-icon-button" aria-label="Close all quick tabs"
              title="Close all quick tabs" onClick={closeAllQuickTabs}>
              <BrushCleaning size={14} />
            </button>
          )}>
          {quickTabList}
        </GroupTabFilter>
      ) : (
        <>
          <div className="quick-tabs-heading-row">
            <button
              type="button"
              className="quick-tabs-heading"
              aria-label="New quick tab"
              title="New quick tab · Closes when unused"
              onClick={openQuickTab}
            >
              <span>Quick tabs</span>
              <span className="quick-tabs-add-icon" aria-hidden="true">
                <Plus size={14} />
              </span>
            </button>
            {quickTabs.length > 0 && (
              <button
                type="button"
                className="quick-tabs-clear"
                aria-label="Close all quick tabs"
                title="Close all quick tabs"
                onClick={closeAllQuickTabs}
              >
                <BrushCleaning size={14} />
              </button>
            )}
          </div>
          {quickTabList(quickTabs)}
        </>
      )}
    </section>
  );
  const groupsShownBeside = new Set(
    appList.filter((tab) => shownBeside.has(tab.id)).map(groupKey)
  );
  const renderTerminalButton = (item: IApp, heading = false) => (
    <button
      type="button"
      className={heading ? "chrome-icon-button group-view-terminal" : "sidebar-app-terminal"}
      aria-label={`Open terminal for ${item.sessionName || item.name}`}
      title="Open group terminal"
      onFocus={closePreview}
      onClick={(event) => {
        event.stopPropagation();
        closePreview();
        if (!heading) select(item);
        setAIMounted(true);
        setAIPane('developer');
        setDeveloperRequest((previous) => previous + 1);
        setTerminalOpenRequest({ groupId: aiGroupId(item) });
      }}
    >
      <Terminal size={13} />
    </button>
  );
  const saveCollection = (keepOpen: boolean) => {
    if (folderName.trim()) {
      const createdId = editingFolder || crypto.randomUUID();
      SpaceManager.update(active.id, {
        folders: editingFolder
          ? active.folders.map(folder => folder.id === editingFolder
              ? { ...folder, ...collectionDraft(createdId) } : folder)
          : [...active.folders, collectionDraft(createdId)],
      });
      if (!editingFolder && scopeActive) changeScope({ ...resolvedScope.scope, collectionIds: [...resolvedScope.scope.collectionIds, createdId] });
      if (!keepOpen) {
        setFolderName('');
        setFolderDialog(false);
      }
    }
  };
  const renderGroup = (item: IApp, presentation: 'row' | 'tile' | 'tabs' = 'row') => {
    const tabsOnly = presentation === 'tabs';
    const tile = presentation === 'tile';
    const navigationRow = groupView && !item.favorite && !tabsOnly;
    const slot = !item.favorite && !tabsOnly ? groupKeys.byGroup.get(groupKey(item)) : undefined;
    const displayName = sidebarLabel(
      item.sessionName || (item.sessionId ? item.name : 'Saved group')
    );
    const folderView = !navigationRow && !tile && item.groupDisplay === 'folder';
    const expanded = tabsOnly || (!navigationRow && !compact && !tile && groupExpansion.isExpanded(item));
    const renaming =
      renameTarget?.id === item.id && renameTarget.axis === 'vertical';
    const Row = renaming ? 'div' : 'button';
    const locked = lockedGroup(item);
    const showTabList = folderView && !compact && !locked && (!item.favorite || expanded);
    const activeTab = navigationRow ? selectedGroup : item.favorite ? focusedTab : selected;
    const isActive = (!navigationRow || section === 'group') && !!activeTab && groupKey(activeTab) === groupKey(item);
    const protectedGroup = groupAccess.protected.includes(groupKey(item));
    const slug = item.sessionSlug || '';
    const tooltip = `${item.sessionName || item.name}${
      slug ? `\nAI alias: @${slug}` : ''
    }${locked ? '\nLocked group' : ''}`;
    const groupPreviewTabs = tabsForGroup(item);
    const singlePreviewTab = groupPreviewTabs.length === 1 ? groupPreviewTabs[0] : undefined;
    const hasPreview = !navigationRow &&
      (tabDisplayMode !== 'horizontal-only' || (compact && folderView)) &&
      !locked &&
      groupPreviewTabs.length > 0;
    const tabLabels = (tabsOnly || folderView) && expanded && !locked ? labelsFor(item, groupPreviewTabs) : undefined;
    const shownHere = !isActive && !locked && groupsShownBeside.has(groupKey(item));
    let ariaExpanded: boolean | undefined;
    if (folderView && !compact) ariaExpanded = expanded && !locked;
    else if (hasPreview)
      ariaExpanded =
        preview.target?.kind === 'session' && preview.target.id === item.id;
    const renderFolderTab = (branch: TabBranch, parentId?: string) => {
      const tab = branch.tab;
      return (
                    <div
                      key={tab.id}
                      className={`sidebar-group-tab ${
                        selected?.id === tab.id ? 'active' : ''
                      }`}
                      style={focusColorStyle(itemFocusColor(tab, 'tab'))}
                      data-focus-color={!!itemFocusColor(tab, 'tab') || undefined}
                      data-shown={shownBeside.has(tab.id) || undefined}
                      draggable={!renameTarget}
                      data-dragging={dragged?.axis === 'horizontal' && dragged.id === tab.id || undefined}
                      data-drop-target={dropTarget === tab.id || undefined}
                      data-nest-target={dropTarget === 'nest:' + tab.id || undefined}
                      onDragStart={(event) => {
                        event.stopPropagation();
                        closePreview();
                        startDrag(event, tab, 'horizontal');
                      }}
                      onDragEnd={endWindowDrag}
                      onDragOver={(event) => {
                        if (
                          dragged ||
                          event.dataTransfer.types.includes(WINDOW_DRAG_MIME)
                        ) {
                          event.preventDefault();
                          event.stopPropagation();
                          const source = dragged?.axis === 'horizontal' &&
                            groupPreviewTabs.find(candidate => candidate.id === dragged.id);
                          if (source && source.id !== tab.id && parentId !== source.id) {
                            const row = event.currentTarget;
                            const bounds = row.getBoundingClientRect();
                            const position = (event.clientY - bounds.top) / bounds.height;
                            const nest = nestedLinkTabs && !source.tabPinned && !parentId && position > .25 && position < .75;
                            const block = branch.children.length
                              ? row.closest<HTMLElement>('.folder-tab-branch') ?? row
                              : row;
                            if (nest || compareGroupTabs(source, tab)) reorderPreview.clear();
                            else reorderPreview.place(block, position > .5 ? 'after' : 'before');
                            setDropTarget(nest ? 'nest:' + tab.id : undefined);
                          } else setDropTarget(tab.id);
                        }
                      }}
                      onDrop={(event) => {
                        const bounds = event.currentTarget.getBoundingClientRect();
                        const middle = event.clientY > bounds.top + bounds.height * .25 && event.clientY < bounds.bottom - bounds.height * .25;
                        const slot = event.currentTarget.dataset.reorderSlot ??
                          (branch.children.length ? event.currentTarget.closest<HTMLElement>('.folder-tab-branch')?.dataset.reorderSlot : undefined);
                        const destination = parentId || (!slot && (branch.children.length || middle) ? tab.id : null);
                        if (destination === dragged?.id) { event.preventDefault(); event.stopPropagation(); finishDrag(); return; }
                        dropTab(event, tab, 'horizontal', nestedLinkTabs ? destination : undefined, slot);
                      }}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        showTabContextMenu(tab.id, false, 'folder');
                      }}
                      onKeyDown={(event) => {
                        if (
                          event.key === 'ContextMenu' ||
                          (event.shiftKey && event.key === 'F10')
                        ) {
                          event.preventDefault();
                          event.stopPropagation();
                          showTabContextMenu(tab.id, false, 'folder');
                        }
                      }}
                    >
                      <div
                        className="sidebar-group-tab-select"
                        data-sidebar-tab-id={tab.id}
                        data-tab-hover-id={hoverTabPreviews ? tab.id : undefined}
                        title={hoverTabPreviews ? undefined : tabTooltip(tab, tab.customName || states[tab.id]?.title || tab.name, aiHoverLabel(tab), states[tab.id]?.url || tab.url)}
                        role={
                          renameTarget?.id === tab.id &&
                          renameTarget.axis === 'folder'
                            ? undefined
                            : 'button'
                        }
                        tabIndex={expanded ? 0 : -1}
                        aria-current={
                          selected?.id === tab.id ? 'page' : undefined
                        }
                        onClick={(event) => {
                          if (
                            renameTarget?.id === tab.id &&
                            renameTarget.axis === 'folder'
                          )
                            return;
                          rapidRename.record(`folder-tab:${tab.id}`, event);
                          closePreview();
                          select(tab);
                        }}
                        onDoubleClick={(event) => {
                          if (rapidRename.consume(`folder-tab:${tab.id}`, event))
                            rename(tab, 'folder');
                        }}
                        onKeyDown={(event) => {
                          if (event.target !== event.currentTarget) return;
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            closePreview();
                            select(tab);
                          }
                        }}
                      >
                        <TabIcon tab={tab} activity={tabActivity(tab)} />
                        {renameTarget?.id === tab.id &&
                        renameTarget.axis === 'folder' ? (
                          <InlineTabName
                            name={tab.customName || tab.name}
                            save={(name) => saveName(tab, 'folder', name)}
                            cancel={() => setRenameTarget(undefined)}
                          />
                        ) : (
                          <span>
                            {tab.customName || sidebarLabel(tabLabels?.get(tab.id) || tab.name)}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="sidebar-group-tab-close"
                        tabIndex={expanded ? 0 : -1}
                        aria-label={branch.children.length ? `Close links from ${tab.customName || tab.name}` : `Close ${tab.customName || tab.name}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (branch.children.length) {
                            const dismissed = dismissTabLinks(AppManager.getAll(), tab.id);
                            AppManager.set(dismissed.tabs);
                            setClosedGroupUndo({ kind: 'tab', ids: dismissed.ids, selectedId: tab.id, name: tab.customName || tab.name });
                          } else closePageTab(tab);
                        }}
                      >
                        <X size={13} />
                      </button>
                    </div>
);
    };
    const tabList = (visible = groupPreviewTabs, filtering = false) => (
      <div
        id={`group-tabs-${item.id}`}
        className="sidebar-group-content"
        data-expanded={expanded || undefined}
        aria-hidden={!expanded}
        // eslint-disable-next-line react/jsx-props-no-spreading
        {...(!expanded ? { inert: true } : {})}
        aria-label={`Tabs in ${item.sessionName || item.name}`}
      >
        <div className={item.favorite ? 'sidebar-group-content-inner sidebar-apps' : 'sidebar-group-content-inner'}>
          <div className="sidebar-group-tabs"
            onDragOver={event => { if (dragged?.axis === 'horizontal') { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'move'; } }}
            onDrop={event => dropTab(event, item, 'horizontal', null)}
          >
            {folderTabBranches(visible, nestedLinkTabs && !filtering).map(branch => (
              <FolderTabBranch key={branch.tab.id} branch={branch} renderTab={renderFolderTab}
                activeTabId={selected?.id}
                color={tabColor(branch.tab.id)}
                onAddTab={id => {
                  const parent = AppManager.getBy('id', id);
                  if (!nestedLinkTabs || !parent || parent.archived || lockedGroup(parent)) return;
                  try {
                    const child = { ...newPageTab(parent, 'about:blank', crypto.randomUUID()), parentTabId: parent.id };
                    closePreview();
                    AppManager.add(child, parent.id);
                    pendingAddressFocus.current = child.id;
                    select(child);
                  } catch (error) { setMoveMessage(String(error)); }
                }}
                onCollapsedChange={setLinksCollapsed}
                onDragOver={event => { if (dragged?.axis === 'horizontal') { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'move'; } }}
                onDrop={event => dropTab(event, branch.tab, 'horizontal',
                  event.currentTarget.dataset.reorderSlot ? null : branch.tab.id)}
              />
            ))}
            {!filtering && <button
              type="button"
              className="new-tab-button sidebar-group-add-tab"
              aria-label={`Add tab in ${item.sessionName || item.name}`}
              title="Add tab in this group"
              tabIndex={expanded ? 0 : -1}
              onClick={(event) => {
                event.stopPropagation();
                openGroupTab(item);
              }}
            >
              <Plus size={16} aria-hidden="true" />
              <span>Add tab</span>
            </button>}
          </div>
        </div>
      </div>
    );
    if (tabsOnly && locked) return null;
    if (tabsOnly) return (
      <GroupTabFilter
        title={item.sessionName || item.name}
        actions={renderTerminalButton(item, true)}
        onAdd={() => openGroupTab(item)}
        items={groupPreviewTabs}
        reveal={!!revealRequest}
        searchableText={tab => searchableTabText(tab) + ' ' + (tabLabels?.get(tab.id) || '')}
      >
        {tabList}
      </GroupTabFilter>
    );
    return (
      <ContextMenu.Root key={item.id} menu={() => renderGroupMenu(item)} onOpenChange={setMenuOpen}>
        <div
          className="sidebar-group"
          data-dragging={dragged?.axis === 'vertical' && dragged.id === item.id || undefined}
          onDragOverCapture={event => {
            if (dragged?.axis !== 'vertical' || item.favorite) return;
            event.preventDefault();
            event.stopPropagation();
            const block = event.currentTarget;
            const header = block.querySelector('.sidebar-app-row')!.getBoundingClientRect();
            reorderPreview.place(block, event.clientY > header.top + header.height / 2 ? 'after' : 'before');
            setDropTarget(undefined);
          }}
          onDropCapture={event => {
            if (dragged?.axis !== 'vertical' || item.favorite) return;
            if (dragged.id === item.id) {
              event.preventDefault();
              event.stopPropagation();
              finishDrag();
              return;
            }
            dropTab(event, item);
          }}
          onPointerEnter={() => groupExpansion.interact(item, true)}
          onPointerLeave={event => { if (!event.currentTarget.contains(document.activeElement)) groupExpansion.interact(item, false); }}
          onFocusCapture={() => groupExpansion.interact(item, true)}
          onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget) && !event.currentTarget.matches(':hover')) groupExpansion.interact(item, false); }}
          data-favorite-key={item.favorite ? favoriteKey(item, 'group') : undefined}
          data-favorite-placement={item.favorite ? favoritePlacement(favoriteKey(item, 'group')) : undefined}
          data-folder-view={folderView || undefined}
          data-expanded={
            (folderView && expanded && !locked) || undefined
          }
        >
          <ContextMenu.Trigger>
            <div
              className={item.favorite ? 'favorite-row' : 'sidebar-app-row'}
              data-tab-motion={`sidebar-${item.id}`}
              onMouseEnter={(event) => {
                if (hasPreview && !(folderView && expanded) && !(hoverTabPreviews && singlePreviewTab) && !renaming && !dragged && !menuOpen && !quickAccessOpen)
                  preview.open({
                    kind: 'session',
                    id: item.id,
                    anchor: event.currentTarget,
                    interaction: 'hover',
                  });
              }}
              onMouseLeave={preview.leave}
            >
              <Row
                type="button"
                className={`sidebar-app ${isActive ? 'active' : ''}`}
                data-sidebar-group-id={groupKey(item)}
                data-tab-hover-id={hoverTabPreviews && !locked && !renaming ? singlePreviewTab?.id : undefined}
                style={{
                  ...(item.favorite && isActive && !locked ? websiteThemeStyle(spaceThemeColor) : undefined),
                  ...focusColorStyle(itemFocusColor(item)),
                }}
                data-background-color={!!itemFocusColor(item) || undefined}
                data-shown={shownHere || undefined}
                title={dragged ? undefined : singlePreviewTab && !locked && !hoverTabPreviews
                  ? [tooltip, aiHoverLabel(singlePreviewTab)].filter(Boolean).join('\n') : tooltip}
                aria-haspopup={hasPreview ? 'dialog' : undefined}
                aria-expanded={ariaExpanded}
                aria-controls={showTabList ? `group-tabs-${item.id}` : undefined}
                onKeyDown={(event) => {
                  if (item.favorite && event.altKey) return;
                  if (folderView && !compact && !locked && !renaming && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
                    event.preventDefault();
                    closePreview();
                    groupExpansion.setExpanded(item, event.key === 'ArrowRight');
                    return;
                  }
                  if (hasPreview && event.key === 'ArrowRight') {
                    event.preventDefault();
                    preview.open({
                      kind: 'session',
                      id: item.id,
                      anchor: event.currentTarget.parentElement!,
                      interaction: 'keyboard',
                    });
                  }
                }}
                aria-label={item.sessionName || item.name}
                aria-current={isActive ? 'page' : undefined}
                onClick={(event) => {
                  if (renaming) return;
                  rapidRename.record(`group:${item.id}`, event);
                  const popup = tabDisplayMode === 'click' && !item.favorite;
                  if (!navigationRow && !folderView && !popup) {
                    selectGroup(item);
                    return;
                  }
                  const anchor = event.currentTarget.parentElement!;
                  const browse = () => {
                    if (lockedGroup(item) || !anchor.isConnected || SpaceManager.activeId() !== active.id) return;
                    if (navigationRow) {
                      browseSection({ groupId: groupKey(item) });
                    } else if (folderView && !compact) {
                      closePreview();
                      groupExpansion.setExpanded(item, locked || !expanded);
                    } else if (preview.target?.kind === 'session' && preview.target.id === item.id &&
                      preview.target.interaction === 'click') {
                      preview.close();
                    } else {
                      preview.open({ kind: 'session', id: item.id, anchor, interaction: 'click' });
                    }
                  };
                  if (locked) {
                    groupAccessAction('unlock', item).then(browse).catch(error => setMoveMessage(String(error)));
                  } else browse();
                }}
                draggable={!renaming && !locked}
                onDragStart={(event) => {
                  preview.close();
                  startDrag(event, item, 'vertical');
                }}
                onDragEnd={endWindowDrag}
                onDragOver={(event) => {
                  if (
                    dragged ||
                    event.dataTransfer.types.includes(WINDOW_DRAG_MIME)
                  ) {
                    event.preventDefault();
                    event.stopPropagation();
                    setDropTarget(item.id);
                  }
                }}
                onDrop={(event) => dropTab(event, item)}
                data-drop-target={dropTarget === item.id || undefined}
                onDoubleClick={(event) => {
                  if (rapidRename.consume(`group:${item.id}`, event) && !locked)
                    rename(item);
                }}
              >
                <GroupIcon
                  item={item}
                  tabs={groupPreviewTabs}
                  activityFor={locked ? undefined : tabActivity}
                  sidebarStack={!item.favorite}
                  compact={compact || tile}
                  expanded={expanded}
                />
                {slot && !locked && <ShortcutHint action={groupSlotAction(slot)} />}
                {item.favorite && !locked && favoriteMarks.has(favoriteKey(item, 'group')) && (
                  <span className="favorite-marker" aria-hidden="true">{favoriteMarks.get(favoriteKey(item, 'group'))}</span>
                )}
                {!locked && aiAttentionGroup === groupKey(item) && (
                  <span className="sidebar-ai-attention" role="img" aria-label="AI needs you in this group" title="AI needs you here" />
                )}
                {protectedGroup && (
                  <LockKeyhole
                    size={12}
                    className="sidebar-group-lock"
                    aria-label={
                      locked
                        ? 'Group locked'
                        : 'Group unlocked for this session'
                    }
                  />
                )}
                <span className="sidebar-app-copy">
                  {renaming ? (
                    <InlineTabName
                      name={item.sessionName || item.name}
                      save={(name) => saveName(item, 'vertical', name)}
                      cancel={() => setRenameTarget(undefined)}
                    />
                  ) : folderView && !compact ? (
                    <SidebarFolderLabel
                      title={displayName}
                      expanded={expanded && !locked}
                      showChevron={!locked}
                      quiet={!item.sessionIconEmoji && !item.sessionIconImage}
                    />
                  ) : (
                    <strong>{displayName}</strong>
                  )}
                </span>
              </Row>
              {item.favorite && !renaming && !locked && <FavoriteRemoveButton
                title={displayName} onFocus={closePreview} onRemove={() => removeFavorite(item, 'group')} />}
              {!navigationRow && !item.favorite && !renaming && !locked && renderTerminalButton(item)}
              {!item.favorite && !renaming && !locked && (
                <button
                  type="button"
                  className="sidebar-app-add"
                  aria-label={`New tab in ${item.sessionName || item.name}`}
                  title="New tab in this group"
                  onClick={(event) => {
                    event.stopPropagation();
                    openGroupTab(item);
                  }}
                >
                  <Plus size={13} />
                </button>
              )}
              {!item.favorite && !renaming && !locked && (
                <button
                  type="button"
                  className="sidebar-app-close"
                  aria-label={`Close ${item.sessionName || item.name}`}
                  title={
                    closedGroups.has(aiGroupId(item))
                      ? 'Archive or delete group…'
                      : 'Unload group'
                  }
                  onClick={(event) => {
                    event.stopPropagation();
                    closeGroupButton(item).catch((error) =>
                      setMoveMessage(String(error))
                    );
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </ContextMenu.Trigger>
          {showTabList && tabList()}
        </div>
      </ContextMenu.Root>
    );
  };
  const renderApp = (item: IApp) => renderGroup(item);
  const renderFavorites = (items = favoriteItems, list = true) => (
    <nav
      className="favorites-grid"
      data-focus-hidden={scopeActive || undefined}
      aria-label="Favorites"
      aria-description="Use Alt and arrow keys to reorder a focused favorite."
      hidden={scopeActive || (favorites.length === 0 && favoriteTabs.length === 0)}
      data-drop-target={
        (!favoriteDrag.current && dropTarget === 'section-favorites') || undefined
      }
      onDragOverCapture={favoriteDropHandlers.onDragOver}
      onDropCapture={(event) => {
        if (dragged) favoriteDropHandlers.onDrop(event);
      }}
      onKeyDown={(event) => {
        if (!event.altKey || event.ctrlKey || event.metaKey || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        if ((event.target as Element).closest('.sidebar-group-content')) return;
        const row = (event.target as Element).closest<HTMLElement>('[data-favorite-key]');
        const items = orderedFavoriteItems(AppManager.getAll());
        const index = items.findIndex(item => item.key === row?.dataset.favoriteKey);
        if (index < 0 || lockedGroup(items[index].tab)) return;
        event.preventDefault(); event.stopPropagation();
        const after = event.key === 'ArrowDown' || event.key === 'ArrowRight';
        const target = items[index + (after ? 1 : -1)];
        if (target) AppManager.set(reorderFavorites(AppManager.getAll(), items[index].key, target.key, after));
      }}
    >
      {!scopeActive && items.map(({ tab, kind }) => kind === 'group' ? renderGroup(tab, list ? 'row' : 'tile') : (
        <FavoriteTab key={`tab:${tab.id}`} tab={tab} activity={tabActivity(tab)} aiLabel={aiHoverLabel(tab)}
          selected={focusedTab?.id === tab.id} locked={lockedGroup(tab)}
          shown={shownBeside.has(tab.id)}
          marker={favoriteMarks.get(favoriteKey(tab, 'tab'))}
          hoverPreview={hoverTabPreviews}
          placement={favoritePlacement(favoriteKey(tab, 'tab'))}
          dragging={!!dragged}
          isDragging={!!dragged && favoriteDrag.current === favoriteKey(tab, 'tab')}
          onDragStart={event => { event.stopPropagation(); closePreview(); startDrag(event, tab, 'horizontal'); }}
          onDragEnd={endWindowDrag}
          style={focusedTab?.id === tab.id ? websiteThemeStyle(spaceThemeColor) : undefined}
          onSelect={() => { closePreview(); select(tab, undefined, groupView); }}
          onRemove={() => removeFavorite(tab, 'tab')}
          onReveal={() => revealSearchTab(tab, true)}
          onContextMenu={() => showTabContextMenu(tab.id, false)} />
      ))}
    </nav>
  );
  const manageHooks = (item: IApp, url = states[item.id]?.url || item.url) =>
    browser.command({
      id: item.id,
      action: 'open-site-developer',
      url: new URL(url).origin,
    });
  const renderBrowserTools = () => (
    <>
      <MinimizedPages
        items={trayPages}
        flying={pageFlight?.direction === 'minimize' ? pageFlight.item.tab.id : undefined}
        onAction={minimizedPageAction}
        onError={(error) => setMoveMessage(String(error))}
      />
      {windowWorkspace.state()?.private && (
        <span
          className="private-browsing-badge"
          role="status"
          title="Private browsing — temporary browsing data and chats"
        >
          <LockKeyhole size={14} aria-hidden="true" />
          <span>Private</span>
        </span>
      )}
      <BrowserOptionsMenu
        pageAvailable={!!selected && !lockedGroup(selected)}
        onSelect={(option) => {
          if (option === 'tour') setFeatureTourOpen(true);
          else if (option === 'reset-hook-visuals') void browser.visualRequest({action:'reset'}).catch(error=>setMoveMessage(String(error)));
          else if (option === 'new-tab') setPaletteOpen(true);
          else if (option === 'new-window')
            window.electron.browser
              .windowRequest({ action: 'new-window' })
              .catch((error) => setMoveMessage(String(error)));
          else if (option === 'history') activateSidebarPage(HISTORY_PAGE);
          else if (option === 'downloads') activateSidebarPage(DOWNLOADS_PAGE);
          else if (option === 'find') setFindOpen(true);
          else if (option === 'print') command('print');
          else if (option === 'updates') {
            browser
              .preferences('open', { section: 'updates' })
              .catch((error) => setMoveMessage(String(error)));
            browser
              .appUpdates('check')
              .catch((error) => setMoveMessage(String(error)));
          } else if (option === 'site-settings') setSiteSettingsOpen(true);
          else if (option === 'extensions') {
            if (addressBarPlacement === 'sidebar') {
              setCompact(false);
              activateSidebarPage(active.id);
            }
            browser
              .preferences('update', { addressBarExtensionsExpanded: true })
              .catch(() => {});
            setAddressBarExtensionsExpanded(true);
            setExtensionPickerOpen(true);
          } else
            browser
              .preferences(
                'open',
                option === 'settings' ? undefined : { section: option }
              )
              .catch((error) => setMoveMessage(String(error)));
        }}
      />
      <ChromeIconButton
        icon={SquareStack}
        shortcutAction="panels-sidebar"
        className="ai-toolbar-toggle"
        label="Toggle sidebar panels"
        aria-expanded={visibleSidebarPages.includes('panels')}
        onClick={() => toggleSidebarPane('panels')}
      />
      <ChromeIconButton
        icon={Code2}
        shortcutAction="developer-sidebar"
        className="ai-toolbar-toggle"
        label="Toggle Developer sidebar"
        aria-expanded={visibleSidebarPages.includes('developer')}
        disabled={!selected || lockedGroup(selected)}
        onClick={() => {
          if (!selected || lockedGroup(selected)) return;
          toggleSidebarPane('developer');
        }}
      />
      <ChromeIconButton
        icon={Bell}
        shortcutAction="activity-sidebar"
        className="ai-toolbar-toggle"
        label={
          unreadActivity
            ? `Toggle Activity sidebar — ${unreadActivity} unread events`
            : 'Toggle Activity sidebar'
        }
        badgeCount={unreadActivity}
        aria-expanded={visibleSidebarPages.includes('activity')}
        onClick={() => toggleSidebarPane('activity')}
      />
      <ChromeIconButton
        icon={Mail}
        shortcutAction="email-sidebar"
        className="ai-toolbar-toggle"
        label="Toggle Email sidebar"
        aria-expanded={visibleSidebarPages.includes('email')}
        onClick={() => toggleSidebarPane('email')}
      />
      <ChromeIconButton
        icon={StickyNote}
        shortcutAction="notes-sidebar"
        className="ai-toolbar-toggle notes-toolbar-button"
        label={
          unreadNotes
            ? `Toggle Notes sidebar — ${unreadNotes} unread notes`
            : 'Toggle Notes sidebar'
        }
        badgeCount={unreadNotes}
        aria-expanded={visibleSidebarPages.includes('notes')}
        onClick={() => toggleSidebarPane('notes')}
      />
      <AIWorkingTabsBadge
        tabs={aiWorkingTabDetails}
        activeTabId={aiActivityTab}
        waitingForReply={aiNeedsReply}
        onSelect={focusAIWorkingTab}
        onStop={stopAIWorkingTab}
        onViewActivityLog={() => {
          setAIMounted(true);
          setAIPane('assistant');
          setMenuPaneRequest(previous => ({ pane: 'assistant', activityLog: true, token: (previous?.token || 0) + 1 }));
        }}
      ><ChromeIconButton
        icon={MessageCircle}
        shortcutAction="ai-sidebar"
        text={aiNeedsReply ? 'Reply needed' : 'Chat'}
        className="ai-toolbar-toggle chat-toolbar-button"
        label={
          aiNeedsReply ? 'Open Chat — AI needs your reply' : aiWorkingTabDetails.length
            ? `Toggle Chat sidebar — ${aiWorkingTabDetails.length} active AI`
            : 'Toggle Chat sidebar'
        }
        badgeCount={aiWorkingTabDetails.length}
        tooltip={!aiWorkingTabDetails.length && !aiNeedsReply}
        aria-expanded={visibleSidebarPages.includes('assistant')}
        onClick={() => toggleSidebarPane('assistant')}
      /></AIWorkingTabsBadge>
    </>
  );
  const navigateAddress = (value: string, target = selected) => {
    try {
        const url = resolveAddress(value);
        if (isDeviceLink(url) || parseTabReference(url)) {
          browser.command({ id: '', action: 'open-reference', url });
        } else if (new URL(url).protocol === 'kudium:') {
          window.electron.hookMarketplace
            .request({ action: 'open-install', url })
            .catch((error) => setMoveMessage(String(error)));
        } else if (target) browser.command({ id: target.id, action: 'navigate', url });
        else {
          const item: IApp = {
            id: crypto.randomUUID(),
            name: documentTitle(url),
            url,
            icon: '',
            spaceId: active.id,
          };
          AppManager.add(item);
          select(item);
        }
        setEditingAddress(false);
    } catch (error) { setMoveMessage(String(error)); }
  };
  const renderAddressBar = (pane: { item?: IApp; side?: PaneKey } = { item: selected }) => {
    const { item: target, side } = pane;
    const targetState = target && states[target.id];
    const locked = !!target && lockedGroup(target);
    const paneFocused = !side || split?.focused === side;
    const onPage = addressBarPlacement === 'page';
    const editing = editingAddress && paneFocused;
    const paneCommand: typeof command = (action, url) => {
      if (target) browser.command({ id: target.id, action, url });
    };
    const copyURL = () => {
      if (target) void browser.copyLinks([{ url: targetState?.url || target.url }])
        .catch(() => setMoveMessage('Could not copy page URL. Try again.'));
    };
    const copyReference = windowWorkspace.state()?.private ? undefined : () => {
      if (target) void browser.copyForAI(tabAIReference({ ...target, url: targetState?.url || target.url })).catch(error => setMoveMessage(String(error)));
    };
    const toggleExtensions = () => {
      const expanded = !addressBarExtensionsExpanded;
      setAddressBarExtensionsExpanded(expanded);
      closeExtensionPicker();
      browser
        .preferences('update', { addressBarExtensionsExpanded: expanded })
        .catch((error) => setMoveMessage(String(error)));
    };
    const changePlacement = (placement: 'sidebar' | 'header') => {
      browser
        .preferences('update', { addressBarPlacement: placement })
        .catch((error) => setMoveMessage(String(error)));
    };
    return (
    <AddressBar
      url={target && !lockedGroup(target) ? targetState?.url || target.url : undefined}
      pageTitle={target && !lockedGroup(target) ? target.customName || targetState?.title || target.name : undefined}
      fullUrl={addressBarFullUrl}
      suggestionTabs={windowWorkspace.state()?.private ? [] : appList.filter(tab => !lockedGroup(tab, groupAccess))}
      hiddenHistoryProfiles={new Set(appList.filter(tab => lockedGroup(tab, groupAccess)).map(loginProfileKey))}
      privateMode={!!windowWorkspace.state()?.private}
      onSuggestionTab={tab => { select(tab); setEditingAddress(false); }}
      onSuggestionNavigate={value => navigateAddress(value, target)}
      onEditValue={setAddress}
      onChat={text => { setAIPane('assistant'); setAIMounted(true); setAIPromptRequest(previous=>({text,token:(previous?.token||0)+1})); }}
      onNewGroup={value => { try { const destination=commandDestination(AppManager.getAll().filter(tab=>!lockedGroup(tab)), target, resolveAddress(value), true, active.id); if(destination.app){AppManager.add(destination.app);select(destination.app);}setEditingAddress(false); } catch(error){setMoveMessage(String(error));} }}
      onMoreActions={text=>{setPaletteQuery(text);setPaletteOpen(true);}}
      placement={addressBarPlacement}
      translation={targetState?.translation}
      onTranslationAction={(action, translationTarget) => { if (target) browser.command({id: target.id, action, translationTarget}); }}
      themeColor={target ? tabColor(target.id) : undefined}
      mediaControl={
        <PictureInPictureButton
          state={targetState?.pictureInPicture}
          disabled={!target || lockedGroup(target)}
          onToggle={() => paneCommand('toggle-picture-in-picture')}
        />
      }
      groupBadge={
        (compact || sidebarHidden) && target && paneFocused ? (
          <GroupPicker
            triggerClassName="address-group-badge"
            shortcutAction="switch-group"
            showTriggerIcon={false}
            label="Switch group"
            value={aiGroupId(target)}
            disabled={false}
            options={Array.from(
              new Map(
                appList
                  .filter((item) => !item.archived)
                  .map((item) => [
                    aiGroupId(item),
                    {
                      id: aiGroupId(item),
                      name: item.sessionName || item.name,
                      detail: spaces.find(
                        (space) => space.id === (item.spaceId || 'default')
                      )?.name,
                      group: item,
                    },
                  ])
              ).values()
            )}
            onChange={(id) => {
              if (id === aiGroupId(target)) return;
              const item = appList.find(
                (tab) => !tab.archived && aiGroupId(tab) === id
              );
              if (item) selectGroup(item);
            }}
          />
        ) : null
      }
      navigation={
        addressBarPlacement !== 'sidebar' ? (
          <>
            {onPage && side && target && !locked && (
              <span
                className="page-panel-grip"
                draggable
                title="Drag to move this page"
                aria-hidden="true"
                onDragStart={(event) => startDrag(event, target, 'horizontal')}
                onDragEnd={endWindowDrag}
              >
                <GripVertical size={14} />
              </span>
            )}
            <ChromeIconButton
              icon={ArrowLeft}
              shortcutAction="back"
              label="Back"
              disabled={!targetState?.canGoBack}
              onClick={() => paneCommand('back')}
            />
            <ChromeIconButton
              icon={ArrowRight}
              className="address-forward"
              shortcutAction="forward"
              label="Forward"
              disabled={!targetState?.canGoForward}
              onClick={() => paneCommand('forward')}
            />
            <ChromeIconButton
              icon={targetState?.loading ? X : RotateCw}
              shortcutAction={targetState?.loading ? undefined : 'reload'}
              label={targetState?.loading ? 'Stop loading' : 'Reload'}
              onContextMenu={(event) => { event.preventDefault(); if (target) paneCommand('reload-menu'); }}
              disabled={!target}
              onClick={() => paneCommand(targetState?.loading ? 'stop' : 'reload')}
            />
            <ChromeIconButton
              icon={ChevronDown}
              className="address-secondary"
              shortcutAction="reload-options"
              label="Reload options"
              aria-haspopup="menu"
              disabled={!target}
              onClick={() => paneCommand('reload-menu')}
            />
          </>
        ) : null
      }
      trailing={onPage ? (
        <PagePanelControls
          available={!!target && !locked}
          canGoForward={!!targetState?.canGoForward}
          canCopyReference={!!copyReference}
          canManageHooks={/^https?:\/\//i.test(targetState?.url || target?.url || '')}
          extensionsExpanded={addressBarExtensionsExpanded}
          canSplit={!split || split.panes.length < pageCapacity}
          split={side && target && split ? {
            canMoveLeft: split.panes[0].key !== side,
            canMoveRight: split.panes.at(-1)?.key !== side,
            onMove: (place) => openBeside(target, place),
            onMinimize: () => minimizeSide(side),
            onClose: () => closePageTab(target),
          } : undefined}
          onError={(error) => setMoveMessage(String(error))}
          onAction={(action) => {
            if (action === 'split-new-tab') { if (target) openPanelTab(target, 'right'); return; }
            if (action === 'forward' || action === 'reload-ignore-cache') paneCommand(action);
            else if (action === 'copy-url') copyURL();
            else if (action === 'copy-reference') copyReference?.();
            else if (action === 'site-settings') setSiteSettingsOpen(true);
            else if (action === 'hooks') { if (target) manageHooks(target); }
            else if (action === 'extensions') toggleExtensions();
            else changePlacement(action === 'placement-sidebar' ? 'sidebar' : 'header');
          }}
        />
      ) : null}
      insecure={
        !!targetState?.siteSettings &&
        (targetState.siteSettings.origin.startsWith('http:') ||
          !!targetState.siteSettings.certificateError)
      }
      developer={targetState?.siteSettings?.developer}
      tools={addressBarPlacement === 'header' ? renderBrowserTools() : null}
      toolsDisabled={!target || lockedGroup(target)}
      expanded={addressBarExtensionsExpanded && paneFocused}
      onToggleExtensions={toggleExtensions}
      onCopy={copyURL}
      onCopyReference={copyReference}
      onSiteSettings={() => setSiteSettingsOpen(true)}
      onSubmit={(event) => {
        event.preventDefault();
        navigateAddress(address, target);
      }}
      inputProps={{
        // Editing retains the native input; the shared bar styles the resting address.
        value: editing
          ? address
          : (() => {
              if (target && lockedGroup(target)) return 'Locked group';
              const url = targetState?.url || target?.url || '';
              if (addressBarFullUrl) return url;
              try {
                return new URL(url).hostname.replace(/^www\./, '');
              } catch {
                return '';
              }
            })(),
        readOnly: !!target && lockedGroup(target),
        onFocus: (event) => {
          if (target && lockedGroup(target)) return;
          addressEditingTab.current = target?.id;
          const value = targetState?.url || target?.url || '';
          setAddress(value === 'about:blank' ? '' : value);
          setEditingAddress(true);
          const input = event.currentTarget;
          requestAnimationFrame(() => input.select());
        },
        onChange: (event) => setAddress(event.target.value),
        onBlur: () => {
          addressEditingTab.current = undefined;
          setEditingAddress(false);
          setAddress(targetState?.url || target?.url || '');
        },
        onKeyDown: (event) => {
          if (event.key === 'Escape') event.currentTarget.blur();
        },
      }}
      extensions={!paneFocused ? null :
        <ExtensionToolbar
          onExtensionMenu={(extensionId) => browser.command({id: target?.id || '', action: 'extensions', extensionId})}
          context={targetState?.extensionContext}
          order={extensionToolbarOrder}
          showPinned={showExtensionIcons}
          open={extensionPickerOpen}
          onOpenChange={setExtensionPickerOpen}
          onClose={closeExtensionPicker}
          onManage={() => {
            closeExtensionPicker();
            browser.command({ id: target?.id || '', action: 'extensions' });
          }}
          onStore={() => {
            closeExtensionPicker();
            browser
              .preferenceAction(
                'store',
                target ? loginProfileKey(target) : undefined
              )
              .catch(() => {});
          }}
        />
      }
    />
    );
  };
  useEffect(() => {
    const focus = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      const item = AppManager.getAll().find(
        (tab) => tab.id === id && !tab.archived
      );
      if (item) select(item);
    };
    const openDeveloper = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      const item = AppManager.getAll().find(
        (tab) => tab.id === id && !tab.archived
      );
      if (!item || lockedGroup(item)) return;
      select(item);
      setAIMounted(true);
      setAIPane('developer');
      setDeveloperRequest((previous) => previous + 1);
    };
    window.addEventListener('kudiumbrowser-ai-focus-tab', focus);
    window.addEventListener(
      'kudiumbrowser-open-group-developer',
      openDeveloper
    );
    return () => {
      window.removeEventListener('kudiumbrowser-ai-focus-tab', focus);
      window.removeEventListener(
        'kudiumbrowser-open-group-developer',
        openDeveloper
      );
    };
  });
  const pageAreaWidth = Math.max(0, bodyWidth
    - (leftDockPages.length ? leftPanelsWidth + PANEL_GAP : 0)
    - (rightDockPages.length ? rightPanelsWidth + PANEL_GAP : 0));
  /** Move frames, dividers and native pages together without a window render. */
  const showPageWeights = (weights: number[]) => {
    const element = viewport.current;
    if (!element) return;
    element.querySelectorAll<HTMLElement>(':scope > .page-panel').forEach((frame, index) => {
      Object.assign(frame.style, pageFrameStyle(index, weights));
    });
    element.querySelectorAll<HTMLElement>(':scope > .page-resize-handle').forEach((divider, index) => {
      divider.style.left = pageDividerLeft(index, weights);
    });
    syncPageWeights.current(weights);
  };
  const renderTabMenu = (
    item: IApp,
    side?: PaneKey,
    fromDeveloper = false,
    renameAxis: 'horizontal' | 'folder' = 'horizontal'
  ) => {
    const parents = !nestedLinkTabs || item.tabPinned ? [] : folderTabBranches(tabsForGroup(item).filter(tab => !lockedGroup(tab)))
      .filter(branch => branch.tab.id !== item.id);
    const moveParent = (parentId: string | null) => {
      try { AppManager.set(setTabParent(AppManager.getAll(), item.id, parentId)); }
      catch (error) { setMoveMessage(String(error)); }
    };
    const destinationMenu = (copy: boolean) => (
      <ContextMenu.Item onSelect={() => openTabGroupPicker(item, copy)}>
        {copy ? nativeMenuLabels.copyTabToGroup : nativeMenuLabels.moveTabToGroup}
      </ContextMenu.Item>
    );
    return (
    <ContextMenu.Content>
      {fromDeveloper && (
        <>
          <ContextMenu.Item onSelect={() => select(item)}>
            Open tab
          </ContextMenu.Item>
          <ContextMenu.Separator />
        </>
      )}
      <ContextMenu.Item onSelect={() => addToAI({ kind: 'tab', id: item.id })}>Add to chat</ContextMenu.Item>
      <ContextMenu.Item onSelect={() => markTabs([item.id], unreadMarks.has(item.id) ? 0 : -Date.now())}>
        {unreadMarks.has(item.id) ? 'Mark as read' : 'Mark as unread'}
      </ContextMenu.Item>
      <ContextMenu.Item onSelect={() => {
        const current = AppManager.getAll();
        const tab = current.find(entry => entry.id === item.id && !entry.archived);
        if (!tab || lockedGroup(tab)) return;
        try { AppManager.set(setTabFavorite(current, tab.id, !tab.tabFavorite)); }
        catch (error) { setMoveMessage(String(error)); }
      }}>
        {item.tabFavorite ? 'Remove tab from Favorites' : 'Add tab to Favorites'}
      </ContextMenu.Item>
      <ContextMenu.Item disabled={!!windowWorkspace.state()?.private} onSelect={() => { void browser.copyForAI(tabAIReference({ ...item, url: states[item.id]?.url || item.url })).catch(error => setMoveMessage(String(error))); }}>Copy for AI</ContextMenu.Item>
      <ContextMenu.Item
        disabled={!/^https?:\/\//i.test(item.url)}
        onSelect={() => manageHooks(item, item.url)}
      >
        Manage hooks…
      </ContextMenu.Item>
      <ContextMenu.Item
        onSelect={() =>
          AppManager.update('id', item.id, {
            ...item,
            tabPinned: !item.tabPinned,
            tabDefaultURL: item.tabPinned
              ? item.tabDefaultURL
              : validTabDefaultURL(states[item.id]?.url || item.url) ||
                item.tabDefaultURL,
          })
        }
      >
        {item.tabPinned ? 'Unpin' : 'Pin'}
      </ContextMenu.Item>
      <ContextMenu.Item
        disabled={
          !validTabDefaultURL(states[item.id]?.url || item.url) ||
          item.tabDefaultURL === (states[item.id]?.url || item.url)
        }
        onSelect={() =>
          AppManager.update('id', item.id, {
            ...item,
            tabDefaultURL: validTabDefaultURL(states[item.id]?.url || item.url),
          })
        }
      >
        Set current URL as default
      </ContextMenu.Item>
      <ContextMenu.Separator />
      {nestedLinkTabs && !!tabParentId(item) && <ContextMenu.Item onSelect={() => moveParent(null)}>Move to main list</ContextMenu.Item>}
      {nestedLinkTabs && !!parents.length && <ContextMenu.Sub>
        <ContextMenu.SubTrigger>Nest under</ContextMenu.SubTrigger>
        <ContextMenu.SubContent>
          {parents.map(branch => <ContextMenu.Item key={branch.tab.id} disabled={tabParentId(item) === branch.tab.id} onSelect={() => moveParent(branch.tab.id)}>{branch.tab.customName || branch.tab.name}</ContextMenu.Item>)}
        </ContextMenu.SubContent>
      </ContextMenu.Sub>}
      {destinationMenu(false)}
      {destinationMenu(true)}
      <ContextMenu.Item
        onSelect={() => {
          transferTab(item).catch((error) => setMoveMessage(String(error)));
        }}
      >
        {nativeMenuLabels.moveTabToANewGroup}
      </ContextMenu.Item>
      <ContextMenu.Label>
        Uses a separate login session
      </ContextMenu.Label>
      <ContextMenu.Item
        onSelect={() =>
          window.electron.browser
            .windowRequest({ action: 'open-tab', id: item.id })
            .catch((error) => setMoveMessage(String(error)))
        }
      >
        Open in New Window
      </ContextMenu.Item>
      <ContextMenu.Item
        onSelect={() => {
          rename(item, renameAxis);
        }}
      >
        {nativeMenuLabels.renameTab}
      </ContextMenu.Item>
      <ContextMenu.Item
        onSelect={() => {
          AppManager.update('id', item.id, {
            ...item,
            customName: undefined,
          });
          select(item, side);
          browser.command({
            id: item.id,
            action: 'reload',
          });
        }}
      >
        {nativeMenuLabels.useWebsiteTitle}
      </ContextMenu.Item>
      <ContextMenu.Item onSelect={() => openBeside(item, 'left')}>
        {nativeMenuLabels.openOnLeft}
      </ContextMenu.Item>
      <ContextMenu.Item onSelect={() => openBeside(item, 'right')}>
        {nativeMenuLabels.openOnRight}
      </ContextMenu.Item>
      <ContextMenu.Item onSelect={() => duplicate(item, true)}>
        {nativeMenuLabels.duplicateTab}
      </ContextMenu.Item>
      <ContextMenu.Item onSelect={() => duplicate(item, false)}>
        {nativeMenuLabels.duplicateInNewGroup}
      </ContextMenu.Item>
      <ContextMenu.Item color="red" onSelect={() => closePageTab(item)}>
        {nativeMenuLabels.closeTab}
      </ContextMenu.Item>
    </ContextMenu.Content>
    );
  };
  const openTabGroupPicker = (item: IApp, copy: boolean) => {
    const point = lastMenuPoint.current;
    const row = document.querySelector(`[data-sidebar-tab-id="${CSS.escape(item.id)}"]`)
      || (document.activeElement !== document.body ? document.activeElement : null);
    const box = row?.getBoundingClientRect();
    const anchor = point && Date.now() - point.at < 60_000
      ? point
      : box
        ? { x: box.left + 12, y: box.bottom }
        : { x: window.innerWidth / 2, y: 80 };
    setTabGroupPicker({ tab: item, copy, x: anchor.x, y: anchor.y });
  };
  const tabGroupDestinations = (item: IApp) => () => {
    const seen = new Set<string>([groupKey(item)]);
    return AppManager.getAll().filter((candidate) => {
      const key = groupKey(candidate);
      if (candidate.archived || lockedGroup(candidate) || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  const showTabContextMenu = (
    id: string,
    fromDeveloper = true,
    renameAxis: 'horizontal' | 'folder' = 'horizontal'
  ) => {
    const item = AppManager.getAll().find(
      (tab) => tab.id === id && !tab.archived
    );
    if (!item || lockedGroup(item)) return;
    showNativeContextMenu(
      renderTabMenu(item, undefined, fromDeveloper, renameAxis),
      () => {
        const current = AppManager.getAll().find(
          (tab) => tab.id === id && !tab.archived
        );
        return !!current && !lockedGroup(current);
      }
    ).catch((error) => setMoveMessage(String(error)));
  };
  const showGroupContextMenu = (id: string) => {
    const item = AppManager.getAll().find(
      (tab) => aiGroupId(tab) === id && !tab.archived
    );
    if (!item) return;
    const wasLocked = lockedGroup(item);
    showNativeContextMenu(renderGroupMenu(item), () => {
      const current = AppManager.getAll().find(
        (tab) => aiGroupId(tab) === id && !tab.archived
      );
      return !!current && lockedGroup(current) === wasLocked;
    }).catch((error) => setMoveMessage(String(error)));
  };
  const openPreviewPane = (pane: 'notes' | 'developer') => {
    if (preview.target?.kind !== 'session') return;
    const item = AppManager.getAll().find(
      (tab) => tab.id === preview.target?.id && !tab.archived
    );
    if (!item || lockedGroup(item)) return;
    selectGroup(item);
    setAIMounted(true);
    setAIPane(pane);
    setMenuPaneRequest((previous) => ({
      pane,
      ...(pane === 'notes' ? { notesScope: personalDataScope(item) } : {}),
      token: (previous?.token || 0) + 1,
    }));
    closePreview();
  };
  // Pages of one group share a strip, which acts on the page being worked in.
  const tabStripPanes = (() => {
    const groups = new Map<string, { key: PaneKey; item: IApp }>();
    split?.panes.forEach(({ key, id }) => {
      const item = appList.find((entry) => entry.id === id && !entry.archived);
      if (!item) return;
      const group = groupKey(item);
      if (!groups.has(group) || key === split.focused) groups.set(group, { key, item });
    });
    return [...groups.values()];
  })();
  const renderTabStrip = (paneSelected: IApp, side?: PaneKey) => {
    if (lockedGroup(paneSelected)) return null;
    const paneTabs = tabsForGroup(paneSelected);
    const shownTabs = new Set(split ? splitIds(split) : [paneSelected.id]);
    const stripFocused = split?.focused === side;
    const strips = new Set(splitIds(split).map((id) => appList.find((tab) => tab.id === id)).map((tab) => tab && groupKey(tab))).size;
    // A page already on screen is focused; any other opens in this strip's panel.
    const pick = (item: IApp) => select(item, shownTabs.has(item.id) ? undefined : side);
    const labels = labelsFor(paneSelected, paneTabs);
    return (
      <div
        className={`session-tab-strip ${
          side
            ? `pane-tab-strip ${stripFocused ? 'focused' : ''}`
            : ''
        }`}
        data-tab-previews={horizontalTabPreviews || undefined}
        data-pane={side && split ? split.panes.findIndex((pane) => pane.key === side) : undefined}
        onContextMenu={(event) => {
          if ((event.target as HTMLElement).closest('.horizontal-tab')) return;
          event.preventDefault();
          event.stopPropagation();
          const archivedTabs = AppManager.getAll().filter(
            (item) =>
              item.archived &&
              groupKey(item) === groupKey(paneSelected) &&
              (item.spaceId || 'default') ===
                (paneSelected.spaceId || 'default') &&
              !lockedGroup(item)
          );
          const closedTab =
            (closedGroupUndo?.kind === 'tab' &&
              archivedTabs.find(
                (item) => item.id === closedGroupUndo.selectedId
              )) ||
            archivedTabs[archivedTabs.length - 1];
          browser
            .nativeMenu([
              { id: 'new', label: 'New Tab in This Group…' },
              {
                id: 'undo-close',
                label: 'Undo Closed Tab',
                enabled: !!closedTab,
              },
              { id: 'reload', label: 'Reload Tab' },
              { id: 'duplicate', label: nativeMenuLabels.duplicateTab },
              { type: 'separator' },
              {
                id: 'close-others',
                label: 'Close Other Tabs',
                enabled: paneTabs.length > 1,
              },
              { id: 'close', label: nativeMenuLabels.closeTab },
            ])
            .then((choice) => {
              if (choice === 'new') {
                openGroupTab(paneSelected, side);
              }
              if (choice === 'undo-close' && closedTab) {
                const current = AppManager.getBy('id', closedTab.id);
                if (current?.archived && !lockedGroup(current)) {
                  select(AppManager.restore(current), side);
                  if (closedGroupUndo?.selectedId === current.id)
                    setClosedGroupUndo(undefined);
                }
              }
              if (choice === 'reload')
                browser.command({ id: paneSelected.id, action: 'reload' });
              if (choice === 'duplicate') duplicate(paneSelected, true);
              if (choice === 'close') closePageTab(paneSelected);
              if (choice === 'close-others') {
                const ids = new Set(
                  paneTabs
                    .filter((item) => item.id !== paneSelected.id)
                    .map((item) => item.id)
                );
                AppManager.set(
                  AppManager.getAll().map((item) =>
                    ids.has(item.id) ? { ...item, archived: true } : item
                  )
                );
              }
              return null;
            })
            .catch((error) => setMoveMessage(String(error)));
        }}
        onPointerDown={() => {
          if (side && !stripFocused) select(paneSelected, side);
        }}
        style={
          side
            ? websiteThemeStyle(tabColor(paneSelected.id))
            : undefined
        }
        data-website-color={
          (side && !!websiteThemeStyle(tabColor(paneSelected.id))) ||
          undefined
        }
        onDragOverCapture={(event) => {
          if (Array.from(event.dataTransfer.types).includes('Files')) {
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = 'copy';
          }
        }}
        onDropCapture={(event) => {
          const files = Array.from(event.dataTransfer.files);
          if (!files.length) return;
          event.preventDefault();
          event.stopPropagation();
          dropLocalFiles(files).catch(reason => setMoveMessage(String(reason)));
        }}
        aria-label={strips > 1 ? `Tabs in ${paneSelected.sessionName || paneSelected.name}` : 'Tabs in current group'}
      >
        <PageLoading
          loading={!!states[paneSelected.id]?.loading}
          title={
            paneSelected.customName ||
            states[paneSelected.id]?.title ||
            paneSelected.name
          }
        />
        <HorizontalTabList
          key={groupKey(paneSelected)}
          mode={tabOverflowMode}
          tabs={paneTabs.map((item) => ({
            id: item.id,
            title: labels.get(item.id) || item.name,
            activity: tabActivity(item),
            aiLabel: aiHoverLabel(item),
            icon: item.icon,
            customIconEmoji: item.customIconEmoji,
            customIconImage: item.customIconImage,
          }))}
          onSelect={(id) => {
            const item = paneTabs.find((tab) => tab.id === id);
            if (item) pick(item);
          }}
          className="horizontal-tabs"
          role="tablist"
          tabIndex={-1}
          aria-label="Group pages"
          onKeyDown={(event) => {
            if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
            event.preventDefault();
            const index = paneTabs.findIndex(
              (tab) => tab.id === paneSelected.id
            );
            const next =
              paneTabs[
                (index +
                  (event.key === 'ArrowRight' ? 1 : paneTabs.length - 1)) %
                  paneTabs.length
              ];
            if (next) {
              pick(next);
              document
                .getElementById(`page-tab-${next.id}`)
                ?.focus({ preventScroll: true });
            }
          }}
        >
          {paneTabs.map((item) => {
            const renaming =
              renameTarget?.id === item.id &&
              renameTarget.axis === 'horizontal';
            const tabState = states[item.id];
            const activity = tabActivity(item);
            let mediaTitle = 'Playing media · Mute site';
            let MediaIcon = Play;
            if (tabState?.audible) {
              mediaTitle = 'Playing audio · Mute site';
              MediaIcon = Volume2;
            }
            if (tabState?.muted) {
              mediaTitle = 'Site muted';
              MediaIcon = VolumeX;
            }
            const TabLabel = renaming ? 'div' : 'button';
            return (
              <ContextMenu.Root key={item.id} menu={() => renderTabMenu(item, side)} onOpenChange={setMenuOpen}>
                <ContextMenu.Trigger>
                  <div
                    className={`horizontal-tab ${
                      paneSelected.id === item.id ? 'active' : ''
                    } ${item.tabPinned && !renaming ? 'icon-only' : ''}`}
                    key={item.id}
                    style={{
                      ...websiteThemeStyle(tabColor(item.id)),
                      ...focusColorStyle(itemFocusColor(item, 'tab')),
                    }}
                    data-focus-color={!!itemFocusColor(item, 'tab') || undefined}
                    data-website-color={
                      !!websiteThemeStyle(tabColor(item.id)) || undefined
                    }
                    data-shown={(split && shownTabs.has(item.id)) || undefined}
                    data-tab-motion={`horizontal-${item.id}`}
                    data-dragging={dragged?.axis === 'horizontal' && dragged.id === item.id || undefined}
                    draggable={!renaming}
                    onDragStart={(event) =>
                      startDrag(event, item, 'horizontal')
                    }
                    onDragEnd={endWindowDrag}
                    onDragOver={(event) => {
                      if (
                        dragged ||
                        event.dataTransfer.types.includes(WINDOW_DRAG_MIME)
                      ) {
                        event.preventDefault();
                        event.stopPropagation();
                        const source = dragged?.axis === 'horizontal' &&
                          paneTabs.find(tab => tab.id === dragged.id);
                        if (source && source.id !== item.id && !compareGroupTabs(source, item)) {
                          const bounds = event.currentTarget.getBoundingClientRect();
                          const right = event.clientX > bounds.left + bounds.width / 2;
                          reorderPreview.place(event.currentTarget, right ? 'right' : 'left');
                        }
                        setDropTarget(source ? undefined : item.id);
                      }
                    }}
                    onDrop={(event) => dropTab(event, item, 'horizontal')}
                    data-drop-target={dropTarget === item.id || undefined}
                  >
                    <TabLabel
                      type="button"
                      role="tab"
                      id={`page-tab-${item.id}`}
                      aria-controls={
                        side ? `browser-content-${split?.panes.find((pane) => pane.id === item.id)?.key || side}` : 'browser-content'
                      }
                      tabIndex={paneSelected.id === item.id ? 0 : -1}
                      aria-selected={paneSelected.id === item.id}
                      aria-label={
                        item.customName || tabPageTitle(states[item.id]?.title, item.name)
                      }
                      aria-describedby={activityDescription(activity)}
                      data-tab-hover-id={hoverTabPreviews && !renaming ? item.id : undefined}
                      title={hoverTabPreviews ? undefined :
                        tabTooltip(
                          item,
                          item.customName || tabPageTitle(states[item.id]?.title, item.name),
                          aiHoverLabel(item),
                          states[item.id]?.discarded ? 'Sleeping tab, reloads when selected' : undefined,
                        )
                      }
                      className="horizontal-tab-select"
                      onClick={(event) => {
                        if (!renaming) {
                          rapidRename.record(`horizontal:${item.id}`, event);
                          pick(item);
                        }
                      }}
                      onDoubleClick={(event) => {
                        if (rapidRename.consume(`horizontal:${item.id}`, event))
                          rename(item, 'horizontal');
                      }}
                    >
                      {horizontalTabPreviews && <TabThumbnail tab={item} url={tabState?.url || item.url} thumbnail={tabThumbnails[item.id]} />}
                      <TabIcon tab={item} activity={activity} />
                      {renaming ? (
                        <InlineTabName
                          name={
                            item.customName ||
                            states[item.id]?.title ||
                            item.name
                          }
                          save={(name) => saveName(item, 'horizontal', name)}
                          cancel={() => setRenameTarget(undefined)}
                        />
                      ) : (
                        <span className="horizontal-tab-title">
                          {labels.get(item.id)}
                        </span>
                      )}
                    </TabLabel>
                    {(states[item.id]?.muted ||
                      states[item.id]?.audible ||
                      states[item.id]?.mediaPlaying) && (
                      <button
                        type="button"
                        className="tab-media-button"
                        aria-label={
                          states[item.id]?.muted ? 'Unmute site' : 'Mute site'
                        }
                        title={mediaTitle}
                        onClick={() =>
                          browser.command({
                            id: item.id,
                            action: 'toggle-mute',
                          })
                        }
                      >
                        <MediaIcon size={14} />
                      </button>
                    )}

                    <button
                      type="button"
                      aria-label={`Close ${item.name}`}
                      className="horizontal-tab-close"
                      onClick={() => closePageTab(item)}
                    >
                      <X size={13} />
                    </button>
                  </div>
                </ContextMenu.Trigger>
              </ContextMenu.Root>
            );
          })}
        </HorizontalTabList>
        {side && addressBarPlacement !== 'page' && (
          <ChromeIconButton
            icon={X}
            label="Remove page from split"
            onClick={() => closeSide(side)}
          />
        )}
        <ChromeIconButton
          icon={Plus}
          className="horizontal-tab-add"
          label="New tab in current group"
          onClick={() => {
            openGroupTab(paneSelected, side);
          }}
        />
      </div>
    );
  };
  // The window-button row is free unless the address bar keeps its buttons there.
  const titleLine = addressBarPlacement !== 'sidebar' && !compact;
  // Stable handlers keep unchanged result rows from rendering on every keystroke.
  const tabResultActions = useRef({ reveal: revealSearchTab, open: select, menu: showTabContextMenu });
  tabResultActions.current = { reveal: revealSearchTab, open: tab => { closePreview(); select(tab); }, menu: showTabContextMenu };
  const tabResultHandlers = useMemo(() => ({
    onReveal: (tab: IApp) => tabResultActions.current.reveal(tab),
    onSelect: (tab: IApp) => tabResultActions.current.open(tab),
    onContextMenu: (tab: IApp) => { tabResultActions.current.menu(tab.id, false, 'folder'); },
  }), []);
  const spaceSearchModes = searchingGroups && !groupSearchGroupId && !compact && (
    <SpaceSearchModes
      mode={spaceSearchMode}
      onChange={mode => { setSpaceSearchMode(mode); saveSpaceSearchMode(mode); }}
      count={listingSpaceTabs ? spaceTabResults.length : filteredGroups.length}
      filtering={filteringGroups}
      covered={spaceSearchSuggestionsOpen}
    />
  );
  const spaceHeading = (
    <SpaceHeading
      groupDropActive={!!dragged}
      data-empty-favorite-drop={dragged?.axis === 'horizontal' && !scopeActive && favorites.length === 0 && favoriteTabs.length === 0 || undefined}
      search={
        <SpaceGroupSearch
          key={active.id}
          name={active.name}
          value={groupSearchValue}
          focusRequest={spaceSearchFocusRequest}
          groups={searchSuggestionGroups}
          tabs={scopedSearchTabs}
          groupId={groupSearchGroupId}
          onGroupChange={groupId=>setGroupSearch(previous=>({...previous,spaceId:active.id,groupId}))}
          onSuggestionsOpenChange={setSpaceSearchSuggestionsOpen}
          onFocus={()=>setScopePickerOpen(false)}
          listing={listingSpaceTabs}
          onEnterList={()=>scopeList.current?.querySelector<HTMLElement>('.space-search-result')?.focus()}
          onOpenFirst={()=>{if(spaceTabResults[0]){closePreview();select(spaceTabResults[0]);}}}
          onSelectTab={tab=>{
            const current=AppManager.getBy('id',tab.id);
            if(!current || current.archived || (current.spaceId || 'default')!==active.id || lockedGroup(current) || (scopeActive && !resolvedScope.included.has(groupKey(current)))) return;
            closePreview();select(current);
          }}
          onChange={(value) => {
            closePreview();
            setGroupSearch(previous=>({spaceId:active.id,value,groupId:value!==null && previous.spaceId===active.id ? previous.groupId : undefined}));
          }}
        />
      }
      data-favorite-drop={
        dropTarget === 'section-favorites' || undefined
      }
      onDragOver={(event) => {
        if (dragged)
          sectionDropProps('favorites').onDragOver(event);
      }}
      onDrop={(event) => {
        if (dragged)
          sectionDropProps('favorites').onDrop(event);
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        showSpaceMenu().catch((error) =>
          setMoveMessage(String(error))
        );
      }}
    >
      <SpaceTitleButton
        name={active.name}
        focusLabel={scopeActive ? scopeSummary : undefined}
        onOpen={() => {
          showSpaceMenu().catch((error) => setMoveMessage(String(error)));
        }}
      />
      <SpaceScopePicker
        key={`scope:${active.id}`}
        open={scopePickerOpen}
        onOpenChange={setScopePickerOpen}
        groups={tabGroups}
        collections={active.folders}
        scope={resolvedScope.scope}
        onChange={changeScope}
        onCreate={() => {
          closePreview();
          openNewGroup(active.id);
        }}
      />
    </SpaceHeading>
  );
  const sidebarToggle = (
    <ContextMenu.Root menu={() => (
      <ContextMenu.Content>
        <ContextMenu.Item
          disabled={!sidebarHidden && !compact}
          onSelect={() => setCompact(false)}
        >
          Expanded sidebar
        </ContextMenu.Item>
        <ContextMenu.Item
          disabled={!sidebarHidden && compact}
          onSelect={() => setCompact(true)}
        >
          Compact sidebar
        </ContextMenu.Item>
        <ContextMenu.Item
          disabled={sidebarHidden}
          onSelect={() => setSidebarHidden(true)}
        >
          Hidden sidebar
        </ContextMenu.Item>
      </ContextMenu.Content>
    )}>
      <ContextMenu.Trigger>
        <ChromeIconButton
          className="sidebar-header-toggle"
          shortcutAction="sidebar"
          icon={sidebarHidden ? PanelLeftOpen : PanelLeftClose}
          label={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
          aria-expanded={!sidebarHidden}
          aria-controls="workspace-sidebar"
          onClick={(event) => {
          // The button moves between the sidebar and the tab row; keep keyboard focus on it.
          const keyboard = event.detail === 0;
          setSidebarHidden((previous) => !previous);
          if (keyboard) requestAnimationFrame(() => document.querySelector<HTMLElement>('.sidebar-header-toggle')?.focus());
        }}
        />
      </ContextMenu.Trigger>
    </ContextMenu.Root>
  );
  const widgetTabs = appList.filter((tab) => !tab.archived && !lockedGroup(tab));
  return (
    <div
      onKeyDownCapture={(event) => {
        if (
          (event.metaKey || event.ctrlKey) &&
          !event.shiftKey &&
          event.key.toLowerCase() === 'z' &&
          closedGroupUndo &&
          (event.target as HTMLElement).closest('.session-tab-strip') &&
          !(event.target as HTMLElement).closest(
            'input, textarea, [contenteditable="true"]'
          )
        ) {
          event.preventDefault();
          event.stopPropagation();
          undoCloseGroup();
        }
      }}
      ref={workspaceResizeTarget}
      className={`workspace space-${active.color} ${`${
        compact && !sidebarOverlay.open ? 'compact-sidebar' : ''
      } ${sidebarHidden ? 'hidden-sidebar' : ''} ${sidebarOverlay.open ? 'sidebar-hover-overlay' : ''}`} ${
        sidebarResizing ? 'sidebar-resizing' : ''
      } ${aiResizing ? 'ai-resizing' : ''}`}
      data-sidebar-overlay-ready={sidebarOverlay.visible || undefined}
      data-website-space={active.useWebsiteColors || undefined}
      data-glass={translucentChrome}
      data-ai-glass={translucentAI}
      data-space-background={spaceBackground}
      data-panel-dock="independent"
      data-private={windowWorkspace.state()?.private || undefined}
      style={
        {
          '--space-font-size': `${spaceFontSize}px`,
          '--sidebar-width': `${sidebarWidth}px`,
          '--ai-sidebar-width': `${effectiveAIWidth}px`,
          '--right-panels-width': `${rightPanelsWidth}px`,
          '--left-panels-width': `${leftPanelsWidth}px`,
          '--panel-top-height': `${effectiveTopPanelHeight}px`,
          '--panel-bottom-height': `${effectivePanelHeight}px`,
          ...appThemeStyle(theme),
        } as CSSProperties
      }
    >
      {active.ambient && <AmbientLight settings={active.ambient} matchPanels={panelModeFor(theme.appearance) === 'match'} />}
      <TabActivityDescriptions />
      {sidebarHidden && <div
        className="sidebar-hover-edge"
        aria-hidden="true"
        onPointerEnter={sidebarOverlay.enterEdge}
        onPointerLeave={sidebarOverlay.leave}
        onPointerDown={sidebarOverlay.reveal}
      />}
      <aside
        ref={setSidebarBoundary}
        className="workspace-sidebar"
        id="workspace-sidebar"
        hidden={sidebarHidden && !sidebarOverlay.visible}
        onPointerEnter={sidebarOverlay.enter}
        onPointerLeave={sidebarOverlay.leave}
        onBlur={sidebarOverlay.blur}
        aria-label="Apps"
        onContextMenu={(event) => {
          if (
            (event.target as HTMLElement).closest(
              'button, input, select, textarea, .sidebar-app, .tab-folder, .space-heading, .sidebar-bottom, .sidebar-library'
            )
          )
            return;
          event.preventDefault();
          event.stopPropagation();
          showSpaceMenu().catch((error) => setMoveMessage(String(error)));
        }}
        onDragOverCapture={(event) => {
          if (!Array.from(event.dataTransfer.types).includes('Files')) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = 'copy';
          setFileDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            setFileDragging(false);
        }}
        onDropCapture={(event) => {
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          event.stopPropagation();
          setFileDragging(false);
          dropLocalFiles(Array.from(event.dataTransfer.files)).catch(reason => setMoveMessage(String(reason)));
        }}
        onDragOver={(event) => {
          if (
            dragged?.axis === 'horizontal' ||
            event.dataTransfer.types.includes(WINDOW_DRAG_MIME)
          ) {
            event.preventDefault();
            setDropTarget('new-session');
          }
        }}
        onDrop={(event) => dropTab(event)}
      >
        {fileDragging && <SidebarFileDropHint />}
        {dragged?.axis === 'horizontal' && !reorderingFavorites && (
          dropTarget === 'section-favorites' || dropTarget?.startsWith('favorite-') ? (
            <div className="session-drop-zone" data-feedback="true" role="status">
              {favoriteDrag.current ? 'Drop to reorder Favorites' : 'Drop to add to Favorites'}
            </div>
          ) : (
          <div
            className="session-drop-zone"
            data-active={dropTarget === 'new-session'}
            onDragOver={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setDropTarget('new-session');
            }}
            onDrop={(event) => dropTab(event)}
          >
            Drop here to open in a new group
          </div>
          )
        )}
        <div className="sidebar-navigation">
          <div
            className="navigation-history"
            hidden={addressBarPlacement !== 'sidebar'}
          >
            <Tooltip
              collisionBoundary={sidebarBoundary}
              collisionPadding={8}
              className="sidebar-tooltip"
              content="Back"
            >
              <IconButton
                variant="ghost"
                aria-label="Back"
                disabled={!state?.canGoBack}
                onClick={() => command('back')}
              >
                <ArrowLeft size={20} />
              </IconButton>
            </Tooltip>
            <Tooltip
              collisionBoundary={sidebarBoundary}
              collisionPadding={8}
              className="sidebar-tooltip"
              content="Forward"
            >
              <IconButton
                variant="ghost"
                aria-label="Forward"
                disabled={!state?.canGoForward}
                onClick={() => command('forward')}
              >
                <ArrowRight size={20} />
              </IconButton>
            </Tooltip>
            <div className="reload-controls">
              <Tooltip
                collisionBoundary={sidebarBoundary}
                collisionPadding={8}
                className="sidebar-tooltip"
                content={state?.loading ? 'Stop loading' : 'Reload'}
              >
                <IconButton
                  variant="ghost"
                  aria-label={state?.loading ? 'Stop loading' : 'Reload'}
                  disabled={!selected}
                  onClick={() => command(state?.loading ? 'stop' : 'reload')}
                >
                  {state?.loading ? <X size={17} /> : <RotateCw size={20} />}
                </IconButton>
              </Tooltip>
              <Tooltip
                collisionBoundary={sidebarBoundary}
                collisionPadding={8}
                className="sidebar-tooltip"
                content="Reload options"
              >
                <IconButton
                  variant="ghost"
                  className="reload-options-button"
                  aria-label="Reload options"
                  aria-haspopup="menu"
                  disabled={!selected}
                  onClick={() => command('reload-menu')}
                >
                  <ChevronDown size={14} />
                </IconButton>
              </Tooltip>
            </div>
          </div>
          <div className="space-title-slot" ref={setTitleSlot} hidden={!titleLine || downloadsOpen} />
          <div className="space-widget-header-slot" data-space-widget-controls />
          {titleLine && (!sidebarHidden || sidebarOverlay.visible) && (
            <div className="sidebar-title-toggle">{sidebarToggle}</div>
          )}
        </div>
        <HookVisuals groupId={selected ? groupKey(selected) : undefined} paused={compact || sidebarHidden || overlayOpen || sidebarPage !== active.id} theme={theme} />
        <SidebarPager
          page={sidebarPage}
          direction={sidebarDirection}
          onSwipe={swipeSidebar}
        >
          {downloadsOpen ? (
            <div className="browser-sidebar-library">
              <div
                className="system-space-tabs"
                role="tablist"
                aria-label="System spaces"
              >
                {(['downloads', 'history', 'archive'] as const).map((tab) => (
                  <button
                    type="button"
                    role="tab"
                    key={tab}
                    id={`system-${tab}-tab`}
                    aria-controls="system-space-panel"
                    aria-selected={libraryTab === tab}
                    tabIndex={libraryTab === tab ? 0 : -1}
                    onClick={() => activateSidebarPage(libraryPages[tab])}
                    onKeyDown={(event) => {
                      if (
                        !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(
                          event.key
                        )
                      )
                        return;
                      event.preventDefault();
                      const tabs = ['downloads', 'history', 'archive'] as const;
                      let index =
                        (tabs.indexOf(tab) +
                          (event.key === 'ArrowLeft' ? 2 : 1)) %
                        tabs.length;
                      if (event.key === 'Home') index = 0;
                      else if (event.key === 'End') index = tabs.length - 1;
                      const next = tabs[index];
                      activateSidebarPage(libraryPages[next]);
                      requestAnimationFrame(() =>
                        document.getElementById(`system-${next}-tab`)?.focus()
                      );
                    }}
                  >
                    {tab.charAt(0).toUpperCase() + tab.slice(1)}
                  </button>
                ))}
              </div>
              <div
                id="system-space-panel"
                role="tabpanel"
                aria-labelledby={`system-${libraryTab}-tab`}
              >
                {libraryTab === 'downloads' && <Downloads embedded />}
                {libraryTab === 'archive' && <Archive embedded />}
                {libraryTab === 'history' && (
                  <History
                    navigate={(url) => {
                      command('navigate', url);
                    }}
                  />
                )}
              </div>
            </div>
          ) : (
            <>
              {addressBarPlacement === 'sidebar' && renderAddressBar()}
              {titleLine && titleSlot && createPortal(spaceHeading, titleSlot)}
              {titleLine && spaceSearchModes}
              {groupLayout && !titleLine && <>{spaceHeading}{spaceSearchModes}</>}
              <FavoritesLayout onWidgetColumns={setWidgetColumns} enabled={!scopeActive && !compact}
                layout={spaceLayout.layout} spaceId={active.id}
                layoutMenu={() => spaceLayout.menu(active.id)}
                onReset={() => spaceLayout.change(active.id, 'default')}
                onChange={async layout => spaceLayout.change(active.id, layout)}
                groupFilter={{
                  query: columnQuery,
                  update: setColumnQuery,
                }}
                groupPanel={groupView && (
                  <div ref={groupPane} className={section === 'favorites' ? 'group-view-tabs' : 'group-view-tabs sidebar-apps'} key={`${active.id}:${section}:${section === 'group' && selectedGroup ? groupKey(selectedGroup) : ''}`}>
                    {section === 'unread' ? renderUnreadTabs() : section === 'quick' ? renderQuickTabs() : section === 'favorites' ? (
                      <GroupTabFilter kind="favorites" title="Favorites" items={favoriteItems}
                        reveal={!!revealRequest}
                        searchableText={({ tab, kind }) => {
                          if (lockedGroup(tab)) return 'Locked group';
                          return kind === 'group'
                            ? [tab.sessionName || tab.name, tab.sessionSlug].join(' ')
                            : [tab.sessionName, searchableTabText(tab)].join(' ');
                        }}>
                        {items => items.length ? renderFavorites(items) : <div className="group-view-empty">No favorites yet</div>}
                      </GroupTabFilter>
                    ) : selectedGroup && renderGroup(selectedGroup, 'tabs')}
                  </div>
                )}
                onAutoSwitch={shown => {
                  if (spaceLayout.inherited && (favorites.length || favoriteTabs.length)) void browser.favoritesLayoutSwitched(shown).catch(() => {});
                }} dropHandlers={{
                onDragOver: event => { if (dragged) favoriteDropHandlers.onDragOver(event); },
                onDrop: event => { if (dragged) favoriteDropHandlers.onDrop(event); },
              }} onListMode={() => {
                setSidebarWidth(width => Math.max(width, Math.min(440, window.innerWidth - 360)));
              }} favorites={groupLayout ? null : list => renderFavorites(favoriteItems, list)}>
              {!titleLine && !groupLayout && <>{spaceHeading}{spaceSearchModes}</>}
              <div className="sidebar-tab-list-region" data-search-suggestions-open={spaceSearchSuggestionsOpen || undefined}>
              <nav
                id="space-group-list"
                ref={scopeList}
                data-focus={scopeActive || undefined}
                aria-label={`Groups in ${active.name}`}
                className="sidebar-apps"
              >
                {listingSpaceTabs ? (
                  <SpaceSearchResults
                    tabs={spaceTabResults}
                    selectedId={selected?.id}
                    summary={false}
                    enterOpensFirst={filteringGroups}
                    onLeave={() => setSpaceSearchFocusRequest(previous => previous + 1)}
                    query={groupSearchValue || ''}
                    {...tabResultHandlers}
                  />
                ) : filteringGroups && groupSearchGroupId ? (
                  spaceSearchSuggestionsOpen ? null :
                  <SpaceSearchResults
                    tabs={searchResults}
                    selectedId={selected?.id}
                    onReveal={revealSearchTab}
                    onSelect={(tab) => {
                      closePreview();
                      select(tab);
                    }}
                    onContextMenu={(tab) =>
                      showTabContextMenu(tab.id, false, 'folder')
                    }
                  />
                ) : (
                  <>
                    {groupView ? (
                      <div className="group-view-system">
                        <button type="button" className="sidebar-app" title="Favorites" aria-pressed={section === 'favorites'}
                          onDragOver={favoriteDropHandlers.onDragOver} onDrop={favoriteDropHandlers.onDrop}
                          onClick={() => browseSection('favorites')}>
                          <Star size={17}/><span>Favorites</span><ShortcutHint action="show-favorites" />
                        </button>
                        <button type="button" className="sidebar-app" title="Quick Tabs" aria-pressed={section === 'quick'}
                          onClick={() => browseSection('quick')}>
                          <Zap size={17}/><span>Quick Tabs</span><ShortcutHint action="show-quick-tabs" />
                        </button>
                        {unreadTrigger}
                      </div>
                    ) : showInlineSections && (
                      <>
                        {renderQuickTabs()}
                        {unreadTrigger && (
                          <section className="inline-unread" key={active.id}>
                            {unreadTrigger}
                            {section === 'unread' && renderUnreadTabs()}
                          </section>
                        )}
                      </>
                    )}
                    {filteringColumn && !filteredGroups.length && (
                      <div className="group-view-empty" role="status">No matching groups</div>
                    )}
                    {filteringGroups && !filteredGroups.length && (
                      <button type="button" className="new-tab-button space-search-tabs-offer" onClick={() => {
                        setSpaceSearchMode('tabs'); saveSpaceSearchMode('tabs');
                        setSpaceSearchFocusRequest(previous => previous + 1);
                      }}>
                        <Search size={14} />
                        <span>Search tabs instead</span>
                      </button>
                    )}
                    {scopeActive && !scopedGroups.length && !compact && <EmptyState title="No groups in this focus" description="Create a group or add existing groups below." className="space-focus-empty" />}
                    {!scopeActive && tabGroups.length === 0 && !compact && (
                      <EmptySpaceWelcome
                        onAction={(action) => {
                          applySpaceMenuChoice(action).catch((error) =>
                            setMoveMessage(String(error))
                          );
                        }}
                      />
                    )}
                    <div
                      className="sidebar-section"
                      aria-label="Pinned groups"
                      data-drop-target={
                        dropTarget === 'section-pinned' || undefined
                      }
                      onDragOver={sectionDropProps('pinned').onDragOver}
                      onDrop={sectionDropProps('pinned').onDrop}
                    >
                      {filteredGroups
                        .filter(
                          (item) =>
                            (filteringTree || scopeActive ||
                              !showUnpinnedGroups ||
                              item.pinned !== false) &&
                            !item.folderId
                        )
                        .map(renderApp)}
                      {dragged &&
                        !tabGroups.some(
                          (item) =>
                            (!showUnpinnedGroups || item.pinned !== false) &&
                            !item.folderId
                        ) && (
                          <span className="sidebar-section-hint">
                            Drop to pin
                          </span>
                        )}
                    </div>
                    {scopedCollections
                      .filter(
                        (folder) =>
                          !filteringTree ||
                          filteredGroupsByCollection.has(folder.id)
                      )
                      .map((folder) => (
                        <div
                          key={folder.id}
                          className="tab-folder"
                          data-collection-dragging={collectionDrag?.id === folder.id || undefined}
                          data-collection-drop={collectionDrop?.id === folder.id ? (collectionDrop.after ? 'after' : 'before') : undefined}
                          onDragOver={(event) => {
                            if (collectionDrag?.spaceId === active.id) {
                              event.preventDefault(); event.stopPropagation();
                              event.dataTransfer.dropEffect = 'move';
                              if (collectionDrag.id === folder.id) { setCollectionDrop(undefined); return; }
                              const bounds = event.currentTarget.querySelector('.folder-header')!.getBoundingClientRect();
                              const after = event.clientY > bounds.top + bounds.height / 2;
                              reorderPreview.place(event.currentTarget, after ? 'after' : 'before');
                              setCollectionDrop(previous => previous?.id === folder.id && previous.after === after ? previous : { id: folder.id, after });
                              return;
                            }
                            if (dragged?.axis === 'vertical') {
                              event.preventDefault();
                              setDropTarget(folder.id);
                            }
                          }}
                          data-drop-target={
                            dropTarget === folder.id || undefined
                          }
                          onDrop={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            if (collectionDrag) {
                              const value = event.dataTransfer.getData(COLLECTION_DRAG_MIME);
                              const current = SpaceManager.getAll().find(space => space.id === active.id);
                              if (current && collectionDrag.spaceId === active.id && value === `${active.id}:${collectionDrag.id}`) {
                                const bounds = event.currentTarget.querySelector('.folder-header')!.getBoundingClientRect();
                                const folders = reorderCollections(current.folders, collectionDrag.id, folder.id, event.clientY > bounds.top + bounds.height / 2);
                                if (folders !== current.folders) SpaceManager.update(active.id, { folders });
                              }
                              reorderPreview.end(); setCollectionDrag(undefined); setCollectionDrop(undefined);
                              return;
                            }
                            const apps = AppManager.getAll();
                            const source = apps.find(
                              (item) => item.id === dragged?.id
                            );
                            if (
                              source &&
                              dragged?.axis === 'vertical' &&
                              event.dataTransfer.getData(
                                'application/x-kudiumbrowser-tab'
                              ) === source.id
                            ) {
                              AppManager.set(
                                moveGroupToFolder(
                                  apps,
                                  source,
                                  active.id,
                                  folder.id
                                )
                              );
                            }
                            finishDrag();
                          }}
                        >
                          <ContextMenu.Root menu={() => (
                            <ContextMenu.Content>
                              <ContextMenu.Item onSelect={() => focusCollection(folder.id)}>Focus collection</ContextMenu.Item>
                              <ContextMenu.Item disabled={!!windowWorkspace.state()?.private || !appList.some(item => !item.archived && item.folderId === folder.id && (item.spaceId || 'default') === active.id)} onSelect={() => {
                                void browser.copyForAI(collectionDeepLink(folder.id, active.id))
                                  .then(() => setFolderFeedback(previous => previous?.id === folder.id ? undefined : previous))
                                  .catch(() => setFolderFeedback({ id: folder.id, text: 'Could not copy link' }));
                              }}>Copy for AI</ContextMenu.Item>
                              {[
                                'Copy all links',
                                'Copy all links as Markdown',
                              ].map((label, index) => (
                                <ContextMenu.Item
                                  key={label}
                                  disabled={!appList.some(item =>
                                    !item.archived && item.folderId === folder.id &&
                                    (item.spaceId || 'default') === active.id && !lockedGroup(item)
                                  )}
                                  onSelect={() => {
                                    void browser.copyLinks(
                                      collectionLinks(appList.filter(item => !lockedGroup(item)), active.id, folder.id),
                                      index === 1
                                    )
                                      .then(() =>
                                        setFolderFeedback({
                                          id: folder.id,
                                          text: 'Links copied',
                                        })
                                      )
                                      .catch(() =>
                                        setFolderFeedback({
                                          id: folder.id,
                                          text: 'Could not copy links. Try again.',
                                        })
                                      );
                                  }}
                                >
                                  {label}
                                </ContextMenu.Item>
                              ))}
                              <ContextMenu.Sub>
                                <ContextMenu.SubTrigger>
                                  Move to space
                                </ContextMenu.SubTrigger>
                                <ContextMenu.SubContent>
                                  {spaces
                                    .filter((space) => space.id !== active.id)
                                    .map((space) => (
                                      <ContextMenu.Item
                                        key={space.id}
                                        onSelect={() => {
                                          const moved = moveFolder(
                                            appList,
                                            spaces,
                                            active.id,
                                            folder.id,
                                            space.id
                                          );
                                          AppManager.set(moved.apps);
                                          SpaceManager.set(moved.spaces);
                                        }}
                                      >
                                        {space.name}
                                      </ContextMenu.Item>
                                    ))}
                                  {spaces.length < 2 && (
                                    <ContextMenu.Item disabled>
                                      No other spaces
                                    </ContextMenu.Item>
                                  )}
                                </ContextMenu.SubContent>
                              </ContextMenu.Sub>
                              <ContextMenu.Separator />
                              <ContextMenu.Item
                                onSelect={() => {
                                  openCollectionSettings(folder);
                                }}
                              >
                                Manage collection…
                              </ContextMenu.Item>
                              <ContextMenu.Item
                                color="red"
                                onSelect={() =>
                                  setDeletingCollection({
                                    id: folder.id,
                                    name: folder.name,
                                    spaceId: active.id,
                                  })
                                }
                              >
                                Delete collection…
                              </ContextMenu.Item>
                            </ContextMenu.Content>
                          )} onOpenChange={setMenuOpen}>
                            <ContextMenu.Trigger>
                              <div
                                className="folder-header"
                                draggable={!filteringTree}
                                onDragStart={(event) => {
                                  if (filteringTree || dragged) { event.preventDefault(); return; }
                                  event.stopPropagation(); preview.close();
                                  event.dataTransfer.effectAllowed = 'move';
                                  event.dataTransfer.setData(COLLECTION_DRAG_MIME, `${active.id}:${folder.id}`);
                                  reorderPreview.begin(event, event.currentTarget);
                                  setCollectionDrag({ id: folder.id, spaceId: active.id });
                                  setCollectionDrop(undefined);
                                }}
                                onDragEnd={() => { reorderPreview.end(); setCollectionDrag(undefined); setCollectionDrop(undefined); }}
                                style={focusColorStyle(folder.focusColor)}
                                data-background-color={!!focusColorStyle(folder.focusColor) || undefined}
                                data-focused={!filteringTree && focusedCollectionId === folder.id || undefined}
                                onMouseEnter={(event) => {
                                  if (
                                    folderHoverPreviews &&
                                    (compact || collapsedFolders.includes(folder.id)) &&
                                    (previewIndex.folders.get(folder.id)
                                      ?.length || 0) > 0 &&
                                    !dragged && !collectionDrag &&
                                    !menuOpen && !quickAccessOpen
                                  )
                                    preview.open({
                                      kind: 'folder',
                                      id: folder.id,
                                      anchor: event.currentTarget,
                                      interaction: 'hover',
                                    });
                                }}
                                onMouseLeave={preview.leave}
                              >
                                <button
                                  type="button"
                                  className="folder-heading"
                                  aria-current={
                                    !filteringTree &&
                                    (compact || collapsedFolders.includes(folder.id)) &&
                                    focusedCollectionId === folder.id
                                      ? 'page'
                                      : undefined
                                  }
                                  aria-label={folder.name}
                                  title={compact || groupView ? folder.name : undefined}
                                  aria-haspopup={compact || scopeActive ? 'dialog' : undefined}
                                  aria-expanded={compact ? preview.target?.kind === 'folder' && preview.target.id === folder.id : filteringTree || scopeActive || !collapsedFolders.includes(folder.id)}
                                  aria-controls={compact ? undefined : `folder-content-${folder.id}`}
                                  onKeyDown={(event) => {
                                    if (compact || scopeActive) {
                                      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                                        event.preventDefault();
                                        preview.open({kind:'folder',id:folder.id,anchor:event.currentTarget.parentElement!,interaction:'keyboard'});
                                      } else if (event.key === 'ArrowLeft' || event.key === 'Escape') {
                                        event.preventDefault();preview.close();
                                      }
                                      return;
                                    }
                                    if (
                                      event.key === 'ArrowDown' &&
                                      folderHoverPreviews &&
                                      collapsedFolders.includes(folder.id) &&
                                      (previewIndex.folders.get(folder.id)
                                        ?.length || 0) > 0
                                    ) {
                                      event.preventDefault();
                                      preview.open({
                                        kind: 'folder',
                                        id: folder.id,
                                        anchor:
                                          event.currentTarget.parentElement!,
                                        interaction: 'keyboard',
                                      });
                                    } else if (event.key === 'ArrowLeft') {
                                      event.preventDefault();
                                      setCollapsedFolders((previous) =>
                                        previous.includes(folder.id)
                                          ? previous
                                          : [...previous, folder.id]
                                      );
                                    } else if (event.key === 'ArrowRight') {
                                      event.preventDefault();
                                      if (
                                        collapsedFolders.includes(folder.id)
                                      ) {
                                        setCollapsedFolders((previous) =>
                                          previous.filter(
                                            (id) => id !== folder.id
                                          )
                                        );
                                      } else {
                                        event.currentTarget
                                          .closest('.tab-folder')
                                          ?.querySelector<HTMLButtonElement>(
                                            '.sidebar-app'
                                          )
                                          ?.focus();
                                      }
                                    }
                                  }}
                                  onClick={(event) => {
                                    if (compact || scopeActive) {
                                      if (preview.target?.kind === 'folder' && preview.target.id === folder.id && preview.target.interaction === 'click') preview.close();
                                      else preview.open({kind:'folder',id:folder.id,anchor:event.currentTarget.parentElement!,interaction:'click'});
                                      return;
                                    }
                                    preview.close();
                                    setCollapsedFolders((previous) =>
                                      previous.includes(folder.id)
                                        ? previous.filter(
                                            (id) => id !== folder.id
                                          )
                                        : [...previous, folder.id]
                                    );
                                  }}
                                >
                                  <span
                                    className="sidebar-collection-icon"
                                    aria-hidden="true"
                                  >
                                    <CollectionIcon
                                      collection={folder}
                                      size={compact ? 22 : 16}
                                      strokeWidth={1.5}
                                    />
                                  </span>
                                  <SidebarFolderLabel
                                    title={folder.name}
                                    expanded={filteringTree || scopeActive || !collapsedFolders.includes(folder.id)}
                                    showChevron={!compact}
                                  />
                                </button>
                                <ChromeIconButton
                                  icon={Plus}
                                  className="collection-add"
                                  label={`New group in ${folder.name}`}
                                  onClick={() => {
                                    closePreview();
                                    openNewGroup(active.id, {
                                      folderId: folder.id,
                                    });
                                  }}
                                />
                                <ContextMenu.OptionsTrigger>
                                  <span className="visually-hidden">
                                    Collection options for {folder.name}
                                  </span>
                                  <MoreHorizontal size={15} />
                                </ContextMenu.OptionsTrigger>
                              </div>
                            </ContextMenu.Trigger>

                          </ContextMenu.Root>
                          {folderFeedback?.id === folder.id && (
                            <span
                              className="sidebar-section-hint"
                              role="status"
                            >
                              {folderFeedback.text}
                            </span>
                          )}
                          <div
                            id={`folder-content-${folder.id}`}
                            className="folder-content"
                            data-collapsed={compact || (!filteringTree && !scopeActive && collapsedFolders.includes(folder.id))}
                            aria-hidden={compact || (!filteringTree && !scopeActive && collapsedFolders.includes(folder.id))}
                            // React 18 types do not yet expose the native inert attribute.
                            // eslint-disable-next-line react/jsx-props-no-spreading
                            {...((compact || (!filteringTree && !scopeActive &&
                            collapsedFolders.includes(folder.id)))
                              ? { inert: true }
                              : {})}
                          >
                            <div className="folder-content-inner">
                              {!compact && (filteringTree || scopeActive ||
                                !collapsedFolders.includes(folder.id)) &&
                                (filteredGroupsByCollection.get(folder.id) || []).map(renderApp)}
                            </div>
                          </div>
                        </div>
                      ))}
                    {!scopeActive && !filteringTree &&
                      (showUnpinnedGroups ||
                        windowWorkspace.state()?.kind === 'temporary') && (
                        <div
                          className="sidebar-section"
                          aria-label="Unpinned groups"
                          data-drop-target={
                            dropTarget === 'section-regular' || undefined
                          }
                          onDragOver={sectionDropProps('regular').onDragOver}
                          onDrop={sectionDropProps('regular').onDrop}
                        >
                          {tabGroups
                            .filter(
                              (item) => item.pinned === false && !item.folderId
                            )
                            .map(renderApp)}
                          {dragged &&
                            !tabGroups.some(
                              (item) => item.pinned === false && !item.folderId
                            ) && (
                              <span className="sidebar-section-hint">
                                Drop to unpin
                              </span>
                            )}
                        </div>
                      )}
                  </>
                )}
                <div className="sidebar-create-actions" data-focus={scopeActive || undefined}>
                  {scopeActive ? (
                    <>
                      <ChromeIconButton
                        icon={Plus}
                        label="Add tab"
                        className="space-footer-action"
                        onClick={addTabInFocus}
                      />
                      <SpaceScopePicker
                        key={`scope-bottom:${active.id}`}
                        bottom
                        groups={tabGroups}
                        collections={active.folders}
                        scope={resolvedScope.scope}
                        onChange={changeScope}
                        onCreate={() => {
                          closePreview();
                          openNewGroup(active.id);
                        }}
                      />
                      <ChromeIconButton
                        icon={X}
                        label="Exit focus"
                        className="space-footer-action"
                        onClick={() => changeScope(EMPTY_SPACE_SCOPE)}
                      />
                    </>
                  ) : (
                    <>
                      {compact ? (
                        <ChromeIconButton
                          icon={Plus}
                          className="compact-create-button"
                          label={`Add to ${active.name}`}
                          aria-haspopup="menu"
                          onClick={async () => {
                            closePreview();
                            try {
                              const choice = await browser.nativeMenu([
                                { id: 'new-tab', label: 'New tab…' },
                                { id: 'new-group', label: 'New group…' },
                                { id: 'folder', label: 'New collection…' },
                              ]);
                              if (choice) await applySpaceMenuChoice(choice);
                            } catch (error) {
                              setMoveMessage(String(error));
                            }
                          }}
                        />
                      ) : (
                        <>
                          <button
                            type="button"
                            className="new-tab-button"
                            aria-label="Add tab"
                            title="Add tab"
                            onClick={() => setPaletteOpen(true)}
                          >
                            <Plus size={16} />
                            <span>Add tab</span>
                          </button>
                          <button
                            type="button"
                            className="new-tab-button"
                            aria-label="Add group"
                            title="Add group"
                            onClick={() => {
                              closePreview();
                              openNewGroup(active.id);
                            }}
                          >
                            <FolderPlus size={16} />
                            <span>Add group</span>
                          </button>
                          {!!tabGroups.length && (
                            <ChromeIconButton
                              icon={MoreHorizontal}
                              className="space-footer-more"
                              label="Group list options"
                              aria-haspopup="menu"
                              onClick={() => {
                                closePreview();
                                showGroupListTools().catch((error) =>
                                  setMoveMessage(String(error)),
                                );
                              }}
                            />
                          )}
                        </>
                      )}
                    </>
                  )}
                </div>
              </nav>
              {!groupView && !compact && selected && (selected.spaceId || 'default') === active.id && !selected.archived && !selected.tabFavorite && !lockedGroup(selected) &&
                !favorites.some(item => groupKey(item) === groupKey(selected)) &&
                (
                <ActiveTabLocator tab={selected} activity={tabActivity(selected)} aiLabel={aiHoverLabel(selected)} groupId={groupKey(selected)} list={scopeList}
                  onReveal={() => revealSearchTab(selected)} />
              )}
              </div>
              </FavoritesLayout>
            </>
          )}
        </SidebarPager>
        <AccountSyncPublisher tabs={appList} states={states} />
        <SidebarWidgets space={active.id} columns={widgetColumns} onError={setMoveMessage} items={{
          updates: <AppUpdateBanner compact={compact && !sidebarOverlay.open} onWhatsNew={openDiscoveryLink} />,
          reader: <SidebarReader tabs={widgetTabs} states={states} onSelect={select} />,
          media: <MediaSession tabs={widgetTabs} selectedId={selected?.id} states={states}
            onCommand={(request) => browser.command(request)} onSelect={select} />,
          suggestions: !windowWorkspace.state()?.private && <SuggestionsWidget expanded={showSpaceSuggestions} onHide={() => {
            void browser.preferences('update',{showSpaceSuggestions:false}).catch(error => setMoveMessage(String(error)));
          }}>
            <ActionSuggestions
              scope={selected ? personalDataScope(selected) : undefined}
              groupId={selected ? groupKey(selected) : undefined}
              onMarketplace={() => openDiscoveryLink('https://browser.kudium.com/hooks')}
              onGroupView={spaceLayout.layout === 'groups' || scopeActive || searchingGroups || filteringGroups
                ? undefined : () => applySpaceMenuChoice('layout:groups')}
              onOpenPanel={openBuiltinPanel}
            />
          </SuggestionsWidget>,
        }} />
        <div
          className="sidebar-bottom"
          onContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
            const spaceId = (event.target as HTMLElement).closest<HTMLElement>(
              '[data-footer-space]'
            )?.dataset.footerSpace;
            showFooterMenu(spaceId).catch((error) =>
              setMoveMessage(String(error))
            );
          }}
        >
          <div
            className="system-space-switcher"
            role="group"
            aria-label="System spaces"
          >
            <Tooltip
              collisionBoundary={sidebarBoundary}
              collisionPadding={8}
              className="sidebar-tooltip"
              content={systemSpacesLabel}
            >
              <IconButton
                variant="ghost"
                aria-label={systemSpacesLabel}
                className="system-space-button"
                aria-pressed={downloadsOpen}
                onClick={() => {
                  if (downloadsOpen) activateSidebarPage(active.id);
                  else activateSidebarPage(libraryPage);
                }}
              >
                <Library size={18} />
              </IconButton>
            </Tooltip>
            {!downloadsOpen && (
              <SpaceDownloadsButton
                records={downloadRecords}
                unseenCount={unseenDownloads}
                onViewed={markDownloadsViewed}
                onOpen={() => activateSidebarPage(DOWNLOADS_PAGE)}
              />
            )}
          </div>
          <div
            className="space-switcher"
            role="group"
            aria-label="Custom spaces"
          >
            {spaces.map((space, index) => (
              <Tooltip
                collisionBoundary={sidebarBoundary}
                collisionPadding={8}
                className="sidebar-tooltip"
                key={space.id}
                content={`${space.name} · Drag to reorder`}
              >
                <button
                  type="button"
                  className={`space-switch ${space.color} ${
                    sidebarPage === space.id ? 'active' : ''
                  }`}
                  style={
                    /^#[0-9a-f]{6}$/i.test(space.customColor || '')
                      ? { color: space.customColor }
                      : undefined
                  }
                  draggable
                  onDragStart={event => {
                    event.stopPropagation();
                    spaceDrag.current = space.id;
                    event.dataTransfer.setData('application/x-kudium-space', space.id);
                    event.dataTransfer.effectAllowed = 'move';
                    reorderPreview.begin(event, event.currentTarget);
                  }}
                  onDragOver={event => {
                    if (!spaceDrag.current || spaceDrag.current === space.id) return;
                    event.preventDefault();
                    event.stopPropagation();
                    event.dataTransfer.dropEffect = 'move';
                    const from = spaces.findIndex(item => item.id === spaceDrag.current);
                    const vertical = event.currentTarget.closest('.compact-sidebar');
                    const forward = from < index;
                    reorderPreview.place(
                      event.currentTarget,
                      vertical ? (forward ? 'after' : 'before') : (forward ? 'right' : 'left')
                    );
                  }}
                  onDrop={event => {
                    if (!spaceDrag.current) return;
                    event.preventDefault();
                    event.stopPropagation();
                    reorderPreview.end();
                    SpaceManager.reorder(spaceDrag.current, space.id);
                    spaceDrag.current = undefined;
                  }}
                  onDragEnd={() => {
                    reorderPreview.end();
                    spaceDrag.current = undefined;
                  }}
                  onKeyDown={event => {
                    if (!event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
                    event.preventDefault();
                    const index = spaces.findIndex(item => item.id === space.id);
                    const target = spaces[index + (event.key === 'ArrowLeft' ? -1 : 1)];
                    if (target) SpaceManager.reorder(space.id, target.id);
                  }}
                  data-footer-space={space.id}
                  aria-label={`Switch to ${space.name}`}
                  aria-pressed={sidebarPage === space.id}
                  onClick={() => activateSidebarPage(space.id)}
                >
                  <span className="space-switch-icon" aria-hidden="true">
                    <SpaceIcon space={space} />
                  </span>
                  <span className="space-switch-dot" aria-hidden="true" />
                </button>
              </Tooltip>
            ))}
          </div>
          <SpaceQuickAccess
            open={quickAccessOpen}
            onOpenChange={(open) => {
              if (open) closePreview();
              setQuickAccessOpen(open);
            }}
            boundary={sidebarBoundary}
            selectedId={selected?.id}
            getRecentTabs={() => tabSwitcher.getRecentTabs(10, tab =>
              !scopeActive || (!tab.favorite && resolvedScope.included.has(groupKey(tab)))
            ).map(tab => ({
              ...tab,
              name: tab.customName || states[tab.id]?.title || tab.name,
            }))}
            onCreate={(choice) => {
              createFromQuickAccess(choice).catch(error => setMoveMessage(String(error)));
            }}
            onSelectTab={selectRecentTab}
          />
        </div>
        {(!compact || sidebarOverlay.open) && (
          <SidebarResizeHandle
            width={sidebarWidth}
            liveResize={{ target: workspaceResizeTarget, property: '--sidebar-width' }}
            onChange={setSidebarWidth}
            onResizingChange={setSidebarResizing}
          />
        )}
      </aside>
      <main
        className="browser-shell"
        data-address-placement={addressBarPlacement}
      >
        <div
          className="browser-chrome"
          data-tab-previews={horizontalTabPreviews && showHorizontalTabs || undefined}
          data-inline-address={addressBarPlacement === 'header' && !showHorizontalTabs || undefined}
        >
          {(!titleLine || sidebarHidden) && (
            <div className="sidebar-header-control">{sidebarToggle}</div>
          )}
          {sidebarHidden && (
            <AppUpdateBanner compact onWhatsNew={openDiscoveryLink} />
          )}
          {selected && showHorizontalTabs && (
            <div
              className={`pane-tab-strips ${split ? 'split-tab-strips' : ''}`}
            >
              {split
                ? tabStripPanes.map(({ key, item }) => (
                    <div className="pane-tabs" key={groupKey(item)}>
                      {renderTabStrip(item, key)}
                    </div>
                  ))
                : selected && renderTabStrip(selected)}
            </div>
          )}
          {!selected && !(addressBarPlacement === 'header' && !showHorizontalTabs) && <div className="browser-drag-region" />}
          {addressBarPlacement === 'header' && (!showHorizontalTabs || horizontalTabPreviews) && (
            <div className="browser-address-header">{renderAddressBar()}</div>
          )}
          <div className="browser-window-drag-handle" aria-hidden="true" />
          {addressBarPlacement !== 'header' && (
            <div
              className="browser-actions"
              role="group"
              aria-label="Browser tools"
            >
              {renderBrowserTools()}
            </div>
          )}
        </div>
        {addressBarPlacement === 'header' && showHorizontalTabs && !horizontalTabPreviews && (
          <div className="browser-address-header">{renderAddressBar()}</div>
        )}
        {!windowWorkspace.state()?.private && <StorageRecoveryBanner />}
        {hasStorageRecovery() && !recoveryDismissed && (
          <BrowserNotice
            onDismiss={() => setRecoveryDismissed(true)}
            actions={
              <Button
                type="button"
                size="1"
                variant="soft"
                color="gray"
                onClick={() => {
                  navigator.clipboard
                    .writeText(recoveryData())
                    .then(() => setRecoveryCopyStatus('Recovery data copied'))
                    .catch(() =>
                      setRecoveryCopyStatus('Could not copy recovery data')
                    );
                }}
              >
                {recoveryCopyStatus}
              </Button>
            }
          >
            Some saved layout data needed recovery. Your original data is kept
            locally.
          </BrowserNotice>
        )}
        {closedGroupUndo?.kind === 'group' && (
          <BrowserNotice
            onDismiss={() => setClosedGroupUndo(undefined)}
            dismissLabel="Dismiss undo"
            actions={
              <Button
                type="button"
                size="1"
                variant="soft"
                color="gray"
                onClick={undoCloseGroup}
              >
                Undo
              </Button>
            }
          >
            Closed “{closedGroupUndo.name}”.
          </BrowserNotice>
        )}
        {tabGroupPicker && (
          <TabGroupPicker
            key={`${tabGroupPicker.tab.id}-${tabGroupPicker.copy}`}
            label={tabGroupPicker.copy ? 'Copy to group' : 'Move to group'}
            open
            onOpenChange={closeTabGroupPicker}
            groups={tabGroupDestinations(tabGroupPicker.tab)}
            allowNewGroup={!tabGroupPicker.copy}
            trigger={<PickerAnchor x={tabGroupPicker.x} y={tabGroupPicker.y} />}
            onChoose={(group) => {
              const { tab, copy } = tabGroupPicker;
              setTabGroupPicker(null);
              transferTab(tab, group, copy).catch((error) => setMoveMessage(String(error)));
            }}
          />
        )}
        {moveMessage && (
          <BrowserNotice
            onDismiss={() => setMoveMessage('')}
            dismissLabel="Dismiss message"
          >
            {moveMessage}
          </BrowserNotice>
        )}
        <HookEditingBar tabId={focusedTab?.id || selected?.id}/>
        {findOpen && (
          <FindBar
            value={findValue}
            onChange={(value) => {
              setFindValue(value);
              command('find', value);
            }}
            onNext={() => command('find', findValue)}
            onClose={() => {
              command('find', '');
              setFindOpen(false);
            }}
            onSearchAI={(text) => {
              command('find', '');
              setFindOpen(false);
              setAIMounted(true);
              setAIPane('assistant');
              setAIPromptRequest((previous) => ({
                text,
                token: (previous?.token || 0) + 1,
              }));
            }}
          />
        )}
        <div className="browser-body" ref={body}>
          <div
            ref={viewport}
            id="browser-content"
            role={selected && !split ? 'tabpanel' : undefined}
            aria-labelledby={
              selected && !split ? `page-tab-${selected.id}` : undefined
            }
            aria-busy={!split && !!state?.loading}
            className="browser-viewport"
            data-split-dragging={!!dragged || undefined}
          >
            {(split
              ? split.panes.map((pane) => ({ side: pane.key, item: appList.find((entry) => entry.id === pane.id) }))
              : [{ side: undefined, item: selected }]
            ).map(({ side, item }, position) => {
              const index = pageColumn(position);
              const paneState = item && states[item.id];
              const locked = !!item && lockedGroup(item);
              const dock = paneState?.devToolsDock;
              const paneCommand = (command: Partial<import('../../../types').BrowserCommand> & { action: import('../../../types').BrowserCommand['action'] }) => {
                if (item) browser.command({ id: item.id, ...command });
              };
              let content = null;
              if (item && locked) content = <GroupAccessGate item={item}><span aria-hidden="true" /></GroupAccessGate>;
              else if (!item || showsBrowserStartPage(item, paneState)) content = (
                <BrowserWelcome passive accentColor={startPageAccent} groupSites={item ? (side ? tabsForGroup(item) : activeGroupTabs) : undefined} onSelectSite={selectStartSite} onNavigate={url => navigateStartPage(url, item)} privateMode={windowWorkspace.state()?.private} />
              );
              else content = <PageStatus state={paneState} url={item.url} retry={() => paneCommand({ action: 'reload' })} back={() => paneCommand({ action: 'back' })} allowInsecure={() => paneCommand({ action: 'allow-insecure-page' })} />;
              return (
                <div
                  key={side || 'page'}
                  className="page-panel"
                  data-focused={!side || split?.focused === side || undefined}
                  data-arriving={!!item && item.id === arrivingPage || undefined}
                  style={pageFrameStyle(index, pageWeights)}
                  onPointerDownCapture={() => {
                    if (side && item && !locked && split?.focused !== side) select(item, side);
                  }}
                  onFocusCapture={() => {
                    if (side && item && !locked && split?.focused !== side) select(item, side);
                  }}
                >
                  {addressBarPlacement === 'page' && renderAddressBar({ item, side })}
                  <div
                    className="page-panel-content"
                    id={side ? `browser-content-${side}` : undefined}
                    role={side ? 'tabpanel' : undefined}
                    aria-busy={side ? !!paneState?.loading : undefined}
                    aria-labelledby={side && item ? `page-tab-${item.id}` : undefined}
                  >
                    {content}
                    {/* Each capture stays clipped to its own page, never across a panel gap. */}
                    {item && !locked && !paneState?.error && !showsBrowserStartPage(item, paneState) && snapshots
                      .filter((frame) => frame.id === item.id && !!frame.image && !frame.previewOnly)
                      .map((frame) => {
                        const area = viewport.current?.getBoundingClientRect();
                        const slot = area && pageSlots(area, pageWeights, pageHeaderHeight)[index];
                        return (
                          <BrowserCaptureImage
                            alt=""
                            key={`${frame.id}:${frame.surface || 'page'}`}
                            className="browser-snapshot"
                            data-presentation-id={frame.presentationId}
                            src={frame.image}
                            style={{
                              left: frame.x - (slot?.x || 0),
                              top: frame.y - (slot?.y || 0),
                              width: frame.width,
                              height: frame.height,
                            }}
                          />
                        );
                      })}
                    {item && dock && dock !== 'window' && dock !== 'panel' && (
                      <PageDevToolsFrame key={`devtools-${item.id}`} mode={dock} fraction={paneState?.devToolsFraction || .4} style={{ left: 0, width: '100%' }} menu={() => paneCommand({ action: 'page-devtools-menu' })} close={() => paneCommand({ action: 'page-devtools-close' })} resize={(fraction, live) => paneCommand({ action: 'page-devtools-resize', devToolsFraction: fraction, devToolsLive: live })} />
                    )}
                  </div>
                </div>
              );
            })}
            {dragged && !reorderingFavorites && (
              <PageDropLayer
                dragged={dragged.id}
                full={!!split && split.panes.length >= pageCapacity}
                pages={(area) => {
                  const ids = split ? splitIds(split) : [selected?.id];
                  return pageSlots(area, splitWeights(split)).map((rect, index) => ({ id: ids[index], rect }));
                }}
                onDrop={(event, slot) => {
                  const id = event.dataTransfer.getData('application/x-kudiumbrowser-tab');
                  const item = appList.find((entry) => entry.id === id && id === dragged.id);
                  if (item && slot) openBeside(item, slot.index);
                  finishDrag();
                }}
              />
            )}
            {split && !held && split.panes.slice(1).map((pane, index) => {
              const frames = pageSlots({ x: 0, y: 0, width: pageAreaWidth, height: 0 }, pageWeights);
              const [before, after] = [frames[index], frames[index + 1]];
              const total = before.width + after.width;
              const minimum = Math.min(MIN_PAGE_WIDTH, Math.floor(total / 2));
              const resized = (width: number) => resizeSplit(pageWeights, index, width / total);
              return (
                <SidebarResizeHandle
                  key={`resize-${pane.key}`}
                  className="page-resize-handle"
                  label={`Resize pages ${index + 1} and ${index + 2}`}
                  width={before.width}
                  minWidth={minimum}
                  maxWidth={total - minimum}
                  resetWidth={Math.round(total / 2)}
                  left={pageDividerLeft(index, pageWeights)}
                  liveResize={{ target: viewport, property: '--page-resize' }}
                  onLiveChange={(width) => showPageWeights(resized(width))}
                  onChange={(width) => setSplit((current) => {
                    if (!current) return current;
                    const weights = resized(width);
                    return { ...current, panes: current.panes.map((entry, position) => ({ ...entry, weight: weights[position] })) };
                  })}
                  onResizingChange={setAIResizing}
                />
              );
            })}
            {windowMirrors
              .filter(
                (frame) =>
                  appList.some(
                    (tab) => tab.id === frame.id && !lockedGroup(tab) && !showsBrowserStartPage(tab, states[tab.id])
                  ) &&
                  !!frame.image &&
                  !states[frame.id]?.error
              )
              .map((frame) => (
                <button
                  key={frame.id}
                  type="button"
                  className="browser-window-mirror"
                  aria-label="Continue this tab in this window"
                  onClick={() => window.focus()}
                  style={{
                    left:
                      frame.x -
                      (viewport.current?.getBoundingClientRect().x || 0),
                    top:
                      frame.y -
                      (viewport.current?.getBoundingClientRect().y || 0),
                    width: frame.width,
                    height: frame.height,
                  }}
                >
                  <BrowserCaptureImage src={frame.image} alt="" />
                  <span>Continue here</span>
                </button>
              ))}
          </div>
          {aiMounted && (
            <div
              className={`ai-panel-slot ${rightDockPages.length ? 'ai-panel-open' : ''}`}
              aria-hidden={!rightDockPages.length}
              ref={(element) => {
                if (element && element.inert !== !aiOpen)
                  element.inert = !aiOpen;
              }}
            >
              <SidebarPageAreaResizeHandle
                pages={rightDockPages}
                widths={rightPageWidths}
                maxAreaWidth={aiMaxWidth}
                target={workspaceResizeTarget}
                onChange={changePageWidths}
                onResizingChange={setAIResizing}
              />
              <AISidebar
                visible={aiOpen}
                sidebarPanels={sidebarPanels}
                sidebarPane={aiPane.startsWith('native-') ? 'panels' : aiPane as import('../../../utils/hooks/useSidebarPages').BuiltinSidebarPage}
                onSidebarPaneChange={setAIPane}
                onSidebarClose={closeSidebarPage}
                openedPages={visibleSidebarPages}
                retainedPages={retainedSidebarPages}
                deviceRequest={windowWorkspace.state()?.private ? undefined : panelRequests.devices}
                externalAutofillRequest={panelRequests.autofill}
                externalRecentTabsRequest={panelRequests[RECENT_TABS_PANEL_ID]}
                recentTabsSource={{
                  read: groupId => tabSwitcher.getRecentTabs(50, tab => !tab.archived && !lockedGroup(tab) && (!groupId || groupKey(tab) === groupId)).map(tab => ({ ...tab, url: states[tab.id]?.url || tab.url, name: tab.customName || states[tab.id]?.title || tab.name, icon: states[tab.id]?.icon || tab.icon })),
                  thumbnails: tabThumbnails,
                  onContextMenu: id => showTabContextMenu(id, false, 'folder'),
                  subscribe: tabSwitcher.subscribeRecentTabs,
                  getSnapshot: tabSwitcher.getRecentRevision,
                  selectedId: selected?.id,
                  onSelect: id => {
                    const tab = AppManager.getBy('id', id);
                    if (tab && !tab.archived && !lockedGroup(tab)) select(tab);
                  },
                }}
                layoutMode={rightPages.layoutMode}
                onLayoutModeChange={rightPages.setLayoutMode}
                activation={rightPages.activation}
                selectedPage={rightPages.activePage}
                pageWidths={pageWidths}
                defaultPageWidth={effectiveAIWidth}
                maxPageAreaWidth={aiMaxWidth}
                dockPosition={panelDock}
                pageDocks={pageDock.docks}
                onPageDockChange={pageDock.changeDock}
                bottomTarget={bottomColumns}
                leftTarget={leftColumns}
                topTarget={topColumns}
                onReorder={rightPages.reorder}
                onBalance={position => {
                  const pages = visibleSidebarPages.filter(page => pageDock.position(page) === position);
                  if (!pages.length) return;
                  const target = { top: topColumns, bottom: bottomColumns, left: leftColumns, right: null }[position];
                  const area = isPanelRow(position) ? target?.parentElement?.clientWidth || bodyWidth : position === 'left' ? leftPanelsWidth : rightPanelsWidth;
                  const width = Math.max(240, Math.floor((area - (pages.length - 1) * 8) / pages.length));
                  changePageWidths(Object.fromEntries(pages.map(page => [page,width])));
                }}
                onResetLayout={() => { pageDock.resetLayout(); rightPages.resetOrder(); rightPages.setLayoutMode('multiple'); setDefaultPanelDock('right'); }}
                onPageWidthsChange={changePageWidths}
                onPageResizingChange={setAIResizing}
                onPanelDraggingChange={setPanelDragging}
                workingTabs={aiWorkingTabDetails}
                onFocusWorkingTab={focusAIWorkingTab}
                onStopWorkingTab={stopAIWorkingTab}
                activeTabId={aiActivityTab}
                developerRequest={developerRequest}
                terminalOpenRequest={terminalOpenRequest}
                menuPaneRequest={menuPaneRequest}
                promptRequest={aiPromptRequest}
                focusedTabId={selected?.id}
                focusedTabURL={state?.url || selected?.url}
                onOpenLink={(url, groupId) => {
                  if (groupId === null) return openDiscoveryLink(url);
                  const item = terminalLinkTab(AppManager.getAll(), groupId, url, active.id);
                  if (!item || lockedGroup(item)) return false;
                  AppManager.add(item);
                  select(item);
                  return true;
                }}
                onFocusTab={(id) => {
                  const target = AppManager.getAll().find((item) => item.id === id);
                  if (target) {
                    setDownloadsOpen(false);
                    select(target);
                  }
                }}
                contextRequest={aiContextRequest}
                onTabContextMenu={showTabContextMenu}
                onGroupContextMenu={showGroupContextMenu}
                onManageGroup={(id) => {
                  const group = appList.find((tab) => tab.id === id);
                  if (group) setEditingGroup(group);
                }}
              />
            </div>
          )}
          {aiMounted && <div className={`ai-left-panel-slot ${leftDockPages.length ? 'ai-panel-open' : ''}`} aria-hidden={!leftDockPages.length}>
            <SidebarPageAreaResizeHandle side="left" pages={leftDockPages} widths={leftPageWidths} maxAreaWidth={aiMaxWidth} target={workspaceResizeTarget}
              onChange={changePageWidths} onResizingChange={setAIResizing} />
            <aside className="ai-sidebar ai-sidebar-multi" aria-label="Left sidebar pages"><div className="sidebar-page-columns" ref={setLeftColumns} /></aside>
          </div>}
          {aiMounted && (['top', 'bottom'] as const).map(dock => {
            const open = dock === 'top' ? topDockPages.length : bottomDockPages.length;
            return <div key={dock} className={`ai-${dock}-panel-slot ${open ? 'ai-panel-open' : ''}`} aria-hidden={!open}>
              <SidebarResizeHandle side={dock === 'bottom' ? 'right' : 'left'} axis="vertical" label={`Resize ${dock} panels`} width={dock === 'top' ? effectiveTopPanelHeight : effectivePanelHeight} minWidth={180} maxWidth={panelMaxHeight} resetWidth={320}
                liveResize={{ target: workspaceResizeTarget, property: `--panel-${dock}-height` }} onChange={dock === 'top' ? setTopPanelHeight : setPanelHeight} onResizingChange={setAIResizing} />
              <aside className="ai-sidebar ai-sidebar-multi" aria-label={`${dock === 'top' ? 'Top' : 'Bottom'} sidebar pages`}><div className="sidebar-page-columns" ref={dock === 'top' ? setTopColumns : setBottomColumns} /></aside>
            </div>;
          })}
        </div>
      </main>
      {pageFlight && <PageFlight flight={pageFlight} onFinish={() => setPageFlight(null)} />}
      <SiteSettingsDialog
        open={siteSettingsOpen}
        onOpenChange={setSiteSettingsOpen}
        addressBarPlacement={preferredAddressBarPlacement}
        onAddressBarPlacementChange={(placement) => {
          setAddressBarPlacement(placement);
          browser
            .preferences('update', { addressBarPlacement: placement })
            .catch((error) => setMoveMessage(String(error)));
        }}
        siteAutofillEnabled={
          !autofillExcludedSites.includes(state?.siteSettings?.origin || '')
        }
        onSiteAutofillChange={(enabled) => {
          const origin = state?.siteSettings?.origin;
          if (!origin?.startsWith('https:')) return;
          const next = enabled
            ? autofillExcludedSites.filter((site) => site !== origin)
            : [...new Set([...autofillExcludedSites, origin])];
          setAutofillExcludedSites(next);
          browser
            .preferences('update', { personalDataAutofillExcludedSites: next })
            .catch((error) => setMoveMessage(String(error)));
        }}
        showLinkPreview={showLinkPreview}
        onLinkPreviewChange={(enabled) => {
          setShowLinkPreview(enabled);
          browser.preferences('update', { showLinkPreview: enabled }).catch(error => setMoveMessage(String(error)));
        }}
        fullUrl={addressBarFullUrl}
        onFullUrlChange={(enabled) => {
          setAddressBarFullUrl(enabled);
          browser
            .preferences('update', { addressBarFullUrl: enabled })
            .catch((error) => setMoveMessage(String(error)));
        }}
        state={state || undefined}
        command={browser.command}
        onCapture={(mode) => {
          if (state) {
            setSiteSettingsOpen(false);
            setPageCapture({ tabId: state.id, mode });
          }
        }}
      />
      {pageCapture && (
        <PageCaptureDialog
          tabId={pageCapture.tabId}
          mode={pageCapture.mode}
          onClose={() => setPageCapture(undefined)}
        />
      )}
      {openIn && <OpenInDialog {...openIn} current={selected} active={active} access={groupAccess}
        getRecentTabs={tabSwitcher.getRecentTabs} />}
      <CommandPalette
        open={paletteOpen}
        onOpenChange={(open) => {
          setPaletteOpen(open);
          if (!open) { setPaletteGroup(undefined); setPaletteQuery(''); }
        }}
        initialGroup={paletteGroup}
        initialQuery={paletteQuery}
        apps={appList}
        select={select}
        groupSource={
          selected && !lockedGroup(selected)
            ? { ...selected, url: state?.url || selected.url }
            : undefined
        }
        newSpace={openCreateSpace}
      />
      <Dialog.Root
        open={!!favoriteRename}
        onOpenChange={(open) => {
          if (!open) setFavoriteRename(undefined);
        }}
      >
        <Dialog.Content className="favorite-rename-dialog" maxWidth="380px">
          <Dialog.Title>Rename favorite</Dialog.Title>
          <Dialog.Description size="2">
            Choose a name for this group.
          </Dialog.Description>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (favoriteRename && favoriteName.trim()) {
                saveName(favoriteRename, 'vertical', favoriteName.trim());
                setFavoriteRename(undefined);
              }
            }}
          >
            <TextField.Root
              aria-label="Favorite name"
              value={favoriteName}
              onChange={(event) => setFavoriteName(event.target.value)}
              autoFocus
              maxLength={120}
            />
            <div className="shortcut-controls" style={{ marginTop: 16 }}>
              <Dialog.Close>
                <Button type="button" variant="soft">
                  Cancel
                </Button>
              </Dialog.Close>
              <Button type="submit" disabled={!favoriteName.trim()}>
                Save
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Root>
      <Dialog.Root
        open={!!editingGroup}
        onOpenChange={(open) => {
          if (!open) {
            setEditingGroup(undefined);
          }
        }}
      >
        <Dialog.Content className="session-settings-dialog" maxWidth="540px">
          <PanelDialogHeader
            title={
              groupDialog?.creating
                ? 'New group'
                : (groupPersonalData && 'Personal Data') || 'Group settings'
            }
            actions={
              <Dialog.Close>
                <IconButton
                  variant="ghost"
                  color="gray"
                  aria-label="Close group settings"
                >
                  <X size={17} />
                </IconButton>
              </Dialog.Close>
            }
          />
          <Dialog.Description size="2" className="group-settings-description">
            {groupPersonalData
              ? 'Saved details for this group.'
              : 'Your workspace, pages and project.'}
          </Dialog.Description>
          {editingGroup && (
            <GroupEditor
              key={editingGroup.id}
              onPersonalDataChange={setGroupPersonalData}
              item={editingGroup}
              creating={!!groupDialog?.creating}
              droppedProject={groupDialog?.project}
              onCreated={(tab) => {
                if (scopeActive && (tab.spaceId || 'default') === active.id)
                  changeScope({ ...resolvedScope.scope, groupIds: [...new Set([...resolvedScope.scope.groupIds, groupKey(tab)])] });
                setEditingGroup(undefined);
                select(tab);
              }}
              close={() => {
                setEditingGroup(undefined);
              }}
            />
          )}
        </Dialog.Content>
      </Dialog.Root>
      <Dialog.Root open={spaceDialog} onOpenChange={setSpaceDialog}>
        <Dialog.Content maxWidth="420px" className="space-settings-dialog">
          <Dialog.Title>
            {editingSpace ? 'Customize Space' : 'New Space'}
          </Dialog.Title>
          <Dialog.Description className="space-settings-description">
            {editingSpace
              ? 'Make this space feel like yours.'
              : 'A separate space for work, life or a project.'}
          </Dialog.Description>
          <SpaceSettingsForm
            browserAppearance={browserAppearance}
            creating={!editingSpace}
            onPreferences={
              editingSpace
                ? () => {
                    browser
                      .preferences('open', { section: 'spaces' })
                      .catch((error) => setMoveMessage(String(error)));
                  }
                : undefined
            }
            value={{
              name: spaceName,
              icon: spaceIcon,
              color: spaceColor,
              iconImage: spaceIconImage,
              iconEmoji: spaceEmoji,
              customColor: spaceCustomColor,
              defaultGradient: spaceDefaultGradient,
              frameColor: spaceFrameTint,
              ambient: spaceAmbient,
              appearance: spaceAppearance,
              autoTidyTabs: spaceAutoTidyTabs,
              useWebsiteColors: spaceUseWebsiteColors,
            }}
            onChange={(patch) => {
              if ('ambient' in patch) setSpaceAmbient(patch.ambient);
              if ('appearance' in patch) setSpaceAppearance(patch.appearance);
              if (patch.autoTidyTabs !== undefined) setSpaceAutoTidyTabs(patch.autoTidyTabs);
              if (patch.useWebsiteColors !== undefined)
                setSpaceUseWebsiteColors(patch.useWebsiteColors);
              if (patch.name !== undefined) setSpaceName(patch.name);
              if (patch.icon) setSpaceIcon(patch.icon);
              if (patch.color) setSpaceColor(patch.color);
              if ('iconImage' in patch)
                setSpaceIconImage(patch.iconImage || '');
              if ('iconEmoji' in patch) setSpaceEmoji(patch.iconEmoji || '');
              if ('frameColor' in patch)
                setSpaceFrameTint(patch.frameColor || '');
              if ('defaultGradient' in patch) setSpaceDefaultGradient(patch.defaultGradient);
              if ('customColor' in patch)
                setSpaceCustomColor(patch.customColor || '');
            }}
            onCancel={() => setSpaceDialog(false)}
            onSave={(keepOpen, draft) => {
              const id = SpaceManager.saveDraft(editingSpace, draft);
              if (keepOpen) setEditingSpace(id);
              else {
                setSpaceName('');
                setSpaceDialog(false);
              }
            }}
          />
        </Dialog.Content>
      </Dialog.Root>
      <Dialog.Root
        open={onboardingOpen}
        onOpenChange={open => {
          if (open) setOnboardingOpen(true);
          else void completeOnboarding().catch(error => setOnboardingError(String(error)));
        }}
      >
        <Dialog.Content
          className="onboarding-dialog"
          maxWidth="1100px"
          aria-describedby="onboarding-dialog-description"
        >
          <Dialog.Title className="visually-hidden">Welcome to Kudium Browser</Dialog.Title>
          <Dialog.Description id="onboarding-dialog-description" className="visually-hidden">
            Explore your browser’s features and optional setup.
          </Dialog.Description>
          {onboardingOpen && (
            <Suspense fallback={<div className="browser-window-loading">Opening your tour…</div>}>
              <BrowserOnboarding
                onComplete={completeOnboarding}
                onShowAround={() => setFeatureTourOpen(true)}
                onAction={async action => {
                  try { await tryOnboardingFeature(action); }
                  catch (error) {
                    setMoveMessage(error instanceof Error
                      ? error.message : 'Could not open this feature. Please try again.');
                  }
                }}
              />
            </Suspense>
          )}
          {onboardingError && <p role="alert" className="onboarding-tour-error">{onboardingError}</p>}
        </Dialog.Content>
      </Dialog.Root>
      {featureTourOpen && (
        <Suspense fallback={null}>
          <FeatureTour
            onClose={() => setFeatureTourOpen(false)}
            onShowAll={() => { setFeatureTourOpen(false); setOnboardingError(''); setOnboardingOpen(true); }}
          />
        </Suspense>
      )}
      <TabHoverPreview aiLabelFor={aiHoverLabel} enabled={hoverTabPreviews} blocked={featureTourOpen || menuOpen || quickAccessOpen || overlayOpen || !!preview.target || sidebarResizing} scope={active.id} tabs={availableTabs} states={states} thumbnails={tabThumbnails} isAllowed={tab => !tab.archived && !lockedGroup(tab)} />
      {tabSwitcher.shown && (
        <TabSwitcher
          tabs={tabSwitcher.shown.tabs.filter((tab) =>
            switchableTabs.some((item) => item.id === tab.id)
          )}
          selectedId={tabSwitcher.shown.tabs[tabSwitcher.shown.index]?.id}
          thumbnails={tabThumbnails}
          states={states}
          onSelect={(tab) => {
            tabSwitcher.finish(false);
            select(tab);
          }}
          onHighlight={tabSwitcher.highlight}
          onCancel={() => tabSwitcher.finish(false)}
        />
      )}
      {preview.target && (previewItems.length > 0 || preview.target.kind === 'folder') && (
        <AnchoredTabPreview
          glass={translucentChrome}
          key={`${preview.target.kind}:${preview.target.id}`}
          target={preview.target}
          title={
            preview.target.kind === 'folder'
              ? active.folders.find(
                  (folder) => folder.id === preview.target?.id
                )?.name || 'Collection'
              : previewIndex.byId.get(preview.target.id)?.sessionName ||
                'Group tabs'
          }
          subtitle={
            preview.target.kind === 'session'
              ? previewIndex.byId.get(preview.target.id)?.sessionSlug
              : undefined
          }
          icon={
            preview.target.kind === 'session'
              ? previewIndex.byId.get(preview.target.id)?.sessionIconImage ||
                previewIndex.byId.get(preview.target.id)?.icon
              : undefined
          }
          group={
            preview.target.kind === 'session'
              ? previewIndex.byId.get(preview.target.id)
              : undefined
          }
          collection={
            preview.target.kind === 'folder'
              ? active.folders.find((folder) => folder.id === preview.target?.id)
              : undefined
          }
          onSelectGroup={
            preview.target.kind === 'session'
              ? () => {
                  if (!preview.target) return;
                  const item = previewIndex.byId.get(preview.target.id);
                  if (!item || lockedGroup(item)) return;
                  addToAI({ kind: 'group', id: aiGroupId(item) }, 'scope');
                  closePreview();
                }
              : undefined
          }
          onToggleFavorite={
            preview.target.kind === 'session'
              ? () => {
                  if (!preview.target) return;
                  const item = AppManager.getAll().find(
                    (tab) => tab.id === preview.target?.id && !tab.archived
                  );
                  if (!item || lockedGroup(item)) return;
                  AppManager.set(
                    moveGroupToSection(
                      AppManager.getAll(),
                      item.id,
                      item.favorite ? 'pinned' : 'favorites',
                      item.spaceId || 'default'
                    )
                  );
                  closePreview();
                }
              : undefined
          }
          onNotes={
            preview.target.kind === 'session'
              ? () => openPreviewPane('notes')
              : undefined
          }
          onDeveloper={
            preview.target.kind === 'session'
              ? () => openPreviewPane('developer')
              : undefined
          }
          onManageGroup={
            preview.target.kind === 'session'
              ? () => {
                  const item = AppManager.getAll().find(
                    (tab) => tab.id === preview.target?.id && !tab.archived
                  );
                  if (!item || lockedGroup(item)) return;
                  closePreview();
                  setEditingGroup(item);
                }
              : undefined
          }
          onEntryContextMenu={(id) => {
            const item = previewIndex.byId.get(id);
            if (!item) return;
            const isCollection = preview.target?.kind === 'folder';
            closePreview();
            if (isCollection) showGroupContextMenu(aiGroupId(item));
            else showTabContextMenu(id, false);
          }}
          onGroupContextMenu={
            preview.target.kind === 'session'
              ? () => {
                  if (!preview.target) return;
                  const item = previewIndex.byId.get(preview.target.id);
                  if (!item) return;
                  closePreview();
                  showGroupContextMenu(aiGroupId(item));
                }
              : undefined
          }
          tabs={appList}
          entries={previewEntries}
          aiLabelFor={id => {
            const tab = previewIndex.byId.get(id);
            return tab && aiHoverLabel(tab);
          }}
          activityFor={id => {
            const tab = previewIndex.byId.get(id);
            return tab && tabActivity(tab);
          }}
          selectedId={
            preview.target.kind === 'folder'
              ? tabGroups.find(
                  (item) => selected && groupKey(item) === groupKey(selected)
                )?.id || ''
              : selected?.id || ''
          }
          onEnter={preview.cancel}
          onLeave={preview.leave}
          onClose={preview.close}
          onBack={() => {
            if (preview.target?.parentFolder)
              preview.open({
                ...preview.target,
                kind: 'folder',
                id: preview.target.parentFolder,
                parentFolder: undefined,
                interaction: 'click',
              });
          }}
          onNewGroup={preview.target.kind === 'folder' ? () => {
            const folderId = preview.target?.id;
            if (!folderId || !active.folders.some(folder => folder.id === folderId)) return;
            closePreview();openNewGroup(active.id,{folderId});
          } : undefined}
          onManageCollection={preview.target.kind === 'folder' ? () => {
            const folder=active.folders.find(folder => folder.id === preview.target?.id);
            if (!folder) return;
            openCollectionSettings(folder);
          } : undefined}
          onNewTab={() => {
            const item =
              preview.target && previewIndex.byId.get(preview.target.id);
            if (item) openGroupTab(item);
          }}
          onRemove={(id) => {
            const item = previewIndex.byId.get(id);
            if (item) AppManager.update('id', id, { ...item, archived: true });
          }}
          onSelect={(id) => {
            const item = previewIndex.byId.get(id);
            if (!item) return;
            if (preview.target?.kind === 'folder') {
              if (item.groupDisplay === 'folder' || (!showHorizontalTabs && tabsForGroup(item).length > 1)) {
                const folder = preview.target;
                const browse = () => {
                  if (lockedGroup(item) || !folder.anchor.isConnected || SpaceManager.activeId() !== active.id) return;
                  preview.open({ ...folder, kind: 'session', id: item.id, parentFolder: folder.id, interaction: 'click' });
                };
                if (lockedGroup(item)) {
                  groupAccessAction('unlock', item).then(browse).catch(error => setMoveMessage(String(error)));
                } else browse();
                return;
              }
              selectGroup(item);
            } else select(item);
            preview.close();
          }}
        />
      )}
      <Dialog.Root
        open={!!deletingCollection}
        onOpenChange={(open) => {
          if (!open) setDeletingCollection(undefined);
        }}
      >
        <Dialog.Content maxWidth="480px">
          <Dialog.Title>Delete {deletingCollection?.name}?</Dialog.Title>
          <Dialog.Description>
            Keep the groups in the sidebar, or delete the collection and all its
            saved groups and tabs, including archived tabs. Deleting them cannot
            be undone.
          </Dialog.Description>
          <div className="collection-delete-actions">
            <Dialog.Close>
              <Button variant="soft" color="gray">
                Cancel
              </Button>
            </Dialog.Close>
            <Button variant="soft" onClick={() => deleteCollection(false)}>
              Keep groups
            </Button>
            <Button color="red" onClick={() => deleteCollection(true)}>
              Delete everything
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Root>
      <Dialog.Root open={folderDialog} onOpenChange={setFolderDialog}>
        <Dialog.Content maxWidth={editingFolder ? '560px' : '420px'}>
          <Dialog.Title>
            {editingFolder ? 'Manage collection' : 'New collection'}
          </Dialog.Title>
          <Dialog.Description>
            {`Group related tabs in ${active.name}.`}
          </Dialog.Description>
          <form
            className="tab-content"
            onSubmit={(event) => {
              event.preventDefault();
              saveCollection(false);
            }}
          >
            <div className="collection-editor-identity">
              <CollectionIconPicker value={folderIcon} onChange={setFolderIcon} />
              <TextField.Root
                required
                autoFocus
                aria-label="Collection name"
                placeholder="Project name…"
                value={folderName}
                onChange={(event) => setFolderName(event.target.value)}
              />
            </div>
            {editingFolder ? (
              <div className="collection-settings-actions">
                <Dialog.Close><Button type="button" variant="soft" color="gray">Cancel</Button></Dialog.Close>
                <ApplyButton disabled={!folderName.trim()} onApply={() => saveCollection(true)} />
                <Button type="submit" disabled={!folderName.trim()}>Save collection</Button>
              </div>
            ) : <Button type="submit">Create collection</Button>}
            {editingFolder && (
              <section
                className="collection-management-groups"
                aria-label="Collection groups"
              >
                <Heading size="3">Groups</Heading>
                <Text size="2" color="gray">
                  Choose each group’s presentation or open its settings to
                  customise its tabs and sessions.
                </Text>
                {(previewIndex.folders.get(editingFolder) || []).map((item) => (
                  <div className="collection-management-group" key={item.id}>
                    <GroupIcon item={item} tabs={appList} />
                    <strong>{item.sessionName || item.name}</strong>
                    <Button
                      type="button"
                      size="1"
                      variant="soft"
                      onClick={() => {
                        AppManager.set(
                          AppManager.getAll().map((tab) =>
                            (tab.spaceId || 'default') ===
                              (item.spaceId || 'default') &&
                            groupKey(tab) === groupKey(item)
                              ? {
                                  ...tab,
                                  groupDisplay:
                                    item.groupDisplay === 'folder'
                                      ? 'stack'
                                      : 'folder',
                                }
                              : tab
                          )
                        );
                      }}
                    >
                      {item.groupDisplay === 'folder'
                        ? 'Show as stack'
                        : 'Show as folder'}
                    </Button>
                    <Button
                      type="button"
                      size="1"
                      variant="ghost"
                      onClick={() => {
                        setFolderDialog(false);
                        setEditingGroup(item);
                      }}
                    >
                      Manage group
                    </Button>
                  </div>
                ))}
                {!(previewIndex.folders.get(editingFolder) || []).length && (
                  <Text size="2" color="gray">
                    No groups yet. Use the collection’s plus button to add one.
                  </Text>
                )}
                <Button
                  type="button"
                  color="red"
                  variant="soft"
                  onClick={() => {
                    const collection = active.folders.find(
                      (folder) => folder.id === editingFolder
                    );
                    if (collection)
                      setDeletingCollection({
                        ...collection,
                        spaceId: active.id,
                      });
                  }}
                >
                  Delete collection…
                </Button>
              </section>
            )}
          </form>
        </Dialog.Content>
      </Dialog.Root>
    </div>
  );
}
