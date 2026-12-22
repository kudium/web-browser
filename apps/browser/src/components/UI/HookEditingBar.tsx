import { useEffect, useState } from 'react';
import { Camera, MousePointer2, Redo2, Undo2, X } from 'lucide-react';

import type { HookEditingStatus, HookControl } from '../../browser/hookSession';
import { ChromeIconButton } from './ChromeIconButton';

export function HookEditingBar({ tabId }: { tabId?: string }) {
  const [states, setStates] = useState<HookEditingStatus[]>([]);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const bridge = window.electron.siteDeveloper;
    if (!bridge?.onEditing) return;
    let stale = false;
    const unsubscribe = bridge.onEditing((value) => {
      stale = true;
      setStates(value);
    });
    void bridge
      .editing()
      .then((value) => {
        if (!stale) setStates(value as HookEditingStatus[]);
      })
      .catch(() => {});
    return () => {
      stale = true;
      unsubscribe();
    };
  }, []);
  const edit = states.find((item) => item.tabId === tabId);
  useEffect(() => setMessage(''), [edit?.sessionId]);
  if (!edit) return null;
  const control = async (action: HookControl) => {
    setMessage('');
    try {
      const result = (await window.electron.siteDeveloper.editing(
        edit.sessionId,
        action,
        edit.revision,
      )) as any;
      if (action === 'capture') setMessage('Screenshot ready');
      if (action === 'publish')
        setMessage(
          result.published
            ? 'Published version ' + result.version
            : 'Submitted. Check marketplace status.',
        );
    } catch (error) {
      setMessage((error as Error).message.replace(/^.*Error: /, ''));
    }
  };
  const label = edit.picking
    ? 'Click an element or press Esc'
    : edit.busy
      ? 'Working…'
      : edit.selector
        ? 'Selected ' + edit.selector
        : edit.agent + ' · ' + edit.name;
  return (
    <section className="hook-editing-bar" aria-label="Hook editing">
      <div className="hook-editing-row">
        <span
          className="hook-editing-title"
          title={label}
          role="status"
          dir="auto"
        >
          {label}
        </span>
        <div className="hook-compare" role="group" aria-label="Compare changes">
          {(['original', 'restore'] as const).map((action) => (
            <button
              type="button"
              key={action}
              disabled={edit.busy}
              aria-pressed={edit.original === (action === 'original')}
              onClick={() => control(action)}
            >
              {action === 'original' ? 'Original' : 'Preview'}
            </button>
          ))}
        </div>
        <ChromeIconButton
          label="Undo hook edit"
          icon={Undo2}
          disabled={edit.busy || !edit.undo}
          onClick={() => control('undo')}
        />
        <ChromeIconButton
          label="Redo hook edit"
          icon={Redo2}
          disabled={edit.busy || !edit.redo}
          onClick={() => control('redo')}
        />
        <ChromeIconButton
          label={edit.picking ? 'Cancel selection' : 'Pick element'}
          icon={MousePointer2}
          aria-pressed={edit.picking}
          disabled={edit.busy}
          onClick={() => control('pick')}
        />
        <ChromeIconButton
          label="Capture page"
          icon={Camera}
          disabled={edit.busy}
          onClick={() => control('capture')}
        />
        {edit.prepared ? (
          <button
            className="hook-primary"
            type="button"
            disabled={edit.busy}
            onClick={() => control('publish')}
          >
            Publish…
          </button>
        ) : edit.dirty ? (
          <button
            className="hook-primary"
            type="button"
            disabled={edit.busy || edit.original}
            onClick={() => control('save')}
          >
            Save
          </button>
        ) : null}
        <ChromeIconButton
          className="hook-stop"
          label={edit.dirty ? 'Discard draft and stop editing' : 'Stop editing'}
          icon={X}
          onClick={() => control('discard')}
        />
      </div>
      {message && (
        <div className="hook-editing-message" role="status">
          {message}
        </div>
      )}
    </section>
  );
}
