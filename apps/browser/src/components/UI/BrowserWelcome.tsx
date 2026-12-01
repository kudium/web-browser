/* Optional callbacks retain standalone start-page behavior. */
/* eslint-disable react/require-default-props */
import { lazy, Suspense, useEffect, useState } from 'react';
import kudiumLogo from '../../../assets/app-icon.png';
import { browser } from '../../browser/client';
import type { OnboardingAction } from '../../browser/onboarding';
const BrowserOnboarding = lazy(() =>
  import('./BrowserOnboarding').then((module) => ({
    default: module.BrowserOnboarding,
  })),
);

function WelcomeShortcuts({
  floating = false,
  onTour,
}: {
  floating?: boolean;
  onTour: () => void;
}) {
  return (
    <nav
      className={`browser-welcome-shortcuts${floating ? ' browser-start-actions' : ''}`}
      aria-label="Browser shortcuts"
    >
      <button type="button" onClick={onTour}>
        Take a tour
      </button>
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
      ).map((item) => (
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
}: {
  privateMode?: boolean;
  preview?: boolean;
  passive?: boolean;
  onShowTour?: () => void;
  onAction?: (action: OnboardingAction) => Promise<void> | void;
}) {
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
          className="browser-showcase"
          title="Start page website"
          src={
            startPage === 'custom' && customURL
              ? customURL
              : 'https://browser.kudium.com'
          }
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
        />
      )}
      {!preview && completed && (
        <WelcomeShortcuts
          floating
          onTour={onShowTour || (() => setReplay(true))}
        />
      )}
    </section>
  );
}
