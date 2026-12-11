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
function patchInstalled() { for(const tree of ['node_modules','release/app/node_modules']) { const file=path.resolve(__dirname,'../..',tree,'electron-chrome-extensions/dist/chrome-extension-api.preload.js');if(fs.existsSync(file))fs.writeFileSync(file,patchSource(fs.readFileSync(file,'utf8'))); } }
module.exports={patchSource,patchInstalled};if(require.main===module)patchInstalled();
