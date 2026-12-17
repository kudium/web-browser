/**
 * WebAuthn client work that Chromium does for its own authenticators: check the
 * website's claim to an RP ID, build the client data and validate the answer.
 * Every request comes from a page and every answer from a phone. Trust neither.
 */
import { createHash, createPublicKey } from 'crypto';
import { getDomain } from 'tldts';
import { z } from 'zod';
import { type CborValue, decodeCborMap, encodeCbor, readCbor } from './cbor';

const bytes = (min: number, max: number) =>
  z
    .string()
    .max(Math.ceil((max * 4) / 3) + 4)
    .regex(/^[A-Za-z0-9_-]*$/)
    .transform((value) => new Uint8Array(Buffer.from(value, 'base64url')))
    .refine((value) => value.length >= min && value.length <= max);
const verification = z.enum(['required', 'preferred', 'discouraged']);
const credentialIds = z.array(bytes(1, 1023)).max(64);

export const phoneRequestSchema = z.discriminatedUnion('operation', [
  z.object({
    operation: z.literal('get'),
    challenge: bytes(1, 4096),
    rpId: z.string().max(253).optional(),
    allow: credentialIds,
    userVerification: verification,
  }),
  z.object({
    operation: z.literal('create'),
    challenge: bytes(1, 4096),
    rpId: z.string().max(253).optional(),
    rpName: z.string().max(512),
    userId: bytes(1, 64),
    userName: z.string().max(512),
    userDisplayName: z.string().max(512),
    algorithms: z.array(z.number().int()).min(1).max(32),
    exclude: credentialIds,
    residentKey: verification,
    userVerification: verification,
    credProps: z.boolean(),
  }),
]);
export type PhoneRequest = z.infer<typeof phoneRequestSchema>;

/** Serialized for the page, which turns it into a PublicKeyCredential. */
export interface PhoneCredential {
  id: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature?: string;
  userHandle?: string;
  attestationObject?: string;
  publicKey?: string;
  publicKeyAlgorithm?: number;
  residentKey?: boolean;
}

export type PhoneFailure =
  | 'bluetooth-off'
  | 'bluetooth-denied'
  | 'bluetooth-unavailable'
  | 'connection'
  | 'no-passkey'
  | 'exists'
  | 'declined'
  | 'unsupported'
  | 'invalid';

export class PhonePasskeyError extends Error {
  constructor(readonly reason: PhoneFailure) {
    super(`Phone passkey failed: ${reason}`);
  }
}

const base64url = (value: Uint8Array) =>
  Buffer.from(value).toString('base64url');
const sha256 = (value: Uint8Array) =>
  createHash('sha256').update(value).digest();

/** An RP ID is the website's host, or a parent domain that can be registered. */
export function relyingPartyId(origin: string, requested?: string) {
  const { hostname, protocol } = new URL(origin);
  const rpId = requested ?? hostname;
  if (hostname === 'localhost' || protocol !== 'https:')
    return hostname === 'localhost' && rpId === 'localhost' ? rpId : undefined;
  // Also rejects IP addresses, which have no registrable domain.
  if (!getDomain(rpId, { allowPrivateDomains: true })) return undefined;
  if (!/^[a-z0-9.-]+$/.test(rpId)) return undefined;
  return rpId === hostname || hostname.endsWith(`.${rpId}`) ? rpId : undefined;
}

export interface PreparedRequest {
  clientDataJSON: Buffer;
  rpId: string;
  residentKey: boolean;
  userVerification: boolean;
  command: Buffer;
}

function phoneOptions(info: Uint8Array) {
  let options: CborValue | undefined;
  try {
    options = decodeCborMap(info).get(4);
  } catch {
    throw new PhonePasskeyError('invalid');
  }
  return (name: string) => options instanceof Map && options.get(name) === true;
}

const descriptor = (id: Uint8Array) =>
  new Map<string, CborValue>([
    ['id', id],
    ['type', 'public-key'],
  ]);

export function prepareRequest(
  request: PhoneRequest,
  origin: string,
  phoneInfo: Uint8Array,
): PreparedRequest {
  const rpId = relyingPartyId(origin, request.rpId);
  if (!rpId) throw new PhonePasskeyError('invalid');
  const supports = phoneOptions(phoneInfo);
  const clientDataJSON = Buffer.from(
    JSON.stringify({
      type: `webauthn.${request.operation}`,
      challenge: base64url(request.challenge),
      origin,
      crossOrigin: false,
    }),
  );
  const userVerification =
    request.userVerification !== 'discouraged' && supports('uv');
  if (request.userVerification === 'required' && !userVerification)
    throw new PhonePasskeyError('unsupported');
  const options = new Map<string, CborValue>();
  if (userVerification) options.set('uv', true);
  const hash = new Uint8Array(sha256(clientDataJSON));
  let residentKey = false;
  let body: Map<number, CborValue>;
  if (request.operation === 'get') {
    body = new Map<number, CborValue>([
      [1, rpId],
      [2, hash],
    ]);
    if (request.allow.length) body.set(3, request.allow.map(descriptor));
    if (options.size) body.set(5, options);
  } else {
    residentKey = request.residentKey !== 'discouraged' && supports('rk');
    if (request.residentKey === 'required' && !residentKey)
      throw new PhonePasskeyError('unsupported');
    if (residentKey) options.set('rk', true);
    body = new Map<number, CborValue>([
      [1, hash],
      [
        2,
        new Map<string, CborValue>([
          ['id', rpId],
          ['name', request.rpName],
        ]),
      ],
      [
        3,
        new Map<string, CborValue>([
          ['id', request.userId],
          ['name', request.userName],
          ['displayName', request.userDisplayName],
        ]),
      ],
      [
        4,
        request.algorithms.map(
          (alg) =>
            new Map<string, CborValue>([
              ['alg', alg],
              ['type', 'public-key'],
            ]),
        ),
      ],
    ]);
    if (request.exclude.length) body.set(5, request.exclude.map(descriptor));
    if (options.size) body.set(7, options);
  }
  return {
    clientDataJSON,
    rpId,
    residentKey,
    userVerification,
    command: Buffer.concat([
      Buffer.from([request.operation === 'get' ? 0x02 : 0x01]),
      encodeCbor(body),
    ]),
  };
}

