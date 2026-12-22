import type { Session } from 'electron';
import { createHash } from 'crypto';
import {
  parseHookPackage,
  type HookPackage,
} from '../../../../packages/hooks/package';
import type { SiteHook } from '../browser/siteDeveloper';
import { hookSourceValidator } from '../browser/hookValidation';
import { hookPublisher } from './hookMarketplace';
import { SYNC_ORIGIN } from './sync/transport';
import type { Shot } from './hookSessionMedia';

type Proposal = {
  description?: string;
  changes?: string;
  account?: string;
  listingId?: string;
  expectedVersion?: number;
  license?: HookPackage['license'];
  minimumBrowserVersion?: string;
  screenshots?: string[];
};
function publisher(expected?: string) {
  const { account, publish, uploadImage } = hookPublisher();
  if (
    !account?.signedIn ||
    !account.email ||
    !account.accountId ||
    !publish ||
    !uploadImage
  )
    throw Error('Sign in through Kudium Sync Preferences before publishing.');
  if (expected && expected.toLowerCase() !== account.email.toLowerCase())
    throw Error(
      'Switch to the requested account in Kudium Sync Preferences first. No changes were sent.',
    );
  return {
    email: account.email,
    owner: account.accountId,
    publish,
    uploadImage,
  };
}
const owns = (id: string, owner: string) =>
  createHash('sha256')
    .update('better-auth\0' + id)
    .digest('hex') === owner;
// Only use a website login when the person explicitly chooses another account.
// The server checks its identity again at the point of each write.
async function websitePublisher(
  session: Session,
  email: string,
  signal: AbortSignal,
) {
  const request = async (
    path: string,
    abort: AbortSignal,
    body?: FormData | string,
    owner?: string,
  ) => {
    const response = await session.fetch(SYNC_ORIGIN + '/api/hooks/' + path, {
      method: body ? 'POST' : 'GET',
      credentials: 'include',
      redirect: 'error',
      cache: 'no-store',
      bypassCustomProtocolHandlers: true,
      headers: {
        ...(owner ? { 'X-Kudium-Publisher': owner, Origin: SYNC_ORIGIN } : {}),
        ...(typeof body === 'string'
          ? { 'Content-Type': 'application/json' }
          : {}),
      },
      signal: AbortSignal.any([abort, AbortSignal.timeout(20000)]),
      body,
    });
    if (!response.ok)
      throw Error(
        'Check the selected marketplace login in this tab group (' +
          response.status +
          ').',
      );
    return response.json();
  };
  const user = await request('publishing-account', signal);
  if (
    !user.id ||
    typeof user.email !== 'string' ||
    user.email.toLowerCase() !== email.toLowerCase()
  )
    throw Error(
      'Sign into the requested marketplace account in this tab group.',
    );
  return {
    email: user.email as string,
    owner: createHash('sha256')
      .update('better-auth\0' + user.id)
      .digest('hex'),
    uploadImage: async (bytes: Buffer, abort: AbortSignal) => {
      const form = new FormData();
      form.append(
        'image',
        new Blob([new Uint8Array(bytes)], { type: 'image/png' }),
        'preview.png',
      );
      const { key } = await request('images', abort, form, user.id);
      if (typeof key !== 'string') throw Error('Invalid image receipt.');
      return key;
    },
    publish: async (
      data: unknown,
      abort: AbortSignal,
    ): Promise<{ id: string; version: number }> =>
      request('publish', abort, JSON.stringify(data), user.id),
  };
}
async function read(path: string, signal: AbortSignal) {
  const res = await fetch(SYNC_ORIGIN + '/v1/hooks' + path, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    redirect: 'error',
  });
  if (!res.ok)
    throw Error('Could not verify marketplace listing (' + res.status + ').');
  return res.json();
}
export async function prepareHookPublication(
  hook: SiteHook,
  origin: string,
  options: Proposal,
  shots: Map<string, Shot>,
  signal: AbortSignal,
  alternateSession?: Session,
) {
  const alternate =
    options.account && alternateSession
      ? await websitePublisher(alternateSession, options.account, signal)
      : undefined;
  const { owner, email } = alternate || publisher(options.account);
  const host = new URL(origin).hostname;
  let id = options.listingId || hook.publication?.id;
  let version =
    options.expectedVersion ??
    (id === hook.publication?.id ? hook.publication?.version : undefined);
  let existing: HookPackage | undefined;
  if (!id) {
    const found = await read(
      '?' + new URLSearchParams({ q: hook.name, site: host }),
      signal,
    );
    const matches = found.items.filter(
      (row: any) => row.hook.name === hook.name && owns(row.author.id, owner),
    );
    if (matches.length > 1 || (found.nextCursor && !matches.length))
      throw Error('Specify the owned listing ID to avoid duplicates.');
    id = matches[0]?.hook.id;
  }
  if (id) {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw Error('Invalid listing ID.');
    const detail = await read('/' + id, signal);
    if (!owns(detail.author.id, owner))
      throw Error('The signed-in account does not own that listing.');
    if (version !== undefined && version !== detail.hook.version)
      throw Error(
        'Listing changed. Review the current marketplace version first.',
      );
    version = detail.hook.version;
    existing = parseHookPackage(detail.package);
  }
  const pkg = parseHookPackage({
    name: hook.name,
    schemaVersion: hook.actions?.length ? 2 : 1,
    ...(hook.actions?.length ? { actions: hook.actions } : {}),
    license:
      options.license ||
      existing?.license ||
      hook.publication?.license ||
      'MIT',
    description:
      options.description ||
      existing?.description ||
      hook.publication?.description ||
      hook.name + ' for ' + host,
    minimumBrowserVersion:
      options.minimumBrowserVersion ||
      existing?.minimumBrowserVersion ||
      '1.0.24',
    ...(hook.testUrl ? { testUrl: hook.testUrl } : {}),
    applicability: 'site',
    sites: hook.sites?.length
      ? hook.sites
      : [{ host, includeSubdomains: false }],
    path: hook.path,
    lifecycle: { before: hook.before, after: hook.after, css: hook.css },
  });
  hookSourceValidator.assert({ ...pkg.lifecycle, actions: pkg.actions });
  const pictures = options.screenshots?.map((key) => {
    const image = shots.get(key);
    if (!image) throw Error('Screenshot expired. Retake it before publishing.');
    return image;
  });
  const changes =
    options.changes ||
    Object.keys(pkg.lifecycle)
      .filter(
        (k) =>
          pkg.lifecycle[k as keyof typeof pkg.lifecycle] !==
          existing?.lifecycle[k as keyof typeof pkg.lifecycle],
      )
      .join(', ') ||
    'Listing details';
  const summary = {
    name: pkg.name,
    license: pkg.license,
    description: pkg.description,
    minimumBrowserVersion: pkg.minimumBrowserVersion,
    sites: pkg.sites,
    path: pkg.path,
    listingId: id,
    version: (version || 0) + 1,
    changes,
    screenshots: pictures?.length ?? 'keep existing',
  };
  return { summary, pkg, email, owner, pictures, version, id, alternate };
}
export type HookPublication = Awaited<
  ReturnType<typeof prepareHookPublication>
