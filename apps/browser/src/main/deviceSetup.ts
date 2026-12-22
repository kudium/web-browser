import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {
  setupCommands,
  type SetupCommand,
  deviceHelperVersion,
  type DeviceSetup,
} from '../browser/devices';

const execute = promisify(execFile);
export const toolsPrefix = path.join(os.homedir(), '.kudium/tools');
// Finder launches do not inherit shell configuration. Keep the runner
// identity outside node_modules so helper updates preserve it.
export function runnerSigning(input: unknown) {
  const { teamId, bundleId } = (input ?? {}) as Record<string, unknown>;
  if (
    typeof teamId !== 'string' ||
    !/^[A-Z0-9]{10}$/.test(teamId) ||
    typeof bundleId !== 'string' ||
    !/^[A-Za-z0-9-]+(?:[.][A-Za-z0-9-]+)+$/.test(bundleId)
  )
    throw Error(
      'Check the teamId and bundleId in ~/.kudium/tools/ios-runner.json.',
    );
  return {
    AGENT_DEVICE_IOS_TEAM_ID: teamId,
    AGENT_DEVICE_IOS_BUNDLE_ID: bundleId,
  };
}
export async function readRunnerSigning() {
  if (process.platform !== 'darwin') return {};
  if (
    process.env.AGENT_DEVICE_IOS_TEAM_ID ||
    process.env.AGENT_DEVICE_IOS_BUNDLE_ID
  )
    return {
      AGENT_DEVICE_IOS_TEAM_ID: process.env.AGENT_DEVICE_IOS_TEAM_ID,
      AGENT_DEVICE_IOS_BUNDLE_ID: process.env.AGENT_DEVICE_IOS_BUNDLE_ID,
      AGENT_DEVICE_IOS_PROVISIONING_PROFILE:
        process.env.AGENT_DEVICE_IOS_PROVISIONING_PROFILE,
      AGENT_DEVICE_IOS_SIGNING_IDENTITY:
        process.env.AGENT_DEVICE_IOS_SIGNING_IDENTITY,
    };
  try {
    const data = await fs.promises.readFile(
      path.join(toolsPrefix, 'ios-runner.json'),
      'utf8',
    );
    return runnerSigning(JSON.parse(data));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw Error(
      'Check the teamId and bundleId in ~/.kudium/tools/ios-runner.json.',
    );
  }
}
const pkg = path.join(toolsPrefix, 'node_modules/agent-device');
export const helperEntry = path.join(pkg, 'bin/agent-device.mjs');
const bins = [
  '/opt/homebrew/bin',
  '/usr/local/bin',
  path.join(os.homedir(), '.local/bin'),
  path.join(os.homedir(), 'Library/Android/sdk/platform-tools'),
  '/usr/bin',
  '/bin',
  '/usr/sbin',
  '/sbin',
];
export const toolsPath = bins.join(path.delimiter);
function binary(name: string) {
  return bins
    .map((bin) => path.join(bin, name))
    .find((file) => {
      try {
        fs.accessSync(file, fs.constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });
}
export const nodeBinary = () => binary('node');
export async function helperInstalled() {
  try {
    return (
      fs.existsSync(helperEntry) &&
      JSON.parse(
        await fs.promises.readFile(path.join(pkg, 'package.json'), 'utf8'),
      ).version === deviceHelperVersion
    );
  } catch {
    return false;
  }
}
export async function macDeveloperToolsEnabled(): Promise<boolean | undefined> {
  if (process.platform !== 'darwin') return undefined;
  try {
    const { stdout, stderr } = await execute(
      '/usr/sbin/DevToolsSecurity',
      ['-status'],
      {
        timeout: 2000,
        maxBuffer: 4096,
        env: { LANG: 'C' },
      },
    );
    const state = /developer mode is currently (enabled|disabled)/i.exec(
      stdout + stderr,
    );
    return state ? state[1].toLowerCase() === 'enabled' : undefined;
  } catch {
    return undefined;
  }
}

export async function checkDeviceSetup(): Promise<DeviceSetup> {
  const node = nodeBinary();
  let nodeReady = false;
  if (node) {
    try {
      const { stdout } = await execute(node, ['--version'], {
        timeout: 2500,
        maxBuffer: 1024,
        env: { PATH: toolsPath },
      });
      const [major, minor] = stdout
        .trim()
        .replace(/^v/, '')
        .split('.')
        .map(Number);
      nodeReady = major > 22 || (major === 22 && minor >= 12);
    } catch {
      /* Offer the official installer when Node cannot start. */
    }
  }
  return {
    node: nodeReady,
    developerTools: await macDeveloperToolsEnabled(),
    npm: !!binary('npm'),
    helper: await helperInstalled(),
    android: !!binary('adb'),
    xcode: fs.existsSync(
      '/Applications/Xcode.app/Contents/Developer/usr/bin/xcodebuild',
    ),
  };
}
let install: Promise<DeviceSetup> | undefined;
export function installDeviceHelper() {
  if (install) return install;
  install = (async () => {
    const status = await checkDeviceSetup();
    if (status.helper) return status;
    const npm = binary('npm');
    if (!npm || !status.node) throw Error('Install Node.js with npm first.');
    try {
      await execute(
        npm,
        [
          'install',
          '--ignore-scripts',
          '--save-exact',
          '--no-fund',
          '--no-audit',
          '--prefix',
          toolsPrefix,
          'agent-device@' + deviceHelperVersion,
        ],
        {
          timeout: 90000,
          maxBuffer: 256 * 1024,
          cwd: os.homedir(),
          env: { HOME: os.homedir(), PATH: toolsPath },
        },
      );
      if (!(await helperInstalled())) throw Error();
      return { ...status, helper: true };
    } catch {
      throw Error(
        'Could not install the helper. Check your connection or use the Terminal command.',
      );
    }
  })().finally(() => {
    install = undefined;
  });
  return install;
}

// Only fixed setup actions can reach Terminal. Require a keystroke there
// before running anything, including when sudo has cached credentials.
export function setupScript(command: SetupCommand) {
  if (command !== 'helper' && command !== 'developerTools')
    throw Error('Unknown setup command.');
  const line = setupCommands[command];
  return [
    '#!/bin/bash',
    '/bin/rm -f -- "$0"',
    '/bin/rmdir -- "$(/usr/bin/dirname "$0")" 2>/dev/null',
    "echo 'Kudium device setup'",
    command === 'developerTools'
      ? "echo 'This enables Apple debugging tools for administrators and developers across this Mac.'"
      : "echo 'This installs the device helper in ~/.kudium/tools.'",
    "echo '" + line + "'",
    'read -r -p "Press Return to run or Control-C to cancel. " || exit 1',
    line + ' || exit 1',
    "echo 'Done. Choose Check again in Kudium.'",
    '',
  ].join('\n');
}
export async function openSetupTerminal(command: SetupCommand) {
  const script = setupScript(command);
  if (process.platform !== 'darwin')
    throw Error('Use Copy to run this command in your terminal.');
  const dir = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), 'kudium-setup-'),
  );
  const file = path.join(dir, 'Device Setup.command');
  try {
    await fs.promises.writeFile(file, script, { mode: 0o700, flag: 'wx' });
    await execute('/usr/bin/open', ['-b', 'com.apple.Terminal', file], {
      timeout: 5000,
    });
  } catch {
    await fs.promises.rm(dir, { recursive: true, force: true });
    throw Error(
      'Could not open Terminal. Copy the command and run it manually.',
    );
  }
}
