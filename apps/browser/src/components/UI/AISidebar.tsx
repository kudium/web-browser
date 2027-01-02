import { developerProjectStore } from '../../browser/developerProjectStore';
import { browserWorkspaceId, engineWorkspaceMismatch } from '../../browser/aiEngines';
import { AIEngineProjectNotice, useAIEngineProject } from './AIEngineProjectNotice';
import { type PanelDockPosition } from '../../utils/panelDock';
import { AIActivityLog } from './AIActivityLog';
import type { SidebarMenuRequest, NotesScopeRequest } from '../../browser/sidebarActions';
import { nativeSidebarPage } from '../../utils/hooks/useSidebarPages';
import type { SidebarPageDocks } from '../../utils/hooks/useSidebarPageDocks';
import type { SidebarPageWidths } from '../../utils/hooks/useSidebarPageWidths';
import { SidebarPageColumns } from './SidebarPageColumns';
import type { BuiltinSidebarPage, SidebarPage } from '../../utils/hooks/useSidebarPages';
import { createElement, useCallback, useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  Settings2,
  Code2,
  ArrowUp,
  Hand,
  Play,
  Plus,
  X,
  FileText,
  ShieldCheck,
  Layers,
  Save,
  Trash2,
  ListTodo,
  RotateCcw,
  ScrollText,
} from 'lucide-react';
import { aiThinking, thinkingOptions } from '../../browser/aiThinking';
import { AIReplyChoices } from './AIReplyChoices';
import { AIThinkingSlider } from './AIThinkingSlider';
import { ChromeIconButton } from './ChromeIconButton';
import { Close as PopoverClose } from '@radix-ui/react-popover';
import { aiGroupContextPolicy, type AIGroupContextPolicy } from '../../browser/aiGroupContextPolicy';
import { AI_PROVIDERS, isLocalAIEndpoint, isAppleAIEndpoint, providerFor } from '../../browser/aiProviders';
import { AIProviderSelect } from './AIProviderSelect';
import { selectAIEngine } from '../../utils/selectAIEngine';
import { AI_ENGINES, aiEngine, aiProjectSetupError, type AIEngine } from '../../browser/aiEngines';
import { aiMessageDraft } from '../../browser/aiMessageDraft';
import type { AIContextWindow } from '../../browser/aiContextWindow';
import { SidebarPanelHost } from './SidebarPanelHost';
import type { RecentTabsSource } from './RecentTabsPanel';
import { AssistantPageHeader } from './AssistantPageHeader';
import { ChatDictation } from './ChatDictation';
import { AIComposerSuggestions } from './AIComposerSuggestions';
import { useProjectFileSuggestions } from '../../utils/hooks/useProjectFileSuggestions';
import { AISkill, skillCommands } from '../../browser/aiSkills';
import { StorageRecoveryAction } from './StorageRecoveryAction';
import { AIStarterActions } from './AIStarterActions';
import { AIWorkingTabsBadge, AIWorkingTab } from './AIWorkingTabsBadge';
import { useAIPagePreference } from '../../utils/useAIPagePreference';
import { useChatAutoScroll } from '../../utils/hooks/useChatAutoScroll';
import { NotesPage } from './NotesPage';
import { RenderErrorBoundary } from './RenderErrorBoundary';
import { ActivityPage } from './ActivityPage';
import { EmailPage } from './EmailPage';
import { AutofillPanel } from './AutofillPanel';
import { normalizeHostname } from '../../browser/email';
import { AssistantPanelHost, focusAssistantPanel, isAssistantPanelFloating } from './AssistantPanelHost';
import { useSidebarPageTabs } from './SidebarPageTabs';
import { SidebarPanels } from './SidebarPanels';
import { EMPTY_SIDEBAR_PANELS, SidebarPanelState } from '../../browser/sidebarPanels';
import { HistoryToolbar } from './HistorySidebarFrame';
import { AIChatSwitcher } from './AIChatSwitcher';
import type {
  AIConversationEvent,
  AIConversationRequest,
  AIConversationsState,
} from '../../browser/aiConversations';
import { aiReactionCaption, aiReactionDecision, aiReactionDecisionAnswer, aiReactionDecisionCaption, aiReactionPrompt, aiReactionProposal } from '../../browser/aiReactions';
/* Functional components use parameter defaults instead of deprecated defaultProps. */
/* eslint-disable react/require-default-props */
/* Attachment imports preserve order and report individual failures. */
/* eslint-disable no-await-in-loop, no-restricted-syntax */
import {
  AI_ATTACHMENT_BYTES,
  AI_ATTACHMENT_LIMIT,
  AIComposerAttachment,
  AIQueueState,
} from '../../browser/aiComposer';
import { GroupPicker } from './GroupPicker';
import { AIContextPicker } from './AIContextPicker';
import { GroupIcon } from './GroupIcon';
import { tabSnapshot } from '../../utils/tabSnapshot';
import type { IApp } from '../../types';
import {
  AI_CONTEXT_MIME,
  AI_CONTEXT_LIMIT,
  AIContextAttachment,
  AIContextReference,
  hookReference,
  validateAIContext,
} from '../../browser/aiContext';
import { AppIcon } from './AppIcon/AppIcon';
import { AIAccessStatus, AI_ACCESS_MODES } from '../../browser/aiPermissions';
import { AIGroup, aiGroupId, promptAIReferences } from '../../browser/aiGroups';
import { parseCollectionReference } from '../../browser/tabReferences';
import { eventBus } from '../../utils/EventBus';
import { EVENT_KEY } from '../../utils/constant';
import { AIReferencePicker } from './AIReferencePicker';
import { useHookSuggestions } from './useHookSuggestions';
import type { AIHookHint } from '../../browser/hookSession';
import { AIQuickPrompts, usePageHookHints } from './AIQuickPrompts';
import { AIMessage } from './AIMessage';
import { AIUsageDetails } from './AIUsageDetails';
import { AIExecutionDetails } from './AIExecutionDetails';
import { visibleAIStreamText } from '../../browser/aiSuggestions';
import { PanelOverlayContext } from './PanelDialog';
import { DeveloperSidebar } from './DeveloperSidebar';
import { AITasksPanel } from './AITasksPanel';
import { browser } from '../../browser/client';
import { lockedGroup, useGroupAccess } from '../../utils/groupAccess';
import type { MCPStatus } from '../../browser/mcp';
import { AI_DEFAULTS, AIEvent, AISettings } from '../../browser/ai';

const accessIcon = () => <ShieldCheck size={14} />;
const noPickerIcon = () => null;

