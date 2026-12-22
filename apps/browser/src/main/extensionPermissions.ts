import type { Extension, Session } from 'electron';
import { coversHostPattern } from './extensionHostPermissions';

type Grants = { origins: string[]; permissions: string[] };
type Event = { extension?: Extension };
type Handler = { callback: (event: Event, query?: any) => any };
type Context = {
  session: Session;
  router: {
    handlers?: Map<string, Handler>;
    sendEvent: (id: string, name: string, change: Grants) => void;
  };
  store: {
    impl: {
      requestPermissions?: (
        extension: Extension,
        grants: Grants,
      ) => Promise<boolean>;
    };
  };
};

// Read the router's own session-local grants, including later revocations.
// No second permission database or inference from optional manifest entries.
const readers = new WeakMap<
  Session,
  (extension: Extension) => Grants | undefined
>();
export function grantedHosts(
  session: Session,
  extension: Extension,
): readonly string[] {
  const read = readers.get(session);
  if (read) return read(extension)?.origins ?? [];
  return extension.manifest.host_permissions ?? [];
}

function values(input: unknown): string[] {
  if (input === undefined) return [];
  if (
    !Array.isArray(input) ||
    input.length > 1000 ||
    input.some(
      (value) =>
        typeof value !== 'string' ||
        !value ||
        value.length > 2048 ||
        /[\r\n\0]/.test(value),
    )
  )
    throw new Error('Invalid extension permissions');
  return [...new Set<string>(input)];
}
function query(options: any): Grants {
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw new Error('Expected extension permissions');
  return {
    origins: values(options.origins),
    permissions: values(options.permissions),
  };
}
const covers = (patterns: string[], origin: string) =>
  patterns.some((pattern) => coversHostPattern(pattern, origin));
function missing(current: Grants, requested: Grants): Grants {
  return {
    origins: requested.origins.filter(
      (origin) => !covers(current.origins, origin),
    ),
    permissions: requested.permissions.filter(
      (value) => !current.permissions.includes(value),
    ),
  };
}
const empty = (change: Grants) =>
  !change.origins.length && !change.permissions.length;

export function attachExtensionPermissions({
  session,
  router,
  store,
}: Context) {
  const contains = router.handlers?.get('permissions.contains');
  const getAll = router.handlers?.get('permissions.getAll');
  const request = router.handlers?.get('permissions.request');
  const remove = router.handlers?.get('permissions.remove');
  if (!getAll || !contains || !request || !remove) return;
  const read = (extension: Extension): Grants | undefined =>
    getAll.callback({ extension });
  readers.set(session, read);
  contains.callback = ({ extension }, options) => {
    const current = extension && read(extension);
    return Boolean(current && empty(missing(current, query(options))));
  };
  request.callback = async ({ extension }, options) => {
    if (!extension) return false;
    const current = read(extension);
    if (!current) return false;
    const change = missing(current, query(options));
    if (empty(change)) return true;
    const { manifest } = extension;
    const declared = {
      origins: values(manifest.optional_host_permissions),
      permissions: values(manifest.optional_permissions),
    };
    if (!empty(missing(declared, change)))
      throw new Error('Extension requested undeclared access');
    const before = current.origins;
    if (!(await store.impl.requestPermissions?.(extension, change)))
      return false;
    // A prompt may outlive its package or another permission decision.
    if (read(extension) !== current || current.origins !== before) return false;
    // Dependency records initially alias manifest arrays. Never mutate those.
    current.origins = [...current.origins, ...change.origins];
    current.permissions = [...current.permissions, ...change.permissions];
    router.sendEvent(extension.id, 'permissions.onAdded', change);
    return true;
  };
  remove.callback = ({ extension }, options) => {
    if (!extension) return false;
    const current = read(extension);
    if (!current) return false;
    const change = query(options);
    const { manifest } = extension;
    if (
      change.permissions.some(
        (p) =>
          manifest.permissions?.includes(p) || !current.permissions.includes(p),
      ) ||
      change.origins.some(
        (o) =>
          covers(manifest.host_permissions ?? [], o) ||
          !current.origins.includes(o),
      )
    )
      return false;
    if (empty(change)) return true;
    current.origins = current.origins.filter(
      (o) => !change.origins.includes(o),
    );
    current.permissions = current.permissions.filter(
      (p) => !change.permissions.includes(p),
    );
    router.sendEvent(extension.id, 'permissions.onRemoved', change);
    return true;
  };
}
