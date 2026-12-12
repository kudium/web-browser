/** @jest-environment node */
import { EventEmitter } from 'events';
import { AIControllerSessions } from '../main/aiControllerSessions';
import { cancelPageIdleRequest, getPageIdleState, pageIdleOptions, reloadPageIfIdle, trackPageIdle, type PageIdleSnapshot } from '../main/pageIdle';

let serial = 0;
function fixture() {
  let focused = false, loading = false, audible = false, destroyed = false;
  const page = Object.assign(new EventEmitter(), {
    mainFrame: {},
    isDestroyed: () => destroyed,
    isFocused: () => focused,
    isLoading: () => loading,
    isCurrentlyAudible: () => audible,
    getURL: () => 'https://example.test/dashboard',
    executeJavaScriptInIsolatedWorld: jest.fn().mockResolvedValue(''),
    reload: jest.fn(), focus: jest.fn(),
  });
  const snapshot: PageIdleSnapshot = { tabId: 'idle-' + ++serial, visible: false, edited: false, media: false, downloads: false, dialog: false };
  trackPageIdle(page as never, () => snapshot);
  jest.advanceTimersByTime(2000);
  return { page, snapshot, native: (next: {focused?:boolean;loading?:boolean;audible?:boolean;destroyed?:boolean}) => {
    focused = next.focused ?? focused; loading = next.loading ?? loading; audible = next.audible ?? audible; destroyed = next.destroyed ?? destroyed;
  }, state: () => getPageIdleState(page as never, 1000), reload: (authorized = () => true) => reloadPageIfIdle(page as never, 1000, 'request', 'hook', authorized) };
}
beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(100000); });
afterEach(() => { jest.useRealTimers(); });

it('validates intervals, refuses unavailable pages, and reads native state without DOM probes', () => {
  expect(pageIdleOptions(undefined)).toEqual({idleMs:60000});
  for (const idleMs of [0, 999, 1800001, 1.5, '1000']) expect(() => pageIdleOptions({idleMs})).toThrow('idleMs');
  expect(() => pageIdleOptions({tabId:'other'})).toThrow();
  const f = fixture(); expect(f.state()).toMatchObject({idle:true,idleForMs:2000,reasons:[]});
  expect(f.page.executeJavaScriptInIsolatedWorld).not.toHaveBeenCalled();
  expect(getPageIdleState({} as never,1000)).toMatchObject({idle:false,reasons:['unavailable']});
});
it.each(['visible','edited','media','downloads','dialog'] as const)('blocks native %s state', key => {
  const f = fixture(); f.snapshot[key] = true;
  expect(f.state().idle).toBe(false);expect(f.state().idleForMs).toBe(0);
});
it.each(['focused','loading','audible'] as const)('blocks contents %s state', key => {
  const f = fixture(); f.native({[key]:true}); expect(f.state().idle).toBe(false);
});
it.each(['before-input-event','before-mouse-event','focus','blur','did-start-navigation'])('resets the quiet interval on %s', event => {
  const f = fixture(); f.page.emit(event, {}, {type:event==='before-input-event'?'keyDown':'mouseDown'});
  expect(f.state()).toMatchObject({idle:false,reasons:['recent-activity']});
  jest.advanceTimersByTime(1000);expect(f.state().idle).toBe(true);
});
it('uses real AI claims across coordinators, and waits after the final release', () => {
  const f = fixture();const one = new AIControllerSessions(()=>({}),()=>{}), two = new AIControllerSessions(()=>({}),()=>{});
  one.claim(f.snapshot.tabId,'one');two.claim(f.snapshot.tabId,'two');
  expect(f.state().reasons).toContain('ai-active');
  one.release('one');expect(f.state().reasons).toContain('ai-active');
  two.release('two');expect(f.state().reasons).toEqual(['recent-activity']);
  jest.advanceTimersByTime(1000);expect(f.state().idle).toBe(true);
});
it('dispatches one guarded reload without focusing or overriding beforeunload', async () => {
  const f = fixture();const blocked = jest.fn();f.page.on('will-prevent-unload',blocked);
  await expect(f.reload()).resolves.toEqual({requested:true,reason:null});
  expect(f.page.reload).toHaveBeenCalledTimes(1);expect(f.page.focus).not.toHaveBeenCalled();
  expect(f.page.listeners('will-prevent-unload')).toEqual([blocked]);
  await expect(f.reload()).resolves.toEqual({requested:false,reason:'reload-cooldown'});
});
it.each(['unsaved-edits','upload','media','dialog','page-unresponsive'])('does not reload after a %s DOM probe', async reason => {
  const f=fixture();f.page.executeJavaScriptInIsolatedWorld.mockResolvedValue(reason);
  await expect(f.reload()).resolves.toEqual({requested:false,reason});expect(f.page.reload).not.toHaveBeenCalled();
});
it.each([null,undefined,false,0,{}])('rejects an invalid DOM probe result %p', async reason => {
  const f=fixture();f.page.executeJavaScriptInIsolatedWorld.mockResolvedValue(reason);
  await expect(f.reload()).resolves.toEqual({requested:false,reason:'page-unresponsive'});
  expect(f.page.reload).not.toHaveBeenCalled();
});
it.each(['ai','user','scope','navigation','close','cancel'])('rechecks %s changes while the probe is pending', async change => {
  const f=fixture();let finish!: (value:string)=>void;
  f.page.executeJavaScriptInIsolatedWorld.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  let allowed=true;const request=f.reload(()=>allowed);const ai=new AIControllerSessions(()=>({}),()=>{});
  if(change==='ai')ai.claim(f.snapshot.tabId,'agent');
  if(change==='user')f.page.emit('before-input-event',{}, {type:'keyDown'});
  if(change==='scope')allowed=false;
  if(change==='navigation')f.page.mainFrame={};
  if(change==='close')f.native({destroyed:true});
  if(change==='cancel')cancelPageIdleRequest(f.page as never,'hook','request');
  finish('');expect((await request).requested).toBe(false);expect(f.page.reload).not.toHaveBeenCalled();ai.release('agent');
});
it('bounds probes and ignores late completion', async () => {
  const f=fixture();let finish!: (value:string)=>void;
  f.page.executeJavaScriptInIsolatedWorld.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  const request=f.reload();jest.advanceTimersByTime(100);
  await expect(request).resolves.toEqual({requested:false,reason:'page-unresponsive'});
  finish('');await Promise.resolve();expect(f.page.reload).not.toHaveBeenCalled();
});
it('keeps cancellation private to the issuing hook', async () => {
  const f=fixture();let finish!: (value:string)=>void;
  f.page.executeJavaScriptInIsolatedWorld.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  const request=f.reload();cancelPageIdleRequest(f.page as never,'other-hook','request');
  finish('');expect((await request).requested).toBe(true);
});
