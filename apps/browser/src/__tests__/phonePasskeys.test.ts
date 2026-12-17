/** @jest-environment node */
import { createPublicKey, randomBytes, verify } from 'crypto';
import { EventEmitter } from 'events';
import { AddressInfo } from 'net';
import { WebSocketServer } from 'ws';
import {
  b64,
  none,
  sha,
  SimulatedPhone,
} from '../../.erb/scripts/simulated-phone';
import { decodeCbor, encodeCbor } from '../main/phonePasskeys/cbor';
import { askPhone } from '../main/phonePasskeys/connection';
import {
  bytesToDigits,
  PhoneInvitation,
  relayDomain,
} from '../main/phonePasskeys/protocol';
import {
  phoneRequestSchema,
  relyingPartyId,
} from '../main/phonePasskeys/webauthn';

const ORIGIN = 'https://accounts.example.com';
const getRequest = (phone: SimulatedPhone, extra = {}) =>
  phoneRequestSchema.parse({
    operation: 'get',
    challenge: b64('challenge'),
    rpId: 'example.com',
    allow: [b64(randomBytes(32)), b64(phone.credentialId)],
    userVerification: 'required',
    ...extra,
  });
const createRequest = (extra = {}) =>
  phoneRequestSchema.parse({
    operation: 'create',
    challenge: b64('challenge'),
    rpId: 'example.com',
    rpName: 'Example',
    userId: b64('user'),
    userName: 'alice',
    userDisplayName: 'Alice',
    algorithms: [-8, -7],
    exclude: [],
    residentKey: 'required',
    userVerification: 'preferred',
    credProps: true,
    ...extra,
  });

const servers: WebSocketServer[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.clients.forEach((client) => client.terminate());
    server.close();
  }
});

async function connect(
  phone: SimulatedPhone,
  request: any,
  {
    signal = new AbortController().signal,
    connected = jest.fn(),
    typed = true,
  } = {},
) {
  const invitation = new PhoneInvitation(request.operation);
  phone.scan(invitation.code());
  const advert = invitation.readAdvert(phone.advert())!;
  expect(new URL(advert.relay).pathname).toBe(phone.path());
  const events = new EventEmitter();
  const server = new WebSocketServer({
    port: 0,
    handleProtocols: (offered) =>
      offered.has('fido.cable') ? 'fido.cable' : false,
  });
  servers.push(server);
  server.on('connection', (socket) => {
    let channel: ReturnType<SimulatedPhone['accept']> | undefined;
    if (phone.signal) socket.send(Buffer.from([0]));
    socket.on('message', (data: Buffer) => {
      if (!channel) {
        channel = phone.accept(data);
        socket.send(channel.reply);
        const info = encodeCbor(
          new Map<number, any>([
            [1, ['FIDO_2_0']],
            [3, new Uint8Array(16)],
            [
              4,
              new Map([
                ['rk', true],
                ['uv', true],
              ]),
            ],
          ]),
        );
        socket.send(channel.write(phone.greeting(info)));
        return;
      }
      const message = channel.read(data);
      if (typed && message[0] === 0) {
        events.emit('shutdown');
        return;
      }
      if (phone.updateFirst)
        socket.send(
          channel.write(
            Buffer.concat([Buffer.from([2]), encodeCbor(new Map())]),
          ),
        );
      const reply = phone.answer(typed ? message.subarray(1) : message);
      socket.send(
        channel.write(typed ? Buffer.concat([Buffer.from([1]), reply]) : reply),
      );
    });
  });
  await new Promise((resolve) => server.once('listening', resolve));
  const shutdown = new Promise((resolve) => events.once('shutdown', resolve));
  const relay = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const result = askPhone(
    invitation,
    { ...advert, relay },
    request,
    ORIGIN,
    signal,
    connected,
  );
  return { result, shutdown, connected };
}

