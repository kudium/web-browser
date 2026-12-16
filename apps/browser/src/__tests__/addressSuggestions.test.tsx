import '@testing-library/jest-dom';
import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { AddressBar } from '../components/UI/AddressBar';
it('keeps the domain prominent, renders page context and preserves native editing', () => {
  const view = render(<Theme><AddressBar {...props}
    url="https://github.com/kudium/browser/pull/12?q=fix#discussion"
    pageTitle="Fix email delivery" /></Theme>);
  expect(document.querySelector('.address-domain')).toHaveTextContent('github.com');
  expect(document.querySelector('.address-page-title')).toHaveTextContent('/ Fix email delivery');
  expect(document.querySelector('.address-url-suffix')).toHaveTextContent('/kudium/browser/pull/12?q=fix#discussion');
  expect(document.querySelector('.address-display')).toHaveAttribute('aria-hidden', 'true');
  fireEvent.focus(screen.getByRole('combobox'));
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'new query' } });
  view.rerender(<Theme><AddressBar {...props} url="https://github.com/kudium/browser" fullUrl pageTitle="Fix" /></Theme>);
  expect(document.querySelector('.address-page-title')).toBeNull();
  expect(document.querySelector('.address-value')).toHaveAttribute('data-full-url', 'true');
  view.rerender(<Theme><AddressBar {...props} url="about:blank" /></Theme>);
  expect(document.querySelector('.address-display')).toBeNull();
});
import { browser } from '../browser/client';

jest.mock('../browser/client', () => ({browser:{searchSuggestions:jest.fn(()=>Promise.resolve([])),history:jest.fn(),onHistory:jest.fn(()=>()=>{}),preferences:jest.fn(()=>Promise.resolve({searchEngines:[]}))}}));
Object.assign(global,{ResizeObserver:jest.fn(()=>({observe:jest.fn(),unobserve:jest.fn(),disconnect:jest.fn()}))});
const props={placement:'header' as const,inputProps:{onChange:jest.fn()},onSubmit:jest.fn(),onCopy:jest.fn(),onSiteSettings:jest.fn(),toolsDisabled:false,expanded:false,onToggleExtensions:jest.fn(),extensions:null,tools:null};
const record={id:'history',profile:'public',url:'https://example.com/visited',title:'Example visited',visitedAt:Date.now()};
it('asks which link to copy without loading history or invoking copy on menu open', async () => {
 const copy=jest.fn(),reference=jest.fn();
 render(<Theme><AddressBar {...props} onCopy={copy} onCopyReference={reference}/></Theme>);
 fireEvent.keyDown(screen.getByRole('button',{name:'Copy link'}),{key:'ArrowDown'});
 await screen.findByRole('menuitem',{name:'Copy for AI'});
 expect(copy).not.toHaveBeenCalled();expect(reference).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('menuitem',{name:'Copy for AI'}));
 expect(reference).toHaveBeenCalledTimes(1);
 expect(copy).not.toHaveBeenCalled();
});
it('keeps input focus and supports typing, keyboard selection and click navigation',async()=>{
 (browser.history as jest.Mock).mockResolvedValue([record]);
 const navigate=jest.fn(), select=jest.fn();
 render(<Theme><AddressBar {...props} suggestionTabs={[{id:'tab',name:'Example open',url:'https://example.com/open',icon:''}]} onSuggestionTab={select} onSuggestionNavigate={navigate}/></Theme>);
 const input=screen.getByRole('combobox');input.focus();
 fireEvent.change(input,{target:{value:'example'}});
 await screen.findByRole('option',{name:/Example visited/});
 expect(input).toHaveFocus();
 fireEvent.keyDown(input,{key:'ArrowDown'});fireEvent.keyDown(input,{key:'Enter'});
 expect(select).toHaveBeenCalledWith(expect.objectContaining({id:'tab'}));
 expect(navigate).not.toHaveBeenCalled();
 fireEvent.change(input,{target:{value:'example.com'}});
 fireEvent.click(await screen.findByRole('option',{name:/Example visited/}));
 expect(navigate).toHaveBeenCalledWith(record.url);
 await waitFor(()=>expect(screen.queryByRole('listbox')).toBeNull());
});
it('excludes locked history and does not load history in private mode',async()=>{
 (browser.history as jest.Mock).mockClear().mockResolvedValue([record]);
 const {rerender}=render(<Theme><AddressBar {...props} onSuggestionNavigate={jest.fn()} hiddenHistoryProfiles={new Set(['public'])}/></Theme>);
 fireEvent.change(screen.getByRole('combobox'),{target:{value:'example'}});
 await waitFor(()=>expect(browser.history).toHaveBeenCalled());
 expect(screen.queryByRole('option',{name:/Example visited/})).toBeNull();
 fireEvent.keyDown(screen.getByRole('combobox'),{key:'Escape'});
 (browser.history as jest.Mock).mockClear();
 rerender(<Theme><AddressBar {...props} onSuggestionNavigate={jest.fn()} privateMode/></Theme>);
 fireEvent.change(screen.getByRole('combobox'),{target:{value:'example'}});
 expect(browser.history).not.toHaveBeenCalled();
 expect(screen.queryByRole('option',{name:/Example visited/})).toBeNull();
});

