import fs from 'node:fs';
import { nativeProviderSandbox } from './aiNativeSandbox';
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
  managed = false,
  azureUrl?: string,
) {
  if (!path.isAbsolute(root) || !fs.statSync(root).isDirectory())
    throw new Error(
      'The linked project folder is unavailable. Link its new location.',
    );
  const resolved = fs.realpathSync(root);
  if (managed && root !== resolved)
    throw new Error('Managed workspace changed.');
  root = resolved;
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudium-t3-provider-'),
  );
  fs.chmodSync(directory, 0o700);
  try {
    let prefix = '',
      args: string[] = [];
    if (driver === 'codex') {
      args = [
        ...(managed
          ? [
              '-c',
              'sandbox_mode="read-only"',
              '-c',
              'features.shell_tool=false',
            ]
          : ['-c', `projects.${JSON.stringify(root)}.trust_level="trusted"`]),
        '-c',
        `mcp_servers.kudium-chat.url=${JSON.stringify(connection.url)}`,
        '-c',
        `mcp_servers.kudium-chat.http_headers={${Object.entries(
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
          mcpServers: { 'kudium-chat': { type: 'http', ...connection } },
        }),
        { mode: 0o600, flag: 'wx' },
      );
      args = [
        ...(managed ? ['--strict-mcp-config', '--tools', ''] : []),
        '--mcp-config',
        config,
        '--allowedTools',
        'mcp__kudium-chat__*',
      ];
    } else if (driver === 'opencode') {
      // Inline overrides merge with the provider's normal global/project configuration.
      prefix = `export OPENCODE_CONFIG_CONTENT=${quote(JSON.stringify({ mcp: { 'kudium-chat': { type: 'remote', ...connection, enabled: true, oauth: false } }, permission: { '*': 'deny', 'kudium-chat_*': 'allow' } }))}\n`;
    } else
      throw new Error(
        'Choose Codex, Claude or local OpenCode for linked-project browser tools.',
      );
    if (managed) {
      const runtime = fs.mkdtempSync(path.join(directory, 'runtime-'));
      const sandbox = nativeProviderSandbox({
        driver,
        skipAccount: !!azureUrl,
        command: executable,
        chat: root,
        runtime,
        loopback: [connection.url, ...(azureUrl ? [azureUrl] : [])],
        config:
          driver === 'claudeAgent'
            ? path.join(directory, 'mcp.json')
            : undefined,
      });
      if (azureUrl && driver === 'codex') {
        fs.writeFileSync(
          path.join(runtime, '.codex', 'config.toml'),
          [
            'model_provider="kudium_azure"',
            '[model_providers.kudium_azure]',
            'name="Azure"',
            'wire_api="responses"',
            'base_url=' + JSON.stringify(azureUrl),
          ].join('\n'),
          { mode: 0o600, flag: 'wx' },
        );
      }
      if (driver === 'opencode')
        prefix = 'export OPENCODE_DISABLE_PROJECT_CONFIG=true OPENCODE_DISABLE_EXTERNAL_PLUGINS=true\n'+prefix;
      // Do not expose MCP configuration in env's command line.
      const inner = path.join(directory, 'launch');
      fs.writeFileSync(
        inner,
        `#!/bin/sh\ncd ${quote(root)} || exit 1\n${prefix}exec ${quote(sandbox.command)} ${[...sandbox.args, ...args].map(quote).join(' ')} "$@"\n`,
        { mode: 0o700, flag: 'wx' },
      );
      executable = '/usr/bin/env';
      args = [
        '-i',
        ...Object.entries(sandbox.env).map(
          ([name, value]) => name + '=' + value,
        ),
        inner,
      ];
      prefix = '';
    }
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
