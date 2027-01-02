import {isDeviceLink} from '../../browser/devices';
import {Smartphone} from 'lucide-react';
import { matchNavigationTabs, isNavigationAddress } from '../../utils/navigationSuggestions';
import { isQuickTab, quickTabSource } from '../../utils/quickTabs';
import { indexGroupTabs, prepareGroupSearch } from '../../utils/spaceGroupSearch';
import { aiGroupId } from '../../browser/aiGroups';
import { Kbd } from '@radix-ui/themes';
import { CommandDialog } from './CommandDialog';
import {
  Globe2,
  Layers,
  Plus,
  Search,
  Settings2,
  Blocks,
  Tag,
  History,
  Activity,
} from 'lucide-react';
import { useEffect, useState, useRef, useMemo, ReactNode } from 'react';
import { CollectionIcon } from './CollectionIcon';
import {
  SearchEngine,
  matchSearchEngines,
  recentSearches,
  searchUrl,
  validateSearchEngines,
} from '../../browser/searchEngines';
import {
  groupKey,
  groupTabs,
  isGroupHomeTab,
  loginProfileKey,
} from '../../utils/groups';
import { resolveAddress, cachedSearchEngines, defaultSearchEngine } from '../../utils/navigation';
import { completionSuffix, siteSuggestions, topSites } from '../../utils/siteSuggestions';
import { useSearchSuggestions } from '../../utils/hooks/useSearchSuggestions';
import { useInlineCompletion } from '../../utils/hooks/useInlineCompletion';
import { commandDestination } from '../../utils/commandNavigation';
import { isLocalFileURL, localPathURL } from '../../utils/localFileURL';
import { IApp } from '../../types';
import { insertTabAfter } from '../../utils/tabNeighbors';
import { cachedWebsiteIcon, prepareWebsiteIcons } from '../../browser/siteIcons';
import { AppManager } from '../../utils/AppManager';
import { SpaceManager, useSpaces } from '../../utils/SpaceManager';
import { browser } from '../../browser/client';
import { parseTabReference, resolveTabReference } from '../../browser/tabReferences';
import { SpaceIcon } from './SpaceIcon';
import { AppIcon } from './AppIcon/AppIcon';
import { GroupIcon } from './GroupIcon';
import { lockedGroup, useGroupAccess } from '../../utils/groupAccess';
import type { HistoryRecord } from '../../browser/history';
import { historySuggestions } from '../../utils/historySuggestions';

interface CommandResult {
  id: string;
  title: string;
  detail: string;
  icon: ReactNode;
  run: () => void;
  engine?: SearchEngine;
  group?: IApp;
  suggestion?: boolean;
}
interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  apps: IApp[];
  select: (app: IApp) => void;
  groupSource: IApp | undefined;
  initialGroup?: IApp;
  initialQuery?: string;
  newSpace: () => void;
}

// Keep the shortcut listener alive while the expensive search surface is unmounted.
export function CommandPalette({open, ...props}: CommandPaletteProps) {
  const [fresh, setFresh] = useState(false);
  useEffect(() => browser.onShortcut(action => {
    if (action === 'new-session') setFresh(true);
  }), []);
  useEffect(() => { if (!open) setFresh(false); }, [open]);
  return open ? <PaletteContent {...props} fresh={fresh} setFresh={setFresh}/> : null;
}

