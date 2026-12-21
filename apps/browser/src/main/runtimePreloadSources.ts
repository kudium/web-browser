/*
 * Every preload Kudium generates from source. The build writes these files next
 * to the main bundle, inside the signed app, so no other app can change them
 * before they load. Keep this module free of Electron imports.
 */
import { developerPreloadSource } from './siteDeveloperPreloadSource';
import { scriptRuntimePreloadSource } from './aiScriptRuntime';

/** Channel the private AI input window answers on; the main process checks the sender. */
export const AI_PRIVATE_INPUT_CHANNEL = 'ai-private-input';

export const RUNTIME_PRELOAD_FILES = {
  'site-developer': 'site-developer-preload.cjs',
  'script-runtime': 'script-runtime-preload.cjs',
  'hook-panel': 'hook-panel-preload.cjs',
  'hook-scene': 'hook-scene-preload.cjs',
  'ai-input': 'ai-input-preload.cjs',
} as const;
export type RuntimePreloadName = keyof typeof RUNTIME_PRELOAD_FILES;

const hookPanelPreloadSource = `const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('kudiumHookPanel',{speech:{status:()=>ipcRenderer.invoke('hook-panel-event',{kind:'speech',action:'status'}),install:()=>navigator.userActivation.isActive?ipcRenderer.invoke('hook-panel-event',{kind:'speech',action:'install'}):Promise.reject(Error('Click to install natural voices.')),synthesize:(text,voice,speed=1)=>ipcRenderer.invoke('hook-panel-event',{kind:'speech',action:'synthesize',text,voice,speed})},invoke:(action,payload=null)=>ipcRenderer.invoke('hook-panel-event',{kind:'action',action,payload}),onAppearanceChanged:callback=>{const listener=(_event,value)=>callback(value);ipcRenderer.on('hook-panel-appearance',listener);return()=>ipcRenderer.removeListener('hook-panel-appearance',listener)},openLink:url=>ipcRenderer.invoke('hook-panel-event',{kind:'link',url}),onThemeChanged:callback=>{const listener=(_event,value)=>callback(value);ipcRenderer.on('hook-panel-theme',listener);return()=>ipcRenderer.removeListener('hook-panel-theme',listener)},onUpdate:callback=>{const listener=(_event,value)=>callback(value);ipcRenderer.on('hook-panel-update',listener);return()=>ipcRenderer.removeListener('hook-panel-update',listener)}});`;
const hookScenePreloadSource = `const {contextBridge,ipcRenderer}=require('electron');let restorePending=false;ipcRenderer.on('hook-scene-event',(_e,value)=>{if(value?.kind==='kudium-scene'&&value.type==='visibility'&&value.value)restorePending=false;});contextBridge.exposeInMainWorld('kudiumScene',{restore:()=>{if(restorePending)return;restorePending=true;ipcRenderer.send('hook-scene-restore');},onEvent:callback=>{const listener=(_event,value)=>callback(value);ipcRenderer.on('hook-scene-event',listener);return()=>ipcRenderer.removeListener('hook-scene-event',listener)}});`;
const aiInputPreloadSource = `const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('inputForm',{respond:value=>ipcRenderer.send(${JSON.stringify(AI_PRIVATE_INPUT_CHANNEL)},value)});`;

export function runtimePreloadSources(): Record<RuntimePreloadName, string> {
  return {
    'site-developer': developerPreloadSource,
    'script-runtime': scriptRuntimePreloadSource,
    'hook-panel': hookPanelPreloadSource,
    'hook-scene': hookScenePreloadSource,
    'ai-input': aiInputPreloadSource,
  };
}
