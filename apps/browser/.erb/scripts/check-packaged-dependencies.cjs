/* Check the artifact itself before signing, not the development node_modules. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const asar = require('@electron/asar');
const { verifyBinaryArchitecture, verifyOptionalCanvas } = require('./verify-native-architecture.cjs');

function verifyPackagedDependencies(resources, platform, arch) {
  const archive = path.join(resources, 'app.asar');
  const metadata = JSON.parse(
    asar.extractFile(archive, 'package.json').toString()
  );
  const directory = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-package-deps-'))
  );
  try {
    asar.extractAll(archive, directory);
    const { resolve } = createRequire(path.join(directory, 'package.json'));
    Object.keys(metadata.dependencies || {}).forEach((name) => {
      let entry;
      try {
        entry = resolve(name);
      } catch {
        throw new Error(`Packaged runtime dependency is missing: ${name}`);
      }
      if (!entry.startsWith(path.join(directory, 'node_modules') + path.sep))
        throw new Error(
          `Runtime dependency resolved outside the package: ${name}`
        );
    });
    // Generated preloads must ship inside the signed archive, never be written at runtime.
    for (const name of ['site-developer-preload.cjs', 'script-runtime-preload.cjs', 'hook-panel-preload.cjs', 'hook-scene-preload.cjs', 'ai-input-preload.cjs']) {
      const file = path.join(directory, 'dist/main', name);
      if (!fs.existsSync(file) || !fs.readFileSync(file, 'utf8').includes('ipcRenderer'))
        throw new Error(`Packaged preload is missing: ${name}`);
    }
    if (metadata.dependencies?.['@browsermt/bergamot-translator']) {
      for (const name of ['translator-worker.cjs', 'bergamot-translator-worker.js', 'bergamot-translator-worker.wasm']) {
        const file = path.join(resources, 'app.asar.unpacked/dist/main/translation-engine', name);
        if (!fs.existsSync(file) || fs.statSync(file).size === 0)
          throw new Error(`Packaged offline translation engine is missing: ${name}`);
      }
    }
    if (metadata.dependencies?.['kokoro-js']) {
      fs.accessSync(path.join(directory, 'dist/main/naturalVoiceWorker.cjs'));
      for (const voice of ['af_heart', 'am_michael', 'bf_emma', 'bm_george']) {
        fs.accessSync(path.join(directory, 'node_modules/kokoro-js/voices', voice + '.bin'));
      }
      if (platform === 'darwin') {
        const runtime = path.join(resources, 'app.asar.unpacked/node_modules/onnxruntime-node/bin/napi-v3/darwin', arch);
        verifyBinaryArchitecture(path.join(runtime, 'onnxruntime_binding.node'), arch);
        const library = fs.readdirSync(runtime).find(name => /^libonnxruntime.*\.dylib$/.test(name));
        if (!library) throw Error('Packaged ONNX runtime library is missing.');
        verifyBinaryArchitecture(path.join(runtime, library), arch);
      }
    }
    if (metadata.dependencies?.['node-pty']) {
      const unpacked = path.join(
        resources,
        'app.asar.unpacked/node_modules/node-pty'
      );
      const candidates = ['build/Release', `prebuilds/${platform}-${arch}`];
      const addons =
        platform === 'win32'
          ? ['conpty.node', 'conpty_console_list.node']
          : ['pty.node'];
      const nativeDirectory = candidates
        .map((p) => path.join(unpacked, p))
        .find((p) => addons.every((file) => fs.existsSync(path.join(p, file))));
      if (!nativeDirectory)
        throw new Error(
          'Packaged node-pty native addon is missing or not unpacked'
        );
      if (platform !== 'win32') {
        const helper = path.join(nativeDirectory, 'spawn-helper');
        try {
          fs.accessSync(helper, fs.constants.X_OK);
        } catch {
          throw new Error(
            'Packaged node-pty spawn-helper is missing or not executable'
          );
        }
      }
      if (platform === 'darwin') {
        ['pty.node', 'spawn-helper'].forEach((file) => {
          verifyBinaryArchitecture(path.join(nativeDirectory, file), arch);
        });
      }
    }
    verifyOptionalCanvas(resources, platform, arch);
    console.log(`Verified packaged runtime dependencies (${platform}/${arch})`);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

exports.verifyPackagedDependencies = verifyPackagedDependencies;
exports.default = async (context) => {
  const platform = context.electronPlatformName;
  const resources =
    platform === 'darwin'
      ? path.join(
          context.appOutDir,
          `${context.packager.appInfo.productFilename}.app/Contents/Resources`
        )
      : path.join(context.appOutDir, 'resources');
  const arch = require('builder-util').Arch[context.arch];
  verifyPackagedDependencies(resources, platform, arch);
  if (platform === 'darwin') {
    require('./mac-browser-registration.cjs').prepare(path.join(resources, '..', 'Info.plist'));
  }
};
