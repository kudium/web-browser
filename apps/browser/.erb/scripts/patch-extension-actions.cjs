/* eslint-disable */
// Reviewed adapter for electron-chrome-extensions 4.10.0 renderer state.
const fs = require('fs');
const path = require('path');
function patchSource(source) {
  if (source.includes('// KudiumBrowser: profile-scoped action state v1'))
    return source;
  function replace(before, after) {
    if (!source.includes(before))
      throw new Error(
        'Extension action patch requires dependency review: ' +
          before.slice(0, 70)
      );
    source = source.replace(before, after);
  }
  replace(
    '  const observerCounts = /* @__PURE__ */ new Map();',
    '  // KudiumBrowser: profile-scoped action state v1\n  const observerCounts = /* @__PURE__ */ new Map();\n  const requests = new Map();\n  let requestNumber = 0;'
  );
  replace(
    '    getAction(extensionId) {\n      return actionMap.get(extensionId);\n    },',
    '    getAction(extensionId, partition) {\n      return actionMap.get(partition)?.get(extensionId);\n    },'
  );
  replace(
    '      const state = await invoke("browserAction.getState", partition);\n      for (const action of state.actions) {\n        actionMap.set(action.id, action);\n      }\n      queueMicrotask(() => internalEmitter.emit("-actions-update", state));\n      return state;',
    `      const request = ++requestNumber;
      requests.set(partition, request);
      const state = await invoke("browserAction.getState", partition);
      if (!observerCounts.has(partition) || requests.get(partition) !== request) return state;
      actionMap.set(partition, new Map(state.actions.map(action => [action.id, action])));
      const scoped = { ...state, partition };
      queueMicrotask(() => {
        if (observerCounts.has(partition) && requests.get(partition) === request)
          internalEmitter.emit("-actions-update", scoped);
      });
      return scoped;`
  );
  replace(
    '        observerCounts.delete(partition);',
    '        observerCounts.delete(partition);\n        actionMap.delete(partition);\n        requests.delete(partition);'
  );
  replace(
    '      __browserAction__.getState(partition);',
    '      __browserAction__.getState(partition).catch(() => {});'
  );
  replace(
    '        this.update = (state) => {',
    '        this.update = (state) => {\n          if (!this.isConnected || state.partition !== (this.partition || DEFAULT_PARTITION)) return;'
  );
  replace(
    '        const action = browserAction.getAction(this.id);',
    '        const action = browserAction.getAction(this.id, this.partition || DEFAULT_PARTITION);\n        if (!action) return;'
  );
  // Per-tab title/badge overrides must take precedence over extension defaults.
  replace(
    '        const info = { ...tabInfo, ...action };',
    '        const info = { ...action, ...tabInfo };'
  );
  return source;
}
function patchIconPreload(source) {
  const marker = '// Kudium: extension action ImageData v1';
  if (source.includes(marker)) return source;
  const start = source.indexOf('          setIcon: invokeExtension2("browserAction.setIcon", {');
  const end = source.indexOf('          setPopup: invokeExtension2(', start);
  const factory = '      const browserActionFactory = (base) => {';
  if (start < 0 || end < start || !source.includes(factory) ||
      !source.slice(start, end).includes('action.setIcon with imageData is not yet supported'))
    throw new Error('Extension icon preload patch requires dependency review');
  // Convert in the originating world, before ImageData crosses contextBridge.
  // Workers have OffscreenCanvas but no DOM. Preserve updates in call order.
  return (source.slice(0,start) + '          setIcon: setActionIcon,\n' + source.slice(end))
    .replace(factory, `      ${marker}
      const sendIcon = invokeExtension2("browserAction.setIcon");
      const encodeIcon = async image => {
        if (!(image instanceof ImageData) || image.width > 512 || image.height > 512)
          throw new TypeError("Expected an extension icon up to 512 by 512 pixels");
        const canvas = new OffscreenCanvas(image.width, image.height);
        canvas.getContext("2d").putImageData(image, 0, 0);
        const png = await canvas.convertToBlob({type:"image/png"});
        return "data:image/png;base64," + new Uint8Array(await png.arrayBuffer()).toBase64();
      };
      const prepareIcon = async details => {
        const data = details.imageData;
        if (!data) return {...details};
        if (data instanceof ImageData) return {...details, imageData: await encodeIcon(data)};
        const entries = Object.entries(data);
        if (!entries.length || entries.length > 16 || entries.some(([size]) => !/^[1-9][0-9]{0,2}$/.test(size)))
          throw new TypeError("Invalid extension icon sizes");
        const images = await Promise.all(entries.map(async ([size, image]) => [size, await encodeIcon(image)]));
        return {...details, imageData: Object.fromEntries(images)};
      };
      let iconQueue = Promise.resolve();
      function setActionIcon(details, callback) {
        const sent = Promise.all([iconQueue, prepareIcon(details)]).then(([,icon]) => sendIcon(icon));
        iconQueue = sent.catch(() => {});
        if (typeof callback !== "function") return sent;
        sent.then(() => callback(), error => {
          const runtime = chrome.runtime;
          const previous = Object.getOwnPropertyDescriptor(runtime, "lastError");
          Object.defineProperty(runtime, "lastError", {value:{message:error.message}, configurable:true});
          try { callback(); } finally {
            if (previous) Object.defineProperty(runtime, "lastError", previous);
            else delete runtime.lastError;
          }
        });
      }
${factory}`);
}