it('matches Chromium known answers for relay names and code digits', () => {
  expect(relayDomain(0)).toBe('cable.ua5v.com');
  expect(relayDomain(1)).toBe('cable.auth.com');
  expect(relayDomain(2)).toBeUndefined();
  expect(relayDomain(266)).toBe('cable.wufkweyy3uaxb.com');
  expect(bytesToDigits(Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 255]))).toBe(
    '00000000000000001255',
  );
});

it('describes the request in a fresh code each time', () => {
  const phone = new SimulatedPhone();
  const map = phone.scan(new PhoneInvitation('create').code(1_700_000_000_000));
  expect([2, 3, 4, 5].map((key) => map.get(key))).toEqual([
    2,
    1_700_000_000,
    false,
    'mc',
  ]);
  expect(new PhoneInvitation('get').code()).not.toBe(
    new PhoneInvitation('get').code(),
  );
});

it('recognizes only the phone that scanned this code', () => {
  const phone = new SimulatedPhone();
  const invitation = new PhoneInvitation('get');
  phone.scan(invitation.code());
  const advert = phone.advert();
  expect(invitation.readAdvert(advert)).toBeDefined();
  expect(new PhoneInvitation('get').readAdvert(advert)).toBeUndefined();
  advert[3] ^= 1;
  expect(invitation.readAdvert(advert)).toBeUndefined();
  expect(invitation.readAdvert(advert.subarray(1))).toBeUndefined();
});

it('signs in with a phone and produces a signature the website can verify', async () => {
  const phone = new SimulatedPhone();
  phone.signal = true;
  phone.updateFirst = true;
  const { result, shutdown, connected } = await connect(
    phone,
    getRequest(phone),
  );
  const answer = await result;
  expect(connected).toHaveBeenCalledTimes(1);
  expect(answer.id).toBe(b64(phone.credentialId));
  expect(answer.userHandle).toBe(b64('user'));
  const client = Buffer.from(answer.clientDataJSON, 'base64url');
  expect(JSON.parse(client.toString())).toEqual({
    type: 'webauthn.get',
    challenge: b64('challenge'),
    origin: ORIGIN,
    crossOrigin: false,
  });
  expect(
    verify(
      'sha256',
      Buffer.concat([
        Buffer.from(answer.authenticatorData, 'base64url'),
        sha(client),
      ]),
      phone.keys.publicKey,
      Buffer.from(answer.signature!, 'base64url'),
    ),
  ).toBe(true);
  expect(phone.seen[0][1].get(5)).toEqual(new Map([['uv', true]]));
  await shutdown;
});

it('creates a passkey without passing device attestation to the website', async () => {
  const phone = new SimulatedPhone();
  const answer = await (await connect(phone, createRequest())).result;
  const attestation = decodeCbor(
    Buffer.from(answer.attestationObject!, 'base64url'),
  ) as Map<string, any>;
  expect(attestation.get('fmt')).toBe('none');
  expect(attestation.get('attStmt').size).toBe(0);
  expect(b64(attestation.get('authData'))).toBe(answer.authenticatorData);
  expect(answer).toMatchObject({ publicKeyAlgorithm: -7, residentKey: true });
  expect(
    createPublicKey({
      key: Buffer.from(answer.publicKey!, 'base64url'),
      type: 'spki',
      format: 'der',
    }).equals(phone.keys.publicKey),
  ).toBe(true);
  expect(phone.seen[0][1].get(7)).toEqual(
    new Map([
      ['rk', true],
      ['uv', true],
    ]),
  );
});

it('works with older phones that pad their greeting', async () => {
  const phone = new SimulatedPhone();
  phone.greeting = (info) => {
    const map = encodeCbor(new Map([[1, new Uint8Array(info)]]));
    const padded = Buffer.alloc(512);
    map.copy(padded);
    padded.writeUInt16LE(512 - 2 - map.length, 510);
    return padded;
  };
  const { result } = await connect(phone, getRequest(phone), { typed: false });
  expect((await result).id).toBe(b64(phone.credentialId));
});

