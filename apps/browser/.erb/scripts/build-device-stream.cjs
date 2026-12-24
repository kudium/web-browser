const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

if (process.platform === 'darwin') {
  const output = path.resolve('assets/native/kudiumbrowser-device-stream');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const run = (args) => {
    const result = spawnSync('xcrun', args, { stdio: 'inherit' });
    if (result.error || result.status !== 0) {
      console.error('The device preview helper could not be built.');
      process.exit(1);
    }
  };
  require('./native-build-cache.cjs').cachedNativeBuild(
    {
      name: 'device-stream',
      root: path.resolve(__dirname, '../..'),
      output,
      tools: ['swiftc'],
      files: [__filename, path.resolve('native/device-stream')],
    },
    () => {
      try {
        ['arm64', 'x86_64'].forEach((arch) =>
          run([
            'swiftc',
            '-O',
            '-target',
            `${arch}-apple-macos12.0`,
            '-framework',
            'AVFoundation',
            'native/device-stream/main.swift',
            'native/device-stream/USBVideo.swift',
            'native/device-stream/Simulator.swift',
            'native/device-stream/Emulator.swift',
            '-import-objc-header',
            'native/device-stream/SharedMemory.h',
            ...[
              '-sectcreate',
              '__TEXT',
              '__info_plist',
              'native/device-stream/Info.plist',
            ].flatMap((arg) => ['-Xlinker', arg]),
            '-o',
            `${output}.${arch}`,
          ]),
        );
        run([
          'lipo',
          '-create',
          `${output}.arm64`,
          `${output}.x86_64`,
          '-output',
          output,
        ]);
      } finally {
        ['arm64', 'x86_64'].forEach((arch) => {
          if (fs.existsSync(`${output}.${arch}`))
            fs.unlinkSync(`${output}.${arch}`);
        });
      }
    },
  );
}
