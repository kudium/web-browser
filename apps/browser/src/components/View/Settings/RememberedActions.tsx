import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@radix-ui/themes';
import type { AIActionApproval } from '../../../browser/aiActionApprovals';
import { ExternalAIClientRow } from './ExternalAIClientRow';

export function RememberedActions() {
  const [items, setItems] = useState<AIActionApproval[]>();
  const [expanded, setExpanded] = useState(false);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const revision = useRef<symbol | undefined>(undefined);
  const refresh = useCallback(async (revoke?: string) => {
    const current = Symbol();
    revision.current = current;
    setError('');
    if (revoke) setPending(revoke);
    try {
      const next = await window.electron.ai.rememberedActions(revoke);
      if (current !== revision.current) return;
      setItems(next);
      if (!next.length) setExpanded(false);
    } catch {
      if (current === revision.current)
        setError(
          revoke
            ? 'Could not revoke access. Try again.'
            : 'Could not load remembered actions.',
        );
    } finally {
      if (current === revision.current) setPending('');
    }
  }, []);
  useEffect(() => {
    if (!window.electron.ai.rememberedActions) return undefined;
    void refresh();
    const unsubscribe = window.electron.ai.onRememberedActions(
      () => void refresh(),
    );
    return () => {
      revision.current = undefined;
      unsubscribe();
    };
  }, [refresh]);
  if (!window.electron.ai.rememberedActions) return null;
  return (
    <>
      <div className="preference-row">
        <div>
          <strong>Remembered actions</strong>
          <p role={error ? 'alert' : 'status'}>
            {error ||
              (items === undefined
                ? 'Loading…'
                : items.length
                  ? `${items.length} saved on this device`
                  : 'No actions saved')}
          </p>
        </div>
        {items?.length ? (
          <Button
            type="button"
            variant="soft"
            size="1"
            aria-expanded={expanded}
            aria-controls={expanded ? 'ai-remembered-actions' : undefined}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? 'Done' : 'Manage'}
          </Button>
        ) : (
          error && (
            <div className="ai-approval-recovery">
              <Button
                type="button"
                variant="soft"
                size="1"
                onClick={() => void refresh()}
              >
                Retry
              </Button>
              <Button
                type="button"
                variant="soft"
                size="1"
                color="red"
                onClick={() => void refresh('all')}
              >
                Revoke all
              </Button>
            </div>
          )
        )}
      </div>
      {expanded && items && (
        <ul id="ai-remembered-actions" aria-label="Remembered actions">
          {items.map((item) => (
            <ExternalAIClientRow
              key={item.id}
              name={item.title}
              detail={item.detail}
              busy={!!pending}
              pending={pending === item.id}
              revokeLabel={`Revoke ${item.title} for ${item.detail}`}
              onRevoke={() => void refresh(item.id)}
            >
              {null}
            </ExternalAIClientRow>
          ))}
          <li>
            <Button
              type="button"
              size="1"
              variant="soft"
              color="red"
              disabled={!!pending}
              onClick={() => void refresh('all')}
            >
              {pending === 'all' ? 'Revoking…' : 'Revoke all'}
            </Button>
          </li>
        </ul>
      )}
    </>
  );
}
