import { BrowserWindow, dialog } from 'electron';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { browserDocumentExtensions, browserDocumentPath } from '../utils/localFileURL';

export async function localDocumentURL(filename: string): Promise<string> {
  if (!path.isAbsolute(filename) || filename.includes('\0') || filename.length > 32768)
    throw new Error('Choose an absolute local file path.');
  if (!browserDocumentPath(filename)) throw new Error('Choose a document, image, audio or video file the browser can display.');
  const stat = await fs.promises.stat(filename);
  if (!stat.isFile()) throw new Error('Choose a regular file.');
  return pathToFileURL(filename).href;
}

export async function openLocalDocuments(host: BrowserWindow, filenames?: string[]) {
  const files = filenames ?? (await dialog.showOpenDialog(host, {
    title: 'Open File', properties: ['openFile', 'multiSelections'],
    filters: [{name: 'Browser documents', extensions: browserDocumentExtensions}],
  })).filePaths;
  if (host.isDestroyed()) return;
  for (const filename of files.slice(0, 100)) {
    const url = await localDocumentURL(filename);
    if (host.isDestroyed() || host.webContents.isDestroyed()) return;
    host.webContents.send('browser-tab-request', {action:'open-external', url});
  }
}
