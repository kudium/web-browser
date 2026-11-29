/* Compile the local scene library at install/build time, never on menu opening. */
const fs = require('node:fs'),
  path = require('node:path');
const root = path.resolve(__dirname, '../..');
const destination = path.join(root, 'assets/hook-three.json');
const packagePath = path.join(
  path.dirname(require.resolve('three')),
  '../package.json',
);
const version = JSON.parse(fs.readFileSync(packagePath, 'utf8')).version;
try {
  const cached = JSON.parse(fs.readFileSync(destination, 'utf8'));
  if (cached.version === version && cached.revision === 2) process.exit(0);
} catch {}
const entry = path.join(
  path.dirname(require.resolve('three')),
  'three.module.js',
);
const result = require('esbuild').buildSync({
  entryPoints: [entry],
  bundle: true,
  write: false,
  platform: 'browser',
  format: 'iife',
  globalName: 'THREE',
  minify: true,
  legalComments: 'inline',
  define: { 'process.env.NODE_ENV': '"production"' },
});
fs.writeFileSync(
  destination,
  JSON.stringify({ version, revision: 2, code: result.outputFiles[0].text }),
);
