import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

type Connection = { url: string; headers: Record<string, string> };
const quote = (value: string) => "'" + value.replace(/'/g, "'\\''") + "'";

/** Per-run provider launcher. Nothing is written into the linked project or auth home. */
export function t3ProjectMcp(
  root: string,
  driver: string,
  connection: Connection,
  executable: string,
) {
  if (!path.isAbsolute(root) || !fs.statSync(root).isDirectory())
    throw new Error(
      'The linked project folder is unavailable. Link its new location.',
    );
  root = fs.realpathSync(root);
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudium-t3-provider-'),
  );
  fs.chmodSync(directory, 0o700);
  try {
    let prefix = '',
      args: string[] = [];
    if (driver === 'codex') {
      args = [
        '-c',
        `projects.${JSON.stringify(root)}.trust_level="trusted"`,
        '-c',
        `mcp_servers.kudium-browser.url=${JSON.stringify(connection.url)}`,
        '-c',
        `mcp_servers.kudium-browser.http_headers={${Object.entries(
          connection.headers,
        )
          .map(
            ([key, value]) => `${JSON.stringify(key)}=${JSON.stringify(value)}`,
          )
          .join(',')}}`,
      ];
    } else if (driver === 'claudeAgent') {
      const config = path.join(directory, 'mcp.json');
      fs.writeFileSync(
        config,
        JSON.stringify({
          mcpServers: { 'kudium-browser': { type: 'http', ...connection } },
        }),
        { mode: 0o600, flag: 'wx' },
      );
      args = [
        '--mcp-config',
        config,
        '--allowedTools',
        'mcp__kudium-browser__*',
      ];
    } else if (driver === 'opencode') {
      // Inline overrides merge with the provider's normal global/project configuration.
      prefix = `export OPENCODE_CONFIG_CONTENT=${quote(JSON.stringify({ mcp: { 'kudium-browser': { type: 'remote', ...connection, enabled: true, oauth: false } }, permission: { '*': 'deny', 'kudium-browser_*': 'allow' } }))}\n`;
    } else
      throw new Error(
        'Choose Codex, Claude or local OpenCode for linked-project browser tools.',
      );
    const binary = path.join(directory, 'provider');
    fs.writeFileSync(
      binary,
      `#!/bin/sh\n${prefix}exec ${quote(executable)} ${args.map(quote).join(' ')} "$@"\n`,
      { mode: 0o700, flag: 'wx' },
    );
    return {
      binary,
      dispose: () => fs.rmSync(directory, { recursive: true, force: true }),
    };
  } catch (error) {
    fs.rmSync(directory, { recursive: true, force: true });
    throw error;
  }
}
