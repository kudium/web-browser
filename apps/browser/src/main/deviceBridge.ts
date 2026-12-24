import { iphoneRunner } from './iphoneRunner';
import { readIphoneConnections } from './iphoneConnection';
import { ExpoInput } from './expoHub';
import { AndroidInput } from './androidInput';
import {
  nodeBinary,
  readRunnerSigning,
  helperInstalled,
  helperEntry,
  toolsPath,
} from './deviceSetup';
import { DeviceStream } from './deviceStream';
import { DevicePreview, type ManualInput } from './devicePreview';
import { app, nativeImage } from 'electron';
import { createHash, randomUUID } from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {
  canPower,
  virtualDevice,
  type Phone,
  type PhoneKey,
} from '../browser/devices';

export type Control = {
  ref: string;
  role: string;
  label: string;
  rect?: unknown;
};
export type DeviceBridge = {
  list(signal: AbortSignal): Promise<Phone[]>;
  power?(id: string, start: boolean, signal: AbortSignal): Promise<void>;
  open(phone: Phone, signal: AbortSignal): Promise<void>;
  fork?(): DeviceBridge;
  forgetTargets?(): void;
  close(): Promise<void>;
  videoFrame?(
    signal: AbortSignal,
    usbVideo?: 'h264' | 'jpeg',
  ): Promise<ArrayBuffer | undefined> | undefined;
  stopVideo?(): void;
  replayVideo?(): void;
  prepareControls?(signal: AbortSignal): Promise<void>;
  frame(signal: AbortSignal): Promise<string>;
  previewFrame?(signal: AbortSignal): Promise<ArrayBuffer>;
  tree(
    signal: AbortSignal,
  ): Promise<{ controls: Control[]; app: string; viewport?: Size }>;
  run(args: string[], signal: AbortSignal): Promise<void>;
  keyboard(input: PhoneKey, signal: AbortSignal): Promise<void>;
  readonly directTouch?: boolean;
  touch?(phase: 'begin' | 'move' | 'end', x: number, y: number): void;
  tap(x: number, y: number, signal: AbortSignal): Promise<void>;
  scroll(direction: 'up' | 'down', signal: AbortSignal): Promise<void>;
  swipe(
    x: number,
    y: number,
    endX: number,
    endY: number,
    signal: AbortSignal,
  ): Promise<void>;
};
const execute = promisify(execFile);
const safeName = (s: unknown) =>
  String(s || '')
    .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .slice(0, 100);
type Target = Phone & { serial: string };
// Emulator console ports are reused. Prefer the AVD name for an emulator,
// and never persist a raw hardware identifier in renderer storage.
export function deviceChoiceKey(target: Target) {
  const { platform, kind, serial, name } = target;
  return createHash('sha256')
    .update(
      JSON.stringify([platform, kind, kind === 'emulator' ? name : serial]),
    )
    .digest('hex');
}
export function mobileTargets(
  devices: Array<{
    kind: string;
    platform: string;
    target?: string;
    booted?: boolean;
    osVersion?: string;
    identifiers?: { udid?: string; serial?: string };
    ios?: { udid?: string };
    android?: { serial?: string };
    id?: string;
    name?: string;
  }>,
  previous: Target[] = [],
): Target[] {
  const targets: Target[] = [];
  for (const d of devices) {
    const { platform, kind } = d;
    if (
      (platform !== 'ios' && platform !== 'android') ||
      d.target !== 'mobile' ||
      (d.booted === false && kind === 'device')
    )
      continue;
    if (
      kind !== 'device' &&
      !(
        platform === 'ios' &&
        kind === 'simulator' &&
        typeof d.booted === 'boolean'
      ) &&
      !(
        platform === 'android' &&
        kind === 'emulator' &&
        (typeof d.booted === 'boolean' ||
          !!(d.android?.serial || d.identifiers?.serial))
      )
    )
      continue;
    const stopped = d.booted === false;
    const serial =
      stopped && platform === 'android'
        ? d.id
        : (platform === 'ios'
            ? (d.ios?.udid ?? d.identifiers?.udid)
            : (d.android?.serial ?? d.identifiers?.serial)) || d.id;
    if (
      typeof serial !== 'string' ||
      !/^[a-zA-Z0-9][\w.-]{1,127}$/.test(serial)
    )
      continue;
    const same = (t: Target) =>
      t.serial === serial &&
      t.platform === platform &&
      t.kind === kind &&
      !!t.stopped === stopped &&
      (kind !== 'emulator' || t.name === (safeName(d.name) || platform));
    if (targets.some(same)) continue;
    targets.push({
      id: previous.find(same)?.id || randomUUID(),
      serial,
      kind,
      platform,
      name: safeName(d.name) || platform,
      ...(stopped && { stopped: true }),
      ...(d.osVersion && { osVersion: safeName(d.osVersion) }),
    });
  }
  return targets;
}
const sensitive =
  /password|passcode|securetext|one.time|verification code|recovery phrase|secret phrase|private key|touch id|face id|sign in|log in|unlock|\b(pin|otp|pay|transfer|purchase|send money|authorize|authenticate|approve|confirm payment)\b/i;
