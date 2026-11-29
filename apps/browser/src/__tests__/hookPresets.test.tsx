import '@testing-library/jest-dom';
import {fireEvent,render,screen} from '@testing-library/react';
import {Theme} from '@radix-ui/themes';
import {HookPresets} from '../components/UI/HookPresets';
beforeAll(()=>{global.ResizeObserver=jest.fn().mockImplementation(()=>({observe:jest.fn(),unobserve:jest.fn(),disconnect:jest.fn()}));});
function fixture(canRun=true){
 const onInsert=jest.fn(),onEnable=jest.fn();
 render(<Theme><HookPresets disabled={false} stage="css" source="" canRun={canRun} onInsert={onInsert} onEnable={onEnable}/></Theme>);
 fireEvent.click(screen.getByRole('button',{name:'Examples'}));
 return{onInsert,onEnable,search:screen.getByRole('searchbox',{name:'Search hook examples'})};
}
it('finds and inserts a sidebar example in its correct lifecycle stage',()=>{
 const f=fixture();fireEvent.change(f.search,{target:{value:'garden'}});
 expect(screen.getByRole('status')).toHaveTextContent('1 example');
 expect(screen.getByRole('button',{name:'Sidebar space: quiet garden canvas'})).toHaveAttribute('aria-pressed','true');
 expect(screen.getByText(/Move onto the web page for 4 seconds/)).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:'Insert code'}));
 expect(f.onInsert).toHaveBeenCalledWith(expect.stringContaining("surface:{type:'space'"),'after');
});
it('searches descriptions and disables hidden selections when no results match',()=>{
 const f=fixture();fireEvent.change(f.search,{target:{value:'crumbs'}});
 expect(screen.getByRole('button',{name:'Decoration: mischievous cookie cat'})).toBeVisible();
 fireEvent.change(f.search,{target:{value:'unfindable example'}});
 expect(screen.getByText('No matching examples')).toBeVisible();
 expect(screen.getByRole('button',{name:'Enable & run'})).toBeDisabled();
 expect(screen.getByRole('button',{name:'Insert code'})).toBeDisabled();
 fireEvent.click(screen.getByRole('button',{name:'Clear example search'}));
 expect(f.search).toHaveValue('');
 expect(screen.getByRole('button',{name:'Dark mode'})).toHaveAttribute('aria-pressed','true');
});
it('enables the filtered example while preserving the dirty-editor run restriction',()=>{
 const f=fixture();fireEvent.change(f.search,{target:{value:'garden'}});
 fireEvent.click(screen.getByRole('button',{name:'Enable & run'}));
 expect(f.onEnable).toHaveBeenCalledWith(expect.objectContaining({id:'decoration-space',stage:'after'}));
});
it('keeps Enable & run disabled when the editor has unsaved changes',()=>{
 const f=fixture(false);fireEvent.change(f.search,{target:{value:'garden'}});
 expect(screen.getByRole('button',{name:'Enable & run'})).toBeDisabled();
 expect(screen.getByRole('button',{name:'Insert code'})).toBeEnabled();
});
