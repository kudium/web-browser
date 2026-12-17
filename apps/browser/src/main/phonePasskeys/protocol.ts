/**
 * The client half of CTAP 2.2 hybrid transport ("use your phone").
 *
 * The QR code gives the phone a one-time public key and secret. The phone proves
 * it is nearby with an encrypted Bluetooth advertisement, then both sides meet at
 * the phone vendor's relay and run Noise_KNpsk0. The relay only sees ciphertext.
 * Wire details follow Chromium's device/fido/cable implementation.
 */
import {
  createCipheriv,
  createDecipheriv,
  createECDH,
  createHash,
  createHmac,
  ECDH,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'crypto';
import { encodeCbor } from './cbor';

const RELAYS = ['cable.ua5v.com', 'cable.auth.com'];
const CURVE = 'prime256v1';
const POINT_BYTES = 65;
export const ADVERT_BYTES = 20;

const DERIVED = { eidKey: 1, tunnelId: 2, psk: 3 } as const;

function derive(
  secret: Uint8Array,
  nonce: Uint8Array,
  type: keyof typeof DERIVED,
  length: number,
) {
  const info = Buffer.alloc(4);
  info.writeUInt32LE(DERIVED[type]);
  return Buffer.from(hkdfSync('sha256', secret, nonce, info, length));
}

const sha256 = (...parts: Uint8Array[]) => {
  const hash = createHash('sha256');
  for (const part of parts) hash.update(part);
  return hash.digest();
};

/** Seven bytes become 17 digits, so a QR code can use a compact mode. */
export function bytesToDigits(input: Uint8Array) {
  const widths = [0, 3, 5, 8, 10, 13, 15, 17];
  let digits = '';
  for (let i = 0; i < input.length; i += 7) {
    const chunk = input.subarray(i, i + 7);
    let value = BigInt(0);
    for (let n = chunk.length - 1; n >= 0; n--)
      value = value * BigInt(256) + BigInt(chunk[n]);
    digits += value.toString().padStart(widths[chunk.length], '0');
  }
  return digits;
}

export function relayDomain(id: number) {
  if (id < 256) return RELAYS[id];
  const input = Buffer.alloc(31);
  input.write('caBLEv2 tunnel server domain', 0, 'ascii');
  input.writeUInt16LE(id, 28);
  let value = sha256(input).readBigUInt64LE(0);
  const tld = ['com', 'org', 'net', 'info'][Number(value % BigInt(4))];
  value /= BigInt(4);
  let name = '';
  while (value) {
    name += 'abcdefghijklmnopqrstuvwxyz234567'[Number(value % BigInt(32))];
    value /= BigInt(32);
  }
  return `cable.${name}.${tld}`;
}

export interface PhoneAdvert {
  relay: string;
  psk: Buffer;
}

/** One QR code: a fresh key and secret that are never reused or stored. */
export class PhoneInvitation {
  readonly identity = createECDH(CURVE);

  private readonly secret = randomBytes(16);

  constructor(private readonly operation: 'get' | 'create') {
    this.identity.generateKeys();
  }

  code(now = Date.now()) {
    const contents = encodeCbor(
      new Map<number, any>([
        [0, this.identity.getPublicKey(null, 'compressed')],
        [1, this.secret],
        [2, RELAYS.length],
        [3, Math.floor(now / 1000)],
        // Kudium does not remember phones between requests.
        [4, false],
        [5, this.operation === 'create' ? 'mc' : 'ga'],
      ]),
    );
    return `FIDO:/${bytesToDigits(contents)}`;
  }

  /** Returns the connection details only for the phone that scanned this code. */
  readAdvert(advert: Uint8Array): PhoneAdvert | undefined {
    if (advert.length !== ADVERT_BYTES) return undefined;
    const keys = derive(this.secret, Buffer.alloc(0), 'eidKey', 64);
    const block = advert.subarray(0, 16);
    const tag = createHmac('sha256', keys.subarray(32)).update(block).digest();
    if (!timingSafeEqual(tag.subarray(0, 4), advert.subarray(16)))
      return undefined;
    const cipher = createDecipheriv('aes-256-ecb', keys.subarray(0, 32), null);
    cipher.setAutoPadding(false);
    const eid = Buffer.concat([cipher.update(block), cipher.final()]);
    const domain = relayDomain(eid.readUInt16LE(14));
    if (eid[0] !== 0 || !domain) return undefined;
    const tunnel = derive(this.secret, Buffer.alloc(0), 'tunnelId', 16);
    const hex = (bytes: Buffer) => bytes.toString('hex').toUpperCase();
    return {
      relay: `wss://${domain}/cable/connect/${hex(eid.subarray(11, 14))}/${hex(tunnel)}`,
      psk: derive(this.secret, eid, 'psk', 32),
    };
  }
}

function seal(
  key: Uint8Array,
  nonce: Uint8Array,
  data: Uint8Array,
  aad: Uint8Array,
) {
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(aad);
  return Buffer.concat([
    cipher.update(data),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}

function open(
  key: Uint8Array,
  nonce: Uint8Array,
  data: Uint8Array,
  aad: Uint8Array,
) {
  if (data.length < 16) throw new Error('Encrypted message is too short');
  const cipher = createDecipheriv('aes-256-gcm', key, nonce, {
    authTagLength: 16,
  });
  cipher.setAAD(aad);
  cipher.setAuthTag(data.subarray(data.length - 16));
  return Buffer.concat([
    cipher.update(data.subarray(0, data.length - 16)),
    cipher.final(),
  ]);
}

/** Noise symmetric state, https://noiseprotocol.org/noise.html */
export class NoiseState {
  private chainingKey: Buffer;

  private hash: Buffer;

  private key: Buffer = Buffer.alloc(32);

  private counter = 0;

  constructor(name: string) {
    this.chainingKey = Buffer.alloc(32);
    this.chainingKey.write(name, 'ascii');
    this.hash = this.chainingKey;
  }

  private expand(input: Uint8Array, count: number) {
    const output = Buffer.from(
      hkdfSync('sha256', input, this.chainingKey, Buffer.alloc(0), 32 * count),
    );
    return Array.from({ length: count }, (_, i) =>
      output.subarray(i * 32, (i + 1) * 32),
    );
  }

  private setKey(key: Buffer) {
    this.key = key;
    this.counter = 0;
  }

  private nonce() {
    const nonce = Buffer.alloc(12);
    nonce.writeUInt32BE(this.counter++, 0);
    return nonce;
  }

  mixHash(data: Uint8Array) {
    this.hash = sha256(this.hash, data);
  }

  mixKey(input: Uint8Array) {
    const [chainingKey, key] = this.expand(input, 2);
    this.chainingKey = chainingKey;
    this.setKey(key);
  }

  mixKeyAndHash(input: Uint8Array) {
    const [chainingKey, hash, key] = this.expand(input, 3);
    this.chainingKey = chainingKey;
    this.mixHash(hash);
    this.setKey(key);
  }

  encryptAndHash(data: Uint8Array) {
    const output = seal(this.key, this.nonce(), data, this.hash);
    this.mixHash(output);
    return output;
  }

  decryptAndHash(data: Uint8Array) {
    const output = open(this.key, this.nonce(), data, this.hash);
    this.mixHash(data);
    return output;
  }

  /** The first key encrypts messages from the initiator. */
  trafficKeys() {
    return this.expand(Buffer.alloc(0), 2);
  }
}

/** Messages after the handshake: padded to 32 bytes, with strict ordering. */
export class PhoneCipher {
  private sent = 0;

  private received = 0;

  constructor(
    private readonly readKey: Buffer,
    private readonly writeKey: Buffer,
  ) {}

  private static nonce(counter: number) {
    if (counter >= 1 << 24) throw new Error('Too many messages');
    const nonce = Buffer.alloc(12);
    nonce.writeUInt32BE(counter, 8);
    return nonce;
  }

  encrypt(message: Uint8Array) {
    const padded = Buffer.alloc((message.length + 32) & ~31);
    padded.set(message);
    padded[padded.length - 1] = padded.length - message.length - 1;
    return seal(
      this.writeKey,
      PhoneCipher.nonce(this.sent++),
      padded,
      Buffer.alloc(0),
    );
  }

  decrypt(message: Uint8Array) {
    const padded = open(
      this.readKey,
      PhoneCipher.nonce(this.received),
      message,
      Buffer.alloc(0),
    );
    this.received++;
    const padding = padded[padded.length - 1];
    if (!padded.length || padding + 1 > padded.length)
      throw new Error('Invalid message padding');
    return padded.subarray(0, padded.length - padding - 1);
  }
}

export class PhoneHandshake {
  private readonly noise = new NoiseState('Noise_KNpsk0_P256_AESGCM_SHA256');

  private readonly ephemeral = createECDH(CURVE);

  constructor(
    private readonly identity: ECDH,
    private readonly psk: Uint8Array,
  ) {}

  start() {
    this.noise.mixHash(Buffer.from([1]));
    this.noise.mixHash(this.identity.getPublicKey());
    this.noise.mixKeyAndHash(this.psk);
    const point = this.ephemeral.generateKeys();
    this.noise.mixHash(point);
    this.noise.mixKey(point);
    return Buffer.concat([point, this.noise.encryptAndHash(Buffer.alloc(0))]);
  }

  finish(response: Uint8Array) {
    if (response.length !== POINT_BYTES + 16)
      throw new Error('Invalid handshake response');
    const point = response.subarray(0, POINT_BYTES);
    // computeSecret rejects points outside the curve.
    this.noise.mixHash(point);
    this.noise.mixKey(point);
    this.noise.mixKey(this.ephemeral.computeSecret(point));
    this.noise.mixKey(this.identity.computeSecret(point));
    this.noise.decryptAndHash(response.subarray(POINT_BYTES));
    const [write, read] = this.noise.trafficKeys();
    return new PhoneCipher(read, write);
  }
}