export function phoneControls(nodes: Record<string, unknown>[]): Control[] {
  if (
    !Array.isArray(nodes) ||
    !nodes.length ||
    nodes.some(
      (n) =>
        n.password ||
        n.secure ||
        n.isSecure ||
        n.isPassword ||
        n.secureTextEntry ||
        sensitive.test(
          [
            n.role,
            n.type,
            n.label,
            n.text,
            n.identifier,
            n.placeholder,
            n.contentDescription,
          ].join(' '),
        ),
    )
  )
    throw Error('Complete this step directly on your phone.');
  return nodes
    .filter(
      (n) =>
        /^@?e\d+$/.test(String(n.ref)) &&
        n.enabled !== false &&
        n.visibleToUser !== false &&
        !n.systemBar &&
        !n.interactionBlocked,
    )
    .slice(0, 80)
    .map((n) => {
      const role = safeName(n.role || n.type);
      return {
        ref: '@' + String(n.ref).replace(/^@/, ''),
        role,
        label:
          n.editable ||
          /edittext|textfield|textbox|input|searchfield|textview/i.test(
            role + ' ' + n.type,
          )
            ? safeName(n.placeholder)
            : safeName(n.label || n.text),
        rect: n.rect,
      };
    });
}
// Helper output can contain screen text, device identifiers and file paths.
// Translate known diagnostics without forwarding raw child process output.
export function deviceCommandError(error: unknown, ios: boolean): Error {
  const failure = error as {
    stdout?: string;
    stderr?: string;
    killed?: boolean;
  };
  const text = [failure?.stdout, failure?.stderr].join(' ');
  if (
    ios &&
    /devtools_security_developer_mode_disabled|developer mode is disabled for Apple development tools|developer mode is currently disabled/i.test(
      text,
    )
  )
    return Error(
      'Apple developer tools are disabled on this Mac. Disconnect and choose Run in Terminal under iPhone setup, then check again.',
    );
  if (ios && /device_developer_mode_disabled/i.test(text))
    return Error(
      'Turn on Developer Mode on your iPhone in Settings → Privacy & Security, then reconnect.',
    );
  if (
    ios &&
    /signing_|provisioning profile|requires a development team|bundle_identifier_already_registered/i.test(
      text,
    )
  )
    return Error(
      'Xcode could not sign the iPhone control runner. Check your development team and provisioning profile, then reconnect.',
    );
  if (ios && /xcodebuild build-for-testing failed/i.test(text))
    return Error(
      'Xcode could not build the iPhone control runner. Check the Xcode account, development team and signing settings.',
    );
  if (
    ios &&
    /Timed out while enabling automation mode|Runner did not accept connection|failed to initialize for UI testing/i.test(
      text,
    )
  )
    return Error(
      'The iPhone automation runner did not respond. Unlock your iPhone, check for an automation prompt and retry.',
    );
  if (
    /GESTURE_TRAJECTORY_OUT_OF_BOUNDS|outside the usable area|trajectory does not fit/i.test(
      text,
    )
  )
    return Error(
      'The swipe was outside the active window. Wait for the screen to settle, then swipe inside the visible app.',
    );
  if (/APP_NOT_RUNNING/i.test(text))
    return Error(
      'The selected app is no longer active. Open it on the phone and try again.',
    );
  if (/INVALID_ARGS/i.test(text))
    return Error(
      'The phone rejected this gesture. Try a shorter swipe inside the display.',
    );
  if (/DEVICE_IN_USE|RUNNER_BUSY|runner_busy_refusal/i.test(text))
    return Error(
      'Another session is controlling this phone. End that session before reconnecting.',
    );
  if (/DEVICE_NOT_FOUND|usbmux_device_unattached/i.test(text))
    return Error(
      'Phone unavailable. Unlock it, check the USB connection and reconnect.',
    );
  if (failure?.killed)
    return Error(
      'The device helper timed out. Check the phone before retrying the action.',
    );
  return Error(
    'The phone could not complete this action. Check its screen before trying again.',
  );
}

