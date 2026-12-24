import { cancelPageIdleRequest, getPageIdleState, pageIdleOptions, reloadPageIfIdle } from './pageIdle';
import {setHookVisual,removeHookVisuals} from './hookVisuals';
import {validateHookAppearance,validateHookDecoration} from '../browser/hookVisuals';
import { upsertSuggestion, dismissSuggestion, removeSuggestions, suggestionResult } from './hookSuggestions';
import { addTodo } from './todos';
import { getHookPower, getHookAppearance, getHookLocale, onHookOSChange } from './hookOS';
import { getBatteryStatus } from './lowBattery';
import { showAppToast } from './appToast';
import { validateHookToast } from '../browser/hookToast';
import { getHookTheme } from './hookTheme';
import { onAppThemeChanged } from './appTheme';
import { app, ipcMain, WebContents, BrowserWindow } from 'electron';
import { developerPreloadSource } from './siteDeveloperPreloadSource';
import { runtimePreload } from './runtimePreloads';
import fs from 'fs';
import { EventEmitter } from 'events';
import path from 'path';
import { randomUUID } from 'crypto';
import { effectiveHookConfig, onGlobalHooksChanged } from './globalHooks';
import { ALL_GROUPS_HOOK_SCOPE } from '../browser/hookMarketplace';
import {
  emptyDeveloperConfig,
  hookMatchesPath,
  SiteDeveloperState,
  type SiteDeveloperConfig,
} from '../browser/siteDeveloper';
import { hookNotifications, hookScriptHash } from './hookNotifications';
import { browserActivity } from './activity';
import { sidebarPanelsFor } from './sidebarPanels';
import { moveHookPanels, showHookPanel, closeHookPanel, removeHookPanels, respondHookPanel, retainHookPanels, finishHookPanelRefresh } from './hookPanels';
import { saveNoteWithActivity } from './noteActivity';
import { getGroupLocks } from './groupLocks';
import { validateActivity } from '../browser/activity';
import type { HookContext } from './hookNotifications';
import {
  getSiteSettings,
  siteOrigin,
  markHooksWorking,
  onSiteSettingsChanged,
} from './siteSettings';

// No bridge is exposed to website scripts. Hooks run in the sandboxed preload's
// isolated DOM world, with no Node.js or privileged Kudium Browser APIs.
export { developerPreloadSource };
export function siteDeveloperPreload() {
  return runtimePreload('site-developer');
}
interface ManagedPage {
  owner?: BrowserWindow;
  stopTheme?: () => void;
  osSubscriptions?: Map<string,()=>void>;
  live?: {saving?:boolean;id:string; draft?:import('../browser/siteDeveloper').SiteHook; url:string;end:()=>void};
  previewConfig?: (url: string) => SiteDeveloperConfig;
  profile: string;
  publish: () => void;
  states: Map<string, SiteDeveloperState>;
  token?: string;
  scriptHash?: string;
  outputs?: number[];
  panelOutputs?: number[];
  requestedPanel?: { hookId:string; url:string; until:number };
  idleOutputs?: number[];
  origin?: string;
  controls: number[];
  events: number[];
  scope: () =>
    | { groupId: string; scope?: string; sourceId?: string }
    | undefined;
}
const pages = new Map<WebContents, ManagedPage>();
function pageConfig(page: ManagedPage, url: string) {
  const live=page.live;
  if(live?.draft && live.url===url){
    const base=effectiveHookConfig(page.profile,url);
    return {...base,enabled:true,hooks:[...(base.hooks||[]).filter(h=>h.id!==live.id),live.draft]};
  }
  return page.previewConfig
    ? page.previewConfig(url)
    : effectiveHookConfig(page.profile, url);
}
// Keep the navigation token and unrelated hook instances alive during an edit.
export function liveHookRuntime(contents:WebContents,id:string,end:()=>void){
 const page=pages.get(contents);
 const url=contents.getURL(), origin=siteOrigin(url);
 if(!page||page.previewConfig||page.live||!origin)throw Error('This tab cannot start another hook preview.');
 const live:NonNullable<ManagedPage['live']>={id,url,end};
 page.live=live;
 let original=effectiveHookConfig(page.profile,url).hooks?.find(h=>h.id===id);
 const change=(draft?:typeof original)=>{
   if(page.live!==live||contents.isDestroyed()||contents.getURL()!==url)throw Error('Preview ended.');
   const previous=live.draft||original;
   if(!draft&&!live.draft)return;
   live.draft=draft;
   const hook=draft||original;
   const cssOnly=!!page.token && (previous?.after||'')===(hook?.after||'');
   if(!cssOnly)removeHookPanels(contents,id);
   if(page.token){
     page.scriptHash=hookScriptHash(pageConfig(page,url));
     const state = page.states.get(origin);
     if (state) {
       state.hookStatuses ||= {};
       if (hook) state.hookStatuses[id] = 'running';
       else delete state.hookStatuses[id];
     }
     contents.send('site-developer-live',{token:page.token,id,hook,cssOnly});
   }else if(draft)contents.send('site-developer-start-hook',id,true);
   page.publish();
 };
 return {change, commit:(write:()=>void)=>{
   if(page.live!==live)throw Error('Preview ended.');
   live.saving=true;
   try{write()}finally{live.saving=false}
   live.draft=undefined;
   const saved=pageConfig(page,url);
   original=saved.hooks?.find(h=>h.id===id);
   page.scriptHash=hookScriptHash(saved);
   page.publish();
 }, close:(keep=false)=>{
   if(page.live!==live)return;
   if(!keep&&!contents.isDestroyed()&&contents.getURL()===url)change();
   page.live=undefined;
   if(keep)page.scriptHash=hookScriptHash(pageConfig(page,url));
 }};
}
const developerChanges = new EventEmitter();
export function onDeveloperStateChanged(
  listener: (contents: WebContents) => void
) {
  developerChanges.on('change', listener);
  return () => {
    developerChanges.removeListener('change', listener);
  };
}

