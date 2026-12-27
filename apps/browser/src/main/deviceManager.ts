import { prepareTransfer, transferDestination } from './deviceTransfer';
import { isDeepStrictEqual } from 'node:util';
import { randomUUID } from 'crypto';
import {
  canPower,
  controlsFor,
  assistantDeviceLink,
  openableLink,
} from '../browser/devices';
import type {
  Phone,
  DeviceState,
  DeviceRequest,
  DeviceReply,
  DeviceTool,
  DevicePreferences,
} from '../browser/devices';
import { editableControl, privateScreen } from './deviceSafety';
import { deviceTextLimit, deviceSteps, matchControl } from '../browser/deviceSteps';
import {
  CoveredControlError,
  DeviceFollowError,
  type DeviceBridge,
} from './deviceBridge';

type Screen = Awaited<ReturnType<DeviceBridge['tree']>>;
function causeOf(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  if (/device locked|device is locked|screen locked/i.test(message))
    return 'device_locked';
  if (/disconnected|phone unavailable|connection lost/i.test(message))
    return 'connection_lost';
  if (/timed out|timeout/i.test(message)) return 'timeout';
  if (/directly on your phone|sensitive/i.test(message))
    return 'private_screen';
  if (/foreground app unconfirmed/i.test(message))
    return 'foreground_unconfirmed';
  if (/incomplete accessibility tree/i.test(message))
    return 'incomplete_screen';
  if (/accessibility|cannot confirm this screen/i.test(message))
    return 'accessibility_unavailable';
  return 'unavailable';
}
function newHealth() {
  return {
    screen: 'unknown',
    accessibility: 'unknown',
    screenshots: 'unknown',
    lastSuccessfulInteraction: null as string | null,
  };
}
type Snapshot = { tree: Screen; key: string; still?: Buffer };

// Resolve coordinates locally from the same reviewed screen. The caller
// cannot pass raw points, shell arguments, or a reference from another app.
function center(rect: unknown, viewport: Screen['viewport']) {
  const r = rect as { x: number; y: number; width: number; height: number };
  if (
    !viewport ||
    !r ||
    ![r.x, r.y, r.width, r.height, viewport.width, viewport.height].every(
      Number.isFinite,
    ) ||
    r.width <= 0 ||
    r.height <= 0
  )
    throw Error('Choose a visible control from a fresh device_snapshot.');
  const x = Math.floor(r.x + r.width / 2),
    y = Math.floor(r.y + r.height / 2);
  if (x < 1 || y < 1 || x >= viewport.width || y >= viewport.height)
    throw Error('Choose a control inside the display.');
  return { x, y };
}
type Observed = {
  deviceRef: string;
  label: string;
  role: string;
  at?: [number, number];
  editable?: boolean;
  disabled?: boolean;
  selected?: boolean;
  manual?: boolean;
};
const manualOnly =
  'Nothing was pressed. This control can move money or sign in. Ask the user to press it directly on the phone.';
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
function clipboardText(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.length > 10000 ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(value))
    throw Error('Provide up to 10,000 characters of plain text.');
  return value;
}
type Actor = { id: string; name: string; external: boolean; stagedFile?: (id: string) => string };
const unavailable =
  'Open Devices in Panels and enable access in Preferences → Devices.';
export class DevicePausedError extends Error {
  result() {
    return {
      ok: false,
      paused: true,
      reason: 'device_control_paused',
      message: this.message,
      guidance:
        'Explain the pause and how to resume. Wait for the user. Do not retry, reconnect, suggest changing permissions or assume an interrupted action completed. After resuming, check the current screen first.',
    };
  }
  constructor() {
    super(
      'AI control is paused. Click Resume AI requests (▶) next to the device name in Devices, then tell me to continue.',
    );
  }
}
export class DeviceManager {
  private touch?: {
    x: number;
    y: number;
    timer: ReturnType<typeof setTimeout>;
  };
  private endTouch() {
    if (!this.touch) return;
    const { x, y, timer } = this.touch;
    this.touch = undefined;
    clearTimeout(timer);
    try {
      this.bridge.touch?.('end', x, y);
    } catch {
      /* The socket already closed. */
    }
  }
  private health = newHealth();
  private switching = false;
  private background = new Map<
    string,
    { phone: Phone; bridge: DeviceBridge }
  >();
  private prune(phones: Phone[]) {
    for (const [key, session] of this.background) {
      if (phones.some((p) => p.id === key && !p.stopped)) continue;
      this.background.delete(key);
      void session.bridge.close();
    }
  }
  private focus(phone: Phone, bridge: DeviceBridge) {
    this.background.delete(phone.id);
    bridge.replayVideo?.();
    this.bridge = bridge;
    this.health = newHealth();
    this.state.connected = phone;
    this.misses = 0;
    this.monitorConnection();
    this.notify();
  }
  private closeFocused() {
    const next = this.background.values().next().value;
    if (!next) return this.disconnect();
    const old = this.bridge;
    this.cancel(!!(this.state.paused || this.actor || this.busy));
    old.stopVideo?.();
    this.focus(next.phone, next.bridge);
    return this.serialize(() => old.close());
  }
  state: DeviceState;
  private owner?: number;
  private presentation = new AbortController();
  private actor?: string;
  private stop = new AbortController();
  private answer?: (grant: boolean, remember?: boolean) => void;
  private readonly appGrants = new Set<string>();
  private busy = false;
  private preview?: AbortController;
  private queue: Promise<unknown> = Promise.resolve();
  private snapshot?: Snapshot;
  private scanned = 0;
  // Live video proves the phone is attached, so a full device scan can wait.
  private get recentScan() {
    return !!this.bridge.still?.() && performance.now() - this.scanned < 60000;
  }
  private misses = 0;
  private monitor?: ReturnType<typeof setTimeout>;
  // Consecutive scans that failed or did not list an open device.
  private missing = 0;
  private looking = false;
  private actorDone?: ReturnType<typeof setTimeout>;
  private videoRest?: ReturnType<typeof setTimeout>;

  // One record of AI work drives the panel aurora and the active sessions
  // list. It outlasts the short gaps while an assistant plans its next step.
  private begin(who: string) {
    clearTimeout(this.actorDone);
    if (this.state.activity?.who === who) return;
    this.state.activity = { who, device: this.state.connected?.name };
    this.notify();
  }
  private finishSoon() {
    clearTimeout(this.actorDone);
    this.actorDone = setTimeout(() => {
      this.state.activity = undefined;
      this.restVideo();
      this.notify();
    }, 12000);
    this.actorDone.unref();
  }
  // Brief trips to another app or panel keep the video warm.
  private restVideo() {
    clearTimeout(this.videoRest);
    if (!this.presentation.signal.aborted) return;
    this.videoRest = setTimeout(() => {
      if (!this.presentation.signal.aborted || this.state.activity) return;
      this.bridge.stopVideo?.();
    }, 15000);
    this.videoRest.unref();
  }

