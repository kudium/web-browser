const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

if (process.platform === 'darwin') {
  const output = path.resolve('assets/native/kudiumbrowser-passkey-nearby');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const run = (args) => {
    const result = spawnSync('xcrun', args, { stdio: 'inherit' });
    if (result.error || result.status !== 0) {
      console.error('The passkey Bluetooth helper could not be built.');
      process.exit(1);
    }
  };
  require('./native-build-cache.cjs').cachedNativeBuild(
    {
      name: 'passkey-nearby',
      root: path.resolve(__dirname, '../..'),
      output,
      tools: ['swiftc'],
      files: [__filename, path.resolve('native/passkey-nearby')],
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
            'CoreBluetooth',
            'native/passkey-nearby/main.swift',
            ...['-sectcreate', '__TEXT', '__info_plist', 'native/passkey-nearby/Info.plist'].flatMap((arg) => ['-Xlinker', arg]),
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