it('offers Chat and the full command dialog without navigating the page', async () => {
 (browser.history as jest.Mock).mockResolvedValue([]);
 const chat=jest.fn(), more=jest.fn(), navigate=jest.fn();
 render(<Theme><AddressBar {...props} onSuggestionNavigate={navigate} onChat={chat} onMoreActions={more}/></Theme>);
 fireEvent.change(screen.getByRole('combobox'),{target:{value:'Explain this page'}});
 fireEvent.click(await screen.findByRole('button',{name:'Chat'}));
 expect(chat).toHaveBeenCalledWith('Explain this page');expect(navigate).not.toHaveBeenCalled();
 fireEvent.change(screen.getByRole('combobox'),{target:{value:'Find my groups'}});
 fireEvent.click(await screen.findByRole('button',{name:'More actions'}));
 expect(more).toHaveBeenCalledWith('Find my groups');
});


it('keeps one navigation action above a matching open domain without automatically switching tabs', async () => {
  (browser.history as jest.Mock).mockResolvedValue([]);
  const navigate=jest.fn(), select=jest.fn();
  render(<Theme><AddressBar {...props} suggestionTabs={[{id:'existing',name:'Example',url:'https://example.com/',icon:''}]} onSuggestionTab={select} onSuggestionNavigate={navigate}/></Theme>);
  const input=screen.getByRole('combobox');
  fireEvent.change(input,{target:{value:'example.com'}});
  const options=await screen.findAllByRole('option');
  expect(options[0]).toHaveTextContent('Visit example.com');
  expect(options[1]).toHaveTextContent('Switch to tab');
  expect(screen.queryByRole('option',{name:/Search the web/})).toBeNull();
  fireEvent.keyDown(input,{key:'Enter'});
  expect(navigate).toHaveBeenCalledWith('example.com');
  expect(select).not.toHaveBeenCalled();
  fireEvent.change(input,{target:{value:''}});
  fireEvent.change(input,{target:{value:'example productivity'}});
  fireEvent.click(await screen.findByRole('option',{name:/Search for “example productivity”/}));
  expect(navigate).toHaveBeenLastCalledWith('example productivity');
  expect(select).not.toHaveBeenCalled();
});

const Field=({navigate,privateMode=false}:{navigate:(value:string)=>void;privateMode?:boolean})=>{const [value,setValue]=useState('');return <Theme><AddressBar {...props} inputProps={{value,onChange:event=>setValue(event.target.value)}} onEditValue={setValue} onSuggestionNavigate={navigate} privateMode={privateMode}/></Theme>;};
const typeText=(input:HTMLElement,value:string,inputType='insertText')=>{const event=new InputEvent('input',{bubbles:true,inputType});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,value);(input as HTMLInputElement).setSelectionRange(value.length,value.length);fireEvent(input,event);};
it('completes a known address inline, opens it with Enter and still offers the search',async()=>{
  (browser.history as jest.Mock).mockResolvedValue([1,2].map(id=>({...record,id:`g${id}`,url:'https://github.com/kudium',title:'Kudium',visitedAt:Date.now()-id})));
  const navigate=jest.fn();render(<Field navigate={navigate}/>);
  const input=screen.getByRole('combobox') as HTMLInputElement;input.focus();
  typeText(input,'gith');
  await waitFor(()=>expect(input.value).toBe('github.com'));
  expect([input.selectionStart,input.selectionEnd]).toEqual([4,10]);
  const options=screen.getAllByRole('option');
  expect(options[0]).toHaveTextContent('Visit github.com');expect(options[1]).toHaveTextContent('Search for “gith”');
  fireEvent.keyDown(input,{key:'ArrowDown'});expect(input.value).toBe('gith');
  fireEvent.keyDown(input,{key:'ArrowUp'});expect(input.value).toBe('github.com');
  typeText(input,'gith','deleteContentBackward');
  expect(input.value).toBe('gith');
  expect(screen.getAllByRole('option')[0]).toHaveTextContent('Search for “gith”');
  typeText(input,'githu');fireEvent.keyDown(input,{key:'Enter'});
  expect(navigate).toHaveBeenCalledWith('https://github.com/');
});
it('adds search-engine suggestions without moving the chosen row, and none in private windows',async()=>{
  (browser.history as jest.Mock).mockResolvedValue([{...record,title:'Weather diary'}]);
  let finish=(_items:string[])=>{};
  (browser.searchSuggestions as jest.Mock).mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  const navigate=jest.fn();const view=render(<Field navigate={navigate}/>);
  const input=screen.getByRole('combobox');input.focus();typeText(input,'weather');
  await screen.findByRole('option',{name:/Weather diary/});
  await waitFor(()=>expect(browser.searchSuggestions).toHaveBeenCalledWith('weather',undefined));
  fireEvent.keyDown(input,{key:'ArrowUp'});
  expect(screen.getByRole('option',{name:/Weather diary/})).toHaveAttribute('aria-selected','true');
  finish(['weather london','example.com']);
  const suggestion=await screen.findByRole('option',{name:'weather london'});
  expect(screen.getByRole('option',{name:/Weather diary/})).toHaveAttribute('aria-selected','true');
  expect(suggestion.querySelector('b')).toHaveTextContent('london');
  fireEvent.click(screen.getByRole('option',{name:'example.com'}));
  expect(navigate).toHaveBeenCalledWith('https://duckduckgo.com/?q=example.com');
  view.unmount();(browser.searchSuggestions as jest.Mock).mockClear();
  render(<Field navigate={navigate} privateMode/>);
  const hidden=screen.getByRole('combobox');hidden.focus();typeText(hidden,'weather');
  await new Promise(resolve=>setTimeout(resolve,160));
  expect(browser.searchSuggestions).not.toHaveBeenCalled();
});
