import { randomBytes } from 'crypto';
import {
  defaultSyncSettings,
  validateSyncSettings,
  cloudSyncStatus,
} from '../browser/cloudSync';
import { buildSyncSnapshot, validateIncomingSnapshot } from '../main/sync/snapshot';
import { encryptSyncRecord, decryptSyncRecord } from '../main/sync/encryption';
import { defaultPreferences } from '../browser/preferences';

it('preserves single-tab favorite preferences in account continuity and rejects invalid values', () => {
  const snapshot=buildSyncSnapshot({continuity:true,settings:defaultSyncSettings(),deviceId:'device',
    apps:[{id:'tab',sessionId:'group',spaceId:'default',name:'Reference',url:'https://example.test',icon:'',tabFavorite:true,favoriteOrder:2,tabFavoriteOrder:0}],
    spaces:[],preferences:defaultPreferences,now:1});
  expect(validateIncomingSnapshot(snapshot).workspace?.apps[0].tabFavorite).toBe(true);
  expect(validateIncomingSnapshot(snapshot).workspace?.apps[0]).toMatchObject({ favoriteOrder: 2, tabFavoriteOrder: 0 });
  for (const value of [-1, 0.5, '1']) {
    const malformed=JSON.parse(JSON.stringify(snapshot));malformed.workspace.apps[0].tabFavoriteOrder=value;
    expect(()=>validateIncomingSnapshot(malformed)).toThrow('Invalid synced Favorites order');
  }
  const invalid=JSON.parse(JSON.stringify(snapshot));invalid.workspace.apps[0].tabFavorite='true';
  expect(()=>validateIncomingSnapshot(invalid)).toThrow('Invalid synced tab settings');
});

it('defaults to account sync with all categories and validates saved choices', () => {
  expect(defaultSyncSettings('darwin')).toMatchObject({
    enabled: true,
    provider: 'kudiumbrowser',
    icloud: false,
  });
  expect(defaultSyncSettings('win32').provider).toBe('kudiumbrowser');
  const defaults = defaultSyncSettings();
  expect(() =>
    validateSyncSettings({
      ...defaults,
      categories: { ...defaults.categories, passwords: 'yes' },
    })
  ).toThrow('Invalid');
  expect(() =>
    validateSyncSettings({
      ...defaults,
      enabled: true,
      categories: {
        workspace: false,
        openTabs: false,
        preferences: false,
        notes: false,
        passwords: false,
      },
    })
  ).toThrow('Select at least');
  expect(() =>
    validateSyncSettings({ ...defaults, endpoint: 'http://attacker' })
  ).toThrow('Invalid');
  expect(
    cloudSyncStatus({ ...defaults, enabled: true }, 'darwin')
  ).toMatchObject({
    connected: false,
    state: 'setup-required',
    lastSyncedAt: null,
  });
});
it('exports only selected portable data, excluding login tokens, local paths and private tabs', () => {
  const apps = [
    {
      id: 'app',
      sessionId: 'account',
      name: 'Mail',
      url: 'https://example.com/home',
      extensionInstallTarget: 'SECRET',
      cookies: 'SECRET',
    },
    {
      id: 'private',
      name: 'PRIVATE',
      url: 'https://private.example',
      private: true,
    },
    { id: 'local', name: 'LOCAL', url: 'file:///SECRET' },
    {
      id: 'embedded',
      name: 'EMBEDDED',
      url: 'https://user:SECRET@example.com',
    },
  ].map((app) => ({ icon: '', ...app }));
  const input = {
    settings: { ...defaultSyncSettings(), enabled: true },
    deviceId: 'device',
    apps,
    spaces: [],
    preferences: { ...defaultPreferences, downloadDirectory: '/SECRET' },
    currentUrls: { app: 'https://example.com/current' },
    now: 123,
  };
  const snapshot = buildSyncSnapshot(input);
  const json = JSON.stringify(snapshot);
  expect(json).not.toContain('SECRET');
  expect(json).not.toContain('PRIVATE');
  expect(json).not.toContain('LOCAL');
  expect(json).not.toContain('downloadDirectory');
  expect(json).not.toContain('cloudSync');
  expect(json).not.toContain('permissions');
  expect(snapshot.openTabs).toEqual([
    {
      id: 'app',
      sessionId: 'account',
      spaceId: 'default',
      title: 'Mail',
      url: 'https://example.com/current',
    },
  ]);
  const selected = buildSyncSnapshot({
    ...input,
    settings: {
      ...input.settings,
      categories: { workspace: false, openTabs: true, preferences: false },
    },
  });
  expect(selected.workspace).toBeUndefined();
  expect(selected.preferences).toBeUndefined();
  expect(() =>
    buildSyncSnapshot({
      ...input,
      settings: { ...defaultSyncSettings(), enabled: false },
    })
  ).toThrow('disabled');
  expect(() =>
    buildSyncSnapshot({ ...input, deviceId: '../partition' })
  ).toThrow('ID');
});
it('encrypts with independent nonces and rejects tampering, metadata substitution and wrong keys', () => {
  const key = randomBytes(32);
  const value = { url: 'https://example.com/private', title: '🔐 Private' };
  const record = encryptSyncRecord(value, key, 'record');
  const another = encryptSyncRecord(value, key, 'record');
  expect(record.nonce).not.toBe(another.nonce);
  expect(JSON.stringify(record)).not.toContain('Private');
  expect(decryptSyncRecord(record, key)).toEqual(value);
  expect(() =>
    decryptSyncRecord({ ...record, recordId: 'other' }, key)
  ).toThrow('Unable to decrypt');
  expect(() => decryptSyncRecord({ ...record, keyVersion: 2 }, key)).toThrow(
    'Unable to decrypt'
  );
  expect(() =>
    decryptSyncRecord(
      { ...record, tag: Buffer.alloc(16).toString('base64') },
      key
    )
  ).toThrow('Unable to decrypt');
  expect(() => decryptSyncRecord(record, randomBytes(32))).toThrow(
    'Unable to decrypt'
  );
  expect(() => encryptSyncRecord(value, Buffer.alloc(16), 'record')).toThrow(
    '256-bit'
  );
});

