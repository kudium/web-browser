import fs from 'fs';
import os from 'os';
import path from 'path';
import { createHash, randomUUID } from 'crypto';

const CHUNK_BYTES = 256 * 1024;
const FILE_BYTES = 64 * 1024 * 1024;
const TOTAL_BYTES = 128 * 1024 * 1024;
const TTL = 15 * 60 * 1000;
interface Upload {
  owner: string;
  name: string;
  file: string;
  size: number;
  complete: boolean;
  timer: ReturnType<typeof setTimeout>;
}
/** Private, bounded MCP file transfer. Opaque IDs are scoped to the authenticated controller. */
export class AIUploadData {
  private root: string | undefined;
  private files = new Map<string, Upload>();
  private remove(id: string) {
    const file = this.files.get(id);
    if (!file) return;
    clearTimeout(file.timer);
    fs.rmSync(path.dirname(file.file), { recursive: true, force: true });
    this.files.delete(id);
  }
  async execute(owner: string, args: Record<string, unknown>, signal: AbortSignal) {
    signal.throwIfAborted();
    const action = args.uploadAction;
    if (action === 'start') {
      if (
        typeof args.name !== 'string' ||
        !args.name ||
        args.name.length > 160 ||
        /[\\/\x00-\x1f]/.test(args.name) ||
        args.name === '.' ||
        args.name === '..'
      )
        throw new Error('Use a plain filename, without directory paths.');
      if (this.files.size >= 32)
        throw new Error('Too many staged uploads. Finish or discard one.');
      this.root ??= fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-ai-upload-'));
      fs.chmodSync(this.root, 0o700);
      const id = randomUUID(),
        dir = path.join(this.root, id);
      fs.mkdirSync(dir, { mode: 0o700 });
      const file = path.join(dir, args.name);
      fs.writeFileSync(file, '', { mode: 0o600, flag: 'wx' });
      const timer = setTimeout(() => this.remove(id), TTL);
      timer.unref?.();
      this.files.set(id, {
        owner,
        name: args.name,
        file,
        size: 0,
        complete: false,
        timer,
      });
      return {
        uploadId: id,
        name: args.name,
        offset: 0,
        maxChunkBytes: CHUNK_BYTES,
        maxFileBytes: FILE_BYTES,
      };
    }
    const id = typeof args.uploadId === 'string' ? args.uploadId : '';
    const file = this.files.get(id);
    if (!file || file.owner !== owner)
      throw new Error('Upload is unavailable in this AI session.');
    if (action === 'discard') {
      this.remove(id);
      return { discarded: true };
    }
    if (action === 'append') {
      if (file.complete) throw new Error('Upload is already complete.');
      if (
        typeof args.data !== 'string' ||
        args.data.length > Math.ceil(CHUNK_BYTES / 3) * 4 ||
        !args.data.length ||
        !/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
          args.data,
        )
      )
        throw new Error(
          'Use canonical base64, at most 256 KiB decoded per chunk.',
        );
      const data = Buffer.from(args.data, 'base64');
      if (data.length > CHUNK_BYTES) throw new Error('Chunk exceeds 256 KiB.');
      if (data.toString('base64') !== args.data)
        throw new Error('Invalid base64.');
      if (args.offset !== file.size)
        throw new Error(
          `Upload offset is ${file.size}. Retry only the missing chunk.`,
        );
      if (
        file.size + data.length > FILE_BYTES ||
        [...this.files.values()].reduce((n, f) => n + f.size, 0) + data.length >
          TOTAL_BYTES
      )
        throw new Error('Staged upload size limit exceeded.');
      fs.appendFileSync(file.file, data);
      file.size += data.length;
      return { uploadId: id, offset: file.size };
    }
    if (action === 'finish') {
      if (
        args.size !== file.size ||
        typeof args.sha256 !== 'string' ||
        !/^[a-f0-9]{64}$/.test(args.sha256)
      )
        throw new Error(
          'Finish requires the exact byte size and SHA-256 digest.',
        );
      const hash = createHash('sha256');
      for await (const chunk of fs.createReadStream(file.file)) {
        signal.throwIfAborted();
        hash.update(chunk);
      }
      signal.throwIfAborted();
      if (this.files.get(id) !== file) throw new Error('Upload expired.');
      const digest = hash.digest('hex');
      if (digest !== args.sha256)
        throw new Error('Upload checksum does not match.');
      file.complete = true;
      return {
        uploadId: id,
        name: file.name,
        size: file.size,
        sha256: digest,
        ready: true,
      };
    }
    throw new Error('uploadAction must be start, append, finish or discard.');
  }
  paths(owner: string, ids: unknown) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 32)
      throw new Error('Choose 1–32 completed upload IDs.');
    return ids.map((id) => {
      const file = this.files.get(id);
      if (!file || file.owner !== owner || !file.complete)
        throw new Error(
          'Upload is incomplete or unavailable in this AI session.',
        );
      return file.file;
    });
  }
  release(owner: string) {
    for (const [id, file] of this.files)
      if (file.owner === owner) this.remove(id);
  }
  dispose() {
    for (const id of this.files.keys()) this.remove(id);
    if (this.root) fs.rmSync(this.root, { recursive: true, force: true });
    this.root = undefined;
  }
}
