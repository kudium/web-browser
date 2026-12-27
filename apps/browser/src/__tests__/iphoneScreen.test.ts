/** @jest-environment node */
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { DeviceStream } from '../main/deviceStream';
import { iphoneControl, screenRequest } from '../main/iphoneScreen';

jest.mock('electron', () => ({ app: {}, systemPreferences: {} }));
jest.mock('../main/iphoneConnection', () => ({
  readIphoneTunnel: async () => '::1',
}));

const serial = '00008150-ABCDEF';
const token = 'a'.repeat(32);
let home: string, server: net.Server, received: string, phone: net.Socket;

beforeEach(async () => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-screen-'));
  jest.spyOn(os, 'homedir').mockReturnValue(home);
  received = '';
  server = net.createServer((socket) => {
    phone = socket;
    socket.on('data', (data) => (received += data));
    socket.on('error', () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, '::1', resolve));
});
afterEach(async () => {
  phone?.destroy();
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(home, { recursive: true, force: true });
  jest.restoreAllMocks();
});
const lease = (more = {}) => {
  const dir = path.join(home, '.agent-device/apple-runner/leases');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, serial + '.json'),
    JSON.stringify({
      deviceId: serial,
      ownerStateDir: '/state',
      port: (server.address() as net.AddressInfo).port,
      runnerToken: token,
      ...more,
    }),
  );
};
const until = async (done: () => boolean) => {
  while (!done()) await new Promise((resolve) => setTimeout(resolve, 5));
};
const picture = (text: string) => {
  const bytes = Buffer.concat([
    Buffer.from('KDVJ'),
    Buffer.alloc(20),
    Buffer.from(text),
  ]);
  const header = Buffer.alloc(12);
  [bytes.length, 589, 1280].forEach((n, i) => header.writeUInt32BE(n, i * 4));
  return Buffer.concat([header, bytes]);
};

it('reads Wi-Fi pictures, answers each one and stops with the phone', async () => {
  lease();
  const { signal } = new AbortController();
  const stream = (await DeviceStream.phone(serial, '/state', signal))!;
  await until(() => received.endsWith(screenRequest));
  expect(received).toContain('X-Agent-Device-Runner-Token: ' + token);
  const answers = () => received.split(screenRequest)[1];
  phone.write(Buffer.concat([picture('one'), picture('two')]));
  await until(() => answers() === '..');
  const frame = (await stream.read(signal))!;
  expect([frame.width, frame.height]).toEqual([589, 1280]);
  expect(Number(frame.bytes.readBigUInt64BE(16))).toBeGreaterThan(1e12);
  expect(stream.still()!.toString()).toBe('two');
  expect(stream.wireless).toBe(true);
  phone.destroy();
  await until(() => stream.closed);
  expect(stream.still()).toBeUndefined();
});

it.each([
  ['HTTP/1.1 200 OK', 'com.example.app', { app: 'com.example.app' }],
  ['HTTP/1.1 200 OK', '', {}],
  ['HTTP/1.1 200 OK', 'bad app; id', {}],
  ['HTTP/1.1 409 Conflict', '', undefined],
  ['HTTP/1.1 400 Bad Request', '{}', undefined],
])('sends a manual control once and reads %s %s', async (status, app, done) => {
  lease();
  const { signal } = new AbortController();
  const control = {
    command: 'kudiumOpen' as const,
    url: 'myapp://caf\u00e9',
  };
  const result = iphoneControl(serial, '/state', signal, control);
  const body = JSON.stringify(control);
  await until(() => received.endsWith(body));
  expect(received).toContain('Content-Length: ' + Buffer.byteLength(body));
  phone.end(status + '\r\nConnection: close\r\n\r\n' + app);
  expect(await result).toEqual(done);
  expect(received.split(body)).toHaveLength(2);
});
it('does not send a manual control without its own session', async () => {
  lease({ ownerStateDir: '/other' });
  const { signal } = new AbortController();
  expect(
    await iphoneControl(serial, '/state', signal, {
      command: 'kudiumAppearance',
    }),
  ).toBeUndefined();
  expect(received).toBe('');
});

it('closes when an older runner answers with an error instead', async () => {
  lease();
  const { signal } = new AbortController();
  const stream = (await DeviceStream.phone(serial, '/state', signal))!;
  await until(() => !!received);
  phone.write('HTTP/1.1 400 Bad Request\r\n\r\n{}');
  await until(() => stream.closed);
});

it.each([
  ['another session', { ownerStateDir: '/other' }],
  ['another phone', { deviceId: 'other' }],
  ['a bad port', { port: 0 }],
  ['an unsafe token', { runnerToken: 'x\r\nHost: other' }],
])('does not use a control session from %s', async (_name, more) => {
  lease(more);
  const { signal } = new AbortController();
  expect(await DeviceStream.phone(serial, '/state', signal)).toBeUndefined();
  expect(received).toBe('');
});
