/** @jest-environment node */
import { AIExternalOperations } from '../main/aiExternalOperations';

it('returns pending consent, survives HTTP completion and completes exactly once for its owner', async () => {
  const operations = new AIExternalOperations();
  const request = new AbortController();
  let approve!: () => void;
  const action = jest.fn();
  const receipt = await operations.run('a','act',request.signal,async signal=> {
    operations.pending('a','Allow action');
    await new Promise<void>((resolve,reject)=> { approve=resolve; signal.addEventListener('abort',()=>reject(signal.reason)); });
    operations.resume('a'); action(); return {ok:true};
  }) as any;
  expect(receipt.status).toBe('consent_pending');
  expect(()=>operations.read('b',receipt.operationId)).toThrow('unavailable');
  await expect(operations.run('a','act',request.signal,async()=>null)).rejects.toThrow('Poll get_operation');
  request.abort(); approve();
  await new Promise(resolve=>setImmediate(resolve));
  expect(operations.read('a',receipt.operationId)).toMatchObject({status:'completed',result:{ok:true}});
  expect(action).toHaveBeenCalledTimes(1);
  operations.dispose();
});
it('cancels an outstanding review without dispatching its action', async()=> {
  const operations = new AIExternalOperations();
  const action = jest.fn();
  const receipt = await operations.run('a','act',new AbortController().signal,async signal=> {
    operations.pending('a','Review');
    await new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)));
    action();
  }) as any;
  operations.read('a',receipt.operationId,true);
  await new Promise(resolve=>setImmediate(resolve));
  expect(operations.read('a',receipt.operationId).status).toBe('cancelled');
  expect(action).not.toHaveBeenCalled(); operations.dispose();
});
it('keeps ordinary results and errors compatible',async()=> {
  const operations = new AIExternalOperations();
  await expect(operations.run('a','read_page',new AbortController().signal,async()=>({text:'page'}))).resolves.toEqual({text:'page'});
  await expect(operations.run('a','click',new AbortController().signal,async()=> {throw new Error('Target changed');})).rejects.toThrow('Target changed');
  operations.dispose();
});
