import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import type { DownloadRecord } from '../browser/downloads';
import { extractDocument } from './passwordManager/documents';

const root = (privateMode: boolean) => path.join(app.getPath(privateMode ? 'temp' : 'userData'), privateMode ? 'kudium-private-ai-downloads' : 'ai-downloads');
const textCache = new Map<string, {key:string; text:string; mime:string}>();
export const forgetAIDownloadText = (id: string) => { textCache.delete(id); };

/** Server filenames can never choose a directory or overwrite another output. */
export function aiDownloadPath(name: string, privateMode: boolean) {
  const directory = root(privateMode);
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
  const directory = root(privateMode);
  const parent = path.dirname(record.path);
  if (path.dirname(parent) !== directory || !path.basename(parent).startsWith('item-') ||
      fs.lstatSync(directory).isSymbolicLink() || fs.lstatSync(parent).isSymbolicLink())
    throw new Error('This file is outside the AI download workspace.');
  const file = await fs.promises.open(record.path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.size !== record.receivedBytes)
      throw new Error('Downloaded file changed or is unavailable.');
    return file;
  } catch (error) { await file.close(); throw error; }
}

/** Reuses the attachment parser; downloaded text remains untrusted tool data. */
export async function readAIDownloadFile(record: DownloadRecord, privateMode: boolean, signal: AbortSignal, offset = 0, maxText = 12000) {
  if (record.state !== 'completed') throw new Error('Wait for the download to finish before reading it.');
  if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(maxText) || maxText < 1 || maxText > 20000)
    throw new Error('offset must be nonnegative and maxText must be between 1 and 20000.');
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
    if (current.ino !== previous.ino || current.dev !== previous.dev || current.isSymbolicLink()) throw new Error('Downloaded file changed.');
    signal.throwIfAborted();
    check();
    await fs.promises.unlink(record.path);
    forgetAIDownloadText(record.id);
    await fs.promises.rmdir(path.dirname(record.path)).catch(() => {});
  } finally { await file.close(); }
}
