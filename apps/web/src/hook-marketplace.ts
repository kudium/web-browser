import { hookSourceValidator } from "./hook-validation";
import { createHash, randomUUID } from 'node:crypto';
import { and, desc, eq, lt, ne, or, sql, count, type SQL } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import type { Database } from './db';
import {
  authUser,
  hookListings,
  hookVersions,
  hookTargets,
  hookLikes,
  hookComments,
  hookReports,
  hookModeration,
  hookRepositorySources,
} from './schema';
import { repositoryChange, type RepositoryHook } from './hook-repository';
import {
  parseHookPackage,
  type HookPackage,
} from '../../../packages/hooks/package';
function validatedPackage(input: unknown): HookPackage {
  try {
    const pkg = parseHookPackage(input);
    hookSourceValidator.assert({ ...pkg.lifecycle, actions: pkg.actions });
    return pkg;
  } catch (error) {
    throw new HTTPException(400, { message: (error as Error).message, cause: error });
  }
}
export const packageHash = (pkg: HookPackage) =>
  createHash('sha256').update(JSON.stringify(pkg)).digest('hex');
export type HookQuery = {
  q: string;
  kind: 'all' | 'site' | 'general';
  site: string;
  sort?: 'newest' | 'trending';
};
export function hookSearch(value: string) {
  const match = /^@([a-z][a-z0-9_]{2,29})(?:\s+|$)(.*)$/i.exec(value.trim());
  return match ? { author: match[1].toLowerCase(), text: match[2].trim() } : { author: undefined, text: value.trim() };
}
export function relatedHookTerms(name: string) {
  const ignored = new Set(['hook', 'hooks', 'browser', 'kudium', 'sidebar', 'theme', 'widget', 'the', 'and', 'for', 'with']);
  return [...new Set(name.toLowerCase().match(/[a-z0-9]{3,}/g) || [])].filter(term => !ignored.has(term)).slice(0, 8);
}
export type HookCardItem = {
  hook: typeof hookListings.$inferSelect;
  author: { id: string; name: string; username: string };
  package: Pick<HookPackage, 'applicability' | 'sites'>;
};
export type RelatedHooks = { author: HookCardItem[]; similar: HookCardItem[] };
export function hookQuery(raw: Record<string, string | undefined>): HookQuery {
  const q = (raw.q || '').trim();
  const site = (raw.site || '').trim().toLowerCase();
  const kind = raw.kind || 'all';
  const sort = raw.sort || 'newest';
  if (
    !['newest', 'trending'].includes(sort) ||
    q.length > 120 ||
    site.length > 253 ||
    !['all', 'site', 'general'].includes(kind) ||
    (site && !/^[a-z0-9.-]+$/.test(site))
  )
    throw new HTTPException(400, { message: 'invalid_filters' });
  return { q, site, kind: kind as HookQuery['kind'], sort: sort as HookQuery['sort'] };
}
const fingerprint = (query: unknown) =>
  createHash('sha256').update(JSON.stringify(query)).digest('hex');
