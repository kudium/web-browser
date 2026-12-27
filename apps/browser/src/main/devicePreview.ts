import { spawn, type ChildProcess } from 'child_process';
import { nodeBinary, toolsPath, toolsPrefix } from './deviceSetup';
import os from 'os';
import { randomUUID } from 'crypto';

import type { DeviceControl, PhoneKey, PhoneKind } from '../browser/devices';

type Point = { x: number; y: number };
type Target = { kind?: PhoneKind } & (
  { platform: 'ios'; udid: string } | { platform: 'android'; serial: string }
);
type Observation = {
  app?: string;
  viewport?: { width: number; height: number };
  nodes: Record<string, unknown>[];
};
export type ManualInput =
  | { system: 'home' | 'back' | 'appSwitcher' }
  | { ref: string; long?: boolean }
  | { open: string }
  | { link: string }
  | { clipboardText: string }
  | { control: DeviceControl }
  | { read: 'tree' | 'viewport' | 'verify' }
  | { key: 'dismiss' }
  | PhoneKey
  | { from: Point; to?: Point }
  | { wheel: { point: Point; offsetMs: number }[] }
  | { direction: 'up' | 'down' };
type Dispatch = { path: string } | (ManualInput & { target: Target });

// Keep the npm helper outside Electron. Only the main process supplies
// the private state directory, session and per-frame output path.
const worker = `
  const { setTimeout: delay } = await import('node:timers/promises');
  const { createAgentDeviceClient } = await import('agent-device');
  const [stateDir,session] = process.argv.slice(1);
  const client = createAgentDeviceClient({stateDir,session,cwd:stateDir});
  // This worker lives for one immutable connection and dies on disconnect.
  // Resolve only the random session opened by this bridge, never a default.
  const attached=client.sessions.list().then(
    sessions=>sessions.find(item=>(item.address ?? item.name)===session),
    ()=>undefined
  );
  let current;
  process.on('disconnect', () => process.exit());
  process.on('message', async ({id, path, cancel, from, to, target, direction, wheel, text, key, read, system, ref, long, open, link, control, clipboardText}) => {
    if (cancel) {
      if (current?.id === cancel) current.controller.abort();
      return;
    }
    const controller = new AbortController();
    current = {id,controller};
    try {
      const signal=controller.signal;
      if (path) await client.capture.screenshot({path,signal});
      else {
        // Repeating a UDID selector makes the helper enumerate connected devices.
        // Use the private named session only after confirming its exact device.
        const currentSession=await attached;
        const device=currentSession?.device;
        const idOnDevice=target.platform==='ios'
          ? device?.ios?.udid ?? device?.identifiers?.udid ?? currentSession?.identifiers?.udid
          : device?.android?.serial ?? device?.identifiers?.serial ?? currentSession?.identifiers?.serial;
        if(!device || device.platform!==target.platform || device.kind!==(target.kind ?? 'device') ||
            idOnDevice!==(target.udid ?? target.serial)) {
          process.send({id,ok:false,code:'DEVICE_NOT_FOUND'});
          return;
        }
        signal.throwIfAborted();
        const options={signal,noRecord:true};
        if(read==='verify'){
          process.send({id,ok:true});
          return;
        }
        if(read){
          const iosTree=read==='tree' && target.platform==='ios';
          const capture=()=>client.capture.snapshot({...options,forceFull:true,
            ...(iosTree?{observeOnly:true}:{}),...(read==='viewport'?{depth:1}:{})});
          let app, snapshot;
          for(let attempt=0; ; attempt++){
            signal.throwIfAborted();
            const state=read==='tree'?await client.command.appState(options):undefined;
            app=iosTree ? (state?.state==='runningForeground' && state.appBundleId) : state?.package;
            // A cold runner can only return the saved session. An observe-only
            // capture starts the reader without opening the remembered app.
            const cold=iosTree && state?.source==='session' && state.appBundleId;
            if(read==='viewport'||app||cold){
              try {
                snapshot=await capture();
                if(cold && snapshot.observation?.appState==='runningForeground' &&
                   snapshot.observation.activationPerformed===false)app=state.appBundleId;
                if(read==='viewport'||(app && (!snapshot.appBundleId||snapshot.appBundleId===app)))break;
              } catch(error){
                signal.throwIfAborted();
                if(!iosTree || attempt || !/observation.unavailable|app.not.running|foreground/i.test(
                    [error.code,error.details?.reason,error.message].join(' ')))throw error;
              }
            }
            // Two apps can be active during a transition. Retry only the read.
            if(!iosTree || attempt)throw Error('No foreground app');
            await delay(180,undefined,{signal});
          }
          if(read==='tree' && snapshot.truncated)throw Error('Truncated screen');
          const result={app,viewport:snapshot.viewport,nodes:read==='tree'?snapshot.nodes:[]};
          if(Buffer.byteLength(JSON.stringify(result))>4*1024*1024)throw Error('Large snapshot');
          process.send({id,ok:true,result});
          return;
        }
        if(typeof clipboardText==='string'){
          const receipt=await client.command.clipboard({...options,action:'write',text:clipboardText});
          if(receipt?.action!=='write')throw Error('Clipboard write unconfirmed');
        }
        else if(system)await client.command[system](options);
        else if(control==='relaunch'){
          const state=await client.command.appState(options);
          const app=state.platform==='ios' ?
            (state.state==='runningForeground' && state.appBundleId) : state.package;
          if(!app || app==='com.apple.springboard')throw Error('No foreground app');
          await client.apps.open({...options,app,relaunch:true,snapshot:false});
        }
        else if(control==='portrait') await client.command.orientation({...options,orientation:'portrait'});
        else if(control==='landscape') await client.command.orientation({...options,orientation:'landscape-left'});
        else if(control==='appearance') await client.settings.update({...options,setting:'appearance',state:'toggle'});
        else if(control==='shake') await client.command.shake(options);
        else if(control==='lock' || control==='unlock') await client.command.lockScreen({...options,action:control});
        else if(control==='volume-up' || control==='volume-down') await client.command.hardwareButton({...options,button:control});
        else if(control==='action-button') await client.command.actionButton(options);
        else if(open) await client.apps.open({...options,app:open,snapshot:false});
        else if(link) await client.apps.open({...options,app:link,snapshot:false});
        else if(ref) {
          if(long)await client.interactions.longPress({...options,ref,durationMs:800});
          else await client.interactions.press({...options,ref});
        }
        else if(key==='enter'||key==='dismiss') await client.command.keyboard({...options,action:key});
        else if(typeof text==='string')
          await client.interactions.type({...options,text});
        else if(wheel) await client.interactions.gesture({...options,kind:'path',durationMs:wheel.at(-1).offsetMs,samples:wheel});
        else if(direction) await client.interactions.scroll({...options,direction,durationMs:100,postGestureStabilization:false});
        else if(to && target.platform==='ios' && Math.abs(to.y-from.y)>Math.abs(to.x-from.x))
          await client.interactions.pan({...options,...from,dx:to.x-from.x,dy:to.y-from.y,durationMs:100,holdMs:0});
        else if(to) await client.interactions.swipe({...options,from,to,postGestureStabilization:false});
        else await client.interactions.press({...options,...from});
      }
      process.send({id,ok:true});
    } catch (error) {
      // Some daemon versions omit details on an INVALID_ARGS response.
      // Classify locally so no raw screen content crosses the worker boundary.
      const bounds=error.code==='INVALID_ARGS' && /outside the usable area|trajectory does not fit/i.test(error.message);
      process.send({id,ok:false,code:error.code,reason:/device (?:is )?locked|screen locked/i.test(error.message)?'DEVICE_LOCKED':
        /Truncated screen|Large snapshot/.test(error.message)?'SCREEN_INCOMPLETE':
        /No foreground app|observation.unavailable|foreground/i.test([error.code,error.message].join(' '))?'FOREGROUND_UNCONFIRMED':
        /accessibility unavailable/i.test(error.message)?'SCREEN_UNAVAILABLE':
        bounds?'GESTURE_TRAJECTORY_OUT_OF_BOUNDS':/back target_covered/.test(error.message)?'target_covered':/back swipe changed nothing/i.test(error.message)?'BACK_NO_CHANGE':/^back pressed the navigation bar/.test(error.message)?'BACK_UNVERIFIED':error.details?.reason});
    } finally {
      if (current?.id === id) current = undefined;
    }
  });
`;

