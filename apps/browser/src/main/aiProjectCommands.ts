import fs from 'fs/promises';
import path from 'path';
import { createHash } from 'crypto';
import { discoverProjectScripts } from './projectScriptDiscovery';

export interface AIProjectCommand {
  id: string;
  name: string;
  command: string;
  executable: string;
  args: string[];
  directory: string;
  requiresApproval: boolean;
  source: string;
}

/** A registry of exact argv, never a shell parser. Discovery does not execute anything. */
export async function aiProjectCommands(folder: string, check = () => {}) {
  const discovery = await discoverProjectScripts(folder, check);
  const commands: AIProjectCommand[] = [];
  for (const candidate of discovery.candidates) {
    if (path.basename(candidate.source) !== 'package.json') continue;
    const directory = path.dirname(candidate.source);
    const match =
      /(?:^| && )(npm|pnpm|yarn|bun) run ([A-Za-z0-9_][A-Za-z0-9_.:@/-]*)$/.exec(
        candidate.command,
      );
    if (!match) continue;
    const manifest = JSON.parse(
      await fs.readFile(path.join(folder, candidate.source), 'utf8'),
    );
    check();
    const script = manifest.scripts?.[match[2]];
    if (typeof script !== 'string') continue;
    // An allowlisted script can itself run arbitrary code. Bind its ID to its current contents.
    const scriptContents = [
      manifest.scripts[`pre${match[2]}`],
      script,
      manifest.scripts[`post${match[2]}`],
    ]
      .filter((value) => typeof value === 'string')
      .join('\n');
    const id = createHash('sha256')
      .update(`${candidate.id}\0${scriptContents}`)
      .digest('hex');
    const ordinary =
      /^(?:dev|start|serve|build|lint|test|check|typecheck)(?::[a-z0-9_-]+)*$/i.test(
        match[2],
      );
    const sensitive =
      /(?:\b(?:sudo|deploy|publish|migrat\w*|install|upgrade|remove|delete|reset|push|prune|clean|rm|curl|wget)\b|\brm\s+-|\bgit\s+(?:push|reset|clean)|\b(?:db|database)[:\s])/i.test(
        `${match[2]} ${scriptContents}`,
      );
    commands.push({
      ...candidate,
      id,
      executable: match[1],
      args: ['run', match[2]],
      directory,
      requiresApproval: !ordinary || sensitive,
    });
  }
  for (const args of [
    ['status', '--short'],
    ['diff', '--no-ext-diff', '--no-textconv'],
  ]) {
    const command = `git ${args.join(' ')}`;
    commands.push({
      id: createHash('sha256').update(command).digest('hex'),
      name: command,
      command,
      executable: 'git',
      args,
      directory: '.',
      requiresApproval: false,
      source: 'git',
    });
  }
  return { commands, warnings: discovery.warnings };
}

export async function projectPreviewURL(output: string, check: () => void) {
  const clean = output.replace(/\x1b\[[0-9;]*m/g, '');
  const urls = [
    ...clean.matchAll(
      /https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0):([0-9]{1,5})(?:\/[^\s<>"']*)?/g,
    ),
  ].reverse();
  for (const match of urls.slice(0, 5)) {
    const port = Number(match[1]);
    if (port < 1 || port > 65535) continue;
    const url = new URL(match[0]);
    url.hostname = '127.0.0.1';
    try {
      check();
      const response = await fetch(url, {
        signal: AbortSignal.timeout(1500),
        redirect: 'manual',
      });
      await response.body?.cancel();
      check();
      if (response.status < 500) return url.href;
    } catch {
      check();
    }
  }
  return undefined;
}