const CTAP_FAILURES: Record<number, PhoneFailure> = {
  0x19: 'exists',
  0x26: 'unsupported', // No requested algorithm
  0x27: 'declined',
  0x2b: 'unsupported',
  0x2c: 'unsupported',
  0x2d: 'declined',
  0x2e: 'no-passkey',
  0x2f: 'declined',
  0x3a: 'declined',
};

function publicKeyInfo(key: Map<number | string, CborValue>) {
  const part = (label: number) => {
    const value = key.get(label);
    if (!(value instanceof Uint8Array)) throw new Error('Invalid public key');
    return base64url(value);
  };
  const type = key.get(1);
  let jwk: Record<string, string>;
  if (type === 2) {
    const crv = (
      { 1: 'P-256', 2: 'P-384', 3: 'P-521' } as Record<number, string>
    )[key.get(-1) as number];
    if (!crv) throw new Error('Invalid public key');
    jwk = { kty: 'EC', crv, x: part(-2), y: part(-3) };
  } else if (type === 3) jwk = { kty: 'RSA', n: part(-1), e: part(-2) };
  else if (type === 1 && key.get(-1) === 6)
    jwk = { kty: 'OKP', crv: 'Ed25519', x: part(-2) };
  else throw new Error('Invalid public key');
  return createPublicKey({ key: jwk, format: 'jwk' }).export({
    type: 'spki',
    format: 'der',
  });
}

export function readAnswer(
  request: PhoneRequest,
  prepared: PreparedRequest,
  reply: Uint8Array,
): PhoneCredential {
  if (!reply.length) throw new PhonePasskeyError('invalid');
  if (reply[0] !== 0)
    throw new PhonePasskeyError(CTAP_FAILURES[reply[0]] || 'invalid');
  try {
    const answer = decodeCborMap(reply.subarray(1));
    const authData = answer.get(2);
    if (!(authData instanceof Uint8Array) || authData.length < 37)
      throw new Error('Missing authenticator data');
    if (!sha256(Buffer.from(prepared.rpId)).equals(authData.subarray(0, 32)))
      throw new Error('The answer is for another website');
    const flags = authData[32];
    if (
      !(flags & 0x01) ||
      (request.userVerification === 'required' && !(flags & 0x04))
    )
      throw new Error('The user was not verified');
    const shared = {
      clientDataJSON: base64url(prepared.clientDataJSON),
      authenticatorData: base64url(authData),
    };
    if (request.operation === 'get') {
      const signature = answer.get(3);
      const credential = answer.get(1);
      // A phone may omit the ID when the website accepts exactly one passkey.
      const id =
        credential instanceof Map
          ? credential.get('id')
          : request.allow.length === 1
            ? request.allow[0]
            : undefined;
      if (!(signature instanceof Uint8Array) || !(id instanceof Uint8Array))
        throw new Error('Incomplete answer');
      if (
        request.allow.length &&
        !request.allow.some((item) => Buffer.from(item).equals(id))
      )
        throw new Error('The website does not accept this passkey');
      const user = answer.get(4);
      const userHandle = user instanceof Map ? user.get('id') : undefined;
      return {
        ...shared,
        id: base64url(id),
        signature: base64url(signature),
        ...(userHandle instanceof Uint8Array && {
          userHandle: base64url(userHandle),
        }),
      };
    }
    if (!(flags & 0x40) || authData.length < 55)
      throw new Error('Missing credential');
    const idLength = Buffer.from(authData).readUInt16BE(53);
    const id = authData.subarray(55, 55 + idLength);
    if (!idLength || idLength > 1023 || id.length !== idLength)
      throw new Error('Invalid credential ID');
    const { value: key } = readCbor(authData.subarray(55 + idLength));
    if (!(key instanceof Map)) throw new Error('Invalid public key');
    const algorithm = key.get(3);
    if (
      typeof algorithm !== 'number' ||
      !request.algorithms.includes(algorithm)
    )
      throw new Error('Unrequested algorithm');
    return {
      ...shared,
      id: base64url(id),
      publicKey: base64url(publicKeyInfo(key)),
      publicKeyAlgorithm: algorithm,
      residentKey: prepared.residentKey,
      // Attestation can identify a device model, so websites never receive it.
      attestationObject: base64url(
        encodeCbor(
          new Map<string, CborValue>([
            ['fmt', 'none'],
            ['attStmt', new Map()],
            ['authData', authData],
          ]),
        ),
      ),
    };
  } catch {
    throw new PhonePasskeyError('invalid');
  }
}
