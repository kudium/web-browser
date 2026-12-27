/** @jest-environment node */
import fs from 'fs';
import path from 'path';
import { DevicePreview } from '../main/devicePreview';
import { toolsPrefix } from '../main/deviceSetup';

jest.mock('../main/deviceSetup', () => {
  const os = require('os');
  return {
    toolsPrefix: require('fs').mkdtempSync(
      require('path').join(os.tmpdir(), 'kudium-input-test-'),
    ),
    toolsPath: process.env.PATH,
    nodeBinary: () => process.execPath,
  };
});

const calls = () =>
  fs.readFileSync(path.join(toolsPrefix, 'calls'), 'utf8').trim().split('\n');
const target = { platform: 'ios' as const, udid: 'test-device' };
const from = { x: 100, y: 400 };
const signal = new AbortController().signal;
let preview: DevicePreview;
beforeAll(() => {
  const dir = path.join(toolsPrefix, 'node_modules', 'agent-device');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ type: 'module', main: 'index.js' }),
  );
  fs.writeFileSync(
    path.join(dir, 'index.js'),
    `
 import {appendFileSync} from 'node:fs';
 const record=value=>appendFileSync('calls',value+'\\n');
 export function createAgentDeviceClient({session}){
   let reads=0;
   const states = {
     transition:()=>({state:++reads===1?'runningBackground':'runningForeground'}),
     ambiguous:()=>({state:'runningBackground'}),
     cold:()=>({source:'session'}),
     truncated:()=>({state:'runningForeground'}),
     mismatch:()=>({state:'runningForeground'}),
   };
   const interaction=name=>async opts=>{
     if (!opts.noRecord || opts.udid || opts.serial || !opts.signal)throw Error('unexpected dispatch');
     record(name);
   };
   return {
     apps:{open:async opts=>{if(opts.snapshot!==false || !['org.example.app','kuditrust://referral/test'].includes(opts.app))throw Error();await interaction(opts.relaunch?'relaunch':'open')(opts)}},
     sessions:{list:async()=>{record('session');return [...Object.keys(states).map(address=>({address,device:{platform:'ios',kind:'device',ios:{udid:'test-device'}}})),{address:'test-android',device:{platform:'android',kind:'device',android:{serial:'test-device'}}},{address:'test-sim',device:{platform:'ios',kind:'simulator',ios:{udid:'test-device'}}},{address:'test-session',device:{platform:'ios',kind:'device',ios:{udid:'test-device'}}}]}},
     capture:{snapshot:async opts=>{if(!opts.forceFull || !opts.noRecord)throw Error();if(states[session] && !opts.observeOnly)throw Error('read can activate');
       record('snapshot');return {truncated:session==='truncated',appBundleId:session==='mismatch'?'app.other':'org.example.app',
       observation:{appState:'runningForeground',activationPerformed:false},viewport:{width:390,height:844},nodes:[{ref:'@e1'}]}}},
     command:{clipboard:async opts=>{
       if(opts.action!=='write'||opts.text!=='Hello\\nworld')throw Error('unexpected clipboard call');
       await interaction('clipboard-write')(opts);
       return {action:'write',textLength:11};
     },hardwareButton:interaction('volume'),orientation:interaction('rotate'),appState:async()=>{record('appstate');return {platform:'ios',... (states[session]?.()??{state:'runningForeground'}),appBundleId:'org.example.app'}},home:interaction('home'),keyboard:opts=>interaction(opts.action==='dismiss'?'dismiss':'keyboard')(opts)},interactions:{gesture:interaction('gesture'),type:interaction('type'),pan:interaction('pan'),swipe:interaction('swipe'),press:interaction('press'),scroll:interaction('scroll')}
   };
 }`,
  );
});
beforeEach(() => {
  fs.writeFileSync(path.join(toolsPrefix, 'calls'), '');
  preview = new DevicePreview(toolsPrefix, 'test-session');
});
afterEach(() => preview.stop());
afterAll(() => fs.rmSync(toolsPrefix, { force: true, recursive: true }));
it('validates the selected phone once and reuses the worker for manual gestures', async () => {
  await preview.dispatch({ target, from }, signal);
  await preview.dispatch({ target, from, to: { x: 110, y: 220 } }, signal);
  await preview.dispatch({ target, from, to: { x: 250, y: 406 } }, signal);
  await preview.dispatch({ target, direction: 'up' }, signal);
  await preview.dispatch(
    {
      target,
      wheel: [
        { point: from, offsetMs: 0 },
        { point: { x: 100, y: 200 }, offsetMs: 96 },
      ],
    },
    signal,
  );
  await preview.dispatch({ target, text: 'wifi' }, signal);
  await preview.dispatch({ target, key: 'enter' }, signal);
  expect(calls()).toEqual([
    'session',
    'press',
    'pan',
    'swipe',
    'scroll',
    'gesture',
    'type',
    'keyboard',
  ]);
});
it('refuses input for another phone without any dispatch', async () => {
  await expect(
    preview.dispatch({ target: { ...target, udid: 'other' }, from }, signal),
  ).rejects.toMatchObject({
    stderr: expect.stringContaining('DEVICE_NOT_FOUND'),
  });
  expect(calls()).toEqual(['session']);
});
it('does not guess when the named session is missing', async () => {
  preview = new DevicePreview(toolsPrefix, 'other');
  await expect(preview.dispatch({ target, from }, signal)).rejects.toThrow();
  expect(calls()).toEqual(['session']);
});