let listening = false;
export function developerState(contents: WebContents, origin: string) {
  const page = pages.get(contents);
  const config = page?.previewConfig
    ? page.previewConfig(contents.getURL() || origin)
    : getSiteSettings(page?.profile || '', origin).developer ||
      emptyDeveloperConfig;
  const previous = page?.states.get(origin);
  return {
    config,
    globalHookCount:
      (page
        ? pageConfig(page, contents.getURL() || origin)
        : emptyDeveloperConfig
      ).hooks?.filter((hook) => hook.id.startsWith('global:')).length || 0,
    revisions: page?.previewConfig
      ? []
      : getSiteSettings(page?.profile || '', origin).hookRevisions,
    status: previous?.status || 'waiting',
    hookStatuses: previous?.hookStatuses || {},
    logs: previous?.logs || [],
    notifications: page?.scope()
      ? hookNotifications().permissions({
          ...page.scope()!,
          profile: page.profile,
          origin,
          config: pageConfig(page, contents.getURL() || origin),
        })
      : [],
  } as SiteDeveloperState;
}
/** Rerun only an enabled, currently loaded hook using its existing reviewed runtime. */
export function rerunDeveloperHook(contents: WebContents, origin: string, hookId: string) {
  const page = pages.get(contents);
  if (!page || siteOrigin(contents.getURL()) !== origin) return;
  const identity = page.scope();
  if (identity && getGroupLocks().locked(identity.groupId)) return;
  const state = page.states.get(origin) || developerState(contents, origin);
  const reject = (message: string) => {
    state.hookStatuses ||= {};
    state.hookStatuses[hookId] = 'error';
    state.status = 'error';
    state.logs = [...state.logs.slice(-99), { time: Date.now(), level: 'error' as const, hookId, message }];
    page.states.set(origin, state);
    page.publish();
  };
  const config = pageConfig(page, contents.getURL());
  const hook = hookId ? config.hooks?.find((entry) => entry.id === hookId && entry.enabled) : config;
  if (!config.enabled || !hook) return reject('This hook is disabled or does not match the current page.');
  if (![hook.before, hook.after, hook.css].some((code) => code.trim())) return reject('This hook has no JavaScript or CSS to run.');
  if (page.token && hookScriptHash(config) !== page.scriptHash) return reject('The hook changed. Save it before running again.');
  if (state.hookStatuses?.[hookId] === 'running') return;
  state.hookStatuses ||= {};
  state.hookStatuses[hookId] = 'running';
  state.status = 'running';
  page.states.set(origin, state);
  page.publish();
  page.requestedPanel = { hookId, url: contents.getURL(), until: Date.now() + 10000 };
  contents.send(page.token ? 'site-developer-rerun' : 'site-developer-start-hook', hookId);
  return true;
}

function refreshPagePanels(contents: WebContents, url: string) {
  const page = pages.get(contents);
  const scriptHash = page?.scriptHash;
  retainHookPanels(contents, binding => {
    if (!page || contents.isDestroyed()) return false;
    const identity = page.scope();
    const config = pageConfig(page, url);
    return identity?.groupId === binding.groupId && !getGroupLocks().locked(binding.groupId) &&
      !!config.enabled && hookScriptHash(config) === scriptHash &&
      (!binding.hookId || !!config.hooks?.some(hook => hook.id === binding.hookId && hook.enabled && hookMatchesPath(hook.path, url)));
  });
}
export function resetDeveloperState(contents: WebContents, origin: string) {
  const page = pages.get(contents);
  if (!page) return;
  if(page.live){const {end}=page.live;page.live=undefined;end()}
  page.osSubscriptions?.forEach(stop=>stop());page.osSubscriptions?.clear();
  removeHookPanels(contents);removeHookVisuals(contents);
  removeSuggestions(contents);
  contents.send('site-developer-stop');
  page.token = undefined;
  page.states.delete(origin);
  page.publish();
}
export function clearDeveloperLogs(contents: WebContents, origin: string) {
  const page = pages.get(contents);
  const state = page?.states.get(origin);
  if (state) state.logs = [];
  page?.publish();
}
export function developerSaveError(
  contents: WebContents,
  origin: string,
  message: string
) {
  const page = pages.get(contents);
  if (!page) return;
  const state = developerState(contents, origin);
  state.status = 'error';
  state.logs = [
    ...state.logs.slice(-99),
    { time: Date.now(), level: 'error', message },
  ];
  page.states.set(origin, state);
  page.publish();
}
function bindPageTheme(contents: WebContents, page: ManagedPage) {
  page.stopTheme?.();
  const publish = () => {
    if (!contents.isDestroyed() && page.token)
      contents.send('site-developer-theme', { token: page.token, theme: getHookTheme(page.owner) });
  };
  page.stopTheme = page.owner ? onAppThemeChanged(page.owner, publish) : undefined;
  publish();
}
export function updateDeveloperPageOwner(contents: WebContents, owner: BrowserWindow) {
  const page = pages.get(contents);
  if (!page || page.owner === owner || page.previewConfig || contents.isDestroyed()) return;
  page.owner = owner;
  bindPageTheme(contents, page);
  removeHookVisuals(contents);
  removeSuggestions(contents);
  moveHookPanels(contents, owner);
}

