import fs from 'fs';
import path from 'path';
import { managedDownloadDirectory, workspaceFolder } from './kudiumWorkspace';
import { app } from 'electron';
import type { DownloadRecord } from '../browser/downloads';
import { extractDocument } from './passwordManager/documents';

const root = (privateMode: boolean) => path.join(app.getPath(privateMode ? 'temp' : 'userData'), privateMode ? 'kudium-private-ai-downloads' : 'ai-downloads');
const readers = new Map<string, number>();
const textCache = new Map<string, {key:string; text:string; mime:string}>();
export const forgetAIDownloadText = (id: string) => { textCache.delete(id); };

/** Server filenames can never choose a directory or overwrite another output. */
export function aiDownloadPath(name: string, privateMode: boolean, scope: string | null = null) {
  const directory = privateMode ? root(true) : workspaceFolder(scope, 'Downloads');
  fs.mkdirSync(directory, {recursive:true, mode:0o700});
  const owner = fs.lstatSync(directory);
  if (!owner.isDirectory() || owner.isSymbolicLink() || (process.getuid && owner.uid !== process.getuid())) throw new Error('AI download directory must be owned by this user and cannot be a symbolic link.');
  fs.chmodSync(directory,0o700);
  const folder = fs.mkdtempSync(path.join(directory, 'item-'));
  fs.chmodSync(folder, 0o700);
  return path.join(folder, path.basename(name));
}

async function openOwned(record: DownloadRecord, privateMode: boolean) {
  if (!record.aiManaged || record.active) throw new Error('Choose a completed AI-managed download.');
  const parent = path.dirname(record.path);
  const directory = privateMode || path.dirname(parent) === root(false)
    ? root(privateMode) : managedDownloadDirectory(record.path).parent;
  if (path.dirname(parent) !== directory || !path.basename(parent).startsWith('item-') ||
      fs.lstatSync(directory).isSymbolicLink() || fs.lstatSync(parent).isSymbolicLink())
    throw new Error('This file is outside the AI download workspace.');
  const entry = await fs.promises.lstat(record.path);
  if (!entry.isFile()) throw new Error('Downloaded file changed or is unavailable.');
  const file = await fs.promises.open(record.path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (stat.ino !== entry.ino || stat.dev !== entry.dev || !stat.isFile() || stat.nlink !== 1 || stat.size !== record.receivedBytes)
      throw new Error('Downloaded file changed or is unavailable.');
    return file;
  } catch (error) { await file.close(); throw error; }
}

export async function aiDownloadForUpload(record: DownloadRecord, privateMode: boolean) {
  if (record.state !== 'completed') throw new Error('Wait for the AI download to finish.');
  const file = await openOwned(record, privateMode);
  await file.close();
  return record.path;
}

/** Reuses the attachment parser; downloaded text remains untrusted tool data. */
export async function readAIDownloadFile(record: DownloadRecord, privateMode: boolean, signal: AbortSignal, offset = 0, maxText = 12000) {
  if (record.state !== 'completed') throw new Error('Wait for the download to finish before reading it.');
  if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(maxText) || maxText < 1 || maxText > 20000)
    throw new Error('offset must be nonnegative and maxText must be between 1 and 20000.');
  readers.set(record.id, (readers.get(record.id) ?? 0) + 1);
  try {
    return await readOutput(record, privateMode, signal, offset, maxText);
  } finally {
    const remaining = readers.get(record.id)! - 1;
    if (remaining) readers.set(record.id, remaining);
    else readers.delete(record.id);
  }
}