function PaletteContent({
  apps: allTabs, initialGroup, initialQuery = '', groupSource, newSpace, select, onOpenChange, fresh, setFresh,
}: Omit<CommandPaletteProps, 'open'> & {fresh: boolean; setFresh: (value: boolean)=>void}) {
  const [query, setQuery] = useState(initialGroup ? '' : initialQuery);
  useEffect(() => { if (initialQuery) setQuery(initialQuery); }, [initialQuery]);
  const [tagScope, setTagScope] = useState<string | null>(null);
  const [groupScope, setGroupScope] = useState<IApp | null>(initialGroup || null);
  const sourceGroup = groupScope || groupSource;
  const searchInput = useRef<HTMLInputElement>(null);
  const [engines, setEngines] = useState(cachedSearchEngines);
  const [searchScope, setSearchScope] = useState<SearchEngine | null>(null);
  const [error, setError] = useState('');
  const openInNewGroup = !groupScope && (fresh || !groupSource);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const access = useGroupAccess();
  const { spaces, active } = useSpaces();
  const {apps,hiddenProfiles} = useMemo(() => {
    const hiddenProfiles = new Set<string>();
    const apps = allTabs.filter(tab => {
      if (!lockedGroup(tab, access)) return true;
      hiddenProfiles.add(loginProfileKey(tab));
      return false;
    });
    return {apps,hiddenProfiles};
  },[allTabs,access]);
  useEffect(() => {
    let live = true;
    let changed = false;
    const stop = browser.onHistory((records) => {
      changed = true;
      if (live) setHistory(records);
    });
    browser
      .history('get')
      .then((records) => {
        if (live && !changed) setHistory(records);
        return null;
      })
      .catch(() => {
        // History is optional; navigation and tab suggestions remain available.
      });
    return () => {
      live = false;
      stop();
    };
  }, []);
  useEffect(() => {
    if (initialGroup) {
      setGroupScope(initialGroup);
      setFresh(false);
      setQuery('');
    }
  }, [initialGroup, setFresh]);
  const leaveGroup = () => {
    setGroupScope(null);
    setFresh(true);
    setError('');
  };
  useEffect(() => {
    let live = true;
    browser
      .preferences('get')
      .then((preferences) => {
        if (live && preferences?.searchEngines)
          setEngines(validateSearchEngines(preferences.searchEngines));
        return null;
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const chooseEngine = (engine: SearchEngine) => {
    setSearchScope(engine);
    setQuery('');
    setError('');
    searchInput.current?.focus();
  };
  const close = () => onOpenChange(false);
  const navigate = (value: string, createGroup = openInNewGroup, newTab = false) => {
    try {
      if (isDeviceLink(value.trim()) || parseTabReference(value.trim())) {
        browser.command({ id: '', action: 'open-reference', url: new URL(value.trim()).href });
        close();
        return;
      }
      const url = searchScope
        ? searchUrl(searchScope, value)
        : resolveAddress(value);
      if (new URL(url).protocol === 'kudium:') {
        window.electron.hookMarketplace.request({ action: 'open-install', url })
          .catch((reason) => setError(String(reason)));
        close();
        return;
      }
      const source = sourceGroup;
      if (source && lockedGroup(source) && !createGroup)
        throw new Error('Unlock this group before opening tabs.');
      const allApps = AppManager.getAll().filter((app) => !lockedGroup(app));
      const candidates =
        searchScope && source && !createGroup
          ? allApps.filter((app) => groupKey(app) === groupKey(source))
          : allApps;
      const destination = commandDestination(
        candidates,
        source,
        url,
        createGroup,
        active.id,
        !newTab
      );
      if (destination.existing) select(destination.existing);
      else if (destination.app) {
        const item = destination.app;
        if (source && !createGroup) {
          const all = AppManager.getAll();
          if (!item.icon) item.icon = cachedWebsiteIcon(all, item.url, loginProfileKey(item));
          const trigger = groupSource && groupKey(groupSource) === groupKey(source) ? groupSource : source;
          AppManager.set(insertTabAfter(all, trigger.id, item));
        } else AppManager.add(item);
        select(item);
      }
      close();
    } catch (reason) {
      setError(String(reason));
    }
  };
  let resolved = '';
  try {
    if (query.trim())
      resolved = searchScope
        ? searchUrl(searchScope, query)
        : resolveAddress(query);
  } catch {
    /* Input errors appear when activated. */
  }
  const term = query.trim().toLowerCase();
  const groups = useMemo(() => indexGroupTabs(apps), [apps]);
  const websiteIcon = useMemo(() => prepareWebsiteIcons(apps), [apps]);
  const searchGroups = useMemo(() => {
    const saved = Array.from(groups.values(), tabs => tabs[0]).filter(tab => !isQuickTab(tab));
    return prepareGroupSearch([...saved, quickTabSource(active.id)]);
  }, [groups, active.id]);
  const groupMembers = (group: IApp) => groups.get(aiGroupId(group)) || [];
  const candidates = useMemo(() => {
    const scoped = groupScope ? groupTabs(groups.get(aiGroupId(groupScope)) || [], groupScope) : apps;
    return tagScope ? scoped.filter(tab => tab.tags?.includes(tagScope)) : scoped;
  }, [groups, apps, groupScope, tagScope]);
  const matching = useMemo(() => matchNavigationTabs(candidates, term), [candidates, term]);
  const plainText = !tagScope && !/^[@#]/.test(term);
  // Quick tabs suggest from every unlocked group, not only their own history.
  const quickScope = Boolean(groupScope && isQuickTab(groupScope));
  const historyProfile = groupScope && !quickScope ? loginProfileKey(groupScope) : undefined;
  const known = useMemo(() => {
    if (searchScope || !plainText) return { sites: [] };
    return siteSuggestions(history, query, { hiddenProfiles, profile: historyProfile });
  }, [history, query, hiddenProfiles, historyProfile, searchScope, plainText]);
  const matchingGroups = useMemo(() => searchGroups(query), [searchGroups, query]);
  const searches = useSearchSuggestions(query, plainText, searchScope?.id);
  const commands: CommandResult[] = [
    {
      id: 'task-manager', title: 'Task Manager', detail: 'Tab CPU, memory and resource usage',
      icon: <Activity size={18} />,
      run: () => { close(); window.electron.ipcRenderer.sendMessage('ipc-create-window', [{ view: 'task-manager' }]); },
    },
    {
      id: 'settings',
      title: 'Settings',
      detail: 'Browser preferences',
      icon: <Settings2 size={18} />,
      run: () => {
        close();
        browser.preferences('open').catch((reason) => setError(String(reason)));
      },
    },
    {
      id: 'space',
      title: 'New space',
      detail: 'Create a workspace',
      icon: <Plus size={18} />,
      run: () => {
        close();
        newSpace();
      },
    },
    ...(groupSource?.sessionId
      ? [
          {
            id: 'extensions',
            title: 'Chrome Web Store',
            detail: 'Find extensions for this app',
            icon: <Blocks size={18} />,
            run: () => {
              browser
                .preferenceAction('store', loginProfileKey(groupSource))
                .then(() => {
                  close();
                  return null;
                })
                .catch((reason) => setError(String(reason)));
            },
          },
        ]
      : []),
  ];
  const commandMatches = commands.filter((item) =>
    `${item.title} ${item.detail}`.toLowerCase().includes(term)
  );
  // Names inside the workspace come before websites that merely start alike.
  const workspaceName =
    !isNavigationAddress(query) &&
    [
      ...matchingGroups.map((item) => item.sessionName || item.name),
      ...commands.map((item) => item.title),
      ...spaces.flatMap((space) => [space.name, ...space.folders.map((folder) => folder.name)]),
    ].some((name) => name.toLowerCase().startsWith(term));
  const inline = useInlineCompletion(
    searchInput,
    query,
    workspaceName ? '' : completionSuffix(query, known.completion)
  );
  const completion = inline.suffix ? known.completion : undefined;
  const destination = completion?.url ?? query;
  const destinationSource = sourceGroup;
  const shared = Boolean(resolved && !openInNewGroup && destinationSource);
  const isAddress =
    !searchScope &&
    (isNavigationAddress(query) || isLocalFileURL(query.trim()) || Boolean(localPathURL(query.trim())));
  const destinationLabel = shared
    ? `New tab in ${destinationSource?.sessionName || destinationSource?.name}`
    : 'Open in a new group';
  let navigationTitle = `Search for “${query.trim()}”`;
  if (searchScope)
    navigationTitle = `Search ${searchScope.name} for “${query.trim()}”`;
  else if (completion) navigationTitle = `Visit ${completion.host}`;
  else if (isAddress) navigationTitle = `Visit ${query.trim()}`;
  const currentChoice: CommandResult = {
    id: 'navigate-current',
    title: navigationTitle,
    detail: `Current group · ${sourceGroup?.sessionName || sourceGroup?.name}`,
    icon: sourceGroup ? (
      <GroupIcon item={sourceGroup} tabs={groupMembers(sourceGroup)} />
    ) : (
      <Globe2 size={18} />
    ),
    run: () => navigate(destination, false, true),
  };
  const newChoice: CommandResult = {
    id: 'navigate-new',
    title: navigationTitle,
    detail: 'New group · Separate cookies and login',
    icon: <Layers size={18} />,
    run: () => navigate(destination, true),
  };
  let primary: CommandResult[] = [];
  const reference = parseTabReference(query.trim());
  if (isDeviceLink(query.trim())) {
    primary = [{id:'devices', title:'Open Devices', detail:'Phone controls', icon:<Smartphone size={18}/>, run:()=>navigate(query,false)}];
  } else if (reference) {
    const target = resolveTabReference(query.trim(), apps);
    primary = [{
      id: 'focus-reference',
      title: reference.tab ? 'Focus tab' : 'Focus group',
      detail: target ? (reference.tab ? target.customName || target.name : target.sessionName || target.name) : 'Browser reference',
      icon: <Globe2 size={18} />,
      run: () => navigate(query, false),
    }];
  } else if (query.trim()) {
    if (groupScope) primary = [currentChoice];
    else if (!groupSource) primary = [newChoice];
    else
      primary = fresh ? [newChoice, currentChoice] : [currentChoice, newChoice];
  }
  if (!query.trim() && !openInNewGroup && sourceGroup?.sessionHomeURL) {
    primary = [
      {
        id: 'group-home',
        title: 'Group home',
        detail: sourceGroup.sessionHomeURL,
        icon: <GroupIcon item={sourceGroup} tabs={groupMembers(sourceGroup)} />,
        run: () => {
          const home = groupTabs(
            AppManager.getAll().filter((app) => !lockedGroup(app)),
            sourceGroup
          ).find(isGroupHomeTab);
          if (home) {
            select(home);
            close();
          } else navigate(sourceGroup.sessionHomeURL!, false);
        },
      },
    ];
  }
  const tabResults: CommandResult[] = matching.map((item) => {
    let detail = `Switch to tab · ${item.sessionName || item.name}`;
    if (openInNewGroup) detail = 'Open in a new group';
    else if (
      query.trim() &&
      groupSource &&
      groupKey(item) !== groupKey(groupSource)
    )
      detail = destinationLabel;
    return {
      id: item.id,
      title: item.customName || item.name,
      detail,
      icon: <AppIcon icon={item.icon} title={item.name} url={item.url} />,
      run: () => {
        if (!tagScope && !groupScope && (openInNewGroup || query.trim()))
          navigate(item.url);
        else {
          select(item);
          close();
        }
      },
    };
  });
  const historyMatches = useMemo(() => {
    if (searchScope || tagScope) return [];
    return historySuggestions(history, query, {
      excludedURLs: [...matching.map((item) => item.url), ...(completion ? [completion.url] : [])],
      hiddenProfiles,
      profile: historyProfile,
    });
  }, [history, query, matching, completion, hiddenProfiles, historyProfile, searchScope, tagScope]);
  const historyResults: CommandResult[] = historyMatches.map((record) => ({
    id: `history-${record.id}`,
    title: record.title || new URL(record.url).hostname,
    detail: `History · ${record.url}`,
    icon: <History size={18} />,
    run: () => navigate(record.url),
  }));
  const openHosts = useMemo(() => new Set(
    matching.map((item) => {
      try { return new URL(item.url).host.replace(/^www\./, ''); } catch { return ''; }
    })
  ), [matching]);
  const siteResults: CommandResult[] = known.sites
    .filter((site) => site.host !== completion?.host && !openHosts.has(site.host) && !historyMatches.some((record) => record.url === site.url))
    .slice(0, isAddress || completion ? 2 : 1)
    .map((site) => ({
      id: `site-${site.host}`,
      title: site.host,
      detail: `${site.visited ? 'Visited site' : 'Website'}${site.name ? ` · ${site.name}` : ''}`,
      icon: <AppIcon icon={sourceGroup ? websiteIcon(site.url, loginProfileKey(sourceGroup)) : ''} title={site.name || site.host} url={site.url} />,
      run: () => navigate(site.url),
    }));
  // An empty Quick tabs bar suggests where to go: recent searches, then frequent websites.
  const quickStart = useMemo(() => {
    if (!quickScope || query.trim()) return { searches: [] as string[], sites: [] as ReturnType<typeof topSites> };
    return {
      searches: recentSearches(engines, history, { hiddenProfiles, limit: 3 }),
      sites: topSites(history, { hiddenProfiles, excludedHosts: openHosts, limit: 6 }),
    };
  }, [quickScope, query, history, engines, hiddenProfiles, openHosts]);
  const recentSearchResults: CommandResult[] = quickStart.searches.map((text) => ({
    id: `recent-search-${text}`,
    title: text,
    detail: 'Recent search',
    icon: <History size={18} />,
    run: () => runSearch(text),
  }));
  const topSiteResults: CommandResult[] = quickStart.sites.map((site) => ({
    id: `top-site-${site.host}`,
    title: site.name || site.host,
    detail: site.name ? `Frequently visited · ${site.host}` : 'Frequently visited',
    icon: <AppIcon icon={websiteIcon(site.url, site.profile)} title={site.name || site.host} url={site.url} />,
    run: () => navigate(site.url),
  }));
  // An engine scope builds its own address from the text.
  const runSearch = (text: string) =>
    navigate(searchScope ? text : searchUrl(defaultSearchEngine(engines), text));
  const typedSearch: CommandResult[] = completion && !isAddress
    ? [{
        id: 'search-typed',
        title: `Search for “${query.trim()}”`,
        detail: defaultSearchEngine(engines).name,
        icon: <Search size={18} />,
        run: () => runSearch(query),
      }]
    : [];
  const searchResults: CommandResult[] = searches.slice(0, 4).map((text) => ({
    id: `search-${text}`,
    title: text,
    detail: '',
    suggestion: true,
    icon: <Search size={18} />,
    run: () => runSearch(text),
  }));
  const spaceResults: CommandResult[] = spaces
    .filter((space) => space.name.toLowerCase().includes(term))
    .slice(0, 4)
    .map((space) => ({
      id: space.id,
      title: space.name,
      detail: 'Switch space',
      icon: <SpaceIcon space={space} />,
      run: () => {
        SpaceManager.select(space.id);
        close();
      },
    }));
  const enterGroup = (group: IApp) => {
    setGroupScope(group);
    setSearchScope(null);
    setQuery('');
    searchInput.current?.focus();
  };
  const groupResults: CommandResult[] = matchingGroups
    .map((item) => ({
      id: `group-${item.id}`,
      title: item.sessionName || item.name,
      detail: isQuickTab(item) ? 'Group · Closes when unused' : item.sessionSlug ? `Group · @${item.sessionSlug}` : 'Group',
      icon: <GroupIcon item={item} tabs={groupMembers(item)} />,
      group: item,
      run: () => enterGroup(item),
    }));
  const tags = useMemo(() => [...new Set(apps.flatMap(tab => tab.archived ? [] : tab.tags || []))], [apps]);
  const tagResults: CommandResult[] = tags
    .filter((tag) => tag.toLowerCase().includes(term.replace(/^#/, '')))
    .slice(0, 6)
    .map((tag) => ({
      id: `tag-${tag}`,
      title: `#${tag}`,
      detail: 'Tag · Browse matching tabs',
      icon: <Tag size={18} />,
      run: () => {
        setTagScope(tag);
        setQuery('');
      },
    }));
  const folderResults: CommandResult[] = spaces.flatMap((space) =>
    space.folders
      .filter((folder) => folder.name.toLowerCase().includes(term))
      .map((folder) => ({
        id: `folder-${space.id}-${folder.id}`,
        title: folder.name,
        detail: `Collection · ${space.name}`,
        icon: <CollectionIcon collection={folder} size={18} />,
        run: () => {
          SpaceManager.select(space.id);
          const tab = apps.find(
            (item) =>
              !item.archived &&
              !lockedGroup(item) &&
              item.spaceId === space.id &&
              item.folderId === folder.id
          );
          if (tab) select(tab);
          close();
        },
      }))
  );
  const engineMatches = searchScope ? [] : matchSearchEngines(engines, query);
  const engineResults: CommandResult[] = engineMatches.map((engine) => ({
    id: `search-engine-${engine.id}`,
    title: `Search ${engine.name}`,
    detail: `${engine.keyword || engine.name} · Tab to search`,
    icon: <Search size={18} />,
    engine,
    run: () => chooseEngine(engine),
  }));
  let results = [
    ...groupResults,
    ...folderResults,
    ...tagResults,
    ...engineResults,
    ...primary,
    ...tabResults,
    ...siteResults,
    ...searchResults,
    ...historyResults,
    ...spaceResults,
    ...commandMatches,
  ];
  if (tagScope) results = tabResults;
  else if (term.startsWith('#')) results = tagResults;
  else if (groupScope) results = isAddress || completion ? [...primary, ...typedSearch, ...tabResults, ...siteResults, ...searchResults, ...historyResults] : [...tabResults, ...recentSearchResults, ...topSiteResults, ...historyResults, ...primary, ...siteResults, ...searchResults];
  else if (term.startsWith('@')) results = groupResults;
  else if (searchScope) results = [...primary, ...searchResults];
  else if (completion) results = [...primary, ...typedSearch, ...groupResults, ...folderResults, ...tagResults, ...engineResults, ...tabResults, ...siteResults, ...searchResults, ...historyResults, ...spaceResults, ...commandMatches];
  else if (isAddress) results = [...primary, ...tabResults, ...siteResults, ...historyResults, ...groupResults, ...folderResults, ...tagResults, ...engineResults, ...spaceResults, ...commandMatches];
  else if (!isAddress && term && commandMatches.length)
    results = [
      ...commandMatches,
      ...groupResults,
      ...folderResults,
      ...tagResults,
      ...engineResults,
      ...primary,
      ...tabResults,
      ...siteResults,
      ...searchResults,
      ...historyResults,
      ...spaceResults,
    ];
  let placeholder = 'Search or enter a URL…';
  let scopeLabel = '';
  let clearScope = () => {};
  let scopeKind = '';
  if (searchScope) {
    placeholder = `Search ${searchScope.name}…`;
    scopeLabel = searchScope.name;
    scopeKind = 'search';
    clearScope = () => setSearchScope(null);
  }
  if (groupScope) {
    placeholder = 'Search tabs or enter a URL…';
    scopeLabel = groupScope.sessionName || groupScope.name;
    scopeKind = 'group';
    clearScope = leaveGroup;
  }
  if (tagScope) {
    placeholder = `Search tabs tagged #${tagScope}…`;
    scopeLabel = `#${tagScope}`;
    scopeKind = 'tag';
    clearScope = () => setTagScope(null);
  }
  return <CommandDialog
    title="Open a website or run a command"
    description="Choose a tab, website or command. Use Tab to search within a group or search engine."
    label="Search tabs or enter a website"
    placeholder={placeholder}
    inputRef={searchInput}
    query={query}
    suffix={inline.suffix}
    scope={scopeLabel ? {label: scopeLabel, kind: scopeKind, clear: clearScope} : undefined}
    hint={searchScope && !query.trim() ? 'Backspace to search everywhere.' : undefined}
    error={error}
    dismiss={close}
    wrap
    onEscape={groupScope || searchScope || tagScope ? () => {
      if (groupScope) leaveGroup();
      setTagScope(null);
      setSearchScope(null);
    } : undefined}
    onChange={event => {
      inline.track(event);
      setQuery(event.target.value);
      setError('');
    }}
    onKeyDown={(event, choice, selectedIndex) => {
      if (
        event.key === 'Tab' &&
        !event.shiftKey &&
        !searchScope &&
        !groupScope
      ) {
        const group = choice?.group || (!choice?.engine ? groupResults[0]?.group : undefined);
        if (group) {
          event.preventDefault();
          enterGroup(group);
          return;
        }
        const engine =
          choice?.engine || engineMatches[0];
        if (engine) {
          event.preventDefault();
          chooseEngine(engine);
          return;
        }
      }
      if (
        completion &&
        selectedIndex === 0 &&
        !event.shiftKey &&
        ['Tab', 'ArrowRight', 'End'].includes(event.key)
      ) {
        if (event.key === 'Tab') event.preventDefault();
        inline.dismiss();
        setQuery(query + inline.suffix);
        return;
      }
      if (event.key === 'Backspace' && tagScope && !query) {
        event.preventDefault();
        setTagScope(null);
      }
      if (event.key === 'Backspace' && groupScope && !query) {
        event.preventDefault();
        leaveGroup();
      }
      if (event.key === 'Backspace' && searchScope && !query) {
        event.preventDefault();
        setQuery(searchScope.keyword || searchScope.name);
        setSearchScope(null);
      }
    }}
    results={results}
    select={item => item.run()}
    row={item => ({ ...item, shortcut: item.engine || item.group ? 'Tab' : undefined })}
    footer={item => item?.group ? <span><Kbd>Tab</Kbd> browse group</span> : null}
  />;
}