  // A locked phone or slow capture also fails previews. Only a device scan
  // decides that the connection is gone.
  private missedPreview() {
    if (++this.misses % 5 === 2) this.monitorConnection(0);
  }
  // Preview pauses for reviews and still captures. Keep checking the bound
  // phone independently so an unplug revokes even an outstanding approval.
  private monitorConnection(delay = 10000) {
    const connected = this.state.connected;
    if (!connected) return;
    clearTimeout(this.monitor);
    this.monitor = setTimeout(async () => {
      if (this.looking) return;
      if (this.recentScan) {
        this.missing = 0;
        return this.monitorConnection();
      }
      const signal = this.stop.signal;
      let next = 10000;
      this.looking = true;
      try {
        const phones = await this.bridge.list(signal);
        this.scanned = performance.now();
        const open = [connected, ...this.background.values()].map((s) =>
          'phone' in s ? s.phone.id : s.id,
        );
        // Device tools can miss a phone for one scan. Look again before
        // ending a session that is still attached.
        if (
          !signal.aborted &&
          !this.missing &&
          open.some((key) => !phones.some((p) => p.id === key && !p.stopped))
        ) {
          this.missing = 1;
          next = 1500;
        } else if (!signal.aborted) {
          this.missing = 0;
          this.prune(phones);
          const changed = !isDeepStrictEqual(phones, this.state.phones);
          this.state.phones = phones;
          const current = phones.find(
            (p) => !p.stopped && p.id === connected.id,
          );
          if (!current) void this.closeFocused();
          else if (changed) {
            if (this.state.connected === connected)
              this.state.connected = current;
            this.notify();
          }
        }
      } catch {
        if (!signal.aborted) {
          next = 3000;
          if (++this.missing >= 3) this.disconnect();
        }
      } finally {
        this.looking = false;
      }
      if (this.state.connected) this.monitorConnection(next);
    }, delay);
    this.monitor.unref();
  }

