// Reuse the actual browser renderer and disposable native desktop fixture.
const fs = require('node:fs'), path = require('node:path');
process.argv.push('--group-toolbar-only');
const file = path.resolve('.erb/scripts/browser-ui-smoke.cjs');
const source = fs.readFileSync(file, 'utf8');
const marker = "require('./group-toolbar-acceptance.cjs')";
if (!source.includes(marker)) throw new Error('Update the nested sidebar fixture entry point.');
module._compile(source.replace(marker, "require('./sidebar-nested-design-check.cjs')"), file);
