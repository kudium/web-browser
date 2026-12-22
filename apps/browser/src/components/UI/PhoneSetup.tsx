import { useEffect, useState, useRef, type ReactNode } from 'react';
import { Button, SegmentedControl } from '@radix-ui/themes';
import {
  ArrowUpRight,
  CheckCircle2,
  Copy,
  Play,
  Monitor,
  Smartphone,
  Cable,
  RefreshCw,
} from 'lucide-react';
import { browser } from '../../browser/client';
import {
  setupCommands,
  type SetupCommand,
  type DeviceSetup,
} from '../../browser/devices';

function Command({ command }: { command: SetupCommand }) {
  const [state, setState] = useState<'idle' | 'opening' | 'opened' | 'copied'>(
    'idle',
  );
  const [error, setError] = useState('');
  async function run() {
    setState('opening');
    setError('');
    try {
      await browser.devices({ action: 'setup-terminal', command });
      setState('opened');
    } catch {
      setState('idle');
      setError(
        'Could not open Terminal. Copy the command and run it manually.',
      );
    }
  }
  return (
    <div className="phone-command">
      <code>
        {setupCommands[command].split(/(?<=\/)/).map((part, index) => (
          <span key={index}>
            {index > 0 && <wbr />}
            {part}
          </span>
        ))}
      </code>
      <div>
        <Button
          size="1"
          variant="soft"
          disabled={state === 'opening'}
          onClick={() => void run()}
        >
          <Play size={12} aria-hidden />
          {state === 'opening' ? 'Opening…' : 'Run in Terminal'}
        </Button>
        <Button
          size="1"
          variant="ghost"
          color="gray"
          aria-label={state === 'copied' ? 'Copied' : 'Copy command'}
          title={state === 'copied' ? 'Copied' : 'Copy command'}
          disabled={state === 'opening'}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(setupCommands[command]);
              setError('');
              setState('copied');
            } catch {
              setError('Select and copy the command above.');
            }
          }}
        >
          {state === 'copied' ? <CheckCircle2 size={14} /> : <Copy size={14} />}
        </Button>
      </div>
      {state === 'opened' && (
        <p role="status">
          Press Return in Terminal, then choose Check again here.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
function Guide({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <ArrowUpRight size={13} aria-hidden />
    </a>
  );
}
export function PhoneSetup({
  scan,
  scanning,
  scanned,
}: {
  scan: () => void;
  scanning: boolean;
  scanned: boolean;
}) {
  const [mode, setMode] = useState('android');
  const ios = mode === 'ios';
  const [status, setStatus] = useState<DeviceSetup>();
  const [busy, setBusy] = useState('check-setup');
  const [error, setError] = useState('');

  const request = useRef(0);
  async function check(
    action: 'check-setup' | 'install-helper' | 'open-xcode',
  ) {
    const id = ++request.current;
    setBusy(action);
    setError('');
    try {
      const reply = await browser.devices({ action });
      if (id === request.current && reply.setup) setStatus(reply.setup);
    } catch (e) {
      if (id === request.current) setError(String(e).replace(/^.*Error: /, ''));
    } finally {
      if (id === request.current) setBusy('');
    }
  }
  useEffect(() => {
    void check('check-setup');
    return () => {
      request.current++;
    };
  }, []);
  const tools = [
    {
      name: 'Node.js 22.12+',
      ready: status?.node && (status.helper || status.npm),
      action: <Guide href="https://nodejs.org/en/download">Get Node.js</Guide>,
    },
    {
      name: 'Device helper',
      ready: status?.helper,
      action: (
        <>
          {status?.node && status.npm && (
            <Button
              size="1"
              variant="soft"
              disabled={!!busy}
              onClick={() => void check('install-helper')}
            >
              {busy === 'install-helper' ? 'Installing…' : 'Install helper'}
            </Button>
          )}
          <details>
            <summary>Use Terminal</summary>
            <Command command="helper" />
          </details>
        </>
      ),
    },
    ...(ios && status?.developerTools === false
      ? [
          {
            name: 'Apple developer tools',
            ready: false,
            action: (
              <>
                <span>
                  iPhone control requires administrator approval to enable
                  debugging on this Mac.
                </span>
                <Command command="developerTools" />
              </>
            ),
          },
        ]
      : []),
    ios
      ? {
          name: 'Xcode',
          ready: status?.xcode,
          action: (
            <Guide href="https://apps.apple.com/app/xcode/id497799835">
              Get Xcode
            </Guide>
          ),
        }
      : {
          name: 'Android Platform Tools',
          ready: status?.android,
          action: (
            <>
              <Guide href="https://developer.android.com/tools/releases/platform-tools#downloads">
                Download tools
              </Guide>
              <span>
                Extract platform-tools into ~/Library/Android/sdk, then check
                again.
              </span>
            </>
          ),
        },
  ];
  return (
    <section className="phone-setup" aria-label="Device setup">
      <SegmentedControl.Root
        aria-label="Device setup type"
        size="1"
        value={mode}
        onValueChange={setMode}
      >
        <SegmentedControl.Item value="android">Android</SegmentedControl.Item>
        <SegmentedControl.Item value="ios">iPhone</SegmentedControl.Item>
      </SegmentedControl.Root>
      <ol>
        <li>
          <Monitor size={17} />
          <h3>Prepare your Mac</h3>
          <div aria-live="polite">
            {!status && busy ? (
              <p>Checking installed tools…</p>
            ) : (
              tools.map((tool) => (
                <div className="phone-tool" key={tool.name}>
                  <span>{tool.name}</span>
                  {tool.ready ? (
                    <span className="phone-ready">
                      <CheckCircle2 size={14} />
                      Ready
                    </span>
                  ) : (
                    <div>{tool.action}</div>
                  )}
                </div>
              ))
            )}
          </div>
          <Button
            size="1"
            variant="ghost"
            color="gray"
            disabled={!!busy || scanning}
            onClick={() => void check('check-setup')}
          >
            <RefreshCw size={12} />
            {busy === 'check-setup' ? 'Checking…' : 'Check again'}
          </Button>
          {error && <p role="alert">{error}</p>}
        </li>
        <li>
          <Smartphone size={17} />
          <h3>{ios ? 'Set up your iPhone' : 'Enable USB debugging'}</h3>
          {ios ? (
            <>
              <p>
                In Settings → Privacy &amp; Security, turn on Developer Mode.
                Pair your iPhone in Xcode and sign the XCTest runner.
              </p>
              {status?.xcode && (
                <div>
                  <Button
                    size="1"
                    variant="soft"
                    disabled={!!busy}
                    onClick={() => void check('open-xcode')}
                  >
                    Open Xcode
                    <ArrowUpRight size={12} />
                  </Button>
                </div>
              )}
              <Guide href="https://agent-device.dev/docs/installation#ios-physical-device-prerequisites">
                Pairing and signing guide
              </Guide>
            </>
          ) : (
            <>
              <p>
                On your phone, open Settings → Developer options and turn on USB
                debugging.
              </p>
              <Guide href="https://developer.android.com/studio/debug/dev-options#enable">
                Find Developer options
              </Guide>
            </>
          )}
        </li>
        <li>
          <Cable size={17} />
          <h3>Connect by USB</h3>
          <p>
            Unlock your phone and plug it into this Mac.{' '}
            {ios
              ? 'Tap Trust when prompted.'
              : 'Allow USB debugging for this computer when prompted.'}
          </p>
        </li>
      </ol>
      <details className="phone-virtual-help">
        <summary>Set up a virtual device</summary>
        <p>
          Create a simulator in Xcode or an emulator in Android Studio’s Device
          Manager. Choose Find devices to see it here, even when stopped.
        </p>
      </details>
      {scanned && !scanning && (
        <p role="status">
          No devices found. Connect a phone or set up a virtual device.
        </p>
      )}
      <Button
        className="phone-find"
        disabled={scanning || !!busy || !status?.node || !status.helper}
        onClick={scan}
      >
        {scanning ? 'Looking for devices…' : 'Find devices'}
      </Button>
    </section>
  );
}
