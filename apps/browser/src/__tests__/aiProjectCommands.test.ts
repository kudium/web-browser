/** @jest-environment node */
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import {
  aiProjectCommands,
  projectPreviewURL,
} from '../main/aiProjectCommands';
it('discovers nested package commands as argv and invalidates approvals when scripts or lifecycle hooks change', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'project-registry-'));
  try {
    await fs.mkdir(path.join(root, 'apps/web'), { recursive: true });
    const file = path.join(root, 'apps/web/package.json');
    await fs.writeFile(
      file,
      JSON.stringify({
        packageManager: 'pnpm@10',
        scripts: { dev: 'vite', lint: 'eslint .', deploy: 'deploy-tool' },
      }),
    );
    const first = (await aiProjectCommands(root)).commands;
    expect(first.find((cmd) => cmd.name.includes('dev'))).toMatchObject({
      executable: 'pnpm',
      args: ['run', 'dev'],
      directory: 'apps/web',
      requiresApproval: false,
    });
    expect(first.find((cmd) => cmd.name.includes('deploy'))).toMatchObject({
      requiresApproval: true,
    });
    expect(first.some((cmd) => cmd.command === 'sudo true; rm -rf /')).toBe(
      false,
    );
    await fs.writeFile(
      file,
      JSON.stringify({
        packageManager: 'pnpm@10',
        scripts: {
          dev: 'vite',
          lint: 'eslint .',
          prelint: 'npm run deploy',
          deploy: 'deploy-tool',
        },
      }),
    );
    const next = (await aiProjectCommands(root)).commands;
    const oldLint = first.find((cmd) => cmd.args[1] === 'lint')!;
    const newLint = next.find((cmd) => cmd.args[1] === 'lint')!;
    expect(newLint.id).not.toBe(oldLint.id);
    expect(newLint.requiresApproval).toBe(true);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
it('never probes a remote preview URL, returns only a reachable loopback URL and rejects server errors', async () => {
  const original = global.fetch;
  try {
    global.fetch = jest.fn(async () => ({
      status: 200,
      body: { cancel: async () => {} },
    })) as any;
    expect(
      await projectPreviewURL('https://evil.test:4000/', () => {}),
    ).toBeUndefined();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(
      await projectPreviewURL(
        '\x1b[32mhttp://0.0.0.0:8088/path\x1b[0m',
        () => {},
      ),
    ).toBe('http://127.0.0.1:8088/path');
    global.fetch = jest.fn(async () => ({
      status: 500,
      body: { cancel: async () => {} },
    })) as any;
    expect(
      await projectPreviewURL('http://localhost:8088/', () => {}),
    ).toBeUndefined();
  } finally {
    global.fetch = original;
  }
});
