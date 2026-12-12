import { ExternalAISessions } from './ExternalAISessions';
import {
  mcpRelayConfiguration,
  relayMCPEndpoint,
  type MCPRelayStatus,
} from '../../../browser/mcpRelay';
import type { MCPConnection } from '../../../browser/mcp';
import {
  normalizeMCPTunnelURL,
  mcpTunnelConnection,
} from '../../../browser/mcpTunnel';
/* eslint jsx-a11y/label-has-associated-control: ["error", { "assert": "htmlFor" }] */
import { useEffect, useRef, useState } from 'react';
import { Button, Switch, Callout } from '@radix-ui/themes';
import type { MCPStatus } from '../../../browser/mcp';
import { ExternalAIClientRow } from './ExternalAIClientRow';
import { Copy, LoaderCircle } from 'lucide-react';
import { PreferenceHint } from '../../UI/PreferenceHint';
import { PersonalAgentSettings } from './PersonalAgentSettings';
import { MCPRelaySettings } from './MCPRelaySettings';

const message = (reason: unknown) =>
  (reason as Error).message.replace(
    /^Error invoking remote method '[^']+': (Error: )?/,
    '',
  );

export function ExternalAISettings({
  onOpenAccount,
  active = true,
}: { onOpenAccount?: () => void; active?: boolean } = {}) {
  const [status, setStatus] = useState<MCPStatus>();
  const [port, setPort] = useState(43187);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusError, setStatusError] = useState('');
  const [notice, setNotice] = useState('');
  const [clientPending, setClientPending] = useState<string>();
  const [format, setFormat] = useState<
    'http' | 'https' | 'stdio' | 'tunnel' | 'relay'
  >('http');
  const [relay, setRelay] = useState<MCPRelayStatus>();
  const [quickTunnel, setQuickTunnel] =
    useState<MCPRelayStatus['quickTunnel']>();
  let relayEndpoint = '';
  try {
    if (relay?.urls)
      relayEndpoint = relayMCPEndpoint(
        relay.urls.path || relay.urls.host || '',
      );
  } catch {
    /* Configuration generation reports invalid endpoints. */
  }
  const [tunnelSource, setTunnelSource] = useState<'cloudflare' | 'custom'>(
    'cloudflare',
  );
  const connectionFormat =
    format === 'tunnel' && tunnelSource === 'cloudflare' ? 'quick' : format;
  const connectionReady =
    !!status?.running &&
    (format === 'relay'
      ? !!relay?.enabled &&
        !!relay.paired &&
        !!(relay.urls?.path || relay.urls?.host)
      : connectionFormat === 'quick'
        ? !!quickTunnel?.ready && !!quickTunnel.url
        : format === 'tunnel'
          ? !!status.tunnelUrl
          : format === 'https'
            ? !!status.httpsUrl
            : true);
  const [tunnelDraft, setTunnelDraft] = useState<string>();
  const [tunnelError, setTunnelError] = useState('');
  const [revision, setRevision] = useState(0);
  const [configuration, setConfiguration] = useState('');
  const [configurationKey, setConfigurationKey] = useState('');
  const configKey = JSON.stringify([
    connectionFormat,
    connectionReady,
    status?.running,
    status?.url,
    status?.tunnelUrl,
    status?.httpsUrl,
    status?.credentialRevision,
    revision,
    active,
    quickTunnel?.url,
    quickTunnel?.ready,
    relay?.enabled,
    relay?.paired,
    relay?.urls?.path,
    relay?.urls?.host,
  ]);
  const visibleConfiguration =
    configurationKey === configKey ? configuration : '';
  const showSnippet =
    format !== 'relay' ||
    relay?.account?.signedIn === true ||
    (!!relay?.paired && relay.account?.signedIn !== false);
  const [configError, setConfigError] = useState('');
  const snippetPlaceholder =
    configError ||
    (connectionReady
      ? 'Loading configuration…'
      : format === 'relay'
        ? relay?.account?.signedIn === false
          ? 'Sign in and turn on cloud relay to generate the MCP snippet.'
          : 'Turn on cloud relay to generate the MCP snippet.'
        : connectionFormat === 'quick'
          ? quickTunnel?.available === false
            ? 'Install cloudflared, then start the tunnel to generate the MCP snippet.'
            : 'Start the Cloudflare tunnel to generate the MCP snippet.'
          : format === 'tunnel'
            ? 'Save your HTTPS endpoint to generate the MCP snippet.'
            : format === 'https' && status?.running
              ? 'Turn on Local HTTPS to generate the MCP snippet.'
              : 'Enable external control to generate the MCP snippet.');

  const statusVersion = useRef(0);
  const portEdited = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      statusVersion.current++;
    };
  }, []);
  const validPort = Number.isInteger(port) && port >= 1024 && port <= 65535;
  const refresh = async () => {
    setStatusError('');
    const current = ++statusVersion.current;
    setBusy(true);
    setError('');
    try {
      const value = await window.electron.ai.mcpStatus();
      if (!mounted.current || current !== statusVersion.current) return;
      setStatus(value);
      setPort(value.port);
      setRevision((current) => current + 1);
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    let loading = false;
    const syncStatus = async () => {
      if (loading) return;
      loading = true;
      const current = ++statusVersion.current;
      try {
        const value = await window.electron.ai.mcpStatus();
        if (alive && current === statusVersion.current) {
          setStatus(value);
          if (!portEdited.current) setPort(value.port);
          setStatusError('');
        }
      } catch (reason) {
        if (alive && current === statusVersion.current)
          setStatusError(message(reason));
      } finally {
        loading = false;
      }
    };
    const cleanup = window.electron.ai.onMCP((value) => {
      if (!alive) return;
      statusVersion.current++;
      setStatus(value);
      if (!portEdited.current) setPort(value.port);
      setStatusError('');
    });
    void syncStatus();
    window.addEventListener('focus', syncStatus);
    return () => {
      alive = false;
      statusVersion.current++;
      cleanup();
      window.removeEventListener('focus', syncStatus);
    };
  }, [active]);
  useEffect(() => {
    let alive = true;
    setConfiguration('');
    setConfigError('');
    if (active && connectionReady && status?.running) {
      const request: Promise<unknown> =
        format === 'relay'
          ? Promise.resolve().then(() => mcpRelayConfiguration(relay))
          : format === 'stdio'
            ? window.electron.ai.mcpStdio()
            : window.electron.ai.mcpConnection();
      request
        .then((value) => {
          if (alive) {
            let shown = value;
            if (connectionFormat === 'quick') {
              if (!quickTunnel?.ready || !quickTunnel.url)
                throw new Error(
                  'Start Quick tunnel and wait for it to connect.',
                );
              shown = mcpTunnelConnection(
                value as MCPConnection,
                `${quickTunnel.url}/mcp`,
              );
            } else if (format === 'tunnel')
              shown = mcpTunnelConnection(
                value as MCPConnection,
                status.tunnelUrl || '',
              );
            else if (format === 'https' && status.httpsUrl) {
              const connection = value as MCPConnection;
              shown = {
                mcpServers: {
                  kudiumbrowser: {
                    ...connection.mcpServers.kudiumbrowser,
                    url: status.httpsUrl,
                  },
                },
              };
            }
            setConfiguration(JSON.stringify(shown, null, 2));
            setConfigurationKey(configKey);
          }
          return undefined;
        })
        .catch((reason) => {
          if (alive) setConfigError(message(reason));
        });
    }
    return () => {
      alive = false;
    };
  }, [
    configKey,
    connectionReady,
    connectionFormat,
    status?.running,
    status?.url,
    status?.tunnelUrl,
    status?.httpsUrl,
    status?.credentialRevision,
    format,
    revision,
    active,
    quickTunnel?.url,
    quickTunnel?.ready,
    relay?.enabled,
    relay?.paired,
    relay?.urls?.path,
    relay?.urls?.host,
  ]);
  const update = async (enabled: boolean, rotate = false) => {
    statusVersion.current++;
    setBusy(true);
    setError('');
    setNotice('');
    setConfiguration('');
    try {
      const next = await window.electron.ai.mcpUpdate({
        enabled,
        port: !enabled && !validPort ? (status?.port ?? 43187) : port,
        rotate,
      });
      setStatus(next);
      if (next.enabled && !next.running)
        setError(
          next.error ||
            'External control could not start. Check the local port setting and try again.',
        );
      portEdited.current = false;
      setPort(next.port);
      setRevision((value) => value + 1);
      return next.running && next.enabled;
    } catch (reason) {
      setError(message(reason));
      setRevision((value) => value + 1);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const saveTunnel = async () => {
    statusVersion.current++;
    setTunnelError('');
    try {
      const tunnelUrl = normalizeMCPTunnelURL(
        tunnelDraft ?? status?.tunnelUrl ?? '',
      );
      setBusy(true);
      const next = await window.electron.ai.mcpUpdate({
        enabled: status?.enabled || false,
        tunnelUrl,
      });
      setStatus(next);
      setTunnelDraft(undefined);
      setRevision((value) => value + 1);
      setNotice(
        tunnelUrl
          ? 'Tunnel endpoint saved. Reachability has not been checked.'
          : 'Tunnel endpoint removed.',
      );
    } catch (reason) {
      setTunnelError(message(reason));
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      if (!visibleConfiguration) return;
      await navigator.clipboard.writeText(visibleConfiguration);
      setNotice('Copied.');
    } catch (reason) {
      setError(message(reason));
    }
  };
  const toggleHttps = async (https: boolean) => {
    statusVersion.current++;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const next = await window.electron.ai.mcpUpdate({
        enabled: status?.enabled || false,
        port: status?.port,
        https,
      });
      setStatus(next);
      setRevision((current) => current + 1);
      if (https)
        setNotice(
          next.httpsTrusted
            ? 'https ready: the local certificate authority is trusted for localhost only.'
            : 'https ready. The certificate authority could not be trusted automatically; see the note below.',
        );
      else setNotice('Local https turned off.');
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(false);
    }
  };
  const changeClient = async (
    id: string,
    ceiling?: 'ask' | 'standard' | 'full',
    limit = false,
  ) => {
    statusVersion.current++;
    setClientPending(id);
    setBusy(true);
    setError('');
    try {
      const clients = limit
        ? await window.electron.ai.mcpClientCeiling(id, ceiling)
        : await window.electron.ai.mcpRevokeClient(id);
      if (mounted.current)
        setStatus((current) => (current ? { ...current, clients } : current));
    } catch (reason) {
      if (mounted.current) setError(message(reason));
    } finally {
      if (mounted.current) {
        setBusy(false);
        setClientPending(undefined);
      }
    }
  };
  let connectionState = 'MCP service off';
  if (status?.enabled) connectionState = 'Connection unavailable';
  if (status?.running)
    connectionState = status.paused ? 'Paused by you' : 'Running';
  if (!status && !error && !statusError)
    connectionState = 'Checking connection…';
  return (
    <section className="external-ai-settings" aria-label="External AI control">
      <div className="preference-card">
        <div className="preference-row">
          <div>
            <div className="preference-label">
              <strong>External control</strong>
              <PreferenceHint label="External control">
                Allow connected agents to use the browser. Each session has its
                own group; access is limited by the active browser permission
                and its client ceiling.
              </PreferenceHint>
            </div>
            <p className="ai-model-help" role="status">
              {!status && !error && !statusError && (
                <LoaderCircle
                  size={12}
                  className="ai-settings-loading"
                  aria-hidden="true"
                />
              )}
              {connectionState}
            </p>
          </div>
          <div className="ai-port-controls">
            {status?.paused && status.running && (
              <Button
                variant="soft"
                disabled={busy}
                onClick={() =>
                  window.electron.ai
                    .resumeExternal()
                    .then(refresh)
                    .catch((reason) => setError(message(reason)))
                }
              >
                Resume
              </Button>
            )}
            <Switch
              aria-label="Enable external control"
              checked={status?.enabled || false}
              disabled={busy || (!status?.enabled && !validPort)}
              onCheckedChange={(enabled) => update(enabled)}
            />
          </div>
        </div>
      </div>
      {(error || statusError || status?.error) && (
        <Callout.Root color="red" role="alert">
          <Callout.Text>
            {error || statusError || status?.error}{' '}
            <Button
              type="button"
              variant="surface"
              size="1"
              disabled={busy}
              onClick={() => (status?.enabled ? update(true) : refresh())}
            >
              Retry connection
            </Button>
          </Callout.Text>
        </Callout.Root>
      )}
      <section className="ai-mcp-connection" aria-label="MCP connection">
        <div className="ai-mcp-content">
          <div className="ai-connection-config">
            <div className="ai-config-toolbar">
              <label htmlFor="ai-mcp-format">MCP connection</label>
              <select
                id="ai-mcp-format"
                aria-label="Client configuration"
                value={format}
                onChange={(event) =>
                  setFormat(
                    event.target.value as
                      'http' | 'https' | 'stdio' | 'tunnel' | 'relay',
                  )
                }
              >
                <option value="http">HTTP</option>
                <option value="relay">Cloud relay (OAuth)</option>
                <option value="https">Local HTTPS</option>
                <option value="tunnel">HTTPS / tunnel</option>
                <option value="stdio">stdio · Node 22+</option>
              </select>
              <Button
                variant="soft"
                disabled={busy || !visibleConfiguration}
                onClick={copy}
              >
                Copy
              </Button>
            </div>
            {(format === 'http' ||
              format === 'stdio' ||
              format === 'https') && (
              <>
                <div className="preference-card">
                  <div className="preference-row">
                    <label htmlFor="ai-mcp-port">Local port</label>
                    <div className="ai-port-controls">
                      <input
                        id="ai-mcp-port"
                        type="number"
                        min={1024}
                        max={65535}
                        value={port}
                        aria-invalid={!validPort}
                        aria-describedby={
                          !validPort ? 'ai-port-error' : undefined
                        }
                        disabled={busy}
                        onChange={(event) => {
                          portEdited.current = true;
                          setPort(Number(event.target.value));
                        }}
                      />
                      <Button
                        disabled={busy || !validPort || port === status?.port}
                        title={
                          port === status?.port
                            ? 'Port is already applied'
                            : undefined
                        }
                        variant="soft"
                        onClick={() => update(status?.enabled || false)}
                      >
                        Apply
                      </Button>
                    </div>
                  </div>
                </div>
                {!validPort && (
                  <p id="ai-port-error" role="alert" className="ai-model-help">
                    Use a port from 1024 to 65535.
                  </p>
                )}
              </>
            )}
            {format === 'https' && (
              <>
                <div className="preference-card">
                  <div className="preference-row">
                    <div>
                      <div className="preference-label">
                        <strong>Local HTTPS</strong>
                        <PreferenceHint label="Local HTTPS">
                          For clients that refuse plain http. Kudium creates a
                          certificate authority that can only sign for
                          localhost, 127.0.0.1 and ::1, trusts it for your user
                          account, proves that a certificate for any other site
                          is rejected, and serves https on the next port. Node
                          agents: run setup with --https so NODE_EXTRA_CA_CERTS
                          points at the CA file.
                        </PreferenceHint>
                      </div>
                      {status?.httpsUrl ? (
                        <p className="ai-model-help">
                          <code>{status.httpsUrl}</code>
                          <br />
                          CA certificate: <code>{status.caPath}</code>
                          {status.httpsTrusted === false &&
                            status.httpsNotice && (
                              <>
                                <br />
                                {status.httpsNotice}
                              </>
                            )}
                        </p>
                      ) : (
                        <p className="ai-model-help">
                          {status?.https
                            ? status.httpsNotice ||
                              'Enable external control to start https.'
                            : 'Off. http on 127.0.0.1 stays available either way.'}
                        </p>
                      )}
                    </div>
                    <Switch
                      aria-label="Local HTTPS"
                      checked={!!status?.https}
                      disabled={busy || !status?.enabled}
                      onCheckedChange={(enabled) => void toggleHttps(enabled)}
                    />
                  </div>
                </div>
              </>
            )}
            {format === 'tunnel' && (
              <div className="ai-tunnel-source">
                <div className="preference-label">
                  <label htmlFor="ai-tunnel-source">Tunnel</label>
                  <PreferenceHint label="Tunnel requirements">
                    Cloudflare creates a temporary HTTPS address using your
                    installed cloudflared. For a custom tunnel, forward to{' '}
                    {status?.url}, preserve Authorization and streaming, and set
                    the upstream Host to 127.0.0.1:{status?.port}. OAuth-only
                    clients should use Cloud relay. Tunnel providers can see
                    forwarded traffic.
                  </PreferenceHint>
                </div>
                <select
                  id="ai-tunnel-source"
                  value={tunnelSource}
                  onChange={(event) =>
                    setTunnelSource(
                      event.target.value as 'cloudflare' | 'custom',
                    )
                  }
                >
                  <option value="cloudflare">Cloudflare</option>
                  <option value="custom">Custom endpoint</option>
                </select>
              </div>
            )}
            <MCPRelaySettings
              active={active}
              view={
                format === 'relay'
                  ? 'relay'
                  : format === 'tunnel' && tunnelSource === 'cloudflare'
                    ? 'tunnel'
                    : 'hidden'
              }
              externalEnabled={!!status?.enabled && !!status?.running}
              onOpenAccount={onOpenAccount}
              onEnableExternal={() => update(true)}
              onQuickTunnelChange={setQuickTunnel}
              onRelayChange={setRelay}
            />
            {format === 'tunnel' && tunnelSource === 'custom' && (
              <div className="ai-custom-tunnel">
                <div className="preference-row ai-tunnel-endpoint-row">
                  <div>
                    <label htmlFor="ai-mcp-tunnel">Custom HTTPS endpoint</label>
                  </div>
                  <div className="ai-port-controls ai-tunnel-controls">
                    <input
                      id="ai-mcp-tunnel"
                      type="url"
                      placeholder="https://your-tunnel.example/mcp"
                      value={tunnelDraft ?? status?.tunnelUrl ?? ''}
                      disabled={busy}
                      onChange={(event) => {
                        setTunnelDraft(event.target.value);
                        setTunnelError('');
                      }}
                      aria-invalid={!!tunnelError}
                    />
                    <Button
                      disabled={
                        busy ||
                        !status ||
                        (tunnelDraft ?? status.tunnelUrl ?? '') ===
                          (status.tunnelUrl ?? '')
                      }
                      onClick={saveTunnel}
                    >
                      Save endpoint
                    </Button>
                  </div>
                </div>
                {tunnelError && <p role="alert">{tunnelError}</p>}
              </div>
            )}
            {connectionReady && (
              <>
                <div className="ai-config-address">
                  <span>Endpoint</span>
                  <code>
                    {format === 'relay'
                      ? relay?.enabled && relay?.paired
                        ? relayEndpoint || 'Connecting cloud relay'
                        : 'Turn on cloud relay'
                      : connectionFormat === 'quick'
                        ? `${quickTunnel?.url}/mcp`
                        : format === 'tunnel'
                          ? status?.tunnelUrl || 'No tunnel endpoint configured'
                          : format === 'https'
                            ? status?.httpsUrl || status?.url
                            : status?.url}
                  </code>
                </div>
              </>
            )}
            {showSnippet && (
              <>
                <label
                  className="ai-mcp-snippet-label"
                  htmlFor="ai-mcp-configuration"
                >
                  MCP snippet
                </label>
                <textarea
                  id="ai-mcp-configuration"
                  aria-label="MCP configuration"
                  className={
                    !visibleConfiguration ? 'ai-mcp-snippet-pending' : undefined
                  }
                  readOnly
                  value={visibleConfiguration}
                  rows={9}
                  spellCheck={false}
                  placeholder={snippetPlaceholder}
                />
              </>
            )}
            {visibleConfiguration && (
              <>
                <div className="ai-config-footer">
                  <small>
                    {format === 'relay'
                      ? 'Uses OAuth. No access token is included.'
                      : 'Contains a private access token.'}
                  </small>
                  {format !== 'relay' && (
                    <Button
                      disabled={busy}
                      variant="ghost"
                      title="Disconnect clients and regenerate their access tokens"
                      onClick={() => update(true, true)}
                    >
                      Reset access tokens
                    </Button>
                  )}
                </div>
              </>
            )}
            {configError && (
              <p role="alert">
                {configError}{' '}
                <Button
                  type="button"
                  variant="surface"
                  size="1"
                  onClick={() => setRevision((value) => value + 1)}
                >
                  Retry
                </Button>
              </p>
            )}
            {!status?.running && format !== 'relay' && format !== 'tunnel' && (
              <p className="ai-model-help">
                External control is {status?.enabled ? 'unavailable' : 'off'}.
              </p>
            )}
          </div>
        </div>
      </section>
      <ExternalAISessions active={active} />
      {notice && (
        <p role="status" className="ai-model-help">
          {notice}
        </p>
      )}
      {!!status?.clients?.length && (
        <div className="preference-card ai-clients">
          <div className="ai-clients-header">
            <div className="preference-label">
              <strong>Paired clients</strong>
              <PreferenceHint label="Client access limits">
                Saved client authorizations, separate from active sessions. A
                ceiling limits the browser permission; it never grants more
                access. Revoke removes this client’s authorization.
              </PreferenceHint>
            </div>
            <Button
              size="1"
              variant="soft"
              disabled={busy}
              onClick={() =>
                window.electron.ai
                  .mcpExportAudit()
                  .then((result) => {
                    if (result.exported)
                      setNotice(
                        `Exported ${result.runs ?? 0} runs to ${result.path}.`,
                      );
                    return result;
                  })
                  .catch((reason) => setError(message(reason)))
              }
            >
              Export audit log
            </Button>
          </div>
          <ul aria-label="Paired clients">
            {status.clients.map((client) => (
              <ExternalAIClientRow
                key={client.id}
                name={client.name}
                detail={client.shared ? 'Shared token' : undefined}
                busy={busy}
                pending={clientPending === client.id}
                onRevoke={() => void changeClient(client.id)}
              >
                <label htmlFor={`ai-client-ceiling-${client.id}`}>
                  Access limit{' '}
                  <select
                    id={`ai-client-ceiling-${client.id}`}
                    aria-label={`Permission ceiling for ${client.name}`}
                    value={client.ceiling || ''}
                    disabled={busy}
                    onChange={(event) =>
                      void changeClient(
                        client.id,
                        (event.target.value || undefined) as
                          'ask' | 'standard' | 'full' | undefined,
                        true,
                      )
                    }
                  >
                    <option value="">Use browser permission</option>
                    <option value="ask">Ask first</option>
                    <option value="standard">Standard</option>
                    <option value="full">Full access</option>
                  </select>
                </label>
              </ExternalAIClientRow>
            ))}
          </ul>
        </div>
      )}
      <div className="preference-card ai-coding-agent-setup">
        <div className="preference-row">
          <div>
            <div className="preference-label">
              <strong>Connect your coding agent</strong>
              <PreferenceHint label="Coding agent setup">
                Run npx @kudiumbrowser/mcp setup after enabling external
                control. Supports Codex, Claude Code, Cursor and VS Code with
                Node 22+. Approve in Kudium, then restart your agent.
              </PreferenceHint>
            </div>
            <p className="ai-model-help">
              Codex, Claude Code, Cursor &amp; VS Code.
            </p>
            <div className="ai-setup-command-row">
              <code className="external-ai-setup-command">
                <span>npx @kudiumbrowser/mcp setup</span>
              </code>
              <button
                type="button"
                className="chrome-icon-button workspace-row-action ai-setup-copy"
                aria-label="Copy setup command"
                title="Copy setup command"
                onClick={() =>
                  navigator.clipboard
                    .writeText('npx @kudiumbrowser/mcp setup')
                    .then(() => setNotice('Setup command copied.'))
                    .catch((reason) => setError(message(reason)))
                }
              >
                <Copy size={14} />
              </button>
            </div>
          </div>
        </div>
      </div>
      <PersonalAgentSettings
        active={active}
        revision={revision}
        busy={busy}
        onBusy={setBusy}
        onUpdated={refresh}
      />
    </section>
  );
}
