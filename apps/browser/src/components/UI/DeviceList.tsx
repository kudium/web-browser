import { Button } from '@radix-ui/themes';
import {
  ArrowUpRight,
  Play,
  Smartphone,
  Square,
  TabletSmartphone,
} from 'lucide-react';
import { canPower, virtualDevice, type Phone } from '../../browser/devices';
import { ChromeIconButton } from './ChromeIconButton';

export function DeviceList({
  phones,
  last,
  busy,
  target,
  open,
  stop,
  setup,
}: {
  phones: Phone[];
  last?: Phone;
  busy: string;
  target?: string;
  open: (phone: Phone) => void;
  stop: (ids: string[]) => void;
  setup: () => void;
}) {
  const running = phones.filter((p) => canPower(p, false));
  const rank = (phones: Phone[]) =>
    phones.some((p) => p.id === last?.id)
      ? 0
      : phones.some((p) => !p.stopped)
        ? 1
        : 2;
  const groups: [string, Phone[]][] = [
    ['Connected phones', phones.filter((p) => !virtualDevice(p))],
    ['iOS simulators', phones.filter((p) => p.kind === 'simulator')],
    ['Android emulators', phones.filter((p) => p.kind === 'emulator')],
  ];
  groups.sort((a, b) => rank(a[1]) - rank(b[1]));
  return (
    <div className="phone-connect">
      {groups.map(
        ([title, items]) =>
          items.length > 0 && (
            <section key={title} aria-label={title}>
              <h3>{title}</h3>
              {items
                .sort(
                  (a, b) =>
                    Number(b.id === last?.id) - Number(a.id === last?.id) ||
                    Number(!!a.stopped) - Number(!!b.stopped) ||
                    a.name.localeCompare(b.name, undefined, { numeric: true }),
                )
                .map((p) => {
                  const virtual = virtualDevice(p);
                  const Icon = virtual ? TabletSmartphone : Smartphone;
                  const action = p.stopped ? 'Start' : 'Open';
                  const progress =
                    busy && p.id === target
                      ? busy === 'boot'
                        ? 'Starting…'
                        : busy === 'shutdown'
                          ? 'Stopping…'
                          : 'Opening…'
                      : undefined;
                  const os = p.platform === 'ios' ? 'iOS' : 'Android';
                  return (
                    <div
                      className="device-choice"
                      key={p.id}
                      data-last={p.id === last?.id || undefined}
                    >
                      <button
                        type="button"
                        className="device-open"
                        aria-label={
                          action +
                          ' ' +
                          p.name +
                          (p.osVersion ? ' · ' + os + ' ' + p.osVersion : '')
                        }
                        title={action + ' ' + p.name}
                        disabled={!!busy}
                        onClick={() => open(p)}
                      >
                        <Icon size={17} aria-hidden />
                        <span>
                          <strong>{p.name}</strong>
                          <small role={progress ? 'status' : undefined}>
                            {progress ||
                              [
                                p.osVersion ? os + ' ' + p.osVersion : os,
                                virtual
                                  ? p.stopped
                                    ? 'Stopped'
                                    : 'Running'
                                  : 'USB',
                                p.id === last?.id ? 'Last used' : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                          </small>
                        </span>
                      </button>
                      <div className="device-actions">
                        {virtual && !p.stopped && (
                          <ChromeIconButton
                            className="workspace-row-action"
                            label={'Stop ' + p.name}
                            icon={Square}
                            disabled={!!busy}
                            onClick={() => stop([p.id])}
                          />
                        )}
                        <span className="device-verb">{action}</span>
                        {p.stopped ? (
                          <Play size={14} aria-hidden />
                        ) : (
                          <ArrowUpRight size={16} aria-hidden />
                        )}
                      </div>
                    </div>
                  );
                })}
            </section>
          ),
      )}
      <footer>
        <Button
          size="1"
          variant="ghost"
          color="gray"
          onClick={setup}
          disabled={!!busy}
        >
          Setup help
        </Button>
        {running.length > 1 && (
          <Button
            size="1"
            color="gray"
            variant="ghost"
            disabled={!!busy}
            onClick={() => stop(running.map((p) => p.id))}
          >
            {busy === 'shutdown' && !target
              ? 'Stopping…'
              : 'Stop all virtual devices'}
          </Button>
        )}
      </footer>
      <p>Opening a device shows Settings. Closing this panel disconnects it.</p>
    </div>
  );
}
