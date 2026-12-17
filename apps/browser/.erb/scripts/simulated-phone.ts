/**
 * A phone for tests. Shared by the Jest suite and phone-passkey-smoke.cjs.
 */
import assert from 'node:assert/strict';
import {
  createCipheriv,
  createDecipheriv,
  createECDH,
  createHash,
  createHmac,
  ECDH as ECDHKey,
  generateKeyPairSync,
  hkdfSync,
  type KeyObject,
  randomBytes,
  sign,
} from 'node:crypto';
import { decodeCbor, encodeCbor } from '../../src/main/phonePasskeys/cbor';

export const none = Buffer.alloc(0);
export const b64 = (value: Uint8Array | string) =>
  Buffer.from(value as any).toString('base64url');
export const sha = (...parts: Uint8Array[]) =>
  createHash('sha256').update(Buffer.concat(parts)).digest();

/**
 * The phone's half of the protocol, written from the specification with its own
 * key schedule so a shared mistake in the client code cannot hide here.
 */
export class SimulatedPhone {
  readonly keys = generateKeyPairSync('ec', { namedCurve: 'P-256' });

  readonly credentialId = randomBytes(16);

  seen: any[] = [];

  change: (reply: Buffer) => Buffer = (reply) => reply;

  greeting = (info: Buffer) =>
    encodeCbor(
      new Map<number, any>([
        [1, info],
        [3, ['ctap', 'dc']],
      ]),
    );

  signal = false;

  updateFirst = false;

  scan(code: string) {
    assert(code.startsWith('FIDO:/'));
    const sizes: Record<number, number> = {
      3: 1,
      5: 2,
      8: 3,
      10: 4,
      13: 5,
      15: 6,
      17: 7,
    };
    const out: number[] = [];
    for (let rest = code.slice(6); rest; rest = rest.slice(17)) {
      const part = rest.slice(0, 17);
      let value = BigInt(part);
      for (let i = 0; i < sizes[part.length]; i++) {
        out.push(Number(value % BigInt(256)));
        value /= BigInt(256);
      }
      assert.equal(value, BigInt(0));
    }
    const map = decodeCbor(Uint8Array.from(out)) as Map<number, any>;
    this.identity = Buffer.from(
      ECDHKey.convertKey(
        map.get(0),
        'prime256v1',
        undefined,
        undefined,
        'uncompressed',
      ) as Buffer,
    );
    this.secret = Buffer.from(map.get(1));
    return map;
  }

  identity!: Buffer;

  secret!: Buffer;

  private derive(type: number, salt: Uint8Array, length: number) {
    return Buffer.from(
      hkdfSync(
        'sha256',
        this.secret,
        salt,
        Uint8Array.from([type, 0, 0, 0]),
        length,
      ),
    );
  }

  eid = Buffer.concat([Buffer.from([0]), randomBytes(13), Buffer.from([0, 0])]);

  advert() {
    const keys = this.derive(1, none, 64);
    const cipher = createCipheriv(
      'aes-256-ecb',
      keys.subarray(0, 32),
      null,
    ).setAutoPadding(false);
    const block = Buffer.concat([cipher.update(this.eid), cipher.final()]);
    const tag = createHmac('sha256', keys.subarray(32)).update(block).digest();
    return Buffer.concat([block, tag.subarray(0, 4)]);
  }

  path() {
    return `/cable/connect/${this.eid.subarray(11, 14).toString('hex').toUpperCase()}/${this.derive(2, none, 16).toString('hex').toUpperCase()}`;
  }

