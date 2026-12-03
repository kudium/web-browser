/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import {app} from 'electron';
import {aiDownloadPath, readAIDownloadFile, deleteAIDownloadFile, forgetAIDownloadText} from '../main/aiDownloadFiles';
import {extractDocument} from '../main/passwordManager/documents';
import type {DownloadRecord} from '../browser/downloads';

jest.mock('electron', () => ({app:{getPath:jest.fn()}}));
jest.mock('../main/passwordManager/documents', () => ({extractDocument:jest.fn(async (_name:string, bytes:Buffer) => ({text:bytes.toString(),mime:'text/plain'}))}));
let directory:string;
const signal = () => new AbortController().signal;
beforeEach(() => {
  directory=fs.mkdtempSync(path.join(os.tmpdir(),'ai-download-files-'));
  (app.getPath as jest.Mock).mockImplementation((name:string)=>path.join(directory,name));
  jest.mocked(extractDocument).mockClear();
});
afterEach(() => {forgetAIDownloadText('owned');fs.rmSync(directory,{recursive:true,force:true});});
function output(privateMode=false):DownloadRecord {
  const file=aiDownloadPath('../../report.txt',privateMode);
  fs.writeFileSync(file,'first report');
  return {id:'owned',aiManaged:true,name:'report.txt',path:file,mime:'text/plain',startedAt:1,receivedBytes:12,totalBytes:12,state:'completed',paused:false};
}

it('isolates outputs, prevents overwrites and bounds reads without reparsing pagination', async () => {
  const record=output();
  expect(path.basename(record.path)).toBe('report.txt');
  expect(aiDownloadPath('report.txt',false)).not.toBe(record.path);
  expect((await readAIDownloadFile(record,false,signal(),0,5)).text).toBe('first');
  expect((await readAIDownloadFile(record,false,signal(),5,7)).text).toBe(' report');
  expect(extractDocument).toHaveBeenCalledTimes(1);
  await expect(readAIDownloadFile(record,false,signal(),-1)).rejects.toThrow('offset');
  await expect(readAIDownloadFile(record,false,signal(),0,20001)).rejects.toThrow('maxText');
  await deleteAIDownloadFile(record,false,signal());
  expect(fs.existsSync(record.path)).toBe(false);
});

it('rejects user files, active transfers, symlinks, hardlinks and outside paths', async () => {
  const record=output();
  await expect(readAIDownloadFile({...record,aiManaged:false},false,signal())).rejects.toThrow('AI-managed');
  await expect(deleteAIDownloadFile({...record,active:true},false,signal())).rejects.toThrow('AI-managed');
  const outside=path.join(directory,'outside.txt');fs.writeFileSync(outside,'first report');
  await expect(readAIDownloadFile({...record,path:outside},false,signal())).rejects.toThrow('outside');
  fs.unlinkSync(record.path);fs.symlinkSync(outside,record.path);
  await expect(readAIDownloadFile(record,false,signal())).rejects.toThrow();
  await expect(deleteAIDownloadFile(record,false,signal())).rejects.toThrow();
  expect(fs.readFileSync(outside,'utf8')).toBe('first report');
  fs.unlinkSync(record.path);fs.linkSync(outside,record.path);
  await expect(readAIDownloadFile(record,false,signal())).rejects.toThrow('changed');
});

it('rechecks file metadata on every read and honors cancellation', async () => {
  const record=output();
  await readAIDownloadFile(record,false,signal());
  fs.appendFileSync(record.path,'changed');
  await expect(readAIDownloadFile(record,false,signal())).rejects.toThrow('changed');
  fs.writeFileSync(record.path,'first report');
  const controller=new AbortController();controller.abort();
  await expect(readAIDownloadFile(record,false,controller.signal)).rejects.toThrow();
});

it('keeps private outputs in temporary storage and rejects reading them as regular outputs', async () => {
  const record=output(true);
  expect(record.path).toContain(path.join('temp','kudium-private-ai-downloads'));
  await expect(readAIDownloadFile(record,false,signal())).rejects.toThrow('outside');
  await expect(readAIDownloadFile(record,true,signal())).resolves.toMatchObject({text:'first report',untrusted:true});
});
