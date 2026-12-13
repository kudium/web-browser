/** Export public marketplace packages. Never reads local grants or account secrets. */
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
const destination = resolve(process.argv[2] || 'hook-repository-export');
const origin = 'https://browser.kudium.com';
const json = async path => {
  const response = await fetch(new URL(path,origin),{signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
};
const catalog = {schemaVersion:1,hooks:[]};
let cursor;
const ids = new Set();
do {
  const page = await json(`/v1/hooks${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`);
  for (const {hook,author} of page.items) {
    if (ids.has(hook.id)) throw new Error('Duplicate marketplace listing.');
    ids.add(hook.id);
    const slug = hook.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
    if (catalog.hooks.some(item=>item.slug===slug)) throw new Error(`Duplicate slug ${slug}.`);
    const folder = resolve(destination,'hooks',slug);
    await mkdir(resolve(folder,'versions'),{recursive:true});
    const detail = await json(`/v1/hooks/${hook.id}`);
    const release = await json(`/v1/hooks/${hook.id}/versions/${hook.version}/package`);
    const manifest = {manifestVersion:1,version:hook.version,marketplaceId:hook.id,
      author:{name:release.publisher.name,username:release.publisher.username,url:`${origin}/hooks?q=${encodeURIComponent('@'+release.publisher.username)}`},
      screenshots:hook.images.map((_,index)=>`screenshots/${index+1}.webp`),hook:release.package};
    const bytes = JSON.stringify(manifest,null,2)+'\n';
    await writeFile(resolve(folder,'manifest.json'),bytes);
    for (const version of detail.versions.filter(item=>item.status==='approved')) {
      const historical = await json(`/v1/hooks/${hook.id}/versions/${version.version}/package`);
      await writeFile(resolve(folder,'versions',`${version.version}.json`),JSON.stringify(historical.package,null,2)+'\n');
    }
    const screenshots = [];
    for (const [index,key] of hook.images.entries()) {
      const url = `${origin}/hook-images/${key}/main.webp`;
      const response = await fetch(url,{signal:AbortSignal.timeout(15000)});
      if (!response.ok) throw new Error(`Screenshot ${url}: HTTP ${response.status}`);
      await mkdir(resolve(folder,'screenshots'),{recursive:true});
      const file = `screenshots/${index+1}.webp`;
      await writeFile(resolve(folder,file),Buffer.from(await response.arrayBuffer()));
      screenshots.push(`![Screenshot ${index+1}](${file})`);
    }
    await writeFile(resolve(folder,'README.md'),`# ${hook.name}\n\n${hook.description}\n\nPublisher: @${author.username}. License: ${release.package.license}.\n\n[Marketplace](${origin}/hooks/${hook.id}) · [Install](kudium://install-hook?url=${encodeURIComponent(`${origin}/v1/hooks/${hook.id}/package`)})\n\n${screenshots.join('\n\n')}\n`);
    catalog.hooks.push({slug,path:`hooks/${slug}/manifest.json`,sha256:createHash('sha256').update(bytes).digest('hex')});
    console.log(`Exported ${slug} v${hook.version}, ${detail.versions.filter(v=>v.status==='approved').length} versions`);
  }
  cursor = page.nextCursor;
} while (cursor);
await writeFile(resolve(destination,'catalog.json'),JSON.stringify(catalog,null,2)+'\n');
console.log(`Exported ${catalog.hooks.length} hooks to ${destination}`);
