const fs = require('node:fs'), path = require('node:path');
function patchSource(source) {
  if (source.includes('// Kudium: Chrome event listener compatibility v1')) return source;
  const start = source.indexOf('      class ExtensionEvent {');
  const end = source.indexOf('      class ChromeSetting {', start);
  if (start < 0 || end < 0 || !source.slice(start, end).includes('electron.addExtensionListener')) throw new Error('Extension event API needs dependency review');
  return source.slice(0, start) + `      // Kudium: Chrome event listener compatibility v1
      class ExtensionEvent {
        constructor(name) { this.name = name; this.listeners = new Set(); }
        addListener(callback) { if(typeof callback !== 'function') throw new TypeError('Listener must be a function'); if(this.listeners.has(callback)) return; this.listeners.add(callback); electron.addExtensionListener(extensionId, this.name, callback); }
        removeListener(callback) { if(!this.listeners.delete(callback)) return; electron.removeExtensionListener(extensionId, this.name, callback); }
        hasListener(callback) { return this.listeners.has(callback); }
        hasListeners() { return this.listeners.size > 0; }
      }
` + source.slice(end);
}
// Registration can finish after the user selects a different page. Emit the
// creation event without selecting a background tab, even momentarily.
function patchTabRegistration(source) {
  const marker = '// Kudium: explicit tab activation v1';
  const replace = (before, after) => {
    if (!source.includes(before)) throw new Error('Extension tab activation needs dependency review: ' + before);
    source = source.replace(before, after);
  };
  // The host registers the final selection before resolving tabs.create.
  // Replaying the initial request here would undo a newer user selection.
  const commit = '// Kudium: follow committed tab state v1';
  if (!source.includes(commit)) {
    replace('    if (details.active) {\n      queueMicrotask(() => this.onActivated(tab.id));\n    }',
      '    ' + commit);
    // A document can be interactive long before its final resource loads.
    replace('      "did-navigate-in-page",\n      // url',
      '      "did-navigate",\n      "did-navigate-in-page",\n      // url');
  }
  if (source.includes(marker)) return source;
  replace('  addTab(tab, window) {\n    this.checkWebContentsArgument(tab);',
    '  ' + marker + '\n  addTab(tab, window, active = true) {\n    this.checkWebContentsArgument(tab);');
  replace('this.ctx.store.addTab(tab, window);', 'this.ctx.store.addTab(tab, window, active);');
  replace('  addTab(tab, window) {\n    if (this.tabs.has(tab)) return;',
    '  addTab(tab, window, active = true) {\n    if (this.tabs.has(tab)) return;');
  replace('    if (!activeTab) {\n      this.setActiveTab(tab);',
    '    if (active && !activeTab) {\n      this.setActiveTab(tab);');
  replace('this.emit("tab-added", tab);', 'this.emit("tab-added", tab, active);');
  replace('  observeTab(tab) {\n    const tabId = tab.id;',
    '  observeTab(tab, active) {\n    const tabId = tab.id;');
  replace('    this.onCreated(tabId);\n    this.onActivated(tabId);',
    '    this.onCreated(tabId);\n    if (active) this.onActivated(tabId);');
  replace('    this.addTab(tab, window);\n    return tab;',
    '    this.addTab(tab, window, details.active !== false);\n    return tab;');
  return source;
}
function patchInstalled() {
  for (const tree of ['node_modules', 'release/app/node_modules']) {
    const dist = path.resolve(__dirname, '../..', tree, 'electron-chrome-extensions/dist');
    const preload = path.join(dist, 'chrome-extension-api.preload.js');
    if (fs.existsSync(preload)) fs.writeFileSync(preload, patchSource(fs.readFileSync(preload, 'utf8')));
    for (const entry of ['cjs/index.js', 'esm/index.mjs']) {
      const file = path.join(dist, entry);
      if (fs.existsSync(file)) fs.writeFileSync(file, patchTabRegistration(fs.readFileSync(file, 'utf8')));
    }
  }
}
module.exports = { patchSource, patchInstalled, patchTabRegistration };
if (require.main === module) patchInstalled();
