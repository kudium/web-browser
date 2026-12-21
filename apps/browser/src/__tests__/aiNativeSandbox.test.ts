/** @jest-environment node */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import {
  nativeProviderSandbox,
  nativeProviderAvailable,
  openCodeAccountRevision,
} from '../main/aiNativeSandbox';

const nativeTest = process.platform === 'darwin' ? test : test.skip;
nativeTest(
  'macOS confines provider reads and writes to chat and runtime',
  () => {
    const base = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'provider-')),
    );
    try {
      const chat = path.join(base, 'chat "one"'),
        runtime = path.join(base, 'runtime'),
        outside = path.join(base, 'sibling');
      fs.mkdirSync(chat);
      fs.mkdirSync(runtime);
      fs.writeFileSync(outside, 'private');
      const own = path.join(chat, 'file'),
        link = path.join(chat, 'link');
      fs.writeFileSync(own, 'ok');
      fs.symlinkSync(outside, link);
      function run(command: string, ...args: string[]) {
        const spec = nativeProviderSandbox({
          command,
          chat,
          runtime,
          loopback: [],
        });
        return spawnSync(spec.command, [...spec.args, ...args], {
          cwd: chat,
          env: spec.env,
          encoding: 'utf8',
        });
      }
      expect(run('/bin/cat', own).stdout).toBe('ok');
      for (const file of [outside, link]) {
        expect(run('/bin/cat', file).stderr).toMatch(/not permitted|denied/i);
        expect(run('/bin/cp', own, file).status).not.toBe(0);
      }
      expect(fs.readFileSync(outside, 'utf8')).toBe('private');
      for (const dir of [chat, runtime])
        expect(run('/usr/bin/touch', path.join(dir, 'created')).status).toBe(0);
      expect(run('/usr/bin/touch', path.join(base, 'blocked')).status).not.toBe(
        0,
      );
      expect(fs.existsSync(path.join(base, 'blocked'))).toBe(false);
      const alias = path.join(base, 'alias');
      fs.symlinkSync(chat, alias);
      expect(() =>
        nativeProviderSandbox({
          command: '/bin/cat',
          chat: alias,
          runtime,
          loopback: [],
        }),
      ).toThrow(/directory/);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  },
);

nativeTest.each([
  ['codex', 'CODEX_HOME', 'auth.json', '.codex/auth.json'],
  [
    'claudeAgent',
    'CLAUDE_CONFIG_DIR',
    '.credentials.json',
    '.claude/.credentials.json',
  ],
  [
    'opencode',
    'XDG_DATA_HOME',
    'opencode/auth.json',
    'data/opencode/auth.json',
  ],
])(
  'the installed %s provider can refresh only its existing fixture in place',
  (driver, variable, relative, target) => {
    const base = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'provider-fixture-')),
    );
    const previous = process.env[variable];
    const home = jest.spyOn(os, 'homedir').mockReturnValue(base);
    try {
      const account = path.join(base, 'settings', relative);
      process.env[variable] = path.join(base, 'settings');
      const chat = path.join(base, 'chat');
      const binary = path.join(
        base,
        '.local/bin',
        driver === 'claudeAgent' ? 'claude' : driver,
      );
      fs.mkdirSync(path.dirname(binary), { recursive: true });
      fs.mkdirSync(path.dirname(account), { recursive: true });
      fs.mkdirSync(chat);
      fs.writeFileSync(account, 'synthetic', { mode: 0o600 });
      const other = path.join(path.dirname(account), 'unrelated');
      fs.writeFileSync(other, 'other');
      function launch(command: string) {
        const runtime = fs.mkdtempSync(path.join(base, 'runtime-'));
        const spec = nativeProviderSandbox({
          driver,
          command,
          chat,
          runtime,
          loopback: [],
        });
        return {
          file: path.join(runtime, target),
          run: (...args: string[]) =>
            spawnSync(spec.command, [...spec.args, ...args], {
              env: spec.env,
              cwd: chat,
              encoding: 'utf8',
            }),
        };
      }
      fs.symlinkSync('/bin/cat', binary);
      const reader = launch(binary);
      expect(reader.run(reader.file)).toMatchObject({
        stdout: 'synthetic',
        stderr: '',
        status: 0,
      });
      expect(reader.run(other).status).not.toBe(0);
      expect(launch('/usr/bin/head').run(account).status).not.toBe(0);
      fs.unlinkSync(binary);
      fs.symlinkSync('/bin/dd', binary);
      const writer = launch(binary);
      fs.writeFileSync(path.join(chat, 'new'), 'changed');
      const inode = fs.statSync(account).ino;
      const write = (file: string) => writer.run('if=new', 'of=' + file);
      expect(write(writer.file).status).toBe(0);
      expect(fs.statSync(account).ino).toBe(inode);
      expect(fs.readFileSync(account, 'utf8')).toBe('changed');
      expect(write(other).status).not.toBe(0);
      expect(fs.readFileSync(other, 'utf8')).toBe('other');
      const sibling = path.join(path.dirname(account), 'new-file');
      expect(write(sibling).status).not.toBe(0);
      expect(fs.existsSync(sibling)).toBe(false);
      fs.unlinkSync(binary);
      fs.symlinkSync('/bin/rm', binary);
      expect(launch(binary).run(account).status).not.toBe(0);
      expect(fs.readFileSync(account, 'utf8')).toBe('changed');
      fs.unlinkSync(account);
      fs.symlinkSync(other, account);
      expect(fs.existsSync(launch(binary).file)).toBe(false);
    } finally {
      home.mockRestore();
      if (previous === undefined) delete process.env[variable];
      else process.env[variable] = previous;
      fs.rmSync(base, { recursive: true, force: true });
    }
  },
);