it('requires the exact device kind even if the session identifier matches', async () => {
  preview = new DevicePreview(toolsPrefix, 'test-sim');
  await preview.dispatch(
    { target: { ...target, kind: 'simulator' }, from },
    signal,
  );
  await expect(
    preview.dispatch({ target, from }, signal),
  ).rejects.toMatchObject({
    stderr: expect.stringContaining('DEVICE_NOT_FOUND'),
  });
  expect(calls()).toEqual(['session', 'press']);
});

it('uses the same verified worker for fresh screen reads, reference taps and system controls', async () => {
  expect(
    await preview.dispatch({ target, read: 'viewport' }, signal),
  ).toMatchObject({ viewport: { width: 390, height: 844 }, nodes: [] });
  expect(
    await preview.dispatch({ target, read: 'tree' }, signal),
  ).toMatchObject({ app: 'org.example.app', nodes: [{ ref: '@e1' }] });
  await preview.dispatch({ target, ref: '@e1' }, signal);
  await preview.dispatch({ target, system: 'home' }, signal);
  await preview.dispatch({ target, open: 'org.example.app' }, signal);
  expect(calls()).toEqual([
    'session',
    'snapshot',
    'appstate',
    'snapshot',
    'press',
    'home',
    'open',
  ]);
});

it('relaunches only the app in front and sends extra controls through the same worker', async () => {
  await preview.dispatch({ target, control: 'relaunch' }, signal);
  await preview.dispatch({ target, control: 'landscape' }, signal);
  await preview.dispatch({ target, control: 'volume-up' }, signal);
  expect(calls()).toEqual([
    'session',
    'appstate',
    'relaunch',
    'rotate',
    'volume',
  ]);
});

it('sends a link and keyboard dismissal through the verified Android session', async () => {
  preview = new DevicePreview(toolsPrefix, 'test-android');
  const android = { platform: 'android' as const, serial: 'test-device' };
  await preview.dispatch(
    { target: android, link: 'kuditrust://referral/test' },
    signal,
  );
  await preview.dispatch({ target: android, key: 'dismiss' }, signal);
  expect(calls()).toEqual(['session', 'open', 'dismiss']);
});

it.each(['transition', 'cold'])(
  'recovers a %s iPhone reader without opening an app',
  async (session) => {
    preview = new DevicePreview(toolsPrefix, session);
    expect(
      await preview.dispatch({ target, read: 'tree' }, signal),
    ).toMatchObject({ app: 'org.example.app' });
    expect(calls()).toEqual([
      'session',
      'appstate',
      ...(session === 'transition' ? ['appstate'] : []),
      'snapshot',
    ]);
  },
);
it.each([
  ['ambiguous', 'FOREGROUND_UNCONFIRMED', 0],
  ['mismatch', 'FOREGROUND_UNCONFIRMED', 2],
  ['truncated', 'SCREEN_INCOMPLETE', 1],
] as const)(
  'withholds an %s iPhone read and bounds retries',
  async (session, reason, count) => {
    preview = new DevicePreview(toolsPrefix, session);
    await expect(
      preview.dispatch({ target, read: 'tree' }, signal),
    ).rejects.toMatchObject({ stderr: expect.stringContaining(reason) });
    expect(calls().filter((c) => c === 'snapshot')).toHaveLength(count);
    expect(calls().filter((c) => c === 'appstate')).toHaveLength(
      session === 'truncated' ? 1 : 2,
    );
    expect(calls()).not.toContain('open');
  },
);

it.each([
  ['test-session', target],
  ['test-android', { platform: 'android' as const, serial: 'test-device' }],
] as const)('writes text without reading or typing on %s', async (session, device) => {
  preview = new DevicePreview(toolsPrefix, session);
  await preview.dispatch({ target: device, clipboardText: 'Hello\nworld' }, signal);
  expect(calls()).toEqual(['session', 'clipboard-write']);
});
