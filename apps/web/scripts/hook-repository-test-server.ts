// Local end-to-end fixture only. Never uses production accounts or databases.
import {migrate} from 'drizzle-orm/postgres-js/migrator';
import {connect} from '../src/db';
import {createApp} from '../src/app';
import {fetchHookCatalog} from '../src/hook-repository';
import {packageHash} from '../src/hook-marketplace';
import {authUser,hookListings,hookVersions} from '../src/schema';
import type {Auth} from '../src/auth';
const url=new URL(process.env.TEST_DATABASE_URL || '');
if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||!url.pathname.endsWith('_test'))throw new Error('Requires a dedicated localhost _test database.');
const {db}=connect(url.href);
await migrate(db,{migrationsFolder:new URL('../drizzle',import.meta.url).pathname});
const commit=process.argv[2];
const catalog=await fetchHookCatalog(commit);
const owner='hook-repository-atlas-fixture';
await db.insert(authUser).values({id:owner,name:'Atlas Studio',username:'kudium',email:'hooks@atlas.example'}).onConflictDoNothing();
for(const hook of catalog.hooks){
  if(!hook.marketplaceId || hook.publisher!=='kudium')throw new Error('Fixture supports existing Kudium hooks only.');
  await db.insert(hookListings).values({id:hook.marketplaceId,authorId:owner,name:hook.package.name,description:hook.package.description,applicability:hook.package.applicability,version:hook.version}).onConflictDoNothing();
  await db.insert(hookVersions).values({hookId:hook.marketplaceId,version:hook.version,package:hook.package,contentHash:packageHash(hook.package)}).onConflictDoNothing();
}
const auth={options:{baseURL:'http://localhost:4317'},api:{getSession:async({returnHeaders}: {returnHeaders?:boolean})=>{const response={user:{id:owner,name:'Atlas Studio'}};return returnHeaders?{response,headers:new Headers()}:response;}},handler:async()=>new Response('{}')} as unknown as Auth;
const app=createApp({db,auth,assetOrigins:[]});
Bun.serve({hostname:'127.0.0.1',port:4317,fetch:app.fetch});
console.log(`Fixture ready: http://localhost:4317/hooks/repository (${catalog.hooks.length} hooks, ${commit})`);
