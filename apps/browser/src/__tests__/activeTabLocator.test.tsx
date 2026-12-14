import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ActiveTabLocator } from '../components/UI/ActiveTabLocator';
import type { IApp } from '../types';

jest.mock('../components/UI/TabIcon', () => ({TabIcon: () => <span data-testid="favicon" />}));
const tab = {id:'active',name:'Current page',icon:'',url:'https://app.test'} as IApp;
let rect: {top:number;bottom:number;height:number};
let resizeCallbacks: (() => void)[];
const bounds = (value: typeof rect) => value as DOMRect;
beforeEach(() => {
  Object.defineProperty(window, 'CSS', {value:{escape:(value:string)=>value},configurable:true});
  jest.useFakeTimers();
  rect = {top:40,bottom:74,height:34};
  resizeCallbacks = [];
  jest.spyOn(window,'requestAnimationFrame').mockImplementation(callback => window.setTimeout(() => callback(0), 1));
  jest.spyOn(window,'cancelAnimationFrame').mockImplementation(() => {});
  global.ResizeObserver = jest.fn().mockImplementation(callback => {
    resizeCallbacks.push(callback);
    return {observe:jest.fn(),unobserve:jest.fn(),disconnect:jest.fn()};
  });
});
afterEach(() => {jest.restoreAllMocks();jest.useRealTimers();});
function setup(currentTab = tab) {
  const root=document.createElement('nav');
  root.getBoundingClientRect=()=>bounds({top:0,bottom:100,height:100});
  const row=document.createElement('button');
  row.dataset.sidebarTabId=tab.id;
  row.getBoundingClientRect=()=>bounds(rect);
  root.append(row);document.body.append(root);
  const reveal=jest.fn();
  const view=render(<ActiveTabLocator tab={currentTab} groupId="group" list={{current:root}} onReveal={reveal}/>);
  return {root,row,reveal,...view,cleanup:()=>{view.unmount();root.remove();}};
}
it('shows the favicon and direction for clipped rows, then hides after reveal',()=>{
  const view=setup();
  expect(screen.queryByRole('button',{name:'Show active tab: Current page'})).toBeNull();
  rect={top:120,bottom:154,height:34};act(()=>{fireEvent.scroll(view.root);jest.runOnlyPendingTimers();});
  expect(screen.getByRole('button',{name:'Show active tab: Current page'})).toHaveAttribute('data-direction','below');
  expect(screen.getByTestId('favicon')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Show active tab: Current page'}));expect(view.reveal).toHaveBeenCalledTimes(1);
  rect={top:-10,bottom:24,height:34};act(()=>{fireEvent.scroll(view.root);jest.runOnlyPendingTimers();});
  expect(screen.getByRole('button',{name:'Show active tab: Current page'})).toHaveAttribute('data-direction','above');
  rect={top:40,bottom:74,height:34};act(()=>{resizeCallbacks.forEach(callback=>callback());jest.runOnlyPendingTimers();});
  expect(screen.queryByRole('button',{name:'Show active tab: Current page'})).toBeNull();view.cleanup();
});
it('reveals collapsed nested rows and reacts after expansion transitions',()=>{
  const view=setup();view.root.setAttribute('inert','');
  act(()=>{fireEvent.scroll(view.root);jest.runOnlyPendingTimers();});
  expect(screen.getByRole('button',{name:'Show active tab: Current page'})).toBeInTheDocument();
  view.root.removeAttribute('inert');act(()=>{fireEvent.transitionEnd(view.root);jest.runOnlyPendingTimers();});
  expect(screen.queryByRole('button',{name:'Show active tab: Current page'})).toBeNull();view.cleanup();
});

it('drops stale selection state and cleans up scroll tracking when unmounted',()=>{
  rect={top:120,bottom:154,height:34};
  const view=setup();
  expect(screen.getByRole('button',{name:'Show active tab: Current page'})).toBeInTheDocument();
  const next=document.createElement('button');next.dataset.sidebarTabId='next';
  next.getBoundingClientRect=()=>bounds({top:10,bottom:44,height:34});view.root.append(next);
  view.rerender(<ActiveTabLocator tab={{...tab,id:'next',name:'Next page'}} groupId="group" list={{current:view.root}} onReveal={view.reveal}/>);
  expect(screen.queryByRole('button',{name:/Show active tab/})).toBeNull();
  const remove=jest.spyOn(view.root,'removeEventListener');view.cleanup();
  expect(remove).toHaveBeenCalledWith('scroll',expect.any(Function));
});

it('never shows or tracks a favorite tab outside the space list', () => {
  rect = { top:120, bottom:154, height:34 };
  const view = setup({ ...tab, favorite:true });
  expect(screen.queryByRole('button', { name:/Show active tab/ })).toBeNull();
  expect(ResizeObserver).not.toHaveBeenCalled();
  act(() => { fireEvent.scroll(view.root); jest.runOnlyPendingTimers(); });
  expect(screen.queryByRole('button', { name:/Show active tab/ })).toBeNull();
  expect(view.reveal).not.toHaveBeenCalled();
  view.cleanup();
});

it.each(['favorite', 'tabFavorite'])('hides immediately for %s and resumes after removal', (favoriteField) => {
  rect = { top:120, bottom:154, height:34 };
  const view = setup();
  expect(screen.getByRole('button', { name:/Show active tab/ })).toBeInTheDocument();
  const remove = jest.spyOn(view.root, 'removeEventListener');
  const list = { current:view.root };
  view.rerender(<ActiveTabLocator tab={{...tab,[favoriteField]:true}} groupId="group" list={list} onReveal={view.reveal}/>);
  expect(screen.queryByRole('button', { name:/Show active tab/ })).toBeNull();
  expect(remove).toHaveBeenCalledWith('scroll', expect.any(Function));
  view.rerender(<ActiveTabLocator tab={{...tab,[favoriteField]:false}} groupId="group" list={list} onReveal={view.reveal}/>);
  expect(screen.getByRole('button', { name:/Show active tab/ })).toBeInTheDocument();
  view.cleanup();
});
