import { DeviceFrames } from './DeviceFrames';
import { DeviceList } from './DeviceList';
import { PhonePreview } from './PhonePreview';
import { PhoneSetup } from './PhoneSetup';
import { useEffect, useState, useRef } from 'react';
import { Button, Switch, Select } from '@radix-ui/themes';
import {
  Smartphone,
  X,
  RefreshCw,
  Settings,
  ArrowLeft,
  Circle,
  Copy,
  Camera,
  Download,
  Radio,
  Unplug,
  Pause,
  Play,
  Hand,
  ArrowDown,
  ArrowUp,
} from 'lucide-react';
import { browser } from '../../browser/client';
import type {
  DevicePreferences,
  Phone,
  DeviceState,
  DeviceRequest,
} from '../../browser/devices';
import { ChromeIconButton } from './ChromeIconButton';
import { EmptyState } from './EmptyState';
import { useAssistantPanelDocument } from './AssistantPanelContext';

const permissions: [keyof DevicePreferences, string, string][] = [
  [
    'enabled',
    'Connect phones',
    'Connect a phone, iOS simulator or Android emulator in Devices. Changing access ends the current connection.',
  ],
  ['internal', 'Kudium AI', 'Requests from browser chats.'],
  ['external', 'External AI', 'Requests from paired MCP clients.'],
  ['inspect', 'Screen inspection', 'Share the current app and control labels.'],
  [
    'screenshots',
    'Screenshots',
    'Share screen images with AI. Requires screen inspection.',
  ],
  [
    'interact',
    'Interaction',
    'Connect, open apps, tap, swipe, drag, long press and enter text.',
  ],
];
function message(error: unknown) {
  return String(error).replace(/^.*Error: /, '');
}
function useDevices(panel: boolean) {
  const document = useAssistantPanelDocument();
  const [state, setState] = useState<DeviceState>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true,
      revision = 0;
    const refresh = async (action: 'state' | 'show' = 'state') => {
      const current = ++revision;
      try {
        const next = await browser.devices({ action });
        if (active && current === revision) setState(next);
      } catch (e) {
        if (active) setError(message(e));
      }
    };
    const off = browser.onDevices(() => {
      if (!panel || !document.hidden) void refresh();
    });
    const visibility = () => {
      if (panel && document.hidden) {
        revision++;
        setState(undefined);
        void browser.devices({ action: 'hide' }).catch(() => {});
      } else void refresh(panel ? 'show' : 'state');
    };
    visibility();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      active = false;
      off();
      document.removeEventListener('visibilitychange', visibility);
      if (panel) void browser.devices({ action: 'hide' }).catch(() => {});
    };
  }, [panel, document]);
  return { state, error, setError };
}
export function DeviceSettings() {
  const { state, error, setError } = useDevices(false);
  const [busy, setBusy] = useState(false);
  return (
    <div className="preference-card">
      {error && <p role="alert">{error}</p>}
      {!state && !error && <p role="status">Loading access settings…</p>}
      {state &&
        permissions.map(([key, title, detail]) => {
          function save(value: DevicePreferences[keyof DevicePreferences]) {
            setBusy(true);
            setError('');
            void browser
              .devices({
                action: 'preferences',
                prefs: { ...state!.prefs, [key]: value },
              })
              .catch((e) => setError(message(e)))
              .finally(() => setBusy(false));
          }
          return key !== 'enabled' && !state.prefs.enabled ? null : (
            <div className="preference-row" key={key}>
              <div>
                <strong>{title}</strong>
                <p>
                  {key === 'enabled' && state.prefs.enabled
                    ? 'Choose Always allow for both the assistant and the action to skip prompts. Changing access disconnects the phone.'
                    : detail}
                </p>
              </div>
              {key === 'enabled' ? (
                <Switch
                  aria-label={title}
                  disabled={busy}
                  checked={state.prefs.enabled}
                  onCheckedChange={save}
                />
              ) : (
                <Select.Root
                  value={state.prefs[key]}
                  disabled={
                    busy ||
                    (key === 'screenshots' && state.prefs.inspect === 'deny')
                  }
                  onValueChange={(value) => {
                    if (
                      value === 'allow' ||
                      value === 'ask' ||
                      value === 'deny'
                    )
                      save(value);
                  }}
                >
                  <Select.Trigger aria-label={title} />
                  <Select.Content>
                    <Select.Item value="ask">Ask every time</Select.Item>
                    <Select.Item value="allow">Always allow</Select.Item>
                    <Select.Item value="deny">Deny</Select.Item>
                  </Select.Content>
                </Select.Root>
              )}
            </div>
          );
        })}
    </div>
  );
}
const settings = () => void browser.preferences('open', { section: 'devices' });
const lastDeviceKey = 'kudium-devices-last-choice';
function savedDevice() {
  try {
    return localStorage.getItem(lastDeviceKey) || '';
  } catch {
    return '';
  }
}
export function DevicesPanel() {
  const { state, error, setError } = useDevices(true);
  const [setupHelp, showSetup] = useState(false);
  const [target, setTarget] = useState<string>();
  const [remembered, remember] = useState(savedDevice);
  const restoreScan = useRef(false);
  const choose = (phone: Phone) => {
    if (!phone.choiceKey) return;
    remember(phone.choiceKey);
    try {
      localStorage.setItem(lastDeviceKey, phone.choiceKey);
    } catch {
      /* Optional preference. */
    }
  };
  const [working, setWorking] = useState('');
  const [frames] = useState(() => new DeviceFrames());
  const [frameError, setFrameError] = useState('');
  const [capture, setCapture] = useState('');
  const [scanned, setScanned] = useState(false);
  const inFlight = useRef<DeviceRequest['action'] | undefined>(undefined);
  const followUp = useRef<
    | { request: Extract<DeviceRequest, { action: 'swipe' }>; time: number }
    | undefined
  >(undefined);
  const refresh = useRef<(() => void) | undefined>(undefined);
  const connected = state?.connected;
  const pending = state?.pending;
  const [rememberRequest, setRememberRequest] = useState<string>();
  useEffect(() => {
    if (state?.acting) refresh.current?.();
  }, [state?.acting]);
  const matches = remembered
    ? state?.phones.filter((p) => p.choiceKey === remembered)
    : undefined;
  const phone = matches?.length === 1 ? matches[0] : undefined;
  const command = async (request: DeviceRequest): Promise<boolean> => {
    setError('');
    const control = [
      'pause',
      'resume',
      'takeover',
      'disconnect',
      'review',
    ].includes(request.action);
    const preview = refresh.current;
    if (control) followUp.current = undefined;
    else {
      if (inFlight.current) {
        // Keep only the newest deliberate swipe as a previous swipe finishes.
        // Never replay a coordinate tap on a screen that may have changed.
        if (inFlight.current === 'swipe' && request.action === 'swipe')
          followUp.current = { request, time: performance.now() };
        else followUp.current = undefined;
        return false;
      }
      inFlight.current = request.action;
      setTarget(
        request.action === 'boot' || request.action === 'connect'
          ? request.id
          : request.action === 'shutdown' && request.ids.length === 1
            ? request.ids[0]
            : undefined,
      );
      setWorking(request.action);
    }
    try {
      const reply = await browser.devices(request);
      if (request.action === 'scan') {
        setScanned(true);
        if (reply.phones.length) showSetup(false);
      }
      if (request.action === 'capture' && reply.image) setCapture(reply.image);
      return !!preview && preview === refresh.current;
    } catch (e) {
      followUp.current = undefined;
      if (request.action === 'scan') setScanned(true);
      const detail = message(e);
      // Missing prerequisites have their own actionable setup guide.
      if (request.action !== 'scan' || !detail.startsWith('Install Node.js'))
        setError(detail);
      return false;
    } finally {
      if (!control) {
        inFlight.current = undefined;
        const next = followUp.current;
        followUp.current = undefined;
        setWorking('');
        if (
          request.action !== 'capture' &&
          preview &&
          preview === refresh.current
        ) {
          if (next && performance.now() - next.time < 250)
            void command(next.request);
          else preview();
        }
      }
    }
  };
  // Run discovery once per visible, enabled panel. It
  // never opens Settings, changes permissions or reconnects automatically.
  useEffect(() => {
    if (!state) {
      restoreScan.current = false;
      return;
    }
    if (!state.prefs.enabled || connected) {
      restoreScan.current = false;
      return;
    }
    if (restoreScan.current || state.error || pending || state.controller)
      return;
    restoreScan.current = true;
    if (!state.phones.length) void command({ action: 'scan' });
  }, [state, connected, pending]);
  useEffect(() => {
    if (!connected) {
      frames.clear();
      setFrameError('');
      setCapture('');
      return;
    }
    if (pending || capture) return;
    let live = true;
    let streaming = false;
    let reading = false;
    let urgent = false;
    let activeUntil = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (!live || reading) return;
      if (!streaming && inFlight.current) {
        timer = setTimeout(tick, 80);
        return;
      }
      reading = true;
      urgent = false;
      let failed = false;
      try {
        const reply = await browser.devices({ action: 'frame' });
        streaming = !!reply.streaming;
        if (
          live &&
          (streaming || (!urgent && !inFlight.current)) &&
          (reply.frame || reply.image) &&
          reply.connected?.id === connected.id
        ) {
          frames.show(reply.frame ?? reply.image!);
          setFrameError('');
        }
      } catch {
        streaming = false;
        failed = true;
        if (live && !urgent && !inFlight.current)
          setFrameError('Preview interrupted. Retrying…');
      } finally {
        reading = false;
        if (live) {
          // The video read waits for the next frame and keeps at most one
          // request in flight. Only screenshot fallback needs a polling delay.
          if (streaming) {
            void tick();
            return;
          }
          const delay = urgent
            ? 0
            : failed
              ? 850
              : performance.now() < activeUntil
                ? 40
                : 350;
          timer = setTimeout(tick, delay);
        }
      }
    };
    refresh.current = () => {
      if (streaming) return;
      clearTimeout(timer);
      activeUntil = performance.now() + 1400;
      urgent = true;
      void tick();
    };
    void tick();
    return () => {
      live = false;
      refresh.current = undefined;
      followUp.current = undefined;
      clearTimeout(timer);
    };
  }, [connected?.id, pending?.id, capture]);

  return (
    <div className="phone-host">
      <section className="phone-panel" aria-label="Devices" inert={!!pending}>
        <div className="phone-bar">
          <div className="phone-identity">
            <strong>
              {connected?.name ||
                (state?.prefs.enabled
                  ? setupHelp
                    ? 'Device setup'
                    : 'Choose a device'
                  : 'Phone access')}
            </strong>
            {connected && (
              <span data-paused={state?.paused || undefined}>
                {state?.paused
                  ? 'AI paused'
                  : state?.controller || 'You have control'}
              </span>
            )}
          </div>
          {connected && (
            <>
              {state?.controller && (
                <ChromeIconButton
                  icon={Hand}
                  label="Take over"
                  onClick={() => void command({ action: 'takeover' })}
                />
              )}
              <ChromeIconButton
                icon={state?.paused ? Play : Pause}
                label={
                  state?.paused ? 'Resume AI requests' : 'Pause AI requests'
                }
                onClick={() =>
                  void command({ action: state?.paused ? 'resume' : 'pause' })
                }
              />
            </>
          )}
          {state?.prefs.enabled && !connected && !!state.phones.length && (
            <ChromeIconButton
              label="Refresh devices"
              icon={RefreshCw}
              disabled={!!working}
              onClick={() => void command({ action: 'scan' })}
            />
          )}
          {connected && (
            <ChromeIconButton
              label="Disconnect phone"
              icon={Unplug}
              onClick={() => void command({ action: 'disconnect' })}
            />
          )}
          <ChromeIconButton
            label="Device preferences"
            icon={Settings}
            onClick={settings}
          />
        </div>
        {!connected && (error || state?.error) && (
          <p role="alert">{error || state?.error}</p>
        )}
        {state?.error ? null : !state ? (
          !error && <p role="status">Loading devices…</p>
        ) : !state.prefs.enabled ? (
          <EmptyState
            icon={<Smartphone size={24} />}
            title="Connect your phone"
            description="View and control your phone here. You decide which requests to share with AI."
            action={{ label: 'Open Preferences', onClick: settings }}
          />
        ) : (
          <>
            {!connected ? (
              <>
                {state.phones.length && !setupHelp ? (
                  <DeviceList
                    phones={state.phones}
                    last={phone}
                    busy={working}
                    target={target}
                    open={(p) => {
                      if (!p.stopped) choose(p);
                      void command({
                        action: p.stopped ? 'boot' : 'connect',
                        id: p.id,
                      });
                    }}
                    stop={(ids) => void command({ action: 'shutdown', ids })}
                    setup={() => showSetup(true)}
                  />
                ) : !scanned && !state.phones.length && !error ? (
                  <p className="phone-searching" role="status">
                    Looking for devices…
                  </p>
                ) : (
                  <>
                    {setupHelp && !!state.phones.length && (
                      <Button
                        variant="soft"
                        color="gray"
                        size="1"
                        onClick={() => showSetup(false)}
                      >
                        Back to devices
                      </Button>
                    )}
                    <PhoneSetup
                      scanned={scanned && !state.phones.length && !error}
                      scanning={working === 'scan'}
                      scan={() => void command({ action: 'scan' })}
                    />
                  </>
                )}
              </>
            ) : (
              <>
                <PhonePreview
                  key={connected.id}
                  platform={connected.platform}
                  frames={frames}
                  image={capture}
                  captured={!!capture}
                  stale={!!frameError}
                  pending={!!pending}
                  onTap={(x, y) => command({ action: 'tap', x, y })}
                  onKey={async (input) => {
                    if ('key' in input && input.key === 'backspace') {
                      setError(
                        'Use the phone’s on-screen keyboard to delete sent text.',
                      );
                      return false;
                    }
                    return command({
                      action: 'keyboard',
                      input,
                      phoneId: connected.id,
                    });
                  }}
                  onSwipe={(x, y, endX, endY) =>
                    void command({ action: 'swipe', x, y, endX, endY })
                  }
                >
                  {capture ? (
                    <>
                      <ChromeIconButton
                        label="Live view"
                        icon={Radio}
                        onClick={() => setCapture('')}
                      />
                      <a
                        className="chrome-icon-button"
                        aria-label="Save image"
                        title="Save image"
                        download="phone.jpg"
                        href={'data:image/jpeg;base64,' + capture}
                      >
                        <Download size={16} aria-hidden />
                      </a>
                    </>
                  ) : (
                    <>
                      {connected.platform === 'android' && (
                        <ChromeIconButton
                          label="Back"
                          icon={ArrowLeft}
                          onClick={() => void command({ action: 'back' })}
                        />
                      )}
                      <ChromeIconButton
                        label="Home"
                        icon={Circle}
                        onClick={() => void command({ action: 'home' })}
                      />
                      <ChromeIconButton
                        label="App switcher"
                        icon={Copy}
                        onClick={() => void command({ action: 'app-switcher' })}
                      />
                      <ChromeIconButton
                        label="Scroll up"
                        icon={ArrowUp}
                        onClick={() =>
                          void command({ action: 'scroll', direction: 'up' })
                        }
                      />
                      <ChromeIconButton
                        label="Scroll down"
                        icon={ArrowDown}
                        onClick={() =>
                          void command({ action: 'scroll', direction: 'down' })
                        }
                      />
                      <ChromeIconButton
                        label="Capture screenshot"
                        icon={Camera}
                        onClick={() => void command({ action: 'capture' })}
                      />
                    </>
                  )}
                </PhonePreview>
              </>
            )}
          </>
        )}
      </section>
      {connected && !pending && (error || (frameError && !capture)) && (
        <div className="phone-notice" role={error ? 'alert' : 'status'}>
          <span>{error || frameError}</span>
          {error && (
            <ChromeIconButton
              label="Dismiss message"
              icon={X}
              onClick={() => setError('')}
            />
          )}
        </div>
      )}
      {pending && (
        <div className="phone-shade">
          <section
            role="dialog"
            key={pending.id}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                void command({
                  action: 'review',
                  id: pending.id,
                  allow: false,
                });
              }
            }}
            className="phone-review"
            aria-label="Review device request"
          >
            <strong>{pending.who}</strong>
            <div>
              {pending.detail}
              {pending.image && (
                <img
                  alt="Screenshot for review"
                  src={'data:image/jpeg;base64,' + pending.image}
                />
              )}
            </div>
            {pending.rememberLabel && (
              <label className="phone-grant">
                <input
                  type="checkbox"
                  checked={rememberRequest === pending.id}
                  onChange={(event) =>
                    setRememberRequest(
                      event.target.checked ? pending.id : undefined,
                    )
                  }
                />
                {pending.rememberLabel}
              </label>
            )}
            <footer>
              <Button
                size="1"
                variant="soft"
                color="gray"
                onClick={() =>
                  void command({
                    action: 'review',
                    id: pending.id,
                    allow: false,
                  })
                }
              >
                Decline
              </Button>
              <Button
                size="1"
                onClick={(event) => {
                  if (event.nativeEvent.isTrusted)
                    void command({
                      action: 'review',
                      id: pending.id,
                      allow: true,
                      remember: rememberRequest === pending.id,
                    });
                }}
              >
                {rememberRequest === pending.id
                  ? 'Allow for session'
                  : 'Allow once'}
              </Button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}
