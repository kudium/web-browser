// Run model downloads and native ONNX inference outside the browser process.
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createReadStream } = require('node:fs');
// Development builds run from .erb/dll, smoke tests from src/main.
const runtime = require('node:module').createRequire(
  path.basename(path.dirname(__dirname)) === 'dist'
    ? __filename
    : path.resolve(__dirname, '../../release/app/package.json'),
);
const revision = '1939ad2a8e416c0acfeecc08a694d14ef25f2231';
const files = {
  'config.json': [
    44,
    'df34b4f930b23447cd4dc410fabfb42eb3f24e803e6c3f97d618fb359380a36f',
  ],
  'tokenizer.json': [
    3497,
    '77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34',
  ],
  'tokenizer_config.json': [
    113,
    'be1cb066d6ef6b074b3f15e6a6dd21ac88ff3cdaedf325f0aaed686c70f75d20',
  ],
  'onnx/model_quantized.onnx': [
    92361116,
    'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478',
  ],
};
const directory = path.join(process.argv[2], revision);
let engine;
async function verified(file, size, digest) {
  try {
    if ((await fs.stat(file)).size !== size) return false;
    const hash = createHash('sha256');
    for await (const part of createReadStream(file)) hash.update(part);
    return hash.digest('hex') === digest;
  } catch {
    return false;
  }
}
async function prepare(install) {
  for (const [name, [size, digest]] of Object.entries(files)) {
    const file = path.join(directory, name);
    if (await verified(file, size, digest)) continue;
    if (!install) return false;
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temp = file + '.partial';
    try {
      const response = await fetch(
        'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/' +
          revision +
          '/' +
          name,
        { signal: AbortSignal.timeout(300000) },
      );
      if (!response.ok) throw Error('Download failed');
      const handle = await fs.open(temp, 'w', 0o600);
      try {
        let bytes = 0;
        for await (const chunk of response.body) {
          bytes += chunk.length;
          if (bytes > size) throw Error('Unexpected size');
          await handle.writeFile(chunk);
        }
      } finally {
        await handle.close();
      }
      if (!(await verified(temp, size, digest))) throw Error('Invalid model');
      await fs.rename(temp, file);
    } finally {
      await fs.rm(temp, { force: true });
    }
  }
  return true;
}
process.parentPort.on('message', async ({ data }) => {
  try {
    if (!engine && !(await prepare(data.action === 'install'))) {
      process.parentPort.postMessage({ installed: false });
      return;
    }
    if (data.action !== 'synthesize') {
      process.parentPort.postMessage({ installed: true });
      return;
    }
    if (!engine) {
      runtime('@huggingface/transformers').env.allowRemoteModels = false;
      const { KokoroTTS } = runtime('kokoro-js');
      engine = await KokoroTTS.from_pretrained(directory, {
        dtype: 'q8',
        device: 'cpu',
      });
    }
    const { audio } = await engine.generate(data.text, {
      voice: data.voice,
      speed: data.speed,
    });
    process.parentPort.postMessage({
      installed: true,
      samples: audio,
      sampleRate: 24000,
    });
  } catch {
    process.parentPort.postMessage({
      error:
        data.action === 'install'
          ? 'Could not download or verify the speech model. Check your connection and retry.'
          : 'Could not prepare natural speech. Try a different voice or shorter text.',
    });
  }
});