function patchInstalled() {
  const root = path.resolve(__dirname, '../..');
  for (const tree of ['node_modules', 'release/app/node_modules']) {
    const preload = path.join(root,tree,'electron-chrome-extensions/dist/chrome-extension-api.preload.js');
    if (fs.existsSync(preload)) fs.writeFileSync(preload,patchIconPreload(fs.readFileSync(preload,'utf8')));
    for (const entry of [
      'dist/cjs/browser-action.js',
      'dist/esm/browser-action.mjs',
    ]) {
      const file = path.join(root, tree, 'electron-chrome-extensions', entry);
      if (fs.existsSync(file))
        fs.writeFileSync(file, patchSource(fs.readFileSync(file, 'utf8')));
    }
    for (const entry of ['dist/cjs/index.js', 'dist/esm/index.mjs']) {
      const file = path.join(root, tree, 'electron-chrome-extensions', entry);
      if (fs.existsSync(file)) fs.writeFileSync(file, patchObserverSource(fs.readFileSync(file, 'utf8')));
    }
  }
}

function patchObserverSource(source) {
  if (source.includes('// KudiumBrowser: bounded extension observer cleanup v1')) return source;
  const beforeAdd = `        this.observers.add(observer);
        observer.once?.("destroyed", () => {
          this.observers.delete(observer);
        });`;
  const afterAdd = `        // KudiumBrowser: bounded extension observer cleanup v1
        if (this.observers.has(observer)) return;
        this.observers.add(observer);
        this.observerCleanup ||= new WeakMap();
        const cleanup = () => {
          this.observers.delete(observer);
          this.observerCleanup.delete(observer);
        };
        this.observerCleanup.set(observer, cleanup);
        observer.once?.("destroyed", cleanup);`;
  const beforeRemove = `        const { sender: observer } = event;
        this.observers.delete(observer);`;
  const afterRemove = `        const { sender: observer } = event;
        this.observers.delete(observer);
        const cleanup = this.observerCleanup?.get(observer);
        if (cleanup) observer.removeListener?.("destroyed", cleanup);
        this.observerCleanup?.delete(observer);`;
  if (!source.includes(beforeAdd) || !source.includes(beforeRemove))
    throw new Error('Extension observer patch requires dependency review');
  return source.replace(beforeAdd, afterAdd).replace(beforeRemove, afterRemove);
}
module.exports = { patchIconPreload, patchSource, patchInstalled, patchObserverSource };
if (require.main === module) patchInstalled();
