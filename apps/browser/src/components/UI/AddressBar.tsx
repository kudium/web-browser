import { PageTranslationButton } from './PageTranslationButton';
import type { BrowserState } from '../../browser/contracts';
import { matchNavigationTabs, navigationSuggestionTitle, isNavigationAddress } from '../../utils/navigationSuggestions';
import { cachedSearchEngines, defaultSearchEngine } from '../../utils/navigation';
import { completionSuffix, siteSuggestions } from '../../utils/siteSuggestions';
import { useSearchSuggestions } from '../../utils/hooks/useSearchSuggestions';
import { useInlineCompletion } from '../../utils/hooks/useInlineCompletion';
import { SuggestedSearch } from './SuggestedSearch';
import { isLocalFileURL, localPathURL } from '../../utils/localFileURL';
import { matchSearchEngines, searchUrl, validateSearchEngines, type SearchEngine } from '../../browser/searchEngines';
/* The shared address input forwards its native editing handlers. */
/* eslint-disable react/jsx-props-no-spreading */
import { FormEventHandler, InputHTMLAttributes, ReactNode, useId, useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  Search,
  History,
  Globe,
  ChevronDown,
  Link,
  SlidersHorizontal,
  LockOpen,
  FileText,
} from 'lucide-react';
import { DropdownMenu, Popover } from '@radix-ui/themes';
import { PanelDropdownContent } from './PanelDialog';
import { browser } from '../../browser/client';
import { historySuggestions } from '../../utils/historySuggestions';
import type { HistoryRecord } from '../../browser/history';
import type { IApp } from '../../types';
import { FormInput } from './FormControls';
import type { SiteDeveloperState } from '../../browser/siteDeveloper';
import { websiteHeaderStyle, websiteThemeStyle } from '../../utils/websiteTheme';
import { ChromeIconButton } from './ChromeIconButton';