export class DevicePreview {
  private child?: ChildProcess;
  private unavailable = false;
  constructor(
    private root: string,
    private session: string,
  ) {}

  warm() {
    if (!this.child) this.start();
  }
  private start() {
    const node = nodeBinary();
    if (!node) throw Error('Install Node.js to preview your phone.');
    const child = spawn(
      node,
      ['--input-type=module', '-e', worker, this.root, this.session],
      {
        cwd: toolsPrefix,
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        env: {
          HOME: os.homedir(),
          TMPDIR: os.tmpdir(),
          PATH: toolsPath,
          LANG: 'en_US.UTF-8',
        },
      },
    );
    this.child = child;
    const clear = () => {
      if (this.child === child) this.child = undefined;
    };
    child.once('exit', clear);
    child.on('error', clear);
    return child;
  }

  // The manager serializes captures. A cancelled read must never deliver
  // a late image to a new request or delay a tap behind a slow screenshot.
  async capture(file: string, signal: AbortSignal) {
    if (this.unavailable) return false;
    try {
      await this.dispatch({ path: file }, signal);
      return true;
    } catch {
      signal.throwIfAborted();
      this.unavailable = true;
      this.stop();
      return false;
    }
  }
  async dispatch(request: Dispatch, signal: AbortSignal) {
    signal.throwIfAborted();
    const id = randomUUID();
    const child = this.child ?? this.start();
    const result = await new Promise<Observation | undefined>(
      (resolve, reject) => {
        const finish = (error?: Error, value?: Observation) => {
          clearTimeout(timer);
          signal.removeEventListener('abort', abort);
          child.off('message', receive);
          child.off('exit', failed);
          child.off('error', failed);
          if (error) reject(error);
          else resolve(value);
        };
        const failed = () => finish(Error('Device helper disconnected.'));
        const receive = (reply: {
          id: string;
          ok: boolean;
          code?: string;
          reason?: string;
          result?: Observation;
        }) => {
          if (reply.id !== id) return;
          if (!reply.ok && reply.code === 'DEVICE_NOT_FOUND') this.stop();
          finish(
            reply.ok
              ? undefined
              : Object.assign(Error('Device input failed.'), {
                  stderr: [reply.code, reply.reason].join(' '),
                }),
            reply.result,
          );
        };
        const abort = () => {
          if (child.connected) child.send({ cancel: id }, () => {});
          finish(signal.reason);
        };
        const timer = setTimeout(
          () => {
            if (child.connected) child.send({ cancel: id }, () => {});
            finish(
              Object.assign(Error('Device helper timed out.'), {
                killed: true,
              }),
            );
          },
          'path' in request ? 15000 : 90000,
        );
        child.on('message', receive);
        child.once('exit', failed);
        child.once('error', failed);
        signal.addEventListener('abort', abort, { once: true });
        child.send({ id, ...request }, (error) => {
          if (error) failed();
        });
      },
    );
    signal.throwIfAborted();
    return result;
  }
  stop() {
    this.child?.kill();
    this.child = undefined;
  }
}
