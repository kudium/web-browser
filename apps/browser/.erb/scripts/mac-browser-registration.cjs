const { execFileSync } = require('node:child_process');

function readTypes(file, key) {
  return JSON.parse(execFileSync('/usr/bin/plutil', ['-extract', key, 'json', '-o', '-', file], { encoding: 'utf8' }));
}

// Electron Builder generates extension-only document types. Enrich its existing
// HTML entry before signing, preserving icons, PDF handling and custom schemes.
function prepare(file) {
  const schemes = readTypes(file, 'CFBundleURLTypes')
    .flatMap(type => type.CFBundleURLSchemes || []);
  if (!['http', 'https'].every(scheme => schemes.includes(scheme)))
    throw new Error('Missing macOS web browser URL schemes');
  const documents = readTypes(file, 'CFBundleDocumentTypes');
  const index = documents.findIndex(type =>
    type.CFBundleTypeRole === 'Viewer' && type.CFBundleTypeExtensions?.includes('html'));
  if (index < 0) throw new Error('Missing macOS HTML viewer');
  const types = documents[index].LSItemContentTypes || [];
  if (!types.includes('public.html')) {
    execFileSync('/usr/bin/plutil', [
      '-replace', `CFBundleDocumentTypes.${index}.LSItemContentTypes`,
      '-json', JSON.stringify([...types, 'public.html']), file,
    ]);
  }
}

module.exports = { prepare };
