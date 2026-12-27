import { execFile } from 'node:child_process';
import { isIPv6 } from 'node:net';
import { promisify } from 'node:util';

const execute = promisify(execFile);
type Device = {
  hardwareProperties?: { udid?: string };
  connectionProperties?: {
    transportType?: string;
    tunnelIPAddress?: string;
  };
};
type Connection = 'usb' | 'wifi';
const key = (id: string) => id.toLowerCase().replaceAll('-', '');

// Match the helper's already-discovered phone by UDID only. Never add a
// device from CoreDevice's historical pairing list or forward its metadata.
export function iphoneConnections(json: string) {
  const devices: Device[] = JSON.parse(json)?.result?.devices ?? [];
  const links = new Map<string, Connection>();
  for (const device of devices) {
    const id = device?.hardwareProperties?.udid;
    const via = device?.connectionProperties?.transportType;
    if (typeof id !== 'string' || !id || !via) continue;
    if (via === 'wired') links.set(key(id), 'usb');
    if (via === 'localNetwork' && !links.has(key(id)))
      links.set(key(id), 'wifi');
  }
  return (serial: string) => links.get(key(serial));
}

/** The phone's address inside Apple's paired, encrypted tunnel. */
export async function readIphoneTunnel(serial: string, signal: AbortSignal) {
  const json = await readDevices(signal);
  const devices: Device[] = json
    ? (JSON.parse(json)?.result?.devices ?? [])
    : [];
  const ip = devices.find(
    (d) =>
      typeof d?.hardwareProperties?.udid === 'string' &&
      key(d.hardwareProperties.udid) === key(serial),
  )?.connectionProperties?.tunnelIPAddress;
  return typeof ip === 'string' && isIPv6(ip) ? ip : undefined;
}

export async function readIphoneConnections(signal: AbortSignal) {
  try {
    const json = await readDevices(signal);
    return json ? iphoneConnections(json) : undefined;
  } catch {
    signal.throwIfAborted();
    // Older Xcode versions may not expose connection details.
    return;
  }
}

async function readDevices(signal: AbortSignal) {
  if (process.platform !== 'darwin') return;
  const { stdout } = await execute(
    '/usr/bin/xcrun',
    ['devicectl', 'list', 'devices', '--json-output', '-', '--quiet'],
    { signal, timeout: 1200, maxBuffer: 2 * 1024 * 1024 },
  );
  return stdout;
}
