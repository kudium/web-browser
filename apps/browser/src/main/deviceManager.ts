import { isDeepStrictEqual } from 'node:util';
import { randomUUID } from 'crypto';
import { canPower } from '../browser/devices';
import type {
  Phone,
  DeviceState,
  DeviceRequest,
  DeviceReply,
  DeviceTool,
  DevicePreferences,
} from '../browser/devices';
import type { DeviceBridge } from './deviceBridge';

type Screen = Awaited<ReturnType<DeviceBridge['tree']>>;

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
type Actor = { id: string; name: string; external: boolean };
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
  private snapshot?: {
    tree: Awaited<ReturnType<DeviceBridge['tree']>>;
    key: string;
  };
  private misses = 0;
  private monitor?: ReturnType<typeof setTimeout>;

  // Preview pauses for reviews and still captures. Keep checking the bound
  // phone independently so an unplug revokes even an outstanding approval.
  private monitorConnection() {
    const connected = this.state.connected;
    if (!connected) return;
    clearTimeout(this.monitor);
    this.monitor = setTimeout(async () => {
      const signal = this.stop.signal;
      try {
        const phones = await this.bridge.list(signal);
        if (!signal.aborted) {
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
        if (!signal.aborted) this.disconnect();
      }
      if (this.state.connected?.id === connected.id) this.monitorConnection();
    }, 10000);
    this.monitor.unref();
  }

  constructor(
    private bridge: DeviceBridge,
    prefs: DevicePreferences,
    private notify: () => void,
    private visible: (id: number) => boolean,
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
    this.misses = 0;
    const done = this.serialize(async () => {
      await Promise.all(bridges.map((b) => b.close()));
    });
    this.notify();
    return done;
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
    if (this.owner !== id)
      return {
        prefs: this.state.prefs,
        phones: [],
        error: this.owner ? 'Devices is open in another window.' : undefined,
      };
    return {
      ...this.state,
      background: Array.from(this.background.values(), (s) => s.phone),
    };
  }
  private async scan(signal: AbortSignal) {
    const phones = await this.bridge.list(signal);
    signal.throwIfAborted();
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
    } else if (r.action === 'suspend') {
      // A retained panel still owns its connections, but cannot supervise AI.
      if (this.owner === id && !this.presentation.signal.aborted) {
        this.presentation.abort();
        this.preview?.abort();
        this.endTouch();
        if (this.busy || this.actor || this.state.pending)
          this.cancel(!!this.state.paused);
        this.bridge.stopVideo?.();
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
        const signal = AbortSignal.any([this.stop.signal, this.presentation.signal]);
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
        // dispatches a gesture, without ever serving it to an AI capture.
        if (
          frame &&
          (this.state.connected?.platform === 'ios' ||
            this.state.connected?.kind === 'emulator')
        ) {
          const signal = AbortSignal.any([this.stop.signal, this.presentation.signal]);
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
            if (++this.misses >= 2) void this.closeFocused();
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
              if (!signal.aborted && ++this.misses >= 2)
                void this.closeFocused();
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
      throw Error('Device request declined or expired. Wait for the user.');
    return remember;
  }
  async tool(
    id: number,
    actor: Actor,
    name: DeviceTool,
    args: Record<string, unknown>,
    abort: AbortSignal,
  ) {
    const signal = AbortSignal.any([
      abort,
      this.stop.signal,
      AbortSignal.timeout(150000),
    ]);
    if (this.presentation.signal.aborted) throw Error(unavailable);
    this.check(id, signal);
    const { prefs, connected } = this.state;
    // Automatic access requires explicit consent for both the requester
    // and every capability used by this action.
    const permissions = [actor.external ? prefs.external : prefs.internal];
    if (name === 'device_snapshot' || name === 'device_screenshot') {
      permissions.push(prefs.inspect);
      if (name === 'device_screenshot') permissions.push(prefs.screenshots);
    } else if (name !== 'list_devices' && name !== 'disconnect_device') {
      permissions.push(prefs.interact);
    }
    if (this.state.paused) throw new DevicePausedError();
    if (this.switching)
      throw Error('The user is switching devices. Wait for them to finish.');
    if (permissions.includes('deny'))
      throw Error('This device action is disabled.');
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
        const observe = async (observed: Screen, review: boolean) => {
          const key = randomUUID();
          const controls = observed.controls.map(({ ref, label, role }) => ({
            deviceRef: key + ref,
            label,
            role,
          }));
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
          this.snapshot = { tree: observed, key };
          this.actor = actor.id;
          this.state.controller = who;
          return { controls };
        };
        if (name === 'list_devices') {
          await ask('Share available device names, types and platforms?');
          const phones = await this.scan(signal);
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
        } else {
          if (!connected || args.deviceId !== connected.id)
            throw Error(
              'Use the focused deviceId from list_devices. Ask the user to focus the requested device in Devices.',
            );
          const tree = async () => {
            check();
            const result = await this.bridge.tree(signal);
            check();
            return result;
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
            await tree();
            const data = await this.bridge.frame(signal);
            await ask('Share this image of ' + device + '?', data);
            this.actor = actor.id;
            this.state.controller = who;
            return { data, mimeType: 'image/jpeg' };
          }
          let command: string[], detail: string;
          const last = this.snapshot;
          this.snapshot = undefined;
          if (name === 'device_open_app') {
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
          } else {
            const observed = await tree();
            if (name === 'device_back' && connected.platform === 'android') {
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
                /textfield|textbox|edittext|input|searchfield/i.test(
                  target.role,
                ) &&
                typeof args.text === 'string' &&
                /^[\p{L}][\p{L} .,!?'-]{0,159}$/u.test(args.text)
              ) {
                command = ['fill', target.ref, args.text];
                detail = 'Type “' + args.text + '” into ' + label;
              } else throw Error('Complete this step directly on the phone.');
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
          await this.bridge.run(command, signal);
          check();
        }
        this.actor = actor.id;
        this.state.controller = who;
        // Action consent alone never authorizes sharing the next screen.
        // A failed read cannot turn a completed mutation into a retry.
        if (automatic && prefs.inspect === 'allow') {
          try {
            const result = await this.bridge.tree(
              AbortSignal.any([signal, AbortSignal.timeout(8000)]),
            );
            check();
            return {
              completed: true,
              observation: await observe(result, false),
            };
          } catch {
            check();
            return {
              completed: true,
              observationUnavailable: true,
              guidance:
                'Check the screen with the user. Do not repeat the action.',
            };
          }
        }
        return { completed: true };
      });
    } catch (error) {
      if (signal.reason instanceof DevicePausedError) throw signal.reason;
      throw error;
    } finally {
      this.state.acting = false;
      this.busy = false;
      this.notify();
    }
  }
}
