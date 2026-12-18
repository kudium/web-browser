// Writes generated preloads next to the main bundle so they ship inside the
// signed app instead of being written to user data at runtime.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

function writeRuntimePreloads(destination) {
  const browserRoot = path.resolve(__dirname, '../..');
  const { outputFiles } = require('esbuild').buildSync({
    entryPoints: [path.join(browserRoot, 'src/main/runtimePreloadSources.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
    write: false,
  });
  const loaded = new Module('runtime-preload-sources');
  loaded.paths = Module._nodeModulePaths(browserRoot);
  loaded._compile(outputFiles[0].text, path.join(browserRoot, 'runtime-preload-sources.cjs'));
  const { RUNTIME_PRELOAD_FILES, runtimePreloadSources } = loaded.exports;
  const sources = runtimePreloadSources();
  fs.mkdirSync(destination, { recursive: true });
  for (const [name, file] of Object.entries(RUNTIME_PRELOAD_FILES)) {
    if (typeof sources[name] !== 'string' || !sources[name].includes('ipcRenderer'))
      throw new Error(`Generated preload ${file} is invalid`);
    fs.writeFileSync(path.join(destination, file), sources[name]);
  }
  return Object.values(RUNTIME_PRELOAD_FILES);
}
module.exports = { writeRuntimePreloads };
if (require.main === module)
  console.log(writeRuntimePreloads(process.argv[2] || path.resolve(__dirname, '../../release/app/dist/main')).join('\n'));