export function AISidebar({
  workingTabs = [],
  onFocusWorkingTab,
  onStopWorkingTab,
  activeTabId,
  contextRequest,
  developerRequest = 0,
  terminalOpenRequest,
  menuPaneRequest,
  promptRequest,
  focusedTabId,
  focusedTabURL,
  onFocusTab,
  onTabContextMenu,
  onGroupContextMenu,
  onManageGroup,
  onOpenLink,
  visible = true,
  sidebarPanels = EMPTY_SIDEBAR_PANELS,
  sidebarPane,
  onSidebarPaneChange,
  onSidebarClose,
  openedPages,
  retainedPages = openedPages,
  layoutMode,
  onLayoutModeChange,
  activation,
  selectedPage,
  pageWidths,
  defaultPageWidth,
  maxPageAreaWidth,
  dockPosition,
  pageDocks,
  onPageDockChange,
  bottomTarget,
  leftTarget,
  topTarget,
  onReorder,
  onBalance,
  onResetLayout,
  onPageWidthsChange,
  onPageResizingChange,
  onPanelDraggingChange,
  deviceRequest,
  externalAutofillRequest = 0,
  externalRecentTabsRequest = 0,
  recentTabsSource,
}: {
  sidebarPanels?: SidebarPanelState;
  sidebarPane?: 'assistant' | 'tasks' | 'developer' | 'notes' | 'activity' | 'email' | 'panels';
  onSidebarPaneChange?: (page: SidebarPage) => void;
  onSidebarClose?: (page: SidebarPage) => void;
  openedPages?: readonly SidebarPage[];
  retainedPages?: readonly SidebarPage[];
  layoutMode?: import('../../utils/hooks/useSidebarPages').SidebarLayoutMode;
  onLayoutModeChange?: (mode: import('../../utils/hooks/useSidebarPages').SidebarLayoutMode) => void;
  activation?: number;
  selectedPage?: SidebarPage;
  pageWidths?: SidebarPageWidths;
  defaultPageWidth?: number;
  maxPageAreaWidth?: number;
  dockPosition?: PanelDockPosition;
  pageDocks?: SidebarPageDocks;
  onPageDockChange?: (page: SidebarPage, position: PanelDockPosition) => void;
  bottomTarget?: HTMLElement | null;
  leftTarget?: HTMLElement | null;
  topTarget?: HTMLElement | null;
  onReorder?: (page: SidebarPage, before?: SidebarPage) => void;
  onBalance?: (position: PanelDockPosition) => void;
  onResetLayout?: () => void;
  onPageWidthsChange?: (changes: SidebarPageWidths) => void;
  onPageResizingChange?: (resizing: boolean) => void;
  onPanelDraggingChange?: (dragging: boolean) => void;
  deviceRequest?: number;
  externalAutofillRequest?: number;
  externalRecentTabsRequest?: number;
  recentTabsSource?: RecentTabsSource;
  visible?: boolean;
  promptRequest?: { text: string; token: number; append?: boolean };
  workingTabs?: AIWorkingTab[];
  onFocusWorkingTab?: (id: string) => void;
  onStopWorkingTab?: (tab: AIWorkingTab) => Promise<void>;
  activeTabId?: string;
  focusedTabId?: string;
  focusedTabURL?: string;
  developerRequest?: number;
  terminalOpenRequest?: { groupId: string };
  menuPaneRequest?: SidebarMenuRequest;
  onFocusTab?: (id: string) => void;
  contextRequest?: {
    reference: AIContextReference;
    token: number;
    mode?: 'scope';
  };
  onTabContextMenu?: (id: string) => void;
  onGroupContextMenu?: (id: string) => void;
  onManageGroup?: (id: string) => void;
  onOpenLink?: (url: string, groupId: string | null) => boolean;
}) {
  const [overlayContainer, setOverlayContainer] = useState<HTMLElement | null>(
    null
  );
  const [historyOpen, setHistoryOpen] = useAIPagePreference(
    'historyOpen',
    false
  );
  const [historyPinned, setHistoryPinned] = useAIPagePreference(
    'historyPinned',
    false
  );
  useEffect(() => {
    if (!historyOpen || historyPinned) return undefined;
    // Native webpages live outside this document; their focus selects the tab.
    return browser.onTabRequest((request) => {
      if (request.action === 'select') setHistoryOpen(false);
    });
  }, [historyOpen, historyPinned, setHistoryOpen]);
  const historyToggle = useRef<HTMLButtonElement>(null);
  const closeHistory = () => {
    setHistoryOpen(false);
    requestAnimationFrame(() => historyToggle.current?.focus());
  };
  const [permissions, setPermissions] = useState<AIAccessStatus>({
    mode: 'standard',
    effectiveMode: 'standard',
    taskOnly: false,
  });
  const [storedGroups, setGroups] = useState<AIGroup[]>([]);
  const [groupId, setGroupId] = useState<string | null>(null);
  const scopeRevision = useRef(0);
  const [missingGroup, setMissingGroup] = useState<string | null>(null);
  const scopeUnavailable = groupId !== null && missingGroup === groupId;
  const [scopeReady, setScopeReady] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [savedPane, setSavedPane] = useAIPagePreference('pane', 'assistant');
  const pane = sidebarPane ?? savedPane;
  const setPane = onSidebarPaneChange ?? setSavedPane;
  const [autofillRequest, setAutofillRequest] = useState(0);
  const [recentTabsRequest, setRecentTabsRequest] = useState(0);
  const sharedTabs = layoutMode === 'single' && !!openedPages;
  const revealDevices = deviceRequest === undefined ? undefined : () => window.dispatchEvent(new Event("kudium-open-devices"));
  const pageTabs = useSidebarPageTabs({
    onOpenDevices: revealDevices,
    enabled: sharedTabs, pages: retainedPages || [], active: openedPages?.[0],
    state: sidebarPanels, devices: deviceRequest !== undefined, recent: !!recentTabsSource,
    open: onSidebarPaneChange || ((page) => {
      if (!page.startsWith('native-')) setSavedPane(page as BuiltinSidebarPage);
    }),
    close: onSidebarClose,
  });
  const closeSharedPanel = pageTabs.closeSelected || (() =>
    onSidebarClose ? onSidebarClose('panels') : setPane('assistant'));
  const [activityLogOpen, setActivityLogOpen] = useState(false);
  const pageOpen = (page: SidebarPage) => openedPages ? openedPages.includes(page) : pane === page;
  const chatShown = visible && pageOpen('assistant');

  const [showStats] = useAIPagePreference('showStats', true);
  const [notesScopeRequest, setNotesScopeRequest] = useState<
    NotesScopeRequest | undefined
  >();
  const handledMenuPaneRequest = useRef<number | undefined>(undefined);
  const handledDeveloperRequest = useRef(0);
  useEffect(() => {
    if (
      menuPaneRequest &&
      menuPaneRequest.token !== handledMenuPaneRequest.current
    ) {
      handledMenuPaneRequest.current = menuPaneRequest.token;
      if (menuPaneRequest.pane === 'notes' && (menuPaneRequest.notesScope || menuPaneRequest.creation)) {
        setNotesScopeRequest({
          scope: menuPaneRequest.notesScope || 'all',
          token: menuPaneRequest.token,
          action: menuPaneRequest.creation === 'chat' ? undefined : menuPaneRequest.creation,
        });
      }
      setPane(menuPaneRequest.pane);
      if (menuPaneRequest.activityLog) setActivityLogOpen(true);
      focusAssistantPanel(menuPaneRequest.pane);
    }
  }, [menuPaneRequest, setPane]);
  useEffect(() => {
    if (
      developerRequest &&
      developerRequest !== handledDeveloperRequest.current
    ) {
      handledDeveloperRequest.current = developerRequest;
      setPane('developer');
      focusAssistantPanel('developer');
    }
  }, [developerRequest, setPane]);
  const setShowTasks = useCallback(
    (value: boolean) => setPane(value ? 'tasks' : 'assistant'),
    [setPane]
  );
  const [settings, setSettings] = useState<AISettings>({
    ...AI_DEFAULTS,
    hasKey: false,
    remembered: false,
  });
  const engine = aiEngine(settings.engine);
  const activeModel = engine === 't3' ? settings.t3Model || 'T3 Code' : engine !== 'direct' ? settings.openCodeModel || 'OpenCode' : settings.model;
  const codeProvider = activeModel.includes('/') ? activeModel.slice(0,activeModel.indexOf('/')) : '';
  const aiConnected = engine !== 'direct' || settings.hasKey || isLocalAIEndpoint(settings.endpoint);
  const modelOptions = useMemo(() => [...new Set([activeModel, ...models.filter(model => engine === 'direct' || model.startsWith(`${codeProvider}/`))])]
    .map(model => ({ id: model, name: engine !== 'direct' ? model.slice(model.indexOf('/')+1) : model.replace(/^models\//, '') })), [activeModel, models, engine, codeProvider]);
  const providerSelectId = useId();
  const engineSelectId = useId();
  const [changingProvider, setChangingProvider] = useState(false);
  const directProviderChoices = [
    ...AI_PROVIDERS.filter(provider => provider.endpoint).map(provider => {
      const saved = settings.providers?.find(profile => providerFor(profile.endpoint) === provider.id);
      const endpoint = providerFor(settings.endpoint) === provider.id ? settings.endpoint : saved?.endpoint || provider.endpoint;
      return { id: endpoint, label: provider.label, disabled: endpoint !== settings.endpoint && !isLocalAIEndpoint(endpoint) && !saved?.hasKey };
    }),
    ...(settings.providers || [{endpoint:settings.endpoint,model:settings.model,hasKey:settings.hasKey,remembered:settings.remembered}])
      .filter(profile => providerFor(profile.endpoint) === 'custom')
      .map(profile => ({id:profile.endpoint,label:new URL(profile.endpoint).host,disabled:!profile.hasKey})),
  ];
  const providerChoices = engine !== 'direct' ? [...new Set(models.map(model => model.slice(0,model.indexOf('/'))).concat(codeProvider).filter(Boolean))]
    .map(id => ({id,label:engine === 't3' ? settings.engineProviders?.find(provider=>provider.id===id)?.label || id : id,disabled:false})) : directProviderChoices;
  const [external, setExternal] = useState<MCPStatus>();
  const [chatSkills, setChatSkills] = useState<AISkill[]>([]);
  const refreshSkills = () => {
    window.electron.ai
      .skills?.({ action: 'list' })
      .then(setChatSkills)
      .catch(() => setChatSkills([]));
  };
  useEffect(() => {
    refreshSkills();
  }, []);
  const [prompt, setPrompt] = useState('');
  const promptValue = useRef(prompt);
  promptValue.current = prompt;
  const [streamingText, setStreamingText] = useState('');
  const [attachments, setAttachments] = useState<AIComposerAttachment[]>([]);
  const [sentFiles, setSentFiles] = useState<AIComposerAttachment[]>([]);
  const [contexts, setContexts] = useState<AIContextAttachment[]>([]);
  const groupAccess = useGroupAccess();
  const allContextTabs = tabSnapshot() as IApp[];
  const contextTabs = allContextTabs.filter(
    (tab) => !lockedGroup(tab, groupAccess)
  );
  const lockedGroupIds = new Set(
    allContextTabs.filter((tab) => lockedGroup(tab, groupAccess)).map(aiGroupId)
  );
  const groups = storedGroups.filter(
    (group) =>
      groupAccess.ready && !groupAccess.error && !lockedGroupIds.has(group.id)
  );
  const collectionScope = groupId && parseCollectionReference(groupId);
  const collectionGroups = collectionScope ? new Set(contextTabs.filter(tab => tab.folderId === collectionScope.collection && (tab.spaceId || 'default') === collectionScope.space).map(aiGroupId)) : undefined;
  const blockedContext = groupId !== null && contexts.some(ref => collectionGroups ? !collectionGroups.has(ref.groupId) : ref.groupId !== groupId);
  const [attaching, setAttaching] = useState(false);
  const [dragging, setDragging] = useState(false);
  const attachmentRef = useRef<AIComposerAttachment[]>([]);
  attachmentRef.current = attachments;
  const selectedChatId = useRef<string | undefined>(undefined);
  // A round trip away from and back to the same chat also invalidates old work.
  const chatRevision = useRef(0);
  const savedDraft = useRef('');
  const [conflictingDraft, setConflictingDraft] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [externalBusy, setExternalBusy] = useState(false);
  const [chatReady, setChatReady] = useState(false);
  const submitting = useRef(false);
  const [queue, setQueue] = useState<AIQueueState>({
    messages: [],
    paused: false,
  });
  const [feedbackId, setFeedbackId] = useState<string>();
  const currentFeedbackId = useRef(feedbackId);
  currentFeedbackId.current = feedbackId;
  const [resumable, setResumable] = useState(false);
  const [events, setEvents] = useState<AIConversationEvent[]>([]);
  const followLog = useRef(true);
  const [chatState, setChatState] = useState<AIConversationsState>();
  const [changingChat, setChangingChat] = useState(false);
  const chatDrafts = useRef<
    Record<
      string,
      {
        prompt: string;
        saved: string;
        attachments: AIComposerAttachment[];
        contexts: AIContextAttachment[];
        sentFiles: AIComposerAttachment[];
      }
    >
  >({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const taskInput = useRef<HTMLTextAreaElement>(null);
  const showError = useCallback((reason: Error) => {
    const missing = /No handler registered for ['"]ai-(settings|run)['"]/.test(reason.message);
    // A missing optional IPC handler does not mean the chat service is down.
    if (missing) setUnavailable(true);
    setError(
      missing
        ? 'Restart Kudium Browser to connect the AI service.'
        : reason.message.replace(
            /^Error invoking remote method '[^']+': (Error: )?/,
            ''
          )
    );
  }, []);
  useEffect(() => {
    const revision = chatRevision.current;
    window.electron.ai.savedAttachments?.().then(files => {
      if (revision === chatRevision.current) setSentFiles(files);
    }).catch(showError);
  }, [showError]);
  const connect = useCallback(
    () =>
      window.electron.ai
        .settings()
        .then((value) => {
          setSettings(value);
          setUnavailable(false);
          setError('');
          return undefined;
        })
        .catch(showError)
        .finally(() => setConnecting(false)),
    [showError]
  );
  useEffect(() => {
    let mounted = true;
    const refresh = () => {
      if (!window.electron.ai.groups) return;
      const revision = ++scopeRevision.current;
      window.electron.ai
        .groups()
        .then((value) => {
          if (mounted && revision === scopeRevision.current) {
            setMissingGroup(value.unavailable ? value.groupId : null);
            setGroups(value.groups);
            setGroupId(value.groupId);
            setScopeReady(true);
          }
          return undefined;
        })
        .catch(showError);
    };
    refresh();
    const off =
      'ipcRenderer' in window.electron
        ? eventBus.on(EVENT_KEY.APP_LIST_UPDATE, refresh)
        : () => {};
    const scopeOff = window.electron.ai.onScope?.((next) => {
      setGroupId(next);
      refresh();
    });
    return () => {
      mounted = false;
      off();
      scopeOff?.();
    };
  }, [showError]);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const activeContextTabId = focusedTabId || activeTabId;
  const currentHostname = normalizeHostname(
    allContextTabs.find((tab) => tab.id === activeContextTabId)?.url
  );
  const activeContextGroup = groups.find((group) =>
    group.tabs.some((tab) => tab.id === activeContextTabId)
  );
  const activeContextGroupId = activeContextGroup?.id;
  const suggestionTab = scopeReady && activeContextGroup && (groupId === null ||
    (collectionScope ? collectionGroups?.has(activeContextGroup.id) : groupId === activeContextGroup.id))
    ? contextTabs.find(tab => tab.id === activeContextTabId && !tab.archived &&
      (!collectionScope || (tab.folderId === collectionScope.collection &&
        (tab.spaceId || 'default') === collectionScope.space)))
    : undefined;
  const suggestionURL = suggestionTab && ((focusedTabId && focusedTabURL) || suggestionTab.url) || '';
  const activeChatId = chatState?.selectedId;
  const chatVisible = (visible || isAssistantPanelFloating('assistant')) && pageOpen('assistant');
  const hookScope = JSON.stringify([activeChatId, groupId, suggestionTab?.id, suggestionURL, chatVisible]);
  const hookHints = usePageHookHints(hookScope, chatVisible ? suggestionTab?.id : undefined, suggestionURL);
  const slash = slashDismissed
    ? null
    : /(?:^|\s)\/([^\s]*)$/u.exec(prompt.slice(0, cursor));
  const referencedProjectGroup =
    contexts.length > 0
      ? groups.find((group) => group.id === contexts[0].groupId)
      : undefined;
  const projectGroup =
    groupId !== null
      ? groups.find((group) => group.id === groupId)
      : groups.find((group) =>
          group.tabs.some((tab) => tab.id === (focusedTabId || activeTabId))
        ) || referencedProjectGroup;
  const projectSourceId =
    projectGroup?.tabs.find((tab) => tab.id === (focusedTabId || activeTabId))
      ?.id || projectGroup?.tabs[0]?.id;
  const engineProject = useAIEngineProject(groupId === null ? undefined : projectSourceId, pageOpen('assistant'));
  const modelScope = engine === 'direct' ? undefined : engineProject.project?.path || groupId;
  useEffect(() => {
    let mounted = true;
    setModels([]);
    if (aiConnected && window.electron.ai.models) {
      window.electron.ai
        .models(engine !== 'direct' ? {engine} : undefined)
        .then((value) => {
          if (mounted) setModels(value);
          return undefined;
        })
        .catch(() => {});
    }
    return () => {
      mounted = false;
    };
  }, [settings.endpoint, engine, aiConnected, modelScope, permissions.effectiveMode]);
  const boundProject = chatState?.engineProject;
  // The group is known even while Developer loads the folder metadata.
  // Main validates the actual folder and binding for every submission.
  const [workspaceFailure, setWorkspaceFailure] = useState<{key: string; message: string}>();
  const workspaceKey = JSON.stringify([chatState?.selectedId, groupId]);
  const chatScope = boundProject?.groupId ?? chatState?.workspaceScope;
  const switchWorkspace = engine !== 'direct' && !!chatScope &&
    chatScope !== (groupId ?? browserWorkspaceId);
  const failedWorkspace = switchWorkspace && workspaceFailure?.key === workspaceKey;
  const folderMismatch = !engineProject.loading && !engineProject.error &&
    engineWorkspaceMismatch(boundProject, groupId, engineProject.project);
  const engineProjectBlocked = scopeUnavailable || (engine !== 'direct' &&
    (switchWorkspace || folderMismatch || engineProject.project?.available === false));
  const workspaceReason = scopeUnavailable
    ? 'Group unavailable. Choose a group.'
    : switchWorkspace
    ? failedWorkspace ? 'Retry opening the workspace.' : 'Opening workspace…'
    : 'Restore the linked folder to continue this chat.';
  let projectQuery = slash?.[1];
  try {
    if (projectQuery !== undefined) projectQuery = decodeURI(projectQuery);
  } catch {
    /* Incomplete path escape while typing. */
  }
  const projectFiles = useProjectFileSuggestions(projectSourceId, projectQuery);
  const mention = /(?:^|[\s(*_])@([\p{L}\p{N}_/-]*)$/u.exec(prompt.slice(0, cursor));
  const hookSuggestions = useHookSuggestions(
    hookScope, slash?.[1] ?? mention?.[1], groups, suggestionTab?.id, hookHints, storedGroups
  );
  const skillSuggestions = slash
    ? [
        ...hookSuggestions,
        ...skillCommands(chatSkills)
          .filter(
            (skill) =>
              skill.enabled &&
              skill.command.toLowerCase().includes(slash[1].toLowerCase())
          )
          .slice(0, 8)
          .map((skill) => ({ ...skill, kind: 'skill' as const })),
        ...projectFiles.entries.map((file) => ({
          id: `project:${file.path}`,
          command: `/${encodeURI(file.path)}${
            file.kind === 'folder' ? '/' : ''
          }`,
          name: file.name,
          description: `${file.kind === 'folder' ? 'Folder' : 'File'} · ${
            projectGroup?.name || 'Project'
          }`,
          kind: file.kind,
          path: file.path,
        })),
      ]
    : [];
  const attachHook = async (hook:AIHookHint) => {
    const tabId = hook.tabId || suggestionTab?.id;
    const group = groups.find(g=>g.tabs.some(t=>t.id===tabId));
    const tab = group?.tabs.find(t=>t.id===tabId);
    if(!group || !tab || !tabId) {
      setError('The hook’s tab changed. Choose a hook again.');
      return false;
    }
    const origin = hook.origin || new URL(suggestionURL).origin;
    if (hook.tabId && !tab.url.startsWith(origin+'/') && tab.url!==origin) {
      setError('The hook’s tab changed. Choose a hook again.');
      return false;
    }
    return addContext(JSON.stringify(hookReference({tabId, groupId:group.id, origin, hookId:hook.id})));
  };
  const attachTypedHook = async (hook: AIHookHint, start: number) => {
    const added = await attachHook(hook);
    if (!added || promptValue.current !== prompt) return;
    setPrompt(prompt.slice(0, start) + prompt.slice(cursor));
    setCursor(start);
    setMentionIndex(0);
    requestAnimationFrame(() => taskInput.current?.setSelectionRange(start, start));
  };
  const insertSkill = (item: typeof skillSuggestions[number]) => {
    if (!slash) return;
    const start = cursor - slash[1].length - 1;
    if (item.kind === 'hook') {
      void attachTypedHook(item.hook, start);
      return;
    }
    const { command } = item;
    const folder = item?.kind === 'folder';
    const insertion =
      item?.kind === 'file' && projectGroup
        ? `project file ${JSON.stringify(item.path)} in @${projectGroup.slug}`
        : command;
    const suffix = folder ? '' : ' ';
    setPrompt(
      `${prompt.slice(0, start)}${insertion}${suffix}${prompt.slice(cursor)}`
    );
    const position = start + insertion.length + suffix.length;
    setCursor(position);
    setMentionIndex(0);
    requestAnimationFrame(() => {
      taskInput.current?.focus();
      taskInput.current?.setSelectionRange(position, position);
    });
  };
  const browserMentions = mention && mention[1].split('/').length <= 2
    ? groups
        .flatMap<{
          reference: string;
          groupId: string;
          name: string;
          detail: string;
          icon: string;
          kind: 'tab' | 'group';
          id: string;
        }>((group) => {
          const [groupQuery, pageQuery] = mention[1].toLowerCase().split('/');
          if (!`${group.slug} ${group.name}`.toLowerCase().includes(groupQuery))
            return [];
          if (pageQuery !== undefined)
            return group.tabs
              .filter((page) =>
                `${page.name} ${page.slug}`.toLowerCase().includes(pageQuery)
              )
              .slice(0, 8)
              .map((page) => ({
                reference: `@${group.slug}/${page.slug}`,
                groupId: group.id,
                name: page.name,
                detail: group.name,
                icon: page.icon,
                kind: 'tab' as const,
                id: page.id,
              }));
          return [
            {
              reference: `@${group.slug}`,
              groupId: group.id,
              name: group.name,
              detail: group.tabs.length === 1 ? '1 tab' : `${group.tabs.length} tabs`,
              icon: group.tabs[0]?.icon,
              kind: 'group' as const,
              id: group.id,
            },
          ];
        })
        .slice(0, 8)
    : [];
  const hookMentions = mention ? hookSuggestions.map(item => ({
    ...item,
    reference: '@' + item.command.slice(1),
    detail: 'Hook · @' + item.command.slice(1),
  })) : [];
  // Keep group and tab completion first, with room for hooks even in large workspaces.
  const suggestions = [
    ...browserMentions.slice(0, 3),
    ...hookMentions,
    ...browserMentions.slice(3),
  ];
  const blockedMention = groups.find(
    (group) =>
      groupId !== null &&
      (collectionGroups ? !collectionGroups.has(group.id) : group.id !== groupId) &&
      promptAIReferences(prompt).some(
        (reference) => reference.split('/')[0] === group.slug
      )
  );
  const [engineGroupPickerOpen,setEngineGroupPickerOpen]=useState(false);
  const pendingProjectLink=useRef(false);
  const chooseEngineProjectGroup=useCallback((link:boolean)=>{pendingProjectLink.current=link;setEngineGroupPickerOpen(true);},[]);
  const engineGroupOpenChange=useCallback((open:boolean)=>{setEngineGroupPickerOpen(open);if(!open)pendingProjectLink.current=false;},[]);
  const changeScope = useCallback(
    async (next: string) => {
      const revision = chatRevision.current;
      try {
        const target = next === 'all' ? null : next;
        const id = selectedChatId.current;
        const value = id
          ? await window.electron.ai.groups(target, id)
          : await window.electron.ai.groups(target);
        if (revision !== chatRevision.current) return;
        setMissingGroup(value.unavailable ? value.groupId : null);
        setGroupId(value.groupId);
        setGroups(value.groups);
        return value;
      } catch (reason) {
        if (revision === chatRevision.current) showError(reason as Error);
      }
    },
    [showError]
  );
  const changeEngineScope=async(next:string)=>{
    const link=pendingProjectLink.current;pendingProjectLink.current=false;
    const value=await changeScope(next);
    if (value) setWorkspaceFailure(undefined);
    if(!link || !value || value.groupId===null)return;
    const source=value.groups.find(group=>group.id===value.groupId)?.tabs[0]?.id;
    if(!source)return;
    try {
      const current=await window.electron.siteDeveloper.project(source,'get');
      const project=current?.available?current:await window.electron.siteDeveloper.project(source,'link');
      if(project)developerProjectStore.set(source,project);
    }catch(reason){showError(reason as Error);}
  };
  const thinkingChoices = thinkingOptions(settings.endpoint, settings.model);
  const selectedThinking =
    thinkingChoices.find((option) => option.id === settings.thinking) ||
    thinkingChoices[0];
  const changeThinking = async (value: string) => {
    try {
      setSettings(
        await window.electron.ai.settings({
          endpoint: settings.endpoint,
          model: settings.model,
          remember: settings.remembered,
          thinking: aiThinking(value),
        })
      );
    } catch (reason) {
      showError(reason as Error);
    }
  };
  const changeRichResponses = async (enabled: boolean) => {
    try {
      setSettings(await window.electron.ai.settings({endpoint:settings.endpoint,model:settings.model,
        remember:settings.remembered,richResponses:enabled}));
    } catch(reason) { showError(reason as Error); }
  };
  const changeGroupContextPolicy = async (groupContextPolicy: AIGroupContextPolicy) => {
    try {
      setSettings(await window.electron.ai.settings({ endpoint: settings.endpoint, model: settings.model,
        remember: settings.remembered, groupContextPolicy }));
    } catch (reason) { showError(reason as Error); }
  };
  const changeContextWindow = async (contextWindow: AIContextWindow) => {
    try {
      setSettings(
        await window.electron.ai.settings({
          endpoint: settings.endpoint,
          model: settings.model,
          remember: settings.remembered,
          contextWindow,
        }),
      );
    } catch (reason) {
      showError(reason as Error);
    }
  };
  const changeModel = async (model: string) => {
    try {
      setSettings(
        await window.electron.ai.settings({
          endpoint: settings.endpoint,
          model:engine !== 'direct' ? settings.model : model,
          ...(engine !== 'direct' ? {[engine === 't3' ? 't3Model' : 'openCodeModel']:model.includes('/') ? model : `${codeProvider}/${model}`} : {}),
          remember: settings.remembered,
        })
      );
    } catch (reason) {
      showError(reason as Error);
    }
  };
  const changeProvider = async (endpoint: string) => {
    if (engine !== 'direct') {
      const model = models.find(item => item.startsWith(`${endpoint}/`));
      if (model) await changeModel(model);
      return;
    }
    if (endpoint === settings.endpoint || changingProvider) return;
    setChangingProvider(true);
    try {
      const saved = settings.providers?.find(profile => profile.endpoint === endpoint);
      const provider = AI_PROVIDERS.find(item => item.id === providerFor(endpoint));
      let model = saved?.model || provider?.model || '';
      if (!model && isLocalAIEndpoint(endpoint)) model = (await window.electron.ai.models({ endpoint }))[0] || '';
      if (!model) throw new Error('No models are installed for this provider. Add one in AI Settings.');
      setSettings(await window.electron.ai.settings({ endpoint, model }));
    } catch (reason) { showError(reason as Error); }
    finally { setChangingProvider(false); }
  };
  const changeEngine = async (next: AIEngine) => {
    if (next === engine || changingProvider) return;
    setChangingProvider(true);
    try {
      const selected = await selectAIEngine(settings, next);
      setSettings(selected.settings);
    } catch (reason) { showError(reason as Error); }
    finally { setChangingProvider(false); }
  };
  useEffect(() => {
    let mounted = true;
    window.electron.ai
      .permissions?.()
      .then((value) => {
        if (mounted) setPermissions(value);
        return undefined;
      })
      .catch(showError);
    const off = window.electron.ai.onPermissions?.(setPermissions);
    return () => {
      mounted = false;
      off?.();
    };
  }, [showError]);
  useEffect(() => {
    if (!window.electron.ai.queue) return undefined;
    let mounted = true;
    let received = false;
    const off = window.electron.ai.onQueue?.((state) => {
      if (state.conversationId && state.conversationId !== selectedChatId.current) return;
      received = true;
      setQueue(state);
      if (state.started) setEvents((previous) => [...previous, state.started!]);
    });
    window.electron.ai
      .queue()
      .then((state) => {
        if (mounted && !received && (!state.conversationId || state.conversationId === selectedChatId.current)) setQueue(state);
        return undefined;
      })
      .catch(showError);
    return () => {
      mounted = false;
      off?.();
    };
  }, [showError]);
  const changeQueue = async (
    request: Parameters<typeof window.electron.ai.queue>[0]
  ) => {
    const revision = chatRevision.current;
    try {
      const next = await window.electron.ai.queue(request, activeChatId);
      if (revision === chatRevision.current && (!next.conversationId || next.conversationId === activeChatId))
        setQueue(next);
    } catch (reason) {
      if (revision === chatRevision.current) showError(reason as Error);
    }
  };
  const refreshChats = () => {
    window.electron.ai
      .conversations?.({ action: 'list' })
      .then(next => {
        if (next.selectedId === selectedChatId.current) setChatState(next);
      })
      .catch(showError);
  };
  useEffect(() => {
    const deletion = chatState?.undoDeletion;
    if (!deletion) return undefined;
    const timer = setTimeout(() => {
      delete chatDrafts.current[deletion.id];
      setChatState((state) =>
        state?.undoDeletion?.id === deletion.id
          ? { ...state, undoDeletion: undefined }
          : state
      );
    }, Math.max(0, deletion.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [chatState?.undoDeletion]);
  const rememberDraft = () => {
    if (!chatState || chatState.selectedId !== selectedChatId.current) return;
    chatDrafts.current[chatState.selectedId] = {
      prompt,
      saved: savedDraft.current,
      attachments,
      contexts,
      sentFiles,
    };
  };
  const restoreChat = (next: AIConversationsState) => {
    chatRevision.current++;
    setAttaching(false);
    submitting.current = false;
    if (next.groupId !== undefined) {
      scopeRevision.current++;
      setGroupId(next.groupId);
    }
    setWorkspaceFailure(undefined);
    selectedChatId.current = next.selectedId;
    setChatState(next);
    setBusy(!!next.busy);
    setFeedbackId(next.feedbackId);
    setStreamingText(visibleAIStreamText(next.streamingText || ''));
    setQueue(next.queue || {messages:[],paused:false});
    followLog.current = true;
    setEvents(next.history);
    const cached = chatDrafts.current[next.selectedId];
    // A cached copy is useful only for edits that haven't reached the store.
    // A clean cache must never supersede a newer draft from another window.
    const edited = cached && cached.prompt !== cached.saved && cached.prompt !== next.draft;
    const conflict = edited && cached.saved !== next.draft;
    savedDraft.current = conflict ? cached.saved : next.draft;
    setConflictingDraft(conflict ? next.draft : undefined);
    setPrompt(edited ? cached.prompt : next.draft);
    setAttachments(cached?.attachments || []);
    setContexts(cached?.contexts || []);
    setSentFiles(cached?.sentFiles || []);
    setResumable(
      next.conversations.find((chat) => chat.id === next.selectedId)
        ?.paused || false
    );
    setError('');
    setNotice('');
  };
  const receiveChat = useEffectEvent((next: AIConversationsState) => {
    if (next.selectedId === selectedChatId.current) {
      if (conflictingDraft === undefined && promptValue.current === savedDraft.current) {
        savedDraft.current = next.draft;
        setPrompt(next.draft);
      }
      setChatState(next);
      return;
    }
    rememberDraft();
    restoreChat(next);
  });
  const checkDraftConflict = useCallback(async (reason: Error) => {
    if (!reason.message.includes('draft changed in another window')) return false;
    const revision = chatRevision.current;
    const current = await window.electron.ai.conversations({ action: 'list' }).catch(() => undefined);
    if (revision !== chatRevision.current) return true;
    if (!current || current.selectedId !== selectedChatId.current) return false;
    setConflictingDraft(current.draft);
    return true;
  }, []);
  const updateChatMetadata = async (request: AIConversationRequest) => {
    const revision = chatRevision.current;
    try {
      const next = await window.electron.ai.conversations(request);
      if (revision === chatRevision.current && next.selectedId === selectedChatId.current)
        setChatState(next);
    } catch (reason) {
      if (revision === chatRevision.current) showError(reason as Error);
    }
  };
  const changeChat = async (request: AIConversationRequest) => {
    if (changingChat || !chatState) return;
    if (request.action === 'select' && request.id === chatState.selectedId)
      return;
    if (request.action === 'rename' || request.action === 'reorder') {
      return updateChatMetadata(request);
    }
    if (attaching || (request.action !== 'select' && request.action !== 'create' && (busy || queue.messages.length))) return;
    rememberDraft();
    setChangingChat(true);
    try {
      const next = await window.electron.ai.conversations({
        ...request,
        fromId: chatState.selectedId,
        ...(conflictingDraft === undefined && prompt !== savedDraft.current ? { draft: prompt, expectedDraft: savedDraft.current } : {}),
      } as AIConversationRequest);
      if (selectedChatId.current === chatState.selectedId) restoreChat(next);
    } catch (reason) {
      if (selectedChatId.current !== chatState.selectedId) return;
      if (await checkDraftConflict(reason as Error)) return;
      if (request.action !== 'workspace') {
        showError(reason as Error);
      } else if (selectedChatId.current === request.id) {
        // Another window may already have completed this switch. Reconcile
        // once without replaying the request or submitting the draft.
        const revision = scopeRevision.current;
        const current = await window.electron.ai.conversations({ action: 'list' }).catch(() => undefined);
        if (selectedChatId.current !== request.id) return;
        if (current && current.selectedId !== request.id) {
          restoreChat(current);
          return;
        }
        if (current && revision === scopeRevision.current && current.groupId !== undefined) {
          setGroupId(current.groupId);
          setChatState(current);
        }
        const message = (reason as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
        const target = groupId === null ? 'All groups' : groups.find(group => group.id === groupId)?.name;
        setWorkspaceFailure({
          key: workspaceKey,
          message: message === 'Chat or scope changed. Try again.'
            ? `Couldn’t open ${target || 'the workspace'}. Your draft is still in this chat.`
            : message,
        });
      }
    } finally {
      setChangingChat(false);
    }
  };
  const assistantOpen = pageOpen('assistant');
  useEffect(() => {
    if (!switchWorkspace) {
      setWorkspaceFailure(undefined);
      return;
    }
    if (conflictingDraft !== undefined || !scopeReady || scopeUnavailable || !chatState || changingChat || busy || attaching ||
        queue.messages.length || feedbackId || !assistantOpen || failedWorkspace) return;
    void changeChat({ action: 'workspace', id: chatState.selectedId, groupId });
  }, [switchWorkspace, conflictingDraft, scopeReady, scopeUnavailable, chatState?.selectedId, groupId, changingChat,
    busy, attaching, queue.messages.length, feedbackId, assistantOpen, failedWorkspace]);
  const handledFocusChat = useRef<number | undefined>(undefined);
  useEffect(() => {
    const id = menuPaneRequest?.conversationId;
    if (!id || !chatState || handledFocusChat.current === menuPaneRequest.token) return;
    if (changingChat || attaching) return;
    handledFocusChat.current = menuPaneRequest.token;
    if (!chatState.conversations.some(chat => chat.id === id)) {
      setNotice('This conversation is no longer available.');
      return;
    }
    setHistoryOpen(false);
    if (chatState.selectedId !== id) {
      void changeChat({action:'select', id});
    }
    followLog.current = true;
    requestAnimationFrame(() => log.current?.scrollTo({top:log.current.scrollHeight}));
  }, [menuPaneRequest, chatState, changingChat, attaching, busy, queue.messages.length, setHistoryOpen]);
  const handledCreateChat = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (
      menuPaneRequest?.creation !== 'chat' ||
      !chatReady ||
      !chatState ||
      handledCreateChat.current === menuPaneRequest.token
    )
      return;
    handledCreateChat.current = menuPaneRequest.token;
    if (changingChat || attaching) {
      setNotice('Finish attaching files before starting a new chat.');
      return;
    }
    void changeChat({ action: 'create' });
  }, [
    menuPaneRequest,
    chatReady,
    chatState,
    changingChat,
    busy,
    attaching,
    queue.messages.length,
    changeChat,
  ]);
  const changePermissions = (mode: string) =>
    window.electron.ai
      .permissions(mode as AIAccessStatus['mode'])
      .then(setPermissions)
      .catch(showError);
  const log = useRef<HTMLDivElement>(null);
  const emptyChat = !events.length && !streamingText && !error && !notice && !failedWorkspace && conflictingDraft === undefined;
  useChatAutoScroll(
    log,
    followLog,
    isAssistantPanelFloating('assistant') || (visible && pageOpen('assistant')),
    chatState?.selectedId,
    changingChat
  );
  useEffect(() => {
    connect();
    window.electron.ai
      .mcpStatus()
      .then(setExternal)
      .catch(() => {});
    const externalCleanup = window.electron.ai.onMCP(setExternal);
    let mounted = true;
    let receivedEvent = false;
    window.electron.ai
      .conversations?.({ action: 'list' })
      .then((value) => {
        if (!mounted || selectedChatId.current && selectedChatId.current !== value.selectedId) return undefined;
        selectedChatId.current = value.selectedId;
        savedDraft.current = value.draft;
        setChatState(value);
        if (value.busy !== undefined) setBusy(value.busy);
        if (value.streamingText !== undefined) setStreamingText(visibleAIStreamText(value.streamingText));
        if (value.queue) setQueue(value.queue);
        if (value.feedbackId) setFeedbackId(value.feedbackId);
        if (!receivedEvent) setEvents(value.history);
        setPrompt((current) => current || value.draft);
        return undefined;
      })
      .catch(showError);
    const chatsCleanup = window.electron.ai.onConversations?.(receiveChat);
    const feedbackByAgent = new Map<string, string>();
    const currentFeedback = () => feedbackByAgent.get(`chat:${selectedChatId.current}`) || feedbackByAgent.get('builtin') || [...feedbackByAgent].find(([owner]) => !owner.startsWith('chat:') && owner !== 'builtin')?.[1];
    const activeExternalAgents = new Set<string>();
    const eventsCleanup = window.electron.ai.onEvent((event) => {
      if (event.source === 'external' && ['status', 'done', 'handoff'].includes(event.type)) {
        const owner = event.agentId || 'external';
        if (event.type === 'status') activeExternalAgents.add(owner);
        else activeExternalAgents.delete(owner);
        setExternalBusy(activeExternalAgents.size > 0);
      }
      if (event.type === 'activity' || event.type === 'attention') return;
      if (event.source !== 'external' && event.conversationId && event.conversationId !== selectedChatId.current) return;
      // External controllers own their own status and completion. Their
      // requests must not clear the built-in model's stream or busy state.
      if (event.source === 'external' && ['status', 'done', 'partial'].includes(event.type)) return;
      if (event.type === 'feedback') {
        const owner = event.agentId || 'builtin';
        if (event.feedbackId) feedbackByAgent.set(owner, event.feedbackId);
        else feedbackByAgent.delete(owner);
        setFeedbackId(currentFeedback());
        return;
      }
      if (event.type === 'partial') {
        setStreamingText(visibleAIStreamText(event.text));
        return;
      }
      if (event.source !== 'external' && ['message', 'error', 'handoff', 'done'].includes(event.type))
        setStreamingText('');
      receivedEvent = true;
      if (event.type === 'status') { setChatReady(true); setBusy(true); }
      if (
        event.source !== 'external' &&
        (event.type === 'error' || event.type === 'handoff')
      )
        setResumable(!!event.resumable);
      if (event.type === 'done') {
        setChatReady(true);
        setBusy(false);
        if (event.source !== 'external') setResumable(!!event.resumable);
      } else
        setEvents((previous) => [
          ...(event.type === 'status'
            ? previous.filter((item) => item.type !== 'status')
            : previous),
          event,
        ]);
    });
    window.electron.ai
      .taskStatus()
      .then((status) => {
        if (!mounted) return undefined;
        setChatReady(true);
        if (receivedEvent || (status.conversationId && status.conversationId !== selectedChatId.current)) return undefined;
        setBusy(status.busy);
        setExternalBusy(!!status.externalBusy);
        for (const activity of status.activities || []) {
          if (activity.feedbackId) feedbackByAgent.set(activity.agentId, activity.feedbackId);
        }
        if (status.feedbackId) feedbackByAgent.set('builtin', status.feedbackId);
        setFeedbackId(currentFeedback());
        setResumable(status.resumable);
        if (status.history?.length) setEvents(status.history);
        const { reason } = status;
        if (reason && !status.history?.some((event) => event.text === reason))
          setEvents((previous) => [
            ...previous,
            { type: 'handoff', text: reason },
          ]);
        return undefined;
      })
      .catch(showError);
    const settingsCleanup = window.electron.ai.onSettings(setSettings);
    return () => {
      mounted = false;
      chatsCleanup?.();
      eventsCleanup();
      settingsCleanup();
      externalCleanup();
    };
  }, [connect, showError]);
  useEffect(() => {
    if (followLog.current) log.current?.scrollTo({ top: emptyChat ? 0 : log.current.scrollHeight });
  // Replies that arrived while Chat was hidden are drawn when it is shown again.
  }, [events, streamingText, error, notice, emptyChat, failedWorkspace, conflictingDraft, chatShown]);
  const saveDraft = useCallback(async (id: string, draft: string) => {
    if (id !== selectedChatId.current || draft === savedDraft.current) return;
    const revision = chatRevision.current;
    try {
      await window.electron.ai.conversations({
        action: 'draft', id, draft, expectedDraft: savedDraft.current,
      });
      if (revision === chatRevision.current) savedDraft.current = draft;
    } catch (reason) {
      if (revision === chatRevision.current && !(await checkDraftConflict(reason as Error)))
        showError(reason as Error);
    }
  }, [showError, checkDraftConflict]);
  useEffect(() => {
    if (!activeChatId || changingChat || conflictingDraft !== undefined || prompt === savedDraft.current) return;
    const timer = setTimeout(() => void saveDraft(activeChatId, prompt), 400);
    return () => clearTimeout(timer);
  }, [prompt, activeChatId, changingChat, conflictingDraft, saveDraft]);
  const pendingQuestion = feedbackId ? [...events].reverse().find((event): event is AIEvent => event.type === 'message' && event.feedbackId === feedbackId) : undefined;
  const pendingDecision = !!pendingQuestion?.messageId && pendingQuestion.source !== 'external' && !!chatState?.selectedId && aiReactionDecision(pendingQuestion, feedbackId);
  const latestReply = [...events]
    .reverse()
    .find(
      (event) =>
        event.type === 'message' ||
        event.type === 'user' ||
        event.type === 'error'
    );
  const latestAction = [...events]
    .reverse()
    .find((event) => event.type === 'status');
  const latestRunError = [...events]
    .reverse()
    .find((event) => event.type === 'error' || event.type === 'user');
  const retryTask = async () => {
    if (
      busy ||
      changingChat ||
      attaching ||
      !aiConnected ||
      unavailable ||
      submitting.current ||
      engineProjectBlocked
    )
      return;
    if (resumable) {
      await continueTask();
      return;
    }
    const request = [...events]
      .reverse()
      .find((event) => event.type === 'user');
    if (!request || request.type !== 'user') return;
    const revision = chatRevision.current;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const accepted = await window.electron.ai.run({
        conversationId: activeChatId,
        ...(activeChatId ? { groupId } : {}),
        prompt: request.text,
        attachmentIds: request.attachments?.map((file) => file.id) || [],
        contextReferences:
          request.contexts?.map(({ kind, id }) => ({ kind, id })) || [],
      });
      if (revision === chatRevision.current && accepted === false) setBusy(false);
    } catch (reason) {
      if (revision !== chatRevision.current) return;
      setBusy(false);
      showError(reason as Error);
    } finally {
      if (revision === chatRevision.current) submitting.current = false;
    }
  };
  const openSettings = () =>
    window.electron.ai.openPreferences().catch(showError);
  const continueTask = async () => {
    const revision = chatRevision.current;
    if (changingChat || scopeUnavailable) return false;
    if (busy || !aiConnected || unavailable) return false;
    setBusy(true);
    setError('');
    try {
      await window.electron.ai.resume(activeChatId);
      if (revision !== chatRevision.current) return false;
      setResumable(false);
      return true;
    } catch (reason) {
      if (revision !== chatRevision.current) return false;
      setBusy(false);
      showError(reason as Error);
      return false;
    }
  };
  useEffect(
    () => () => {
      [
        ...new Map(
          [
            ...attachmentRef.current,
            ...Object.values(chatDrafts.current).flatMap(
              (draft) => draft.attachments
            ),
          ].map((file) => [file.id, file])
        ).values(),
      ].forEach((file) => {
        window.electron.ai.removeAttachment?.(file.id).catch(() => {});
      });
    },
    []
  );
  useEffect(() => {
    const input = taskInput.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(feedbackId ? 96 : 160, Math.max(feedbackId ? 42 : engine !== 'direct' ? 36 : 52, input.scrollHeight))}px`;
  }, [prompt, chatShown, feedbackId, engine]);
  const handledPromptRequest = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (
      !promptRequest ||
      changingChat ||
      handledPromptRequest.current === promptRequest.token
    )
      return undefined;
    handledPromptRequest.current = promptRequest.token;
    setPane('assistant');
    focusAssistantPanel('assistant');
    const nextPrompt =
      promptRequest.append && promptValue.current
        ? `${promptValue.current}\n\n${promptRequest.text}`
        : promptRequest.text;
    setPrompt(nextPrompt);
    setCursor(nextPrompt.length);
    const frame = requestAnimationFrame(() => {
      taskInput.current?.focus();
      taskInput.current?.setSelectionRange(
        nextPrompt.length,
        nextPrompt.length
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [promptRequest, changingChat, setPane]);
  const pickAttachments = async () => {
    if (attaching || busy) return;
    const revision = chatRevision.current;
    setAttaching(true);
    setError('');
    try {
      const result = await window.electron.ai.pickAttachments(selectedChatId.current);
      if (revision !== chatRevision.current) {
        result.attachments.forEach(file => window.electron.ai.removeAttachment(file.id).catch(() => {}));
        return;
      }
      setAttachments((previous) => [...previous, ...result.attachments]);
      if (result.errors.length) setError(result.errors.join('\n'));
    } catch (reason) {
      if (revision === chatRevision.current) showError(reason as Error);
    } finally {
      if (revision === chatRevision.current) {
        setAttaching(false);
        taskInput.current?.focus();
      }
    }
  };
  const addFiles = async (files: File[]) => {
    const revision = chatRevision.current;
    if (attaching || busy) return;
    setShowTasks(false);
    setAttaching(true);
    setDragging(false);
    setError('');
    const errors: string[] = [];
    for (const file of files.slice(0, AI_ATTACHMENT_LIMIT)) {
      try {
        if (file.size > AI_ATTACHMENT_BYTES)
          throw new Error('Choose a file up to 20 MB.');
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (revision !== chatRevision.current) return;
        const added = await window.electron.ai.addAttachment(file.name, bytes, activeChatId);
        if (revision !== chatRevision.current) {
          void window.electron.ai.removeAttachment(added.id).catch(() => {});
          return;
        }
        setAttachments((previous) => [...previous, added]);
      } catch (reason) {
        if (revision !== chatRevision.current) return;
        errors.push(`${file.name}: ${(reason as Error).message}`);
      }
    }
    if (files.length > AI_ATTACHMENT_LIMIT)
      errors.push('Attach up to 8 files.');
    if (errors.length) setError(errors.join('\n'));
    setAttaching(false);
  };
  const addContext = useCallback(
    async (payload: string) => {
      const revision = chatRevision.current;
      if (attaching) return;
      setShowTasks(false);
      setAttaching(true);
      setError('');
      try {
        const reference = validateAIContext(JSON.parse(payload));
        const added = await window.electron.ai.attachContext(reference);
        if (revision !== chatRevision.current) return false;
        const alreadyIncluded = contexts.some(
          (ref) =>
            (ref.kind === added.kind && ref.id === added.id) ||
            (added.kind !== 'hook' && ref.kind === 'group' && ref.id === added.groupId)
        );
        const retained = contexts.filter(
          (ref) => ref.kind === 'hook' || added.kind !== 'group' || ref.groupId !== added.id
        );
        if (!alreadyIncluded && retained.length >= AI_CONTEXT_LIMIT)
          throw new Error('Attach up to 8 tabs, groups or hooks.');
        setContexts((previous) => {
          // A group already includes its pages. Keep one reference per target.
          if (
            previous.some(
              (ref) =>
                (ref.kind === added.kind && ref.id === added.id) ||
                (added.kind !== 'hook' && ref.kind === 'group' && ref.id === added.groupId)
            )
          )
            return previous;
          const next = previous.filter(
            (ref) => ref.kind === 'hook' || added.kind !== 'group' || ref.groupId !== added.id
          );
          return [...next, added];
        });
        taskInput.current?.focus();
        return true;
      } catch (reason) {
        if (revision === chatRevision.current) showError(reason as Error);
        return false;
      } finally {
        if (revision === chatRevision.current) setAttaching(false);
      }
    },
    [attaching, contexts, showError, setShowTasks]
  );
  const attachSuggestionTab = () => {
    if (suggestionTab && !contexts.some(ref =>
      (ref.kind === 'tab' && ref.id === suggestionTab.id) ||
      (ref.kind === 'group' && ref.id === activeContextGroupId)
    )) void addContext(JSON.stringify({kind:'tab',id:suggestionTab.id}));
  };
  const insertMention = (selected: typeof suggestions[number]) => {
    if (!mention) return;
    const start = cursor - mention[1].length - 1;
    if (selected.kind === 'hook') {
      void attachTypedHook(selected.hook, start);
      return;
    }
    const { reference } = selected;
    const next = `${prompt.slice(0, start)}${reference} ${prompt.slice(
      cursor
    )}`;
    setPrompt(next);
    addContext(JSON.stringify({ kind: selected.kind, id: selected.id }));
    setCursor(start + reference.length + 1);
    setMentionIndex(0);
    requestAnimationFrame(() => {
      taskInput.current?.focus();
      taskInput.current?.setSelectionRange(
        start + reference.length + 1,
        start + reference.length + 1
      );
    });
  };
  const handledRequest = useRef<number | undefined>(undefined);
  const contextFocusFrame = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      if (contextFocusFrame.current !== undefined)
        cancelAnimationFrame(contextFocusFrame.current);
    },
    []
  );
  useEffect(() => {
    if (
      attaching ||
      !contextRequest ||
      handledRequest.current === contextRequest.token
    )
      return;
    handledRequest.current = contextRequest.token;
    if (
      contextRequest.mode === 'scope' &&
      contextRequest.reference.kind === 'group'
    ) {
      setPane('assistant');
      changeScope(contextRequest.reference.id);
      if (contextFocusFrame.current !== undefined)
        cancelAnimationFrame(contextFocusFrame.current);
      contextFocusFrame.current = requestAnimationFrame(() => {
        contextFocusFrame.current = undefined;
        focusAssistantPanel('assistant');
        taskInput.current?.focus();
      });
      return undefined;
    }
    addContext(JSON.stringify(contextRequest.reference));
    return undefined;
  }, [contextRequest, attaching, addContext, changeScope, setPane]);
  // A tab can provide context without changing the engine's working directory.
  const engineScope = engine === 'direct' ? undefined : groupId;
  const autoContext = useRef<{ chatId: string; tabId: string } | undefined>(undefined);
  const freshChat =
    !!chatState &&
    !chatState.history.length &&
    !events.length &&
    !busy &&
    !resumable &&
    !changingChat;
  useEffect(() => {
    if (
      connecting ||
      !scopeReady ||
      scopeUnavailable ||
      !freshChat ||
      !activeChatId ||
      !activeContextGroupId ||
      !activeContextTabId ||
      attaching
    )
      return undefined;
    const chatId = activeChatId;
    const tabId = activeContextTabId;
    if (engineScope && engineScope !== activeContextGroupId) {
      const previous = autoContext.current;
      if (previous?.chatId === chatId) {
        autoContext.current = undefined;
        setContexts(current => current.filter(ref =>
          ref.kind !== 'tab' || ref.id !== previous.tabId || ref.groupId === engineScope
        ));
      }
      return undefined;
    }
    if (
      autoContext.current?.chatId === chatId &&
      autoContext.current.tabId === tabId
    )
      return undefined;
    let cancelled = false;
    const previous = autoContext.current;
    const assign = async () => {
      try {
        if (engineScope === undefined) {
          const value = await window.electron.ai.groups(activeContextGroupId, chatId);
          if (cancelled) return;
          setGroupId(value.groupId);
          setGroups(value.groups);
        }
        const tab = await window.electron.ai.attachContext({
          kind: 'tab',
          id: tabId,
        });
        if (cancelled) return;
        autoContext.current = { chatId, tabId };
        setContexts((current) =>
          [
            ...current.filter(
              (ref) =>
                !(
                  ref.kind === 'tab' &&
                  (ref.id === tabId ||
                    (previous?.chatId === chatId && ref.id === previous.tabId))
                )
            ),
            tab,
          ].slice(0, AI_CONTEXT_LIMIT)
        );
      } catch (reason) {
        if (!cancelled) showError(reason as Error);
      }
    };
    assign();
    return () => {
      cancelled = true;
    };
  }, [
    connecting,
    scopeReady,
    scopeUnavailable,
    engineScope,
    freshChat,
    activeChatId,
    activeContextGroupId,
    activeContextTabId,
    attaching,
    showError,
  ]);
  const saveAttachment = async (file: AIComposerAttachment) => {
    setError('');
    const revision = chatRevision.current;
    setNotice(`Saving ${file.name}…`);
    setAttaching(true);
    try {
      const saved = await window.electron.ai.saveAttachment(file.id);
      if (revision !== chatRevision.current) return;
      if (saved)
        setNotice(`Saved ${file.name} to Personal Data.`);
      else setNotice('');
    } catch (reason) {
      if (revision !== chatRevision.current) return;
      setNotice('');
      showError(reason as Error);
    } finally {
      if (revision === chatRevision.current) setAttaching(false);
    }
  };
  const referenceGroups = groups.filter(
    (group) =>
      contexts.some((ref) => ref.groupId === group.id) ||
      promptAIReferences(prompt).some(
        (reference) => reference.split('/')[0] === group.slug
      )
  );
  const addReference = (reference: AIContextReference) => {
    if (reference.kind === 'tab') {
      const group = groups.find((entry) =>
        entry.tabs.some((tab) => tab.id === reference.id)
      );
      const page = group?.tabs.find((tab) => tab.id === reference.id);
      if (group && page) {
        setContexts((previous) =>
          previous.filter(
            (entry) => entry.kind !== 'group' || entry.id !== group.id
          )
        );
        setPrompt((current) =>
          current.replace(
            new RegExp(`@${group.slug}(?=$|[\\s.,!?;:])`, 'g'),
            `@${group.slug}/${page.slug}`
          )
        );
      }
    }
    addContext(JSON.stringify(reference));
  };
  const removeAttachment = async (id: string) => {
    try {
      await window.electron.ai.removeAttachment(id);
      setAttachments((previous) => previous.filter((file) => file.id !== id));
      setSentFiles((previous) => previous.filter((file) => file.id !== id));
    } catch (reason) {
      showError(reason as Error);
    }
  };
  const attachmentMenu = (file: AIComposerAttachment) => {
    const revision = chatRevision.current;
    browser
      .nativeMenu([
        ...(file.kind === 'document'
          ? [
              {
                id: 'save',
                label: 'Save to Personal Data…',
                enabled: !busy && !attaching,
              },
            ]
          : []),
        { id: 'remove', label: 'Remove attachment', enabled: !busy },
      ])
      .then((choice) => {
        if (revision !== chatRevision.current) return;
        if (choice === 'save' && !busy && !attaching) saveAttachment(file);
        if (choice === 'remove' && !busy) removeAttachment(file.id);
        return undefined;
      })
      .catch(showError);
  };
  const contextScope =
    !blockedMention &&
    contexts.length &&
    contexts.every((ref) => ref.groupId === contexts[0].groupId)
      ? contexts[0].groupId
      : 'all';
  const submit = async () => {
    const revision = chatRevision.current;
    if (conflictingDraft !== undefined || submitting.current || taskInput.current?.form?.querySelector('.chat-dictation[data-active]')) return;
    if (feedbackId) {
      if (!prompt.trim() || changingChat) return;
      const answer = prompt.trim();
      try {
        await window.electron.ai.feedback(feedbackId, answer);
        if (revision !== chatRevision.current) return;
        setEvents((previous) => [...previous, { type: 'user', text: answer }]);
        setPrompt('');
        setFeedbackId(undefined);
        setError('');
      } catch (reason) {
        if (revision === chatRevision.current) showError(reason as Error);
      }
      return;
    }

    let task = prompt.trim();
    if (!task && contexts.length) task = 'Review the attached browser context.';
    if (!task && attachments.length) task = 'Review the attached files.';
    if (
      !task ||
      attaching ||
      changingChat ||
      changingProvider ||
      engineProjectBlocked ||
      !aiConnected ||
      unavailable ||
      blockedMention ||
      blockedContext
    )
      return;
    if (
      !busy &&
      !queue.messages.length &&
      resumable &&
      !attachments.length &&
      !contexts.length &&
      /^(?:please\s+)?(?:resume|continue)(?:\s+(?:(?:the|my|this|original)\s+)?task)?(?:\s+please)?[.!]?$/i.test(
        task
      )
    ) {
      if (await continueTask()) {
        setPrompt('');
        setEvents((previous) => [...previous, { type: 'user', text: task }]);
      }
      return;
    }
    submitting.current = true;
    if (!busy && !queue.messages.length) setBusy(true);
    if (!busy && !queue.messages.length) setResumable(false);
    setError('');
    const usedSkills = skillCommands(chatSkills).filter(
      (skill) => skill.enabled && task.split(/\s+/).includes(skill.command)
    );
    if (usedSkills.length)
      task += `\n\nUse the following enabled skills for this request. Load their instructions with read_skill (discover the skills tools first if needed): ${usedSkills
        .map((skill) => `${skill.command}: skillId=${JSON.stringify(skill.id)}`)
        .join(', ')}.`;
    const sentPrompt = prompt;
    followLog.current = true;
    const sentAttachments = attachments;
    const sentContexts = contexts;
    try {
      const accepted = await window.electron.ai.run(
        !!chatState?.selectedId || sentAttachments.length || sentContexts.length
          ? {
              conversationId:chatState?.selectedId,
              ...(activeChatId ? { groupId } : {}),
              prompt: task,
              attachmentIds: sentAttachments.map((file) => file.id),
              ...(sentContexts.length
                ? {
                    contextReferences: sentContexts.map(({ kind, id }) => ({
                      kind,
                      id,
                    })),
                  }
                : {}),
            }
          : task
      );
      if (revision !== chatRevision.current || activeChatId !== selectedChatId.current) return;
      if (accepted !== false)
        setEvents((previous) => [
          ...previous,
          {
            type: 'user',
            text: task,
            attachments: sentAttachments.map(({ id, name, kind }) => ({
              id,
              name,
              kind,
            })),
            contexts: sentContexts.map(({ id, name, kind }) => ({
              id,
              name,
              kind,
            })),
          },
        ]);
      if (accepted !== false)
        setSentFiles((current) => [...current, ...sentAttachments]);
      refreshChats();
      if (activeChatId && promptValue.current === sentPrompt) void saveDraft(activeChatId, '');
      setPrompt((current) => (current === sentPrompt ? '' : current));
      setContexts((current) =>
        current.filter(
          (ref) =>
            !sentContexts.some(
              (sent) => sent.kind === ref.kind && sent.id === ref.id
            )
        )
      );
      setAttachments((current) =>
        current.filter(
          (file) => !sentAttachments.some((sent) => sent.id === file.id)
        )
      );
    } catch (reason) {
      if (revision !== chatRevision.current) return;
      if (!busy) setBusy(false);
      showError(reason as Error);
    } finally {
      if (revision === chatRevision.current) submitting.current = false;
    }
  };
  const otherInternalBusy = workingTabs.some(tab => tab.conversationId && tab.conversationId !== chatState?.selectedId);
  const assistantActions = (tasks = false) => (
    <div className="ai-compact-actions">
      {!tasks && <button type="button" aria-label="Activity log" title="Activity log" aria-expanded={activityLogOpen} aria-controls="ai-chat-activity-log" onClick={() => setActivityLogOpen(value => !value)}><ScrollText size={17} /></button>}
      <button
        type="button"
        className="ai-history-toggle"
        aria-label={tasks ? 'Back to Assistant' : 'Saved AI tasks'}
        title={tasks ? 'Back to Assistant' : 'Saved AI tasks'}
        onClick={() => setShowTasks(!tasks)}
      >
        {tasks ? <Sparkles size={15} /> : <ListTodo size={15} />}
      </button>
      {(busy || externalBusy || otherInternalBusy || (external?.running && external?.paused)) && (
        <button
          type="button"
          aria-label={
            external?.paused && !busy && !externalBusy && !otherInternalBusy ? 'Resume external AI' : 'Take control'
          }
          title={
            external?.paused && !busy && !externalBusy && !otherInternalBusy ? 'Resume external AI' : 'Take control'
          }
          onClick={() =>
            (external?.paused && !busy && !externalBusy && !otherInternalBusy
              ? window.electron.ai.resumeExternal()
              : window.electron.ai.takeOver()
            ).catch(showError)
          }
        >
          {external?.paused && !busy && !externalBusy && !otherInternalBusy ? <Play size={17} /> : <Hand size={17} />}
        </button>
      )}
      <button
        type="button"
        aria-label="Open Developer"
        title="Developer"
        onClick={() => setPane('developer')}
      >
        <Code2 size={17} />
      </button>
      <button
        type="button"
        aria-label="AI settings"
        title="Connection settings"
        onClick={openSettings}
      >
        <Settings2 size={17} />
      </button>
    </div>
  );
  return createElement(
    PanelOverlayContext.Provider,
    { value: overlayContainer },
    <aside
      className={`ai-sidebar${openedPages ? ' ai-sidebar-multi' : ''}`}
      data-hook-panel-surface={openedPages ? undefined : pane}
      aria-label={openedPages ? 'Open sidebar pages' : pane === 'panels' ? 'Sidebar panels' : 'Assistant'}
      onContextMenu={(event) => {
        if (
          (event.target as HTMLElement).closest(
            'input,textarea,[contenteditable=true],.ai-markdown,.ai-task-row,.developer-sidebar-page'
          )
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        browser
          .nativeMenu([
            {
              id: 'assistant',
              label: 'Assistant',
              enabled: pane !== 'assistant',
            },
            { id: 'tasks', label: 'Tasks', enabled: pane !== 'tasks' },
            {
              id: 'developer',
              label: 'Developer',
              enabled: pane !== 'developer',
            },
            { id: 'notes', label: 'Notes', enabled: pane !== 'notes' },
            { id: 'activity', label: 'Activity', enabled: pane !== 'activity' },
            { id: 'email', label: 'Email', enabled: pane !== 'email' },
            ...(sidebarPanels.panels.length ? [{ id: 'panels', label: 'Panels', enabled: pane !== 'panels' }] : []),
            { type: 'separator' },
            { id: 'settings', label: 'AI settings…' },
          ])
          .then((choice) => {
            if (
              choice === 'assistant' ||
              choice === 'tasks' ||
              choice === 'developer' ||
              choice === 'notes' ||
              choice === 'activity' || choice === 'email' || choice === 'panels'
            )
              setPane(choice);
            if (choice === 'settings') openSettings();
            return undefined;
          })
          .catch(showError);
      }}
      onDragOver={(event) => {
        if (
          event.dataTransfer.types.includes(AI_CONTEXT_MIME) ||
          event.dataTransfer.types.includes('Files')
        ) {
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = busy || attaching ? 'none' : 'copy';
          setDragging(!busy && !attaching);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node))
          setDragging(false);
      }}
      onDrop={(event) => {
        const payload = event.dataTransfer.getData(AI_CONTEXT_MIME);
        if (!payload && !event.dataTransfer.files.length) return;
        event.preventDefault();
        event.stopPropagation();
        setDragging(false);
        if (busy || attaching || changingChat) return;
        if (payload) {
          addContext(payload);
        } else addFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <SidebarPageColumns onNativeDock={onSidebarPaneChange} tabs={pageTabs.tabs} pages={openedPages} layoutMode={layoutMode} onLayoutModeChange={onLayoutModeChange} activation={activation} selectedPage={selectedPage || pane} widths={pageWidths} defaultWidth={defaultPageWidth} maxAreaWidth={maxPageAreaWidth} dockPosition={dockPosition} pageDocks={pageDocks} onPageDockChange={onPageDockChange} bottomTarget={bottomTarget} leftTarget={leftTarget} topTarget={topTarget} onReorder={onReorder} onBalance={onBalance} onReset={onResetLayout} onWidthsChange={onPageWidthsChange} onResizingChange={onPageResizingChange} onDraggingChange={onPanelDraggingChange}>
      <SidebarPanelHost id="panels" title="Panels" active={visible && pageOpen('panels')}
        onDock={() => setPane('panels')} onUndock={() => onSidebarClose ? onSidebarClose('panels') : setPane('assistant')}
        onClose={closeSharedPanel}>
      <SidebarPanels onOpenDevices={revealDevices} sharedTabs={sharedTabs} deviceTabOpen={pageTabs.deviceTabOpen} requestedPanel={pageTabs.requestedPanel} onPanelSelection={pageTabs.onPanelSelection} retained={retainedPages?.includes('panels')} deviceRequest={deviceRequest} autofillRequest={autofillRequest + externalAutofillRequest} recentTabsRequest={recentTabsRequest + externalRecentTabsRequest} renderAutofill={(renderHeader, active) => <RenderErrorBoundary label="Autofill"><AutofillPanel tabs={allContextTabs} currentTabId={focusedTabId} currentURL={focusedTabURL} active={active} renderHeader={renderHeader} /></RenderErrorBoundary>} recentTabs={recentTabsSource} panel="panels" layoutVersion={JSON.stringify([openedPages, pageWidths, pageDocks])} state={sidebarPanels.openedPanels ? (() => {
        const opened = sidebarPanels.openedPanels.find(entry => sidebarPanels.panels.some(info => info.id === entry.id && info.kind === 'hook' && info.sourceId));
        return { ...sidebarPanels, openRequest: opened?.id === sidebarPanels.activeId ? sidebarPanels.openRequest : 0, activeId: opened?.id, floating: opened?.floating, snapshot: opened?.snapshot, error: opened?.error };
      })() : sidebarPanels} active={visible && pageOpen('panels')} onClose={closeSharedPanel} />
      </SidebarPanelHost>
      {sidebarPanels.panels
        .filter(info => !(info.kind === 'hook' && info.sourceId) && retainedPages?.includes(nativeSidebarPage(info)))
        .map(info => {
          const page = nativeSidebarPage(info);
          const opened = sidebarPanels.openedPanels?.find(panel => panel.id === info.id);
          return (
            <SidebarPanels
              sharedTabs={sharedTabs}
              key={page}
              onOpenAutofill={() => { setAutofillRequest(request => request + 1); setPane('panels'); }}
              onOpenDevices={revealDevices}
              onOpenRecentTabs={recentTabsSource ? () => { setRecentTabsRequest(request => request + 1); setPane('panels'); } : undefined}
              panel={page}
              layoutVersion={JSON.stringify([openedPages, pageWidths, pageDocks])}
              state={{
                ...sidebarPanels,
                activeId: info.id,
                ...opened,
                // Global reveal requests must not detach unrelated native slots.
                openRequest: 0,
                error: opened?.error,
                floating: opened?.floating,
                snapshot: opened?.snapshot,
              }}
              active={visible && pageOpen(page)}
              onClose={() => {
                onSidebarClose?.(page);
                void browser.sidebarPanels({ action: 'close', id: info.id }).catch(() => {});
              }}
            />
          );
        })}
      <AssistantPanelHost panel="activity" visible={visible} active={pageOpen('activity')} onOpen={() => setPane('activity')} onClose={onSidebarClose ? () => onSidebarClose('activity') : undefined}>
        <div
          className="ai-sidebar-pane ai-activity-pane"
          role="region"
          id="ai-activity-panel"
          aria-label="Activity"
        >
          <ActivityPage
            active
            onAskAI={() => {
              const text =
                'Help me set up a page hook that creates an Activity alert when something changes. Ask which website and change I want to monitor, then help me configure and enable the hook.';
              setPane('assistant');
              focusAssistantPanel('assistant');
              setPrompt(text);
              setCursor(text.length);
              requestAnimationFrame(() => taskInput.current?.focus());
            }}
          />
        </div>
      </AssistantPanelHost>
      <AssistantPanelHost panel="email" visible={visible} active={pageOpen('email')} onOpen={() => setPane('email')} onClose={onSidebarClose ? () => onSidebarClose('email') : undefined}>
        <div
          className="ai-sidebar-pane ai-email-pane"
          role="region"
          id="ai-email-panel"
          aria-label="Email workspace"
        >
          <RenderErrorBoundary label="Email">
            <EmailPage active currentHostname={currentHostname} onFocusTab={onFocusTab} />
          </RenderErrorBoundary>
        </div>
      </AssistantPanelHost>
      <AssistantPanelHost panel="notes" visible={visible} active={pageOpen('notes')} onOpen={() => setPane('notes')} onClose={onSidebarClose ? () => onSidebarClose('notes') : undefined}>
        <div
          className="ai-sidebar-pane ai-notes-pane"
          role="region"
          id="ai-notes-panel"
          aria-label="Notes workspace"
        >
          <RenderErrorBoundary label="Notes">
            <NotesPage tabs={allContextTabs} scopeRequest={notesScopeRequest} />
          </RenderErrorBoundary>
        </div>
      </AssistantPanelHost>
      <AssistantPanelHost panel="developer" visible={visible} active={pageOpen('developer')} onOpen={() => setPane('developer')} onClose={onSidebarClose ? () => onSidebarClose('developer') : undefined}>
        <DeveloperSidebar
          openTerminalRequest={terminalOpenRequest}
          onManageGroup={onManageGroup}
          active
          focusedTabId={focusedTabId}
          onFocusTab={onFocusTab}
          onTabContextMenu={onTabContextMenu}
          onGroupContextMenu={onGroupContextMenu}
        />
      </AssistantPanelHost>
      <AssistantPanelHost panel="tasks" visible={visible} active={pageOpen('tasks')} onOpen={() => setPane('tasks')} onClose={onSidebarClose ? () => onSidebarClose('tasks') : undefined}>
        <div
          className="ai-sidebar-pane"
          role="region"
          id="ai-tasks-panel"
          aria-label="Tasks"
        >
          <AssistantPageHeader className="ai-conversation-toolbar">
            {assistantActions(true)}
          </AssistantPageHeader>
          <AITasksPanel busy={busy} resumable={resumable} />
        </div>
      </AssistantPanelHost>
      <AssistantPanelHost panel="assistant" visible={visible} active={pageOpen('assistant')} onOpen={() => setPane('assistant')} onClose={onSidebarClose ? () => onSidebarClose('assistant') : undefined}>
        <div
          className={`ai-sidebar-pane ai-assistant-layout${
            historyOpen ? ' ai-history-open' : ''
          }${historyPinned ? ' ai-history-pinned' : ''}`}
          role="region"
          id="ai-assistant-panel"
          aria-label="Assistant"
        >
          <AssistantPageHeader className="ai-conversation-toolbar">
            {chatState && !historyOpen && (
              <HistoryToolbar
                toggleRef={historyToggle}
                open={historyOpen}
                label="Chat history"
                panelId="ai-chat-history-panel"
                busy={
                  attaching || changingChat
                }
                onOpen={() => {
                  setHistoryOpen(true);
                  refreshChats();
                }}
                onNew={() => changeChat({ action: 'create' })}
                newLabel="Start new chat"
              />
            )}
            {assistantActions()}
          </AssistantPageHeader>
          <div className="ai-chat-content">
          {chatState && historyOpen && (
            <div id="ai-chat-history-panel" className="ai-chat-history-panel">
              <AIChatSwitcher
                state={chatState}
                busy={attaching}
                changing={changingChat}
                onChange={changeChat}
                pinned={historyPinned}
                onPin={() => setHistoryPinned((value) => !value)}
                onClose={closeHistory}
              />
            </div>
          )}
          <div
            className="ai-log"
            data-empty-chat={emptyChat || undefined}
            ref={log}
            role="log"
            aria-live="polite"
            onScroll={(event) => {
              const node = event.currentTarget;
              followLog.current =
                node.scrollHeight - node.scrollTop - node.clientHeight < 80;
            }}
          >
            {connecting && (
              <div className="ai-empty" role="status">
                Loading assistant…
              </div>
            )}
            {!connecting && !events.length && (
              <div className="ai-empty">
                <h3>
                  {external?.running ? 'External AI ready' : 'How can I help?'}
                </h3>
                {!aiConnected && (
                  <button
                    className="ai-connect-button"
                    type="button"
                    onClick={openSettings}
                  >
                    Connect AI
                  </button>
                )}
                {!scopeUnavailable && conflictingDraft === undefined && <AIStarterActions
                  disabled={changingChat || busy}
                  onChoose={(text) => {
                    setPrompt(text);
                    setCursor(text.length);
                    requestAnimationFrame(() => taskInput.current?.focus());
                  }}
                />}
              </div>
            )}
            {chatState?.taskMemory &&
              Object.values(chatState.taskMemory).some(
                (entries) => entries.length
              ) && (
                <details className="ai-execution-details">
                  <summary>Task notes</summary>
                  <p>
                    Working notes from the assistant. They may need checking.
                  </p>
                  {(['decisions', 'unfinished', 'sources'] as const).map(
                    (key) =>
                      chatState.taskMemory![key].length ? (
                        <div key={key}>
                          <strong>
                            {
                              {
                                decisions: 'Decisions',
                                unfinished: 'Unfinished work',
                                sources: 'Sources',
                              }[key]
                            }
                          </strong>
                          <ul>
                            {chatState.taskMemory![key].map((text, index) => (
                              <li key={index}>{text}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null
                  )}
                  <button
                    type="button"
                    disabled={busy || changingChat}
                    onClick={() => {
                      void updateChatMetadata({ action: 'clear-memory', id: chatState.selectedId });
                    }}
                  >
                    Clear task notes
                  </button>
                </details>
              )}
            {events
              .filter((event) => event.type !== 'status')
              .map((event, index) => (
                <div
                  key={'messageId' in event && event.messageId || index}
                  className={`ai-message ai-${event.type}${event.type === 'error' && engine !== 'direct' && aiProjectSetupError(event.text) ? ' ai-project-error' : ''}${
                    event.type === 'error' &&
                    /^(Run stopped\.|Task paused\.)/.test(event.text)
                      ? ' ai-error-neutral'
                      : ''
                  }`}
                  role={event.type === 'error' ? 'alert' : undefined}
                >
                  <AIMessage
                    text={event.type === 'error' && engine !== 'direct' && aiProjectSetupError(event.text) ? 'Link a project folder to continue this chat.' : event.type === 'user' && event.responseReaction ? (event.responseDecision ? aiReactionDecisionCaption(event.responseReaction) : aiReactionCaption(event.responseReaction)) || event.text : event.text}
                    rich={event.type === 'message'}
                    onOpenLink={url => onOpenLink?.(url, groupId) ?? false}
                    inlineSuggestions={false}
                    followUps={event.type === 'message' && !event.feedbackId}
                    reuseLabel={event.type === 'user' ? 'Edit' : 'Reply to'}
                    reaction={event.type === 'message' ? event.reaction : undefined}
                    reactionDecision={event.type === 'message' && (aiReactionDecision(event, feedbackId) || (event === latestReply && !busy && !feedbackId && aiReactionProposal(event)))}
                    onReaction={event.type === 'message' && event.messageId &&
                      (!event.feedbackId || event.feedbackId !== feedbackId || aiReactionDecision(event, feedbackId)) &&
                      event.source !== 'external' && !changingChat && chatState?.selectedId
                      ? async reaction => {
                        const id = chatState.selectedId;
                        const next = await window.electron.ai.conversations({ action: 'react', id, messageId: event.messageId!, reaction });
                        if (selectedChatId.current !== id || next.selectedId !== id) return;
                        const saved = next.history.find(item => item.type === 'message' && item.messageId === event.messageId);
                        if (!saved || saved.type !== 'message') throw new Error('Response is no longer available.');
                        setChatState(next);
                        setEvents(previous => previous.map(item => item.type === 'message' && item.messageId === event.messageId ? { ...item, reaction: saved.reaction } : item));
                        if (next.storageNotice) setNotice(next.storageNotice);
                        if (reaction === null) return;
                        if (aiReactionDecision(event, feedbackId)) {
                          if (currentFeedbackId.current !== event.feedbackId) throw new Error('This decision is no longer waiting.');
                          const answer = aiReactionDecisionAnswer(reaction);
                          await window.electron.ai.feedback(event.feedbackId!, answer);
                          if (selectedChatId.current !== id) return;
                          setFeedbackId(previous => previous === event.feedbackId ? undefined : previous);
                          setEvents(previous => [...previous, { type: 'user', text: answer }]);
                          return;
                        }
                        const decision = event === latestReply && !busy && !feedbackId && aiReactionProposal(event);
                        const task = aiReactionPrompt(event.text, reaction, decision);
                        if (!busy && !queue.messages.length) setBusy(true);
                        try {
                          const accepted = await window.electron.ai.run({ conversationId: id, groupId, prompt: task, attachmentIds: [], responseReaction: { messageId: event.messageId!, value: reaction, ...(decision ? {decision:true} : {}) } });
                          if (selectedChatId.current !== id) return;
                          if (accepted !== false) setEvents(previous => [...previous, { type: 'user', text: task, responseReaction: reaction, ...(decision ? {responseDecision:true} : {}) }]);
                          else {
                            if (!busy) setBusy(false);
                          }
                        } catch (reason) {
                          if (selectedChatId.current !== id) return;
                          if (!busy) setBusy(false);
                          throw reason;
                        }
                      } : undefined}
                    onReuse={
                      (event.type === 'user' || event.type === 'message') && !changingChat && !attaching
                        ? (text) => {
                            const next = aiMessageDraft(promptValue.current, text, event.type === 'message');
                            setPrompt(next.text);
                            setCursor(next.selectionEnd);
                            requestAnimationFrame(() => {
                              taskInput.current?.focus();
                              taskInput.current?.setSelectionRange(next.selectionStart,next.selectionEnd);
                            });
                          }
                        : undefined
                    }
                    onSuggestion={
                      event === latestReply &&
                      event.type === 'message' &&
                      !busy &&
                      !changingChat &&
                      !attaching &&
                      !resumable &&
                      !unavailable
                        ? (text, previous) => {
                            setPrompt((current) =>
                              previous && (current === previous || current.endsWith(`\n${previous}`))
                                ? current.slice(0, -previous.length) + text
                                : current.trim() ? `${current}\n${text}` : text
                            );
                            requestAnimationFrame(() =>
                              taskInput.current?.focus()
                            );
                          }
                        : undefined
                    }
                    groups={groups}
                    onReference={addReference}
                    onTabContextMenu={onTabContextMenu}
                    onGroupContextMenu={onGroupContextMenu}
                  />
                  {event.type === 'error' && event === latestRunError && (
                    <button
                      type="button"
                      className="ai-error-retry"
                      disabled={
                        busy ||
                        changingChat ||
                        attaching ||
                        !aiConnected ||
                        unavailable ||
                        scopeUnavailable ||
                        (engineProjectBlocked && !aiProjectSetupError(event.text))
                      }
                      onClick={engine !== 'direct' && aiProjectSetupError(event.text) && engineProjectBlocked ? ()=>groupId === null ? chooseEngineProjectGroup(true) : projectSourceId && window.electron.siteDeveloper.project(projectSourceId,'link').then(project=>{if(project)developerProjectStore.set(projectSourceId,project);}).catch(showError) : retryTask}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      {engine !== 'direct' && aiProjectSetupError(event.text) && engineProjectBlocked ? 'Link project folder' : 'Retry'}
                    </button>
                  )}
                  {showStats &&
                    event.type === 'message' &&
                    (event.usage || event.execution) && (
                      <details className="ai-stats-details">
                        <summary>Stats</summary>
                        <div className="ai-stats-content">
                          {event.usage && (
                            <AIUsageDetails usage={event.usage} />
                          )}
                          {event.execution && (
                            <AIExecutionDetails execution={event.execution} />
                          )}
                        </div>
                      </details>
                    )}
                  {event.type !== 'user' && event.contextNotice && (
                    <p className="ai-context-notice">{event.contextNotice}</p>
                  )}
                  {event.type === 'user' &&
                    !!(event.attachments?.length || event.contexts?.length) && (
                      <div className="ai-message-assets">
                        {event.contexts?.map((ref) => (
                          <button
                            type="button"
                            key={`${ref.kind}-${ref.id}`}
                            title={ref.name}
                            onClick={() => addReference(ref)}
                          >
                            {ref.kind==='hook'?<Code2 size={12}/>:<Layers size={12} />}
                            <span>{ref.name}</span>
                          </button>
                        ))}
                        {event.attachments?.map((file) => (
                          <span
                            className="ai-message-file"
                            key={file.id}
                            title={`${file.name} · Temporary attachment: available for up to 24 hours; reattach after browser restart`}
                          >
                            <FileText size={12} />
                            <span>{file.name}</span>
                          </span>
                        ))}
                      </div>
                    )}
                </div>
              ))}
            {streamingText && (
              <div
                className="ai-message ai-message-streaming"
                aria-label="AI reply in progress"
                aria-live="off"
              >
                <AIMessage
                  text={streamingText}
                  rich
                  streaming
                  groups={groups}
                  onOpenLink={url => onOpenLink?.(url, groupId) ?? false}
                />
              </div>
            )}
            {notice && (
              <p className="ai-save-notice" role="status">
                {notice}
              </p>
            )}
            {conflictingDraft !== undefined && (
              <div className="ai-error" role="alert">
                <div>This draft changed in another window.</div>
                <div className="ai-draft-options">
                  <button type="button" className="ai-error-retry" onClick={() => {
                    savedDraft.current = conflictingDraft;
                    setPrompt(conflictingDraft);
                    setConflictingDraft(undefined);
                  }}>Use saved draft</button>
                  <button type="button" className="ai-error-retry" onClick={() => {
                    savedDraft.current = conflictingDraft;
                    setConflictingDraft(undefined);
                  }}>Keep my edits</button>
                </div>
              </div>
            )}
            {failedWorkspace && workspaceFailure && (
              <div className="ai-error" role="alert">
                <div>{workspaceFailure.message}</div>
                <button type="button" className="ai-error-retry"
                  disabled={busy || changingChat || attaching || !!queue.messages.length || !!feedbackId}
                  onClick={() => setWorkspaceFailure(undefined)}>
                  <RotateCcw size={13} aria-hidden="true" /> Retry workspace
                </button>
              </div>
            )}
            {error && (
              <div className="ai-error" role="alert">
                <span>{error}</span>
                <StorageRecoveryAction message={error} />
                {unavailable && (
                  <button type="button" className="ai-error-retry" onClick={() => void connect()}>
                    Reconnect
                  </button>
                )}
                {!unavailable && resumable && (
                  <button
                    type="button"
                    className="ai-error-retry"
                    disabled={
                      busy || changingChat || !aiConnected || unavailable || engineProjectBlocked
                    }
                    onClick={retryTask}
                  >
                    <RotateCcw size={13} aria-hidden="true" /> Retry
                  </button>
                )}
              </div>
            )}
          </div>
          {busy && latestAction && !feedbackId && (
            <div className="ai-current-action" role="status">
              {latestAction.text}
            </div>
          )}
          {resumable && !busy && latestRunError?.type !== 'error' && (
            <button
              type="button"
              className="ai-retry"
              disabled={!aiConnected || unavailable || scopeUnavailable}
              onClick={continueTask}
            >
              <Play size={14} /> Continue task
            </button>
          )}
          {!!sentFiles.length && (
            <div className="ai-sent-files">
              <details>
                <summary>
                  {sentFiles.length} temporary{' '}
                  {sentFiles.length === 1 ? 'file' : 'files'}
                </summary>
                <p className="ai-chat-history-note">
                  Available for up to 24 hours or until the browser closes.
                </p>
                {sentFiles.map((file) => (
                  <div
                    key={file.id}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      attachmentMenu(file);
                    }}
                  >
                    <span title={file.name}>{file.name}</span>
                    {file.kind === 'document' && (
                      <button
                        type="button"
                        disabled={changingChat || busy || attaching}
                        onClick={() => saveAttachment(file)}
                        title="Save to Personal Data"
                      >
                        <Save size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={changingChat || busy}
                      onClick={() => removeAttachment(file.id)}
                      aria-label={`Forget ${file.name}`}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  disabled={changingChat || busy}
                  onClick={async () => {
                    try {
                      await window.electron.ai.clearAttachments(activeChatId);
                      if (activeChatId !== selectedChatId.current) return;
                      setSentFiles([]);
                      setAttachments([]);
                    } catch (reason) {
                      showError(reason as Error);
                    }
                  }}
                >
                  <Trash2 size={14} />
                  Forget files
                </button>
              </details>
            </div>
          )}
          {scopeUnavailable ? (
            <div className="ai-project-breadcrumb" role="status">{workspaceReason}</div>
          ) : switchWorkspace && changingChat ? (
            <div className="ai-project-breadcrumb" role="status">Opening workspace…</div>
          ) : <AIEngineProjectNotice breadcrumb onOpenError={showError} sourceId={projectSourceId} groupId={groupId} engineName={engine === 't3' ? 'T3 Code' : engine === 'opencode' ? 'OpenCode' : 'Chat'} snapshot={engineProject} binding={chatState?.engineProject} onChooseGroup={chooseEngineProjectGroup} disabled={busy || changingChat || attaching} />}
          {chatVisible && !prompt && !busy && !feedbackId &&
            !attaching && !changingChat && !connecting && !resumable && !unavailable &&
            !blockedContext && !attachments.length && (
            <AIQuickPrompts
              key={hookScope}
              hooks={hookHints}
              url={suggestionURL}
              reply={latestReply?.type === 'message' && !latestReply.feedbackId ? latestReply.text : ''}
              onChoose={(text, page, hook) => {
                if (promptValue.current) return;
                setPrompt(text);
                setCursor(text.length);
                if (hook) void attachHook(hook);
                else if (page) attachSuggestionTab();
                taskInput.current?.focus();
              }}
            />
          )}
          <form
            className={`ai-composer${!feedbackId && engine !== 'direct' ? ' ai-composer-project' : ''}${feedbackId ? ' ai-composer-reply' : ''}${dragging ? ' ai-composer-dragging' : ''}`}
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <AIWorkingTabsBadge
              tabs={workingTabs}
              activeTabId={activeTabId}
              waitingForReply={false}
              onSelect={(id) => (onFocusWorkingTab || onFocusTab)?.(id)}
              onStop={onStopWorkingTab}
              onViewActivityLog={() => setActivityLogOpen(true)}
            />
            {feedbackId && (
              <div className="ai-reply-context" role="region" aria-label="Reply to assistant">
                <span className="ai-reply-label">Your reply</span>
                {!!pendingQuestion?.suggestions?.length && !pendingDecision && <AIReplyChoices key={feedbackId}
                  options={pendingQuestion.suggestions} disabled={changingChat || attaching}
                  onChoose={(answer,previous) => {
                    setPrompt(current => previous && (current === previous || current.endsWith(`\n${previous}`))
                      ? current.slice(0,-previous.length) + answer : current.trim() ? `${current}\n${answer}` : answer);
                    requestAnimationFrame(() => taskInput.current?.focus());
                  }} />}
              </div>
            )}
            {!feedbackId && engineProjectBlocked && !switchWorkspace && !scopeUnavailable && (
              <div className="ai-scope-notice" role="status">{workspaceReason}</div>
            )}
            {(blockedMention || blockedContext) && (
              <div className="ai-scope-notice">
                {blockedContext
                  ? 'Attached context is outside the selected group.'
                  : `@${blockedMention?.slug} is outside scope.`}
                <button
                  type="button"
                  disabled={changingChat || busy}
                  onClick={() => changeScope(contextScope)}
                >
                  {contextScope === 'all'
                    ? 'Use All groups'
                    : `Use ${
                        groups.find((group) => group.id === contextScope)
                          ?.name || 'attached group'
                      }`}
                </button>
              </div>
            )}
            {(!!attachments.length || !!contexts.length) && (
              <div
                className="ai-attachments"
                role="list"
                aria-label="Attached files and browser context"
              >
                {contexts.map((ref) => {
                  const item = contextTabs.find((tab) =>
                    ref.kind === 'group'
                      ? aiGroupId(tab) === ref.id
                      : tab.id === ref.id
                  );
                  return (
                    <div
                      className={'ai-attachment ai-context-attachment' + (ref.kind==='hook'?' ai-hook-attachment':'')}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        if (ref.kind === 'group') onGroupContextMenu?.(ref.id);
                        else onTabContextMenu?.(ref.hook?.tabId || ref.id);
                      }}
                      key={`${ref.kind}-${ref.id}`}
                      role="listitem"
                      aria-label={`${ref.kind==='hook'?'Hook':ref.kind === 'group' ? 'Group' : 'Tab'}: ${
                        ref.name
                      }`}
                      title={`${ref.name} · ${
                        ref.hook ? ref.hook.origin : ref.kind === 'group' ? `${ref.tabCount} tabs` : 'Tab'
                      } · Read on demand`}
                    >
                      {ref.hook ? <>
                        <Code2 size={16} aria-hidden="true" />
                        <span className="ai-hook-name"><strong dir="auto">{ref.name}</strong>
                        <span>Hook · {new URL(ref.hook.origin).host}</span></span>
                      </> : ref.kind === 'group' && item ? (
                        <GroupIcon item={item} tabs={contextTabs} />
                      ) : (
                        <AppIcon icon={ref.icon} title={ref.name} />
                      )}
                      {!ref.hook && <span className="ai-attachment-type">
                        {ref.kind === 'group' ? 'Group' : 'Tab'}
                      </span>}
                      <button
                        type="button"
                        aria-label={`Remove ${ref.name} context`}
                        title={`Remove ${ref.name} context`}
                        disabled={changingChat || busy}
                        onClick={() =>
                          setContexts((previous) =>
                            previous.filter(
                              (entry) =>
                                entry.kind !== ref.kind || entry.id !== ref.id
                            )
                          )
                        }
                      >
                        <X size={13} />
                      </button>
                    </div>
                  );
                })}
                {attachments.map((file) => (
                  <div
                    className="ai-attachment"
                    key={file.id}
                    data-attachment-id={file.id}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      attachmentMenu(file);
                    }}
                    role="listitem"
                    aria-label={file.name}
                    title={`${file.name} · ${Math.max(
                      1,
                      Math.round(file.size / 1024)
                    )} KB`}
                  >
                    {file.preview ? (
                      <img src={file.preview} alt="" />
                    ) : (
                      <FileText size={18} />
                    )}
                    {!file.preview && (
                      <span className="ai-attachment-type">
                        {file.name.split('.').pop()?.slice(0, 5).toUpperCase()}
                      </span>
                    )}
                    {file.kind === 'document' && (
                      <button
                        type="button"
                        className="ai-attachment-save"
                        disabled={changingChat || busy || attaching}
                        onClick={() => saveAttachment(file)}
                        aria-label={`Save ${file.name} to Personal Data`}
                        title="Save to Personal Data"
                      >
                        <Save size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      title={`Remove ${file.name}`}
                      disabled={changingChat || busy}
                      onClick={() => removeAttachment(file.id)}
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {!!queue.messages.length && (
              <div className="ai-message-queue" aria-label="Queued messages">
                <div className="ai-message-queue-heading">
                  <span>
                    {queue.paused ? 'Queue paused' : 'Queued'} ·{' '}
                    {queue.messages.length}
                  </span>
                  {queue.paused && (
                    <button
                      type="button"
                      disabled={busy || resumable || changingChat}
                      onClick={() => changeQueue({ action: 'resume' })}
                    >
                      Send queued messages
                    </button>
                  )}
                </div>
                {queue.messages.map((message) => (
                  <div className="ai-message-queue-row" key={message.id}>
                    <span title={message.prompt}>{message.prompt}</span>
                    <button
                      type="button"
                      aria-label={`Remove queued message: ${message.prompt}`}
                      onClick={() =>
                        changeQueue({ action: 'remove', id: message.id })
                      }
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <textarea
              ref={taskInput}
              onFocus={refreshSkills}
              onPaste={(event) => {
                const files = Array.from(event.clipboardData.files);
                if (files.length) {
                  event.preventDefault();
                  addFiles(files);
                }
              }}
              rows={feedbackId || engine !== 'direct' ? 1 : 2}
              aria-label="Task for AI"
              placeholder={
                (feedbackId && 'Reply to the question…') ||
                (busy && 'Write a message to queue…') ||
                'Ask anything, @ for tabs and hooks, / for files…'
              }
              value={prompt}
              maxLength={12000}
              disabled={changingChat}
              onChange={(event) => {
                setSlashDismissed(false);
                setPrompt(event.target.value);
                setCursor(event.target.selectionStart);
                setMentionIndex(0);
              }}
              onSelect={(event) =>
                setCursor(event.currentTarget.selectionStart)
              }
              aria-controls={
                skillSuggestions.length
                  ? 'ai-skill-commands'
                  : (suggestions.length && 'ai-mentions') || undefined
              }
              aria-activedescendant={
                skillSuggestions.length
                  ? `ai-skill-command-${mentionIndex}`
                  : (suggestions.length && `ai-mention-${mentionIndex}`) ||
                    undefined
              }
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (
                  slash &&
                  projectFiles.loading &&
                  !skillSuggestions.length &&
                  !event.shiftKey &&
                  ['Enter', 'Tab'].includes(event.key)
                ) {
                  event.preventDefault();
                  return;
                }
                if (
                  skillSuggestions.length &&
                  !event.shiftKey &&
                  ['ArrowDown', 'ArrowUp', 'Enter', 'Tab'].includes(event.key)
                ) {
                  event.preventDefault();
                  if (event.key === 'Enter' || event.key === 'Tab')
                    insertSkill(skillSuggestions[mentionIndex] || skillSuggestions[0]);
                  else
                    setMentionIndex(
                      (previous) =>
                        (previous +
                          (event.key === 'ArrowDown'
                            ? 1
                            : skillSuggestions.length - 1)) %
                        skillSuggestions.length
                    );
                  return;
                }
                if (
                  suggestions.length &&
                  ['ArrowDown', 'ArrowUp', 'Enter', 'Tab'].includes(
                    event.key
                  ) &&
                  !event.shiftKey
                ) {
                  event.preventDefault();
                  if (event.key === 'Enter' || event.key === 'Tab')
                    insertMention(suggestions[mentionIndex] || suggestions[0]);
                  else
                    setMentionIndex(
                      (previous) =>
                        (previous +
                          (event.key === 'ArrowDown'
                            ? 1
                            : suggestions.length - 1)) %
                        suggestions.length
                    );
                  return;
                }
                if (event.key === 'Escape') {
                  setSlashDismissed(true);
                  setCursor(0);
                  return;
                }
                if (
                  event.key === 'Enter' &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  submit();
                }
              }}
            />
            {!!referenceGroups.length && (
              <div className="ai-draft-references">
                {referenceGroups.map((group) => (
                  <AIReferencePicker
                    key={group.id}
                    group={group}
                    disabled={changingChat || busy}
                    onAdd={addReference}
                    onTabContextMenu={onTabContextMenu}
                    onGroupContextMenu={onGroupContextMenu}
                  />
                ))}
              </div>
            )}
            {!!(skillSuggestions.length || suggestions.length || slash) && (
              <AIComposerSuggestions
                input={taskInput}
                cursor={cursor}
                value={prompt}
                selectedIndex={mentionIndex}
              >
                {slash && projectFiles.loading && (
                  <small className="ai-context-notice">
                    Finding project files…
                  </small>
                )}
                {slash && !projectFiles.loading && !skillSuggestions.length && (
                  <small className="ai-context-notice" role="status">
                    {slash[1]
                      ? 'No matching hooks, skills or project files. Try a name or folder path.'
                      : 'No hooks, skills or project files available. Enable a skill in AI settings, or choose a group with a linked project folder.'}
                  </small>
                )}
                {!!skillSuggestions.length && (
                  <div
                    className="ai-mentions"
                    id="ai-skill-commands"
                    role="listbox"
                    aria-label="Hooks, skills and project files"
                  >
                    {skillSuggestions.map((skill, index) => (
                      <button
                        type="button"
                        role="option"
                        id={`ai-skill-command-${index}`}
                        aria-selected={index === mentionIndex}
                        key={skill.id}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => insertSkill(skill)}
                      >
                        {skill.kind === 'hook' ? <Code2 size={14}/> : skill.kind === 'skill' ? (
                          <Sparkles size={14} />
                        ) : (
                          <FileText size={14} />
                        )}
                        <span>
                          <strong>{skill.kind==='hook'?skill.name:skill.command}</strong>
                          <small>{skill.description || skill.name}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {!!suggestions.length && (
                  <div
                    className="ai-mentions"
                    id="ai-mentions"
                    role="listbox"
                    aria-label="Group, page and hook references"
                  >
                    {suggestions.map((item, index) => (
                      <button
                        type="button"
                        role="option"
                        id={`ai-mention-${index}`}
                        aria-selected={index === mentionIndex}
                        key={item.kind + item.id}
                        title={item.kind === 'hook' ? item.reference : undefined}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => insertMention(item)}
                      >
                        {item.kind === 'hook' ? (
                          <Code2 className="ai-hook-mention-icon" size={17} aria-hidden="true" />
                        ) : item.kind === 'group' &&
                        contextTabs.find(
                          (tab) => aiGroupId(tab) === item.id
                        ) ? (
                          <GroupIcon
                            item={
                              contextTabs.find(
                                (tab) => aiGroupId(tab) === item.id
                              )!
                            }
                            tabs={contextTabs}
                          />
                        ) : (
                          <AppIcon icon={item.icon || ''} title={item.name} />
                        )}
                        <span>
                          <strong>{item.name}</strong>
                          <small>{item.detail}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </AIComposerSuggestions>
            )}
            <div className="ai-composer-controls">
              {!feedbackId && <AIContextPicker
                groups={groups}
                tabs={contextTabs}
                activeTabId={focusedTabId || activeTabId}
                disabled={busy || attaching || unavailable || changingChat}
                filesDisabled={attachments.length >= AI_ATTACHMENT_LIMIT}
                key={hookScope}
                hooks={hookHints}
                browseHooks={window.electron.siteDeveloper?.browseHookHints}
                onHook={hook => void attachHook(hook)}
                onAttach={(reference) => addContext(JSON.stringify(reference))}
                onFiles={pickAttachments}
              />}
              <div className="ai-context-pickers" hidden={!!feedbackId && !engineGroupPickerOpen}>

                <GroupPicker
                  label="AI scope"
                  unselectedLabel="Unavailable"
                  header={!scopeUnavailable && <AIEngineProjectNotice sourceId={projectSourceId} groupId={groupId} engineName={engine === 't3' ? 'T3 Code' : engine === 'opencode' ? 'OpenCode' : 'Chat'} snapshot={engineProject} binding={chatState?.engineProject} onChooseGroup={chooseEngineProjectGroup} disabled={busy || changingChat || attaching} />}
                  open={engineGroupPickerOpen}
                  onOpenChange={engineGroupOpenChange}
                  onContextMenu={onGroupContextMenu}
                  triggerClassName="ai-group-picker"
                  contentClassName="ai-scope-options"
                  placeholder="Search groups…"
                  disabled={
                    changingChat ||
                    busy ||
                    !!queue.messages.length ||
                    unavailable ||
                    !!external?.paused
                  }
                  options={[
                    {
                      id: 'all',
                      name: 'All groups',
                      leadingIcon: <Layers size={14} />,
                    },
                    ...groups.map((group) => ({
                      id: group.id,
                      name: group.name,
                      detail: group.slug ? `@${group.slug}` : 'Collection',
                      icon: group.tabs[0]?.icon,
                      leadingIcon: parseCollectionReference(group.id) ? <Layers size={14} /> : undefined,
                    })),
                  ]}
                  value={scopeUnavailable ? '' : groupId ?? 'all'}
                  onChange={changeEngineScope}
                />
                <GroupPicker
                  label="AI permissions"
                  triggerClassName="ai-access-picker"
                  contentClassName="ai-access-popover"
                  searchable={false}
                  optionIcon={accessIcon}
                  placeholder="Search access modes…"
                  disabled={
                    changingChat ||
                    busy ||
                    !!queue.messages.length ||
                    unavailable
                  }
                  options={AI_ACCESS_MODES.map((mode) => ({
                    id: mode.id,
                    name: `${mode.name}${
                      permissions.taskOnly &&
                      permissions.effectiveMode === mode.id
                        ? ' · Task'
                        : ''
                    }`,
                    detail: {
                      ask: 'Review every action',
                      standard: 'Read freely, review interactions',
                      full: engine === 'direct' ? 'Approve supported actions in scope' : 'Allow tools outside the workspace',
                    }[mode.id],
                    hint: mode.id === 'full' && engine !== 'direct'
                      ? 'Use the engine’s sign-in and allow its tools to access files and run commands with your Mac permissions.'
                      : mode.detail,
                  }))}
                  value={permissions.effectiveMode}
                  onChange={changePermissions}
                />
              </div>
              {!feedbackId && (
                <GroupPicker
                  label="AI model"
                  triggerClassName="ai-model-picker"
                  contentClassName="ai-model-popover"
                  optionIcon={noPickerIcon}
                  searchable={false}
                  showOptions={false}
                  disabled={
                    changingChat ||
                    changingProvider ||
                    busy ||
                    !!queue.messages.length ||
                    unavailable
                  }
                  options={[{id:activeModel,name:activeModel.replace(/^models\//,'')}]}
                  value={activeModel}
                  onChange={changeModel}
                  header={<div className="ai-model-provider-controls"><div className="ai-model-setting-row">
                    <label htmlFor={engineSelectId}>Engine</label>
                    <AIProviderSelect id={engineSelectId} label="AI engine" value={engine} options={AI_ENGINES}
                      disabled={changingProvider || changingChat || busy || !!queue.messages.length || unavailable}
                      onChange={value => { void changeEngine(aiEngine(value)); }} />
                  </div><div className="ai-model-setting-row">
                    <label htmlFor={providerSelectId}>Provider</label>
                    <AIProviderSelect id={providerSelectId} value={engine !== 'direct' ? codeProvider : settings.endpoint} options={providerChoices}
                      disabled={changingProvider || changingChat || busy || !!queue.messages.length || unavailable}
                      onChange={endpoint => { void changeProvider(endpoint); }} />
                  </div><div className="ai-model-setting-row">
                    <span>Model</span>
                    <GroupPicker label="Choose AI model" triggerClassName="ai-model-selection" contentClassName="ai-model-popover ai-model-list-popover"
                      showTriggerIcon={false} optionIcon={noPickerIcon} placeholder="Search models or enter ID…" allowCustom
                      disabled={changingProvider || changingChat || busy || !!queue.messages.length || unavailable}
                      options={modelOptions}
                      value={activeModel} onChange={changeModel} />
                  </div></div>}
                  triggerDetail={
                    engine === 'direct' && thinkingChoices.length > 1
                      ? selectedThinking.name.replace('Thinking: ', '')
                      : undefined
                  }
                  footer={<>
                    <AIThinkingSlider
                      key={`${settings.endpoint}:${settings.model}`}
                      options={engine !== 'direct' ? [] : thinkingChoices}
                      value={selectedThinking.id}
                      disabled={
                        changingChat ||
                        busy ||
                        !!queue.messages.length ||
                        unavailable
                      }
                      onChange={changeThinking}
                      richResponses={settings.richResponses !== false}
                      groupContextPolicy={aiGroupContextPolicy(settings.groupContextPolicy)}
                      onGroupContextPolicyChange={changeGroupContextPolicy}
                      onRichResponsesChange={changeRichResponses}
                      contextWindow={settings.contextWindow}
                      onContextWindowChange={engine !== 'direct' ? undefined : changeContextWindow}
                      contextWindowLimit={isAppleAIEndpoint(settings.endpoint) ? 4096 : undefined}
                    />
                    <div className="ai-model-shortcuts">
                      <PopoverClose asChild>
                        <ChromeIconButton icon={Settings2} label="Open AI preferences" text="AI preferences"
                          className="ai-model-preferences-shortcut" onClick={openSettings} />
                      </PopoverClose>
                    </div>
                  </>}
                />
              )}
            {window.electron.supportsDictation && !changingChat &&
              (isAssistantPanelFloating('assistant') || (visible && pageOpen('assistant'))) &&
              <ChatDictation key={JSON.stringify([activeChatId, feedbackId, engine, groupId])} fail={setError} append={text => {
                setPrompt(previous => [previous, text].filter(Boolean).join(' ').slice(0,12000));
                taskInput.current?.focus();
              }} />}
              <span className="ai-composer-state" role="status">
                {attaching && 'Adding…'}
                {!attaching &&
                  busy &&
                  (feedbackId ? 'Waiting for your reply…' : 'Working…')}
              </span>
              {busy && !feedbackId ? (
                <button
                  type="button"
                  className="ai-send-button"
                  aria-label="Stop AI task"
                  title="Stop AI task"
                  onClick={() =>
                    window.electron.ai
                      .stop(chatState?.selectedId)
                      .catch((reason) => setError(reason.message))
                  }
                >
                  <X size={14} />
                </button>
              ) : null}
              <button
                type="submit"
                className="ai-send-button"
                title={
                  feedbackId
                    ? 'Send reply'
                    : engineProjectBlocked
                    ? workspaceReason
                    : busy
                    ? 'Queue message'
                    : 'Send task'
                }
                disabled={
                  changingChat ||
                  changingProvider ||
                  conflictingDraft !== undefined ||
                  (!feedbackId && engineProjectBlocked) ||
                  (!feedbackId && !aiConnected) ||
                  (!prompt.trim() && !attachments.length && !contexts.length) ||
                  attaching ||
                  (!feedbackId && unavailable) ||
                  (!feedbackId && !!blockedMention) ||
                  (!feedbackId && blockedContext)
                }
                aria-label={
                  feedbackId
                    ? 'Send reply'
                    : busy
                    ? 'Queue message'
                    : 'Send AI task'
                }
              >
                <ArrowUp size={17} />
              </button>
            </div>
          </form>
          </div>
          <AIActivityLog open={activityLogOpen && pageOpen('assistant')} onClose={() => setActivityLogOpen(false)} onFocusTab={onFocusTab} />
        </div>
      </AssistantPanelHost>
      </SidebarPageColumns>
      {chatState?.undoDeletion && (
        <div className="ai-chat-undo-fab" role="status">
          <span>Chat deleted</span>
          <button
            type="button"
            disabled={changingChat || busy || attaching}
            onClick={() =>
              changeChat({
                action: 'undo-delete',
                id: chatState.undoDeletion!.id,
              })
            }
          >
            Undo
          </button>
        </div>
      )}
      <div className="ai-overlay-layer" ref={setOverlayContainer} />
    </aside>
  );
}
