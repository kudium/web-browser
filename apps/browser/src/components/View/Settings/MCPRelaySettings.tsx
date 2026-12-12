/* eslint jsx-a11y/label-has-associated-control: ["error", { "assert": "htmlFor" }] */
import { useEffect, useRef, useState } from 'react';
import { Button, Switch } from '@radix-ui/themes';
import { Copy, LoaderCircle } from 'lucide-react';
import type { MCPRelayStatus, RelayCeiling } from '../../../browser/mcpRelay';
import {
  RELAY_CEILINGS,
  RELAY_DEFAULT_URL,
  relayRequestDeadline,
  relayErrorMessage,
} from '../../../browser/mcpRelay';
import { useAccountSignIn } from './useAccountSignIn';
import { AccountConnectionPrompt } from './AccountConnectionPrompt';
import { ExternalAIClientRow } from './ExternalAIClientRow';
import { PreferenceHint } from '../../UI/PreferenceHint';

/**
 * Cloud relay: lets claude.ai-style connectors reach this browser without a
 * manual tunnel. Off by default; account pairing creates a device token kept in
 * the private store; the human chooses each remote connector’s access limit.
 */
export function MCPRelaySettings({
  active = true,
  view,
  externalEnabled,
  onQuickTunnelChange,
  onRelayChange,
  onOpenAccount,
  onEnableExternal,
}: {
  active?: boolean;
  view?: 'relay' | 'tunnel' | 'hidden';
  externalEnabled: boolean;
  onOpenAccount?: () => void;
  onEnableExternal?: () => Promise<boolean>;
  onQuickTunnelChange?: (status: MCPRelayStatus['quickTunnel']) => void;
  onRelayChange?: (status: MCPRelayStatus) => void;
}) {
  const [status, setStatus] = useState<MCPRelayStatus>();
  const [relayUrl, setRelayUrl] = useState(RELAY_DEFAULT_URL);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [connectorPending, setConnectorPending] = useState<string>();
  const revision = useRef(0);
  const latestEvent = useRef<MCPRelayStatus | undefined>(undefined);
  const acting = useRef(false);
  const mounted = useRef(active);
  const lifecycle = useRef(0);
  const cancellation = useRef(new AbortController());
  useEffect(() => {
    mounted.current = active;
    cancellation.current = new AbortController();
    if (active) {
      setBusy(false);
      setConnectorPending(undefined);
    }
    return () => {
      mounted.current = false;
      lifecycle.current++;
      revision.current++;
      acting.current = false;
      cancellation.current.abort();
    };
  }, [active]);
  const apply = async (
    request: Parameters<typeof window.electron.ai.mcpRelay>[0],
  ) => {
    if (acting.current) return undefined;
    acting.current = true;
    setConnectorPending(
      'connectorId' in request ? request.connectorId : undefined,
    );
    const current = ++revision.current;
    const cycle = lifecycle.current;
    setBusy(true);
    setError('');
    try {
      const next = await relayRequestDeadline(
        (async () => {
          if (
            ((request.action === 'enable' && request.enabled) ||
              (request.action === 'quickTunnel' && request.running)) &&
            !externalEnabled
          ) {
            if (!onEnableExternal || !(await onEnableExternal()))
              throw new Error(
                'External control could not start. Check the local port and try again.',
              );
            if (cycle !== lifecycle.current)
              throw new Error('Relay request cancelled.');
          }
          return window.electron.ai.mcpRelay(request);
        })(),
        request.action === 'status' ? 5000 : 40000,
        cancellation.current.signal,
      );
      if (mounted.current && current === revision.current) {
        setStatus(next);
        setRelayUrl(next.relayUrl);
      }
      return next;
    } catch (reason) {
      const recovered =
        (request.action === 'connect' ||
          request.action === 'retry' ||
          request.action === 'enable') &&
        current !== revision.current &&
        latestEvent.current?.connected;
      const cancelled =
        reason instanceof Error &&
        /was turned off while|Relay request cancelled/.test(reason.message);
      if (
        mounted.current &&
        cycle === lifecycle.current &&
        !recovered &&
        !cancelled
      )
        setError(relayErrorMessage(reason));
      return undefined;
    } finally {
      if (cycle === lifecycle.current) acting.current = false;
      if (mounted.current && cycle === lifecycle.current) {
        setConnectorPending(undefined);
        setBusy(false);
      }
    }
  };
  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    // Older preloads (and settings tests) have no relay API: render nothing live.
    if (
      typeof window.electron.ai.mcpRelay !== 'function' ||
      typeof window.electron.ai.onMCPRelay !== 'function'
    )
      return undefined;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing || acting.current) return;
      refreshing = true;
      const current = revision.current;
      try {
        const value = await relayRequestDeadline(
          window.electron.ai.mcpRelay({ action: 'status' }),
          5000,
          cancellation.current.signal,
        );
        if (alive && current === revision.current) {
          setStatus(value);
          setRelayUrl(value.relayUrl);
          setError('');
        }
      } catch (reason) {
        if (alive && current === revision.current)
          setError(relayErrorMessage(reason));
      } finally {
        refreshing = false;
      }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    const stop = window.electron.ai.onMCPRelay((value) => {
      if (alive) {
        revision.current++;
        latestEvent.current = value;
        setStatus(value);
        setError('');
      }
    });
    return () => {
      alive = false;
      window.removeEventListener('focus', refresh);
      stop();
    };
  }, [active]);
  useEffect(() => {
    if (status?.quickTunnel) onQuickTunnelChange?.(status.quickTunnel);
  }, [status?.quickTunnel, onQuickTunnelChange]);
  useEffect(() => {
    if (status) onRelayChange?.(status);
  }, [status, onRelayChange]);
  const apiAvailable =
    typeof window.electron.ai.mcpRelay === 'function' &&
    typeof window.electron.ai.onMCPRelay === 'function';
  const accountUnavailable =
    !apiAvailable || status?.account?.available === false;
  const signedOut = status?.account?.signedIn === false;
  const signIn = useAccountSignIn(active && !accountUnavailable && signedOut);
  const connection = !status
    ? apiAvailable
      ? 'Checking relay…'
      : 'Unavailable'
    : status.connected
      ? 'Connected'
      : busy
        ? 'Connecting…'
        : signedOut && !status.enabled
          ? 'Sign in to use cloud relay'
          : !status.enabled
            ? 'Off'
            : !externalEnabled
              ? 'Paused'
              : status.reconnectInMs !== undefined
                ? 'Reconnecting…'
                : 'Connecting…';
  const issue =
    (signedOut ? signIn.error : '') ||
    error ||
    (status?.error ? relayErrorMessage(new Error(status.error)) : '') ||
    (!status?.connected &&
    !accountUnavailable &&
    signedOut &&
    status?.account?.reason
      ? status.account.reason
      : '');
  const connecting =
    !!status?.paired &&
    status.enabled &&
    externalEnabled &&
    !status.connected &&
    !status.needsPairing;
  const quickTunnelControls = (
    <>
      <div className="preference-row">
        <div>
          <div className="preference-label">
            <strong>
              {view === 'tunnel' ? 'Cloudflare tunnel' : 'Quick tunnel'}
            </strong>
            {view !== 'tunnel' && (
              <PreferenceHint label="Quick tunnel">
                Fallback without the relay: runs the cloudflared you installed
                (never downloaded by Kudium) to expose the local MCP endpoint at
                a temporary trycloudflare.com address. The connection token
                still applies. Stops when turned off or when Kudium quits.
              </PreferenceHint>
            )}
          </div>
          <p className="ai-model-help">
            {status?.quickTunnel.running
              ? status.quickTunnel.ready && status.quickTunnel.url
                ? view === 'tunnel'
                  ? 'Connected'
                  : `${status.quickTunnel.url}/mcp`
                : status.quickTunnel.url
                  ? 'Connecting to Cloudflare…'
                  : 'Starting…'
              : status?.quickTunnel.available
                ? 'Temporary HTTPS address. No account needed.'
                : 'Install cloudflared first: brew install cloudflared.'}
          </p>
        </div>
        <Button
          variant="soft"
          disabled={
            busy ||
            (!status?.quickTunnel.running &&
              ((!externalEnabled && !onEnableExternal) ||
                !status?.quickTunnel.available))
          }
          onClick={() =>
            apply({
              action: 'quickTunnel',
              running: !status?.quickTunnel.running,
            })
          }
        >
          {status?.quickTunnel.running
            ? 'Stop tunnel'
            : view === 'tunnel'
              ? 'Start tunnel'
              : 'Use quick tunnel'}
        </Button>
      </div>
      {(status?.quickTunnel.error || (view === 'tunnel' && error)) && (
        <p className="ai-model-help" role="alert">
          {status?.quickTunnel.error || error}
        </p>
      )}
    </>
  );
  if (view === 'hidden') return null;
  if (view === 'tunnel')
    return <div className="ai-tunnel-settings">{quickTunnelControls}</div>;
  return (
    <div className="preference-card ai-relay-settings">
      <div className="preference-row ai-relay-heading">
        <div>
          <div className="preference-label">
            <strong>Cloud relay</strong>
            <PreferenceHint label="Cloud relay">
              Turn on to let approved cloud assistants connect. This also
              enables External control. Keeps one outgoing connection from this
              browser to the Kudium relay so cloud assistants (claude.ai
              connectors and similar) can reach it without a tunnel. The relay
              forwards requests and keeps no browser state; third-party clients
              are decrypted at the relay, Kudium&apos;s own clients stay
              end-to-end encrypted. Every remote connector is approved here,
              with Full access selected by default, and cannot touch project
              folders, scripts or terminals unless you allow it below. Turning
              off external control or the relay drops every remote session at
              once.
            </PreferenceHint>
          </div>
          <div className="ai-relay-status" role="status">
            {connecting && (
              <LoaderCircle
                size={13}
                className="ai-relay-spinner"
                aria-hidden="true"
              />
            )}
            <span>
              {!status && issue
                ? 'Could not check relay'
                : signedOut &&
                    !accountUnavailable &&
                    !status?.connected &&
                    status?.account?.reason
                  ? 'Sign in required'
                  : status?.needsPairing
                    ? 'Reconnect required'
                    : (status?.error || status?.account?.reason) &&
                        !status?.connected
                      ? 'Connection interrupted'
                      : connection.replace(/\.$/, '')}
            </span>
          </div>
          {issue && (
            <p className="ai-model-help" role="alert">
              {issue}
            </p>
          )}
        </div>
        <div className="ai-relay-heading-actions">
          {issue && apiAvailable && !signedOut && (
            <Button
              size="1"
              variant="ghost"
              disabled={busy}
              onClick={() =>
                apply(
                  !status
                    ? { action: 'status' }
                    : !status.enabled || !status.paired || status.needsPairing
                      ? { action: 'enable', enabled: true }
                      : { action: 'retry' },
                )
              }
            >
              Retry
            </Button>
          )}
          {signedOut && !accountUnavailable && (
            <Button
              size="1"
              variant="soft"
              disabled={
                busy || signIn.busy || signIn.status?.phase === 'connecting'
              }
              onClick={() =>
                typeof window.electron?.browser?.accountSync === 'function'
                  ? signIn.action('connect')
                  : onOpenAccount?.()
              }
            >
              {signIn.busy ? 'Signing in…' : 'Sign in'}
            </Button>
          )}
          {apiAvailable &&
            (!accountUnavailable || status?.paired) &&
            (!signedOut || status?.paired) && (
              <Switch
                checked={!!status?.enabled}
                disabled={
                  busy ||
                  !status ||
                  (!status.enabled &&
                    ((!status.paired && signedOut) ||
                      (!externalEnabled && !onEnableExternal)))
                }
                onCheckedChange={(enabled) =>
                  apply({ action: 'enable', enabled })
                }
                aria-label="Cloud relay"
                title="Allow cloud assistants to connect to this browser"
              />
            )}
        </div>
      </div>
      {signedOut && signIn.status?.phase === 'connecting' && (
        <AccountConnectionPrompt
          code={signIn.status.userCode}
          busy={signIn.busy}
          onContinue={() => signIn.action('connect')}
          onCancel={() => signIn.action('cancel')}
        />
      )}
      {accountUnavailable && (
        <p className="preference-card-note" role="status">
          {status?.account?.reason ||
            'Cloud relay is unavailable in this environment. Open a regular Kudium browser window.'}
        </p>
      )}
      {status?.paired && !view && (
        <>
          {status.enabled && status.urls && (
            <div className="ai-relay-connector-url">
              <span className="ai-relay-url-label">Connector URL</span>
              <div className="ai-setup-command-row ai-relay-url-row">
                <code>
                  <span>{status.urls.path || status.urls.host}</span>
                </code>
                <button
                  type="button"
                  className="chrome-icon-button workspace-row-action ai-setup-copy"
                  aria-label="Copy connector URL"
                  title="Copy connector URL"
                  onClick={() =>
                    navigator.clipboard
                      .writeText(status.urls!.path || status.urls!.host || '')
                      .catch((reason) => setError(relayErrorMessage(reason)))
                  }
                >
                  <Copy size={14} />
                </button>
              </div>
              <details className="ai-relay-advanced ai-relay-assistant-guide">
                <summary>Connect an assistant</summary>
                <ol>
                  <li>
                    Add this URL as a remote MCP server in your assistant’s
                    connector settings.
                  </li>
                  <li>
                    Sign in when asked, then approve the connection in Kudium.
                  </li>
                  <li>Keep Kudium open and cloud relay on while using it.</li>
                </ol>
                <p className="ai-model-help">
                  Your assistant must support remote MCP with OAuth.
                </p>
              </details>
            </div>
          )}
        </>
      )}
      <details className="ai-relay-diagnostics">
        <summary>Connection details</summary>
        {apiAvailable && (
          <section className="ai-relay-manual-pairing">
            <div className="preference-label">
              <strong>Manual pairing</strong>
            </div>
            <div className="ai-relay-pairing">
              <div className="ai-relay-field">
                <label htmlFor="ai-relay-url">Relay</label>
                <input
                  id="ai-relay-url"
                  type="url"
                  value={relayUrl}
                  disabled={busy}
                  onChange={(event) => setRelayUrl(event.target.value)}
                />
              </div>
              <div className="ai-relay-field">
                <label htmlFor="ai-relay-token">Device token</label>
                <input
                  id="ai-relay-token"
                  type="password"
                  autoComplete="off"
                  placeholder="kd_…"
                  value={token}
                  disabled={busy}
                  onChange={(event) => setToken(event.target.value)}
                />
              </div>
              <Button
                variant="soft"
                disabled={busy || !token.trim()}
                onClick={async () => {
                  const next = await apply({
                    action: 'pair',
                    relayUrl,
                    deviceToken: token.trim(),
                  });
                  if (next) setToken('');
                }}
              >
                Pair
              </Button>
              <p className="ai-model-help">
                Create a token in the{' '}
                <a
                  href="https://browser.kudium.com/account#devices"
                  target="_blank"
                  rel="noreferrer"
                >
                  account dashboard
                </a>{' '}
                under Devices → Browser connections. Custom relay tokens come
                from its administrator. Never share device tokens with AI.
              </p>
            </div>
          </section>
        )}

        {status?.paired && (
          <>
            <div className="preference-row">
              <div>
                <div className="preference-label">
                  <strong>Project tools</strong>
                  <PreferenceHint label="Remote project tools">
                    Allow cloud assistants to use files, scripts and terminals
                    with the same permissions as local agents.
                  </PreferenceHint>
                </div>
              </div>
              <Switch
                checked={!!status.allowProjectTools}
                disabled={busy}
                onCheckedChange={(allowed) =>
                  apply({ action: 'projectTools', allowed })
                }
                aria-label="Allow project tools remotely"
              />
            </div>
            {status.connectors.length ? (
              <ul className="ai-relay-connectors">
                {status.connectors.map((connector) => (
                  <ExternalAIClientRow
                    key={connector.id}
                    name={connector.name}
                    busy={busy}
                    pending={connectorPending === connector.id}
                    detail={`${connector.requests} request${connector.requests === 1 ? '' : 's'}${connector.lastSeen ? ` · last ${new Date(connector.lastSeen).toLocaleString()}` : ''}`}
                    revokeLabel={`Revoke ${connector.name} cloud connector`}
                    onRevoke={() =>
                      void apply({
                        action: 'revoke',
                        connectorId: connector.id,
                      })
                    }
                  >
                    <select
                      aria-label={`Ceiling for ${connector.name}`}
                      value={connector.ceiling}
                      disabled={busy}
                      onChange={(event) =>
                        apply({
                          action: 'ceiling',
                          connectorId: connector.id,
                          ceiling: event.target.value as RelayCeiling,
                        })
                      }
                    >
                      {RELAY_CEILINGS.map((ceiling) => (
                        <option key={ceiling} value={ceiling}>
                          {ceiling === 'ask'
                            ? 'Ask first'
                            : ceiling === 'standard'
                              ? 'Standard'
                              : 'Full access'}
                        </option>
                      ))}
                    </select>
                  </ExternalAIClientRow>
                ))}
              </ul>
            ) : null}
          </>
        )}
        {status?.paired && (
          <div className="ai-config-footer">
            <small>
              Device {status.deviceId || '(pending)'} · e2e key{' '}
              {status.devicePublicKey?.slice(0, 12)}…
            </small>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => apply({ action: 'unpair' })}
            >
              Remove device
            </Button>
          </div>
        )}
        {!view && quickTunnelControls}
      </details>
    </div>
  );
}
