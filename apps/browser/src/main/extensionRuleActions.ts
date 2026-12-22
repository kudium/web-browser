import type { Extension } from 'electron';
import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { readBoundedLocalFile } from './boundedLocalFile';
import limits from './extensionPackageLimits.json';

// Chromium's matcher returns rule IDs. Only index the small subset of actions
// the browser can apply. Large lists must never be parsed on the UI thread.
export type RuleAction =
  'block' | 'allowAllRequests' | { extensionPath: string };
type Index = Map<number, RuleAction>;
const indexProgram = `
  const {parentPort, workerData} = require('node:worker_threads');
  const actions = new Map();
  for (const {id, action} of JSON.parse(Buffer.from(workerData.buffer, workerData.byteOffset, workerData.byteLength).toString('utf8'))) {
    if (action.type === 'block' || action.type === 'allowAllRequests') actions.set(id, action.type);
    if (action.type === 'redirect' && typeof action.redirect?.extensionPath === 'string')
      actions.set(id, {extensionPath: action.redirect.extensionPath});
  }
  parentPort.postMessage(actions);
`;

async function loadIndex(root: string, name: string) {
  const directory = await realpath(root);
  const file = path.resolve(directory, name);
  if (
    path.relative(directory, file).startsWith('..') ||
    (await realpath(file)) !== file
  )
    throw new Error('Invalid extension ruleset location');
  const bytes = await readBoundedLocalFile(file, limits.fileMiB * 1024 * 1024);
  return new Promise<Index>((resolve, reject) => {
    const worker = new Worker(indexProgram, {
      eval: true,
      workerData: bytes,
      transferList: [bytes.buffer as ArrayBuffer],
      resourceLimits: { maxOldGenerationSizeMb: 384 },
    });
    const timer = setTimeout(() => void worker.terminate(), 10000);
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('Ruleset indexing failed'));
    });
  });
}

// Installed package directories are immutable and version-specific. Share
// indexes across profiles, never share the enabled lists or matching results.
const indexes = new Map<string, Promise<Index>>();
let queue = Promise.resolve();
export async function staticRuleAction(
  extension: Extension,
  ruleset: string,
  rule: number,
) {
  const resource =
    extension.manifest.declarative_net_request?.rule_resources?.find(
      (entry: { id: string }) => entry.id === ruleset,
    );
  if (typeof resource?.path !== 'string') return undefined;
  const name = resource.path.replace(/^\//, '');
  if (
    !name ||
    /[\\:\0]/.test(name) ||
    name
      .split('/')
      .some((part: string) => !part || part === '..' || part === '.')
  )
    return undefined;
  const key = JSON.stringify([extension.path, name]);
  let index = indexes.get(key);
  if (!index) {
    index = queue.then(() => loadIndex(extension.path, name));
    queue = index.then(
      () => {},
      () => {
        indexes.delete(key);
      },
    );
    if (indexes.size >= 32) indexes.delete(indexes.keys().next().value!);
  }
  indexes.delete(key);
  indexes.set(key, index);
  return (await index).get(rule);
}
