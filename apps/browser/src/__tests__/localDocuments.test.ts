/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import { dialog } from 'electron';
import { localDocumentURL, openLocalDocuments } from '../main/localDocuments';
import { localPathURL, documentTitle, sameLocalDocument } from '../utils/localFileURL';
import { navigationSuggestionTitle } from '../utils/navigationSuggestions';
jest.mock('electron', () => ({dialog:{showOpenDialog:jest.fn()}}));
let root: string;
beforeEach(() => { root=fs.mkdtempSync(path.join(os.tmpdir(),'kudium-documents-')); jest.clearAllMocks(); });
afterEach(() => fs.rmSync(root,{recursive:true,force:true}));

test('absolute paths preserve spaces, percent signs, fragments and query characters as filenames', () => {
  const filename=path.join(root,'Letter #1? 100%.html');
  expect(localPathURL(filename)).toBe(pathToFileURL(filename).href);
  expect(documentTitle(localPathURL(filename)!)).toBe('Letter #1? 100%.html');
  expect(localPathURL('relative.html')).toBeUndefined();
  expect(localPathURL('C:\\Documents\\letter.html')).toBe('file:///C:/Documents/letter.html');
  expect(localPathURL('//server/share/file.html')).toBeUndefined();
  expect(localPathURL('/private/file\0.html')).toBeUndefined();
  expect(navigationSuggestionTitle(filename)).toBe(`Open ${filename}`);
  expect(sameLocalDocument('file:///Users/example/letter.html#one', 'file:///Users/example/letter.html#two')).toBe(true);
  expect(sameLocalDocument('file:///Users/example/letter.html', 'file:///Users/example/other.html')).toBe(false);
});

test('document picker opens multiple regular files using existing tab requests without reading their contents', async () => {
  const files=['letter.html','report.pdf'].map(name=>path.join(root,name));
  files.forEach(file=>fs.writeFileSync(file,'fixture'));
  (dialog.showOpenDialog as jest.Mock).mockResolvedValue({canceled:false,filePaths:files});
  const send=jest.fn(); const host={isDestroyed:()=>false,webContents:{isDestroyed:()=>false,send}};
  await openLocalDocuments(host as any);
  expect(send.mock.calls).toEqual(files.map(file=>['browser-tab-request',{action:'open-external',url:pathToFileURL(file).href}]));
});

test('missing files, directories and executables do not become document tabs', async () => {
  await expect(localDocumentURL(path.join(root,'missing.html'))).rejects.toThrow();
  const folder=path.join(root,'folder.html');fs.mkdirSync(folder);
  await expect(localDocumentURL(folder)).rejects.toThrow('regular file');
  const script=path.join(root,'execute.sh');fs.writeFileSync(script,'exit 0');
  await expect(localDocumentURL(script)).rejects.toThrow('browser can display');
});

test('cancelled pickers and closed owners create no tabs', async () => {
  const send=jest.fn();const host={isDestroyed:()=>true,webContents:{send}};
  (dialog.showOpenDialog as jest.Mock).mockResolvedValue({canceled:true,filePaths:[]});
  await openLocalDocuments(host as any);
  expect(send).not.toHaveBeenCalled();
});
