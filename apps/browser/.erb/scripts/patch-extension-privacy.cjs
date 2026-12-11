const fs = require('node:fs');
const path = require('node:path');
function patchSource(source) {
  const services = source.indexOf('      // Kudium: extension autofill privacy v1');
  const network = source.indexOf('      // Kudium: network privacy routing v1');
  if (services >= 0 && network > services) {
    const end = source.indexOf('      const apiDefinitions = {', network);
    const block = source.slice(network,end);
    source = source.slice(0,network) + source.slice(end);
    source = source.slice(0,services) + block + source.slice(services);
  }
  if (!source.includes('// Kudium: network privacy routing v1')) {
    const anchor = '      const apiDefinitions = {';
    if (!source.includes(anchor)) throw new Error('Network privacy API needs dependency review');
    source = source.replace(anchor, `      // Kudium: network privacy routing v1
      const createNetworkPrivacySetting = (area, name) => ({
        get: invokeExtension2("privacy." + area + "." + name + ".get"),
        set: invokeExtension2("privacy." + area + "." + name + ".set"),
        clear: invokeExtension2("privacy." + area + "." + name + ".clear"),
        onChange: new ExtensionEvent("privacy." + area + "." + name + ".onChange")
      });
${anchor}`);
    for (const [area,key] of [['network','networkPredictionEnabled'],['network','webRTCIPHandlingPolicy'],['websites','hyperlinkAuditingEnabled']]) {
      if (!source.includes(`${key}: new ChromeSetting()`)) throw new Error('Network privacy setting needs dependency review');
      source = source.replace(`${key}: new ChromeSetting()`, `${key}: createNetworkPrivacySetting("${area}", "${key}")`);
    }
  }
  if (source.includes('// Kudium: extension autofill privacy v1')) return source;
  const anchor = '      const apiDefinitions = {';
  if (!source.includes(anchor) || !source.includes('autofillAddressEnabled: new ChromeSetting()') || !source.includes('passwordSavingEnabled: new ChromeSetting()'))
    throw new Error('Extension privacy API needs dependency review');
  source = source.replace(anchor, `      // Kudium: extension autofill privacy v1
      const createPrivacySetting = (name) => ({
        get: invokeExtension2("privacy.services." + name + ".get"),
        set: invokeExtension2("privacy.services." + name + ".set"),
        clear: invokeExtension2("privacy.services." + name + ".clear"),
        onChange: new ExtensionEvent("privacy.services." + name + ".onChange")
      });
${anchor}`);
  for (const key of ['autofillAddressEnabled', 'autofillCreditCardEnabled', 'passwordSavingEnabled'])
    source = source.replace(`${key}: new ChromeSetting()`, `${key}: createPrivacySetting("${key}")`);
  return source;
}
function patchInstalled() {
  for (const tree of ['node_modules', 'release/app/node_modules']) {
    const file = path.resolve(__dirname, '../..', tree, 'electron-chrome-extensions/dist/chrome-extension-api.preload.js');
    if (fs.existsSync(file)) fs.writeFileSync(file, patchSource(fs.readFileSync(file, 'utf8')));
  }
}
module.exports = { patchSource, patchInstalled };
if (require.main === module) patchInstalled();
