/* Optional callbacks use the standalone tour defaults. */
/* eslint-disable react/require-default-props */
import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCheck,
  ChevronRight,
  Compass,
  Copy,
  Dock,
  Folder,
  Layers,
  Mail,
  MessageCircle,
  PanelsTopLeft,
  Power,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Target,
  Terminal,
  type LucideIcon,
} from 'lucide-react';
import kudiumLogo from '../../../assets/app-icon.png';
import { browser } from '../../browser/client';
import type {
  PreferenceAction,
  PreferenceInfo,
} from '../../browser/preferences';
import {
  EXTERNAL_AI_SETUP_COMMAND,
  onboardingFeatures,
  onboardingSteps,
  type OnboardingAction,
} from '../../browser/onboarding';

const icons: Record<OnboardingAction, LucideIcon> = {
  group: Folder,
  collection: Layers,
  focus: Target,
  note: StickyNote,
  todo: CheckCheck,
  chat: MessageCircle,
  terminal: Terminal,
  panels: PanelsTopLeft,
  email: Mail,
  external: Sparkles,
};
type Feature = keyof typeof onboardingFeatures;

/** Illustrations use local HTML/SVG, with no remote assets or live user data. */
function FeatureArt({ feature }: { feature: Feature }) {
  const Icon = icons[feature];
  return (
    <div
      className={`onboarding-feature-art onboarding-art-${feature}`}
      aria-hidden="true"
    >
      <div className="onboarding-art-surface">
        {feature === 'group' ? (
          <>
            <div className="onboarding-art-row">
              <Folder size={14} /> Work <span className="onboarding-art-dot" />
            </div>
            <div className="onboarding-art-row">
              <Folder size={14} /> Personal{' '}
              <span className="onboarding-art-dot" />
            </div>
            <div className="onboarding-art-session">
              <ShieldCheck size={12} /> Separate sessions
            </div>
          </>
        ) : feature === 'collection' ? (
          <>
            <div className="onboarding-art-row">
              <Layers size={15} /> Projects
            </div>
            <div className="onboarding-art-row onboarding-art-indent">
              <Folder size={13} /> Studio
            </div>
            <div className="onboarding-art-row onboarding-art-indent">
              <Folder size={13} /> Research
            </div>
          </>
        ) : feature === 'focus' ? (
          <>
            <div className="onboarding-art-row onboarding-art-faded">
              <span className="onboarding-art-line" />
            </div>
            <div className="onboarding-art-row onboarding-art-selected">
              <Target size={16} /> Research
            </div>
            <div className="onboarding-art-row onboarding-art-faded">
              <span className="onboarding-art-line" />
            </div>
          </>
        ) : feature === 'note' ? (
          <>
            <strong>A little idea</strong>
            <span className="onboarding-art-line" />
            <span className="onboarding-art-line onboarding-art-short" />
            <span className="onboarding-art-line" />
          </>
        ) : feature === 'todo' ? (
          <>
            <div className="onboarding-art-row">
              <span className="onboarding-art-check">
                <Check size={10} />
              </span>{' '}
              Sketch an idea
            </div>
            <div className="onboarding-art-row">
              <span className="onboarding-art-check" /> Make it happen
            </div>
            <div className="onboarding-art-row">
              <span className="onboarding-art-check" /> Take a break
            </div>
          </>
        ) : feature === 'chat' ? (
          <>
            <div className="onboarding-art-bubble">
              Help me think this through.
            </div>
            <div className="onboarding-art-answer">
              <Sparkles size={14} />
              <span className="onboarding-art-line" />
            </div>
            <span className="onboarding-art-line onboarding-art-short" />
          </>
        ) : feature === 'terminal' ? (
          <>
            <div className="onboarding-art-terminal-title">
              <span />
              <span />
              <span /> <small>Studio</small>
            </div>
            <code>
              <span>~/studio</span>
              <br />$ <span className="onboarding-art-cursor" />
            </code>
          </>
        ) : feature === 'panels' ? (
          <div className="onboarding-art-panels">
            <div>
              <PanelsTopLeft size={20} />
              <span className="onboarding-art-line" />
              <span className="onboarding-art-line" />
            </div>
            <div>
              <StickyNote size={20} />
              <span className="onboarding-art-line" />
              <span className="onboarding-art-line" />
            </div>
          </div>
        ) : (
          <>
            <div className="onboarding-art-mail">
              <Mail size={22} />
              <ShieldCheck size={15} />
            </div>
            <strong>studio@alias.example</strong>
            <div className="onboarding-art-row">
              <ArrowRight size={12} /> Your inbox
            </div>
          </>
        )}
      </div>
      <span className="onboarding-feature-icon">
        <Icon size={22} strokeWidth={1.65} />
      </span>
    </div>
  );
}

