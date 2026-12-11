// Actual browser renderer and handlers, using the shared disposable desktop fixture.
const fs = require('node:fs');
const path = require('node:path');
process.argv.push('--group-toolbar-only');
const file = path.resolve('.erb/scripts/browser-ui-smoke.cjs');
const source = fs.readFileSync(file, 'utf8');
const original = "require('./group-toolbar-acceptance.cjs')";
if (!source.includes(original)) throw new Error('Update the sidebar fixture entry point.');
module._compile(source.replace(original, "require('./sidebar-list-design-check.cjs')"), file);
