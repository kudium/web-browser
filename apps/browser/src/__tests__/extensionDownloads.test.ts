/** @jest-environment node */
import {attachExtensionDownloads, filterDownloads} from '../main/extensionDownloads';
import {getExtensionDownloads, onDownloadsChanged, performDownloadAction, startExtensionDownload} from '../main/downloads';
jest.mock('../main/downloads', () => ({getExtensionDownloads: jest.fn(),onDownloadsChanged:jest.fn(),performDownloadAction:jest.fn(),startExtensionDownload:jest.fn(),registerExtensionDownloadProfile:jest.fn()}));
jest.mock('electron',()=>({app:{getFileIcon:jest.fn(),getPath:()=>'/tmp'},shell:{openPath:jest.fn()}}));
const record = {id:'saved-download',url:'https://example.test/a',path:'/tmp/nonexistent-kudium-fixture.txt',name:'a.txt',mime:'text/plain',startedAt:1000,receivedBytes:42,totalBytes:42,state:'completed',paused:false};
function fixture() {
  const session = {} as any;
  const handlers: Record<string,any> = {},permissions: Record<string,string> = {};
  (getExtensionDownloads as jest.Mock).mockImplementation(target => target === session ? [record] : []);
  const sendEvent = jest.fn();
  attachExtensionDownloads({ctx:{session,router:{apiHandler:()=> (name:string,callback:any,option:any)=>{handlers[name]=callback;permissions[name]=option.permission;},sendEvent}}} as any,'group-one');
  return {session,handlers,permissions,sendEvent};
}
beforeEach(()=>jest.clearAllMocks());
it('uses real scoped records, stable numeric ids, and Chrome state names', () => {
  const f=fixture();const items=f.handlers['downloads.search']({},{});
  expect(items).toHaveLength(1);expect(items[0]).toMatchObject({id:expect.any(Number),state:'complete',bytesReceived:42,filename:record.path});
  expect(f.handlers['downloads.search']({},{id:items[0].id})).toEqual(items);
  expect(f.permissions['downloads.open']).toBe('downloads.open');
  expect(f.permissions['downloads.search']).toBe('downloads');
  expect(()=>f.handlers['downloads.show']({},999)).rejects.toThrow('unavailable');
});
it('starts native downloads and delegates controls without a second history store',async()=>{
 const f=fixture();(startExtensionDownload as jest.Mock).mockResolvedValue(record.id);
 const id=await f.handlers['downloads.download']({},{url:record.url,filename:'folder/a.txt'});
 expect(startExtensionDownload).toHaveBeenCalledWith(f.session,{url:record.url,filename:'folder/a.txt'});
 await f.handlers['downloads.pause']({},id);
 expect(performDownloadAction).toHaveBeenCalledWith('pause',record.id,f.session);
 await expect(f.handlers['downloads.download']({},{url:record.url,conflictAction:'overwrite'})).rejects.toThrow('Overwriting');
});
it('emits changes and erasures from model events and ignores other private sessions',()=>{
 const f=fixture(),items=f.handlers['downloads.search']({},{});
 const changed=(onDownloadsChanged as jest.Mock).mock.calls[0][0];
 (getExtensionDownloads as jest.Mock).mockReturnValue([{...record,receivedBytes:12}]);
 changed({});expect(f.sendEvent).not.toHaveBeenCalled();
 changed();expect(f.sendEvent).toHaveBeenCalledWith(undefined,'downloads.onChanged',expect.objectContaining({id:items[0].id,bytesReceived:{previous:42,current:12}}));
 (getExtensionDownloads as jest.Mock).mockReturnValue([]);changed();
 expect(f.sendEvent).toHaveBeenCalledWith(undefined,'downloads.onErased',items[0].id);
});
it('filters terms and ordering and rejects unsupported or expensive patterns',()=>{
 const f=fixture(),a=f.handlers['downloads.search']({},{});
 expect(filterDownloads(a,{query:['example','-missing']})).toEqual(a);
 expect(filterDownloads(a,{state:'interrupted'})).toEqual([]);
 expect(()=>filterDownloads(a,{urlRegex:'(a+)+$'})).toThrow('Unsupported');
 expect(()=>filterDownloads(a,{limit:-1})).toThrow('limit');
});
