/**
 * The CTAP2 subset of CBOR: definite lengths, integers, strings, arrays, maps
 * and simple values. Phone input is untrusted, so depth and size are bounded.
 */
export type CborValue =
  | number
  | string
  | boolean
  | null
  | Uint8Array
  | CborValue[]
  | Map<number | string, CborValue>;

const MAX_DEPTH = 8;

function head(major: number, value: number): Buffer {
  const type = major << 5;
  if (value < 24) return Buffer.from([type | value]);
  if (value < 0x100) return Buffer.from([type | 24, value]);
  const size = value < 0x10000 ? 2 : value < 0x100000000 ? 4 : 8;
  const out = Buffer.alloc(1 + size);
  out[0] = type | (size === 2 ? 25 : size === 4 ? 26 : 27);
  if (size === 8) out.writeBigUInt64BE(BigInt(value), 1);
  else out.writeUIntBE(value, 1, size);
  return out;
}

export function encodeCbor(value: CborValue): Buffer {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new Error('Unsupported number');
    return value >= 0 ? head(0, value) : head(1, -1 - value);
  }
  if (typeof value === 'boolean') return Buffer.from([value ? 0xf5 : 0xf4]);
  if (value === null) return Buffer.from([0xf6]);
  if (typeof value === 'string') {
    const text = Buffer.from(value, 'utf8');
    return Buffer.concat([head(3, text.length), text]);
  }
  if (value instanceof Uint8Array)
    return Buffer.concat([head(2, value.length), value]);
  if (Array.isArray(value))
    return Buffer.concat([head(4, value.length), ...value.map(encodeCbor)]);
  // CTAP2 canonical order: shorter encoded keys first, then bytewise.
  const entries = [...value].map(
    ([key, item]) => [encodeCbor(key), encodeCbor(item)] as const,
  );
  entries.sort(([a], [b]) =>
    a[0] >> 5 !== b[0] >> 5
      ? (a[0] >> 5) - (b[0] >> 5)
      : a.length - b.length || Buffer.compare(a, b),
  );
  return Buffer.concat([head(5, entries.length), ...entries.flat()]);
}

/** Decodes one value and reports how many bytes it used. */
export function readCbor(input: Uint8Array): {
  value: CborValue;
  length: number;
} {
  const data = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  let offset = 0;
  const take = (size: number) => {
    if (size > data.length - offset) throw new Error('Truncated CBOR');
    const start = offset;
    offset += size;
    return data.subarray(start, offset);
  };
  const read = (depth: number): CborValue => {
    if (depth > MAX_DEPTH) throw new Error('CBOR is nested too deeply');
    const [first] = take(1);
    const major = first >> 5;
    const info = first & 31;
    if (major === 7) {
      if (info === 20) return false;
      if (info === 21) return true;
      if (info === 22) return null;
      throw new Error('Unsupported CBOR value');
    }
    let size = info;
    if (info === 27) size = Number(take(8).readBigUInt64BE());
    else if (info >= 24 && info <= 26) {
      const width = 1 << (info - 24);
      size = take(width).readUIntBE(0, width);
    } else if (info > 27) throw new Error('Unsupported CBOR length');
    if (!Number.isSafeInteger(size)) throw new Error('Unsupported number');
    if (major === 0) return size;
    if (major === 1) return -1 - size;
    if (major === 2) return new Uint8Array(take(size));
    if (major === 3) return take(size).toString('utf8');
    if (major === 6) throw new Error('Unsupported CBOR tag');
    // Every entry needs a byte, which bounds allocation by the input itself.
    if (size > data.length - offset) throw new Error('Truncated CBOR');
    if (major === 4) {
      const list: CborValue[] = [];
      for (let i = 0; i < size; i++) list.push(read(depth + 1));
      return list;
    }
    const map = new Map<number | string, CborValue>();
    for (let i = 0; i < size; i++) {
      const key = read(depth + 1);
      if (typeof key !== 'number' && typeof key !== 'string')
        throw new Error('Unsupported CBOR key');
      if (map.has(key)) throw new Error('Duplicate CBOR key');
      map.set(key, read(depth + 1));
    }
    return map;
  };
  return { value: read(0), length: offset };
}

export function decodeCbor(input: Uint8Array): CborValue {
  const { value, length } = readCbor(input);
  if (length !== input.length) throw new Error('Trailing CBOR data');
  return value;
}

export function decodeCborMap(input: Uint8Array) {
  const value = decodeCbor(input);
  if (!(value instanceof Map)) throw new Error('Expected a CBOR map');
  return value;
}