async function readOutput(record: DownloadRecord, privateMode: boolean, signal: AbortSignal, offset: number, maxText: number) {
  const file = await openOwned(record, privateMode);
  try {
    signal.throwIfAborted();
    const stat = await file.stat();
    if (stat.size > 20 * 1024 * 1024) throw new Error('Read downloads up to 20 MB.');
    const key = JSON.stringify([record.path, stat.dev, stat.ino, stat.size, stat.mtimeMs]);
    let parsed = textCache.get(record.id);
    if (parsed?.key !== key) {
      const bytes = Buffer.alloc(stat.size);
      const read = await file.read(bytes,0,bytes.length,0);
      if (read.bytesRead !== stat.size || (await file.stat()).size !== stat.size) throw new Error('Downloaded file changed while reading.');
      signal.throwIfAborted();
      const name = /\.(csv|json|jsonl|log|xml|html?|css|js|ts|ya?ml)$/i.test(record.name) ? record.name + '.txt' : record.name;
      parsed = {key, ...await extractDocument(name, bytes)};
    }
    const {text,mime} = parsed;
    signal.throwIfAborted();
    textCache.delete(record.id); textCache.set(record.id,parsed);
    while (textCache.size > 8 || [...textCache.values()].reduce((sum,entry)=>sum+entry.text.length,0) > 4_000_000) textCache.delete(textCache.keys().next().value!);
    return {id:record.id, name:record.name, mime, text:text.slice(offset, offset+maxText), totalCharacters:text.length, nextOffset:offset+maxText < text.length ? offset+maxText : null, untrusted:true};
  } finally { await file.close(); }
}

export async function deleteAIDownloadFile(record: DownloadRecord, privateMode: boolean, signal: AbortSignal, check: () => void = () => {}) {
  const file = await openOwned(record, privateMode);
  try {
    const previous = await file.stat();
    signal.throwIfAborted();
    const current = await fs.promises.lstat(record.path);
    if (
      current.ino !== previous.ino || current.dev !== previous.dev ||
      current.isSymbolicLink() || current.nlink !== 1 ||
      current.size !== record.receivedBytes || current.mtimeMs !== previous.mtimeMs ||
      (record.endedAt !== undefined && current.mtimeMs > record.endedAt + 1)
    ) throw new Error('Downloaded file changed.');
    signal.throwIfAborted();
    if (readers.has(record.id)) throw new Error('AI is still reading this download.');
    check();
    await fs.promises.unlink(record.path);
    forgetAIDownloadText(record.id);
    await fs.promises.rmdir(path.dirname(record.path)).catch(() => {});
  } finally { await file.close(); }
}

// Copy through the verified handle. An existing file is never overwritten.
export async function keepAIDownload(record: DownloadRecord, commit: (file:string) => void) {
  if (record.state !== 'completed') throw new Error('Wait for the download to finish.');
  const input = await openOwned(record,false);
  try {
    const folder = path.dirname(path.dirname(record.path)) === root(false)
      ? workspaceFolder(null,'Files') : managedDownloadDirectory(record.path).files();
    const parsed = path.parse(record.path);
    const before = await input.stat();
    for (let index = 0; index < 1000; index++) {
      const file = path.join(folder,index ? parsed.name+' ('+index+')'+parsed.ext : parsed.base);
      let output;
      try { output = await fs.promises.open(file,'wx',0o600); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue;
        throw error;
      }
      try {
        const bytes = Buffer.alloc(128 * 1024);
        let offset = 0;
        while (offset < before.size) {
          const read = await input.read(bytes,0,Math.min(bytes.length,before.size-offset),offset);
          if (!read.bytesRead) throw new Error('The download changed while saving.');
          await output.writeFile(bytes.subarray(0,read.bytesRead));
          offset += read.bytesRead;
        }
        await output.sync();
        const after = await input.stat();
        if (before.mtimeMs !== after.mtimeMs || before.size !== after.size)
          throw new Error('The download changed while saving.');
        commit(file);
      } catch (error) {
        const dest = await output.stat();
        const entry = await fs.promises.lstat(file).catch(()=>undefined);
        if (entry && entry.dev === dest.dev && entry.ino === dest.ino)
          await fs.promises.unlink(file).catch(()=>{});
        throw error;
      } finally { await output.close(); }
      return;
    }
    throw new Error('Choose another filename in your workspace.');
  } finally { await input.close(); }
}
