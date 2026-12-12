/** @jest-environment node */
import { mcpArguments } from '../main/mcp';
it.each([
  { action: 'list', path: '' },
  { action: 'preview', path: 'package.json' },
  { action: 'save', path: 'src/a.ts', text: 'new', version: 'a'.repeat(64) },
])('accepts the advertised nested fileRequest %j', (fileRequest) => {
  expect(mcpArguments('project_files', { fileRequest }).args).toEqual({
    fileRequest,
  });
});
it('validates nested project and transfer payloads against published schemas', () => {
  expect(
    mcpArguments('project_scripts', { scriptRequest: { action: 'list' } }).args,
  ).toEqual({ scriptRequest: { action: 'list' } });
  expect(
    mcpArguments('stage_upload', {
      uploadAction: 'transfer',
      name: 'image.jpg',
      sourceFile: { type: 'base64', data: 'YWJj' },
    }).args,
  ).toHaveProperty('sourceFile');
  expect(
    mcpArguments('project_terminal', {
      terminalAction: 'run',
      commandId: 'id',
      timeoutMs: 600000,
    }).args,
  ).toHaveProperty('timeoutMs', 600000);
  expect(() =>
    mcpArguments('project_files', {
      fileRequest: { action: 'list', path: '', unknown: true },
    }),
  ).toThrow();
  expect(() => mcpArguments('project_files', { fileRequest: 'bad' })).toThrow();
});
