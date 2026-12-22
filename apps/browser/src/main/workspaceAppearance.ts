import { app, BrowserWindow } from 'electron';
import { createHash, randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { validateWorkspaceVisuals, type WorkspaceAppearance, type WorkspaceVisuals } from '../browser/workspaceAppearance';
import { showBrowserDialog } from './dialogs';
import { protectWindowNavigation } from './windowNavigation';
import { setHookVisual, removeHookVisuals } from './hookVisuals';
import { ALL_GROUPS_HOOK_SCOPE, type GlobalHookConfig } from '../browser/hookMarketplace';
import { getGlobalHooks } from './globalHooks';

const digest = (value: WorkspaceVisuals) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
let grantFile = '';
let grants = new Set<string>();
function approved(value: WorkspaceVisuals) {
  const file = path.join(app.getPath('userData'), 'workspace-appearance-grants.json');
  if (file !== grantFile) {
    grantFile = file;
    try { grants = new Set(JSON.parse(fs.readFileSync(file, 'utf8')).filter((hash: unknown) => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash)).slice(-1000)); }
    catch { grants = new Set(); }
  }
  return grants.has(digest(value));
}
function approve(value: WorkspaceVisuals) {
  approved(value);
  grants.add(digest(value));
  grants = new Set([...grants].slice(-1000));
  fs.mkdirSync(path.dirname(grantFile), { recursive: true });
  fs.writeFileSync(`${grantFile}.tmp`, JSON.stringify([...grants]), { mode: 0o600 });
  fs.renameSync(`${grantFile}.tmp`, grantFile);
}
/** Compile once into validated persistent output; source never runs on page navigation/startup. */
export async function compileWorkspaceHook(owner: BrowserWindow, source: unknown, alreadyReviewed = false, reviewDialog = showBrowserDialog) {
  if (typeof source !== 'string' || !source.trim() || source.length > 200000) throw new Error('Use a workspace hook up to 200,000 characters.');
  if (!alreadyReviewed) {
    const answer = await reviewDialog(owner, { message: 'Apply workspace hook?', detail: 'This hook can style browser surfaces and create isolated decorations. It cannot access your webpages or browser credentials.',
      technicalDetail: source, technicalDetailLabel: 'Hook source', buttons: ['Cancel', 'Apply'], cancelId: 0, defaultId: 0 });
    if (answer.response !== 1) throw new Error('Workspace hook was not applied.');
  }
  if (owner.isDestroyed() || owner.webContents.isDestroyed()) throw new Error('Workspace closed.');
  const compiler = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: `workspace-compiler-${randomUUID()}` } });
  const isolated = compiler.webContents.session;
  isolated.setPermissionCheckHandler(() => false);
  isolated.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  isolated.on('will-download', event => event.preventDefault());
  isolated.webRequest.onBeforeRequest((request, answer) => answer({ cancel: request.url !== 'about:blank' }));
  compiler.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  protectWindowNavigation(compiler.webContents, 'about:blank', async () => {});
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await compiler.loadURL('about:blank');
    await compiler.webContents.executeJavaScript(`const policy=document.createElement('meta');policy.httpEquiv='Content-Security-Policy';policy.content="default-src 'none'; connect-src 'none'; script-src 'unsafe-eval'";document.head.append(policy);undefined`);
    const program = `(async()=>{"use strict";try{const appearances=new Map(),decorationEntries=new Map();
      const bounded=value=>{const json=JSON.stringify(value);if(json.length>1500000)throw Error('Visual output too large');return JSON.parse(json)};
      const context=Object.freeze({appearance:Object.freeze({set:async value=>{const v=bounded(value);const key=JSON.stringify(v.target),old=appearances.get(key);appearances.set(key,{...old,...v,background:v.background?{...old?.background,...v.background}:old?.background});if(appearances.size>16)throw Error('Too many appearance targets')},reset:async()=>appearances.clear()}),
        decorations:Object.freeze({add:async value=>{const v=bounded(value);decorationEntries.set(v.id,v);if(decorationEntries.size>4)throw Error('Too many decorations')},remove:async id=>decorationEntries.delete(id),reset:async()=>decorationEntries.clear()})});
      const appearance=context.appearance,decorations=context.decorations;
      await (async()=>{${source}\n})();return {appearances:[...appearances.values()],decorations:[...decorationEntries.values()]}}catch(error){return {error:String(error?.message||error).slice(0,200)}}})()`;
    const output = await Promise.race([compiler.webContents.executeJavaScript(program), new Promise<never>((_resolve, reject) => { timeout = setTimeout(() => reject(new Error('Workspace hook exceeded its 1 second execution limit.')), 1000); })]);
    if (output?.error) throw new Error(`Workspace hook: ${output.error}`);
    const visuals = validateWorkspaceVisuals(output);
    if (owner.isDestroyed() || owner.webContents.isDestroyed()) throw new Error('Workspace closed.');
    approve(visuals);
    return visuals;
  } finally {
    if (timeout) clearTimeout(timeout);
    if (!compiler.isDestroyed()) compiler.destroy();
  }
}
const installed = new WeakMap<BrowserWindow, Map<string, string>>();
let outputFile = '';
let outputs: Record<string, WorkspaceVisuals> = {};
const sourceDigest = (source: string) => createHash('sha256').update(source).digest('hex');
function loadOutputs() {
  const file = path.join(app.getPath('userData'), 'workspace-hook-output.json');
  if (file === outputFile) return;
  outputFile = file;
  outputs = {};
  try {
    if (fs.statSync(file).size > 20 * 1024 * 1024) return;
    for (const [hash, value] of Object.entries(JSON.parse(fs.readFileSync(file, 'utf8'))).slice(-64)) {
      if (/^[a-f0-9]{64}$/.test(hash)) {
        try { const visual = validateWorkspaceVisuals(value); if (approved(visual)) outputs[hash] = visual; } catch { /* Invalid cached output never runs. */ }
      }
    }
  } catch { /* New profiles start without reviewed output. */ }
}
/** Called only by an explicit hook save/install, never by opening its editor. */
export function workspaceSourceReviewed(source: string) {
  loadOutputs();
  const visual = outputs[sourceDigest(source)];
  return !!visual && approved(visual);
}
export async function prepareConfiguredWorkspaceHooks(owner: BrowserWindow, config: GlobalHookConfig, reviewedSource?: string, reviewDialog = showBrowserDialog) {
  const active = config.enabled ? config.hooks.filter(hook => hook.enabled && hook.workspace?.trim()) : [];
  if (!active.length) return;
  loadOutputs();
  if (active.length > 4) throw new Error('Enable at most four workspace hooks.');
  const next = { ...outputs };
  for (const hook of active) {
    const hash = sourceDigest(hook.workspace!);
    if (!next[hash]) next[hash] = await compileWorkspaceHook(owner, hook.workspace, hook.workspace === reviewedSource, reviewDialog);
  }
  validateWorkspaceVisuals({ appearances: [], decorations: active.flatMap(hook => next[sourceDigest(hook.workspace!)].decorations) });
  if (JSON.stringify(next) === JSON.stringify(outputs)) return;
  while (Object.keys(next).length > 64 || JSON.stringify(next).length > 20 * 1024 * 1024) {
    const unused = Object.keys(next).find(hash => !active.some(hook => sourceDigest(hook.workspace!) === hash));
    if (!unused) throw new Error('Workspace output cache is full.');
    delete next[unused];
  }
  fs.mkdirSync(path.dirname(outputFile), { recursive: true });
  fs.writeFileSync(`${outputFile}.tmp`, JSON.stringify(next), { mode: 0o600 });
  fs.renameSync(`${outputFile}.tmp`, outputFile);
  outputs = next;
}
function configuredWorkspaceHooks() {
  const config = getGlobalHooks(ALL_GROUPS_HOOK_SCOPE);
  if (!config.enabled || !config.hooks.some(hook => hook.enabled && hook.workspace?.trim())) return [];
  loadOutputs();
  return config.hooks.flatMap(hook => {
    const visuals = hook.workspace && outputs[sourceDigest(hook.workspace)];
    return hook.enabled && visuals ? [{ id: `global-${sourceDigest(hook.id).slice(0, 32)}`, name: hook.name.slice(0, 80), source: hook.workspace!, enabled: true, visuals }] : [];
  });
}
export function applyWorkspaceHooks(owner: BrowserWindow, appearance?: WorkspaceAppearance) {
  const previous = installed.get(owner) || new Map<string, string>();
  const next = new Map<string, string>();
  for (const hook of [...configuredWorkspaceHooks(), ...(appearance?.hooks || [])]) {
    const id = `workspace:${hook.id}`;
    if (!hook.enabled || !approved(hook.visuals)) continue;
    const hash = digest(hook.visuals);
    next.set(id, hash);
    if (previous.get(id) === hash) continue;
    removeHookVisuals(owner.webContents, id);
    const binding = { source: owner.webContents, owner, groupId: '', scope: 'workspace' as const, token: hash, hookId: id,
      authorized: () => !owner.isDestroyed() && installed.get(owner)?.get(id) === hash };
    installed.set(owner, new Map([...previous, ...next]));
    try {
      for (const value of hook.visuals.appearances) setHookVisual(binding, 'appearance', value);
      for (const value of hook.visuals.decorations) setHookVisual(binding, 'decoration', value);
    } catch {
      removeHookVisuals(owner.webContents, id);
      next.delete(id);
    }
  }
  for (const id of previous.keys()) if (!next.has(id)) removeHookVisuals(owner.webContents, id);
  installed.set(owner, next);
}
