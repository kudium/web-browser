import fs from 'fs';
import path from 'path';
import {createChromiumAutofillBridge,chromiumAutofillRequests} from '../browser/chromiumAutofillBridge';
it('covers the shared isolated UI protocol without an Electron dependency',()=>{
 const ui=fs.readFileSync(path.resolve(__dirname,'../browser/personalDataAutofill.ts'),'utf8');
 for (const match of ui.matchAll(/bridge.invoke\('([^']+)'/g)) expect(chromiumAutofillRequests.has(match[1])).toBe(true);
});
it('uses runtime messaging, rejects foreign events and tears down listeners',async()=>{
 const runtime={id:'ours',sendMessage:jest.fn(async()=>({type:'kudium-autofill-response',result:true})),onMessage:{addListener:jest.fn(),removeListener:jest.fn()}};
 const bridge=createChromiumAutofillBridge(runtime),callback=jest.fn();
 expect(await bridge.invoke('personal-data-autofill-enabled')).toBe(true);
 expect(runtime.sendMessage).toHaveBeenCalledWith({type:'kudium-autofill-request',channel:'personal-data-autofill-enabled',input:undefined});
 bridge.on('personal-data-autofill-enabled',callback);
 const event=runtime.onMessage.addListener.mock.calls[0][0];
 event({type:'kudium-autofill-event',channel:'personal-data-autofill-enabled',args:[true]}, {id:'foreign'});
 expect(callback).not.toHaveBeenCalled();
 event({type:'kudium-autofill-event',channel:'personal-data-autofill-enabled',args:[false]}, {id:'ours'});
 expect(callback).toHaveBeenCalledWith(undefined,false);
 await expect(bridge.invoke('password-manager')).rejects.toThrow('Unsupported');
 bridge.dispose();expect(runtime.onMessage.removeListener).toHaveBeenCalledWith(event);
 await expect(bridge.invoke('personal-data-autofill-enabled')).rejects.toThrow('closed');
});
