/** @jest-environment node */
import fs from 'fs';
import { execFile } from 'child_process';
import { ensureDeviceTool, hubEntry } from '../main/deviceSetup';
import { expoHubVersion } from '../browser/devices';
jest.mock('child_process', () => ({ execFile: jest.fn() }));

afterEach(() => {
  jest.restoreAllMocks();
  jest.resetAllMocks();
});

it('shares the first Hub download and reuses the installed version', async () => {
  let installed = false;
  jest
    .spyOn(fs, 'existsSync')
    .mockImplementation((file) => file === hubEntry && installed);
  jest.spyOn(fs, 'accessSync').mockImplementation(() => {});
  jest
    .spyOn(fs.promises, 'readFile')
    .mockResolvedValue(JSON.stringify({ version: expoHubVersion }));
  (execFile as unknown as jest.Mock).mockImplementation(
    (_npm, args, _opts, done) => {
      expect(args).toEqual(
        expect.arrayContaining([
          '--ignore-scripts',
          '--save-exact',
          'expo-device-hub@' + expoHubVersion,
        ]),
      );
      installed = true;
      done(null);
    },
  );
  const first = ensureDeviceTool('hub');
  expect(ensureDeviceTool('hub')).toBe(first);
  await first;
  await ensureDeviceTool('hub');
  expect(execFile).toHaveBeenCalledTimes(1);
});

it('retries a failed Hub download on a subsequent connection', async () => {
  jest.spyOn(fs, 'existsSync').mockReturnValue(false);
  jest.spyOn(fs, 'accessSync').mockImplementation(() => {});
  (execFile as unknown as jest.Mock).mockImplementation(
    (_npm, _args, _opts, done) => done(Error('offline')),
  );
  for (let n = 0; n < 2; n++)
    await expect(ensureDeviceTool('hub')).rejects.toThrow(
      'Could not install Expo Device Hub',
    );
  expect(execFile).toHaveBeenCalledTimes(2);
});
