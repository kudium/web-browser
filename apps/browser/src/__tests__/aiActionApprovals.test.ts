/** @jest-environment node */
import fs from 'fs';
import path from 'path';
import os from 'os';
import { AIActionApprovals } from '../main/aiActionApprovals';

let file: string;
beforeEach(() => {
  file = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), 'actions-')),
    'actions.bin',
  );
});
afterEach(() =>
  fs.rmSync(path.dirname(file), { recursive: true, force: true }),
);

const storage = {
  isEncryptionAvailable: () => true,
  encryptString: (text: string) => Buffer.from(text),
  decryptString: (bytes: Buffer) => bytes.toString(),
};
const grant = {
  key: 'a'.repeat(64),
  title: 'x.com · Click “Post”',
  detail: 'Connector · Socials',
  privateContext: false,
};
const open = (adapter = storage) =>
  new AIActionApprovals(file, adapter, jest.fn());

it('removes only affected decisions and keeps unrelated approvals across reloads', () => {
  const store = open();
  store.remember({ ...grant, clientId: 'one' });
  store.remember({
    ...grant,
    clientId: 'two',
    key: 'b'.repeat(64),
    privateContext: true,
  });
  store.remember({ ...grant, key: 'c'.repeat(64), chatId: 'chat' });
  store.invalidate('private');
  expect(open().list()).toHaveLength(2);
  store.invalidate({ clientId: 'one' });
  expect(open().covers(grant.key)).toBe(false);
  expect(open().covers('c'.repeat(64))).toBe(true);
  store.revoke('all');
  expect(open().list()).toEqual([]);
});

it('fails closed on unavailable secure storage, corrupt files and failed saves', () => {
  const unavailable = open({ ...storage, isEncryptionAvailable: () => false });
  expect(unavailable.covers(grant.key)).toBe(false);
  expect(() => unavailable.remember(grant)).toThrow();
  expect(fs.existsSync(file)).toBe(false);
  const failing = open({
    ...storage,
    encryptString: () => {
      throw new Error('Failed');
    },
  });
  expect(() => failing.remember(grant)).toThrow();
  expect(failing.covers(grant.key)).toBe(false);
  fs.writeFileSync(file, 'broken');
  expect(open().covers(grant.key)).toBe(false);
  expect(() => open().list()).toThrow();
  open().revoke('all');
  expect(open().list()).toEqual([]);
});

it('keeps the original revoke ID for concurrent saves and rejects a stale approval after revocation', () => {
  const store = open();
  const decision = {
    ...grant,
    review: 'post',
    owner: 'connector',
    permission: 'interact' as const,
    site: 'site',
  };
  const pending = store.beginReview(decision);
  const other = store.beginReview({ ...decision, review: 'sort' });
  store.remember(decision);
  const [saved] = store.list();
  store.remember(decision);
  expect(store.list()).toEqual([saved]);
  store.revoke(saved.id);
  expect(() => pending.assertCurrent()).toThrow();
  expect(() => other.assertCurrent()).not.toThrow();
  expect(() => other.assertCurrent(true)).toThrow();
  pending.dispose();
  other.dispose();
  expect(open().list()).toEqual([]);
  store.remember(grant);
  expect(store.list()[0].id).not.toBe(saved.id);
  expect(() => store.revoke(saved.id)).toThrow();
});

it('defers targeted revocation without losing unrelated decisions across a locked restart', () => {
  const store = open();
  store.remember({ ...grant, clientId: 'one' });
  store.remember({ ...grant, key: 'b'.repeat(64), clientId: 'two' });
  store.remember({ ...grant, key: 'c'.repeat(64), chatId: 'chat' });
  const original = fs.readFileSync(file);
  const locked = open({ ...storage, isEncryptionAvailable: () => false });
  locked.invalidate({ clientId: 'one' });
  locked.invalidate({ chatId: 'chat' });
  expect(locked.covers(grant.key)).toBe(false);
  expect(fs.readFileSync(file)).toEqual(original);
  expect(fs.readFileSync(file + '.revoked', 'utf8')).not.toMatch(
    /one|chat|x\.com/,
  );
  const restored = open();
  expect(restored.covers(grant.key)).toBe(false);
  expect(restored.covers('b'.repeat(64))).toBe(true);
  expect(restored.covers('c'.repeat(64))).toBe(false);
  expect(open().list()).toHaveLength(1);
  expect(fs.existsSync(file + '.revoked')).toBe(false);
});

it('retries a failed selective write before allowing any matching action', () => {
  const store = open();
  store.remember({ ...grant, privateContext: true });
  store.remember({ ...grant, key: 'b'.repeat(64) });
  const failing = open({
    ...storage,
    encryptString: () => {
      throw new Error('locked');
    },
  });
  failing.invalidate('private');
  expect(failing.covers(grant.key)).toBe(false);
  expect(open().covers(grant.key)).toBe(false);
  expect(open().covers('b'.repeat(64))).toBe(true);
});

it('allows explicit revoke all while secure storage is locked', () => {
  open().remember(grant);
  const locked = open({ ...storage, isEncryptionAvailable: () => false });
  locked.invalidate({ clientId: 'one' });
  locked.revoke('all');
  expect(locked.list()).toEqual([]);
  expect(open().list()).toEqual([]);
});

it('keeps an unrelated pending decision valid during a client change', () => {
  const store = open();
  const pending = store.beginReview({ ...grant, clientId: 'one' });
  store.invalidate({ clientId: 'other' });
  store.invalidate('private');
  expect(() => pending.assertCurrent()).not.toThrow();
  store.invalidate({ clientId: 'one' });
  expect(() => pending.assertCurrent()).toThrow();
  pending.dispose();
});