function SetupOptions() {
  const finishing = useRef(false);
  const [info, setInfo] = useState<PreferenceInfo>();
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState<string[]>([]);
  const [error, setError] = useState('');
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    void browser
      .preferenceAction('info')
      .then((value) => {
        if (live.current) setInfo(value as PreferenceInfo);
        return null;
      })
      .catch(() => {
        if (live.current)
          setError(
            'System settings are unavailable right now. You can still start browsing.',
          );
      });
    return () => {
      live.current = false;
    };
  }, []);
  const options = [
    {
      title: 'Default browser',
      description: 'Open links from other apps in Kudium.',
      icon: Compass,
      action: 'set-default-browser',
      cta: 'Make default',
      done: info?.defaultBrowser,
    },
    ...(info?.platform === 'darwin'
      ? [
          {
            title: 'Keep in Dock',
            description: 'Find Kudium, then drag it into your Dock.',
            icon: Dock,
            action: 'reveal-app-for-dock',
            cta: 'Show in Finder',
            done: false,
          },
        ]
      : []),
    ...(['darwin', 'win32'].includes(info?.platform || '')
      ? [
          {
            title: 'Open at login',
            description: 'Have your workspace ready when you sign in.',
            icon: Power,
            action: 'enable-open-at-login',
            cta: 'Enable',
            done: info?.openAtLogin,
          },
        ]
      : []),
  ];
  async function apply(action: string) {
    if (finishing.current) return;
    finishing.current = true;
    setBusy(true);
    setError('');
    try {
      await browser.preferenceAction(action as PreferenceAction);
      if (!live.current) return;
      if (action === 'reveal-app-for-dock')
        setApplied((current) => [...current, action]);
      else {
        const details = await browser.preferenceAction('info');
        if (live.current) setInfo(details as PreferenceInfo);
      }
    } catch (failure) {
      if (live.current)
        setError(
          failure instanceof Error
            ? failure.message
            : 'Could not apply this setting. Try again.',
        );
    } finally {
      finishing.current = false;
      if (live.current) setBusy(false);
    }
  }
  return (
    <div className="onboarding-setup">
      <div className="browser-onboarding-options">
        {options.map((option) => {
          const Icon = option.icon;
          return (
            <div className="browser-onboarding-option" key={option.action}>
              <Icon size={22} strokeWidth={1.5} aria-hidden="true" />
              <div>
                <h2>{option.title}</h2>
                <p>{option.description}</p>
              </div>
              <button
                type="button"
                className="browser-onboarding-option-action"
                disabled={busy || option.done || !info?.systemSetupAvailable}
                onClick={() => void apply(option.action)}
              >
                {option.done ? (
                  <>
                    <Check size={14} /> Enabled
                  </>
                ) : applied.includes(option.action) ? (
                  'Show again'
                ) : (
                  option.cta
                )}
              </button>
            </div>
          );
        })}
      </div>
      {info && !info.systemSetupAvailable && (
        <p className="browser-onboarding-note">
          These settings are available in the installed app.
        </p>
      )}
      {error && (
        <p role="alert" className="browser-onboarding-note">
          {error}
        </p>
      )}
      <div className="onboarding-setup-note">
        <ShieldCheck size={18} aria-hidden="true" />
        <p>
          Choose what you need. AI connections, email accounts and external
          control are set up separately, when you’re ready.
        </p>
      </div>
    </div>
  );
}