  constructor(
    private bridge: DeviceBridge,
    prefs: DevicePreferences,
    private notify: () => void,
    private visible: (id: number) => boolean,
    private pickFile?: (id: number, phone: Phone) => Promise<string | undefined>,
  ) {
    this.state = { prefs, phones: [] };
  }
  private serialize<T>(work: () => Promise<T>) {
    const task = this.queue.then(work, work);
    this.queue = task.catch(() => {});
    return task;
  }
  private check(id: number, signal: AbortSignal) {
    signal.throwIfAborted();
    if (!this.state.prefs.enabled || this.owner !== id || !this.visible(id))
      throw Error(unavailable);
  }
  checkSetup(id: number) {
    if (this.presentation.signal.aborted) throw Error(unavailable);
    this.check(id, this.stop.signal);
    if (this.switching || this.state.connected || this.state.pending)
      throw Error('Finish the current device session first.');
  }
  private cancel(paused: boolean) {
    this.endTouch();
    this.appGrants.clear();
    this.stop.abort(paused ? new DevicePausedError() : undefined);
    this.stop = new AbortController();
    this.snapshot = undefined;
    this.actor = undefined;
    this.state.controller = undefined;
    this.state.acting = false;
    this.state.activity = undefined;
    clearTimeout(this.actorDone);
    this.state.paused = paused;
    this.answer?.(false);
    this.state.pending = undefined;
  }
  disconnect() {
    this.bridge.stopVideo?.();
    this.cancel(false);
    clearTimeout(this.monitor);
    this.state.connected = undefined;
    this.state.phones = [];
    const bridges = [
      this.bridge,
      ...Array.from(this.background.values(), (s) => s.bridge),
    ];
    this.background.clear();
    this.bridge.forgetTargets?.();
    this.misses = this.missing = 0;
    const done = this.serialize(async () => {
      await Promise.all(bridges.map((b) => b.close()));
    });
    this.notify();
    return done;
  }
  /** Same as Take over: ends AI work and pauses new requests until Resume. */
  stopAI() {
    if (!this.state.activity) return;
    this.cancel(true);
    this.restVideo();
    this.notify();
  }
  get window() {
    return this.owner;
  }
  hide(id: number) {
    if (this.owner === id) {
      this.owner = undefined;
      this.disconnect();
    }
  }
  configure(prefs: DevicePreferences) {
    this.state.prefs = prefs;
    this.disconnect();
  }
  read(id: number): DeviceState {
    // Every window lists the work, so any of them can open its panel.
    const activity = this.state.activity && {
      ...this.state.activity,
      waiting: !!this.state.pending,
    };
    if (this.owner !== id)
      return {
        prefs: this.state.prefs,
        phones: [],
        activity,
        error: this.owner ? 'Devices is open in another window.' : undefined,
      };
    return {
      ...this.state,
      activity,
      background: Array.from(this.background.values(), (s) => s.phone),
    };
  }
  private async scan(signal: AbortSignal) {
    const phones = await this.bridge.list(signal);
    signal.throwIfAborted();
    this.scanned = performance.now();
    this.prune(phones);
    if (
      this.state.connected &&
      !phones.some((p) => p.id === this.state.connected?.id)
    ) {
      void this.closeFocused();
      throw Error('Phone disconnected.');
    }
    this.state.phones = phones;
    this.notify();
    return phones;
  }
  private async connect(id: string, signal: AbortSignal) {
    const phone = this.state.phones.find((p) => p.id === id);
    if (!phone || phone.stopped || this.state.connected)
      throw Error('Refresh the list or disconnect the current phone.');
    try {
      await this.bridge.open(phone, signal);
      signal.throwIfAborted();
    } catch (error) {
      await this.bridge.close();
      throw error;
    }
    this.focus(phone, this.bridge);
  }
  private async openManual(id: string, signal: AbortSignal) {
    await this.connect(id, signal);
    this.warmControls(signal);
  }
  private warmControls(signal: AbortSignal) {
    // Start the configured runner alongside USB video. Manual connections
    // only. Neither a delayed first frame nor a screenshot blocks startup.
    if (
      this.state.connected?.platform === 'ios' &&
      this.state.connected.kind !== 'simulator'
    )
      void this.bridge.prepareControls?.(signal).catch(() => {
        // The next explicit action surfaces any setup failure.
      });
  }
  async request(id: number, r: DeviceRequest): Promise<DeviceReply> {
    if (r.action === 'show') {
      if (!this.owner || !this.visible(this.owner)) {
        if (this.owner) this.hide(this.owner);
        this.owner = id;
      }
      if (this.owner === id && this.presentation.signal.aborted)
        this.presentation = new AbortController();
      clearTimeout(this.videoRest);
    } else if (r.action === 'suspend') {
      // Another app, Space or panel is in front. The panel stops drawing and
      // accepts no input or approvals, but keeps its connections. AI continues
      // only where the user chose Always allow. Other requests wait for review.
      if (this.owner === id && !this.presentation.signal.aborted) {
        this.presentation.abort();
        this.preview?.abort();
        this.endTouch();
        this.restVideo();
        for (const session of this.background.values())
          session.bridge.stopVideo?.();
        this.notify();
      }
    } else if (r.action === 'hide') this.hide(id);
    else if (r.action !== 'state') {
      if (this.presentation.signal.aborted) throw Error(unavailable);
      this.check(id, this.stop.signal);
      if (r.focusedId !== undefined && r.focusedId !== this.state.connected?.id)
        throw Error('The selected device changed.');
      if (
        this.switching &&
        ![
          'frame',
          'session-frame',
          'disconnect-all',
          'pause',
          'takeover',
        ].includes(r.action)
      ) {
        throw Error('Wait for the device switch to finish.');
      }
      if (r.action === 'clipboard-write') {
        const text = clipboardText(r.text);
        if (!r.focusedId || this.busy || this.touch)
          throw Error('Wait for a connected, idle device.');
        const signal = AbortSignal.any([this.stop.signal, this.presentation.signal]);
        return this.serialize(async () => {
          this.check(id, signal);
          if (this.state.connected?.id !== r.focusedId || !this.bridge.writeClipboard)
            throw Error('Clipboard writing is unavailable for this device.');
          await this.bridge.writeClipboard(text, signal);
          this.check(id, signal);
          return { ...this.read(id), transferMessage: 'Copied to the device clipboard.' };
        });
      }
      if (r.action === 'send-file') {
        const phone = this.state.connected;
        if (!phone || phone.id !== r.focusedId || !this.pickFile || this.busy || this.touch)
          throw Error('Wait for a connected, idle device.');
        const signal = AbortSignal.any([this.stop.signal, this.presentation.signal]);
        const file = await this.pickFile(id, phone);
        if (!file) return this.read(id);
        return this.serialize(async () => {
          this.check(id, signal);
          if (this.state.connected?.id !== phone.id || !this.bridge.sendFile) throw Error('Device changed.');
          const result = await prepareTransfer({ file }, signal, item => this.bridge.sendFile!(item, signal));
          this.check(id, signal);
          return { ...this.read(id), transferMessage: result.status === 'awaiting_sync'
            ? result.name + ' copied to iCloud Drive → Kudium Transfers. Check Files after sync.'
            : result.name + ' sent to ' + result.destination + '.' };
        });
      }
      if (r.action === 'touch') {
        if (
          !this.bridge.touch ||
          !r.focusedId ||
          this.busy ||
          this.actor ||
          this.state.pending ||
          !['begin', 'move', 'end'].includes(r.phase) ||
          ![r.x, r.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1) ||
          (r.phase === 'begin') === !!this.touch
        )
          throw Error('Wait for the current gesture to finish.');
        this.bridge.touch(r.phase, r.x, r.y);
        clearTimeout(this.touch?.timer);
        this.touch =
          r.phase === 'end'
            ? undefined
            : {
                x: r.x,
                y: r.y,
                timer: setTimeout(() => this.endTouch(), 3000),
              };
        return this.read(id);
      }
      if (r.action === 'session-frame') {
        const session = this.background.get(r.id);
        if (!session || this.state.pending) return this.read(id);
        const signal = AbortSignal.any([
          this.stop.signal,
          this.presentation.signal,
        ]);
        const frame = await session.bridge.videoFrame?.(signal);
        this.check(id, signal);
        if (this.background.get(r.id) !== session || this.state.pending)
          return this.read(id);
        const image = frame ? undefined : await session.bridge.frame(signal);
        this.check(id, signal);
        if (this.background.get(r.id) !== session || this.state.pending)
          return this.read(id);
        return { ...this.read(id), frame, image };
      }
      if (r.action === 'review') {
        if (this.state.pending?.id === r.id)
          this.answer?.(r.allow === true, r.remember === true);
      } else if (r.action === 'disconnect-all') this.disconnect();
      else if (r.action === 'disconnect') void this.closeFocused();
      else if (
        r.action === 'pause' ||
        r.action === 'takeover' ||
        r.action === 'resume'
      ) {
        this.cancel(r.action !== 'resume');
        this.notify();
      } else {
        if (
          r.action === 'keyboard' &&
          (this.actor ||
            this.busy ||
            this.state.pending ||
            this.state.connected?.id !== r.phoneId)
        )
          throw Error('Click the phone field again to type.');
        const frame = r.action === 'frame';
        // Drop redundant previews and let manual input interrupt a slow
        // capture. Explicit screenshots and AI approval frames stay serialized.
        if (frame && (this.state.pending || this.preview)) return this.read(id);
        // Live video has its own transport. Keep it moving while XCTest
        // dispatches a gesture. AI captures peek at it without consuming it.
        if (
          frame &&
          (this.state.connected?.platform === 'ios' ||
            this.state.connected?.kind === 'emulator')
        ) {
          const signal = AbortSignal.any([
            this.stop.signal,
            this.presentation.signal,
          ]);
          const next = this.bridge.videoFrame?.(signal, r.usbVideo);
          if (next) {
            const image = await next.catch((error) => {
              if (signal.aborted) return undefined;
              throw error;
            });
            if (signal.aborted) return this.read(id);
            this.check(id, signal);
            if (this.state.pending || !this.state.connected)
              return this.read(id);
            if (image) {
              this.misses = 0;
              return {
                ...this.read(id),
                frame: image,
                streaming: true,
                directTouch: this.bridge.directTouch,
              };
            }
          }
        }
        if (frame && this.switching) return this.read(id);
        // iOS screenshot fallback is local-only and has a separate worker.
        // A slow XCTest command must not block the latest visible screen.
        if (
          frame &&
          this.state.connected?.platform === 'ios' &&
          this.bridge.previewFrame &&
          (!this.busy || this.state.acting)
        ) {
          const preview = (this.preview = new AbortController());
          const signal = AbortSignal.any([this.stop.signal, preview.signal]);
          try {
            const bytes = await this.bridge.previewFrame(signal);
            this.check(id, signal);
            if (this.state.pending) return this.read(id);
            this.misses = 0;
            return { ...this.read(id), frame: bytes };
          } catch (error) {
            if (signal.aborted || this.busy) return this.read(id);
            this.missedPreview();
            throw error;
          } finally {
            if (this.preview === preview) this.preview = undefined;
          }
        }
        // Fallback previews may run alongside a CLI action. Never race an
        // AI screenshot or send a local frame to a model.
        if (frame && this.busy) {
          if (!this.state.acting || !this.state.connected) return this.read(id);
          const preview = (this.preview = new AbortController());
          const signal = AbortSignal.any([this.stop.signal, preview.signal]);
          try {
            const image = await this.bridge.frame(signal);
            this.check(id, signal);
            if (this.state.pending) return this.read(id);
            return { ...this.read(id), image };
          } catch {
            return this.read(id);
          } finally {
            if (this.preview === preview) this.preview = undefined;
          }
        }
        if (r.action === 'switch') {
          if (
            !this.state.connected ||
            this.state.connected.id !== r.fromId ||
            r.id === r.fromId ||
            this.state.pending ||
            !this.state.phones.some((p) => p.id === r.id && !p.stopped)
          )
            throw Error('Choose another available device.');
          const previous = { phone: this.state.connected, bridge: this.bridge };
          this.switching = true;
          this.cancel(!!(this.state.paused || this.actor || this.busy));
          clearTimeout(this.monitor);
          this.notify();
          const signal = this.stop.signal;
          try {
            await this.serialize(async () => {
              this.check(id, signal);
              const running = this.background.get(r.id);
              if (running) {
                previous.bridge.replayVideo?.();
                this.background.set(previous.phone.id, previous);
                this.focus(running.phone, running.bridge);
                return;
              }
              const next = this.bridge.fork?.();
              if (!next)
                throw Error('Additional device sessions are unavailable.');
              try {
                const phones = await next.list(signal);
                this.check(id, signal);
                const phone = phones.find((p) => p.id === r.id && !p.stopped);
                if (!phone) throw Error('Refresh the device list.');
                await next.open(phone, signal);
                this.check(id, signal);
                this.state.phones = phones;
                previous.bridge.replayVideo?.();
                this.background.set(previous.phone.id, previous);
                this.prune(phones);
                this.focus(phone, next);
                this.warmControls(signal);
              } catch (error) {
                await next.close();
                throw error;
              }
            });
          } finally {
            this.switching = false;
            this.monitorConnection();
            this.notify();
          }
          return this.read(id);
        }
        if (!frame && this.touch)
          throw Error('Finish the current gesture first.');
        if (r.action === 'capture') this.bridge.stopVideo?.();
        if (!frame) this.preview?.abort();
        if (!frame && (this.actor || this.busy)) {
          this.cancel(true);
          this.notify();
        }
        const preview = frame
          ? (this.preview = new AbortController())
          : undefined;
        const signal = this.stop.signal;
        const image = await this.serialize(async () => {
          this.check(id, signal);
          if (r.action === 'scan') {
            await this.scan(signal);
            return;
          }
          if (r.action === 'boot' || r.action === 'shutdown') {
            const start = r.action === 'boot';
            const independent = start && !!this.state.connected;
            if (!independent || this.state.pending) this.checkSetup(id);
            const ids = r.action === 'shutdown' ? r.ids : [r.id];
            if (
              !this.bridge.power ||
              !Array.isArray(ids) ||
              !ids.length ||
              new Set(ids).size !== ids.length ||
              !ids.every((key) =>
                this.state.phones.some(
                  (p) => p.id === key && canPower(p, start),
                ),
              )
            )
              throw Error('Select an available virtual device.');
            const launcher = independent ? this.bridge.fork?.() : this.bridge;
            if (!launcher?.power) throw Error('Device startup is unavailable.');
            try {
              for (const key of ids) {
                // Re-resolve opaque IDs just before each action. Emulator ports can be reused.
                const devices = await launcher.list(signal);
                this.check(id, signal);
                if (!independent || this.state.pending) this.checkSetup(id);
                if (!devices.some((p) => p.id === key && canPower(p, start)))
                  throw Error('Device status changed. Refresh and try again.');
                await launcher.power(key, start, signal);
              }
            } finally {
              if (independent) await launcher.close();
              if (!signal.aborted) await this.scan(signal);
            }
            return;
          }
          if (r.action === 'connect') {
            await this.openManual(r.id, signal);
            return;
          }
          if (!this.state.connected) throw Error('Connect a phone.');
          if (frame || r.action === 'capture') {
            try {
              if (preview?.signal.aborted) return;
              const data = await this.bridge.frame(
                preview ? AbortSignal.any([signal, preview.signal]) : signal,
              );
              if (preview?.signal.aborted) return;
              this.check(id, signal);
              this.misses = 0;
              return data;
            } catch (error) {
              if (preview?.signal.aborted) return;
              if (!signal.aborted) this.missedPreview();
              throw error;
            }
          }
          this.snapshot = undefined;
          if (r.action === 'keyboard') {
            if (
              this.state.connected.id !== r.phoneId ||
              this.actor ||
              this.busy ||
              this.state.pending
            )
              throw Error('Click the phone field again to type.');
            const input = r.input;
            if (
              input &&
              typeof input === 'object' &&
              'text' in input &&
              typeof input.text === 'string' &&
              input.text.length > 0 &&
              input.text.length <= 1024 &&
              !/[\x00-\x1f\x7f]/.test(input.text)
            )
              await this.bridge.keyboard({ text: input.text }, signal);
            else if (
              input &&
              typeof input === 'object' &&
              'key' in input &&
              input.key === 'enter'
            )
              await this.bridge.keyboard({ key: input.key }, signal);
            else if (input && typeof input === 'object' && 'key' in input)
              throw Error(
                'Use the phone’s on-screen keyboard to delete sent text.',
              );
            else throw Error('Use a single line of up to 1,024 characters.');
          } else if (
            r.action === 'tap' &&
            [r.x, r.y].every((v) => Number.isFinite(v) && v >= 0 && v < 1)
          )
            await this.bridge.tap(r.x, r.y, signal);
          else if (
            r.action === 'swipe' &&
            [r.x, r.y, r.endX, r.endY].every(
              (v) => Number.isFinite(v) && v >= 0 && v < 1,
            ) &&
            (r.x !== r.endX || r.y !== r.endY)
          )
            await this.bridge.swipe(r.x, r.y, r.endX, r.endY, signal);
          else if (
            r.action === 'scroll' &&
            (r.direction === 'up' || r.direction === 'down')
          )
            await this.bridge.scroll(r.direction, signal);
          else if (
            r.action === 'home' ||
            r.action === 'back' ||
            r.action === 'app-switcher'
          ) {
            // Home alone backgrounds the app but keeps its automation target.
            // In the switcher that app can be a scaled, partly offscreen card.
            const systemUI =
              this.state.connected.platform === 'ios' && r.action !== 'back';
            if (systemUI && r.action === 'app-switcher') {
              await this.bridge.run(['open', 'com.apple.springboard'], signal);
              this.check(id, signal);
            }
            await this.bridge.run([r.action], signal);
            if (systemUI && r.action === 'home') {
              this.check(id, signal);
              await this.bridge.run(['open', 'com.apple.springboard'], signal);
            }
          } else if (
            r.action === 'control' &&
            controlsFor(this.state.connected).includes(r.control)
          )
            await this.bridge.run(['control', r.control], signal);
          else if (r.action === 'open-link') {
            if (!openableLink(r.url))
              throw Error('Enter a full link, such as https://… or myapp://…');
            await this.bridge.run(['open-link', r.url], signal);
          } else throw Error('Unsupported phone control.');
        }).finally(() => {
          if (preview && this.preview === preview) this.preview = undefined;
        });
        this.check(id, signal);
        return { ...this.read(id), image };
      }
    }
    return this.read(id);
  }
  private async review(
    who: string,
    detail: string,
    signal: AbortSignal,
    image?: string,
    rememberLabel?: string,
  ) {
    signal.throwIfAborted();
    // The panel stops pulling during a review. Keep the bounded native
    // producer warm. Pending requests still block delivery to the renderer.
    let remember = false;
    const allowed = await new Promise<boolean>((resolve) => {
      const cancel = () => resolve(false);
      signal.addEventListener('abort', cancel, { once: true });
      this.answer = (grant, save) => {
        remember = !!rememberLabel && save === true;
        signal.removeEventListener('abort', cancel);
        resolve(grant);
      };
      this.state.pending = {
        id: randomUUID(),
        who,
        detail,
        image,
        rememberLabel,
      };
      this.notify();
    });
    this.answer = undefined;
    this.state.pending = undefined;
    this.notify();
    if (!allowed)
      throw Error(
        'Device request declined or expired. Reviews appear in Devices (kudium://devices). Wait for the user.',
      );
    return remember;
  }
  // Each step uses the ordinary tool path, with the same permission, review,
  // sensitive screen and hit checks. Grouping only removes round trips.
  private async sequence(
    id: number,
    actor: Actor,
    args: Record<string, unknown>,
    abort: AbortSignal,
  ) {
    const steps = deviceSteps(args.deviceSteps);
    const signal = AbortSignal.any([abort, AbortSignal.timeout(120000)]);
    const quiet = () => {
      const { prefs } = this.state;
      return (
        (actor.external ? prefs.external : prefs.internal) === 'allow' &&
        prefs.inspect === 'allow'
      );
    };
    let latest: Record<string, unknown> | undefined;
    let controls: Observed[] | undefined;
    const run = async (
      name: DeviceTool,
      extra: Record<string, unknown> = {},
    ) => {
      controls = undefined;
      const result = (await this.panelTool(
        id,
        actor,
        name,
        { deviceId: args.deviceId, ...extra },
        signal,
      )) as { controls?: Observed[]; observation?: { controls: Observed[] } };
      latest = result.observation ?? result;
      controls = result.observation?.controls ?? result.controls;
    };
    const locate = async (
      target: { label: string; role?: string; index?: number },
      wait: number,
    ) => {
      const end = performance.now() + wait;
      for (;;) {
        if (!controls) await run('device_snapshot');
        const found = matchControl(controls ?? [], target);
        // Repeated reads would each ask the user when review is on.
        if (found || !quiet() || performance.now() >= end) return found;
        await pause(250, signal);
        controls = undefined;
      }
    };
    let completed = 0;
    try {
      for (const step of steps) {
        if (step.action === 'back')
          for (let i = 0; ; i++)
            try {
              await run('device_back');
              break;
            } catch (error) {
              // Refused before any touch, as for taps below.
              if (i >= 4 || !quiet() || !(error instanceof CoveredControlError))
                throw error;
              await pause(1500, signal);
            }
        else if (step.action === 'home') await run('device_home');
        else if (step.action === 'open')
          await run('device_open_app', { deviceApp: step.app });
        else if (step.action === 'scroll')
          await run('device_scroll', { deviceDirection: step.direction });
        else if ('label' in step) {
          let found = await locate(
            step,
            step.action === 'wait' ? 10000 : step.action === 'find' ? 0 : 2500,
          );
          for (let i = 0; !found && step.action === 'find' && i < 10; i++) {
            const before = controls?.map((c) => [c.label, c.at]);
            await run('device_scroll', {
              deviceDirection: step.direction ?? 'down',
            });
            found = await locate(step, 0);
            if (
              isDeepStrictEqual(
                before,
                controls?.map((c) => [c.label, c.at]),
              )
            )
              break;
          }
          if (!found) throw Error(`“${step.label}” is not on this screen.`);
          const name =
            step.action === 'tap'
              ? 'device_tap'
              : step.action === 'long_press'
                ? 'device_long_press'
                : step.action === 'type'
                  ? 'device_type'
                  : undefined;
          for (let i = 0; !!name; i++)
            try {
              await run(name, {
                deviceRef: found.deviceRef,
                ...(step.action === 'type' && { text: step.text }),
              });
              break;
            } catch (error) {
              // A banner often covers a bar for a few seconds. The phone
              // refused before touching anything, so trying again is safe.
              if (i >= 4 || !quiet() || !(error instanceof CoveredControlError))
                throw error;
              await pause(1500, signal);
              const again = await locate(step, 0);
              if (!again) throw error;
              found = again;
            }
        }
        completed++;
      }
      return {
        completed: true,
        completedSteps: completed,
        ...(controls ? { observation: latest } : latest),
      };
    } catch (error) {
      if (error instanceof DevicePausedError) throw error;
      signal.throwIfAborted();
      const reason = error instanceof Error ? error.message : 'Step failed.';
      // Show where the run stopped, unless reading it needs another review.
      if (!controls && quiet())
        await run('device_snapshot').catch((next: unknown) => {
          if (next instanceof DevicePausedError) throw next;
        });
      return {
        completed: false,
        completedSteps: completed,
        failedStep: completed + 1,
        error: reason,
        guidance:
          'Earlier steps are done. Do not repeat them. Check the screen before continuing.',
        ...(controls && { observation: latest }),
      };
    }
  }
  async tool(
    caller: number,
    actor: Actor,
    name: DeviceTool,
    args: Record<string, unknown>,
    abort: AbortSignal,
  ): Promise<Record<string, unknown>> {
    abort.throwIfAborted();
    if (!this.visible(caller))
      throw Error('The requesting browser window is no longer available.');
    if (!this.state.prefs.enabled)
      throw Error('Enable Connect phones in Preferences → Devices.');
    // Supervised AI runs in the chat or MCP host window. Devices belongs to
    // the browser, independently of the host's selected group. Bind once so
    // a sequence cannot follow a replacement panel after a disconnect.
    const id = this.owner;
    if (id === undefined || !this.visible(id))
      throw Error(
        'Open Devices in Panels (kudium://devices) in this copy of Kudium Browser. No group change is needed.',
      );
    return this.panelTool(
      id,
      actor,
      name,
      args,
      AbortSignal.any([abort, this.stop.signal]),
    );
  }
  private async panelTool(
    id: number,
    actor: Actor,
    name: DeviceTool,
    args: Record<string, unknown>,
    abort: AbortSignal,
  ): Promise<Record<string, unknown>> {
    if (name === 'device_run') return this.sequence(id, actor, args, abort);
    const signal = AbortSignal.any([
      abort,
      this.stop.signal,
      AbortSignal.timeout(150000),
    ]);
    this.check(id, signal);
    const { prefs, connected } = this.state;
    // Automatic access requires explicit consent for both the requester
    // and every capability used by this action.
    const permissions = [actor.external ? prefs.external : prefs.internal];
    if (name === 'device_write_clipboard') permissions.push(prefs.clipboard);
    else if (name === 'device_send_file') permissions.push(prefs.transfer);
    else if (name === 'device_snapshot' || name === 'device_screenshot') {
      permissions.push(prefs.inspect);
      if (name === 'device_screenshot') permissions.push(prefs.screenshots);
    } else if (name !== 'list_devices' && name !== 'disconnect_device') {
      permissions.push(prefs.interact);
    }
    if (this.state.paused) throw new DevicePausedError();
    if (this.switching)
      throw Error('The user is switching devices. Wait for them to finish.');
    if (permissions.includes('deny'))
      throw Error(
        permissions[0] === 'deny'
          ? `${actor.external ? 'External AI' : 'Kudium AI'} device access is disabled in Preferences → Devices.`
          : 'This device action is disabled in Preferences → Devices.',
      );
    const automatic = permissions.every((value) => value === 'allow');
    if (this.touch || this.busy || (this.actor && this.actor !== actor.id))
      throw Error('Another controller is using Devices.');
    if (name === 'disconnect_device') {
      if (this.actor !== actor.id)
        throw Error('Only the current controller can disconnect.');
      await this.closeFocused();
      return { disconnected: true };
    }
    const who = actor.external
      ? 'External AI · ' +
        actor.name
          .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, ' ')
          .slice(0, 60)
      : 'Kudium AI';
    this.busy = true;
    this.preview?.abort();
    this.begin(who);
    // The hidden panel no longer asks for video, which keeps AI reads fast.
    if (
      this.presentation.signal.aborted &&
      connected?.platform === 'ios' &&
      connected.kind === 'device' &&
      !this.bridge.still?.()
    )
      void this.bridge.videoFrame?.(signal)?.catch(() => {});
    try {
      return await this.serialize(async () => {
        const check = () => this.check(id, signal);
        check();
        const ask = async (detail: string, image?: string, app?: string) => {
          check();
          if (automatic) return false;
          // Each decision is for this controller, connection, foreground app
          // and capability. Never infer a grant from a one-time approval.
          const capability =
            name === 'device_snapshot'
              ? 'Read controls'
              : name === 'device_tap'
                ? 'Tap controls'
                : name === 'device_scroll' || name === 'device_swipe'
                  ? 'Scroll and swipe'
                  : undefined;
          const scope =
            app &&
            capability &&
            connected &&
            /^[a-zA-Z][\w-]*(\.[\w-]+)+$/.test(app)
              ? JSON.stringify([
                  actor.external,
                  actor.id,
                  connected.id,
                  app,
                  capability,
                ])
              : undefined;
          if (scope && this.appGrants.has(scope)) return false;
          const save = await this.review(
            who,
            detail,
            AbortSignal.any([signal, AbortSignal.timeout(60000)]),
            image,
            scope ? capability + ' in ' + app + ' for this session' : undefined,
          );
          check();
          if (save && scope) this.appGrants.add(scope);
          return true;
        };
        const same = (a: Buffer, b: Buffer) =>
          this.bridge.sameStill?.(a, b) ?? a.equals(b);
        // Pair a tree with a frame only if nothing moved while reading it.
        let still: Buffer | undefined;
        let health = this.health;
        let followFailure: DeviceFollowError | undefined;
        const readTree = async (scope: AbortSignal) => {
          const before = this.bridge.still?.();
          const result = await this.bridge
            .tree(scope)
            .catch((error: unknown) => {
              if (this.health === health) this.snapshot = undefined;
              const cause = causeOf(error);
              health.screen = cause === 'device_locked' ? 'locked' : 'unknown';
              health.accessibility = cause;
              throw error;
            });
          if (this.snapshot && !isDeepStrictEqual(this.snapshot.tree, result))
            this.snapshot = undefined;
          health.screen = 'observed';
          health.accessibility = 'available';
          const after = this.bridge.still?.();
          still = before && after && same(before, after) ? after : undefined;
          return result;
        };
        const observe = async (observed: Screen, review: boolean) => {
          const key = randomUUID();
          const { viewport } = observed;
          const controls = observed.controls.map(
            ({
              ref,
              label,
              role,
              rect,
              editable,
              disabled,
              selected,
              manual,
            }): Observed => {
              const r = rect as Partial<
                Record<'x' | 'y' | 'width' | 'height', number>
              >;
              // Percent of the screen, so equal labels can be told apart.
              const at =
                viewport &&
                [
                  ((r?.x ?? NaN) + (r?.width ?? NaN) / 2) / viewport.width,
                  ((r?.y ?? NaN) + (r?.height ?? NaN) / 2) / viewport.height,
                ].map((n) => Math.round(n * 100));
              return {
                deviceRef: key + ref,
                label: label || (editable ? 'Text editor' : ''),
                role,
                ...(editable && { editable }),
                ...(at?.every(Number.isFinite) && {
                  at: at as [number, number],
                }),
                ...(disabled && { disabled }),
                ...(selected && { selected }),
                ...(manual && { manual }),
              };
            },
          );
          if (review)
            await ask(
              'Share controls from ' +
                observed.app +
                ' on ' +
                connected?.name +
                '?\n' +
                controls.map((c) => c.role + ' ' + c.label).join('\n'),
              undefined,
              observed.app,
            );
          check();
          this.snapshot = { tree: observed, key, still };
          this.actor = actor.id;
          this.state.controller = who;
          return {
            snapshotId: key,
            expiresOn:
              'Next snapshot, action, screen change or controller change',
            app: observed.app,
            appChoicePrompt:
              /(?:^|\.)(?:intentresolver|resolveractivity|chooseractivity)$/i.test(
                observed.app,
              ) ||
              controls.some((c) =>
                /^(?:open with|choose an app|complete action using)$/i.test(
                  c.label,
                ),
              )
                ? 'detected'
                : 'unknown',
            controls,
          };
        };
        if (name === 'list_devices') {
          await ask(
            'Share device names, types, platforms and recent connection health?',
          );
          const phones =
            connected && this.recentScan
              ? this.state.phones
              : await this.scan(signal);
          check();
          return {
            devices: phones
              .filter((p) => !p.stopped)
              .map((p) => ({
                deviceId: p.id,
                name: p.name,
                platform: p.platform,
                kind: p.kind ?? 'device',
                connected: connected?.id === p.id || this.background.has(p.id),
                focused: connected?.id === p.id,
                ...(connected?.id === p.id && {
                  health: {
                    ...health,
                    ...(prefs.inspect !== 'allow' && {
                      screen: 'unknown',
                      accessibility: 'unknown',
                    }),
                    ...((prefs.inspect !== 'allow' ||
                      prefs.screenshots !== 'allow') && {
                      screenshots: 'unknown',
                    }),
                  },
                }),
              })),
          };
        }
        if (name === 'connect_device') {
          const phone = this.state.phones.find((p) => p.id === args.deviceId);
          if (!phone || phone.stopped || connected)
            throw Error(
              'Ask the user to select the device in Devices before controlling it.',
            );
          await ask(
            'Connect to ' +
              phone.name +
              ' (' +
              (phone.kind ?? 'device') +
              ') and open Settings?',
          );
          await this.connect(phone.id, signal);
          check();
          health = this.health;
        } else {
          if (!connected || args.deviceId !== connected.id)
            throw Error(
              'Use the focused deviceId from list_devices. Ask the user to focus the requested device in Devices.',
            );
          if (name === 'device_write_clipboard') {
            const text = clipboardText(args.text);
            if (!this.bridge.writeClipboard) throw Error('Clipboard writing is unavailable for this device.');
            if (privateScreen([{ text }]) || /^\s*\d{4,8}\s*$/.test(text))
              throw Error('Handle secrets and verification codes manually.');
            await ask('Replace the clipboard on ' + connected.name + '? This text may sync to other devices.\n\n' + text);
            check();
            this.state.acting = true;
            await this.bridge.writeClipboard(text, signal);
            check();
            return { completed: true, clipboard: 'written', pasted: false };
          }
          if (name === 'device_send_file') {
            if (!this.bridge.sendFile) throw Error('File transfer is unavailable.');
            const { uploadId, text } = args;
            if (uploadId !== undefined && text !== undefined) throw Error('Choose one file or text.');
            let source: { file: string } | { text: string };
            if (uploadId !== undefined) {
              if (typeof uploadId !== 'string' || !actor.stagedFile) throw Error('Choose a completed upload.');
              source = { file: actor.stagedFile(uploadId) };
            } else if (text !== undefined) {
              if (typeof text !== 'string') throw Error('Provide ordinary text.');
              source = { text };
            } else {
              await ask('Choose a file on this Mac to send to ' + connected.name + '?');
              check();
              if (this.presentation.signal.aborted || !this.pickFile) throw Error('Open Devices to choose a file.');
              const file = await this.pickFile(id, connected);
              if (!file) throw Error('The user cancelled file selection.');
              source = { file };
            }
            check();
            return await prepareTransfer(source, signal, async item => {
              const destination = transferDestination(connected, item.name);
              const detail = 'Copy ' + item.name + ' (' + item.size.toLocaleString() + ' bytes) to ' + destination + ' for ' + connected.name + '?';
              const preview = 'text' in source ? '\n\n' + source.text : '';
              if (destination.includes('iCloud'))
                await this.review(who, detail + ' This syncs to other devices on your Apple Account.' + preview, AbortSignal.any([signal, AbortSignal.timeout(60000)]));
              else if (uploadId !== undefined || text !== undefined) await ask(detail + preview);
              check();
              if (this.state.connected?.id !== connected.id) throw Error('Device changed.');
              this.state.acting = true;
              const receipt = await this.bridge.sendFile!(item, signal);
              check();
              return { ...receipt, completed: receipt.status === 'sent' };
            });
          }
          const tree = async () => {
            check();
            const result = await readTree(signal).catch((error: unknown) => {
              check();
              throw Error(
                'Accessibility (' +
                  causeOf(error) +
                  '): ' +
                  (error instanceof Error
                    ? error.message
                    : 'Screen unavailable.'),
              );
            });
            check();
            return result;
          };
          // Matching live pixels since the last read mean the same screen.
          // Taps still pass the phone's own hit test.
          const unchanged = (seen?: Snapshot) => {
            const now = seen?.still && this.bridge.still?.();
            return now && seen?.still && same(seen.still, now)
              ? seen.tree
              : undefined;
          };
          const verify = async (previous: Awaited<ReturnType<typeof tree>>) => {
            if (!isDeepStrictEqual(await tree(), previous))
              throw Error('Screen changed. Request a fresh snapshot.');
          };
          const device =
            connected.kind && connected.kind !== 'device'
              ? connected.name + ' (' + connected.kind + ')'
              : connected.name;
          if (name === 'device_snapshot') return observe(await tree(), true);
          if (name === 'device_screenshot') {
            if (!unchanged(this.snapshot)) await tree();
            const data = await this.bridge
              .frame(signal)
              .catch((error: unknown) => {
                check();
                health.screenshots = causeOf(error);
                throw Error(
                  'Screenshot (' +
                    health.screenshots +
                    '). Check the device and retry device_screenshot only.',
                );
              });
            health.screenshots = 'available';
            await ask('Share this image of ' + device + '?', data);
            this.actor = actor.id;
            this.state.controller = who;
            return { data, mimeType: 'image/jpeg' };
          }
          let command: string[], detail: string;
          const last = this.snapshot;
          this.snapshot = undefined;
          if (name === 'device_open_url') {
            if (!assistantDeviceLink(args.deviceUrl))
              throw Error(
                'Provide a complete HTTPS or custom app link without credentials.',
              );
            command = ['open-link', args.deviceUrl];
            await ask('Open this link on ' + device + '?\n' + args.deviceUrl);
          } else if (name === 'device_open_app') {
            const app = args.deviceApp;
            if (
              typeof app !== 'string' ||
              app.length > 150 ||
              !/^[a-zA-Z][\w-]*(\.[\w-]+)+$/.test(app)
            )
              throw Error('Provide an installed app identifier.');
            command = ['open', app];
            detail = 'Open ' + app;
            await ask(detail + ' on ' + device + '?');
          } else if (name === 'device_home') {
            // Leaving needs no screen content, so it also works as the way
            // out of a screen that must stay private.
            command = ['home'];
            detail = 'Go to the Home Screen';
            await ask(detail + ' on ' + device + '?');
          } else {
            const observed =
              name === 'device_press_key'
                ? await tree()
                : (unchanged(last) ?? (await tree()));
            if (name === 'device_press_key') {
              const key = args.deviceKey;
              if (
                key !== 'return' &&
                key !== 'go' &&
                key !== 'search' &&
                key !== 'dismiss'
              )
                throw Error('Choose return, go, search or dismiss.');
              if (key === 'dismiss' && connected.platform === 'android')
                command = ['dismiss-keyboard'];
              else {
                const keys = observed.controls.filter(
                  (c) =>
                    /^(?:XCUIElementType)?key$/i.test(c.role) &&
                    (key === 'dismiss'
                      ? /^(hide|dismiss) keyboard$/i.test(c.label)
                      : c.label.toLowerCase() === key),
                );
                if (keys.length !== 1 || keys[0].disabled)
                  throw Error(
                    'No unique visible keyboard key. Use the on-screen keyboard directly.',
                  );
                if (
                  keys[0].manual ||
                  (key !== 'dismiss' && observed.controls.some((c) => c.manual))
                )
                  throw Error(manualOnly);
                command = ['press', keys[0].ref];
              }
              detail =
                key === 'dismiss'
                  ? 'Dismiss the keyboard'
                  : 'Press the keyboard ' + key + ' key';
            } else if (name === 'device_back') {
              command = ['back'];
              detail = 'Go back';
            } else if (
              name === 'device_scroll' &&
              (args.deviceDirection === 'up' || args.deviceDirection === 'down')
            ) {
              command = ['scroll', args.deviceDirection];
              detail = 'Scroll ' + args.deviceDirection;
            } else {
              const target = last?.tree.controls.find(
                (c) => last.key + c.ref === args.deviceRef,
              );
              if (!target || !last || !isDeepStrictEqual(observed, last.tree))
                throw Error('Request a fresh device_snapshot first.');
              if (target.disabled)
                throw Error('That control is disabled on the phone.');
              if (target.manual) throw Error(manualOnly);
              const label = target.role + ' ' + target.label;
              if (name === 'device_tap') {
                command = ['press', target.ref];
                detail = 'Tap ' + label;
              } else if (name === 'device_long_press') {
                command = ['longpress', target.ref, '800'];
                detail = 'Long press ' + label;
              } else if (name === 'device_drag' || name === 'device_swipe') {
                const end = last.tree.controls.find(
                  (c) => last.key + c.ref === args.deviceEndRef,
                );
                if (!end || end === target)
                  throw Error(
                    'Choose two distinct controls from the same device_snapshot.',
                  );
                const a = center(target.rect, observed.viewport),
                  b = center(end.rect, observed.viewport);
                if (end.manual) throw Error(manualOnly);
                if (a.x === b.x && a.y === b.y)
                  throw Error('Choose two different points.');
                command =
                  name === 'device_swipe'
                    ? [
                        'swipe',
                        String(a.x),
                        String(a.y),
                        String(b.x),
                        String(b.y),
                      ]
                    : [
                        'gesture',
                        'pan',
                        String(a.x),
                        String(a.y),
                        String(b.x - a.x),
                        String(b.y - a.y),
                        '450',
                        '--hold-ms',
                        '800',
                      ];
                detail =
                  (name === 'device_drag' ? 'Drag ' : 'Swipe from ') +
                  label +
                  ' to ' +
                  end.role +
                  ' ' +
                  end.label;
              } else if (
                name === 'device_type' &&
                editableControl(target, connected.platform) &&
                typeof args.text === 'string' &&
                args.text.length <= deviceTextLimit &&
                /\p{L}/u.test(args.text) &&
                /^[\p{L}\p{M}\p{P}\p{So} \u200d]+$/u.test(args.text) &&
                !openableLink(args.text) &&
                !/\w+:\/\//i.test(args.text)
              ) {
                command = ['fill', target.ref, args.text];
                detail = 'Type “' + args.text + '” into ' + label;
              } else if (name === 'device_type' && openableLink(args.text)) {
                throw Error(
                  'Use device_open_url for a non-sensitive HTTPS or app link. URL punctuation is outside ordinary text entry.',
                );
              } else
                throw Error(
                  editableControl(target, connected.platform)
                    ? `Use ordinary single-line text up to ${deviceTextLimit} characters. Numbers, codes, authentication and payment input require manual entry.`
                    : 'Choose an editable control from device_snapshot. This control is not a text editor.',
                );
            }
            // The observation above is fresh and has already been compared to
            // the referenced screen. Re-read it after any human review delay.
            if (
              await ask(
                detail + ' in ' + observed.app + ' on ' + device + '?',
                undefined,
                observed.app,
              )
            )
              await verify(observed);
          }
          check();
          this.state.acting = true;
          this.actor = actor.id;
          this.state.controller = who;
          this.notify();
          try {
            await this.bridge.run(command, signal);
          } catch (error) {
            check();
            if (error instanceof CoveredControlError) throw error;
            if (error instanceof DeviceFollowError) followFailure = error;
            else {
              const cause = causeOf(error);
              if (cause === 'device_locked') health.screen = 'locked';
              throw Error(
                'Action ' +
                  name +
                  ' (' +
                  cause +
                  '): ' +
                  (error instanceof Error
                    ? error.message
                    : 'Delivery uncertain.') +
                  ' Check device_snapshot before continuing. Do not replay an uncertain action.',
              );
            }
          }
          check();
          // Home leaves the app as the automation target. Follow the screen.
          if (name === 'device_home' && connected.platform === 'ios') {
            await this.bridge
              .run(['open', 'com.apple.springboard'], signal)
              .catch((error: unknown) => {
                followFailure = new DeviceFollowError(error);
              });
            check();
          }
        }
        this.actor = actor.id;
        this.state.controller = who;
        this.health.lastSuccessfulInteraction = new Date().toISOString();
        this.health.screen = 'unknown';
        const receipt = {
          completed: true,
          action: { name, status: 'completed' },
        };
        // Action consent alone never authorizes sharing the next screen.
        // A failed read cannot turn a completed mutation into a retry.
        const unavailableObservation = (stage: string, error: unknown) => ({
          ...receipt,
          observationStatus: 'failed',
          observationError: { stage, cause: causeOf(error) },
          observationUnavailable: true,
          guidance:
            'Retry device_snapshot only. Do not repeat the action. Leave private screens to the user.',
        });
        if (followFailure)
          return unavailableObservation('follow_app', followFailure.failure);
        if (automatic && prefs.inspect === 'allow') {
          try {
            const scope = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
            const opening =
              name === 'device_open_app' || name === 'device_open_url';
            await this.bridge.settle?.(scope, opening);
            let result = await readTree(scope);
            // Too early: the app has not drawn its controls yet.
            if (
              opening &&
              this.bridge.settle &&
              ((name === 'device_open_app' && result.app !== args.deviceApp) ||
                !result.controls.length)
            ) {
              await this.bridge.settle(scope);
              result = await readTree(scope);
            }
            check();
            return {
              ...receipt,
              observationStatus: 'available',
              observation: await observe(result, false),
            };
          } catch (error) {
            check();
            return unavailableObservation('observation', error);
          }
        }
        return {
          ...receipt,
          observationStatus: 'not_requested',
          guidance:
            prefs.inspect === 'deny'
              ? 'Screen inspection is disabled.'
              : 'Request device_snapshot separately for review.',
        };
      });
    } catch (error) {
      if (signal.reason instanceof DevicePausedError) throw signal.reason;
      throw error;
    } finally {
      this.state.acting = false;
      this.busy = false;
      if (this.state.activity) this.finishSoon();
      this.notify();
    }
  }
}