it('preserves legacy provider opt-outs and supports both choices independently', () => {
  const categories = {
    workspace: true,
    openTabs: true,
    preferences: true,
    notes: false,
    passwords: false,
  };
  expect(
    validateSyncSettings({
      enabled: false,
      provider: 'kudiumbrowser',
      categories,
    })
  ).toMatchObject({ enabled: false, icloud: false, categories });
  expect(
    validateSyncSettings({ enabled: true, provider: 'icloud', categories })
  ).toMatchObject({
    enabled: false,
    provider: 'kudiumbrowser',
    icloud: true,
    categories,
  });
  expect(
    validateSyncSettings({ ...defaultSyncSettings(), icloud: true })
  ).toMatchObject({ enabled: true, icloud: true });
  expect(Object.values(defaultSyncSettings().categories).every(Boolean)).toBe(
    true
  );
  expect(() =>
    validateSyncSettings({ ...defaultSyncSettings(), icloud: 'yes' })
  ).toThrow('Invalid');
});

it('bounds exported labels without changing local titles or splitting surrogate pairs', () => {
  const title = 'x'.repeat(255) + '🐈' + 'x'.repeat(300);
  const app = { id: 'tab', sessionId: 'group', name: title, sessionName: title, sessionSlug: title, customName: title, url: 'https://example.com', icon: '' };
  const snapshot = validateIncomingSnapshot(buildSyncSnapshot({ settings: defaultSyncSettings(), deviceId: 'device', apps: [app], spaces: [], preferences: defaultPreferences, now: 1 }));
  expect(app.name).toBe(title);
  expect(snapshot.workspace?.apps[0].name).toBe('x'.repeat(255));
  expect(snapshot.workspace?.apps[0].sessionName).toBe('x'.repeat(255));
  expect(snapshot.openTabs?.[0].title).toBe('x'.repeat(255));
});

it('syncs ambient settings and rejects extra data or out-of-range intensity', () => {
  const ambient={intensity:65,sidebar:true,frame:true,toolbar:false,smooth:true};
  const snapshot=buildSyncSnapshot({settings:defaultSyncSettings(),deviceId:'device',apps:[],
    spaces:[{id:'work',name:'Work',folders:[],color:'iris',ambient}],preferences:defaultPreferences,now:1});
  expect(validateIncomingSnapshot(snapshot).workspace?.spaces[0].ambient).toEqual(ambient);
  for(const invalid of [{...ambient,intensity:110},{...ambient,frame:'on'},{...ambient,left:'#112233'}]){
    const bad=JSON.parse(JSON.stringify(snapshot));
    bad.workspace.spaces[0].ambient=invalid;
    expect(()=>validateIncomingSnapshot(bad)).toThrow('Invalid ambient');
  }
});

it('syncs auto tidy only as a boolean space preference', () => {
  const snapshot=buildSyncSnapshot({settings:defaultSyncSettings(),deviceId:'device',apps:[],
    spaces:[{id:'work',name:'Work',folders:[],color:'iris',autoTidyTabs:true}],preferences:defaultPreferences,now:1});
  expect(validateIncomingSnapshot(snapshot).workspace?.spaces[0].autoTidyTabs).toBe(true);
  const bad=JSON.parse(JSON.stringify(snapshot));
  bad.workspace.spaces[0].autoTidyTabs='yes';
  expect(()=>validateIncomingSnapshot(bad)).toThrow('Invalid auto tidy');
});
