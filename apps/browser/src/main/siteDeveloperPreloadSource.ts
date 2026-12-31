import { installPageAlerts, calendarLinks } from './pageAlertPreload';
import { installAmbient } from '../browser/ambient';
/*
 * Source of the site page preload. Kept free of Electron imports so the build
 * can write it into the signed app bundle (see runtimePreloadSources.ts).
 */
import { createAutofillPopupPlacement } from '../browser/autofillPopupPlacement';
import { compareAutofillPriority } from '../browser/autofillPriority';
import { installPageTranslation } from '../browser/pageTranslation';
// eslint-disable-next-line import/no-relative-packages
import { pageHookBody } from '../../../../packages/hooks/runtime';
import { installPersonalDataAutofill } from '../browser/personalDataAutofill';
import { createPersonalDataMatching } from '../browser/personalDataMatching';

export const developerPreloadSource = String.raw`
const { ipcRenderer, webFrame, contextBridge } = require('electron');
if (window === window.top) {
  if (contextBridge?.executeInMainWorld && /^https?:$/.test(location.protocol)) {
    try {
      const links = (${calendarLinks.toString()});
      contextBridge.executeInMainWorld({
        func: ${installPageAlerts.toString()},
        args: [message => {
          let targets = [];
          if (location.origin === 'https://calendar.google.com') {
            try { targets = links(message, document); } catch {}
          }
          ipcRenderer.send('kudium-page-alert', message, targets);
        }],
      });
    } catch { /* A missing bridge must not prevent normal page setup. */ }
  }
  const ambientState = (${installAmbient.toString()})(ipcRenderer);
  (${installPageTranslation.toString()})(ipcRenderer);
  (${installPersonalDataAutofill.toString()})(ipcRenderer, (${createPersonalDataMatching.toString()})().score, (${createAutofillPopupPlacement.toString()})(), (${compareAutofillPriority.toString()}));
  let generation = 0;
  let rerun;
  const owned = new Set();
  const stop = (retainPanels = false) => {
    generation++;
    rerun = undefined;
    for (const dispose of [...owned]) { try { dispose(retainPanels); } catch (_) {} }
    owned.clear();
  };
  ipcRenderer.on('site-developer-stop', () => stop());
  addEventListener('pagehide', () => stop(true));
  const start = async (route = false, onlyHook) => {
    stop(true);
    const current = generation;
    const config = ipcRenderer.sendSync('site-developer-config');
    if (!config) return;
    const token = config.token;
    let liveTheme = Object.freeze(config.theme || {});
    const themeListener = (_event, value) => { if (value.token === token) liveTheme = Object.freeze(value.theme); };
    ipcRenderer.on('site-developer-theme', themeListener);
    owned.add(() => ipcRenderer.removeListener?.('site-developer-theme', themeListener));
    const active = () => current === generation;
    const panelActions = new Map();
    const panelListener = (_event, request) => {
      if (!active() || request?.token !== token) return;
      const entry = panelActions.get(JSON.stringify([request.hookId,request.action]));
      const answer = input => ipcRenderer.invoke('site-developer-output',{token,kind:'panel-response',hookId:request.hookId || undefined,input:{requestId:request.requestId,...input}}).catch(() => {});
      if (!entry || !entry.alive()) { answer({error:'Panel action handler is not registered.'}); return; }
      Promise.resolve().then(()=>entry.handler(request.payload)).then(value=>{if(entry.alive())answer({value:value ?? null})},error=>{if(entry.alive())answer({error:String(error?.message || error).slice(0,2000)})});
    };
    ipcRenderer.on('site-developer-panel-action',panelListener);
    owned.add(()=>{panelActions.clear();ipcRenderer.removeListener?.('site-developer-panel-action',panelListener)});
    const send = (kind, value, detail = {}) => { if (active()) ipcRenderer.send('site-developer-event', { token, kind, value, ...detail }); };
    const format = value => { try { return typeof value === 'string' ? value : JSON.stringify(value); } catch (_) { return String(value); } };
    const hooks = [...(config.hooks || []).filter(hook => hook.id?.startsWith('global:')), {...config, id: undefined, name: config.name || 'Default hook'}, ...(config.hooks || []).filter(hook => !hook.id?.startsWith('global:'))];
    const initial = onlyHook === undefined ? hooks : hooks.filter(hook => (hook.id || '') === onlyHook);
    let failed = false;
    const failedHooks = new Set();
    const hookOwned = new Map();
    const own = (hook, cleanup) => {
      owned.add(cleanup);
      if (!hookOwned.has(hook.id)) hookOwned.set(hook.id, new Set());
      hookOwned.get(hook.id).add(cleanup);
    };
    const run = async (hook, phase) => {
      if (!active() || !hook[phase].trim()) return;
      const detail = {hookId: hook.id || '', phase, runId: token + ':' + (hook.id || 'default') + ':' + phase};
      const controller = new AbortController();
      const cleanups = new Set();
      let hasPanel = false;
      const dispose = (retainPanels = false) => {
        if (controller.signal.aborted) return;
        controller.abort();
        if(hasPanel)ipcRenderer.invoke('site-developer-output',{token,kind:'panel-dispose',hookId:hook.id,input:retainPanels?'refresh':undefined}).catch(()=>{});
        for (const cleanup of [...cleanups].reverse()) { try { cleanup(); } catch (_) {} }
        cleanups.clear(); owned.delete(dispose);
      };
      own(hook, dispose);
      const alive = () => active() && !controller.signal.aborted;
      const report = error => {
        if (alive()) { failed = true; failedHooks.add(hook.id); send('error', hook.name + ' · ' + phase + ': ' + String(error?.stack || error).slice(0, 1800), detail); }
        dispose();
      };
      const guarded = (callback, ...args) => {
        if (!alive()) return;
        try { const result = callback(...args); if (result && typeof result.catch === 'function') result.catch(report); }
        catch (error) { report(error); }
      };
      const onCleanup = cleanup => {
        if (typeof cleanup !== 'function') throw new TypeError('onCleanup expects a function');
        if (alive()) cleanups.add(cleanup); else cleanup();
      };
      const log = (...values) => { if (alive()) send('log', hook.name + ' · ' + phase + ': ' + values.map(format).join(' ').slice(0, 1800), detail); };
      const output = (kind, input) => {
        if (!alive()) return Promise.reject(new Error('This hook run has stopped'));
        return ipcRenderer.invoke('site-developer-output', {token, kind, input, hookId: hook.id, runId:detail.runId});
      };
      let idleSequence = 0;
      const idleCall = async (kind, options = {}) => {
        if (!options || typeof options !== 'object' || Object.keys(options).some(key => !['idleMs','signal'].includes(key))) throw new Error('Provide idleMs and an optional signal.');
        controller.signal.throwIfAborted();options.signal?.throwIfAborted();
        const requestId = 'idle_' + (++idleSequence) + '_' + Date.now() + '_' + Math.random().toString(36).slice(2,10);
        const cancel = () => {ipcRenderer.invoke('site-developer-output',{token,kind:'page-idle-cancel',hookId:hook.id,input:{requestId}}).catch(()=>{});};
        controller.signal.addEventListener('abort',cancel,{once:true});options.signal?.addEventListener('abort',cancel,{once:true});
        try {return await output(kind,{idleMs:options.idleMs,requestId});}
        finally {controller.signal.removeEventListener('abort',cancel);options.signal?.removeEventListener('abort',cancel);}
      };
      const page = Object.freeze({
        ...Object.fromEntries(['reload','back','forward','stop'].map(action => [action, () => { if (alive()) send('control', action, detail); }])),
        getIdleState: options => idleCall('page-idle-state', options),
        reloadIfIdle: options => idleCall('page-idle-reload', options),
      });
      const notify = (key, text) => alive() ? ipcRenderer.invoke('site-developer-notify', {token, key, text,hookId:hook.id}) : Promise.reject(new Error('This hook run has stopped'));
      const toastActions = new Map();
      const toastListener = (_event, request) => {
        if (!alive() || request?.token !== token || request.hookId !== (hook.id || '')) return;
        const handler = toastActions.get(request.action);
        if (handler) guarded(handler);
      };
      ipcRenderer.on('site-developer-toast-action', toastListener);
      onCleanup(() => {toastActions.clear();ipcRenderer.removeListener?.('site-developer-toast-action',toastListener)});
      const toast = Object.freeze({
        show: input => output('toast',input),
        onAction: (id,handler) => {
          if(typeof id !== 'string' || typeof handler !== 'function')throw new Error('Provide an action id and handler');
          toastActions.set(id,handler);
          const remove=()=>{if(toastActions.get(id)===handler)toastActions.delete(id)};
          onCleanup(remove);return remove;
        }
      });
      const osHandlers = new Map();
      const osListener = (_event,request)=>{
        if(!alive() || request?.token!==token || request.runId!==detail.runId)return;
        const value=request.kind==='appearance' ? {...request.value,reducedMotion:window.matchMedia('(prefers-reduced-motion: reduce)').matches} : request.value;
        osHandlers.get(request.kind)?.forEach(handler=>guarded(handler,Object.freeze(value)));
      };
      ipcRenderer.on('site-developer-os-change',osListener);
      onCleanup(()=>{ipcRenderer.removeListener?.('site-developer-os-change',osListener);osHandlers.clear()});
      const subscribeOS = (kind,handler) => {
        if(typeof handler !== 'function')throw new TypeError('onChange expects a function');
        if(!osHandlers.has(kind))osHandlers.set(kind,new Set());
        const handlers=osHandlers.get(kind);
        if(!handlers.size)output('os-subscribe',kind).catch(report);
        handlers.add(handler);
        const cleanup=()=>{
          handlers.delete(handler);
          if(!handlers.size)ipcRenderer.invoke('site-developer-output',{token,kind:'os-unsubscribe',input:kind,hookId:hook.id,runId:detail.runId}).catch(()=>{});
        };
        onCleanup(cleanup);return cleanup;
      };
      const readAppearance=async()=>Object.freeze({...await output('os-appearance'),reducedMotion:window.matchMedia('(prefers-reduced-motion: reduce)').matches});
      const appearanceChange=handler=>{
        const remove=subscribeOS('appearance',handler);
        const media=window.matchMedia('(prefers-reduced-motion: reduce)');
        const changed=()=>{readAppearance().then(value=>guarded(handler,value)).catch(report)};
        media.addEventListener('change',changed);
        const cleanup=()=>{remove();media.removeEventListener('change',changed)};
        onCleanup(cleanup);return cleanup;
      };
      const network = Object.freeze({
        get:async()=>Object.freeze({online:navigator.onLine}),
        onChange:handler=>{
          if(typeof handler !== 'function')throw new TypeError('onChange expects a function');
          const listener=()=>guarded(handler,Object.freeze({online:navigator.onLine}));
          window.addEventListener('online',listener);window.addEventListener('offline',listener);
          const cleanup=()=>{window.removeEventListener('online',listener);window.removeEventListener('offline',listener)};
          onCleanup(cleanup);return cleanup;
        }
      });
      const os = Object.freeze({
        battery:Object.freeze({get:()=>output('battery')}),
        power:Object.freeze({get:()=>output('os-power'),onChange:handler=>subscribeOS('power',handler)}),
        appearance:Object.freeze({get:readAppearance,onChange:appearanceChange}),
        locale:Object.freeze({get:()=>output('os-locale')}),network,
      });
      const activity = Object.freeze({create: input => output('activity', input)});
      const notes = Object.freeze({create: input => output('note', input)});
      const todos = Object.freeze({create: input => output('todo-create', input)});
      const suggestionActions = new Map();
      const suggestionListener = async (_event, request) => {
        if (!alive() || request?.token !== token || request.hookId !== (hook.id || '')) return;
        let error;
        try {
          const handler = suggestionActions.get(request.actionId);
          if (!handler) throw new Error('This suggestion action is no longer registered.');
          await handler();
        } catch (failure) { error = String(failure?.message || failure).slice(0,300); }
        if (alive()) output('suggestion-result',{requestId:request.requestId,error}).catch(report);
      };
      ipcRenderer.on('site-developer-suggestion-action', suggestionListener);
      onCleanup(() => {
        suggestionActions.clear();
        ipcRenderer.removeListener('site-developer-suggestion-action',suggestionListener);
        ipcRenderer.invoke('site-developer-output',{token,kind:'suggestion-dispose',hookId:hook.id}).catch(()=>{});
      });
      const suggestions = Object.freeze({
        upsert: input => {
          if (!suggestionActions.has(input?.actionId)) return Promise.reject(new Error('Register suggestions.onAction before submitting a suggestion.'));
          return output('suggestion',input);
        },
        remove: key => output('suggestion-remove',key),
        onAction: (id,handler) => {
          if(typeof id !== 'string' || typeof handler !== 'function')throw new Error('Provide an action id and handler.');
          suggestionActions.set(id,handler);
          const cleanup=()=>{if(suggestionActions.get(id)===handler)suggestionActions.delete(id)};
          onCleanup(cleanup);return cleanup;
        }
      });
      const panel = Object.freeze({
        show: input => {hasPanel=true;return output('panel', input)}, update: input => {hasPanel=true;return output('panel', input)},
        close: id => output('panel-close', id),
        loadState: id => output('panel-state-load', {id}),
        saveState: (id, value) => output('panel-state-save', {id, value}),
        clearState: id => output('panel-state-clear', {id}),
        onAction: (id, handler) => {
          if (typeof id !== 'string' || typeof handler !== 'function') throw new Error('Provide an action id and handler');
          const key = JSON.stringify([hook.id || '',id]);
          const entry = {handler,alive};
          panelActions.set(key,entry);
          const remove = () => {if(panelActions.get(key) === entry)panelActions.delete(key)};
          onCleanup(remove);return remove;
        }
      });
      const appearance=Object.freeze({set:input=>{hasPanel=true;return output('appearance',input)},reset:()=>output('appearance-reset')});
      const decorations=Object.freeze({add:input=>{hasPanel=true;return output('decoration',input)},remove:id=>output('decoration-remove',id),reset:()=>output('decoration-reset')});
      const context = Object.freeze({url: location.href, document, notify, activity, notes, todos, suggestions, panel, toast, os, appearance, decorations,
        get theme() { return liveTheme; },
        ambient: Object.freeze({
          get current() { return ambientState.current; },
          onChange(callback) {
            if (typeof callback !== 'function') throw new TypeError('onChange expects a function');
            const listener = value => guarded(callback, value);
            const remove = () => { ambientState.listeners.delete(listener); };
            ambientState.listeners.add(listener);
            onCleanup(remove);
            return remove;
          }
        }),
        runId: token + ':' + (hook.id || 'default') + ':' + phase,
        signal: controller.signal, onCleanup,
        setInterval: (callback, delay, ...args) => { const id = setInterval(() => { guarded(callback, ...args); }, delay); onCleanup(() => clearInterval(id)); return id; },
        setTimeout: (callback, delay, ...args) => { let id; const cleanup = () => clearTimeout(id); id = setTimeout(() => { cleanups.delete(cleanup); guarded(callback, ...args); }, delay); onCleanup(cleanup); return id; },
        listen: (target, type, callback, options) => { const listener = event => guarded(callback, event); target.addEventListener(type, listener, options); onCleanup(() => target.removeEventListener(type, listener, options)); },
        get content() { return document.documentElement?.outerHTML || ''; }, page, log});
      send('running', hook.name + ' · ' + phase, detail);
      let timer;
      try {
        const AsyncFunction = Object.getPrototypeOf(async function() {}).constructor;
        const callback = new AsyncFunction('context', (${pageHookBody.toString()})(hook[phase]) + '\n//# sourceURL=kudium-hook-' + encodeURIComponent(hook.id || 'default') + '-' + phase + '.js');
        await Promise.race([callback(context), new Promise((_, reject) => controller.signal.addEventListener('abort', () => reject(new Error('Hook stopped')), {once:true})), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Callback timed out after 10 seconds')), 10000); })]);
        if (alive()) log('completed');
      } catch (error) {
        if (alive()) { failed = true; failedHooks.add(hook.id); send('error', hook.name + ' · ' + phase + ': ' + String(error?.stack || error).slice(0, 1800), detail); }
        dispose();
      } finally { clearTimeout(timer); }
    };
    const styles=new Map();
    const installStyle=async hook=>{
      const previous=styles.get(hook.id);
      if(previous){previous();owned.delete(previous);hookOwned.get(hook.id)?.delete(previous)}
      if(!hook.css.trim())return;
      const key=await webFrame.insertCSS(hook.css);
      const cleanup=()=>{styles.delete(hook.id);Promise.resolve(webFrame.removeInsertedCSS(key)).catch(()=>{})};
      if(!active()){cleanup();return}
      styles.set(hook.id,cleanup);own(hook,cleanup);
    };
    let updates=Promise.resolve();
    const generations=new Map();
    const liveListener=(_event,change)=>{
      if(change.token!==token)return;
      const {id,hook,cssOnly}=change;
      if(!cssOnly){
        generations.set(id,(generations.get(id)||0)+1);
        // Abort a pending callback immediately, even when its promise never settles.
        for(const cleanup of hookOwned.get(id)||[]){try{cleanup()}catch{}owned.delete(cleanup)}
        hookOwned.delete(id);
      }
      const generation=generations.get(id);
      const current=()=>active() && generations.get(id)===generation;
      updates=updates.then(async()=>{
        if(!current())return;
        const index=hooks.findIndex(h=>h.id===id);
        if(index>=0)hooks.splice(index,1);
        if(hook)hooks.push(hook);
        failedHooks.delete(id);
        await installStyle(hook||{id,css:''});
        if(hook&&!cssOnly&&current())await run(hook,'after');
        if(current()&&hook&&!failedHooks.has(id))send('hook-success',id);
      }).catch(error=>send('error',String(error),{hookId:change.id,phase:'css'}));
    };
    ipcRenderer.on('site-developer-live',liveListener);
    owned.add(()=>ipcRenderer.removeListener?.('site-developer-live',liveListener));
    const available = (_event, change) => {
      if (change.token === token && active() && !hooks.some(hook => hook.id === change.hook.id))
        hooks.push(change.hook);
    };
    ipcRenderer.on('site-developer-hook-available', available);
    owned.add(() => ipcRenderer.removeListener?.('site-developer-hook-available', available));
    const rerunning = new Set();
    rerun = async (id) => {
      const hook = hooks.find(hook => (hook.id || '') === id);
      if (!hook || rerunning.has(id) || !active()) return;
      rerunning.add(id);
      for (const cleanup of hookOwned.get(hook.id) || []) { try { cleanup(); } catch (_) {} owned.delete(cleanup); }
      hookOwned.delete(hook.id);
      failedHooks.delete(hook.id);
      try {
        await run(hook, 'before');
        if (active() && hook.css.trim()) {
          try { await installStyle(hook); }
          catch (error) { failedHooks.add(hook.id); send('error', hook.name + ' · CSS: ' + String(error), {hookId: id, phase: 'css'}); }
        }
        await run(hook, 'after');
        if (active() && !failedHooks.has(hook.id)) send('hook-success', id);
      } finally { rerunning.delete(id); }
    };
    // Start before-load callbacks synchronously, before CSS IPC can yield to the page.
    const before = route ? Promise.resolve() : (async () => {
      for (const hook of initial) await run(hook, 'before');
    })();
    for (const hook of initial) {
      if (!active()) return;
      if (hook.css.trim()) {
        send('running', hook.name + ' · CSS', {hookId: hook.id || '', phase: 'css'});
        try { await installStyle(hook); }
        catch (error) { failed = true; failedHooks.add(hook.id); send('error', hook.name + ' · CSS: ' + String(error), {hookId: hook.id || '', phase: 'css'}); }
      }
    }
    await before;
    if (!route && document.readyState !== 'complete') await new Promise(resolve => {
      const loaded = () => { owned.delete(cancel); resolve(); };
      const cancel = () => { removeEventListener('load', loaded); resolve(); };
      owned.add(cancel); addEventListener('load', loaded, {once:true});
    });
    for (const hook of initial) await run(hook, 'after');
    for (const hook of initial) {
      if (active() && !failedHooks.has(hook.id) && (hook.css.trim() || hook.after.trim() || (!route && hook.before.trim()))) send('hook-success', hook.id || '');
    }
    const applicable = initial.some(hook => hook.css.trim() || hook.after.trim() || (!route && hook.before.trim()));
    if (active() && !failed) send(applicable ? 'success' : 'idle', applicable ? 'Hooks completed' : 'No hooks match this page and stage');
  };
  ipcRenderer.on('site-developer-start-hook', (_event, id, live) => { if (typeof id === 'string') void start(!!live, id); });
  ipcRenderer.on('site-developer-rerun', (_event, id) => { if (typeof id === 'string') void rerun?.(id); });
  ipcRenderer.on('site-developer-route', () => { void start(true); });
  void start();
}
`;
