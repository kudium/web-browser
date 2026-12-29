import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { useState } from 'react';
import { ActivityPage } from '../components/UI/ActivityPage';
import { useAssistantPanelVisible } from '../components/UI/AssistantPanelContext';
import { SidebarPanelHost } from '../components/UI/SidebarPanelHost';
import { AppManager } from '../utils/AppManager';
import { tabSnapshot } from '../utils/tabSnapshot';

jest.mock('../browser/client', () => ({
  browser: { command: jest.fn(), preferences: jest.fn(async () => ({})) },
}));
Object.assign(global, {
  ResizeObserver: jest.fn(() => ({ observe: jest.fn(), unobserve: jest.fn(), disconnect: jest.fn() })),
});
const tab = (id: string) => ({ id, name: id, url: `https://${id}.example/`, icon: '', sessionId: id }) as any;
beforeEach(() => localStorage.clear());

it('shares one tab list until the saved tabs change, without exposing it to getAll editors', () => {
  localStorage.setItem('user_apps', JSON.stringify([tab('one')]));
  const first = tabSnapshot();
  expect(tabSnapshot()).toBe(first);
  AppManager.getAll()[0].name = 'edited copy';
  expect(tabSnapshot()[0].name).toBe('one');
  localStorage.setItem('user_apps', JSON.stringify([tab('one'), tab('two')]));
  expect(tabSnapshot().map((item) => item.id)).toEqual(['one', 'two']);
});

it('leaves a hidden page alone, keeps its state, and catches up when shown', () => {
  const draws = jest.fn();
  function Page({ value, active }: { value: string; active: boolean }) {
    const [draft, setDraft] = useState('');
    draws(value, active, useAssistantPanelVisible());
    return <><input aria-label="draft" value={draft} onChange={(event) => setDraft(event.target.value)} /><p>{value}</p></>;
  }
  const view = (value: string, active: boolean) => (
    <SidebarPanelHost id="fixture" title="Fixture" active={active}><Page value={value} active={active} /></SidebarPanelHost>
  );
  const { rerender } = render(view('a', true));
  fireEvent.change(screen.getByLabelText('draft'), { target: { value: 'unsaved' } });
  rerender(view('b', false));
  expect(draws).toHaveBeenLastCalledWith('b', false, false);
  draws.mockClear();
  rerender(view('c', false));
  rerender(view('d', false));
  expect(draws).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('draft'), { target: { value: 'updated while hidden' } });
  expect(screen.getByLabelText('draft')).toHaveValue('updated while hidden');
  rerender(view('e', true));
  expect(screen.getByText('e')).toBeInTheDocument();
  expect(screen.getByLabelText('draft')).toHaveValue('updated while hidden');
});

it('loads Activity once, reads the tab list once, and draws long lists in steps', async () => {
  localStorage.setItem('user_apps', JSON.stringify([tab('one')]));
  const entries = Array.from({ length: 250 }, (_, index) => ({
    id: `entry-${index}`, title: `Update ${index}`, source: 'hook', asRead: true, createdAt: 1000,
    trigger: { profile: 'one', origin: 'https://one.example', hookName: 'Hook' },
  }));
  const request = jest.fn(async (input) => (input.action === 'list' ? structuredCloneList(entries) : undefined));
  Object.defineProperty(window, 'electron', { configurable: true, value: { activity: request, onActivityChanged: () => () => {}, browser: { tooltip: jest.fn(async () => undefined) } } });
  const getAll = jest.spyOn(AppManager, 'getAll');
  render(<Theme><ActivityPage active /></Theme>);
  await screen.findByText('Update 0');
  expect(document.querySelectorAll('.activity-item')).toHaveLength(100);
  expect(request.mock.calls.filter(([input]) => input.action === 'list')).toHaveLength(1);
  expect(getAll.mock.calls.length).toBeLessThanOrEqual(1);
  getAll.mockRestore();
  fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
  expect(document.querySelectorAll('.activity-item')).toHaveLength(200);
  act(() => { window.dispatchEvent(new CustomEvent('kudiumbrowser-open-activity', { detail: 'entry-240' })); });
  await waitFor(() => expect(document.getElementById('activity-entry-240')).toHaveClass('activity-selected'));
});
const structuredCloneList = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
