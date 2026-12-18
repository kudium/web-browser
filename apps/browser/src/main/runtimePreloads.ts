import { app } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  RUNTIME_PRELOAD_FILES,
  RuntimePreloadName,
  runtimePreloadSources,
} from './runtimePreloadSources';

let unbundled: string | undefined;
/**
 * Path of a generated preload. Builds ship these inside the signed bundle next
 * to main.js. Unbuilt runs (tests and smoke checks) get a private temporary copy;
 * a packaged app never writes preloads at runtime.
 */
export function runtimePreload(name: RuntimePreloadName): string {
  const file = RUNTIME_PRELOAD_FILES[name];
  const bundled = path.join(__dirname, file);
  if (fs.existsSync(bundled)) return bundled;
  if (app.isPackaged) throw new Error(`The app is missing ${file}. Reinstall Kudium.`);
  unbundled ??= fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-preloads-'));
  const copy = path.join(unbundled, file);
  if (!fs.existsSync(copy))
    fs.writeFileSync(copy, runtimePreloadSources()[name], { mode: 0o600 });
  return copy;
}