export function AddressBar({
  placement,
  inputProps,
  url,
  pageTitle,
  fullUrl = false,
  onSubmit,
  onCopy,
  onCopyReference,
  onSiteSettings,
  toolsDisabled,
  developer,
  insecure,
  themeColor,
  expanded,
  onToggleExtensions,
  extensions,
  tools,
  navigation,
  trailing,
  groupBadge,
  mediaControl,
  translation,
  onTranslationAction,
  suggestionTabs = [],
  onSuggestionTab,
  onSuggestionNavigate,
  hiddenHistoryProfiles,
  privateMode = false,
  onChat,
  onNewGroup,
  onMoreActions,
  onEditValue,
}: {
  suggestionTabs?: IApp[];
  onSuggestionTab?: (tab: IApp) => void;
  onSuggestionNavigate?: (value: string) => void;
  hiddenHistoryProfiles?: Set<string>;
  privateMode?: boolean;
  onChat?: (text:string) => void;
  onNewGroup?: (text:string) => void;
  onMoreActions?: (text:string) => void;
  onEditValue?: (text:string) => void;
  placement: 'page' | 'sidebar' | 'header';
  inputProps: InputHTMLAttributes<HTMLInputElement>;
  url?: string;
  pageTitle?: string;
  fullUrl?: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  onCopy: () => void;
  onCopyReference?: () => void;
  onSiteSettings: () => void;
  toolsDisabled: boolean;
  developer?: SiteDeveloperState;
  insecure?: boolean;
  themeColor?: string;
  expanded: boolean;
  onToggleExtensions: () => void;
  extensions: ReactNode;
  tools: ReactNode;
  navigation?: ReactNode;
  /** Page and panel actions kept at the end of a page header. */
  trailing?: ReactNode;
  groupBadge?: ReactNode;
  mediaControl?: ReactNode;
  translation?: BrowserState['translation'];
  onTranslationAction?: (action: 'page-translate' | 'page-translation-original' | 'page-translation-always' | 'page-translation-target', target?: string) => void;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const extensionsId = useId();
  const suggestionsId = useId();
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [engines, setEngines] = useState(cachedSearchEngines);
  const [engine, setEngine] = useState<SearchEngine | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const displayedAddress = useMemo(() => {
    try {
      const parsed = new URL(url || '');
      if (!['http:', 'https:'].includes(parsed.protocol)) return undefined;
      return {
        prefix: `${parsed.protocol}//`,
        host: parsed.host,
        suffix: `${parsed.pathname}${parsed.search}${parsed.hash}`,
      };
    } catch { return undefined; }
  }, [url]);
  useEffect(() => {
    if (!suggestionsOpen || privateMode) { setHistory([]); return undefined; }
    let live = true;
    let changed = false;
    void browser.preferences('get').then(prefs => { if (live) setEngines(validateSearchEngines(prefs.searchEngines)); return null; }).catch(() => {});
    const stop = browser.onHistory(records => { changed = true; if (live) setHistory(records); });
    void browser.history('get').then(records => { if (live && !changed) setHistory(records); return null; }).catch(() => {});
    return () => { live = false; stop(); };
  }, [suggestionsOpen, privateMode]);
  const searches = useSearchSuggestions(query, suggestionsOpen && !privateMode, engine?.id);
  const known = useMemo(
    () => engine || !suggestionsOpen ? { sites: [] } : siteSuggestions(history, query, { hiddenProfiles: hiddenHistoryProfiles }),
    [engine, suggestionsOpen, history, query, hiddenHistoryProfiles]
  );
  const inline = useInlineCompletion(inputRef, query, typeof inputProps.value === 'string' ? completionSuffix(query, known.completion) : '');
  const completion = inline.suffix ? known.completion : undefined;
  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    const searchEngine = engine || defaultSearchEngine(engines);
    const address = !engine && isNavigationAddress(query);
    const tabs = engine ? [] : matchNavigationTabs(suggestionTabs.filter(tab => tab.url !== 'about:blank' || !!tab.customName), query, 3);
    const records = privateMode || engine ? [] : historySuggestions(history, query, {
      excludedURLs: [...tabs.map(tab => tab.url), ...(completion ? [completion.url] : [])], hiddenProfiles: hiddenHistoryProfiles,
    }).slice(0, address ? 6 : 3);
    const openHosts = new Set(tabs.map(tab => { try { return new URL(tab.url).host.replace(/^www\./, ''); } catch { return ''; } }));
    const sites = known.sites.filter(site => site.host !== completion?.host && !openHosts.has(site.host) && !records.some(record => record.url === site.url)).slice(0, address || completion ? 2 : 1);
    return [
      ...(completion ? [{ id:'site-completion', title:`Visit ${completion.host}`, detail:completion.name || 'Current tab', icon:Globe, run:() => onSuggestionNavigate?.(completion.url) }] : []),
      { id:'typed', title:engine ? `Search ${engine.name} for “${query}”` : navigationSuggestionTitle(query), detail:engine ? engine.name : 'Current tab', icon:!engine && (isLocalFileURL(query.trim()) || localPathURL(query.trim())) ? FileText : !engine && isNavigationAddress(query) ? Globe : Search, run:() => onSuggestionNavigate?.(engine ? searchUrl(engine, query) : query) },
      ...tabs.map(tab => ({ id:`tab-${tab.id}`, title:tab.customName || tab.name, detail:`${tab.favorite ? 'Bookmark' : 'Switch to tab'} · ${tab.url}`, icon:Globe, run:() => onSuggestionTab?.(tab) })),
      ...sites.map(site => ({ id:`site-${site.host}`, title:site.host, detail:`${site.visited ? 'Visited site' : 'Website'}${site.name ? ` · ${site.name}` : ''}`, icon:Globe, run:() => onSuggestionNavigate?.(site.url) })),
      ...(!engine ? matchSearchEngines(engines, query).slice(0,2).map(item => ({ id:`engine-${item.id}`, title:`Search ${item.name}`, detail:`${item.keyword || item.name} · Tab to search`, icon:Search, run:() => { setEngine(item); setQuery(''); onEditValue?.(''); setSuggestionsOpen(false); } })) : []),
      ...searches.slice(0, 4).map(text => ({ id:`search-${text}`, title:text, suggestion:true, detail:'', icon:Search, run:() => onSuggestionNavigate?.(searchUrl(searchEngine, text)) })),
      ...records.map(record => ({ id:`history-${record.id}`, title:record.title || record.url, detail:`History · ${record.url}`, icon:History, run:() => onSuggestionNavigate?.(record.url) })),
    ].slice(0, 10) as { id: string; title: string; detail: string; suggestion?: boolean; icon: typeof Globe; run: () => void }[];
  }, [known, completion, searches, query, suggestionTabs, history, hiddenHistoryProfiles, privateMode, onSuggestionNavigate, onSuggestionTab, engines, engine, onEditValue]);
  // Later results never move the choice someone has already made.
  const highlighted = Math.max(0, matches.findIndex(match => match.id === highlightedId));
  const highlight = (index: number) => setHighlightedId(index ? matches[index]?.id ?? null : null);
  useEffect(() => {
    if (suggestionsOpen) document.getElementById(`${suggestionsId}-${highlighted}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [highlighted, suggestionsOpen, suggestionsId]);
  // In a wide bar the list starts where the typing does; narrow bars use their full width.
  const [listOffset, setListOffset] = useState(0);
  useLayoutEffect(() => {
    const bar = anchor.current, form = inputRef.current?.closest('form');
    if (!suggestionsOpen || !bar || !form) return;
    const bounds = bar.getBoundingClientRect();
    const start = Math.round(form.getBoundingClientRect().left - bounds.left);
    setListOffset(placement !== 'sidebar' && bounds.width - start >= 640 ? Math.max(0, start) : 0);
  }, [suggestionsOpen, placement]);
  const choose = (index: number) => { const match = matches[index]; if (!match) return; setSuggestionsOpen(false); if (!match.id.startsWith('engine-')) inputRef.current?.blur(); match.run(); };

  const hasHookContent = (hook: {
    before: string;
    after: string;
    css: string;
    actions?: unknown[];
  }) =>
    !!hook.actions?.length ||
    [hook.before, hook.after, hook.css].some((code) => !!code.trim());
  const hasEnabledHooks =
    !!developer?.globalHookCount ||
    !!(
      developer?.config.enabled &&
      ((developer.config.defaultEnabled !== false &&
        hasHookContent(developer.config)) ||
        developer.config.hooks?.some(
          (hook) => hook.enabled && hasHookContent(hook)
        ))
    );
  return (
    <Popover.Root open={suggestionsOpen && matches.length > 0} onOpenChange={setSuggestionsOpen} modal={false}>
    <Popover.Anchor virtualRef={anchor} />
    <div
      ref={anchor}
      className="address-bar form-control-surface"
      data-placement={placement}
      data-website-color={
        (!!websiteThemeStyle(themeColor) && !insecure) || undefined
      }
      style={insecure ? undefined : placement === 'page' ? websiteHeaderStyle(themeColor) : websiteThemeStyle(themeColor)}
      data-insecure={insecure || undefined}
    >
      {navigation && <div className="address-navigation">{navigation}</div>}
      <form className="address-bar-input" onSubmit={onSubmit}>
        {groupBadge}
        {insecure && (
          <ChromeIconButton
            icon={LockOpen}
            label="Not secure — site settings"
            className="address-insecure-indicator"
            onClick={onSiteSettings}
          />
        )}
        <div className="address-value" data-formatted={!!displayedAddress || undefined} data-full-url={fullUrl}
          title={displayedAddress ? `${displayedAddress.prefix}${displayedAddress.host}${displayedAddress.suffix}` : undefined}>
        {displayedAddress && (
          <div className="address-display" aria-hidden="true">
            <span className="address-url-detail address-url-prefix">{displayedAddress.prefix}</span>
            <span className="address-domain">{displayedAddress.host}</span>
            <span className="address-url-detail address-url-suffix">{displayedAddress.suffix}</span>
            {!fullUrl && pageTitle && pageTitle !== displayedAddress.host && <span className="address-page-title"> / {pageTitle}</span>}
          </div>
        )}
        <FormInput
          {...inputProps}
          ref={inputRef}
          value={inline.suffix && suggestionsOpen && highlighted === 0 ? `${query}${inline.suffix}` : inputProps.value}
          role="combobox"
          aria-autocomplete="both"
          aria-expanded={suggestionsOpen && matches.length > 0}
          aria-controls={suggestionsId}
          aria-activedescendant={suggestionsOpen && matches[highlighted] ? `${suggestionsId}-${highlighted}` : undefined}
          onChange={event => {
            inline.track(event);
            inputProps.onChange?.(event);
            setQuery(event.target.value); setHighlightedId(null);
            setSuggestionsOpen(!!event.target.value.trim() && !!onSuggestionNavigate);
          }}
          onBlur={event => { if (event.relatedTarget instanceof Element && event.relatedTarget.closest('.address-suggestions')) return; setSuggestionsOpen(false); inputProps.onBlur?.(event); }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Tab' && suggestionsOpen) {
              const candidate = matchSearchEngines(engines, query)[0];
              if (candidate && !engine) { event.preventDefault(); setEngine(candidate); setQuery(''); onEditValue?.(''); return; }
            }
            if (event.key === 'Backspace' && engine && !query) { setEngine(null); }

            if (suggestionsOpen && matches.length) {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault(); highlight((highlighted + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length); return;
              }
              if ((event.key === 'ArrowRight' || event.key === 'End') && completion && highlighted === 0 && !event.shiftKey) {
                const full = `${query}${inline.suffix}`;
                inline.dismiss(); setQuery(full); onEditValue?.(full); return;
              }
              if (event.key === 'Enter') { event.preventDefault(); choose(highlighted); return; }
              if (event.key === 'Escape') { event.preventDefault(); setSuggestionsOpen(false); return; }
            }
            inputProps.onKeyDown?.(event);
          }}
          className="location-label"
          aria-label="Website address"
          placeholder={engine ? `Search ${engine.name}…` : "Search or enter URL"}
          autoComplete="off"
          spellCheck={false}
        />
        </div>
        {onTranslationAction && <PageTranslationButton state={translation} action={onTranslationAction} />}
        {mediaControl}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger><ChromeIconButton icon={Link} className="address-secondary" label="Copy link" shortcutAction="copy-link-menu" disabled={toolsDisabled} /></DropdownMenu.Trigger>
          <PanelDropdownContent size="1">
            <DropdownMenu.Item onSelect={onCopy}>Copy page URL</DropdownMenu.Item>
            <DropdownMenu.Item disabled={!onCopyReference} onSelect={onCopyReference}>Copy for AI</DropdownMenu.Item>
          </PanelDropdownContent>
        </DropdownMenu.Root>
        <div
          className="address-bar-settings"
          role="group"
          aria-label="Address bar controls"
        >
          <span className="address-site-settings-button">
            <ChromeIconButton
              icon={SlidersHorizontal}
              shortcutAction="site-settings"
              label={
                hasEnabledHooks
                  ? `Site settings — developer hooks ${developer.status}`
                  : 'Site settings'
              }
              onClick={onSiteSettings}
              disabled={toolsDisabled}
            />
            {hasEnabledHooks && (
              <span
                className="address-developer-badge"
                data-status={developer?.status}
                aria-hidden="true"
              />
            )}
          </span>
          <ChromeIconButton
            icon={ChevronDown}
            className="address-bar-expand address-secondary"
            shortcutAction="address-extensions"
            label="Toggle address bar extensions"
            aria-expanded={expanded}
            aria-controls={extensionsId}
            onClick={onToggleExtensions}
          />
        </div>
      </form>
      <div
        id={extensionsId}
        className="address-bar-extensions"
        hidden={!expanded}
      >
        {expanded && extensions}
      </div>
      {tools && (
        <div
          className="address-bar-tools"
          role="group"
          aria-label="Browser tools"
        >
          {tools}
        </div>
      )}
      {trailing}
    </div>
    <Popover.Content className="address-suggestions" data-placement={placement} side="bottom" align="start" alignOffset={listOffset} sideOffset={6} collisionPadding={8}
      onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()}
      onInteractOutside={event => { if (event.target instanceof Element && event.target.closest('.address-bar')) event.preventDefault(); }}>
      <div id={suggestionsId} className="address-suggestion-list" role="listbox" aria-label="Address suggestions">
        {matches.map((match, index) => <div key={match.id} className="address-suggestion-row" data-chat={index === 0 && !!onChat || undefined}>
          <button id={`${suggestionsId}-${index}`} type="button" role="option" data-suggestion={match.suggestion || undefined} aria-selected={index === highlighted}
            onPointerDown={event => event.preventDefault()} onMouseMove={() => highlight(index)} onClick={() => choose(index)}>
            <match.icon size={16} aria-hidden="true" /><span>{match.suggestion ? <SuggestedSearch text={match.title} typed={query} /> : <><strong>{match.title}</strong><small>{match.detail}</small></>}</span>
          </button>
          {index === 0 && onChat && <button type="button" className="address-suggestion-chat" onPointerDown={event=>event.preventDefault()} onClick={()=>{const text=query;setSuggestionsOpen(false);inputRef.current?.blur();onChat(text);}}>Chat</button>}
        </div>)}
      </div>
      {(onNewGroup || onMoreActions) && <div className="address-suggestion-actions">
        {onNewGroup && <button type="button" onPointerDown={event=>event.preventDefault()} onClick={()=>{const text=engine?searchUrl(engine,query):query;setSuggestionsOpen(false);inputRef.current?.blur();onNewGroup(text);}}>New group</button>}
        {onMoreActions && <button type="button" onPointerDown={event=>event.preventDefault()} onClick={()=>{const text=query;setSuggestionsOpen(false);inputRef.current?.blur();onMoreActions(text);}}>More actions</button>}
      </div>}
    </Popover.Content>
    </Popover.Root>
  );
}

AddressBar.defaultProps = {
  developer: undefined,
  navigation: null,
  trailing: null,
  groupBadge: null,
  mediaControl: null,
};
