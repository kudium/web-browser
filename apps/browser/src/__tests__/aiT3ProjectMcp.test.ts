/** @jest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { t3ProjectMcp } from '../main/aiT3ProjectMcp';
let root: string;
beforeEach(() => {
  root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-t3-linked-')),
  );
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
const connection = {
  url: 'http://127.0.0.1:1234/mcp',
  headers: { Authorization: 'Bearer synthetic' },
};
test.each(['codex', 'claudeAgent', 'opencode'])(
  'private %s launcher preserves project configuration and forwarded arguments',
  (driver) => {
    const original = JSON.stringify({
      mcpServers: { existing: { command: 'original' } },
    });
    fs.writeFileSync(path.join(root, '.mcp.json'), original);
    const executable = path.join(root, "provider's fixture");
    fs.writeFileSync(
      executable,
      '#!/bin/sh\nprintf "%s\\n" "$@"\nprintf "%s" "$OPENCODE_CONFIG_CONTENT"\n',
      { mode: 0o700 },
    );
    const launcher = t3ProjectMcp(root, driver, connection, executable);
    try {
      expect(path.dirname(launcher.binary)).not.toContain(root);
      expect(fs.statSync(path.dirname(launcher.binary)).mode & 0o777).toBe(
        0o700,
      );
      expect(fs.statSync(launcher.binary).mode & 0o777).toBe(0o700);
      const output = execFileSync(
        launcher.binary,
        ['--fixture', "literal '; $(touch ESCAPED)"],
        { cwd: root, encoding: 'utf8' },
      );
      expect(output).toContain("literal '; $(touch ESCAPED)");
      expect(fs.existsSync(path.join(root, 'ESCAPED'))).toBe(false);
      expect(fs.readFileSync(path.join(root, '.mcp.json'), 'utf8')).toBe(
        original,
      );
      if (driver === 'claudeAgent') {
        const config = path.join(path.dirname(launcher.binary), 'mcp.json');
        expect(fs.statSync(config).mode & 0o777).toBe(0o600);
        expect(fs.readFileSync(config, 'utf8')).toContain('Bearer synthetic');
      } else expect(output).toContain('Bearer synthetic');
    } finally {
      launcher.dispose();
    }
    expect(fs.existsSync(launcher.binary)).toBe(false);
    expect(fs.readFileSync(path.join(root, '.mcp.json'), 'utf8')).toBe(
      original,
    );
  },
);
test('rejects missing or relative linked folders without creating configuration', () => {
  expect(() => t3ProjectMcp('relative', 'codex', connection, 'codex')).toThrow(
    'unavailable',
  );
  expect(() =>
    t3ProjectMcp(path.join(root, 'missing'), 'codex', connection, 'codex'),
  ).toThrow();
  expect(fs.readdirSync(root)).toEqual([]);
});
test('two chats using one linked folder have separate credentials and cleanup', () => {
  const a = t3ProjectMcp(root, 'claudeAgent', connection, 'claude');
  const b = t3ProjectMcp(
    root,
    'claudeAgent',
    { ...connection, headers: { Authorization: 'Bearer second' } },
    'claude',
  );
  try {
    a.dispose();
    expect(fs.existsSync(b.binary)).toBe(true);
    expect(
      fs.readFileSync(path.join(path.dirname(b.binary), 'mcp.json'), 'utf8'),
    ).toContain('Bearer second');
    expect(fs.readdirSync(root)).toEqual([]);
  } finally {
    a.dispose();
    b.dispose();
  }
});

(process.platform === 'darwin' ? test : test.skip)(
  'managed T3 launcher enforces the chat boundary on forwarded file arguments',
  () => {
    const chat = path.join(root, 'chat');
    fs.mkdirSync(chat);
    fs.writeFileSync(path.join(chat, 'own'), 'ok');
    fs.writeFileSync(path.join(root, 'other'), 'outside');
    const launcher = t3ProjectMcp(chat, 'opencode', connection, '/bin/cat', true);
    try {
      expect(execFileSync(launcher.binary, ['own'], { encoding: 'utf8' })).toBe('ok');
      expect(() => execFileSync(launcher.binary, ['../other'], { stdio: 'pipe' }))
        .toThrow(/not permitted|denied/i);
    } finally {
      launcher.dispose();
    }
    expect(fs.existsSync(launcher.binary)).toBe(false);
  },
);
