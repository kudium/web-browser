import { decodeCborMap } from './cbor';
import {
  type PhoneAdvert,
  type PhoneCipher,
  PhoneHandshake,
  type PhoneInvitation,
} from './protocol';
import {
  type PhoneCredential,
  type PhoneRequest,
  PhonePasskeyError,
  prepareRequest,
  readAnswer,
} from './webauthn';

const PROTOCOL = 'fido.cable';
const CONNECT_TIMEOUT = 20_000;
const MAX_MESSAGE = 1024 * 1024;
const SHUTDOWN = 0;
const CTAP = 1;
const UPDATE = 2;

/** Turns socket events into ordered reads that fail when the phone leaves. */
class Relay {
  private readonly messages: Uint8Array[] = [];

  private waiting?: {
    resolve: (message: Uint8Array) => void;
    reject: (error: unknown) => void;
  };

  private failure?: unknown;

  private constructor(private readonly socket: WebSocket) {
    socket.addEventListener('message', ({ data }) => {
      if (!(data instanceof ArrayBuffer) || data.byteLength > MAX_MESSAGE)
        this.fail(new PhonePasskeyError('connection'));
      else if (this.waiting) {
        const { resolve } = this.waiting;
        this.waiting = undefined;
        resolve(new Uint8Array(data));
      } else if (this.messages.length < 16)
        this.messages.push(new Uint8Array(data));
      else this.fail(new PhonePasskeyError('connection'));
    });
    const closed = () => this.fail(new PhonePasskeyError('connection'));
    socket.addEventListener('close', closed);
    socket.addEventListener('error', closed);
  }

  static async open(url: string, signal: AbortSignal) {
    signal.throwIfAborted();
    const socket = new WebSocket(url, [PROTOCOL]);
    socket.binaryType = 'arraybuffer';
    const relay = new Relay(socket);
    signal.addEventListener('abort', () => relay.fail(signal.reason), {
      once: true,
    });
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('open', () => resolve(), { once: true });
      relay.waiting = { resolve: () => resolve(), reject };
    });
    relay.waiting = undefined;
    if (socket.protocol !== PROTOCOL)
      relay.fail(new PhonePasskeyError('connection'));
    return relay;
  }

  fail(error: unknown) {
    this.failure ??= error;
    this.waiting?.reject(this.failure);
    this.waiting = undefined;
    this.close();
  }

  read(): Promise<Uint8Array> {
    const message = this.messages.shift();
    if (message) return Promise.resolve(message);
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => {
      this.waiting = { resolve, reject };
    });
  }

  send(message: Uint8Array) {
    if (this.failure) throw this.failure;
    this.socket.send(new Uint8Array(message));
  }

  close() {
    try {
      this.socket.close();
    } catch {
      // Already closed.
    }
  }
}

/** Older phones pad this message themselves and then omit message types. */
function readGreeting(message: Uint8Array) {
  let typed = true;
  let greeting;
  try {
    greeting = decodeCborMap(message);
  } catch {
    typed = false;
    const data = Buffer.from(message);
    const unpad = (width: 1 | 2) => {
      const padding =
        width === 2
          ? data.readUInt16LE(data.length - 2)
          : data[data.length - 1];
      const end = data.length - width - padding;
      if (end <= 0) throw new Error('Invalid padding');
      return decodeCborMap(data.subarray(0, end));
    };
    try {
      greeting = unpad(2);
    } catch {
      greeting = unpad(1);
    }
  }
  const features = greeting.get(3);
  const info = greeting.get(1);
  if (
    !(info instanceof Uint8Array) ||
    (features !== undefined &&
      !(Array.isArray(features) && features.includes('ctap')))
  )
    throw new PhonePasskeyError('unsupported');
  return { info, typed };
}

/** Runs one request with the phone that scanned the invitation. */
export async function askPhone(
  invitation: PhoneInvitation,
  advert: PhoneAdvert,
  request: PhoneRequest,
  origin: string,
  signal: AbortSignal,
  connected: () => void,
): Promise<PhoneCredential> {
  // The limit covers setup only. Approval on the phone can take much longer.
  const setup = new AbortController();
  const timer = setTimeout(
    () => setup.abort(new PhonePasskeyError('connection')),
    CONNECT_TIMEOUT,
  );
  const cancel = () => setup.abort(signal.reason);
  signal.addEventListener('abort', cancel, { once: true });
  let relay: Relay | undefined;
  let cipher: PhoneCipher | undefined;
  let typed = true;
  try {
    signal.throwIfAborted();
    relay = await Relay.open(advert.relay, setup.signal);
    const handshake = new PhoneHandshake(invitation.identity, advert.psk);
    relay.send(handshake.start());
    let response = await relay.read();
    // A relay may first signal that the phone has connected.
    if (response.length === 1 && response[0] === 0)
      response = await relay.read();
    cipher = handshake.finish(response);
    const greeting = readGreeting(cipher.decrypt(await relay.read()));
    typed = greeting.typed;
    clearTimeout(timer);
    const prepared = prepareRequest(request, origin, greeting.info);
    const command = typed
      ? Buffer.concat([Buffer.from([CTAP]), prepared.command])
      : prepared.command;
    relay.send(cipher.encrypt(command));
    connected();
    for (;;) {
      const reply = cipher.decrypt(await relay.read());
      if (!typed) return readAnswer(request, prepared, reply);
      // Updates only offer to remember this phone, which Kudium does not do.
      if (reply[0] !== UPDATE) {
        if (reply[0] !== CTAP) throw new PhonePasskeyError('invalid');
        return readAnswer(request, prepared, reply.subarray(1));
      }
    }
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    if (error instanceof PhonePasskeyError) throw error;
    throw new PhonePasskeyError('connection');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
    if (cipher && typed)
      try {
        relay?.send(cipher.encrypt(Buffer.from([SHUTDOWN])));
      } catch {
        // The phone already left.
      }
    relay?.close();
  }
}
