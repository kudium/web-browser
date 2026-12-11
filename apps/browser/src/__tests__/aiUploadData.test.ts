/** @jest-environment node */
import fs from 'fs';
import {createHash} from 'crypto';
import {AIUploadData} from '../main/aiUploadData';

it('transfers private bytes in bounded chunks, verifies them and isolates owners',async()=> {
  const uploads=new AIUploadData(), signal=new AbortController().signal;
  const bytes=Buffer.alloc(300000,97);
  const start:any=await uploads.execute('a',{uploadAction:'start',name:'private.txt'},signal);
  const chunk=bytes.subarray(0,262144);
  await uploads.execute('a',{uploadAction:'append',uploadId:start.uploadId,offset:0,data:chunk.toString('base64')},signal);
  await expect(uploads.execute('a',{uploadAction:'append',uploadId:start.uploadId,offset:0,data:'YQ=='},signal)).rejects.toThrow('offset is 262144');
  await expect(uploads.execute('b',{uploadAction:'finish',uploadId:start.uploadId},signal)).rejects.toThrow('unavailable');
  expect(()=>uploads.paths('a',[start.uploadId])).toThrow('incomplete');
  await uploads.execute('a',{uploadAction:'append',uploadId:start.uploadId,offset:262144,data:bytes.subarray(262144).toString('base64')},signal);
  await expect(uploads.execute('a',{uploadAction:'finish',uploadId:start.uploadId,size:bytes.length,sha256:'0'.repeat(64)},signal)).rejects.toThrow('checksum');
  const ready=await uploads.execute('a',{uploadAction:'finish',uploadId:start.uploadId,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')},signal);
  expect(ready).toMatchObject({ready:true,size:300000});
  const file=uploads.paths('a',[start.uploadId])[0];
  expect(fs.readFileSync(file)).toEqual(bytes);
  expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  expect(()=>uploads.paths('b',[start.uploadId])).toThrow('unavailable');
  uploads.release('a'); expect(fs.existsSync(file)).toBe(false); uploads.dispose();
});
it('rejects paths, malformed or oversized chunks and aborted requests',async()=> {
  const uploads=new AIUploadData(), controller=new AbortController();
  await expect(uploads.execute('a',{uploadAction:'start',name:'../file'},controller.signal)).rejects.toThrow('plain filename');
  const start:any=await uploads.execute('a',{uploadAction:'start',name:'file'},controller.signal);
  for(const data of ['a','YQ=','YQ==\n',Buffer.alloc(262145).toString('base64')])
    await expect(uploads.execute('a',{uploadAction:'append',uploadId:start.uploadId,offset:0,data},controller.signal)).rejects.toThrow();
  controller.abort();
  await expect(uploads.execute('a',{uploadAction:'finish',uploadId:start.uploadId},controller.signal)).rejects.toThrow();
  uploads.dispose();
});
it('expires abandoned uploads and rejects their old IDs',async()=> {
  jest.useFakeTimers();
  const uploads=new AIUploadData(),signal=new AbortController().signal;
  try {
    const start:any=await uploads.execute('a',{uploadAction:'start',name:'expires.txt'},signal);
    jest.advanceTimersByTime(15*60*1000);
    await expect(uploads.execute('a',{uploadAction:'append',uploadId:start.uploadId,offset:0,data:'YQ=='},signal)).rejects.toThrow('unavailable');
  } finally {uploads.dispose();jest.useRealTimers();}
});