export function BrowserOnboarding({
  onComplete,
  onAction,
}: {
  onComplete: () => Promise<void> | void;
  onAction?: (action: OnboardingAction) => Promise<void> | void;
}) {
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<Feature>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const live = useRef(true);
  const chapter = onboardingSteps[index];
  const currentPage = useRef(index);
  currentPage.current = index;
  const finishing = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    setSelected(undefined);
    setCopied(false);
    setError('');
    heading.current?.focus({ preventScroll: true });
  }, [index]);
  function move(next: number) {
    if (!busy)
      setIndex(Math.max(0, Math.min(onboardingSteps.length - 1, next)));
  }
  async function finish(action?: OnboardingAction) {
    if (finishing.current) return;
    finishing.current = true;
    setBusy(true);
    setError('');
    try {
      await onComplete();
      if (action) await onAction?.(action);
    } catch (failure) {
      if (live.current)
        setError(
          failure instanceof Error
            ? failure.message
            : 'Could not finish setup. Please try again.',
        );
    } finally {
      finishing.current = false;
      if (live.current) setBusy(false);
    }
  }
  async function copyCommand() {
    const page = currentPage.current;
    try {
      await navigator.clipboard.writeText(EXTERNAL_AI_SETUP_COMMAND);
      if (live.current && currentPage.current === page) setCopied(true);
    } catch {
      if (live.current && currentPage.current === page)
        setError('Could not copy. Select the command and copy it manually.');
    }
  }
  return (
    <section
      className="browser-onboarding browser-feature-tour"
      aria-label="Get to know Kudium"
      onKeyDownCapture={(event) => {
        if (
          busy ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          (event.target instanceof Element &&
            event.target.closest(
              'input, textarea, [contenteditable], .onboarding-command',
            ))
        )
          return;
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          move(index + 1);
        }
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          move(index - 1);
        }
      }}
    >
      <header className="onboarding-brand">
        <img src={kudiumLogo} alt="" />
        <span>Kudium Browser</span>
        <button
          type="button"
          className="onboarding-skip"
          disabled={busy}
          onClick={() => void finish()}
        >
          Skip tour
        </button>
      </header>
      <div className="onboarding-page" key={chapter.id}>
        <div className="onboarding-introduction">
          <span className="onboarding-eyebrow">{chapter.label}</span>
          <h1 ref={heading} tabIndex={-1}>
            {chapter.title}
          </h1>
          <p>{chapter.description}</p>
          <span className="onboarding-page-count">
            {index + 1} of {onboardingSteps.length}
          </span>
        </div>
        <div className="onboarding-showcase">
          {!!chapter.features.length && (
            <>
              <div className="onboarding-feature-grid">
                {chapter.features.map((feature) => {
                  const item = onboardingFeatures[feature];
                  return (
                    <button
                      type="button"
                      className="onboarding-feature-card"
                      key={feature}
                      aria-expanded={selected === feature}
                      aria-controls="onboarding-feature-detail"
                      onClick={() =>
                        setSelected((current) =>
                          current === feature ? undefined : feature,
                        )
                      }
                    >
                      <FeatureArt feature={feature} />
                      <span className="onboarding-feature-copy">
                        <strong>{item.title}</strong>
                        <span>{item.caption}</span>
                        <ChevronRight size={15} aria-hidden="true" />
                      </span>
                    </button>
                  );
                })}
              </div>
              <div
                id="onboarding-feature-detail"
                className="onboarding-feature-detail"
                aria-live="polite"
              >
                {selected ? (
                  <>
                    <p>{onboardingFeatures[selected].detail}</p>
                    {onAction && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void finish(selected)}
                      >
                        {onboardingFeatures[selected].action}
                        <ArrowRight size={14} aria-hidden="true" />
                      </button>
                    )}
                  </>
                ) : (
                  <p>Choose a feature to take a closer look.</p>
                )}
              </div>
            </>
          )}
          {chapter.id === 'external' && (
            <div className="onboarding-external">
              <div className="onboarding-connector-art" aria-hidden="true">
                <span>
                  <Terminal size={32} />
                  <small>Your AI client</small>
                </span>
                <div className="onboarding-connector-line">
                  <span />
                  <ShieldCheck size={20} />
                  <span />
                </div>
                <span>
                  <img src={kudiumLogo} alt="" />
                  <small>Your browser</small>
                </span>
              </div>
              <h2>Your tools, connected.</h2>
              <p>
                Enable External control in Preferences → AI Assistant → External
                AI, then run this in your terminal:
              </p>
              <div className="onboarding-command">
                <code>{EXTERNAL_AI_SETUP_COMMAND}</code>
                <button
                  type="button"
                  aria-label={copied ? 'Command copied' : 'Copy setup command'}
                  onClick={() => void copyCommand()}
                >
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                </button>
              </div>
              <p className="onboarding-external-note">
                Approve the connector in Kudium, then restart your AI client.
                You choose its access; disabling External control stops the
                connection.
              </p>
              {onAction && (
                <button
                  type="button"
                  className="onboarding-inline-action"
                  disabled={busy}
                  onClick={() => void finish('external')}
                >
                  Open AI preferences
                  <ArrowRight size={14} />
                </button>
              )}
            </div>
          )}
          {chapter.id === 'setup' && <SetupOptions />}
        </div>
      </div>
      <footer className="onboarding-tour-footer">
        <button
          type="button"
          className="onboarding-back"
          aria-label="Previous page"
          disabled={index === 0 || busy}
          onClick={() => move(index - 1)}
        >
          <ArrowLeft size={18} />
        </button>
        <nav className="onboarding-progress" aria-label="Tour pages">
          {onboardingSteps.map((step, number) => (
            <button
              key={step.id}
              type="button"
              aria-label={step.label}
              aria-current={number === index ? 'step' : undefined}
              disabled={busy}
              onClick={() => move(number)}
            >
              <span />
            </button>
          ))}
        </nav>
        <button
          type="button"
          className="browser-onboarding-primary"
          disabled={busy}
          onClick={() =>
            index === onboardingSteps.length - 1
              ? void finish()
              : move(index + 1)
          }
        >
          {busy
            ? 'One moment…'
            : index === onboardingSteps.length - 1
              ? 'Start browsing'
              : 'Continue'}
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      </footer>
      {error && (
        <p className="onboarding-tour-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
