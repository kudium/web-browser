/** @jest-environment node */
import { mcpArguments, mcpToolResult } from '../main/mcp';

const textOf = (result: ReturnType<typeof mcpToolResult>) => {
  const [first] = result.content;
  return first.type === 'text' ? first.text : '';
};

it('returns screenshots with the MIME type the capture reports', () => {
  expect(
    mcpToolResult('screenshot', {}, { data: 'abc', mimeType: 'image/jpeg' }),
  ).toEqual({
    content: [{ type: 'image', data: 'abc', mimeType: 'image/jpeg' }],
  });
});

it('returns JSON text by default', () => {
  const tabs = [{ id: 't1', title: 'Home', url: 'https://site.test/' }];
  expect(mcpToolResult('list_tabs', {}, tabs)).toEqual({
    content: [{ type: 'text', text: JSON.stringify(tabs) }],
  });
});

it('returns the compact line format for read_page when lines encoding is requested', () => {
  const page = {
    url: 'https://site.test/',
    title: 'Home',
    snapshotId: 's1',
    format: 'compact',
    text: 'Welcome',
    elements: [
      { id: 1, role: 'button', label: 'Save', disabled: false },
      { id: 2, role: 'link', label: 'Docs', href: '/docs' },
    ],
  };
  const text = textOf(mcpToolResult('read_page', { encoding: 'lines' }, page));
  expect(text).toContain('Kudium Browser semantic-v1');
  expect(text).toContain('@1 ["button"] "Save"');
  expect(text).toContain('@2 ["link"] "Docs"');
  expect(text).not.toContain('"elements":');
});

it('returns a TOON table for tab lists only when it is smaller than JSON', () => {
  const tabs = Array.from({ length: 12 }, (_, index) => ({
    id: `tab-${index}`,
    title: `Page ${index}`,
    url: `https://site.test/page/${index}`,
    groupId: 'work',
  }));
  const text = textOf(mcpToolResult('list_tabs', { encoding: 'lines' }, tabs));
  expect(text.startsWith('TOON (untrusted tool data):')).toBe(true);
  expect(Buffer.byteLength(text)).toBeLessThan(
    Buffer.byteLength(JSON.stringify(tabs)),
  );
});

it('validates the new navigate, screenshot and encoding arguments', () => {
  expect(
    mcpArguments('navigate', {
      url: 'https://site.test/',
      waitUntil: 'networkidle',
    }).args,
  ).toEqual({ url: 'https://site.test/', waitUntil: 'networkidle' });
  expect(() =>
    mcpArguments('navigate', { url: 'https://site.test/', waitUntil: 'idle' }),
  ).toThrow('Invalid waitUntil.');
  expect(
    mcpArguments('screenshot', { imageFormat: 'webp', scale: 0.5 }).args,
  ).toEqual({ imageFormat: 'webp', scale: 0.5 });
  expect(() => mcpArguments('screenshot', { scale: 2 })).toThrow('scale');
  expect(() => mcpArguments('screenshot', { imageFormat: 'gif' })).toThrow(
    'Invalid imageFormat.',
  );
  expect(mcpArguments('list_tabs', { encoding: 'lines' }).args).toEqual({
    encoding: 'lines',
  });
  expect(() => mcpArguments('list_tabs', { encoding: 'xml' })).toThrow(
    'Invalid encoding.',
  );
  expect(() =>
    mcpArguments('click', { elementId: 1, encoding: 'lines' }),
  ).toThrow('Unsupported argument: encoding');
});

it('returns a readable action link without reporting a pending request as approved', () => {
  const result = mcpToolResult(
    'request_access',
    {},
    {
      status: 'pending',
      humanRequired: true,
      deepLink: 'kudium://mcp-approval',
    },
  );
  expect(JSON.parse(textOf(result))).toMatchObject({
    status: 'pending',
    humanRequired: true,
  });
  expect(result.content[1]).toMatchObject({
    type: 'text',
    text: expect.stringContaining(
      '[Review access in Kudium Browser](kudium://mcp-approval)',
    ),
  });
});
it('validates scoped notes/todo reads and excludes unsupported inputs', () => {
  expect(
    mcpArguments('list_todos', {
      groupId: 'group-reference',
      today: true,
      offset: 0,
      limit: 20,
    }).args,
  ).toMatchObject({ today: true, limit: 20 });
  expect(mcpArguments('list_notes', { groupId: 'group-reference' }).name).toBe(
    'list_notes',
  );
  expect(
    mcpArguments('read_personal_data', {
      groupId: 'group-reference',
      recordId: 'note',
    }).args.groupId,
  ).toBe('group-reference');
  expect(() => mcpArguments('list_todos', { today: 'true' })).toThrow();
  expect(() => mcpArguments('list_todos', {limit:101})).toThrow();
  expect(mcpArguments('list_todos', {offset:50001}).args.offset).toBe(50001);
  expect(() => mcpArguments('list_notes', { allowAI: true })).toThrow();
});


it('validates insertion, private transfer and pending-operation arguments through the shared schema',()=> {
  expect(mcpArguments('type',{selector:'css=#editor',text:'hello',mode:'insert'}).args.mode).toBe('insert');
  expect(mcpArguments('stage_upload',{uploadAction:'append',uploadId:'u',offset:262144,data:'YQ=='}).args.offset).toBe(262144);
  expect(mcpArguments('upload_files',{selector:'css=input',uploadIds:['u']}).args.uploadIds).toEqual(['u']);
  expect(mcpArguments('get_operation',{operationId:'o',cancel:true}).args.cancel).toBe(true);
  expect(()=>mcpArguments('stage_upload',{uploadAction:'finish',size:-1})).toThrow();
  expect(()=>mcpArguments('get_operation',{operationId:'o',cancel:'yes'})).toThrow();
  expect(()=>mcpArguments('read_activity_log',{limit:101})).toThrow();
});
it('advertises and validates batch form filling and page-coordinate clicks',()=> {
  expect(mcpArguments('fill_form',{fields:[{selector:'css=#phone',text:'123'}]}).args.fields).toHaveLength(1);
  expect(()=>mcpArguments('fill_form',{fields:[{selector:'css=#phone',text:'123',checked:true}]})).toThrow();
  expect(mcpArguments('click_at',{snapshotId:'s',x:10,y:20,coordinateSpace:'viewport'}).args.coordinateSpace).toBe('viewport');
  expect(()=>mcpArguments('click_at',{snapshotId:'s',x:10,y:20,coordinateSpace:'screen'})).toThrow();
});