export function encodeHookCursor(
  query: unknown,
  boundary: string,
  time: string,
  id: string,
  score?: number
) {
  return Buffer.from(
    JSON.stringify({ filter: fingerprint(query), boundary, time, id, score })
  ).toString('base64url');
}
export function decodeHookCursor(value: string, query: unknown) {
  try {
    if (value.length > 1500) throw new Error();
    const c = JSON.parse(Buffer.from(value, 'base64url').toString());
    if (
      (c.score !== undefined && (!Number.isSafeInteger(c.score) || c.score < 0)) ||
      typeof c.time !== 'string' ||
      typeof c.boundary !== 'string' ||
      new Date(c.time).toISOString() !== c.time ||
      new Date(c.boundary).toISOString() !== c.boundary ||
      c.filter !== fingerprint(query) ||
      typeof c.id !== 'string' ||
      c.id.length > 100 ||
      !Number.isFinite(Date.parse(c.time)) ||
      !Number.isFinite(Date.parse(c.boundary)) ||
      c.time > c.boundary
    )
      throw new Error();
    return c as { boundary: string; time: string; id: string; score?: number };
  } catch {
    throw new HTTPException(400, { message: 'invalid_cursor' });
  }
}
export function publisherUsername(input: string) {
  const username = input.trim().toLowerCase();
  if (!/^[a-z][a-z0-9_]{2,29}$/.test(username))
    throw new HTTPException(400, { message: 'Use 3–30 letters, numbers or underscores, starting with a letter.' });
  return username;
}
export function marketplaceStore(db: Database) {
  const publicRow = async (id: string, viewer?: string, admin = false) => {
    const [row] = await db
      .select({
        hook: hookListings,
        author: { id: authUser.id, name: authUser.name, username: authUser.username },
      })
      .from(hookListings)
      .innerJoin(authUser, eq(authUser.id, hookListings.authorId))
      .where(eq(hookListings.id, id));
    if (
      !row ||
      (row.hook.status !== 'approved' && row.hook.authorId !== viewer && !admin)
    )
      throw new HTTPException(404, { message: 'hook_not_found' });
    return row;
  };
  return {
    async syncRepository(commit: string, incoming: RepositoryHook[], actor: string, dryRun = false, admin = false) {
      if (!/^[a-f0-9]{40}$/.test(commit)) throw new HTTPException(400, {message:'invalid_commit'});
      // One transaction covers the whole catalog. A failed entry cannot partially publish it.
      return db.transaction(async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('kudium-hook-repository'))`);
        const changes: {slug:string; id:string; version:number; status:string}[] = [];
        for (const item of incoming) {
          const [source] = await tx.select().from(hookRepositorySources).where(eq(hookRepositorySources.slug,item.slug));
          if (source && item.marketplaceId && source.hookId !== item.marketplaceId)
            throw new HTTPException(409, {message:`Listing identity conflict for ${item.slug}.`});
          let id = source?.hookId || item.marketplaceId;
          const [owner] = await tx.select().from(authUser).where(eq(authUser.username,item.publisher));
          if (!owner) throw new HTTPException(400, {message:`Unknown publisher @${item.publisher}.`});
          if (!admin && owner.id !== actor) throw new HTTPException(403,{message:'You can only sync your own hooks.'});
          let status = 'created';
          let previousVersion: number | undefined;
          if (id) {
            const [listing] = await tx.select().from(hookListings).where(eq(hookListings.id,id)).for('update');
            if (!listing || listing.authorId !== owner.id) throw new HTTPException(409, {message:`Publisher or listing conflict for ${item.slug}.`});
            const [release] = await tx.select().from(hookVersions).where(and(eq(hookVersions.hookId,id),eq(hookVersions.version,listing.version)));
            previousVersion = listing.version;
            try { status = repositoryChange(listing.version,release.contentHash,item); }
            catch (error) { throw new HTTPException(409,{message:(error as Error).message}); }
          } else if (item.version !== 1) throw new HTTPException(409,{message:`New hook ${item.slug} must start at version 1.`});
          if (!dryRun && status !== 'unchanged') {
            const result = await marketplaceStore(tx as unknown as Database).publish(owner.id,item.package,id,previousVersion);
            id = result.id;
          }
          if (!dryRun) await tx.insert(hookRepositorySources).values({slug:item.slug,hookId:id!,commit,syncedBy:actor})
            .onConflictDoUpdate({target:hookRepositorySources.slug,set:{commit,syncedBy:actor,syncedAt:new Date()}});
          changes.push({slug:item.slug,id:id || '',version:item.version,status});
        }
        return {commit,dryRun,changes};
      });
    },
    async imageReferenced(key: string, viewer?: string, onlyPublic = false) {
      const conditions = [sql`${hookListings.images} @> ${JSON.stringify([key])}::jsonb`];
      if(onlyPublic) conditions.push(viewer ? or(eq(hookListings.status,'approved'),eq(hookListings.authorId,viewer))! : eq(hookListings.status,'approved'));
      return (await db.select({id:hookListings.id}).from(hookListings).where(and(...conditions)).limit(1)).length>0;
    },
    async publisher(userId: string) {
      const [user] = await db.select({ username: authUser.username }).from(authUser).where(eq(authUser.id, userId));
      if (!user) throw new HTTPException(404, { message: 'publisher_not_found' });
      return user;
    },
    async updatePublisherUsername(userId: string, input: string) {
      const username = publisherUsername(input);
      try {
        const [user] = await db.update(authUser).set({ username, updatedAt: new Date() })
          .where(eq(authUser.id, userId)).returning({ username: authUser.username });
        if (!user) throw new HTTPException(404, { message: 'publisher_not_found' });
        return user;
      } catch (error: any) {
        if ((error?.constraint_name || error?.cause?.constraint_name) === 'auth_users_username_unique')
          throw new HTTPException(409, { message: 'That username is already taken. Choose another.' });
        throw error;
      }
    },
    async list(
      query: HookQuery,
      cursor?: string,
      owner?: string,
      admin = false
    ) {
      const scope = { ...query, owner: owner || '', admin, ordering: 'updated-v2-author' };
      const after = cursor ? decodeHookCursor(cursor, scope) : undefined;
      const boundary = after?.boundary || new Date().toISOString();
      const conditions = [sql`${hookListings.updatedAt} <= ${boundary}`];
      if (owner) conditions.push(eq(hookListings.authorId, owner));
      else if (!admin)
        conditions.push(sql`${hookListings.status} = 'approved'`);
      if (query.kind !== 'all')
        conditions.push(eq(hookListings.applicability, query.kind));
      const search = hookSearch(query.q);
      if (search.author) conditions.push(eq(authUser.username, search.author));
      if (search.text) {
        const [publisher] = !search.author && /^[a-z][a-z0-9_]{2,29}$/i.test(search.text)
          ? await db.select({ id: authUser.id }).from(authUser).where(eq(authUser.username, search.text.toLowerCase())).limit(1)
          : [];
        conditions.push(or(
          sql`${hookListings.name} ILIKE ${'%' + search.text.replace(/[\\%_]/g, '\\$&') + '%'}`,
          ...(publisher ? [eq(hookListings.authorId, publisher.id)] : []),
        )!);
      }
      if (query.site)
        conditions.push(
          sql`exists (select 1 from hook_targets t where t.hook_id = ${hookListings.id} and (t.host = ${query.site} or (t.include_subdomains and ${query.site} like '%.' || t.host)))`
        );
      const trending = query.sort === 'trending';
      if (after) {
        const older = or(
          lt(hookListings.updatedAt, new Date(after.time)),
          and(eq(hookListings.updatedAt, new Date(after.time)), lt(hookListings.id, after.id))
        )!;
        if (trending && after.score === undefined)
          throw new HTTPException(400, { message: 'invalid_cursor' });
        conditions.push(trending
          ? or(lt(hookListings.likes, after.score!), and(eq(hookListings.likes, after.score!), older))!
          : older);
      }
      const rows = await db
        .select({
          hook: hookListings,
          author: { id: authUser.id, name: authUser.name, username: authUser.username },
          package: hookVersions.package,
        })
        .from(hookListings)
        .innerJoin(authUser, eq(authUser.id, hookListings.authorId))
        .innerJoin(
          hookVersions,
          and(
            eq(hookVersions.hookId, hookListings.id),
            eq(hookVersions.version, hookListings.version)
          )
        )
        .where(and(...conditions))
        .orderBy(...(trending ? [desc(hookListings.likes)] : []), desc(hookListings.updatedAt), desc(hookListings.id))
        .limit(25);
      const items = rows.slice(0, 24);
      const last = items.at(-1);
      return {
        items,
        nextCursor:
          rows.length > 24 && last
            ? encodeHookCursor(
                scope,
                boundary,
                last.hook.updatedAt.toISOString(),
                last.hook.id,
                trending ? last.hook.likes : undefined
              )
            : null,
      };
    },
    async related(source: { hook: typeof hookListings.$inferSelect; package: HookPackage }): Promise<RelatedHooks> {
      // Public metadata only: no hook source, historic versions, per-card queries or browser requests.
      if (source.hook.status !== 'approved') return { author: [], similar: [] };
      const select = {
        hook: hookListings,
        author: { id: authUser.id, name: authUser.name, username: authUser.username },
        package: {
          applicability: sql<HookPackage['applicability']>`${hookVersions.package}->>'applicability'`,
          sites: sql<HookPackage['sites']>`${hookVersions.package}->'sites'`,
        },
      };
      const candidates = (extra: SQL | undefined, limit: number) => db.select(select)
        .from(hookListings).innerJoin(authUser, eq(authUser.id, hookListings.authorId))
        .innerJoin(hookVersions, and(eq(hookVersions.hookId, hookListings.id), eq(hookVersions.version, hookListings.version)))
        .where(and(eq(hookListings.status, 'approved'), ne(hookListings.id, source.hook.id), extra))
        .orderBy(desc(hookListings.updatedAt), desc(hookListings.id)).limit(limit);
      const terms = relatedHookTerms(source.hook.name);
      const hosts = source.package.sites.map(site => site.host);
      const matches = hosts.length
        ? sql`${hookListings.id} in (select hook_id from hook_targets where host in (${sql.join(hosts.map(host => sql`${host}`), sql`, `)}))`
        : terms.length
          ? sql`to_tsvector('simple', ${hookListings.name}) @@ to_tsquery('simple', ${terms.join(' | ')})`
          : undefined;
      const [author, matching] = await Promise.all([
        candidates(eq(hookListings.authorId, source.hook.authorId), 4),
        matches ? candidates(and(eq(hookListings.applicability, source.hook.applicability), matches), 8) : Promise.resolve([]),
      ]);
      const excluded = new Set([source.hook.id, ...author.map(item => item.hook.id)]);
      const similar = matching.filter(item => !excluded.has(item.hook.id)).slice(0, 4);
      if (similar.length < 4) {
        for (const item of await candidates(and(eq(hookListings.applicability, source.hook.applicability),
          sql`${hookListings.id} not in (${sql.join([...excluded, ...similar.map(item => item.hook.id)].map(id => sql`${id}`), sql`, `)})`), 4 - similar.length)) similar.push(item);
      }
      return { author, similar };
    },
    async detail(id: string, viewer?: string, admin = false) {
      const row = await publicRow(id, viewer, admin);
      const [versions, [current], likes] = await Promise.all([
        db.select({ status: hookVersions.status, version: hookVersions.version, contentHash: hookVersions.contentHash, createdAt: hookVersions.createdAt })
          .from(hookVersions).where(eq(hookVersions.hookId, id)).orderBy(desc(hookVersions.version)),
        db.select({ package: hookVersions.package }).from(hookVersions)
          .where(and(eq(hookVersions.hookId, id), eq(hookVersions.version, row.hook.version))).limit(1),
        viewer ? db.select({ hookId: hookLikes.hookId }).from(hookLikes)
          .where(and(eq(hookLikes.hookId, id), eq(hookLikes.userId, viewer))).limit(1) : Promise.resolve([]),
      ]);
      return {
        ...row,
        package: current.package,
        versions: versions
          .filter(
            (v) =>
              row.hook.authorId === viewer || admin || v.status === 'approved'
          )
          .map((v) => ({
            status: v.status,
            version: v.version,
            contentHash: v.contentHash,
            createdAt: v.createdAt,
          })),
        liked: likes.length > 0,
      };
    },
    async package(id: string, version?: number) {
      const row = await publicRow(id);
      const [release] = await db
        .select()
        .from(hookVersions)
        .where(
          and(
            eq(hookVersions.hookId, id),
            eq(hookVersions.version, version || row.hook.version)
          )
        );
      if (!release || release.status !== 'approved')
        throw new HTTPException(404, { message: 'version_not_found' });
      return {
        id,
        version: release.version,
        publisher: row.author,
        contentHash: release.contentHash,
        package: release.package,
      };
    },
    async publish(
      userId: string,
      input: unknown,
      id?: string,
      expected?: number,
      username?: string,
      images?: string[]
    ) {
      const pkg = validatedPackage(input);
      const hookId = id || randomUUID();
      const handle = username === undefined ? undefined : publisherUsername(username);
      return db.transaction(async (tx) => {
        if (handle !== undefined)
          await tx.update(authUser).set({ username: handle, updatedAt: new Date() }).where(eq(authUser.id, userId));
        let version = 1;
        let status: 'approved' | 'pending' = 'approved';
        if (id) {
          const [previous] = await tx
            .select()
            .from(hookListings)
            .where(eq(hookListings.id, id))
            .for('update');
          if (!previous || previous.authorId !== userId)
            throw new HTTPException(404, { message: 'hook_not_found' });
          if (previous.version !== expected)
            throw new HTTPException(409, {
              message: 'hook_changed_reload_before_publishing',
            });
          version = previous.version + 1;
          status = previous.status === 'approved' ? 'approved' : 'pending';
          await tx
            .update(hookListings)
            .set({
              name: pkg.name,
              description: pkg.description,
              applicability: pkg.applicability,
              version,
              status,
              updatedAt: new Date(),
              ...(images === undefined ? {} : {images}),
            })
            .where(eq(hookListings.id, id));
          await tx.delete(hookTargets).where(eq(hookTargets.hookId, id));
        } else
          await tx
            .insert(hookListings)
            .values({
              id: hookId,
              images: images || [],
              authorId: userId,
              name: pkg.name,
              description: pkg.description,
              applicability: pkg.applicability,
            });
        await tx
          .insert(hookVersions)
          .values({
            hookId,
            version,
            status,
            package: pkg,
            contentHash: packageHash(pkg),
          });
        if (pkg.sites.length)
          await tx
            .insert(hookTargets)
            .values(pkg.sites.map((site) => ({ hookId, ...site })));
        return { id: hookId, version };
      }).catch((error) => {
        if ((error?.constraint_name || error?.cause?.constraint_name) === 'auth_users_username_unique')
          throw new HTTPException(409, { message: 'That username is already taken. Choose another.' });
        throw error;
      });
    },
    async like(id: string, user: string, liked: boolean) {
      await publicRow(id);
      return db.transaction(async (tx) => {
        await tx
          .select()
          .from(hookListings)
          .where(eq(hookListings.id, id))
          .for('update');
        if (liked)
          await tx
            .insert(hookLikes)
            .values({ hookId: id, userId: user })
            .onConflictDoNothing();
        else
          await tx
            .delete(hookLikes)
            .where(and(eq(hookLikes.hookId, id), eq(hookLikes.userId, user)));
        const [total] = await tx
          .select({ value: count() })
          .from(hookLikes)
          .where(eq(hookLikes.hookId, id));
        await tx
          .update(hookListings)
          .set({ likes: total.value })
          .where(eq(hookListings.id, id));
        return { liked, likes: total.value };
      });
    },
    async comments(
      id: string,
      cursor?: string,
      viewer?: string,
      admin = false
    ) {
      await publicRow(id, viewer, admin);
      const query = { comments: id };
      const after = cursor ? decodeHookCursor(cursor, query) : undefined;
      const boundary = after?.boundary || new Date().toISOString();
      const conditions = [
        eq(hookComments.hookId, id),
        sql`${hookComments.createdAt} <= ${boundary}`,
      ];
      if (after)
        conditions.push(
          or(
            lt(hookComments.createdAt, new Date(after.time)),
            and(
              eq(hookComments.createdAt, new Date(after.time)),
              lt(hookComments.id, after.id)
            )
          )!
        );
      const rows = await db
        .select({
          id: hookComments.id,
          body: hookComments.body,
          createdAt: hookComments.createdAt,
          author: { id: authUser.id, name: authUser.name, username: authUser.username },
        })
        .from(hookComments)
        .innerJoin(authUser, eq(authUser.id, hookComments.userId))
        .where(and(...conditions))
        .orderBy(desc(hookComments.createdAt), desc(hookComments.id))
        .limit(25);
      const items = rows.slice(0, 24);
      const last = items.at(-1);
      return {
        items,
        nextCursor:
          rows.length > 24 && last
            ? encodeHookCursor(
                query,
                boundary,
                last.createdAt.toISOString(),
                last.id
              )
            : null,
      };
    },
    async comment(id: string, user: string, body: string) {
      await publicRow(id);
      const [row] = await db
        .insert(hookComments)
        .values({ id: randomUUID(), hookId: id, userId: user, body })
        .returning();
      return row;
    },
    async editComment(
      id: string,
      commentId: string,
      user: string,
      body?: string,
      admin = false
    ) {
      const [row] = await db
        .select()
        .from(hookComments)
        .where(
          and(eq(hookComments.id, commentId), eq(hookComments.hookId, id))
        );
      if (!row || (row.userId !== user && !(admin && body === undefined)))
        throw new HTTPException(404, { message: 'comment_not_found' });
      if (body !== undefined)
        await db
          .update(hookComments)
          .set({ body, updatedAt: new Date() })
          .where(eq(hookComments.id, commentId));
      else
        await db.transaction(async (tx) => {
          if (admin)
            await tx
              .insert(hookModeration)
              .values({
                id: randomUUID(),
                hookId: id,
                adminId: user,
                action: 'delete_comment',
                reason: commentId,
              });
          await tx.delete(hookComments).where(eq(hookComments.id, commentId));
        });
    },
    async report(id: string, user: string, reason: string, commentId?: string) {
      await publicRow(id);
      if (
        commentId &&
        !(
          await db
            .select()
            .from(hookComments)
            .where(
              and(eq(hookComments.hookId, id), eq(hookComments.id, commentId))
            )
        ).length
      )
        throw new HTTPException(404, { message: 'comment_not_found' });
      await db
        .insert(hookReports)
        .values({
          id: randomUUID(),
          hookId: id,
          userId: user,
          reason,
          commentId,
        });
    },
    async moderate(
      id: string,
      admin: string,
      status: 'approved' | 'pending' | 'rejected',
      reason: string
    ) {
      await publicRow(id, admin, true);
      await db.transaction(async (tx) => {
        const [listing] = await tx
          .select()
          .from(hookListings)
          .where(eq(hookListings.id, id))
          .for('update');
        if (status === 'approved') {
          const [version] = await tx.select().from(hookVersions).where(and(eq(hookVersions.hookId, id), eq(hookVersions.version, listing.version)));
          if (!version) throw new HTTPException(404, { message: 'version_not_found' });
          validatedPackage(version.package);
        }
        await tx
          .update(hookListings)
          .set({ status, statusReason: reason || null, updatedAt: new Date() })
          .where(eq(hookListings.id, id));
        await tx
          .update(hookVersions)
          .set({ status })
          .where(
            and(
              eq(hookVersions.hookId, id),
              eq(hookVersions.version, listing.version)
            )
          );
        await tx
          .insert(hookModeration)
          .values({
            id: randomUUID(),
            hookId: id,
            adminId: admin,
            action: status,
            reason,
          });
      });
    },
    async reports() {
      return db
        .select()
        .from(hookReports)
        .where(eq(hookReports.resolved, false))
        .orderBy(desc(hookReports.createdAt))
        .limit(100);
    },
    async resolveReport(id: string, admin: string) {
      await db.transaction(async (tx) => {
        const [report] = await tx
          .update(hookReports)
          .set({ resolved: true })
          .where(eq(hookReports.id, id))
          .returning();
        if (!report)
          throw new HTTPException(404, { message: 'report_not_found' });
        await tx
          .insert(hookModeration)
          .values({
            id: randomUUID(),
            hookId: report.hookId,
            adminId: admin,
            action: 'resolve_report',
            reason: id,
          });
      });
    },
  };
}
export type MarketplaceStore = ReturnType<typeof marketplaceStore>;
