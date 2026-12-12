import fs from 'fs/promises';
import { constants } from 'fs';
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
  const root = await fs.realpath(folder);
  const manifests = new Map<string, { scripts?: Record<string, unknown> }>();
  const commands: AIProjectCommand[] = [];
  for (const candidate of discovery.candidates) {
    if (path.basename(candidate.source) !== 'package.json') continue;
    const directory = path.dirname(candidate.source);
    const match =
      /(?:^| && )(npm|pnpm|yarn|bun) run ([A-Za-z0-9_][A-Za-z0-9_.:@/-]*)$/.exec(
        candidate.command,
      );
    if (!match) continue;
    let manifest = manifests.get(candidate.source);
    if (!manifest) {
      const filename = path.join(root, candidate.source);
      if ((await fs.realpath(filename)) !== filename)
        throw new Error(
          'Project command manifest changed to a symbolic link. Discover again after fixing the project path.',
        );
      const handle = await fs.open(
        filename,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size > 1024 * 1024)
          throw new Error(
            'Project command manifest must be a regular file up to 1 MiB.',
          );
        const buffer = Buffer.alloc(1024 * 1024 + 1);
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
        const current = await handle.stat();
        const target = await fs.stat(filename);
        if (
          bytesRead !== stat.size ||
          bytesRead > 1024 * 1024 ||
          current.size !== stat.size ||
          current.mtimeMs !== stat.mtimeMs ||
          (await fs.realpath(filename)) !== filename ||
          target.dev !== stat.dev ||
          target.ino !== stat.ino ||
          target.size !== stat.size ||
          target.mtimeMs !== stat.mtimeMs
        )
          throw new Error(
            'Project command manifest changed while reading. Discover again.',
          );
        manifest = JSON.parse(buffer.subarray(0, bytesRead).toString('utf8'));
        manifests.set(candidate.source, manifest!);
      } finally {
        await handle.close();
      }
    }
    check();
    const scripts = manifest?.scripts || {};
    const script = scripts[match[2]];
    if (typeof script !== 'string') continue;
    // An allowlisted script can itself run arbitrary code. Bind its ID to its current contents.
    const scriptContents = [
      scripts[`pre${match[2]}`],
      script,
      scripts[`post${match[2]}`],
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
