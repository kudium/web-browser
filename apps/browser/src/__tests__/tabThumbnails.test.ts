import { TabThumbnailCache, captureTabThumbnail } from '../main/tabThumbnails';
import { tabThumbnailIdentity } from '../browser/tabThumbnails';

const image = 'data:image/jpeg;base64,ZmFrZQ==';
const flush = () => new Promise(resolve => setTimeout(resolve, 0));
const job = (id: string, capture = jest.fn().mockResolvedValue(image)) => ({id,identity:`profile-${id}`,capture,isCurrent:()=>true});

test('shared native capture bounds the viewport and encoding without waking a page', async () => {
  const jpeg = jest.fn(() => Buffer.from('image'));
  const resize = jest.fn(() => ({ toJPEG: jpeg }));
  let destroyed = false;
  const capturePage = jest.fn(async () => ({ isEmpty: () => false, resize }));
  const view = { getBounds: () => ({width:4096,height:3000}), webContents: {isDestroyed: () => destroyed,capturePage} };
  expect(await captureTabThumbnail(view as any)).toMatch(/^data:image\/jpeg;base64,/);
  expect(capturePage).toHaveBeenCalledWith({x:0,y:0,width:2048,height:1152},{stayHidden:true,stayAwake:false});
  expect(resize).toHaveBeenCalledWith({width:320,quality:'good'});
  expect(jpeg).toHaveBeenCalledWith(65);
  capturePage.mockImplementationOnce(async () => { destroyed = true; return {isEmpty: () => false,resize}; });
  expect(await captureTabThumbnail(view as any)).toBeUndefined();
  await captureTabThumbnail(view as any);
  expect(capturePage).toHaveBeenCalledTimes(2);
});

test('defaults to disabled and only captures requested live tabs, with a per-tab cooldown', async () => {
  let now = 0;
  const emit = jest.fn(), cache = new TabThumbnailCache(emit,{now:()=>now});
  const request = job('a');
  cache.request(request); await flush(); expect(request.capture).not.toHaveBeenCalled();
  cache.setEnabled(true); cache.request(request); await flush();
  expect(cache.snapshots()).toEqual([{id:'a',identity:'profile-a',image}]);
  cache.request(request); await flush(); expect(request.capture).toHaveBeenCalledTimes(1);
  now=5001; cache.request(request); await flush(); expect(request.capture).toHaveBeenCalledTimes(2);
  // A sleeping tab receives no capture requests; its last frame remains cached.
  expect(cache.cached('a')?.image).toBe(image);
  cache.dispose(); expect(cache.snapshots()).toEqual([]);
});

test('keeps one native capture in flight and rejects results after its budget', async () => {
  let now = 0, resolve!: (value: string) => void;
  const first=job('a',jest.fn(()=>new Promise<string>(done=>{resolve=done;})));
  const second=job('b');
  const cache=new TabThumbnailCache(jest.fn(),{now:()=>now});
  cache.setEnabled(true);cache.request(first);cache.request(second);await flush();
  expect(first.capture).toHaveBeenCalledTimes(1);expect(second.capture).not.toHaveBeenCalled();
  now=1600;resolve(image);await flush();
  expect(cache.cached('a')).toBeUndefined();expect(second.capture).toHaveBeenCalledTimes(1);
  expect(cache.cached('b')?.image).toBe(image);
});

test('invalidated, locked, closed or disabled tabs cannot publish stale frames', async () => {
  let resolve!: (value: string) => void;
  const emit=jest.fn(),cache=new TabThumbnailCache(emit);
  cache.setEnabled(true);cache.request(job('a',jest.fn(()=>new Promise<string>(done=>{resolve=done;}))));await flush();
  cache.invalidate('a');resolve(image);await flush();expect(cache.cached('a')).toBeUndefined();
  cache.request(job('b'));await flush();cache.setEnabled(false);
  expect(emit).toHaveBeenLastCalledWith([{id:'b'}]);expect(cache.snapshots()).toEqual([]);
  cache.setEnabled(true);cache.request({...job('c'),isCurrent:()=>false});await flush();expect(cache.cached('c')).toBeUndefined();
});

test('bounds stored images and queued jobs and publishes cache evictions', async () => {
  const emit=jest.fn(),cache=new TabThumbnailCache(emit,{maxEntries:2,maxBytes:200});cache.setEnabled(true);
  for(const id of ['a','b','c']) {cache.request(job(id));await flush();}
  expect(cache.snapshots().map(frame=>frame.id)).toEqual(['b','c']);
  expect(emit).toHaveBeenLastCalledWith([{id:'c',identity:'profile-c',image},{id:'a'}]);
  const oversize=job('large',jest.fn().mockResolvedValue('data:image/jpeg;base64,'+'a'.repeat(65537)));
  cache.request(oversize);await flush();expect(cache.cached('large')).toBeUndefined();
  cache.dispose();
  const byteBound=new TabThumbnailCache(jest.fn(),{maxBytes:80});byteBound.setEnabled(true);
  byteBound.request(job('a'));await flush();byteBound.request(job('b'));await flush();
  expect(byteBound.snapshots().map(frame=>frame.id)).toEqual(['b']);
});

test('coalesces queued captures for a tab and isolates profile and origin identities', async () => {
  let resolve!: (value: string) => void;
  const cache=new TabThumbnailCache(jest.fn());cache.setEnabled(true);
  cache.request(job('busy',jest.fn(()=>new Promise<string>(done=>{resolve=done;}))));await flush();
  const old=job('a'),latest=job('a');cache.request(old);cache.request(latest);resolve(image);await flush();
  expect(old.capture).not.toHaveBeenCalled();expect(latest.capture).toHaveBeenCalledTimes(1);
  expect(tabThumbnailIdentity('one','https://example.com/a')).toBe(tabThumbnailIdentity('one','https://example.com/b'));
  expect(tabThumbnailIdentity('one','https://example.com')).not.toBe(tabThumbnailIdentity('two','https://example.com'));
  expect(tabThumbnailIdentity('one','https://example.com')).not.toBe(tabThumbnailIdentity('one','https://other.test'));
  expect(tabThumbnailIdentity('one','about:blank')).toBeUndefined();
});
