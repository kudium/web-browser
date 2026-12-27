import { DeviceFrames } from './DeviceFrames';
import { DeviceList } from './DeviceList';
import { PhonePreview } from './PhonePreview';
import { PhoneSetup } from './PhoneSetup';
import { useEffect, useState, useRef } from 'react';
import {
  PanelDialogContent,
  PanelDialogHeader,
  PanelDropdownContent,
  PanelPopoverContent,
} from './PanelDialog';
import {
  Button,
  Dialog,
  DropdownMenu,
  Switch,
  Select,
  Popover,
  TextField,
  TextArea,
} from '@radix-ui/themes';
import {
  Activity,
  ChevronDown,
  Smartphone,
  X,
  RefreshCw,
  Settings,
  ArrowLeft,
  House,
  GalleryHorizontalEnd,
  Camera,
  Ellipsis,
  Download,
  Radio,
  Unplug,
  Pause,
  Play,
  Hand,
  ChevronsDown,
  ChevronsUp,
} from 'lucide-react';
import { browser } from '../../browser/client';
import {
  controlsFor,
  deviceControls,
  openableLink,
} from '../../browser/devices';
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
  [
    'clipboard',
    'Clipboard writing',
    'Let AI replace text on the device clipboard. Clipboard contents stay unread.',
  ],
  [
    'transfer',
    'File transfers',
    'Send media, documents and text files to a device. Copies to iCloud Drive always ask first.',
  ],
];
function message(error: unknown) {
  return String(error).replace(/^.*Error: /, '');
}
function useDevices(panel: boolean, visible = true) {
  const document = useAssistantPanelDocument();
  const [state, setState] = useState<DeviceState>();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    return () => {
      if (panel) void browser.devices({ action: 'hide' }).catch(() => {});
    };
  }, [panel]);
  useEffect(() => {
    let active = true,
      revision = 0;
    const refresh = async (action: 'state' | 'show' = 'state') => {
      const current = ++revision;
      try {
        const next = await browser.devices({ action });
        if (active && current === revision) {
          setState(next);
          setReady(true);
        }
      } catch (e) {
        if (active && current === revision) {
          if (action === 'show') setState(undefined);
          setError(message(e));
        }
      }
    };
    const off = browser.onDevices(() => {
      if (!panel || (visible && !document.hidden)) void refresh();
    });
    const visibility = () => {
      if (!visible || document.hidden) setReady(false);
      // Another app or Space in front also reports a hidden document. Keep
      // the connection and last screen for the user's return.
      if (panel && (!visible || document.hidden)) {
        revision++;
        void browser.devices({ action: 'suspend' }).catch(() => {});
      } else void refresh(panel ? 'show' : 'state');
    };
    visibility();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      active = false;
      off();
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [panel, document, visible]);
  return { state, error, setError, ready };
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
function LiveDevice({
  phone,
  select,
  disabled,
}: {
  phone: Phone;
  select: () => void;
  disabled: boolean;
}) {
  const [frames] = useState(() => new DeviceFrames());
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      try {
        const { frame, image } = await browser.devices({
          action: 'session-frame',
          id: phone.id,
        });
        if (live && (frame || image)) frames.show(frame ?? image!);
        if (live && image) {
          timer = setTimeout(read, 1000);
          return;
        }
      } catch {
        /* A focus change cancels the previous read. */
      }
      if (live) timer = setTimeout(read, 180);
    };
    void read();
    return () => {
      live = false;
      clearTimeout(timer);
      frames.clear();
    };
  }, [phone.id, frames]);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={select}
      aria-label={'Focus ' + phone.name}
      title={phone.name}
    >
      <img
        ref={frames.attach}
        alt=""
        onLoad={frames.decoded}
        onError={frames.failed}
      />
      <canvas hidden aria-hidden ref={frames.attachCanvas} />
      <span>{phone.name}</span>
    </button>
  );
}
function PreviewDetails({
  frames,
  wireless,
}: {
  frames: DeviceFrames;
  wireless: boolean;
}) {
  const [hardware, setHardware] = useState(frames.preferHardware);
  const [sample, setSample] = useState(() => frames.stats.snapshot());
  useEffect(() => {
    const timer = setInterval(() => setSample(frames.stats.snapshot()), 500);
    return () => clearInterval(timer);
  }, [frames]);
  const ms = (value?: number) =>
    value === undefined ? '…' : Math.round(value) + ' ms';
  const live = !!sample.mode && sample.mode !== 'Screenshots';
  return (
    <div className="phone-timings">
      <strong>
        {live && wireless ? 'Wi-Fi video' : (sample.mode ?? 'Connecting…')}
      </strong>
      <dl>
        <dt>Preview rate</dt>
        <dd>{sample.fps} fps</dd>
        <dt>
          {!live ? 'Screenshot request' : wireless ? 'Capture' : 'Capture age'}
        </dt>
        <dd>{ms(sample.capture)}</dd>
        {sample.encode !== undefined && (
          <>
            {sample.queue !== undefined && (
              <>
                <dt>Encoder wait</dt>
                <dd>{ms(sample.queue)}</dd>
              </>
            )}
            <dt>Encode</dt>
            <dd>{ms(sample.encode)}</dd>
            {/* The phone's clock can differ, so Wi-Fi travel time is unknown. */}
            {!wireless && (
              <>
                <dt>Transfer</dt>
                <dd>{ms(sample.transport)}</dd>
              </>
            )}
          </>
        )}
        <dt>Decode and draw</dt>
        <dd>{ms(sample.decode)}</dd>
        <dt>Wait for next paint</dt>
        <dd>{ms(sample.paint)}</dd>
        <dt>Last input round trip</dt>
        <dd>{ms(sample.input)}</dd>
      </dl>
      {live && !wireless && frames.supportsHardware && (
        <label>
          Prefer H.264
          <Switch
            size="1"
            checked={hardware}
            onCheckedChange={(checked) => {
              frames.preferHardware = checked;
              setHardware(checked);
            }}
          />
        </label>
      )}
      <p>
        {sample.mode === 'Screenshots'
          ? wireless
            ? 'Live video starts when phone controls are ready. Screenshots are used until then.'
            : 'Connect by USB and allow Camera access for live video.'
          : wireless
            ? 'A USB data cable gives smoother video. Kudium switches automatically.'
            : 'Input timing ends when the phone command returns. It excludes screen refresh.'}
      </p>
    </div>
  );
}
const previewDuringInput = new Set<DeviceRequest['action']>([
  'tap',
  'swipe',
  'scroll',
  'home',
  'app-switcher',
  'keyboard',
]);
export function DevicesPanel({ active: visible = true }: { active?: boolean }) {
  const { state, error, setError, ready } = useDevices(true, visible);
  // Revalidate the connection before accepting input or starting any previews.
  const active = visible && ready;
  const [setupHelp, showSetup] = useState<boolean>();
  const [switchOpen, setSwitchOpen] = useState(false);
  const [transfer, setTransfer] = useState<{ id: string; message: string }>();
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
  const [fallbackId, setFallbackId] = useState<string>();
  const [videoId, setVideoId] = useState<string>();
  const [directId, setDirectId] = useState<string>();
  const [frameError, setFrameError] = useState('');
  const [capture, setCapture] = useState('');
  const [scanned, setScanned] = useState(false);
  useEffect(() => {
    if (state?.connected) setScanned(false);
  }, [state?.connected]);
  const inFlight = useRef<DeviceRequest['action'] | undefined>(undefined);
  const followUp = useRef<
    | { request: Extract<DeviceRequest, { action: 'swipe' }>; time: number }
    | undefined
  >(undefined);
  const refresh = useRef<(() => void) | undefined>(undefined);
  const connected = state?.connected;
  const wireless = connected?.connection === 'wifi';
  const pending = state?.pending;
  const expanded = setupHelp ?? !state?.phones.length;
  useEffect(() => {
    setCapture('');
    setFrameError('');
  }, [connected?.id]);
  useEffect(() => {
    setSwitchOpen(false);
  }, [connected?.id, pending?.id]);
  const [rememberRequest, setRememberRequest] = useState<string>();
  useEffect(() => {
    if (state?.acting) refresh.current?.();
  }, [state?.acting]);
  const matches = remembered
    ? state?.phones.filter((p) => p.choiceKey === remembered)
    : undefined;
  const phone = matches?.length === 1 ? matches[0] : undefined;
  const [entry, setEntry] = useState<{ deviceId: string; kind: 'clipboard' | 'link'; value: string }>();
  const copying = entry?.kind === 'clipboard';
  const validEntry = copying ? !!entry.value.trim() : openableLink(entry?.value.trim());
  useEffect(() => { setEntry(undefined); }, [connected?.id, active]);
  const command = async (request: DeviceRequest): Promise<boolean> => {
    setError('');
    setTransfer(undefined);
    const control = [
      'pause',
      'resume',
      'takeover',
      'disconnect',
      'disconnect-all',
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
        request.action === 'boot' ||
          request.action === 'connect' ||
          request.action === 'switch'
          ? request.id
          : request.action === 'shutdown' && request.ids.length === 1
            ? request.ids[0]
            : undefined,
      );
      setWorking(request.action);
    }
    try {
      const inputStart = performance.now();
      const stats = frames.stats;
      const result = browser.devices({ focusedId: connected?.id, ...request });
      if (
        connected?.platform === 'ios' &&
        previewDuringInput.has(request.action)
      )
        preview?.();
      const reply = await result;
      if (previewDuringInput.has(request.action) && preview === refresh.current)
        stats.input = performance.now() - inputStart;
      if (request.action === 'scan') {
        setScanned(true);
        if (reply.phones.length) showSetup(undefined);
      }
      if ((request.action === 'send-file' || request.action === 'clipboard-write') && reply.transferMessage && connected)
        setTransfer({ id: connected.id, message: reply.transferMessage });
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
  useEffect(() => {
    if (!active) setSwitchOpen(false);
  }, [active]);
  // Run discovery once per enabled panel. It
  // never opens Settings, changes permissions or reconnects automatically.
  useEffect(() => {
    if (!active) return;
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
  }, [active, state, connected, pending]);
  useEffect(() => {
    if (!connected) {
      frames.clear();
      setFrameError('');
      setVideoId(undefined);
      setFallbackId(undefined);
      setCapture('');
      return;
    }
    if (!active || pending || capture) return;
    let live = true;
    const ios = connected.platform === 'ios';
    const canPreview = () =>
      !inFlight.current || (ios && previewDuringInput.has(inFlight.current));
    let streaming = false;
    let reading = false;
    let urgent = false;
    let activeUntil = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (!live || reading) return;
      if (!streaming && !canPreview()) {
        timer = setTimeout(tick, 80);
        return;
      }
      reading = true;
      urgent = false;
      let failed = false;
      const requested = performance.now();
      try {
        const reply = await browser.devices({
          action: 'frame',
          usbVideo: frames.usbVideo,
          focusedId: connected.id,
        });
        streaming = !!reply.streaming;
        if (
          live &&
          (streaming || (!urgent && canPreview())) &&
          (reply.frame || reply.image) &&
          reply.connected?.id === connected.id
        ) {
          setVideoId(ios && streaming ? connected.id : undefined);
          setFallbackId(ios && !streaming ? connected.id : undefined);
          setDirectId(reply.directTouch ? connected.id : undefined);
          frames.show(
            reply.frame ?? reply.image!,
            ios && !streaming
              ? {
                  mode: 'Screenshots',
                  capture: performance.now() - requested,
                  received: performance.now(),
                }
              : undefined,
          );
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
                ? ios
                  ? 0
                  : 40
                : ios
                  ? connected.kind === 'device'
                    ? Math.max(0, 120 - (performance.now() - requested))
                    : 120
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
  }, [active, connected?.id, pending?.id, capture]);

  // One short status beside the name. Live video names its connection.
  let status = 'Connected';
  const sent = connected && transfer?.id === connected.id ? transfer.message : undefined;
  const sending = working === 'clipboard-write' ? 'Copying text…' : working === 'send-file' && 'Sending file…';
  if (state?.paused) status = 'AI paused';
  else if (working === 'switch') status = 'Opening device…';
  else if (state?.controller) status = state.controller;
  else if (connected && fallbackId === connected.id)
    status = wireless ? 'Wi-Fi · Stills' : 'Screenshots';
  else if (connected?.platform === 'ios' && connected.kind === 'device') {
    if (videoId !== connected.id) status = 'Connecting…';
    else status = wireless ? 'Wi-Fi' : 'USB';
  }

  const selectDevice = (p: Phone) => {
    if (!connected) return;
    if (p.stopped) {
      void command({ action: 'boot', id: p.id });
      return;
    }
    setSwitchOpen(false);
    choose(p);
    void command({ action: 'switch', fromId: connected.id, id: p.id });
  };
  return (
    <div
      className="phone-host"
      inert={!active && !!state}
      style={!ready && state ? { visibility: 'hidden' } : undefined}
    >
      <section className="phone-panel" aria-label="Devices" inert={!!pending}>
        <div className="phone-bar">
          <div className="phone-identity">
            {connected && state ? (
              <Popover.Root
                open={switchOpen && !pending}
                onOpenChange={setSwitchOpen}
              >
                <Popover.Trigger>
                  <button
                    className="device-switch"
                    aria-label={
                      'Switch device, current device ' + connected.name
                    }
                    title="Switch device"
                    disabled={!!capture || !!working}
                  >
                    <strong>{connected.name}</strong>
                    <ChevronDown size={14} aria-hidden />
                  </button>
                </Popover.Trigger>
                <PanelPopoverContent
                  sideOffset={24}
                  collisionPadding={10}
                  align="start"
                  size="1"
                  className="device-switch-menu"
                  aria-label="Switch device"
                >
                  <DeviceList
                    phones={state.phones}
                    currentId={connected.id}
                    background={state.background}
                    busy={working}
                    target={target}
                    open={selectDevice}
                  />
                  {active && !!state.background?.length && (
                    <Button
                      variant="ghost"
                      color="gray"
                      size="1"
                      onClick={() => {
                        setSwitchOpen(false);
                        void command({ action: 'disconnect-all' });
                      }}
                    >
                      Disconnect all devices
                    </Button>
                  )}
                </PanelPopoverContent>
              </Popover.Root>
            ) : (
              <strong>
                {state?.prefs.enabled ? 'Choose a device' : 'Phone access'}
              </strong>
            )}
            {active &&
            connected?.platform === 'ios' &&
            connected.kind === 'device' &&
            !pending &&
            !capture ? (
              <Popover.Root key={connected.id}>
                <Popover.Trigger>
                  <button
                    className="phone-performance"
                    aria-label="Preview performance"
                    title={status + '. Show preview performance'}
                  >
                    <span data-paused={state?.paused || undefined}>
                      {status}
                    </span>
                    <Activity size={12} aria-hidden />
                  </button>
                </Popover.Trigger>
                <PanelPopoverContent
                  sideOffset={6}
                  align="start"
                  size="1"
                  aria-label="Preview performance"
                  className="phone-performance-menu"
                >
                  <PreviewDetails frames={frames} wireless={wireless} />
                </PanelPopoverContent>
              </Popover.Root>
            ) : (
              connected && (
                <span
                  title={
                    fallbackId === connected.id
                      ? connected.kind === 'simulator'
                        ? 'Using screenshots while simulator video is unavailable.'
                        : 'Using screenshots. Connect by USB and allow Camera access for live video.'
                      : directId === connected.id
                        ? 'Direct touch via Expo Device Hub'
                        : status
                  }
                  data-paused={state?.paused || undefined}
                >
                  {status}
                </span>
              )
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
          {state?.prefs.enabled && !connected && (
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
                {working === 'switch' ? (
                  <p className="phone-searching" role="status">
                    Switching devices…
                  </p>
                ) : (
                  <>
                    {!!state.phones.length && (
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
                        stop={(ids) =>
                          void command({ action: 'shutdown', ids })
                        }
                      />
                    )}
                    {!scanned && !state.phones.length && !error ? (
                      <p className="phone-searching" role="status">
                        Looking for devices…
                      </p>
                    ) : (
                      <div className="device-help">
                        {!state.phones.length && !error && (
                          <p className="phone-searching" role="status">
                            {working === 'scan'
                              ? 'Looking for devices…'
                              : 'No devices found.'}
                          </p>
                        )}
                        <button
                          aria-expanded={expanded}
                          onClick={() => showSetup(!expanded)}
                        >
                          <ChevronDown size={14} aria-hidden />
                          Setup help
                        </button>
                        {expanded && (
                          <PhoneSetup
                            scanning={working === 'scan'}
                            scan={() => void command({ action: 'scan' })}
                          />
                        )}
                      </div>
                    )}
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
                  stale={!active || !!frameError}
                  pending={!!pending}
                  aiWorking={!!state.activity && !pending && !capture}
                  onTouch={
                    directId === connected.id && !state.controller && !working
                      ? (phase, x, y) => {
                          void browser
                            .devices({
                              action: 'touch',
                              phase,
                              x,
                              y,
                              focusedId: connected.id,
                            })
                            .catch((e) => {
                              if (phase === 'begin') setError(message(e));
                            });
                        }
                      : undefined
                  }
                  onWheelScroll={
                    connected.platform === 'ios' && connected.kind === 'device'
                      ? (direction) => {
                          if (!inFlight.current)
                            void command({ action: 'scroll', direction });
                        }
                      : undefined
                  }
                  onScrollSegment={
                    connected.platform === 'ios' &&
                    connected.kind === 'device' &&
                    !state.controller
                      ? (x, y, endY) => {
                          // Held motion never enters the ordinary follow-up swipe queue.
                          if (inFlight.current) return false;
                          void command({
                            action: 'swipe',
                            x,
                            y,
                            endX: x,
                            endY,
                          });
                          return true;
                        }
                      : undefined
                  }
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
                      <ChromeIconButton
                        label="Back"
                        icon={ArrowLeft}
                        onClick={() => void command({ action: 'back' })}
                      />
                      <ChromeIconButton
                        label="Home"
                        icon={House}
                        onClick={() => void command({ action: 'home' })}
                      />
                      <ChromeIconButton
                        label="App switcher"
                        icon={GalleryHorizontalEnd}
                        onClick={() => void command({ action: 'app-switcher' })}
                      />
                      <ChromeIconButton
                        label="Scroll up"
                        icon={ChevronsUp}
                        className="phone-action-group"
                        onClick={() =>
                          void command({ action: 'scroll', direction: 'up' })
                        }
                      />
                      <ChromeIconButton
                        label="Scroll down"
                        icon={ChevronsDown}
                        onClick={() =>
                          void command({ action: 'scroll', direction: 'down' })
                        }
                      />
                      <ChromeIconButton
                        label="Capture screenshot"
                        icon={Camera}
                        className="phone-action-group"
                        onClick={() => void command({ action: 'capture' })}
                      />
                      <DropdownMenu.Root>
                        <DropdownMenu.Trigger>
                          <ChromeIconButton
                            label="More controls"
                            icon={Ellipsis}
                          />
                        </DropdownMenu.Trigger>
                        <PanelDropdownContent
                          size="1"
                          side="left"
                          align="end"
                          collisionPadding={10}
                        >
                          <DropdownMenu.Item onSelect={() => setEntry({ kind: 'link', value: '', deviceId: connected.id })}>
                            Open link…
                          </DropdownMenu.Item>
                          <DropdownMenu.Item
                            disabled={!!working || !!state.acting}
                            onSelect={() => void command({ action: 'send-file' })}
                          >
                            Send file…
                          </DropdownMenu.Item>
                          <DropdownMenu.Item
                            disabled={!!working || !!state.acting}
                            onSelect={() => setEntry({ kind: 'clipboard', value: '', deviceId: connected.id })}
                          >
                            Copy text to device…
                          </DropdownMenu.Item>
                          <DropdownMenu.Separator />
                          {controlsFor(connected).map((control) => (
                            <DropdownMenu.Item
                              key={control}
                              onSelect={() =>
                                void command({ action: 'control', control })
                              }
                            >
                              {deviceControls[control]}
                            </DropdownMenu.Item>
                          ))}
                        </PanelDropdownContent>
                      </DropdownMenu.Root>
                    </>
                  )}
                </PhonePreview>
                <Dialog.Root
                  open={entry?.deviceId === connected.id}
                  onOpenChange={(shown) => {
                    if (!shown) setEntry(undefined);
                  }}
                >
                  <PanelDialogContent size="1" style={{ maxWidth: 360 }}>
                    <PanelDialogHeader title={copying ? 'Copy text to device' : 'Open link'} />
                    <Dialog.Description size="1" mb="3">
                      {copying
                        ? `Replaces the clipboard on ${connected.name}. The text may sync to other devices.`
                        : `Opens a web or app link on ${connected.name}.`}
                    </Dialog.Description>
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (!entry || entry.deviceId !== connected.id || !validEntry) return;
                        setEntry(undefined);
                        void command(copying
                          ? { action: 'clipboard-write', text: entry.value }
                          : { action: 'open-link', url: entry.value.trim() });
                      }}
                    >
                      {copying ? (
                        <TextArea
                          autoFocus
                          aria-label="Text to copy"
                          placeholder="Type or paste text"
                          rows={4}
                          maxLength={10000}
                          spellCheck={false}
                          value={entry.value}
                          onChange={event => setEntry({ ...entry, value: event.target.value })}
                        />
                      ) : (
                        <TextField.Root
                          autoFocus
                          aria-label="Link"
                          placeholder="https:// or myapp://"
                          spellCheck={false}
                          value={entry?.value ?? ''}
                          onChange={event => entry && setEntry({ ...entry, value: event.target.value })}
                        />
                      )}
                      <div className="developer-file-dialog-actions">
                        <Button
                          type="button"
                          color="gray"
                          variant="soft"
                          onClick={() => setEntry(undefined)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="submit"
                          disabled={!validEntry || !!working}
                        >
                          {copying ? 'Copy' : 'Open'}
                        </Button>
                      </div>
                    </form>
                  </PanelDialogContent>
                </Dialog.Root>
                {active && !!state.background?.length && (
                  <div
                    className="device-live"
                    role="group"
                    aria-label="Other connected devices"
                  >
                    {state.background.map((p) => (
                      <LiveDevice
                        key={p.id}
                        phone={p}
                        disabled={!!working || !!capture}
                        select={() => selectDevice(p)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </section>
      {connected && !pending && (error || sending || sent || (frameError && !capture)) && (
        <div className="phone-notice" role={error ? 'alert' : 'status'}>
          <span>{error || sending || sent || frameError}</span>
          {(error || sent) && (
            <ChromeIconButton
              label="Dismiss message"
              icon={X}
              onClick={() => { setError(''); setTransfer(undefined); }}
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