type Size = { width: number; height: number };

// The helper reserves a one-point border on all sides. Pointer capture
// permits release beyond the glass, so a swipe can legitimately reach zero.
export function phonePoint(
  viewport: Size,
  x: number,
  y: number,
  swiping: boolean,
) {
  const axis = (fraction: number, size: number) =>
    swiping
      ? Math.max(1, Math.min(Math.floor(size - 1), Math.floor(fraction * size)))
      : Math.floor(fraction * size);
  return { x: axis(x, viewport.width), y: axis(y, viewport.height) };
}

// Only reuse geometry for manual input on a full-screen phone. Never cache
// accessibility nodes, app identities or references for AI actions.
export class PhoneGeometry {
  private pixels?: Size;
  get displayedSize() {
    return this.pixels;
  }
  private points?: Size;

  // USB wheel gestures can use already verified portrait geometry. Never
  // measure a new viewport in the wheel handler or reuse it after rotation.
  wheelPath(direction: 'up' | 'down') {
    const size = this.points;
    if (!size || size.height < size.width * 1.7) return;
    // Stay in the upper half, clear of the usual docked keyboard. Ease
    // out over six frames so lifting does not launch an inertial fling.
    const [start, end] = direction === 'down' ? [0.48, 0.24] : [0.24, 0.48];
    const from = phonePoint(size, 0.5, start, true);
    const to = phonePoint(size, 0.5, end, true);
    return Array.from({ length: 7 }, (_, i) => ({
      point: {
        x: from.x,
        y: Math.round(to.y + (from.y - to.y) * (1 - i / 6) ** 3),
      },
      offsetMs: i * 16,
    }));
  }
  private reading?: {
    pixels?: Size;
    signal?: AbortSignal;
    promise: Promise<Size>;
  };
  private provisional?: Size;

  private matches(size: Size) {
    return (
      this.pixels &&
      Math.abs(
        (this.pixels.width * size.height) / size.width - this.pixels.height,
      ) <= 2
    );
  }

  frame({ width, height }: Size) {
    if (width !== this.pixels?.width || height !== this.pixels?.height) {
      this.pixels = { width, height };
      // The runner can finish warming before the first USB frame arrives.
      this.points =
        this.provisional && this.matches(this.provisional)
          ? this.provisional
          : undefined;
      this.provisional = undefined;
    }
  }

