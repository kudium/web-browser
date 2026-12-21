import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// sandbox-exec applies Seatbelt before exec. Only constant SBPL is compiled.
// Provider paths, workspace names and ports are parameters, never profile text.
const launcher = '/usr/bin/sandbox-exec';
const baseProfile = `(version 1)
(deny default)
(import "system.sb")
(system-network)
(allow network-outbound (literal "/private/var/run/mDNSResponder"))
(allow sysctl-read)
(allow process-exec file-map-executable (literal (param "BINARY")))
(allow file-read* (literal (param "BINARY")) (literal "/")
  (literal "/private/etc/hosts") (literal "/private/etc/resolv.conf")
  (literal "/private/var/run/resolv.conf")
  (literal "/private/etc/ssl/openssl.cnf") (literal "/private/etc/ssl/cert.pem"))
(allow file-read* file-write* (subpath (param "CHAT")) (subpath (param "RUNTIME")))
(allow network-outbound (remote tcp "*:443"))
`;

function resolveProvider(command: string) {
  const dirs = [
    ...(process.env.PATH || '').split(path.delimiter),
    path.join(os.homedir(), '.opencode/bin'),
    path.join(os.homedir(), '.local/bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ];
  const choices = path.isAbsolute(command)
    ? [command]
    : dirs
        .filter(
          (dir) => path.isAbsolute(dir) && path.basename(command) === command,
        )
        .map((dir) => path.join(dir, command));
  for (const choice of choices) {
    try {
      let binary = fs.realpathSync(choice);
      // Launch the native CLI directly instead of granting Node the entire npm tree.
      if (binary.endsWith('/@openai/codex/bin/codex.js')) {
        const arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
        const target = arch + '-apple-darwin';
        const bin = path.dirname(binary);
        const pkg = 'codex-darwin-' + process.arch;
        const native = [
          path.join(bin, 'codex-' + target),
          ...[
            path.join(bin, '..'),
            path.join(bin, '../node_modules/@openai', pkg),
            path.join(bin, '../..', pkg),
          ].map((dir) => path.join(dir, 'vendor', target, 'codex/codex')),
        ].find((file) => fs.existsSync(file));
        if (!native) continue;
        binary = fs.realpathSync(native);
      }
      fs.accessSync(binary, fs.constants.X_OK);
      if (fs.statSync(binary).isFile()) return binary;
    } catch {
      /* Try the next installed location. */
    }
  }
  throw new Error(
    'Choose an installed native provider executable for Kudium Workspace.',
  );
}

// A custom installation must be on the application's own search path.
// Never infer trust from a project setting or a provider's filename alone.
function trustedInstall(dir: string, home: string, binary: string) {
  const safe = (location: string) => {
    const base = [home, '/opt', '/usr/local'].find((root) =>
      location.startsWith(root + path.sep),
    );
    if (!base || location.split(path.sep).includes('Kudium Workspace'))
      return false;
    for (
      let current = location;
      current !== base;
      current = path.dirname(current)
    ) {
      const stat = fs.lstatSync(current);
      if (
        stat.isSymbolicLink() ||
        (stat.uid !== 0 && stat.uid !== process.getuid?.()) ||
        stat.mode & 0o022
      )
        return false;
    }
    return true;
  };
  try {
    return (
      path.isAbsolute(dir) &&
      path.resolve(dir) === dir &&
      safe(dir) &&
      safe(binary)
    );
  } catch {
    return false;
  }
}

export function nativeProviderAvailable(command: string) {
  if (process.platform !== 'darwin' || !fs.existsSync(launcher)) return false;
  try {
    const fd = fs.openSync(resolveProvider(command), 'r');
    try {
      const magic = Buffer.alloc(4);
      return (
        fs.readSync(fd, magic, 0, 4, 0) === 4 &&
        [
          'cffaedfe',
          'feedfacf',
          'cafebabe',
          'cafebabf',
          'bebafeca',
          'bfbafeca',
        ].includes(magic.toString('hex'))
      );
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

function accountLocation(name: string) {
  const home = os.homedir();
  if (name === 'opencode')
    return [
      path.join(
        process.env.XDG_DATA_HOME || path.join(home, '.local/share'),
        'opencode/auth.json',
      ),
      'data/opencode/auth.json',
    ];
  if (name === 'codex')
    return [
      path.join(
        process.env.CODEX_HOME || path.join(home, '.codex'),
        'auth.json',
      ),
      '.codex/auth.json',
    ];
  return [
    path.join(
      process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'),
      '.credentials.json',
    ),
    '.claude/.credentials.json',
  ];
}

// Invalidate warm sessions and model lists when the provider signs in or out.
// Only compare filesystem metadata. Account contents stay with the provider.
export function openCodeAccountRevision() {
  const [file] = accountLocation('opencode');
  try {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    return stat ? [file, stat.dev, stat.ino, stat.ctimeMs].join(':') : '';
  } catch {
    return '';
  }
}

// Only the installed provider can use its native account store. Never accept
// a login path from a chat, project, model configuration or T3 launch arguments.
function providerAccount(driver: string, binary: string, runtime: string) {
  const home = os.homedir();
  const name = driver === 'claudeAgent' ? 'claude' : driver;
  if (!['opencode', 'codex', 'claude'].includes(name)) return;
  const candidates = [
    ...(process.env.PATH || '')
      .split(path.delimiter)
      .filter(
        (dir) =>
          fs.existsSync(path.join(dir, name)) &&
          trustedInstall(dir, home, binary),
      )
      .map((dir) => path.join(dir, name)),
    path.join(home, '.local/bin', name),
    '/opt/homebrew/bin/' + name,
    '/usr/local/bin/' + name,
  ];
  if (name === 'opencode')
    candidates.push(path.join(home, '.opencode/bin/opencode'));
  if (
    !candidates.some((command) => {
      try {
        return resolveProvider(command) === binary;
      } catch {
        return false;
      }
    })
  )
    return;
  const [source, relative] = accountLocation(name);
  if (!path.isAbsolute(source)) return;
  const info = fs.lstatSync(source, { throwIfNoEntry: false });
  if (
    !info?.isFile() ||
    info.nlink !== 1 ||
    info.uid !== process.getuid?.() ||
    (info.mode & 0o022) !== 0
  )
    return;
  const account = fs.realpathSync(source);
  if (account !== source) return;
  const target = path.join(runtime, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  fs.symlinkSync(account, target);
  return account;
}

export function nativeProviderSandbox(options: {
  command: string;
  chat: string;
  runtime: string;
  loopback: string[];
  server?: boolean;
  driver?: string;
  skipAccount?: boolean;
  config?: string;
}) {
  if (process.platform !== 'darwin' || !fs.existsSync(launcher))
    throw new Error(
      'The macOS provider sandbox is unavailable. Managed AI cannot start.',
    );
  const binary = resolveProvider(options.command);
  const chat = fs.realpathSync(options.chat);
  const runtime = fs.realpathSync(options.runtime);
  if (
    chat !== options.chat ||
    !fs.statSync(chat).isDirectory() ||
    chat === '/' ||
    runtime === '/' ||
    !fs.statSync(runtime).isDirectory()
  )
    throw new Error('Invalid sandbox working directory.');
  const args = [
    '-D',
    'BINARY=' + binary,
    '-D',
    'CHAT=' + chat,
    '-D',
    'RUNTIME=' + runtime,
  ];
  let profile = baseProfile;
  // SQLite stats each parent when resolving its database filename. Only
  // permit metadata on the exact ancestors of the disposable runtime.
  if (options.driver === 'codex') {
    for (let dir = path.dirname(runtime); dir !== '/'; dir = path.dirname(dir)) {
      const name = 'PARENT' + args.length;
      args.push('-D', name + '=' + dir);
      profile += '(allow file-read-metadata (literal (param "' + name + '")))\n';
    }
  }
  const account =
    !options.skipAccount && options.driver && providerAccount(options.driver, binary, runtime);
  if (account) {
    args.push('-D', 'ACCOUNT=' + account);
    // Permit in-place refresh only. No creation, removal or directory write grant.
    profile +=
      '(allow file-read* file-write-data (literal (param "ACCOUNT")))\n';
  }
  if (options.config) {
    args.push('-D', 'CONFIG=' + fs.realpathSync(options.config));
    profile += '(allow file-read* (literal (param "CONFIG")))\n';
  }
  if (options.server)
    profile +=
      '(allow network-bind network-inbound (local tcp "localhost:*"))\n';
  const ports = new Set<string>();
  for (const address of options.loopback) {
    const url = new URL(address);
    if (
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      ['http:', 'https:'].includes(url.protocol)
    )
      ports.add(url.port || (url.protocol === 'https:' ? '443' : '80'));
  }
  for (const port of ports) {
    const name = 'LOCAL' + args.length;
    args.push('-D', name + '=localhost:' + port);
    profile += '(allow network-outbound (remote tcp (param "' + name + '")))\n';
  }
  args.push('-p', profile, binary);
  // Codex keeps its SQLite state in its home, separate from temporary files.
  const temp = path.join(runtime, 'tmp');
  fs.mkdirSync(temp, { recursive: true, mode: 0o700 });
  if (options.driver === 'codex')
    fs.mkdirSync(path.join(runtime, '.codex'), {
      recursive: true,
      mode: 0o700,
    });
  const env = {
    HOME: runtime,
    TMPDIR: temp,
    PATH: '/usr/bin:/bin',
    LANG: 'en_US.UTF-8',
    XDG_CONFIG_HOME: path.join(runtime, 'config'),
    XDG_DATA_HOME: path.join(runtime, 'data'),
    XDG_STATE_HOME: path.join(runtime, 'state'),
    XDG_CACHE_HOME: path.join(runtime, 'cache'),
  };
  return { command: launcher, args, env };
}