>;
export async function publishPrepared(
  plan: HookPublication,
  signal: AbortSignal,
  check: () => void,
) {
  const authorized = () => {
    signal.throwIfAborted();
    check();
    const account = plan.alternate || publisher(plan.email);
    if (account.owner !== plan.owner)
      throw Error('Account changed. Prepare the listing again.');
    return account;
  };
  const images: string[] = [];
  for (const picture of plan.pictures || [])
    images.push(await authorized().uploadImage(picture.png, signal));
  const result = await authorized().publish(
    {
      package: plan.pkg,
      ...(plan.id ? { id: plan.id, expectedVersion: plan.version } : {}),
      ...(plan.pictures ? { images } : {}),
    },
    signal,
  );
  if (
    !/^[a-zA-Z0-9_-]{1,100}$/.test(result.id) ||
    result.version !== plan.summary.version ||
    (plan.id && result.id !== plan.id)
  )
    throw Error('Unexpected receipt. Check the listing before retrying.');
  let verified = false;
  try {
    const detail = await read('/' + result.id + '/package', signal);
    verified =
      detail.version === result.version &&
      owns(detail.publisher.id, plan.owner) &&
      JSON.stringify(parseHookPackage(detail.package)) ===
        JSON.stringify(plan.pkg);
  } catch {
    /* A pending version may not be public yet. Preserve the receipt. */
  }
  return {
    ...result,
    submitted: true,
    published: verified,
    url: SYNC_ORIGIN + '/hooks/' + result.id,
  };
}