  async viewport(read: () => Promise<Size | undefined>, signal?: AbortSignal) {
    if (this.points) return this.points;
    // A first tap may arrive while runner preparation is measuring the same
    // screen. Share only the geometry read for this connection and orientation.
    const current = this.reading;
    if (current && current.pixels === this.pixels && current.signal === signal)
      return current.promise;
    const pending = {
      pixels: this.pixels,
      signal,
      promise: this.measure(read),
    };
    this.reading = pending;
    try {
      return await pending.promise;
    } finally {
      if (this.reading === pending) this.reading = undefined;
    }
  }
  private async measure(read: () => Promise<Size | undefined>) {
    const pixels = this.pixels;
    const size = await read();
    if (
      !size ||
      !Number.isFinite(size.width) ||
      !Number.isFinite(size.height) ||
      size.width <= 0 ||
      size.height <= 0
    )
      throw Error('Tap directly on your phone.');
    const { width, height } = size;
    if (!this.pixels) this.provisional = { width, height };
    else if ((!pixels || pixels === this.pixels) && this.matches(size))
      this.points = { width, height };
    return { width, height };
  }
}

export class LocalDeviceBridge implements DeviceBridge {
  private androidInput?: AndroidInput;
  private hub?: ExpoInput;
  private stream?: DeviceStream;
  replayVideo() {
    this.stream?.replay();
  }
  private videoStart?: AbortController;
  private usbRetries = 0;
  private retryAfter = 0;
  private geometry = new PhoneGeometry();
  private preview?: DevicePreview;
  private fallback?: DevicePreview;
  private catalog = { targets: [] as Target[], slots: new Set<number>() };
  forgetTargets() {
    this.catalog.targets = [];
  }
  private get targets() {
    return this.catalog.targets;
  }
  fork() {
    const other = new LocalDeviceBridge();
    other.catalog = this.catalog;
    other.signing = this.signing;
    // Each helper owns its daemon. Closing one must never stop a sibling.
    return other;
  }
  private active?: Target;
  private started = false;
  private signing: NodeJS.ProcessEnv = {};
  private session = randomUUID();
  private slot?: number;
  private get root() {
    // Recycle state directories only after their previous daemon has exited.
    if (this.slot === undefined) {
      let slot = 0;
      while (this.catalog.slots.has(slot)) slot++;
      this.catalog.slots.add(slot);
      this.slot = slot;
    }
    return path.join(
      app.getPath('userData'),
      this.slot ? 'phone-bridge-' + this.slot : 'phone-bridge',
    );
  }
  private async command(args: string[], signal: AbortSignal, phone?: Target) {
    const home = os.homedir();
    const node = nodeBinary();
    if (!node || !(await helperInstalled()))
      throw Error(
        'Install Node.js 22.12 or later and the device helper. Check the setup steps.',
      );
    await fs.promises.mkdir(this.root, { recursive: true, mode: 0o700 });
    // Device discovery starts the daemon, before a platform is selected.
    if (args[0] === 'devices') this.signing = await readRunnerSigning();
    const target = phone
      ? [
          '--platform',
          phone.platform,
          phone.platform === 'ios'
            ? '--udid'
            : phone.stopped
              ? '--device'
              : '--serial',
          phone.serial,
        ]
      : [];
    try {
      const stopping = args[0] === 'daemon';
      const typing = args[0] === 'fill';
      if (!stopping) this.started = true;
      const job = execute(
        node,
        [
          Object.keys(this.signing).length
            ? await iphoneRunner(helperEntry)
            : helperEntry,
          ...(typing ? ['fill', args[1], '--text-stdin'] : args),
          ...target,
          '--state-dir',
          this.root,
          ...(stopping ? [] : ['--session', this.session]),
          '--json',
          ...([
            'open',
            'fill',
            'press',
            'scroll',
            'gesture',
            'longpress',
            'swipe',
            'snapshot',
            'back',
          ].includes(args[0])
            ? ['--no-record']
            : []),
        ],
        {
          signal,
          // The first iPhone interaction may need to build the XCTest runner.
          timeout:
            args[0] === 'boot' ||
            args[0] === 'shutdown' ||
            args[0] === 'open' ||
            (phone?.platform === 'ios' && args[0] !== 'screenshot')
              ? 90000
              : 15000,
          maxBuffer: 4 * 1024 * 1024,
          cwd: this.root,
          env: {
            HOME: home,
            ...this.signing,
            PATH: toolsPath,
            TMPDIR: os.tmpdir(),
            LANG: 'en_US.UTF-8',
            ANDROID_HOME:
              process.env.ANDROID_HOME ||
              path.join(home, 'Library/Android/sdk'),
          },
        },
      );
      if (typing) {
        job.child.stdin?.on('error', () => {
          /* Process rejection is handled below. */
        });
        job.child.stdin?.end(args[2]);
      }
      const { stdout } = await job;
      const result = JSON.parse(stdout);
      if (!result.success) throw Object.assign(new Error(), { stdout });
      return result.data;
    } catch (error) {
      signal.throwIfAborted();
      throw deviceCommandError(error, phone?.platform === 'ios');
    }
  }
  async list(signal: AbortSignal) {
    const data = await this.command(['devices'], signal);
    const devices = Array.isArray(data) ? data : data.devices;
    if (!Array.isArray(devices))
      throw Error('The device helper returned an unexpected response.');
    signal.throwIfAborted();
    const targets = mobileTargets(devices, this.targets);
    if (targets.some((t) => t.platform === 'ios' && t.kind === 'device')) {
      const lookup = await readIphoneConnections(signal);
      signal.throwIfAborted();
      for (const t of targets) {
        if (t.platform === 'ios' && t.kind === 'device')
          t.connection = lookup?.(t.serial);
      }
    }
    this.catalog.targets = targets;
    return this.targets.map((target) => {
      const { serial, ...phone } = target;
      return { ...phone, choiceKey: deviceChoiceKey(target) };
    });
  }
  async power(id: string, start: boolean, signal: AbortSignal) {
    const target = this.targets.find((t) => t.id === id);
    if (!target || !canPower(target, start) || this.active)
      throw Error('Refresh the device list and try again.');
    this.session = randomUUID();
    await this.command(
      start
        ? [
            'boot',
            ...(target.kind === 'emulator' ? ['--headless'] : []),
            '--timeout',
            '85000',
          ]
        : ['shutdown'],
      signal,
      target,
    );
  }
  async open(phone: Phone, signal: AbortSignal) {
    const target = this.targets.find((t) => t.id === phone.id);
    if (!target || target.stopped) throw Error('Refresh the device list.');
    this.session = randomUUID();
    this.geometry = new PhoneGeometry();
    this.active = target;
    await this.run(
      [
        'open',
        phone.platform === 'ios'
          ? 'com.apple.Preferences'
          : 'com.android.settings',
      ],
      signal,
    );
    if (virtualDevice(phone) && !signal.aborted) {
      const hub = (this.hub = new ExpoInput(
        phone.platform,
        target.serial,
        this.root,
      ));
      void hub.start().catch(() => hub.close());
    }
    // Resolve the private session while the preview connects.
    if (target.platform === 'android' && !signal.aborted) {
      void this.client()
        .dispatch({ read: 'verify', target: this.inputTarget() }, signal)
        .then(() => {
          if (this.active === target && !signal.aborted)
            this.androidInput = AndroidInput.open(target.serial);
        })
        .catch(() => {
          /* SDK gestures remain available. */
        });
    } else if (!signal.aborted) this.client().warm();
  }
  async prepareControls(signal: AbortSignal) {
    if (
      this.active?.platform === 'ios' &&
      this.active.kind === 'device' &&
      this.signing.AGENT_DEVICE_IOS_TEAM_ID &&
      this.signing.AGENT_DEVICE_IOS_BUNDLE_ID
    ) {
      await this.current(
        ['prepare', 'ios-runner', '--timeout', '85000'],
        signal,
      );
      signal.throwIfAborted();
      this.client().warm();
      await this.viewport(signal);
    }
  }
  private usbVideo?: 'h264' | 'jpeg';
  videoFrame(signal: AbortSignal, usbVideo?: 'h264' | 'jpeg') {
    if (
      !this.active ||
      (this.active.platform === 'android' && this.active.kind !== 'emulator')
    )
      return;
    // Retry a closed USB producer on a subsequent preview request only.
    // Denied camera access returns no producer and never triggers a retry.
    const usb = this.active.platform === 'ios' && this.active.kind === 'device';
    if (
      usb &&
      (usbVideo === 'jpeg' || usbVideo === 'h264') &&
      this.usbVideo !== usbVideo
    ) {
      if (this.videoStart) this.stopVideo();
      this.usbVideo = usbVideo;
    }
    // A wireless phone has no AVFoundation USB source. Leave a working
    // stream alone if discovery briefly reports a different transport.
    if (usb && !this.stream?.live) {
      const link = this.targets.find(
        (t) => t.id === this.active?.id,
      )?.connection;
      if (link === 'wifi') {
        this.retryAfter = 0;
        this.usbRetries = 0;
        return;
      }
    }
    if (usb && this.stream?.closed && Date.now() >= this.retryAfter) {
      this.videoStart?.abort();
      this.videoStart = undefined;
      this.stream = undefined;
      this.usbRetries = Math.min(4, this.usbRetries + 1);
    }
    if (!this.videoStart) {
      if (usb) this.retryAfter = Date.now() + 3000 * (1 + this.usbRetries);
      const start = (this.videoStart = new AbortController());
      const opening = DeviceStream.open(
        this.active.serial,
        this.targets.filter(
          (target) => target.platform === 'ios' && target.kind === 'device',
        ).length === 1
          ? this.active.name
          : '',
        start.signal,
        this.active.kind,
        usb ? this.usbVideo : undefined,
      )
        .then((stream) => {
          if (start.signal.aborted) stream?.stop();
          else this.stream = stream;
        })
        .catch(() => {
          /* Keep using screenshots when video is unavailable. */
        });
      // Reconnect in parallel with screenshots. Discovery can take seconds
      // after a USB cable is reattached and must not freeze a working preview.
      if (usb && this.usbRetries) return;
      // Give USB video the same chance as virtual streams to deliver a
      // first frame before starting a much slower screenshot request.
      const first = AbortSignal.any([
        signal,
        start.signal,
        AbortSignal.timeout(virtualDevice(this.active) ? 650 : 1250),
      ]);
      return new Promise<ArrayBuffer | undefined>((resolve) => {
        const done = (image?: ArrayBuffer) => {
          first.removeEventListener('abort', cancel);
          resolve(image);
        };
        const cancel = () => done();
        first.addEventListener('abort', cancel, { once: true });
        void opening
          .then(() => (first.aborted ? undefined : this.readVideo(first)))
          .then(done, cancel);
      });
    }
    if (!this.stream?.live) return;
    return this.readVideo(signal);
  }
  private readVideo(signal: AbortSignal) {
    return this.stream?.read(signal).then((frame) => {
      if (!frame || signal.aborted) return;
      this.geometry.frame(frame);
      // Never send unrelated bytes from a pooled backing buffer over IPC.
      const { bytes } = frame;
      return bytes.buffer instanceof ArrayBuffer &&
        bytes.byteLength === bytes.buffer.byteLength
        ? bytes.buffer
        : Uint8Array.from(bytes).buffer;
    });
  }
  stopVideo() {
    this.usbRetries = 0;
    this.videoStart?.abort();
    this.videoStart = undefined;
    this.stream?.stop();
    this.stream = undefined;
  }
  async close() {
    this.stopVideo();
    this.usbVideo = undefined;
    this.hub?.close();
    this.hub = undefined;
    this.androidInput?.close();
    this.androidInput = undefined;
    this.fallback?.stop();
    this.fallback = undefined;
    this.preview?.stop();
    this.preview = undefined;
    this.active = undefined;

    // The CLI's plain close may terminate the user's foreground app. Only
    // release the local daemon and runners in Kudium's dedicated state dir.
    if (this.started) {
      this.started = false;
      try {
        await this.command(
          ['daemon', 'stop', '--clean'],
          AbortSignal.timeout(8000),
        );
      } catch {
        // Do not allocate a possibly occupied directory to another session.
        this.slot = undefined;
        return;
      }
    }
    if (this.slot !== undefined) this.catalog.slots.delete(this.slot);
    this.slot = undefined;
  }
  private current(args: string[], signal: AbortSignal) {
    if (!this.active) throw Error('Connect your phone first.');
    return this.command(args, signal, this.active);
  }
  async run(args: string[], signal: AbortSignal) {
    const [action, ref] = args;
    if (action === 'home' || action === 'back' || action === 'app-switcher')
      return this.input(
        { system: action === 'app-switcher' ? 'appSwitcher' : action },
        signal,
      );
    if (action === 'press' || action === 'longpress')
      return this.input({ ref, long: action === 'longpress' }, signal);
    await this.current(
      args[0] === 'open' ? [...args, '--no-snapshot'] : args,
      signal,
    );
  }
  private client() {
    return (this.preview ??= new DevicePreview(this.root, this.session));
  }
  async frame(signal: AbortSignal) {
    return (await this.captureFrame(signal, this.client())).toString('base64');
  }
  async previewFrame(signal: AbortSignal) {
    // A screenshot must never occupy the worker receiving a manual gesture.
    const worker = (this.fallback ??= new DevicePreview(
      this.root,
      this.session,
    ));
    const data = await this.captureFrame(signal, worker, true);
    return data.buffer instanceof ArrayBuffer &&
      data.byteLength === data.buffer.byteLength
      ? data.buffer
      : Uint8Array.from(data).buffer;
  }
  private async captureFrame(
    signal: AbortSignal,
    preview: DevicePreview,
    local = false,
  ) {
    if (!this.active) throw Error('Connect your phone first.');
    // CoreDevice may finish writing after an interrupted capture. Removing
    // its private parent also invalidates the path for late writes.
    const dir = await fs.promises.mkdtemp(path.join(this.root, 'frame-'));
    const file = path.join(dir, 'screen.png');
    try {
      if (!(await preview.capture(file, signal))) {
        await this.current(['screenshot', file], signal);
      }
      signal.throwIfAborted();
      const bytes = await fs.promises.readFile(file, { signal });
      signal.throwIfAborted();
      // CoreDevice returns a PNG. Forward it without a synchronous full-size
      // decode, resize and JPEG re-encode on Electron's main thread.
      if (
        local &&
        bytes.length >= 33 &&
        bytes.length <= 4 * 1024 * 1024 &&
        bytes.readUInt32BE(0) === 0x89504e47 &&
        bytes.readUInt32BE(4) === 0x0d0a1a0a &&
        bytes.toString('ascii', 12, 16) === 'IHDR'
      ) {
        const width = bytes.readUInt32BE(16),
          height = bytes.readUInt32BE(20);
        if (width > 0 && height > 0 && width <= 4096 && height <= 4096) {
          this.geometry.frame({ width, height });
          return bytes;
        }
      }
      const image = nativeImage.createFromBuffer(bytes);
      if (image.isEmpty()) throw Error('No screen image available.');
      signal.throwIfAborted();
      const { width, height } = image.getSize();
      this.geometry.frame({ width, height });
      return (
        Math.max(width, height) > 1080
          ? image.resize(width > height ? { width: 1080 } : { height: 1080 })
          : image
      ).toJPEG(78);
    } finally {
      await fs.promises.rm(dir, { recursive: true, force: true });
    }
  }
  async tree(signal: AbortSignal) {
    const result = await this.readScreen('tree', signal);
    if (!result?.app)
      throw Error('Cannot confirm this screen. Continue on your phone.');
    return {
      app: result.app,
      viewport: result.viewport,
      controls: phoneControls(result.nodes),
    };
  }
  private viewport(signal: AbortSignal) {
    return this.geometry.viewport(
      async () => (await this.readScreen('viewport', signal))?.viewport,
      signal,
    );
  }
  private async readScreen(read: 'tree' | 'viewport', signal: AbortSignal) {
    try {
      return await this.client().dispatch(
        { read, target: this.inputTarget() },
        signal,
      );
    } catch (error) {
      signal.throwIfAborted();
      throw deviceCommandError(error, this.active?.platform === 'ios');
    }
  }
  private inputTarget() {
    const phone = this.active;
    if (!phone) throw Error('Connect your phone first.');
    return phone.platform === 'ios'
      ? { platform: 'ios' as const, kind: phone.kind, udid: phone.serial }
      : {
          platform: 'android' as const,
          kind: phone.kind,
          serial: phone.serial,
        };
  }
  get directTouch() {
    const frame = this.geometry.displayedSize;
    return !!(
      this.hub?.ready &&
      frame &&
      (this.active?.platform === 'android' || frame.height > frame.width)
    );
  }
  touch(phase: 'begin' | 'move' | 'end', x: number, y: number) {
    if (!this.hub || (phase !== 'end' && !this.directTouch))
      throw Error('Device display changed. Try the gesture again.');
    this.hub.touch(phase, x, y);
  }
  tap(x: number, y: number, signal: AbortSignal) {
    return this.pointer(x, y, signal);
  }
  swipe(x: number, y: number, endX: number, endY: number, signal: AbortSignal) {
    return this.pointer(x, y, signal, { x: endX, y: endY });
  }
  keyboard(input: PhoneKey, signal: AbortSignal) {
    return this.input(input, signal);
  }
  scroll(direction: 'up' | 'down', signal: AbortSignal) {
    if (
      this.hub?.ready ||
      this.androidInput?.viewport(this.geometry.displayedSize)
    ) {
      const offset = direction === 'down' ? 0.15 : -0.15;
      return this.swipe(0.5, 0.5 + offset, 0.5, 0.5 - offset, signal);
    }
    if (
      this.active?.platform === 'ios' &&
      this.active.kind === 'device' &&
      this.stream?.live
    ) {
      const wheel = this.geometry.wheelPath(direction);
      if (wheel) return this.input({ wheel }, signal);
    }
    return this.input({ direction }, signal);
  }
  private async pointer(
    x: number,
    y: number,
    signal: AbortSignal,
    end?: { x: number; y: number },
  ) {
    const phone = this.active;
    if (!phone) throw Error('Connect your phone first.');
    const frame = this.geometry.displayedSize;
    // The simulator helper uses unrotated coordinates. Keep the existing
    // orientation-aware input path for landscape sessions.
    if (this.directTouch) {
      const direct = this.hub?.send({ x, y }, end, signal);
      if (direct) return direct;
    }
    const viewport =
      this.androidInput?.viewport(frame) ?? (await this.viewport(signal));
    if (frame && frame !== this.geometry.displayedSize)
      throw Error('Display changed. Try the gesture again.');
    signal.throwIfAborted();
    const from = phonePoint(viewport, x, y, !!end);
    const to = end && phonePoint(viewport, end.x, end.y, true);
    if (to && to.x === from.x && to.y === from.y) return;
    // Fall back only before a write. Lost acknowledgements never replay input.
    return (
      this.androidInput?.send(from, to, signal) ??
      this.input({ from, to }, signal)
    );
  }
  private async input(action: ManualInput, signal: AbortSignal) {
    signal.throwIfAborted();
    const phone = this.active;
    if (!phone) throw Error('Connect your phone first.');
    const client = this.client();
    try {
      // Input may already have reached the phone if delivery fails. Never replay it.
      await client.dispatch(
        {
          ...action,
          target: this.inputTarget(),
        },
        signal,
      );
    } catch (error) {
      signal.throwIfAborted();
      if ('text' in action || 'key' in action)
        throw Error(
          'Could not type on the phone. Click an editable field and check that its keyboard is open.',
        );
      throw deviceCommandError(error, phone.platform === 'ios');
    }
  }
}
