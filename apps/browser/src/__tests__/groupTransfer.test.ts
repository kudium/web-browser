import { parsePortableGroup, PortableGroup } from '../browser/groupTransfer';

const data: PortableGroup = {
  format: 'kudiumbrowser-group',
  version: 1,
  name: 'Work',
  pages: [{ name: 'Example', url: 'https://example.com/', pinned: true }],
  developer: [
    {
      origin: 'https://example.com',
      config: { enabled: true, before: 'console.log(1)', after: '', css: '' },
    },
  ],
};
test('portable groups preserve pages and hook source for review', () => {
  expect(parsePortableGroup(JSON.parse(JSON.stringify(data)))).toEqual(data);
});
test.each([
  { ...data, version: 2 },
  { ...data, pages: [] },
  // eslint-disable-next-line no-script-url -- verifies unsupported URLs are rejected
  { ...data, pages: [{ name: 'Unsafe', url: 'javascript:alert(1)' }] },
  {
    ...data,
    developer: [
      { origin: 'https://example.com/path', config: data.developer[0].config },
    ],
  },
  {
    ...data,
    developer: [{ origin: 'https://example.com', config: { enabled: true } }],
  },
])('rejects invalid group files', (value) => {
  expect(() => parsePortableGroup(value)).toThrow('valid Kudium Browser group');
});

it('normalizes legacy exports into the same workspace schema used for linked folders', () => {
  const {parseGroupWorkspace} = require('../browser/groupTransfer');
  const manifest = parseGroupWorkspace({...data,emoji:'📁',homeURL:'https://example.com/'});
  expect(manifest.group).toMatchObject({name:'Work',emoji:'📁',homeURL:'https://example.com/'});
  expect(manifest.tabs[0]).toMatchObject({url:data.pages[0].url,title:'Example',pinned:true});
  expect(manifest.developer).toEqual(data.developer);
  expect(parseGroupWorkspace(JSON.parse(JSON.stringify(manifest)))).toEqual(manifest);
});
