import {beforeAll,afterAll,describe,expect,test} from 'bun:test';
import {createHash,randomUUID} from 'node:crypto';
import {eq} from 'drizzle-orm';
import {migrate} from 'drizzle-orm/postgres-js/migrator';
import {parseHookCatalog,fetchHookCatalog,latestHookCommit,repositoryChange,type RepositoryHook} from '../src/hook-repository';
import {parseHookPackage} from '../../../packages/hooks/package';
import {connect} from '../src/db';
import {marketplaceStore,packageHash} from '../src/hook-marketplace';
import {authUser,hookListings,hookRepositorySources} from '../src/schema';
const pkg = parseHookPackage({schemaVersion:1,minimumBrowserVersion:'1.0.0',name:'Reader',description:'Reading',license:'MIT',applicability:'general',sites:[],path:'/*',lifecycle:{before:'',after:'',css:'p{line-height:1.7}'}});
const bytes = JSON.stringify(pkg);
const item = {slug:'reader',publisher:'kudium',version:1,path:'hooks/reader/package.json',sha256:createHash('sha256').update(bytes).digest('hex')};
const commit = 'a'.repeat(40);
test('latest version uses the fixed GitHub ref, then catalog reads stay pinned to its commit',async()=>{
  const calls:string[]=[];
  const fetcher=async(url:string,init?:RequestInit)=>{
    calls.push(url);
    expect(init?.redirect).toBe('error');
    expect(init?.signal).toBeTruthy();
    return new Response(JSON.stringify(url.includes('api.github.com')?{object:{type:'commit',sha:commit}}:{schemaVersion:1,hooks:[]}));
  };
  const resolved=await latestHookCommit(fetcher);
  await fetchHookCatalog(resolved,fetcher);
  expect(calls).toEqual(['https://api.github.com/repos/kudium/web-browser-hooks/git/ref/heads/main',`https://raw.githubusercontent.com/kudium/web-browser-hooks/${commit}/catalog.json`]);
});
test('latest version rejects rate limits, invalid refs, empty and oversized responses',async()=>{
  await expect(latestHookCommit(async()=>new Response('{}',{status:403}))).rejects.toThrow('Try again');
  for(const object of [{type:'tag',sha:commit},{type:'commit',sha:'main'},{}])
    await expect(latestHookCommit(async()=>new Response(JSON.stringify({object})))).rejects.toThrow('valid repository version');
  await expect(latestHookCommit(async()=>new Response(null))).rejects.toThrow('empty');
  await expect(latestHookCommit(async()=>new Response(' '.repeat(16385)))).rejects.toThrow('size limit');
});
test('catalog rejects traversal, unknown settings, duplicate identities and mismatched paths',()=>{
  expect(parseHookCatalog({schemaVersion:1,hooks:[item]}).hooks).toHaveLength(1);
  for(const hooks of [[{...item,path:'../../secret'}],[item,item],[{...item,path:'hooks/other/package.json'}],[{...item,token:'secret'}]])
    expect(()=>parseHookCatalog({schemaVersion:1,hooks})).toThrow();
});
test('fetch pins every package to one commit and rejects corrupt or oversized packages',async()=>{
  const calls:string[]=[];
  const fetcher = async(url:string)=>{calls.push(url);return new Response(url.endsWith('catalog.json')?JSON.stringify({schemaVersion:1,hooks:[item]}):bytes);};
  const catalog = await fetchHookCatalog(commit,fetcher);
  expect(catalog.hooks[0].package).toEqual(pkg);
  expect(calls).toEqual([`https://raw.githubusercontent.com/kudium/web-browser-hooks/${commit}/catalog.json`,`https://raw.githubusercontent.com/kudium/web-browser-hooks/${commit}/${item.path}`]);
  await expect(fetchHookCatalog('main',fetcher)).rejects.toThrow('commit SHA');
  const broken = async(url:string)=>new Response(url.endsWith('catalog.json')?JSON.stringify({schemaVersion:1,hooks:[item]}):'{}');
  await expect(fetchHookCatalog(commit,broken)).rejects.toThrow('Checksum');
  await expect(fetchHookCatalog(commit,async()=>new Response(' '.repeat(256*1024+1)))).rejects.toThrow('limit');
});
test('same version is immutable, retries are idempotent and web changes require reconciliation',()=>{
  const incoming:RepositoryHook={...item,package:pkg};
  expect(repositoryChange(1,packageHash(pkg),incoming)).toBe('unchanged');
  expect(()=>repositoryChange(2,packageHash(pkg),incoming)).toThrow('conflict');
  expect(()=>repositoryChange(1,'0'.repeat(64),incoming)).toThrow('conflict');
  expect(repositoryChange(1,packageHash(pkg),{...incoming,version:2})).toBe('updated');
});
test('manifest holds author, identity and version while the catalog only indexes its checksum',async()=>{
  const manifest={manifestVersion:1,version:3,marketplaceId:'existing',author:{name:'Kudium',username:'kudium'},hook:pkg};
  const body=JSON.stringify(manifest);
  const index={schemaVersion:1,hooks:[{slug:'reader',path:'hooks/reader/manifest.json',sha256:createHash('sha256').update(body).digest('hex')}]};
  const result=await fetchHookCatalog(commit,async url=>new Response(url.endsWith('catalog.json')?JSON.stringify(index):body));
  expect(result.hooks[0]).toMatchObject({publisher:'kudium',version:3,marketplaceId:'existing',package:pkg});
  const conflicting={...index,hooks:[{...index.hooks[0],publisher:'other'}]};
  await expect(fetchHookCatalog(commit,async url=>new Response(url.endsWith('catalog.json')?JSON.stringify(conflicting):body))).rejects.toThrow('disagree');
});
describe.skipIf(!process.env.TEST_DATABASE_URL)('repository to marketplace PostgreSQL integration',()=>{
  const {db,client}=connect(process.env.TEST_DATABASE_URL!);
  const store=marketplaceStore(db);
  const owner=randomUUID(),other=randomUUID(),handle=`repo_${randomUUID().replaceAll('-','').slice(0,12)}`;
  const slug=`reader-${randomUUID().replaceAll('-','')}`;
  let id:string;
  const incoming=():RepositoryHook=>({...item,slug,publisher:handle,path:`hooks/${slug}/package.json`,marketplaceId:id,package:pkg});
  beforeAll(async()=>{
    const url=new URL(process.env.TEST_DATABASE_URL!);
    if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw new Error('Use a dedicated localhost test database.');
    await migrate(db,{migrationsFolder:new URL('../drizzle',import.meta.url).pathname});
    await db.insert(authUser).values([{id:owner,name:'Owner',email:`${owner}@example.invalid`,username:handle},{id:other,name:'Other',email:`${other}@example.invalid`,username:`other_${other.replaceAll('-','').slice(0,12)}`}]);
    id=(await store.publish(owner,pkg)).id;
  });
  afterAll(async()=>{await db.delete(authUser).where(eq(authUser.id,owner));await db.delete(authUser).where(eq(authUser.id,other));await client.end();});
  test('adopts a real listing without losing identity, author, images or creating a version',async()=>{
    await db.update(hookListings).set({images:['existing/screenshot']}).where(eq(hookListings.id,id));
    expect((await store.syncRepository(commit,[incoming()],owner,true)).changes[0].status).toBe('unchanged');
    expect(await db.select().from(hookRepositorySources).where(eq(hookRepositorySources.slug,slug))).toHaveLength(0);
    await store.syncRepository(commit,[incoming()],owner);
    await store.syncRepository(commit,[incoming()],owner);
    const detail=await store.detail(id,owner);
    expect(detail.versions).toHaveLength(1);expect(detail.hook.authorId).toBe(owner);expect(detail.hook.images).toEqual(['existing/screenshot']);
    expect((await store.package(id)).package).toEqual(pkg);
  });
  test('publishes an update readable by browser package API and retains normal web publishing',async()=>{
    const next={...incoming(),version:2,package:{...pkg,description:'Updated'}};
    await store.syncRepository('b'.repeat(40),[next],owner);
    expect((await store.package(id)).version).toBe(2);
    expect((await store.package(id)).package.description).toBe('Updated');
    await store.publish(owner,{...pkg,description:'Web edit'},id,2);
    await expect(store.syncRepository(commit,[next],owner)).rejects.toThrow('conflict');
    expect((await store.package(id)).package.description).toBe('Web edit');
  });
  test('rejects cross-publisher sync and rolls back the entire catalog on a later conflict',async()=>{
    await expect(store.syncRepository(commit,[{...incoming(),version:3}],other)).rejects.toThrow('own hooks');
    const create={...incoming(),slug:`new-${slug}`,marketplaceId:undefined,version:1};
    await expect(store.syncRepository(commit,[create,incoming()],owner)).rejects.toThrow('conflict');
    expect(await db.select().from(hookRepositorySources).where(eq(hookRepositorySources.slug,create.slug))).toHaveLength(0);
  });
});
