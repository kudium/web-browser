/* Optional callbacks retain standalone start-page behavior. */
/* eslint-disable react/require-default-props */
import { lazy, Suspense, useEffect, useState, useRef, useMemo, useCallback } from 'react';
import kudiumLogo from '../../../assets/app-icon.png';
import { browser } from '../../browser/client';
import type { OnboardingAction } from '../../browser/onboarding';
import type { IApp } from '../../types';
import { normalizeFocusColor } from '../../utils/focusColor';
import { resolveAddress } from '../../utils/navigation';
const hostedStartPage = 'https://browser.kudium.com/new-tab';
const defaultStartPage = process.env.NODE_ENV === 'development' && ['http:', 'https:'].includes(window.location.protocol)
  ? new URL('/kudium-new-tab?v=7', window.location.origin).href : hostedStartPage;
const startPageOrigin = new URL(defaultStartPage).origin;
const BrowserOnboarding = lazy(() =>
  import('./BrowserOnboarding').then((module) => ({
    default: module.BrowserOnboarding,
  })),
);

function WelcomeShortcuts({
  floating = false,
  compact = false,
  onTour,
}: {
  floating?: boolean;
  compact?: boolean;
  onTour: () => void;
}) {
  return (
    <nav
      className={`browser-welcome-shortcuts${floating ? ' browser-start-actions' : ''}${compact ? ' browser-start-actions-compact' : ''}`}
      aria-label="Browser shortcuts"
    >
      {!compact && (
        <button type="button" onClick={onTour}>
          Take a tour
        </button>
      )}
      {(
        [
          {
            label: 'Change start page',
            name: 'Change start page',
            section: 'appearance',
          },
          {
            label: 'Global hooks',
            name: 'Manage global hooks',
            section: 'hooks',
          },
          { label: 'Import', name: 'Import browsing data', section: 'import' },
        ] as const
      )
        .filter((item) => !compact || item.section === 'appearance')
        .map((item) => (
          <button
            key={item.section}
            type="button"
            aria-label={item.name}
            title={item.name}
            onClick={() => {
              void browser
                .preferences('open', { section: item.section })
                .catch(() => {});
            }}
          >
            {item.label}
          </button>
        ))}
    </nav>
  );
}

