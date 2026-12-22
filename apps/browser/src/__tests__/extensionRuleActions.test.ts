/** @jest-environment node */
import { mkdtemp, rm, writeFile, symlink, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Extension } from 'electron';
import { staticRuleAction } from '../main/extensionRuleActions';

it('indexes only declared package files and isolates identical ruleset IDs across versions', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'kudium-rule-test-'));
  const version = async (name: string, action: unknown) => {
    const directory = path.join(root, name);
    await mkdir(directory);
    await writeFile(
      path.join(directory, 'rules.data'),
      JSON.stringify([{ id: 7, action }]),
    );
    const rule_resources = [
      { id: 'main', path: 'rules.data' },
      { id: 'escape', path: '../one/rules.data' },
      { id: 'link', path: 'link.json' },
    ];
    return {
      path: directory,
      manifest: { declarative_net_request: { rule_resources } },
    } as unknown as Extension;
  };
  try {
    const first = await version('one', { type: 'block' });
    const second = await version('two', {
      type: 'redirect',
      redirect: { extensionPath: '/resources/blank.js' },
    });
    await symlink(
      path.join(first.path, 'rules.data'),
      path.join(second.path, 'link.json'),
    );
    expect(await staticRuleAction(first, 'main', 7)).toBe('block');
    expect(await staticRuleAction(second, 'main', 7)).toEqual({
      extensionPath: '/resources/blank.js',
    });
    expect(await staticRuleAction(second, 'unknown', 7)).toBeUndefined();
    expect(await staticRuleAction(second, 'escape', 7)).toBeUndefined();
    await expect(staticRuleAction(second, 'link', 7)).rejects.toThrow(
      'Invalid extension ruleset location',
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
