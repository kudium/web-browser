// Keep enterprise policy separate from ordinary extension account storage.
const fs = require('node:fs');
const path = require('node:path');
function patchSource(source) {
  source = source.replace("session: area('session'), sync: local", "session: area('session'), sync: area('sync')");
  if (!source.includes('// Kudium: native managed storage v1')) {
    const before = '              managed: local,';
    if (!source.includes(before))
      throw new Error('Extension storage patch needs dependency review');
    source = source.replace(
      before,
      `              // Kudium: native managed storage v1
              managed: base && base.managed,`,
    );
  }
  if (source.includes('// Kudium: shared extension storage v2')) return source;
  const oldStart =
    source.indexOf('            // Kudium: shared Bitwarden storage v1') >= 0
      ? source.indexOf('            // Kudium: shared Bitwarden storage v1')
      : source.indexOf('            // Kudium: shared extension storage v1');
  if (oldStart >= 0) {
    const oldEnd = source.indexOf(
      '            const local = base && base.local;',
      oldStart,
    );
    if (oldEnd < 0) throw new Error('Previous storage adapter needs review');
    source = source.slice(0, oldStart) + source.slice(oldEnd);
  }
  const storage = '            const local = base && base.local;';
  if (!source.includes(storage))
    throw new Error('Shared vault storage needs dependency review');
  return source.replace(
    storage,
    `
            // Kudium: shared extension storage v2
            if (globalThis[Symbol.for('kudium.sharedExtensionStorageEnabled')] && extensionId && base?.local && manifest.permissions?.includes('storage')) {
              Object.defineProperty(globalThis, Symbol.for('kudium.nativeExtensionStorage'), { value: base, configurable: true });
              const event = (name, nativeEvent, filter) => {
                const remote = new ExtensionEvent(name), listeners = new Map();
                return {
                  addListener(fn) { if (listeners.has(fn)) return; const wrapped = (...args) => { if (!filter || filter(...args)) fn(...args); }; listeners.set(fn, wrapped); remote.addListener(fn); nativeEvent?.addListener(wrapped); },
                  removeListener(fn) { const wrapped = listeners.get(fn); if (!wrapped) return; remote.removeListener(fn); nativeEvent?.removeListener(wrapped); listeners.delete(fn); },
                  hasListener(fn) { return listeners.has(fn); }, hasListeners() { return listeners.size > 0; }
                };
              };
              const area = name => {
                const api = { ...base[name], onChanged: event('kudium.extensionStorage.' + name + '.onChanged') };
                for (const method of ['get', 'getKeys', 'getBytesInUse', 'set', 'remove', 'clear', 'setAccessLevel']) {
                  api[method] = (...args) => {
                    const callback = typeof args[args.length - 1] === 'function' ? args.pop() : undefined;
                    return invokeExtension2('kudium.extensionStorage')(name, method, args, ...(callback ? [callback] : []));
                  };
                }
                return api;
              };
              const local = area('local');
              return { ...base, local, session: area('session'), sync: area('sync'), managed: base.managed,
                onChanged: event('kudium.extensionStorage.onChanged', base.onChanged, (_changes, name) => name === 'managed') };
            }
${storage}`,
  );
}
function patchInstalled() {
  const root = path.resolve(__dirname, '../..');
  for (const tree of ['node_modules', 'release/app/node_modules']) {
    const file = path.join(
      root,
      tree,
      'electron-chrome-extensions/dist/chrome-extension-api.preload.js',
    );
    if (fs.existsSync(file))
      fs.writeFileSync(file, patchSource(fs.readFileSync(file, 'utf8')));
  }
}
module.exports = { patchSource, patchInstalled };
if (require.main === module) patchInstalled();
