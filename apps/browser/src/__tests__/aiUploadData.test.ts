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
  await expect(uploads.execute('a',{uploadAction:'append',uploadId:start.uploadId,offset:262145,data:'YQ=='},signal)).rejects.toThrow('offset is 262144');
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

it.each([0,1,2,3,4096,262144,262145,3*1024*1024+2])('preserves binary bytes at size %i through retries and resumed offsets',async size=> {
  const uploads=new AIUploadData(),signal=new AbortController().signal;
  const bytes=Buffer.alloc(size);for(let i=0;i<size;i++)bytes[i]=(i*79)%256;
  try {
    const start=await uploads.execute('a',{uploadAction:'start',name:'binary.bin'},signal);
    for(let offset=0;offset<size;offset+=262144) {
      const args={uploadAction:'append',uploadId:start.uploadId,offset,data:bytes.subarray(offset,offset+262144).toString('base64')};
      const accepted=await uploads.execute('a',args,signal);
      expect(await uploads.execute('a',args,signal)).toMatchObject({offset:accepted.offset,duplicate:true});
      expect(await uploads.execute('a',{uploadAction:'status',uploadId:start.uploadId},signal)).toMatchObject({offset:accepted.offset,ready:false});
    }
    const sha256=createHash('sha256').update(bytes).digest('hex');
    expect(await uploads.execute('a',{uploadAction:'finish',uploadId:start.uploadId,size,sha256},signal)).toMatchObject({ready:true,size,sha256});
    expect(fs.readFileSync(uploads.paths('a',[start.uploadId])[0])).toEqual(bytes);
  } finally {uploads.dispose();}
});
it('rejects changed retries and missing bytes without changing the accepted offset',async()=> {
  const uploads=new AIUploadData(),signal=new AbortController().signal;
  try {
    const {uploadId}=await uploads.execute('a',{uploadAction:'start',name:'binary.bin'},signal);
    await uploads.execute('a',{uploadAction:'append',uploadId,offset:0,data:'YQ=='},signal);
    await expect(uploads.execute('a',{uploadAction:'append',uploadId,offset:0,data:'Yg=='},signal)).rejects.toThrow('differ');
    await expect(uploads.execute('a',{uploadAction:'finish',uploadId,size:2,sha256:'0'.repeat(64)},signal)).rejects.toThrow('missing');
    await expect(uploads.execute('a',{uploadAction:'append',uploadId,offset:1,data:'YR=='},signal)).rejects.toThrow('padding bits');
    expect(await uploads.execute('a',{uploadAction:'status',uploadId},signal)).toMatchObject({offset:1,ready:false});
  } finally {uploads.dispose();}
});
it('transfers whole bytes in one call and rejects unsupported references and checksum mismatch',async()=> {
  const uploads=new AIUploadData(),signal=new AbortController().signal;
  try {
    const ready=await uploads.execute('a',{uploadAction:'transfer',name:'image.jpg',sourceFile:{type:'base64',data:'YWJj'}},signal);
    expect(ready).toMatchObject({size:3,ready:true,sha256:createHash('sha256').update('abc').digest('hex')});
    for(const downloadUrl of ['file:///mnt/data/image.jpg','http://127.0.0.1/file','https://oaiusercontent.com.evil.test/file'])
      await expect(uploads.execute('a',{uploadAction:'transfer',name:'image.jpg',sourceFile:{type:'file-reference',downloadUrl}},signal)).rejects.toThrow('authorized');
    await expect(uploads.execute('a',{uploadAction:'transfer',name:'image.jpg',sourceFile:{type:'base64',data:'YWJj'},sha256:'0'.repeat(64)},signal)).rejects.toThrow('checksum');
  } finally {uploads.dispose();}
});
it('downloads an authorized file reference and validates its original bytes',async()=> {
  const uploads=new AIUploadData(),signal=new AbortController().signal,original=global.fetch;
  const bytes=Buffer.alloc(700000,177);
  try {
    global.fetch=jest.fn(async()=>new Response(bytes)) as any;
    const ready=await uploads.execute('a',{uploadAction:'transfer',name:'large.bin',size:bytes.length,sourceFile:{type:'file-reference',downloadUrl:'https://files.oaiusercontent.com/authorized-test'}},signal);
    expect(ready).toMatchObject({ready:true,size:bytes.length});
    expect(fs.readFileSync(uploads.paths('a',[ready.uploadId])[0])).toEqual(bytes);
    expect(global.fetch).toHaveBeenCalledWith(expect.any(URL),expect.objectContaining({redirect:'error'}));
  } finally {uploads.dispose();global.fetch=original;}
});
