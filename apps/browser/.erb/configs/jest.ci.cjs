const path = require('path');
const { jest: base } = require('../../package.json');
const separator = String.raw`[/\\]`;
// Keep every package transform from the main config, including nested ESM
// dependencies, and accept Windows paths as well as POSIX paths.
module.exports = {
  ...base,
  // Release checkouts are immutable. Avoid attaching a live Watchman crawl
  // to the parent workspace and its retained installer/build directories.
  watchman: false,
  rootDir: path.resolve(__dirname, '../..'),
  transform: Object.fromEntries(
    Object.entries(base.transform).map(([pattern, transformer]) => [
      pattern.replaceAll('/', separator),
      // The release pipeline runs full tsc first. Avoid constructing a second
      // TypeScript program in every recyclable Jest worker, while retaining
      // ts-jest's mock hoisting, source maps and syntax diagnostics.
      transformer === 'ts-jest'
        ? ['ts-jest', { tsconfig: { isolatedModules: true } }]
        : transformer,
    ])
  ),
  transformIgnorePatterns: base.transformIgnorePatterns.map((pattern) =>
    pattern.replaceAll('/', separator)
  ),
};