it.each([
  [
    'another website',
    (r: Buffer) => {
      r[r.indexOf(sha(Buffer.from('example.com')))] ^= 1;
      return r;
    },
    'invalid',
  ],
  [
    'an unverified user',
    (r: Buffer) => {
      r[r.indexOf(sha(Buffer.from('example.com'))) + 32] = 1;
      return r;
    },
    'invalid',
  ],
  ['malformed data', () => Buffer.from([0, 0xbf]), 'invalid'],
  ['an empty reply', () => none, 'invalid'],
  ['no passkey', () => Buffer.from([0x2e]), 'no-passkey'],
  ['a declined request', () => Buffer.from([0x27]), 'declined'],
  ['an existing passkey', () => Buffer.from([0x19]), 'exists'],
])('rejects an answer with %s', async (_name, change, reason) => {
  const phone = new SimulatedPhone();
  phone.change = change as any;
  const { result } = await connect(phone, getRequest(phone));
  await expect(result).rejects.toMatchObject({ reason });
});

it('rejects a passkey the website did not ask for', async () => {
  const phone = new SimulatedPhone();
  const { result } = await connect(
    phone,
    getRequest(phone, { allow: [b64(randomBytes(16))] }),
  );
  await expect(result).rejects.toMatchObject({ reason: 'invalid' });
});

it('rejects an imposter that did not scan the code', async () => {
  const phone = new SimulatedPhone();
  const accept = phone.accept.bind(phone);
  phone.accept = (hello) => {
    const channel = accept(hello);
    channel.reply[80] ^= 1;
    return channel;
  };
  const { result } = await connect(phone, getRequest(phone));
  await expect(result).rejects.toMatchObject({ reason: 'connection' });
});

it('stops when the request is canceled on this Mac', async () => {
  const phone = new SimulatedPhone();
  const controller = new AbortController();
  const { result } = await connect(phone, getRequest(phone), {
    signal: controller.signal,
    connected: jest.fn(() => controller.abort(new Error('left'))),
  });
  await expect(result).rejects.toThrow('left');
});

it.each([
  ['https://accounts.google.com', 'google.com', 'google.com'],
  ['https://accounts.google.com', undefined, 'accounts.google.com'],
  ['https://example.com', 'accounts.example.com', undefined],
  ['https://example.com', 'example.org', undefined],
  ['https://badexample.com', 'example.com', undefined],
  ['https://shop.example.co.uk', 'co.uk', undefined],
  ['https://alice.github.io', 'github.io', undefined],
  ['https://example.com', 'com', undefined],
  ['https://example.com', 'example.com:443', undefined],
  ['https://example.com', '', undefined],
  ['https://192.168.1.4', undefined, undefined],
  ['http://example.com', 'example.com', undefined],
  ['http://localhost:3000', 'localhost', 'localhost'],
  ['http://localhost:3000', 'example.com', undefined],
])('checks the claim of %s to %s', (origin, requested, expected) => {
  expect(relyingPartyId(origin, requested)).toBe(expected);
});

it('rejects malformed page requests and CBOR', () => {
  const phone = new SimulatedPhone();
  for (const extra of [
    { challenge: '' },
    { challenge: '!' },
    { allow: Array(65).fill('AA') },
    { operation: 'delete' },
  ])
    expect(() => getRequest(phone, extra)).toThrow();
  for (const bad of [
    [],
    [0x5a, 255, 255, 255, 255],
    [0x9a, 255, 255, 255, 255],
    [0xbf],
    [0xa2, 1, 1, 1, 1],
    [1, 1],
    Array(20).fill(0x81),
  ])
    expect(() => decodeCbor(Uint8Array.from(bad))).toThrow();
  const value = new Map<any, any>([
    [-1, 'x'],
    [1, [true, null, 65536, 4294967296]],
    ['id', 24],
  ]);
  expect(decodeCbor(encodeCbor(value))).toEqual(value);
});
