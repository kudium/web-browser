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
  digest?: string;
  busy?: boolean;
  expiresAt: number;
  timer: ReturnType<typeof setTimeout>;
}
/** Private, bounded MCP file transfer. Opaque IDs are scoped to the authenticated controller. */
export class AIUploadData {
  private root: string | undefined;
  private files = new Map<string, Upload>();
  private transfers = 0;
  private remove(id: string) {
    const file = this.files.get(id);
    if (!file) return;
    clearTimeout(file.timer);
    fs.rmSync(path.dirname(file.file), { recursive: true, force: true });
    this.files.delete(id);
  }
  async execute(
    owner: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<Record<string, unknown>> {
    signal.throwIfAborted();
    const action = args.uploadAction;
    if (action === 'transfer') {
      if (this.transfers >= 2)
        throw new Error(
          'Two file transfers are already running. Wait for one to finish.',
        );
      this.transfers += 1;
      try {
        const source = args.sourceFile as
          { type?: string; data?: string; downloadUrl?: string } | undefined;
        let bytes: Buffer;
        if (source?.type === 'base64') {
          bytes = decodeBase64(source.data, 512 * 1024);
        } else if (source?.type === 'file-reference') {
          let url: URL;
          try {
            url = new URL(source.downloadUrl!);
          } catch {
            throw new Error(
              'Provide an authorized HTTPS downloadUrl, not a private filesystem path or file ID.',
            );
          }
          // Resolve only provider-issued file references, never arbitrary URLs or local services.
          if (
            url.protocol !== 'https:' ||
            url.username ||
            url.password ||
            url.port ||
            !/^(?:[a-z0-9-]+\.)*oaiusercontent\.com$/i.test(url.hostname)
          )
            throw new Error(
              'Only authorized oaiusercontent.com HTTPS file references are supported. For other providers send bytes using base64 or start/append/finish.',
            );
          const request = AbortSignal.any([
            signal,
            AbortSignal.timeout(120000),
          ]);
          let response: Response;
          try {
            response = await fetch(url, { signal: request, redirect: 'error' });
          } catch {
            throw new Error(
              'File reference download failed or expired. Obtain a fresh authorized reference or transfer bytes.',
            );
          }
          if (!response.ok || !response.body)
            throw new Error(
              `File reference returned HTTP ${response.status}. Obtain a fresh authorized reference.`,
            );
          const chunks: Buffer[] = [];
          let size = 0;
          try {
            for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
              signal.throwIfAborted();
              size += chunk.length;
              if (size > FILE_BYTES)
                throw new Error('File exceeds the 64 MiB transfer limit.');
              chunks.push(Buffer.from(chunk));
            }
          } finally {
            await response.body.cancel().catch(() => {});
          }
          bytes = Buffer.concat(chunks);
        } else
          throw new Error(
            'sourceFile must supply base64 bytes or an authorized file-reference downloadUrl.',
          );
        const digest = createHash('sha256').update(bytes).digest('hex');
        if (args.size !== undefined && args.size !== bytes.length)
          throw new Error('Transferred byte size differs from expected size.');
        if (args.sha256 !== undefined && args.sha256 !== digest)
          throw new Error(
            'Transferred SHA-256 differs from expected checksum.',
          );
        const started = await this.execute(
          owner,
          { uploadAction: 'start', name: args.name },
          signal,
        );
        const id = (started as { uploadId: string }).uploadId;
        try {
          for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES)
            await this.execute(
              owner,
              {
                uploadAction: 'append',
                uploadId: id,
                offset,
                data: bytes
                  .subarray(offset, offset + CHUNK_BYTES)
                  .toString('base64'),
              },
              signal,
            );
          return await this.execute(
            owner,
            {
              uploadAction: 'finish',
              uploadId: id,
              size: bytes.length,
              sha256: digest,
            },
            signal,
          );
        } catch (error) {
          this.remove(id);
          throw error;
        }
      } finally {
        this.transfers -= 1;
      }
    }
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
        expiresAt: Date.now() + TTL,
        timer,
      });
      return {
        uploadId: id,
        name: args.name,
        offset: 0,
        maxChunkBytes: CHUNK_BYTES,
        maxFileBytes: FILE_BYTES,
        expiresAt: Date.now() + TTL,
      };
    }
    const id = typeof args.uploadId === 'string' ? args.uploadId : '';
    const file = this.files.get(id);
    if (!file || file.owner !== owner)
      throw new Error(
        'Upload is expired or unavailable in this AI session. Start a new transfer; IDs cannot cross sessions.',
      );
    if (action === 'discard') {
      this.remove(id);
      return { discarded: true };
    }
    if (action === 'status')
      return {
        uploadId: id,
        name: file.name,
        offset: file.size,
        size: file.size,
        ready: file.complete,
        sha256: file.digest,
        expiresAt: file.expiresAt,
        maxChunkBytes: CHUNK_BYTES,
        maxFileBytes: FILE_BYTES,
      };
    if (file.busy)
      throw new Error(
        'Upload verification is in progress. Read status and retry after verification.',
      );
    if (action === 'append') {
      if (file.complete) throw new Error('Upload is already complete.');
      const data = decodeBase64(args.data, CHUNK_BYTES);
      if (!data.length)
        throw new Error(
          'Append needs nonempty bytes. Finish a zero-byte file without appending.',
        );
      if (!Number.isSafeInteger(args.offset) || Number(args.offset) < 0)
        throw new Error(
          'offset must be a nonnegative integer measured in decoded bytes.',
        );
      const offset = Number(args.offset);
      if (offset < file.size && offset + data.length <= file.size) {
        const handle = fs.openSync(file.file, 'r');
        const existing = Buffer.alloc(data.length);
        try {
          fs.readSync(handle, existing, 0, existing.length, offset);
        } finally {
          fs.closeSync(handle);
        }
        if (existing.equals(data))
          return { uploadId: id, offset: file.size, duplicate: true };
        throw new Error(
          `Retry bytes differ from accepted bytes. Next decoded-byte offset is ${file.size}. Discard and restart if the source changed.`,
        );
      }
      if (args.offset !== file.size)
        throw new Error(
          `Upload offset is ${file.size} decoded bytes. Call status and resume there, or retry an identical previously accepted chunk.`,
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
          `Finish requires the exact byte size (currently ${file.size}) and lowercase SHA-256 of the complete original bytes. Append missing chunks before finishing.`,
        );
      file.busy = true;
      try {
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
        file.digest = digest;
        return {
          uploadId: id,
          name: file.name,
          size: file.size,
          sha256: digest,
          ready: true,
          expiresAt: file.expiresAt,
        };
      } finally {
        file.busy = false;
      }
    }
    throw new Error(
      'uploadAction must be transfer, start, append, status, finish or discard.',
    );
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

function decodeBase64(value: unknown, limit: number) {
  if (typeof value !== 'string')
    throw new Error('data must be canonical Base64 text.');
  if (value.length > Math.ceil(limit / 3) * 4)
    throw new Error(
      `Chunk exceeds ${limit} decoded bytes. Split the original bytes first, then independently Base64-encode each chunk.`,
    );
  if (
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      value,
    )
  )
    throw new Error(
      'Invalid Base64: use standard alphabet, complete 4-character groups and required padding, without whitespace or a data URL prefix. Split bytes before encoding.',
    );
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length > limit)
    throw new Error(`Chunk exceeds ${limit} decoded bytes.`);
  if (bytes.toString('base64') !== value)
    throw new Error(
      'Invalid Base64: noncanonical padding bits. Re-encode the original bytes.',
    );
  return bytes;
}
