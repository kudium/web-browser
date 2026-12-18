import { useEffect, useId, useRef, useState } from 'react';
import { Button, Select, Text, TextField } from '@radix-ui/themes';
import { ChevronRight } from 'lucide-react';
import type {
  AdvancedPreferences,
  InsecurePages,
  ProxyPreference,
} from '../../browser/advancedPreferences';
import { defaultAdvanced, defaultProxy } from '../../browser/advancedPreferences';
import { browser } from '../../browser/client';
import {
  checkConnectionEdit,
  ConnectionEdit,
  customProxy,
  groupConnection,
} from '../../utils/groupConnection';
import { PreferenceHint } from './PreferenceHint';

const proxyNames: Record<ProxyPreference['mode'], string> = {
  system: 'System proxy',
  direct: 'No proxy',
  fixed_servers: 'Custom proxy',
  pac_script: 'PAC script',
};
const insecureNames: Record<InsecurePages, string> = {
  upgrade: 'Use HTTPS when available',
  ask: 'Ask before opening',
  allow: 'Open without asking',
};
const message = (reason: unknown) =>
  String(reason instanceof Error ? reason.message : reason).replace(
    /^(?:Error: )?Error invoking remote method '[^']+': (?:Error: )?/,
    ''
  );
const countryName = (code: string) => {
  try {
    return new Intl.DisplayNames(undefined, { type: 'region' }).of(code);
  } catch {
    return undefined;
  }
};
type Check =
  | { state: 'idle' | 'checking' }
  | { state: 'done'; ip: string; country?: string }
  | { state: 'failed'; error: string };

