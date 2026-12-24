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
  currentId,
  background,
}: {
  phones: Phone[];
  last?: Phone;
  busy: string;
  target?: string;
  open: (phone: Phone) => void;
  stop?: (ids: string[]) => void;
  currentId?: string;
  background?: Phone[];
}) {
  const running = phones.filter((p) => canPower(p, false));
  const rank = (phones: Phone[]) =>
    phones.some((p) => p.id === last?.id)
      ? 0
      : phones.some((p) => !p.stopped)
        ? 1
        : 2;
  const active = (p: Phone) =>
    p.id === currentId || background?.some((other) => other.id === p.id);
  const available = phones.filter((p) => !active(p));
  const groups: [string, Phone[]][] = [
    [
      currentId ? 'Other phones' : 'Connected phones',
      available.filter((p) => !virtualDevice(p)),
    ],
    ['iOS simulators', available.filter((p) => p.kind === 'simulator')],
    ['Android emulators', available.filter((p) => p.kind === 'emulator')],
  ];
  groups.sort((a, b) => rank(a[1]) - rank(b[1]));
  if (currentId) groups.unshift(['Open sessions', phones.filter(active)]);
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
                  const current = p.id === currentId;
                  const action = current
                    ? 'Current'
                    : p.stopped
                      ? 'Start'
                      : active(p)
                        ? 'Switch to'
                        : 'Open';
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
                        disabled={!!busy || current}
                        aria-current={current || undefined}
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
                                  : p.connection === 'wifi'
                                    ? 'Wi-Fi'
                                    : p.platform === 'ios' && !p.connection
                                      ? 'Connected'
                                      : 'USB',
                                current
                                  ? 'Current'
                                  : active(p)
                                    ? ''
                                    : p.id === last?.id
                                      ? 'Last used'
                                      : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                          </small>
                        </span>
                      </button>
                      {!current && (
                        <div className="device-actions">
                          {stop && virtual && !p.stopped && (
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
                      )}
                    </div>
                  );
                })}
            </section>
          ),
      )}
      {stop && running.length > 1 && (
        <footer>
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
        </footer>
      )}
      <p>
        {currentId
          ? 'New devices open in Settings. Other sessions stay connected.'
          : 'Opening a device shows Settings. Closing this panel disconnects all devices.'}
      </p>
    </div>
  );
}
