/**
 * Runs Electron checks without taking over the Mac. Windows are drawn but fully
 * transparent, ignore the real pointer, and never activate the app. Focus is
 * tracked here and emulated per page, so one page at a time has it, exactly as
 * with a real window, whatever the person using the Mac is doing.
 *
 * Launch a check with `runElectron`, or `node background-electron.cjs <script>`.
 * This file also preloads itself into Electron.
 * KUDIUM_SMOKE_FOREGROUND=1 uses real windows and real focus for debugging.
 */
const path = require('node:path');

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  /** Arguments that load this file first; put them before the script path. */
  exports.background = (env = process.env) =>
    env.KUDIUM_SMOKE_FOREGROUND ? [] : ['-r', __filename];
  exports.runElectron = (script, args = [], options = {}) => {
    const { executable, ...spawnOptions } = options;
    const env = { ...process.env, ...options.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const background = env.KUDIUM_SMOKE_FOREGROUND ? [] : ['-r', __filename];
    return spawnSync(
      executable || require('electron'),
      [...background, path.resolve(__dirname, script), ...args],
      {
        cwd: path.resolve(__dirname, '../..'),
        stdio: 'inherit',
        // Electron stays open when a script fails to load.
        timeout: 300000,
        killSignal: 'SIGKILL',
        ...spawnOptions,
        env,
      },
    );
  };
  if (require.main === module) {
    const result = exports.runElectron(process.argv[2], process.argv.slice(3));
    if (result.error) throw result.error;
    process.exit(result.status ?? 1);
  }
} else {
  const Module = require('node:module');
  const electron = require('electron');
  const { app } = electron;
  app.setActivationPolicy?.('accessory');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.focus = () => {};
  app.show = () => {};

  let focusedWindow = null;
  let focusedContents = null;
  const connections = new WeakMap();
  const emulate = (contents, enabled) => {
    if (contents.isDestroyed()) return;
    try {
      connections.get(contents).open();
      contents.debugger
        .sendCommand('Emulation.setFocusEmulationEnabled', { enabled })
        .catch(() => {});
      // A shown window can leave its page with native focus as well.
      if (!enabled) BackgroundWindow.fromWebContents(contents)?.blurWebView?.();
    } catch (error) {
      console.error('Background focus is unavailable for this page', error);
    }
  };
  const focusContents = (contents) => {
    if (focusedContents === contents) return;
    const previous = focusedContents;
    focusedContents = contents;
    if (previous && !previous.isDestroyed()) {
      emulate(previous, false);
      previous.emit('blur');
    }
    if (contents) {
      emulate(contents, true);
      contents.emit('focus');
    }
  };
  const focusWindow = (window) => {
    if (focusedWindow === window) return;
    const previous = focusedWindow;
    focusedWindow = window;
    if (previous && !previous.isDestroyed()) previous.emit('blur');
    if (window) {
      focusContents(window.webContents);
      window.emit('focus');
    } else focusContents(null);
  };

  app.on('web-contents-created', (_event, contents) => {
    const session = contents.debugger;
    const native = {
      attach: session.attach.bind(session),
      detach: session.detach.bind(session),
      isAttached: session.isAttached.bind(session),
    };
    // Focus emulation shares the page's only debugger connection, while the
    // code under test keeps seeing just the connections it made itself.
    let attached = false;
    const open = (version = '1.3') => {
      if (!native.isAttached()) native.attach(version);
    };
    connections.set(contents, { open });
    session.attach = (version) => {
      if (attached)
        throw new Error('Debugger is already attached to the target');
      open(version);
      attached = true;
    };
    session.detach = () => {
      attached = false;
      if (native.isAttached()) native.detach();
      if (focusedContents === contents) emulate(contents, true);
    };
    session.isAttached = () => attached && native.isAttached();
    contents.focus = () => {
      const owner = electron.BrowserWindow.fromWebContents(contents);
      if (owner && owner !== focusedWindow) focusWindow(owner);
      focusContents(contents);
    };
    contents.isFocused = () => focusedContents === contents;
    contents.once('destroyed', () => {
      if (focusedContents === contents) focusedContents = null;
    });
  });

  class BackgroundWindow extends electron.BrowserWindow {
    // Electron finds browser windows by this name (fromId, getAllWindows).
    static name = 'BrowserWindow';

    constructor(options = {}) {
      super({
        ...options,
        show: false,
        opacity: 0,
        hiddenInMissionControl: true,
      });
      this.setIgnoreMouseEvents(true);
      this.once('closed', () => {
        if (focusedWindow === this) focusedWindow = null;
      });
      if (options.show !== false) this.show();
    }

    show() {
      super.showInactive();
      focusWindow(this);
    }

    focus() {
      if (this.isVisible()) focusWindow(this);
    }

    blur() {
      if (focusedWindow === this) focusWindow(null);
    }

    hide() {
      super.hide();
      this.blur();
    }

    isFocused() {
      return focusedWindow === this;
    }

    setOpacity() {}

    moveTop() {}

    static getFocusedWindow() {
      return focusedWindow;
    }
  }
  const replaced = Object.create(electron, {
    BrowserWindow: { value: BackgroundWindow, enumerable: true },
  });
  const load = Module._load;
  Module._load = function loadInBackground(request, ...rest) {
    return request === 'electron' || request === 'electron/main'
      ? replaced
      : load.call(this, request, ...rest);
  };
}
