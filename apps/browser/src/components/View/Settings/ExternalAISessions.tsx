import { useEffect, useRef, useState } from 'react';
import { Layers, LoaderCircle } from 'lucide-react';
import type { AIExternalSessions } from '../../../browser/aiExternalSessions';
import { GroupPicker } from '../../UI/GroupPicker';
import { EmptyState } from '../../UI/EmptyState';
import { PreferenceHint } from '../../UI/PreferenceHint';

export function ExternalAISessions({ active = true }: { active?: boolean }) {
  const [value, setValue] = useState<AIExternalSessions>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState<string>();
  const version = useRef(0);
  const alive = useRef(false);
  const available = !!window.electron.ai.externalSessions;
  useEffect(() => {
    if (!available || !active) return undefined;
    alive.current = true;
    const load = () => {
      const revision = version.current;
      window.electron.ai
        .externalSessions()
        .then((next) => {
          if (alive.current && revision === version.current) {
            setValue(next);
            setError('');
          }
        })
        .catch(() => {
          if (alive.current && revision === version.current)
            setError('Could not load external AI sessions.');
        });
    };
    const off = window.electron.ai.onExternalSessions((next) => {
      if (!alive.current) return;
      version.current++;
      setValue(next);
    });
    load();
    window.addEventListener('focus', load);
    return () => {
      alive.current = false;
      version.current++;
      off();
      window.removeEventListener('focus', load);
    };
  }, [available, active, retry]);
  if (!available) return null;
  const choose = async (id: string, groupId: string) => {
    setSaving(id);
    setError('');
    const revision = version.current;
    try {
      const next = await window.electron.ai.externalSessions({
        action: 'scope',
        id,
        groupId: groupId === 'all' ? null : groupId,
      });
      if (alive.current && revision === version.current) setValue(next);
    } catch (reason) {
      if (alive.current)
        setError(
          (reason as Error).message.replace(
            /^Error invoking remote method '[^']+': (Error: )?/,
            '',
          ),
        );
    } finally {
      if (alive.current) setSaving(undefined);
    }
  };
  return (
    <section
      className="preference-card ai-external-sessions"
      aria-label="External AI sessions"
    >
      <div className="ai-external-sessions-heading preference-label">
        <strong>Active sessions</strong>
        <PreferenceHint label="External AI group context">
          Each external connection has its own group context. Changing the chat
          group does not change these sessions. Group changes here apply after
          the current action finishes. Website permissions, client ceilings and
          group protections still apply.
        </PreferenceHint>
        {!!value?.sessions.length && (
          <span className="ai-settings-count">{value.sessions.length}</span>
        )}
      </div>
      {error && (
        <p role="alert" className="ai-model-help">
          {error}
        </p>
      )}
      {!value && error ? (
        <EmptyState
          title="Sessions unavailable"
          description="Try loading the session list again."
          action={{
            label: 'Retry',
            onClick: () => {
              setError('');
              setRetry((current) => current + 1);
            },
          }}
        />
      ) : !value ? (
        <p role="status" className="ai-model-help">
          <LoaderCircle
            size={12}
            className="ai-settings-loading"
            aria-hidden="true"
          />
          Loading sessions…
        </p>
      ) : !value.sessions.length ? (
        <EmptyState
          title="No active sessions"
          description="Connected sessions appear when they start using the browser."
        />
      ) : (
        value.sessions.map((session, index) => {
          const current =
            value.groups.find((group) => group.id === session.groupId)?.name ||
            (session.groupId === null ? 'All groups' : 'Unavailable group');
          const pending = session.pendingGroupId !== undefined;
          return (
            <div className="preference-row" key={session.id}>
              <div>
                <strong className="ai-external-session-name">
                  <span title={session.name}>{session.name}</span>
                  {value.sessions.filter((item) => item.name === session.name)
                    .length > 1 && (
                    <small className="ai-external-session-number">
                      {index + 1}
                    </small>
                  )}
                </strong>
                <p>
                  {pending && <>Current: {current} · </>}
                  {session.stopped
                    ? 'Stopped'
                    : session.working
                      ? 'Working'
                      : 'Ready'}
                </p>
                {pending && (
                  <p role="status">Changing after the current action…</p>
                )}
                {session.error && <p role="alert">{session.error}</p>}
              </div>
              <GroupPicker
                label={`Group for ${session.name} (${index + 1})`}
                value={
                  (pending ? session.pendingGroupId : session.groupId) ?? 'all'
                }
                options={[
                  {
                    id: 'all',
                    name: 'All groups',
                    leadingIcon: <Layers size={14} />,
                  },
                  ...value.groups.map((group) => ({
                    id: group.id,
                    name: group.name,
                    detail: `@${group.slug}`,
                  })),
                ]}
                disabled={saving !== undefined}
                onChange={(groupId) => {
                  void choose(session.id, groupId);
                }}
              />
            </div>
          );
        })
      )}
    </section>
  );
}
