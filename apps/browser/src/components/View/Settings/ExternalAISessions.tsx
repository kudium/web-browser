import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Layers, LoaderCircle } from 'lucide-react';
import type {
  AIExternalSession,
  AIExternalSessionRequest,
  AIExternalSessions,
} from '../../../browser/aiExternalSessions';
import { GroupPicker } from '../../UI/GroupPicker';
import { EmptyState } from '../../UI/EmptyState';
import { PreferenceHint } from '../../UI/PreferenceHint';
import { AI_ACCESS_MODES } from '../../../browser/aiPermissions';
import { ExternalAIClientRow } from './ExternalAIClientRow';

export function ExternalAISessions({ active = true }: { active?: boolean }) {
  const [value, setValue] = useState<AIExternalSessions>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState<string>();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const version = useRef(0);
  const alive = useRef(false);
  const available = !!window.electron.ai.externalSessions;
  useEffect(() => {
    if (!available || !active) return undefined;
    alive.current = true;
    const generations = version;
    const load = () => {
      const revision = generations.current;
      window.electron.ai
        .externalSessions()
        .then((next) => {
          if (alive.current && revision === generations.current) {
            setValue(next);
            setError('');
          }
          return next;
        })
        .catch(() => {
          if (alive.current && revision === generations.current)
            setError('Could not load external AI sessions.');
        });
    };
    const off = window.electron.ai.onExternalSessions((next) => {
      if (!alive.current) return;
      generations.current++;
      setValue(next);
    });
    load();
    window.addEventListener('focus', load);
    return () => {
      alive.current = false;
      generations.current++;
      off();
      window.removeEventListener('focus', load);
    };
  }, [available, active, retry]);
  if (!available) return null;
  const changeSession = async (request: AIExternalSessionRequest) => {
    const { id } = request;
    setSaving(id);
    setError('');
    const revision = version.current;
    try {
      const next = await window.electron.ai.externalSessions(request);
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
  const clients = new Map<string, AIExternalSession[]>();
  for (const session of value?.sessions || []) {
    // Display grouping never combines controllers, consent or selected scopes.
    const key = session.clientId || session.id;
    const connections = clients.get(key) || [];
    connections.push(session);
    clients.set(key, connections);
  }
  const disconnect = async (session: AIExternalSession) => {
    setSaving(session.id);
    setError('');
    const revision = version.current;
    try {
      const next = await window.electron.ai.externalSessions({
        action: 'disconnect',
        id: session.id,
      });
      if (alive.current && revision === version.current) setValue(next);
    } catch {
      if (alive.current)
        setError('Could not disconnect this connection. Try again.');
    } finally {
      if (alive.current) setSaving(undefined);
    }
  };
  const status = (session: AIExternalSession) =>
    session.stopped ? 'Stopped' : session.working ? 'Working' : 'Idle';
  const activity = (session: AIExternalSession) =>
    [
      status(session),
      AI_ACCESS_MODES.find((mode) => mode.id === session.accessMode)?.name,
      session.lastTool?.replace(/_/g, ' '),
      session.lastUsedAt
        ? new Date(session.lastUsedAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })
        : undefined,
      session.tabName,
    ]
      .filter(Boolean)
      .join(' · ');
  const renderSession = (
    session: AIExternalSession,
    index: number,
    multiple: boolean,
  ) => {
    const current =
      value!.groups.find((group) => group.id === session.groupId)?.name ||
      (session.groupId === null ? 'All groups' : 'Unavailable group');
    const pending = session.pendingGroupId !== undefined;
    const label = multiple
      ? `Connection ${session.id.slice(0, 8)}`
      : session.name;
    return (
      <ExternalAIClientRow
        key={session.id}
        name={label}
        detail={activity(session)}
        detailTitle={[
          session.startedAt
            ? `Started ${new Date(session.startedAt).toLocaleString()}`
            : undefined,
          session.lastUsedAt
            ? `Last used ${new Date(session.lastUsedAt).toLocaleString()}`
            : undefined,
          session.tabName,
          session.accessLimit,
        ]
          .filter(Boolean)
          .join(' · ')}
        busy={saving !== undefined}
        pending={saving === session.id}
        revokeLabel={`Disconnect ${session.name} connection ${session.id.slice(0, 8)}`}
        onRevoke={() => {
          void disconnect(session);
        }}
      >
        <div className="ai-external-session-context">
          <GroupPicker
            contentClassName="ai-scope-options"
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
              ...value!.groups.map((group) => ({
                id: group.id,
                name: group.name,
                detail: group.slug ? `@${group.slug}` : 'Collection',
                leadingIcon: group.slug ? undefined : <Layers size={14} />,
              })),
            ]}
            disabled={saving !== undefined}
            onChange={(groupId) => {
              void changeSession({
                action: 'scope',
                id: session.id,
                groupId: groupId === 'all' ? null : groupId,
              });
            }}
          />
          {session.sessionFullAccess !== undefined && (
            <button
              type="button"
              className="ai-session-access"
              disabled={saving !== undefined || session.stopped}
              aria-label={`${session.sessionFullAccess ? 'Remove' : 'Give'} Full access for ${session.name} (${index + 1})`}
              onClick={() =>
                void changeSession({
                  action: 'full-access',
                  id: session.id,
                  enabled: !session.sessionFullAccess,
                })
              }
            >
              {session.sessionFullAccess
                ? 'Remove Full access'
                : 'Give Full access…'}
            </button>
          )}
          {pending && (
            <p role="status">
              Current: {current}. Changing after the current action…
            </p>
          )}
          {session.error && <p role="alert">{session.error}</p>}
        </div>
      </ExternalAIClientRow>
    );
  };
  return (
    <section
      className="preference-card ai-external-sessions"
      aria-label="External AI sessions"
    >
      <div className="ai-external-sessions-heading preference-label">
        <strong>Connected AI</strong>
        <PreferenceHint label="External AI group context">
          An AI can open several connections. Expand it to see activity and
          manage each connection. Group context and approvals stay separate per
          connection. Full access lasts until that connection ends.
        </PreferenceHint>
        {!!value?.sessions.length && (
          <span className="ai-settings-count">{clients.size}</span>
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
          title="No connected AI"
          description="Connected sessions appear when they start using the browser."
        />
      ) : (
        [...clients].map(([id, sessions]) => {
          if (sessions.length === 1)
            return (
              <ul className="ai-external-connections" key={id}>
                {renderSession(
                  sessions[0],
                  value.sessions.indexOf(sessions[0]),
                  false,
                )}
              </ul>
            );
          const latest = sessions.reduce((a, b) =>
            (b.lastUsedAt || 0) > (a.lastUsedAt || 0) ? b : a,
          );
          const working = sessions.filter((session) => session.working).length;
          const fullCount = sessions.filter(
            (session) => session.accessMode === 'full',
          ).length;
          const open = expanded.has(id);
          return (
            <div className="ai-external-client" key={id}>
              <button
                type="button"
                className="ai-external-client-summary"
                aria-expanded={open}
                onClick={() =>
                  setExpanded((previous) => {
                    const next = new Set(previous);
                    if (open) next.delete(id);
                    else next.add(id);
                    return next;
                  })
                }
              >
                <ChevronRight size={14} aria-hidden="true" />
                <span>
                  <strong title={latest.name}>{latest.name}</strong>
                  <small>
                    {working ? `${working} working` : 'Idle'} ·{' '}
                    {sessions.length} connections
                    {fullCount > 0 && fullCount < sessions.length
                      ? ` · ${fullCount} with Full access`
                      : latest.accessMode
                        ? ` · ${AI_ACCESS_MODES.find((mode) => mode.id === latest.accessMode)?.name}`
                        : ''}
                    {latest.lastTool
                      ? ` · ${latest.lastTool.replace(/_/g, ' ')}`
                      : ''}
                  </small>
                </span>
              </button>
              {open && (
                <ul className="ai-external-connections">
                  {sessions.map((session) =>
                    renderSession(
                      session,
                      value.sessions.indexOf(session),
                      true,
                    ),
                  )}
                </ul>
              )}
            </div>
          );
        })
      )}
    </section>
  );
}
