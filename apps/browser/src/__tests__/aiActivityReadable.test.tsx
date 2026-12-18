import '@testing-library/jest-dom';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AIActivityLog, doneWithoutAsking } from '../components/UI/AIActivityLog';
import { AIActivityLogEntry, aiActivitySummary } from '../browser/aiActivityLog';
import { AIActivityLogFile } from '../main/aiActivityLogFile';

it('describes actions in plain words without typed values', () => {
  expect(aiActivitySummary('click', {}, 'Pay now')).toBe('Clicked “Pay now”');
  expect(aiActivitySummary('click', { selector: 'role=button[name="Sign in"]' })).toBe('Clicked “Sign in”');
  expect(aiActivitySummary('type', { text: 'hunter2' }, 'Password')).toBe('Typed into “Password”');
  expect(aiActivitySummary('type', { text: 'hunter2' })).not.toContain('hunter2');
  expect(aiActivitySummary('navigate', { url: 'https://shop.example/cart?token=secret' })).toBe('Opened shop.example');
  expect(aiActivitySummary('upload_files', { paths: ['/a', '/b'] })).toBe('Uploaded 2 files');
  expect(aiActivitySummary('project_terminal', { command: 'echo $TOKEN' })).toBe('Ran a terminal command');
  expect(aiActivitySummary('click', {}, 'Line\nbreak\u0000')).toBe('Clicked “Line break”');
});

const entry = (id: number, extra: Partial<AIActivityLogEntry> = {}): AIActivityLogEntry => ({
  id, time: Date.now() - (100 - id) * 1000, source: 'internal', agent: 'Kudium AI', kind: 'tool', status: 'completed', summary: `Action ${id}`, ...extra,
});

it('filters to actions done without asking, searches and explains how each was allowed', async () => {
  const entries = [
    entry(1, { summary: 'Typed into “Email”', tool: 'type', sensitive: true, allowedBy: 'automatic', site: 'shop.example', tabId: 't' }),
    entry(2, { summary: 'Clicked “Pay”', tool: 'click', allowedBy: 'approved', site: 'shop.example' }),
    entry(3, { summary: 'Read the page', tool: 'read_page', site: 'news.example' }),
  ];
  expect(entries.filter(doneWithoutAsking).map((value) => value.id)).toEqual([1]);
  Object.assign(window, { electron: { ai: { activityLog: jest.fn(async () => entries), onActivityLog: jest.fn(() => () => {}) } } });
  Object.assign(global, { ResizeObserver: class { observe = jest.fn(); disconnect = jest.fn(); unobserve = jest.fn(); } });
  render(<AIActivityLog open onClose={jest.fn()} />);
  await waitFor(() => expect(screen.getByText('Read the page')).toBeVisible());
  expect(screen.getByText('Today')).toBeVisible();
  expect(screen.getByText('Auto')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Filter AI activity'), { target: { value: 'unasked' } });
  expect(screen.queryByText('Read the page')).toBeNull();
  expect(screen.getByText('Typed into “Email”')).toBeVisible();
  fireEvent.click(screen.getByText('Typed into “Email”'));
  expect(screen.getByText('Automatic (Full access)')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Filter AI activity'), { target: { value: 'all' } });
  fireEvent.change(screen.getByLabelText('Search AI activity'), { target: { value: 'news' } });
  expect(screen.getByText('Read the page')).toBeVisible();
  expect(screen.queryByText('Clicked “Pay”')).toBeNull();
});

it('keeps activity encrypted across restarts, without debug captures or expired entries', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-activity-'));
  const filename = path.join(folder, 'ai-activity.bin');
  const storage = {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'keychain',
    encryptString: (value: string) => Buffer.from(`enc:${value}`),
    decryptString: (value: Buffer) => value.toString().replace(/^enc:/, ''),
  } as any;
  const file = new AIActivityLogFile(filename, storage, () => 30);
  file.save([
    entry(1, { time: Date.now() - 40 * 86400000 }),
    entry(2, { debug: { arguments: 'secret' }, status: 'running' }),
  ]);
  expect(fs.readFileSync(filename).toString()).not.toContain('secret');
  const loaded = file.load();
  expect(loaded.map((value) => value.id)).toEqual([2]);
  expect(loaded[0].status).toBe('cancelled');
  fs.writeFileSync(filename, 'enc:not json');
  expect(file.load()).toEqual([]);
  expect(fs.existsSync(filename)).toBe(false);
  file.save([]);
  expect(fs.existsSync(filename)).toBe(false);
});