export function BrowserWelcome({
  privateMode = false,
  preview = false,
  passive = false,
  onShowTour,
  onAction,
  onNavigate,
  groupSites,
  onSelectSite,
  accentColor,
}: {
  privateMode?: boolean;
  preview?: boolean;
  passive?: boolean;
  onNavigate?: (url: string) => void;
  groupSites?: Pick<IApp, 'id' | 'url' | 'name' | 'icon'>[];
  onSelectSite?: (id: string) => void;
  accentColor?: string;
  onShowTour?: () => void;
  onAction?: (action: OnboardingAction) => Promise<void> | void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [inheritedAccent, setInheritedAccent] = useState<string>();
  useEffect(() => {
    if (accentColor || privateMode) return undefined;
    const bridge = window.electron?.appTheme;
    if (!bridge) return undefined;
    let live = true, updated = false;
    const off = bridge.onChanged(theme => { updated = true; if (live) setInheritedAccent(theme?.primary); });
    void bridge.get().then(theme => { if (live && !updated) setInheritedAccent(theme?.primary); }).catch(() => {});
    return () => { live = false; off(); };
  }, [accentColor, privateMode]);
  const spaceAccent = normalizeFocusColor(accentColor ?? inheritedAccent);
  const sites = useMemo(() => groupSites?.flatMap(site => {
    try {
      const url = new URL(site.url);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return [];
      return [{ id: site.id, url: url.href, title: site.name || url.hostname,
        // Only cached raster icons, no new remote requests or local file access.
        icon: /^data:image\/(?:png|jpeg|webp|gif|x-icon|vnd.microsoft.icon);base64,/i.test(site.icon || '') ? site.icon : undefined }];
    } catch { return []; }
  }), [groupSites]);
  const sendSites = useCallback(() => {
    if (privateMode || frame.current?.src !== defaultStartPage) return;
    frame.current.contentWindow?.postMessage({ type: 'kudium-new-tab-appearance', accent: spaceAccent ?? null }, startPageOrigin);
    if (preview) return;
    frame.current.contentWindow?.postMessage({ type: 'kudium-new-tab-sites', sites: sites ?? null }, startPageOrigin);
  }, [sites, spaceAccent, preview, privateMode]);
  useEffect(sendSites, [sendSites]);
  useEffect(() => {
    if (preview || privateMode) return undefined;
    const open = (event: MessageEvent) => {
      if (
        event.source !== frame.current?.contentWindow ||
        event.origin !== startPageOrigin ||
        frame.current?.src !== defaultStartPage
      )
        return;
      const data = event.data;
      if (data?.type === 'kudium-new-tab-ready') { sendSites(); return; }
      if (data?.type === 'kudium-new-tab-select') {
        if (typeof data.id === 'string' && sites?.some(site => site.id === data.id)) onSelectSite?.(data.id);
        return;
      }
      const searching = data?.type === 'kudium-new-tab-search';
      if (!searching && data?.type !== 'kudium-new-tab-open') return;
      const value = searching ? data.query : data.url;
      if (typeof value !== 'string' || !value.trim() || value.length > (searching ? 2048 : 8192)) return;
      try {
        // The browser resolves raw input using the same cached, validated
        // search-engine preference as its address bar. The page owns no engine.
        const url = new URL(searching ? resolveAddress(value) : value);
        if (
          ['http:', 'https:'].includes(url.protocol) &&
          !url.username &&
          !url.password
        )
          onNavigate?.(url.href);
      } catch {}
    };
    window.addEventListener('message', open);
    return () => window.removeEventListener('message', open);
  }, [onNavigate, onSelectSite, sites, sendSites, preview, privateMode]);
  const [startPage, setStartPage] = useState<'kudium' | 'blank' | 'custom'>(
    'kudium',
  );
  const [startPageURL, setStartPageURL] = useState('');
  const [ready, setReady] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [replay, setReplay] = useState(false);
  useEffect(() => {
    if (privateMode) {
      setReady(true);
      setCompleted(true);
      return undefined;
    }
    let active = true;
    void browser
      .preferences('get')
      .then((preferences) => {
        if (!active) return null;
        setCompleted(preview || preferences.setupCompleted);
        setStartPage(preferences.startPage || 'kudium');
        setStartPageURL(preferences.startPageURL || '');
        setReady(true);
        return null;
      })
      .catch(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, [privateMode, preview]);
  useEffect(
    () =>
      browser.onPreferences((preferences) => {
        setCompleted(preview || preferences.setupCompleted);
        setStartPage(preferences.startPage || 'kudium');
        setStartPageURL(preferences.startPageURL || '');
      }),
    [preview],
  );
  async function finish() {
    if (!completed)
      await browser.preferences('update', { setupCompleted: true });
    setCompleted(true);
    setReplay(false);
  }
  if (!ready) return null;
  if (privateMode)
    return (
      <section className="browser-onboarding">
        <div className="browser-onboarding-card">
          <h1>Private browsing</h1>
          <p>Use the address bar or open a tab to start browsing.</p>
          <p>
            Your private tabs and website data stay out of your regular
            workspace. Downloaded files remain on your computer.
          </p>
        </div>
      </section>
    );
  if ((!completed && !passive) || replay)
    return (
      <Suspense
        fallback={
          <div className="browser-window-loading">Opening your tour…</div>
        }
      >
        <BrowserOnboarding onComplete={finish} onAction={onAction} />
      </Suspense>
    );
  const customURL = (() => {
    try {
      const parsed = new URL(startPageURL);
      return ['http:', 'https:'].includes(parsed.protocol) &&
        !parsed.username &&
        !parsed.password
        ? parsed.href
        : '';
    } catch {
      return '';
    }
  })();
  return (
    <section className="browser-start-page" aria-label="Start page">
      {startPage === 'blank' || !completed ? (
        <div className="browser-start-blank">
          <img src={kudiumLogo} alt="Kudium" />
          <p>Open a tab or enter an address to start browsing.</p>
        </div>
      ) : (
        <iframe
          ref={frame}
          onLoad={sendSites}
          className="browser-showcase"
          title="Start page website"
          src={
            startPage === 'custom' && customURL && customURL !== hostedStartPage
              ? customURL
              : defaultStartPage
          }
          sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
        />
      )}
      {!preview && completed && (
        <WelcomeShortcuts
          floating
          compact={startPage === 'kudium' || customURL === hostedStartPage}
          onTour={onShowTour || (() => setReplay(true))}
        />
      )}
    </section>
  );
}
