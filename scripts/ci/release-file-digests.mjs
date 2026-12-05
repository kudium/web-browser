import fs from 'node:fs';
import { createHash } from 'node:crypto';

/** Read installers in bounded chunks, computing both publication digests in one pass. */
export function releaseFileDigests(file) {
  const hashes = { sha256: createHash('sha256'), sha512: createHash('sha512') };
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  const fd = fs.openSync(file, 'r');
  let size = 0;
  try {
    for (;;) {
      const count = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (!count) break;
      const bytes = buffer.subarray(0, count);
      for (const hash of Object.values(hashes)) hash.update(bytes);
      size += count;
    }
  } finally { fs.closeSync(fd); }
  return { size, sha256: hashes.sha256.digest('hex'), sha512: hashes.sha512.digest('base64') };
}