  accept(hello: Buffer) {
    const seal = (key: Buffer, nonce: Buffer, data: Buffer, aad: Buffer) => {
      const c = createCipheriv('aes-256-gcm', key, nonce).setAAD(aad);
      return Buffer.concat([c.update(data), c.final(), c.getAuthTag()]);
    };
    const open = (key: Buffer, nonce: Buffer, data: Buffer, aad: Buffer) => {
      const d = createDecipheriv('aes-256-gcm', key, nonce).setAAD(aad);
      d.setAuthTag(data.subarray(-16));
      return Buffer.concat([d.update(data.subarray(0, -16)), d.final()]);
    };
    const kdf = (ck: Buffer, ikm: Buffer, n: number) => {
      const prk = createHmac('sha256', ck).update(ikm).digest();
      const out: Buffer[] = [];
      for (let i = 1; i <= n; i++)
        out.push(
          createHmac('sha256', prk)
            .update(Buffer.concat([out[i - 2] || none, Buffer.from([i])]))
            .digest(),
        );
      return out;
    };
    const zero = Buffer.alloc(12);
    const point = hello.subarray(0, 65);
    let ck = Buffer.alloc(32);
    ck.write('Noise_KNpsk0_P256_AESGCM_SHA256');
    let h = sha(sha(ck, Buffer.from([1])), this.identity);
    const [ck1, mixed] = kdf(ck, this.derive(3, this.eid, 32), 3);
    h = sha(sha(h, mixed), point);
    let k: Buffer;
    [ck, k] = kdf(ck1, point, 2) as any;
    assert.equal(open(k, zero, hello.subarray(65), h).length, 0);
    h = sha(h, hello.subarray(65));
    const ephemeral = createECDH('prime256v1');
    const mine = ephemeral.generateKeys();
    h = sha(h, mine);
    [ck] = kdf(ck, mine, 2) as any;
    [ck] = kdf(ck, ephemeral.computeSecret(point), 2) as any;
    [ck, k] = kdf(ck, ephemeral.computeSecret(this.identity), 2) as any;
    const tag = seal(k, zero, none, h);
    const [read, write] = kdf(ck, none, 2);
    let received = 0;
    let sent = 0;
    const nonce = (n: number) => {
      const value = Buffer.alloc(12);
      value.writeUInt32BE(n, 8);
      return value;
    };
    return {
      reply: Buffer.concat([mine, tag]),
      read: (data: Buffer) => {
        const plain = open(read, nonce(received++), data, none);
        assert.equal(plain.length % 32, 0);
        return plain.subarray(0, plain.length - 1 - plain[plain.length - 1]);
      },
      write: (data: Buffer) => {
        const size = Math.ceil((data.length + 1) / 32) * 32;
        const plain = Buffer.concat([data, Buffer.alloc(size - data.length)]);
        plain[size - 1] = size - data.length - 1;
        return seal(write, nonce(sent++), plain, none);
      },
    };
  }

  answer(command: Buffer) {
    const body = decodeCbor(command.subarray(1)) as Map<number, any>;
    this.seen.push([command[0], body]);
    const creating = command[0] === 1;
    const rpId = creating ? body.get(2).get('id') : body.get(1);
    const jwk = this.keys.publicKey.export({ format: 'jwk' });
    const key = encodeCbor(
      new Map<number, any>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, new Uint8Array(Buffer.from(jwk.x!, 'base64url'))],
        [-3, new Uint8Array(Buffer.from(jwk.y!, 'base64url'))],
      ]),
    );
    const authData = Buffer.concat([
      sha(Buffer.from(rpId)),
      Buffer.from([creating ? 0x5d : 0x1d, 0, 0, 0, 0]),
      ...(creating
        ? [Buffer.alloc(16, 7), Buffer.from([0, 16]), this.credentialId, key]
        : []),
    ]);
    const reply = creating
      ? new Map<number, any>([
          [1, 'packed'],
          [2, authData],
          [3, new Map([['device', 'model']])],
        ])
      : new Map<number, any>([
          [
            1,
            new Map<string, any>([
              ['id', this.credentialId],
              ['type', 'public-key'],
            ]),
          ],
          [2, authData],
          [
            3,
            sign(
              'sha256',
              Buffer.concat([authData, body.get(2)]),
              this.keys.privateKey as KeyObject,
            ),
          ],
          [4, new Map([['id', Buffer.from('user')]])],
        ]);
    return this.change(Buffer.concat([Buffer.from([0]), encodeCbor(reply)]));
  }
}