export function GroupConnectionSettings({
  profile,
  edit,
  onChange,
  sharedWith,
}: {
  profile: string;
  edit: ConnectionEdit | undefined;
  onChange: (edit: ConnectionEdit) => void;
  sharedWith: string[];
}) {
  const serverId = useId();
  const [saved, setSaved] = useState<AdvancedPreferences>();
  const [unavailable, setUnavailable] = useState(false);
  const [check, setCheck] = useState<Check>({ state: 'idle' });
  const revision = useRef(0);
  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => browser.preferences('get'))
      .then((preferences) => {
        if (active) setSaved({ ...defaultAdvanced, ...preferences.advanced });
        return undefined;
      })
      .catch(() => active && setUnavailable(true));
    return () => {
      active = false;
    };
  }, []);
  const { proxy, insecurePages } = groupConnection(
    saved || defaultAdvanced,
    profile,
    edit
  );
  const effective = proxy || saved?.proxy || defaultProxy;
  const route = JSON.stringify([profile, effective]);
  // A result describes only the connection it tested.
  useEffect(() => {
    revision.current += 1;
    setCheck({ state: 'idle' });
    return () => {
      revision.current += 1;
    };
  }, [route]);
  const update = (patch: ConnectionEdit) => onChange({ ...edit, ...patch });
  const run = async () => {
    revision.current += 1;
    const current = revision.current;
    setCheck({ state: 'checking' });
    try {
      checkConnectionEdit({ proxy: effective });
      const result = await browser.preferenceAction(
        'connection-check',
        undefined,
        { proxy: effective }
      );
      if (revision.current !== current) return;
      if (!result || !('kind' in result) || result.kind !== 'connection')
        throw new Error('Couldn’t check this connection. Try again.');
      setCheck({ state: 'done', ip: result.ip, country: result.country });
    } catch (reason) {
      if (revision.current === current)
        setCheck({ state: 'failed', error: message(reason) });
    }
  };
  const disabled = !saved;
  return (
    <details className="group-connection settings-disclosure">
      <summary className="settings-disclosure-header">
        <ChevronRight size={15} aria-hidden="true" />
        <strong>Connection</strong>
        {proxy && <span>{proxyNames[proxy.mode]}</span>}
      </summary>
      <div className="group-connection-content settings-disclosure-content">
        {unavailable && (
          <Text as="p" size="1" color="red" role="alert">
            Connection settings couldn’t be loaded. Close this window and try
            again.
          </Text>
        )}
        <div className="group-connection-fields">
          <div className="group-identity-field">
            <div className="group-reference-label">
              <Text size="2">Connect through</Text>
              <PreferenceHint label="Connect through">
                Choose the proxy for this group’s websites. With a custom proxy,
                WebRTC calls also stay inside it, so they can’t reveal your own
                IP address.
              </PreferenceHint>
            </div>
            <Select.Root
              disabled={disabled}
              value={proxy?.mode || 'default'}
              onValueChange={(value) => {
                if (value === 'default') update({ proxy: null });
                else if (value === 'fixed_servers')
                  update({ proxy: customProxy(proxy) });
                else
                  update({
                    proxy: {
                      ...(proxy || defaultProxy),
                      mode: value as ProxyPreference['mode'],
                    },
                  });
              }}
            >
              <Select.Trigger aria-label="Connect through" />
              <Select.Content>
                <Select.Item value="default">Browser default</Select.Item>
                <Select.Item value="system">{proxyNames.system}</Select.Item>
                <Select.Item value="direct">{proxyNames.direct}</Select.Item>
                <Select.Item value="fixed_servers">
                  {proxyNames.fixed_servers}
                </Select.Item>
                {/* Created in Preferences; kept here so it can be left as is. */}
                {(proxy?.mode === 'pac_script' ||
                  saved?.profileProxies[profile]?.mode === 'pac_script') && (
                  <Select.Item value="pac_script">
                    {proxyNames.pac_script}
                  </Select.Item>
                )}
              </Select.Content>
            </Select.Root>
          </div>
          <div className="group-identity-field">
            <div className="group-reference-label">
              <Text size="2">Unencrypted pages</Text>
              <PreferenceHint label="Unencrypted pages">
                Pages that use http:// instead of https://. Local addresses and
                forms you submit aren’t affected. The browser default is in
                Preferences, under Privacy.
              </PreferenceHint>
            </div>
            <Select.Root
              disabled={disabled}
              value={insecurePages || 'default'}
              onValueChange={(value) =>
                update({
                  insecurePages:
                    value === 'default' ? null : (value as InsecurePages),
                })
              }
            >
              <Select.Trigger aria-label="Unencrypted pages" />
              <Select.Content>
                <Select.Item value="default">Browser default</Select.Item>
                {(Object.keys(insecureNames) as InsecurePages[]).map((mode) => (
                  <Select.Item key={mode} value={mode}>
                    {insecureNames[mode]}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </div>
        </div>
        {proxy?.mode === 'fixed_servers' && (
          <div className="group-identity-field">
            <div className="group-reference-label">
              <Text as="label" size="2" htmlFor={serverId}>
                Proxy server
              </Text>
              <PreferenceHint label="Proxy server">
                Use host:port for an HTTP proxy, or socks5://host:port for
                SOCKS. Proxies that need a sign-in aren’t supported yet.
              </PreferenceHint>
            </div>
            <TextField.Root
              id={serverId}
              value={proxy.rules}
              placeholder="socks5://127.0.0.1:1080"
              spellCheck={false}
              autoCapitalize="none"
              autoComplete="off"
              onChange={(event) =>
                update({ proxy: { ...proxy, rules: event.target.value } })
              }
            />
          </div>
        )}
        <div className="group-connection-check">
          <Button
            type="button"
            variant="soft"
            color="gray"
            disabled={disabled || check.state === 'checking'}
            onClick={run}
          >
            {check.state === 'checking' ? 'Checking…' : 'Check IP address'}
          </Button>
          <PreferenceHint label="Check IP address">
            Connects to browser.kudium.com through this connection and shows the
            address websites see. Nothing from your group is sent. You can check
            before saving.
          </PreferenceHint>
          <Text
            as="div"
            size="1"
            role="status"
            color={check.state === 'failed' ? 'red' : 'gray'}
          >
            {check.state === 'done' && (
              <>
                Websites see <strong>{check.ip}</strong>
                {check.country && countryName(check.country)
                  ? ` · ${countryName(check.country)}`
                  : ''}
              </>
            )}
            {check.state === 'failed' && check.error}
          </Text>
        </div>
        {sharedWith.length > 0 && (
          <Text as="p" size="1" color="gray">
            Also applies to {new Intl.ListFormat('en').format(sharedWith)},
            which {sharedWith.length === 1 ? 'shares' : 'share'} this browser
            session.
          </Text>
        )}
      </div>
    </details>
  );
}
