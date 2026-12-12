/** @jest-environment node */
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import * as discovery from '../main/projectScriptDiscovery';
import {
  aiProjectCommands,
  projectPreviewURL,
} from '../main/aiProjectCommands';
it('rejects a package manifest swapped to an outside symlink after discovery', async () => {
  const parent = await fs.mkdtemp(
    path.join(os.tmpdir(), 'project-manifest-race-'),
  );
  const root = path.join(parent, 'project');
  await fs.mkdir(root);
  const manifest = path.join(root, 'package.json');
  const outside = path.join(parent, 'outside.json');
  await fs.writeFile(
    manifest,
    JSON.stringify({ scripts: { lint: 'eslint .' } }),
  );
  await fs.writeFile(
    outside,
    JSON.stringify({ scripts: { lint: 'outside-secret-command' } }),
  );
  const original = discovery.discoverProjectScripts;
  const spy = jest
    .spyOn(discovery, 'discoverProjectScripts')
    .mockImplementation(async (folder, check) => {
      const result = await original(folder, check);
      await fs.unlink(manifest);
      await fs.symlink(outside, manifest);
      return result;
    });
  try {
    await expect(aiProjectCommands(root)).rejects.toThrow('symbolic link');
  } finally {
    spy.mockRestore();
    await fs.rm(parent, { recursive: true, force: true });
  }
});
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
