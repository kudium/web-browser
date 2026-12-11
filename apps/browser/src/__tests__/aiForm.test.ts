import {aiFormFields,verifyAIForm} from '../browser/aiForm';
import {readAIPage,resolveAISelector,resolveAIPagePoint} from '../main/ai';
jest.mock('../main/localStorage',()=>({safeStorage:jest.requireMock('electron').safeStorage}));
jest.mock('../main/mcp',()=>({createMCPController:jest.fn()}));
jest.mock('electron',()=>({}));
jest.mock('../main/preferences',()=>({getBrowserPreferences:()=>jest.requireActual('../browser/preferences').defaultPreferences}));

beforeEach(()=>{jest.spyOn(Element.prototype,'getClientRects').mockReturnValue([{width:100}] as any);});
afterEach(()=>jest.restoreAllMocks());
it('validates bounded fields with exactly one action and rejects unknown inputs',()=> {
  expect(aiFormFields([{selector:'css=#phone',text:'123'},{selector:'css=#terms',checked:true}])).toHaveLength(2);
  for(const fields of [[],[{selector:'css=input'}],[{selector:'css=input',text:'a',checked:true}],[{selector:'css=input',text:'a',submit:true}],Array.from({length:33},()=>({selector:'css=input',text:'a'}))])
    expect(()=>aiFormFields(fields)).toThrow();
});
it('uses contextual form labels for selects and terms without fabricating option labels',()=> {
  document.body.innerHTML='<div><label>Country</label><select><option>Select</option></select></div><div><label>Stage</label><select><option>Select</option></select></div><div><input type="checkbox"><span>Agree to terms</span></div><div role="option">NG +234</div><div style="cursor:pointer">GH +233</div>';
  const page=readAIPage();
  expect(page.elements.filter(e=>e.tag==='SELECT').map(e=>e.label)).toEqual(['Country','Stage']);
  expect(page.elements.find(e=>e.role==='checkbox')).toMatchObject({label:'Agree to terms',checked:false});
  expect(page.elements.find(e=>e.role==='option')).toMatchObject({label:'NG +234'});
  expect(page.elements.some(e=>e.label==='GH +233')).toBe(true);
  expect(resolveAISelector('role=combobox[name=Country]').tagName).toBe('SELECT');
});
it('final verification exposes reset fields but never values or passwords',()=> {
  document.body.innerHTML='<input id="phone" value=""><input id="password" type="password" value="synthetic-secret"><input id="terms" type="checkbox" checked><select id="country"><option value="NG" selected>Nigeria</option></select>';
  const checks=verifyAIForm(aiFormFields([{selector:'css=#phone',text:'1234'},{selector:'css=#password',text:'synthetic-secret'},{selector:'css=#terms',checked:true},{selector:'css=#country',values:['NG']}]),resolveAISelector);
  expect(checks.map(e=>e.verified)).toEqual([false,true,true,true]);
  expect(JSON.stringify(checks)).not.toContain('synthetic-secret');
  expect(JSON.stringify(checks)).not.toContain('1234');
});
it('hit-tests page coordinates only within a recent unchanged viewport snapshot',()=> {
  document.body.innerHTML='<div id="option">NG +234</div>';
  const node=document.querySelector('#option')!;
  Object.defineProperty(document,'elementFromPoint',{configurable:true,value:jest.fn(()=>node)});
  jest.spyOn(node,'getBoundingClientRect').mockReturnValue({left:10,top:20,width:100,height:30} as any);
  const page=readAIPage();
  expect(resolveAIPagePoint(25,30,page.snapshotId)).toMatchObject({node,x:15,y:10});
  expect(()=>resolveAIPagePoint(-1,30,page.snapshotId)).toThrow('viewport');
  expect(()=>resolveAIPagePoint(25,30,'old')).toThrow('Snapshot');
  (window as any).kudiumbrowserAISnapshot.createdAt=Date.now()-31000;
  expect(()=>resolveAIPagePoint(25,30,page.snapshotId)).toThrow('expired');
});