export function registerDeveloperPage(
  contents: WebContents,
  profile: string,
  publish: () => void,
  scope: () =>
    | { groupId: string; scope?: string; sourceId?: string }
    | undefined = () => ({
    groupId: profile,
  }),
  previewConfig?: (url: string) => SiteDeveloperConfig,
  owner?: BrowserWindow
) {
  const publishState = () => {
    publish();
    developerChanges.emit('change', contents);
  };
  const existing = pages.get(contents);
  if (existing) {
    if (owner && existing.owner !== owner) {removeHookPanels(contents);removeHookVisuals(contents);removeSuggestions(contents);}
    existing.publish = publishState;
    existing.scope = scope;
    existing.previewConfig = previewConfig;
    existing.owner = owner || existing.owner;
    bindPageTheme(contents, existing);
    return;
  }
  pages.set(contents, {
    owner,
    profile,
    publish: publishState,
    states: new Map(),
    controls: [],
    events: [],
    scope,
    previewConfig,
  });
  bindPageTheme(contents, pages.get(contents)!);
  contents.once('destroyed', () => {
    pages.get(contents)?.stopTheme?.();
    removeHookPanels(contents);removeHookVisuals(contents);
    removeSuggestions(contents);
    pages.delete(contents);
  });
  contents.on('did-start-navigation', (_event, url, inPlace, mainFrame) => {
    const managed=pages.get(contents);
    if(mainFrame&&managed?.live)managed.live.end();
    if (mainFrame && !inPlace) {refreshPagePanels(contents, url);removeHookVisuals(contents);removeSuggestions(contents);}
  });
  contents.on('did-navigate-in-page', (_event, _url, isMainFrame) => {
    if (isMainFrame) contents.send('site-developer-route');
  });
  if (listening) return;
  listening = true;
  onSiteSettingsChanged((changedProfile, origin) => {
    pages.forEach((page, ownedContents) => {
      if (
        page.live?.saving || page.profile !== changedProfile ||
        page.origin !== origin ||
        !page.token
      )
        return;
      const config = pageConfig(page, ownedContents.getURL() || origin);
      if (!config?.enabled || hookScriptHash(config) !== page.scriptHash)
        resetDeveloperState(ownedContents, origin);
    });
  });
  onGlobalHooksChanged((changedProfile, enabledForRun) => {
    pages.forEach((page, ownedContents) => {
      if (
        (changedProfile === ALL_GROUPS_HOOK_SCOPE ||
          page.profile === changedProfile) &&
        !page.previewConfig &&
        page.origin
      ) {
        const config = pageConfig(page, ownedContents.getURL());
        const hash = hookScriptHash(config);
        if (enabledForRun && page.token && hash === page.scriptHash) return;
        hookNotifications().reconcile(page.profile, page.origin, config);
        // A picker enable adds exactly one reviewed hook. Keep all existing
        // instances and their panels only if their entire configuration matches.
        if (enabledForRun && page.token && config.enabled) {
          const hook = config.hooks?.find(item => item.id === enabledForRun);
          const others = config.hooks?.filter(item => item.id !== enabledForRun);
          const identity = page.scope();
          if (hook && identity && !getGroupLocks().locked(identity.groupId) &&
              siteOrigin(ownedContents.getURL()) === page.origin &&
              hookScriptHash({ ...config, hooks: others }) === page.scriptHash) {
            page.scriptHash = hash;
            ownedContents.send('site-developer-hook-available', { token: page.token, hook });
            page.publish();
            return;
          }
        }
        resetDeveloperState(ownedContents, page.origin);
      }
    });
  });
  getGroupLocks().subscribe(() => {
    pages.forEach((page, ownedContents) => {
      const identity = page.scope();
      if (identity && getGroupLocks().locked(identity.groupId)) {
        if (page.origin) resetDeveloperState(ownedContents, page.origin);
        else page.live?.end();
      }
    });
  });
  ipcMain.handle('site-developer-output', (event, request: unknown) => {
    const page = pages.get(event.sender);
    const data = request as {
      token?: unknown;
      kind?: unknown;
      input?: unknown;
      hookId?: unknown;
      runId?: unknown;
    };
    const previewGroup = page?.previewConfig && page.owner
      ? sidebarPanelsFor(page.owner).targetGroup || sidebarPanelsFor(page.owner).activeGroup || `hook-test-${event.sender.id}`
      : undefined;
    const identity = page?.scope() ||
      (previewGroup && ['page-idle-state','page-idle-reload','page-idle-cancel','appearance','appearance-reset','decoration','decoration-remove','decoration-reset','panel-state-load', 'panel-state-save', 'panel-state-clear', 'panel', 'panel-close', 'panel-response', 'panel-dispose', 'toast', 'battery', 'os-power', 'os-appearance', 'os-locale', 'os-subscribe', 'os-unsubscribe'].includes(String(data?.kind))
        ? { groupId: previewGroup, sourceId: `hook-test-${event.sender.id}` }
        : undefined);
    const origin = siteOrigin(event.senderFrame?.url || '');
    const config =
      page && origin
        ? pageConfig(page, event.senderFrame?.url || origin)
        : undefined;
    if (
      !page ||
      !identity ||
      !origin ||
      origin !== page.origin ||
      event.senderFrame !== event.sender.mainFrame ||
      !data ||
      !page.token ||
      data.token !== page.token ||
      !config?.enabled ||
      page.scriptHash !== hookScriptHash(config) ||
      getGroupLocks().locked(identity.groupId)
    )
      throw new Error('Unauthorized hook output. Reload the approved hook.');
    const hook =
      data.hookId === undefined
        ? undefined
        : config.hooks?.find(
            (candidate) => candidate.id === data.hookId && candidate.enabled
          );
    if (data.hookId !== undefined && !hook)
      throw new Error('Hook is no longer enabled.');
    if(page.live?.draft && data.hookId===page.live.id && !['panel','panel-close','panel-response','panel-dispose','panel-state-load'].includes(String(data.kind)))throw Error('Save the hook before using persistent outputs or page controls.');
    if (['page-idle-state','page-idle-reload','page-idle-cancel'].includes(String(data.kind))) {
      const options = pageIdleOptions(data.input);
      if (data.kind === 'page-idle-cancel') {
        if (options.requestId) cancelPageIdleRequest(event.sender, hook?.id || '', options.requestId);
        return;
      }
      const now = Date.now();
      page.idleOutputs = (page.idleOutputs || []).filter(time => now - time < 60000);
      if (page.idleOutputs.length >= 60) throw new Error('Idle API limit: sixty checks per minute per page.');
      page.idleOutputs.push(now);
      if (page.previewConfig) return data.kind === 'page-idle-state'
        ? {idle:false,idleForMs:0,checkedAt:now,reasons:['preview']}
        : {requested:false,reason:'preview'};
      if (data.kind === 'page-idle-state') return getPageIdleState(event.sender, options.idleMs);
      if (!options.requestId) throw new Error('Provide an idle request id.');
      const token = page.token;
      const frame = event.senderFrame;
      const authorized = () => {
        if (event.sender.isDestroyed() || event.sender.mainFrame !== frame || pages.get(event.sender) !== page || page.token !== token || siteOrigin(event.sender.getURL()) !== origin || page.scope()?.groupId !== identity.groupId || getGroupLocks().locked(identity.groupId)) return false;
        const latest = pageConfig(page,event.sender.getURL());
        return !!latest.enabled && hookScriptHash(latest) === page.scriptHash && (!hook || !!latest.hooks?.some(candidate => candidate.id === hook.id && candidate.enabled && hookMatchesPath(candidate.path,event.sender.getURL())));
      };
      return reloadPageIfIdle(event.sender, options.idleMs, options.requestId, hook?.id || '', authorized);
    }
    if (data.kind === 'suggestion-result') return suggestionResult(event.sender,data.token,hook?.id || '',data.input);
    if (data.kind === 'suggestion-dispose') return removeSuggestions(event.sender,hook?.id || '');
    if (['panel-state-load', 'panel-state-save', 'panel-state-clear'].includes(String(data.kind))) {
      if (page.previewConfig) throw new Error('Persistent panel state is unavailable in isolated previews.');
      const now = Date.now();
      page.panelOutputs = (page.panelOutputs || []).filter(time => now - time < 60000);
      if (page.panelOutputs.length >= 60) throw new Error('Panel state limit: sixty operations per minute.');
      page.panelOutputs.push(now);
      return import('./hookPanelState').then(({ hookPanelState }) => {
        // Recheck after module loading: navigation, locks or edits may have revoked access.
        if (pages.get(event.sender) !== page || page.token !== data.token || page.origin !== origin || getGroupLocks().locked(identity.groupId) || hookScriptHash(pageConfig(page, event.sender.getURL())) !== page.scriptHash) throw new Error('Hook access changed before saving panel state.');
        return hookPanelState({ profile: page.profile, groupId: identity.groupId, origin, hookId: hook?.id || '' }, String(data.kind).replace('panel-state-', ''), data.input);
      });
    }
    if (data.kind === 'panel-dispose') {
      removeHookVisuals(event.sender,hook?.id || '');
      if (data.input === 'refresh') return refreshPagePanels(event.sender, event.sender.getURL());
      return removeHookPanels(event.sender,hook?.id || '');
    }
    if (data.kind === 'panel-response')
      return respondHookPanel(event.sender, data.token, data.hookId, data.input);
    if (data.kind === 'os-subscribe' || data.kind === 'os-unsubscribe') {
      if (data.input !== 'power' && data.input !== 'appearance') throw new Error('Unknown OS subscription.');
      const kind = data.input;
      if(typeof data.runId !== 'string' || data.runId.length>300 || !data.runId.startsWith(page.token + ':'))throw new Error('Invalid OS subscription run.');
      const runId = data.runId;
      const key = JSON.stringify([runId,kind]);
      page.osSubscriptions ||= new Map();
      page.osSubscriptions.get(key)?.();page.osSubscriptions.delete(key);
      if (data.kind === 'os-unsubscribe' || page.previewConfig) return;
      const token = page.token;
      const authorized = () => !event.sender.isDestroyed() && page.token===token && siteOrigin(event.sender.getURL())===origin &&
        !getGroupLocks().locked(identity.groupId) && page.scope()?.groupId===identity.groupId &&
        pageConfig(page,event.sender.getURL()).enabled && hookScriptHash(pageConfig(page,event.sender.getURL()))===page.scriptHash;
      const stop = onHookOSChange(changed => {
        if (changed !== kind || !authorized()) return;
        void Promise.resolve(kind==='power' ? getHookPower() : getHookAppearance()).then(value=>{
          if(authorized())event.sender.send('site-developer-os-change',{token,hookId:hook?.id||'',runId,kind,value});
        }).catch(()=>{});
      });
      const cleanup=()=>{stop();event.sender.removeListener('destroyed',cleanup)};
      page.osSubscriptions.set(key,cleanup);
      event.sender.once('destroyed',cleanup);
      return;
    }
    const now = Date.now();
    const visualOutput=['appearance','appearance-reset','decoration','decoration-remove','decoration-reset'].includes(String(data.kind));
    const panelOutput = data.kind === 'panel' || data.kind === 'panel-close' || visualOutput;
    const counter = panelOutput ? 'panelOutputs' : 'outputs';
    page[counter] = (page[counter] || []).filter((time) => now - time < 60000);
    if (page[counter]!.length >= (panelOutput ? 60 : 10))
      throw new Error(panelOutput ? 'Hook panel limit reached: sixty updates per minute per page.' : 'Hook output limit reached: ten items per minute per page.');
    const context = {
      source: 'hook' as const,
      ...identity,
      trigger: {
        sourceId: identity.sourceId,
        profile: page.profile,
        origin,
        pageURL: event.senderFrame.url,
        hookId: hook?.id,
        hookName: hook?.name || 'Default hook',
      },
    };
    if (data.kind === 'panel' || data.kind === 'panel-close' || visualOutput) {
      const owner = page.owner || BrowserWindow.fromWebContents(event.sender);
      if (!owner) throw new Error('This hook has no browser panel host.');
      const token = page.token!;
      const binding = {
        source: event.sender, owner, groupId: identity.groupId,
        sourceId: identity.sourceId, token, hookId: hook?.id || '',
        hookName: hook?.name || config.name || 'Default hook',
        authorized: () => {
          const current = page.scope() || (page.previewConfig ? identity : undefined);
          const latest = pageConfig(page, event.sender.getURL());
          return page.token === token && current?.groupId === identity.groupId &&
            !getGroupLocks().locked(identity.groupId) && !!latest.enabled &&
            hookScriptHash(latest) === page.scriptHash;
        },
      };
      page.panelOutputs!.push(now);
      if(visualOutput){
        if(page.previewConfig){if(data.kind==='appearance')validateHookAppearance(data.input);if(data.kind==='decoration')validateHookDecoration(data.input);return {preview:true};}
        if(data.kind==='appearance'||data.kind==='decoration')return setHookVisual(binding,data.kind,data.input);
        if(data.kind==='decoration-remove'&&(typeof data.input!=='string'||!data.input))throw new Error('Provide a decoration id.');
        return removeHookVisuals(event.sender,hook?.id||'',data.kind==='appearance-reset'?'appearance':'decoration',data.kind==='decoration-remove'?data.input as string:undefined);
      }
      if (data.kind !== 'panel') return closeHookPanel(binding,data.input);
      const requested = page.requestedPanel;
      const manual = !!requested && requested.hookId === binding.hookId &&
        requested.url === event.sender.getURL() && requested.until > now;
      return showHookPanel(binding, data.input, manual ? () => { page.requestedPanel = undefined; } : undefined);
    }
    if (['os-power','os-appearance','os-locale'].includes(String(data.kind))) {
      page.outputs!.push(now);
      if (page.previewConfig) {
        return data.kind==='os-power' ? {onBattery:true,lowPowerMode:false} : data.kind==='os-appearance' ? {dark:false,reducedMotion:false,reducedTransparency:false,highContrast:false} : {language:'en-US',languages:['en-US'],timeZone:'UTC'};
      }
      return data.kind==='os-power' ? getHookPower() : data.kind==='os-appearance' ? getHookAppearance() : getHookLocale();
    }
    if (data.kind === 'battery') {
      page.outputs!.push(now);
      return page.previewConfig ? {available:true,percent:20,charging:false,onBattery:true,sampledAt:now,preview:true} : getBatteryStatus();
    }
    if (data.kind === 'toast') {
      const input = validateHookToast(data.input);
      page.outputs!.push(now);
      if (page.previewConfig) return {shown:false,preview:true};
      const owner = page.owner || BrowserWindow.fromWebContents(event.sender);
      if (!owner) throw new Error('This hook has no browser toast host.');
      const token = page.token;
      return showAppToast(owner, {
        id: `hook-${event.sender.id}-${input.id}`, title: input.title, message: input.message, tone: input.tone, durationMs:input.durationMs,
        action: input.action ? {label:input.action.label,run:() => {
          if (event.sender.isDestroyed()) return;
          const current = page.scope();
          const latest = pageConfig(page,event.sender.getURL());
          const enabledHook = hook ? latest.hooks?.some(candidate => candidate.id === hook.id && candidate.enabled) : true;
          if (page.token !== token || current?.groupId !== identity.groupId || siteOrigin(event.sender.getURL()) !== origin ||
            getGroupLocks().locked(identity.groupId) || !latest.enabled || !enabledHook || hookScriptHash(latest) !== page.scriptHash) return;
          event.sender.send('site-developer-toast-action',{token,hookId:hook?.id || '',action:input.action!.id});
        }} : undefined,
      }).then(() => ({shown:true}));
    }
    if (['suggestion','suggestion-remove'].includes(String(data.kind))) {
      if (page.previewConfig) throw new Error('Suggestions are unavailable in isolated previews.');
      const owner = page.owner || BrowserWindow.fromWebContents(event.sender);
      if (!owner) throw new Error('Browser window unavailable.');
      const token = page.token!;
      const binding = {source:event.sender,owner,token,hookId:hook?.id || '',hookName:hook?.name || 'Default hook',groupId:identity.groupId,authorized:()=> {
        if(event.sender.isDestroyed())return false;
        const latest=pageConfig(page,event.sender.getURL());
        return page.token===token && page.scope()?.groupId===identity.groupId && siteOrigin(event.sender.getURL())===origin && !getGroupLocks().locked(identity.groupId) && !!latest.enabled && (!hook || !!latest.hooks?.some(item=>item.id===hook.id && item.enabled)) && hookScriptHash(latest)===page.scriptHash;
      }};
      page.outputs!.push(now);
      return data.kind === 'suggestion' ? upsertSuggestion(binding,data.input) : dismissSuggestion(binding,data.input);
    }
    if (data.kind === 'todo-create') {
      if(page.previewConfig)throw new Error('Saved tasks are unavailable in isolated previews.');
      const input=data.input as {key?:unknown;title?:unknown;today?:unknown};
      if(!input || Object.keys(input).some(key=>!['key','title','today'].includes(key)) || typeof input.key!=='string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(input.key) || typeof input.title!=='string' || (input.today!==undefined && typeof input.today!=='boolean'))throw new Error('Provide a task key, title and optional today flag.');
      page.outputs!.push(now);
      return addTodo(input.title,input.today===true,identity.scope,undefined,JSON.stringify([page.profile,origin,hook?.id || '',input.key]),hook?.name || 'Page hook');
    }
    if (data.kind === 'activity') {
      const input = validateActivity(data.input);
      // Hooks cannot link to arbitrary saved notes or read private data.
      if (input.noteId)
        throw new Error('Use notes.create to create a linked note.');
      page.outputs!.push(now);
      return browserActivity().create(
        { ...input, url: input.url || event.senderFrame.url },
        context
      );
    }
    if (data.kind === 'note') {
      const input = data.input as { title?: unknown; body?: unknown };
      if (
        !input ||
        Object.keys(input).some((key) => !['title', 'body'].includes(key)) ||
        typeof input.title !== 'string' ||
        !input.title.trim() ||
        input.title.length > 120 ||
        typeof input.body !== 'string' ||
        input.body.length > 100000
      )
        throw new Error('Provide a note title and Markdown body.');
      page.outputs!.push(now);
      return saveNoteWithActivity(
        {
          id: '',
          kind: 'note',
          title: input.title,
          notes: input.body,
          origin: '',
          username: '',
          password: '',
          fields: [],
          allowAI: false,
          source: {
            label: 'Page hook',
            url: event.senderFrame.url,
            capturedAt: new Date(now).toISOString(),
          },
        },
        identity.scope,
        context,
        event.senderFrame.url
      );
    }
    throw new Error('Invalid hook output kind.');
  });
  ipcMain.handle('site-developer-notify', async (event, request: unknown) => {
    const page = pages.get(event.sender);
    if(page?.live?.draft && (request as any)?.hookId===page.live.id)throw Error('Notifications are disabled while previewing.');
    const data = request as { token?: unknown; key?: unknown; text?: unknown };
    const identity = page?.scope();
    const origin = siteOrigin(event.senderFrame?.url || '');
    if (
      !page ||
      !identity ||
      event.senderFrame !== event.sender.mainFrame ||
      !origin ||
      origin !== page.origin ||
      !data ||
      !page.token ||
      typeof data.token !== 'string' ||
      data.token !== page.token ||
      typeof data.key !== 'string' ||
      data.key.length > 60 ||
      typeof data.text !== 'string' ||
      data.text.length > 2000
    )
      throw new Error('Unauthorized hook notification.');
    const config = pageConfig(page, event.senderFrame?.url || origin);
    if (getGroupLocks().locked(identity.groupId) || !config?.enabled)
      throw new Error('Site hooks are disabled.');
    const context: HookContext = {
      ...identity,
      profile: page.profile,
      origin,
      config,
    };
    const controller = new AbortController();
    const abort = () => controller.abort();
    const navigating = (
      _event: unknown,
      _url: string,
      _inPlace: boolean,
      mainFrame: boolean
    ) => {
      if (mainFrame) abort();
    };
    event.sender.once('destroyed', abort);
    event.sender.on('did-start-navigation', navigating);
    try {
      const result = await hookNotifications().notify(
        data.key,
        data.text,
        context,
        controller.signal
      );
      if (!event.sender.isDestroyed() && page.token === data.token) {
        const state = developerState(event.sender, origin);
        state.logs = [
          ...state.logs.slice(-99),
          {
            time: Date.now(),
            level: 'info',
            message: 'Notification accepted by the saved destination.',
          },
        ];
        page.states.set(origin, state);
        page.publish();
      }
      return result;
    } finally {
      event.sender.removeListener('destroyed', abort);
      event.sender.removeListener('did-start-navigation', navigating);
    }
  });

  ipcMain.on('site-developer-config', (event) => {
    const page = pages.get(event.sender);
    const frame = event.senderFrame;
    if (!page || frame !== event.sender.mainFrame) {
      event.returnValue = null;
      return;
    }
    const origin = siteOrigin(frame.url);
    if (!origin) {
      event.returnValue = null;
      return;
    }
    const identity = page.scope();
    const config = pageConfig(page, event.senderFrame?.url || origin);
    if (
      (identity && getGroupLocks().locked(identity.groupId)) ||
      !config?.enabled
    ) {
      page.token=undefined;page.scriptHash=undefined;
      removeHookPanels(event.sender);
      event.returnValue = null;
      return;
    }
    refreshPagePanels(event.sender, frame.url);removeHookVisuals(event.sender);
    removeSuggestions(event.sender);
    page.token = randomUUID();
    page.scriptHash = hookScriptHash(config);
    page.origin = origin;
    const state = developerState(event.sender, origin);
    state.status = 'running';
    state.hookStatuses = {};
    state.logs = [
      ...state.logs.slice(-99),
      { time: Date.now(), level: 'info', category: 'execution', message: 'Page load started' },
    ];
    page.states.set(origin, state);
    if (page.states.size > 20) {
      const oldest = page.states.keys().next().value;
      if (oldest) page.states.delete(oldest);
    }
    event.returnValue = {
      ...config,
      hooks: config.hooks?.filter(
        (hook) => hook.enabled && hookMatchesPath(hook.path, frame.url)
      ),
      token: page.token,
      theme: getHookTheme(page.owner),
    };
    page.publish();
  });
  ipcMain.on('site-developer-event', (event, message: unknown) => {
    const page = pages.get(event.sender);
    if (
      !page ||
      event.senderFrame !== event.sender.mainFrame ||
      !message ||
      typeof message !== 'object'
    )
      return;
    const { token, kind, value, hookId, phase, runId } = message as Record<
      string,
      unknown
    >;
    if (
      typeof token !== 'string' || token !== page.token ||
      !page.origin || siteOrigin(event.senderFrame.url) !== page.origin ||
      typeof value !== 'string'
    ) return;
    // The editor state only holds site hooks. Use the validated runtime
    // configuration for completion and error events from global hooks too.
    const runtime = pageConfig(page, event.senderFrame.url);
    if (!runtime.enabled || hookScriptHash(runtime) !== page.scriptHash) return;
    const state = page.states.get(page.origin);
    if (!state) return;
    page.events = page.events.filter((time) => Date.now() - time < 1000);
    if (page.events.length >= 200) {
      state.status = 'error';
      state.logs = [
        ...state.logs.slice(-99),
        {
          time: Date.now(),
          level: 'error',
          message:
            'Hook logging paused: too many messages. Fix the callback and reload.',
        },
      ];
      page.token = undefined;
      page.publish();
      return;
    }
    page.events.push(Date.now());
    if (kind === 'success' || kind === 'idle') finishHookPanelRefresh(event.sender);
    if(page.live?.draft && hookId===page.live.id && kind==='control')return;
    if (kind === 'control') {
      if (!['reload', 'back', 'forward', 'stop'].includes(value)) return;
      page.controls = page.controls.filter((time) => Date.now() - time < 10000);
      if (page.controls.length >= 5) {
        state.status = 'error';
        state.logs.push({
          time: Date.now(),
          level: 'error',
          message:
            'Page control loop paused. Disable hooks or fix the callback, then reload.',
        });
        page.token = undefined;
      } else {
        page.controls.push(Date.now());
        state.logs.push({
          time: Date.now(),
          level: 'info',
          message: `Page control: ${value}`,
        });
        if (value === 'reload') event.sender.reload();
        if (value === 'back' && event.sender.navigationHistory.canGoBack())
          event.sender.navigationHistory.goBack();
        if (
          value === 'forward' &&
          event.sender.navigationHistory.canGoForward()
        )
          event.sender.navigationHistory.goForward();
        if (value === 'stop') event.sender.stop();
      }
    } else if (
      ['log', 'error', 'running', 'success', 'idle', 'hook-success'].includes(
        String(kind)
      )
    ) {
      if (kind === 'hook-success' && !page.previewConfig && page.live?.id!==value) {
        try {
          const hook = value
            ? state.config.hooks?.find(
                (entry) =>
                  entry.id === value &&
                  entry.enabled &&
                  hookMatchesPath(entry.path, event.senderFrame!.url)
              )
            : undefined;
          if (!value || hook)
            markHooksWorking(page.profile, page.origin, state.config, value);
        } catch {
          /* Execution succeeded; history persistence must not hide its result. */
        }
      }
      if (kind === 'hook-success') {
        const id = value;
        if (id === '' || runtime.hooks?.some(hook => hook.enabled && hook.id === id)) {
          state.hookStatuses ||= {};
          if (state.hookStatuses[id] !== 'error') state.hookStatuses[id] = 'success';
        }
        const statuses = Object.values(state.hookStatuses || {});
        state.status = statuses.includes('error') ? 'error' : statuses.includes('running') ? 'running' : 'success';
        page.publish();
        return;
      }
      const triggeringHook =
        typeof hookId === 'string'
          ? runtime.hooks?.find(
              (entry) => entry.id === hookId && entry.enabled
            )
          : undefined;
      if ((kind === 'error' || kind === 'success') && !page.live?.draft) {
        const identity = page.scope();
        if (identity && !getGroupLocks().locked(identity.groupId)) {
          try {
            browserActivity().create(
              {
                title:
                  kind === 'error'
                    ? 'Page hook failed'
                    : 'Page hooks completed',
                message:
                  kind === 'error'
                    ? value.slice(0, 2000)
                    : 'The hooks finished for this page.',
                url: event.senderFrame.url,
              },
              {
                source: 'hook',
                ...identity,
                trigger: {
                  sourceId: identity.sourceId,
                  profile: page.profile,
                  origin: page.origin!,
                  pageURL: event.senderFrame.url,
                  hookId: triggeringHook?.id,
                  hookName:
                    triggeringHook?.name ||
                    (kind === 'error' ? 'Default hook' : 'Page hooks'),
                },
              },
              kind === 'success',
              { silent: kind === 'error' }
            );
          } catch {
            /* Hook status remains visible if activity storage is unavailable. */
          }
        }
      }
      if (typeof hookId === 'string' && (hookId === '' || triggeringHook)) {
        state.hookStatuses ||= {};
        if (kind === 'error') state.hookStatuses[hookId] = 'error';
        if (kind === 'running' && state.hookStatuses[hookId] !== 'error')
          state.hookStatuses[hookId] = 'running';
      }
      if (kind === 'idle') state.status = 'waiting';
      if (kind === 'error') state.status = 'error';
      if (kind === 'running' && state.status !== 'error')
        state.status = 'running';
      if (kind === 'success' && state.status !== 'error')
        state.status = 'success';
      state.logs.push({
        time: Date.now(),
        category: ['running', 'success', 'idle'].includes(String(kind)) ? 'execution' : 'output',
        level: kind === 'error' ? 'error' : 'info',
        message: value.slice(0, 2000),
        hookId: triggeringHook?.id,
        phase: ['before', 'after', 'css'].includes(String(phase))
          ? (phase as 'before' | 'after' | 'css')
          : undefined,
        runId: typeof runId === 'string' ? runId.slice(0, 200) : undefined,
      });
    } else return;
    state.logs = state.logs.slice(-100);
    page.publish();
  });
}