nativeTest(
  'custom provider must be on trusted PATH, and account changes invalidate warm state',
  () => {
    const base = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'provider-path-')),
    );
    const previous = { path: process.env.PATH, xdg: process.env.XDG_DATA_HOME };
    const home = jest.spyOn(os, 'homedir').mockReturnValue(base);
    try {
      const dir = path.join(base, 'tools');
      const binary = path.join(dir, 'opencode');
      fs.mkdirSync(dir, { mode: 0o700 });
      fs.copyFileSync('/usr/bin/true', binary);
      fs.chmodSync(binary, 0o700);
      process.env.XDG_DATA_HOME = base;
      const account = path.join(base, 'opencode', 'auth.json');
      fs.mkdirSync(path.dirname(account));
      const before = openCodeAccountRevision();
      fs.writeFileSync(account, 'synthetic', { mode: 0o600 });
      expect(openCodeAccountRevision()).not.toBe(before);
      function granted() {
        const runtime = fs.mkdtempSync(path.join(base, 'run-'));
        return nativeProviderSandbox({
          driver: 'opencode',
          command: binary,
          runtime,
          chat: runtime,
          loopback: [],
        }).args.some((arg) => arg.startsWith('ACCOUNT='));
      }
      expect(granted()).toBe(false);
      process.env.PATH = dir;
      expect(nativeProviderAvailable('opencode')).toBe(true);
      expect(granted()).toBe(true);
      fs.chmodSync(dir, 0o777);
      expect(granted()).toBe(false);
      fs.unlinkSync(account);
      expect(openCodeAccountRevision()).toBe(before);
    } finally {
      home.mockRestore();
      process.env.PATH = previous.path;
      if (previous.xdg === undefined) delete process.env.XDG_DATA_HOME;
      else process.env.XDG_DATA_HOME = previous.xdg;
      fs.rmSync(base, { force: true, recursive: true });
    }
  },
);

nativeTest('Codex can create its state database inside the disposable home', () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-db-')));
  try {
    const runtime = fs.mkdtempSync(path.join(base, 'runtime-'));
    const chat = fs.mkdtempSync(path.join(base, 'chat-'));
    const spec = nativeProviderSandbox({
      driver: 'codex',
      command: '/usr/bin/sqlite3',
      chat, runtime, loopback: [],
    });
    const run = (db: string) => spawnSync(spec.command, [
      ...spec.args, db, 'create table example(id integer);',
    ], { cwd: chat, env: spec.env, encoding: 'utf8' });
    expect(spec.env.TMPDIR).not.toBe(spec.env.HOME);
    expect(run(path.join(runtime, '.codex', 'state.sqlite')).status).toBe(0);
    const outside = path.join(base, 'outside.sqlite');
    expect(run(outside).status).not.toBe(0);
    expect(fs.existsSync(outside)).toBe(false);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
