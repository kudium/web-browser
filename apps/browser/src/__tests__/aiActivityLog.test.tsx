import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { AIActivityLog } from '../components/UI/AIActivityLog';
import {
  AIActivityLogEntry,
  AIActivityLogStore,
  aiTransferLogMetadata,
  AI_ACTIVITY_LOG_LIMIT,
  mergeAIActivityLog,
} from '../browser/aiActivityLog';

const entry = (
  id: number,
  source: 'internal' | 'external' = 'internal',
): AIActivityLogEntry => ({
  id,
  time: 1000 + id,
  source,
  agent: source,
  kind: 'tool',
  tool: 'upload_files',
  summary: `Upload ${id}`,
  status: 'completed',
  tabId: 'work',
  groupName: 'Hocasa',
  tabName: 'Listings',
  durationMs: 25,
});
beforeEach(() => {
  localStorage.clear();
  Object.assign(global, {
    ResizeObserver: class {
      observe = jest.fn();
      disconnect = jest.fn();
      unobserve = jest.fn();
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: () => 800,
  });
});
it('bounds retention and merges live events ahead of a delayed snapshot without duplicates', () => {
  const store = new AIActivityLogStore();
  for (let i = 0; i < 550; i += 1)
    store.append({
      source: 'external',
      agent: 'remote',
      kind: 'tool',
      status: 'completed',
      summary: 'download file',
    });
  expect(store.read()).toHaveLength(AI_ACTIVITY_LOG_LIMIT);
  expect(store.read()[0].id).toBe(51);
  const result = mergeAIActivityLog([entry(3)], [entry(1), entry(2), entry(3)]);
  expect(result.map((value) => value.id)).toEqual([1, 2, 3]);
});
it('loads lazily, retains live entries during snapshot loading, filters and focuses a target', async () => {
  let update: (value: AIActivityLogEntry) => void = () => {};
  let resolve: (value: AIActivityLogEntry[]) => void = () => {};
  const cleanup = jest.fn();
  const ai = {
    activityLog: jest.fn(
      () =>
        new Promise<AIActivityLogEntry[]>((done) => {
          resolve = done;
        }),
    ),
    onActivityLog: jest.fn((callback) => {
      update = callback;
      return cleanup;
    }),
  };
  Object.assign(window, { electron: { ai } });
  const focus = jest.fn();
  const close = jest.fn();
  const view = render(
    <AIActivityLog open={false} onClose={close} onFocusTab={focus} />,
  );
  expect(ai.activityLog).not.toHaveBeenCalled();
  view.rerender(<AIActivityLog open onClose={close} onFocusTab={focus} />);
  act(() => update(entry(2, 'external')));
  await act(async () => resolve([entry(1)]));
  expect(screen.getByText('Upload 1')).toBeVisible();
  expect(screen.getByText('Upload 2')).toBeVisible();
  expect(screen.getAllByText('Hocasa · Listings')).toHaveLength(2);
  expect(screen.getAllByText('Hocasa · Listings')[0]).toHaveAttribute('title', 'Hocasa · Listings');
  fireEvent.change(screen.getByLabelText('Filter AI activity'), {
    target: { value: 'external' },
  });
  expect(screen.queryByText('Upload 1')).toBeNull();
  fireEvent.click(screen.getByText('Upload 2'));
  fireEvent.click(screen.getByRole('button', { name: 'Go to tab' }));
  expect(focus).toHaveBeenCalledWith('work');
  const handle = screen.getByRole('separator', { name: 'Resize activity log' });
  fireEvent.keyDown(handle, { key: 'ArrowUp' });
  await waitFor(() =>
    expect(localStorage.getItem('kudium-ai-log-height')).toBe('240'),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Hide activity log' }));
  expect(close).toHaveBeenCalledTimes(1);
  view.rerender(<AIActivityLog open={false} onClose={close} />);
  expect(cleanup).toHaveBeenCalledTimes(1);
  act(() => update(entry(3)));
  expect(screen.queryByText('Upload 3')).toBeNull();
});

it('records transfer filenames and progress without file contents, credentials or full local paths', () => {
  expect(
    aiTransferLogMetadata('upload_files', {
      paths: ['/private/project/image.png'],
      password: 'secret',
    }),
  ).toEqual({ files: ['image.png'] });
  expect(
    aiTransferLogMetadata(
      'get_download',
      {},
      {
        id: 'download-1',
        name: 'report.pdf',
        state: 'completed',
        receivedBytes: 1024,
        text: 'private data',
        url: 'https://site.test?token=secret',
        path: '/private/report.pdf',
      },
    ),
  ).toEqual({
    files: ['report.pdf'],
    downloadId: 'download-1',
    transferState: 'completed',
    receivedBytes: 1024,
  });
  expect(
    aiTransferLogMetadata('read_download', {}, { text: 'private data' }),
  ).toEqual({});
});

it('updates one tool row on completion and never restores stale running status from a delayed snapshot', () => {
  const store = new AIActivityLogStore();
  const started = store.append({
    source: 'internal',
    agent: 'AI',
    kind: 'tool',
    status: 'running',
    summary: 'read page',
    groupName: 'Hocasa',
    tabName: 'Listings',
  });
  const finished = store.update(started.id, {
    status: 'completed',
    durationMs: 20,
  })!;
  expect(store.read()).toHaveLength(1);
  expect(finished).toMatchObject({groupName: 'Hocasa', tabName: 'Listings'});
  expect(mergeAIActivityLog([finished], [started])[0].status).toBe('completed');
});

it('clears retained entries without reusing IDs or retaining old running rows', () => {
  const store = new AIActivityLogStore();
  const started = store.append({source:'internal',agent:'AI',kind:'tool',status:'running',summary:'read page'});
  expect(store.clear()).toBe(started.id);
  expect(store.read()).toEqual([]);
  expect(store.update(started.id, {status:'completed'})).toBeUndefined();
  const next = store.append({source:'external',agent:'Remote',kind:'tool',status:'running',summary:'download file'});
  expect(next.id).toBeGreaterThan(store.clearedThrough);
});

it('clears all sources and filters, rejects stale snapshots, and keeps newer live activity', async () => {
  let update: (value: AIActivityLogEntry) => void = () => {};
  let cleared: (through: number) => void = () => {};
  let snapshot: (value: AIActivityLogEntry[]) => void = () => {};
  let finishClear: (through: number) => void = () => {};
  const clearCleanup = jest.fn();
  const ai = {
    activityLog: jest.fn(() => new Promise<AIActivityLogEntry[]>(resolve => { snapshot = resolve; })),
    clearActivityLog: jest.fn(() => new Promise<number>(resolve => { finishClear = resolve; })),
    onActivityLog: jest.fn(callback => { update = callback; return jest.fn(); }),
    onActivityLogCleared: jest.fn(callback => { cleared = callback; return clearCleanup; }),
  };
  Object.assign(window, {electron:{ai}});
  const view = render(<AIActivityLog open onClose={jest.fn()} />);
  act(() => {update(entry(1));update(entry(2,'external'));});
  fireEvent.change(screen.getByLabelText('Filter AI activity'), {target:{value:'external'}});
  fireEvent.click(screen.getByRole('button', {name:'Clear activity log'}));
  expect(ai.clearActivityLog).toHaveBeenCalledTimes(1);
  act(() => {cleared(2);update(entry(3,'external'));update({...entry(1),revision:1});});
  await act(async () => {snapshot([entry(1),entry(2)]);finishClear(2);});
  expect(screen.queryByText('Upload 1')).toBeNull();
  expect(screen.queryByText('Upload 2')).toBeNull();
  expect(screen.getByText('Upload 3')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Filter AI activity'), {target:{value:'all'}});
  expect(screen.queryByText('Upload 1')).toBeNull();
  view.rerender(<AIActivityLog open={false} onClose={jest.fn()} />);
  expect(clearCleanup).toHaveBeenCalledTimes(1);
  // Clearing in another view while hidden must not resurrect retained local rows.
  view.rerender(<AIActivityLog open onClose={jest.fn()} />);
  await act(async () => snapshot([]));
  expect(screen.queryByText('Upload 3')).toBeNull();
  expect(screen.getByRole('button',{name:'Clear activity log'})).toBeDisabled();
});

it('keeps entries available and reports an actionable clear failure', async () => {
  Object.assign(window, {electron:{ai:{activityLog:jest.fn().mockResolvedValue([entry(1)]),clearActivityLog:jest.fn().mockRejectedValue(new Error('offline')),onActivityLog:jest.fn()}}});
  render(<AIActivityLog open onClose={jest.fn()} />);
  await screen.findByText('Upload 1');
  fireEvent.click(screen.getByRole('button', {name:'Clear activity log'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not clear activity. Try again.');
  expect(screen.getByText('Upload 1')).toBeVisible();
  expect(screen.getByRole('button',{name:'Clear activity log'})).toBeEnabled();
});

it('enables capture explicitly, expands redacted source, exports it and removes it on disable', async () => {
  let mode=false;
  const debugRow={...entry(1),debug:{arguments:'{"n":41}',script:'return args.n + 0 /* redacted */'}};
  const copy=jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:copy}});
  const ai={activityLog:jest.fn().mockResolvedValue([debugRow]),activityDebug:jest.fn(async(value?:boolean)=>{if(value!==undefined)mode=value;return mode;}),onActivityDebug:jest.fn(),onActivityLog:jest.fn()};
  Object.assign(window,{electron:{ai}});
  const view=render(<AIActivityLog open onClose={jest.fn()} />);
  await waitFor(()=>expect(screen.getByText('Upload 1')).toBeInTheDocument());
  expect(screen.queryByText('Captured inputs (redacted)')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Debug capture'}));
  await waitFor(()=>expect(screen.getByRole('button',{name:'Debug capture'})).toHaveAttribute('aria-pressed','true'));
  // Reopen to fetch captures made after the explicitly enabled setting.
  view.rerender(<AIActivityLog open={false} onClose={jest.fn()} />);
  view.rerender(<AIActivityLog open onClose={jest.fn()} />);
  await waitFor(()=>expect(screen.getByText('Captured inputs (redacted)')).toBeInTheDocument());
  expect(screen.getByText(debugRow.debug.script)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Copy activity log'}));
  await waitFor(()=>expect(copy).toHaveBeenCalled());expect(copy.mock.calls[0][0]).toContain('return args.n');
  fireEvent.click(screen.getByRole('button',{name:'Debug capture'}));
  await waitFor(()=>expect(screen.queryByText('Captured inputs (redacted)')).not.toBeInTheDocument());
  expect(ai.activityDebug).toHaveBeenCalledWith(false);
});

it('does not restore captured inputs from snapshots or live entries after disabling', async () => {
  let modeChanged!: (enabled:boolean)=>void;
  let live!: (value:AIActivityLogEntry)=>void;
  let snapshot!: (value:AIActivityLogEntry[])=>void;
  const ai={activityDebug:jest.fn().mockResolvedValue(true),activityLog:jest.fn(()=>new Promise<AIActivityLogEntry[]>(resolve=>{snapshot=resolve;})),onActivityDebug:jest.fn(callback=>{modeChanged=callback;return()=>{};}),onActivityLog:jest.fn(callback=>{live=callback;return()=>{};})};
  Object.assign(window,{electron:{ai}});
  render(<AIActivityLog open onClose={jest.fn()} />);
  await waitFor(()=>expect(screen.getByRole('button',{name:'Debug capture'})).toHaveAttribute('aria-pressed','true'));
  const captured={...entry(1),debug:{arguments:'{"n":41}',script:'return args.n'}};
  await act(async()=>{modeChanged(false);snapshot([captured]);});
  expect(screen.getByText('Upload 1')).toBeInTheDocument();
  expect(screen.queryByText('Captured inputs (redacted)')).not.toBeInTheDocument();
  await act(async()=>{live({...captured,id:2,summary:'Upload 2'});});
  expect(screen.queryByText('Captured inputs (redacted)')).not.toBeInTheDocument();
});
