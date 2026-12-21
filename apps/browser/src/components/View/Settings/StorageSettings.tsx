import { ManagedWorkspaceSettings } from './ManagedWorkspaceSettings';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, IconButton, TextField } from '@radix-ui/themes';
import {
  Database,
  LoaderCircle,
  MoreHorizontal,
  RefreshCw,
  Search,
} from 'lucide-react';
import { browser } from '../../../browser/client';
import type { PreferenceProfile } from '../../../browser/preferences';
import {
  storageBytes,
  type StorageProfile,
  type StorageReport,
  type StorageSite,
} from '../../../browser/siteStorage';
import { GroupPicker } from '../../UI/GroupPicker';
import { EmptyState } from '../../UI/EmptyState';
import { NativeContextMenu } from '../../UI/NativeContextMenu';

export function StorageSettings({
  profiles,
}: {
  profiles: PreferenceProfile[];
}) {
  const [selected, setSelected] = useState('all');
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(100);
  const [progress, setProgress] = useState({ completed: 0, total: 0 });
  const [detailStatus, setDetailStatus] = useState<Record<string, string>>({});
  const detailAttempts = useRef(new Set<string>());
  const detailActive = useRef(0);
  const detailPaused = useRef(true);
  const pumpDetails = useRef<() => void>(() => {});
  const catalog = useRef(profiles);
  catalog.current = profiles;
  const [report, setReport] = useState<StorageReport>();
  const [loading, setLoading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const revision = useRef(0);
  const mounted = useRef(true);
  const busy = useRef(false);
  const selection = useRef(selected);
  selection.current = selected;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      detailPaused.current = true;
      ++revision.current;
    };
  }, []);
  const refresh = useCallback(
    async (force = false, targetId?: string) => {
      const token = ++revision.current;
      detailPaused.current = true;
      detailAttempts.current.clear();
      setLoading(true);
      setError('');
      setDetailStatus({});
      const unique = new Map(
        catalog.current.map((profile) => [
          profile.storageId || profile.id,
          profile,
        ]),
      );
      const targets = [...unique.keys()].filter(
        (id) =>
          selected === 'all' ||
          id ===
            (catalog.current.find((profile) => profile.id === selected)
              ?.storageId || selected),
      );
      if (targetId)
        targets.splice(
          0,
          targets.length,
          ...targets.filter((id) => id === targetId),
        );
      const limited = targets.length > 50;
      targets.splice(50);
      setProgress({ completed: 0, total: targets.length });
      let index = 0,
        completed = 0;
      const read = async () => {
        while (
          index < targets.length &&
          mounted.current &&
          token === revision.current
        ) {
          const id = targets[index++];
          try {
            const result = await browser.preferenceAction(
              'storage-list',
              id,
              force ? { refresh: true } : undefined,
            );
            if (!mounted.current || token !== revision.current) return;
            if (result && 'kind' in result && result.kind === 'storage-report')
              setReport((previous) => ({
                kind: 'storage-report',
                profiles: [
                  ...(previous?.profiles || []).filter(
                    (profile) => profile.id !== id,
                  ),
                  ...result.profiles,
                ],
                notices: [...(previous?.notices || []), ...result.notices],
              }));
          } catch (reason) {
            if (mounted.current && token === revision.current)
              setReport((previous) => ({
                kind: 'storage-report',
                profiles: previous?.profiles || [],
                notices: [
                  ...(previous?.notices || []),
                  reason instanceof Error ? reason.message : String(reason),
                ],
              }));
          }
          if (mounted.current && token === revision.current)
            setProgress({ completed: ++completed, total: targets.length });
        }
      };
      if (!targetId)
        setReport((previous) => ({
          kind: 'storage-report',
          profiles: (previous?.profiles || []).filter((profile) =>
            targets.includes(profile.id),
          ),
          notices: limited
            ? ['Showing 50 profiles. Select a profile to inspect others.']
            : [],
        }));
      await Promise.all(
        Array.from({ length: Math.min(2, targets.length) }, read),
      );
      if (mounted.current && token === revision.current) {
        detailPaused.current = false;
        setLoading(false);
      }
    },
    [selected],
  );
  const ready = profiles.length > 0;
  useEffect(() => {
    setReport(undefined);
    setMessage('');
    if (ready) void refresh();
    else setLoading(false);
    return () => {
      ++revision.current;
    };
  }, [refresh, ready]);
  useEffect(() => {
    if (
      selected !== 'all' &&
      !profiles.some((profile) => profile.id === selected)
    )
      setSelected('all');
  }, [profiles, selected]);
  const clear = async (
    profile: StorageProfile,
    kind: 'cache' | 'data',
    origin?: string,
  ) => {
    if (
      busy.current ||
      (selection.current !== 'all' &&
        (catalog.current.find((item) => item.id === selection.current)
          ?.storageId || selection.current) !== profile.id)
    )
      return;
    const token = revision.current;
    busy.current = true;
    setClearing(true);
    setError('');
    setMessage('');
    try {
      const result = await browser.preferenceAction(
        'storage-clear',
        profile.id,
        { kind, reviewId: profile.reviewId, ...(origin ? { origin } : {}) },
      );
      if (!mounted.current || token !== revision.current) return;
      if (
        result &&
        'kind' in result &&
        result.kind === 'storage-cleared' &&
        result.cleared
      ) {
        setMessage(
          `${kind === 'cache' ? 'Cached files' : 'Site data'} cleared${origin ? ` for ${new URL(origin).host}` : ` for ${profile.name}`}.`,
        );
        await refresh(true, profile.id);
      }
    } catch (reason) {
      if (mounted.current && token === revision.current)
        setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      busy.current = false;
      if (mounted.current) setClearing(false);
    }
  };
  const actions = (profile: StorageProfile, origin?: string) => (
    <NativeContextMenu.Root
      menu={() => (
        <NativeContextMenu.Content>
          <NativeContextMenu.Label>
            {origin || profile.name}
          </NativeContextMenu.Label>
          <NativeContextMenu.Item
            disabled={loading || clearing}
            onSelect={() => void clear(profile, 'cache', origin)}
          >
            Clear cached files…
          </NativeContextMenu.Item>
          <NativeContextMenu.Item
            disabled={loading || clearing}
            color="red"
            onSelect={() => void clear(profile, 'data', origin)}
          >
            Clear site data…
          </NativeContextMenu.Item>
        </NativeContextMenu.Content>
      )}
    >
      <NativeContextMenu.OptionsTrigger>
        <MoreHorizontal size={15} />
        <span className="visually-hidden">
          Storage actions for {origin || profile.name}
        </span>
      </NativeContextMenu.OptionsTrigger>
    </NativeContextMenu.Root>
  );
  const allRows = useMemo(
    () =>
      (report?.profiles || [])
        .flatMap((profile) =>
          profile.sites.map((site) => ({
            profile,
            site,
            search:
              `${site.origin} ${profile.name} ${profile.groups.join(' ')}`.toLowerCase(),
          })),
        )
        .sort((a, b) => (b.site.usageBytes ?? -1) - (a.site.usageBytes ?? -1)),
    [report],
  );
  const rows = useMemo(
    () =>
      allRows.filter((row) => row.search.includes(query.trim().toLowerCase())),
    [allRows, query],
  );
  const detailQueue = useRef({ signature: '', rows: allRows, index: 0 });
  const detailRetries = useRef<typeof allRows>([]);
  const queueSignature = `${revision.current}:${report?.profiles.map((profile) => `${profile.id}:${profile.reviewId}`).join(',')}`;
  if (detailQueue.current.signature !== queueSignature) {
    detailQueue.current = {
      signature: queueSignature,
      rows: allRows,
      index: 0,
    };
    detailRetries.current = [];
  }
  useEffect(() => setVisibleCount(100), [query, selected]);
  const loadDetails = async (profile: StorageProfile, site: StorageSite) => {
    const key = profile.reviewId + '-' + site.origin,
      token = revision.current;
    setDetailStatus((previous) => ({ ...previous, [key]: 'loading' }));
    try {
      const result = await browser.preferenceAction(
        'storage-site',
        profile.id,
        { reviewId: profile.reviewId, origin: site.origin },
      );
      if (!mounted.current || token !== revision.current) return;
      if (!result || !('kind' in result) || result.kind !== 'storage-site')
        throw new Error('Storage details unavailable.');
      setReport((previous) =>
        previous
          ? {
              ...previous,
              profiles: previous.profiles.map((current) =>
                current.id === profile.id &&
                current.reviewId === profile.reviewId
                  ? {
                      ...current,
                      sites: current.sites.map((item) =>
                        item.origin === site.origin ? result.site : item,
                      ),
                    }
                  : current,
              ),
            }
          : previous,
      );
      setDetailStatus((previous) => ({ ...previous, [key]: '' }));
    } catch {
      if (mounted.current && token === revision.current)
        setDetailStatus((previous) => ({
          ...previous,
          [key]: 'Details unavailable. Expand to retry.',
        }));
    } finally {
      --detailActive.current;
      pumpDetails.current();
    }
  };
  // One queue owns automatic reads and retries, including across refreshes.
  // Old requests occupy their slots until settled, preventing overlap spikes.
  pumpDetails.current = () => {
    if (!mounted.current || detailPaused.current || busy.current) return;
    const queue = detailQueue.current;
    while (
      detailActive.current < 2 &&
      (detailRetries.current.length || queue.index < queue.rows.length)
    ) {
      const { profile, site } =
        detailRetries.current.shift() || queue.rows[queue.index++];
      const key = `${revision.current}:${profile.reviewId}-${site.origin}`;
      if (site.detailsLoaded || detailAttempts.current.has(key)) continue;
      detailAttempts.current.add(key);
      ++detailActive.current;
      void loadDetails(profile, site);
    }
  };
  useEffect(() => {
    pumpDetails.current();
  }, [allRows, loading, clearing]);
  const pendingDetails = allRows.filter(
    ({ profile, site }) =>
      !site.detailsLoaded &&
      !detailStatus[profile.reviewId + '-' + site.origin]?.startsWith(
        'Details unavailable',
      ),
  ).length;
  const sum = (field: 'diskBytes' | 'cacheBytes') => {
    const measured =
      report?.profiles.filter((profile) => profile[field] !== null) || [];
    return measured.length
      ? measured.reduce((total, profile) => total + (profile[field] || 0), 0)
      : null;
  };
  return (
    <div
      className="storage-settings"
      aria-busy={loading || clearing || pendingDetails > 0}
    >
      <ManagedWorkspaceSettings />
      <div className="storage-toolbar">
        <GroupPicker
          value={selected}
          onChange={setSelected}
          label="Storage browser profile"
          disabled={!ready || clearing}
          options={[
            { id: 'all', name: 'All browser profiles' },
            ...profiles.map((profile) => ({
              ...profile,
              detail: profile.groups?.join(', '),
            })),
          ]}
        />
        <TextField.Root
          size="2"
          placeholder="Search websites…"
          aria-label="Search stored websites"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        >
          <TextField.Slot>
            <Search size={14} />
          </TextField.Slot>
        </TextField.Root>
        <IconButton
          size="2"
          variant="ghost"
          color="gray"
          aria-label="Refresh storage usage"
          title="Refresh storage usage"
          disabled={!ready || loading || clearing}
          onClick={() => void refresh(true)}
        >
          <RefreshCw size={15} className={loading ? 'loading-spinner' : ''} />
        </IconButton>
      </div>
      {(loading || clearing || pendingDetails > 0) && (
        <p className="storage-status" role="status">
          <LoaderCircle size={14} className="loading-spinner" />
          <span>
            {clearing
              ? 'Clearing storage…'
              : loading
                ? 'Measuring storage…'
                : 'Measuring website data…'}
          </span>
          {loading && progress.total > 1 && (
            <small>
              {progress.completed}/{progress.total}
            </small>
          )}
          {!loading && !clearing && pendingDetails > 0 && (
            <small>
              {allRows.length - pendingDetails}/{allRows.length}
            </small>
          )}
        </p>
      )}
      {error && (
        <p className="storage-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="storage-status" role="status">
          {message}
        </p>
      )}
      {report && (
        <>
          <div className="storage-totals">
            <div title="Profile file-size estimate, including cache, cookies, shared databases and extension data.">
              <strong>{storageBytes(sum('diskBytes'))}</strong>
              <span>
                Total on disk
                {report.profiles.some(
                  (profile) => profile.partial || profile.diskBytes === null,
                )
                  ? ' (partial)'
                  : ''}
              </span>
            </div>
            <div title="HTTP cache is included in the profile total, not added to it.">
              <strong>{storageBytes(sum('cacheBytes'))}</strong>
              <span>
                Included cache
                {report.profiles.some((profile) => profile.cacheBytes === null)
                  ? ' (partial)'
                  : ''}
              </span>
            </div>
            <div>
              <strong>
                {report.profiles.reduce(
                  (total, profile) => total + profile.sites.length,
                  0,
                )}
              </strong>
              <span>Websites</span>
            </div>
          </div>
          <details className="storage-profile-list" open={selected !== 'all'}>
            <summary>
              Profiles <span>{report.profiles.length}</span>
            </summary>
            {report.profiles.map((profile) => (
              <div className="storage-profile-row" key={profile.id}>
                <div>
                  <strong>{profile.name}</strong>
                  <small>{profile.groups.join(', ') || profile.name}</small>
                  <small>HTTP cache: {storageBytes(profile.cacheBytes)}</small>
                </div>
                <span>{storageBytes(profile.diskBytes)}</span>
                {actions(profile)}
              </div>
            ))}
          </details>
          {!!rows.length && (
            <p className="storage-list-label">
              Website data (excludes HTTP cache)
            </p>
          )}
          <div className="storage-website-list">
            {rows.slice(0, visibleCount).map(({ profile, site }) => (
              <div
                className="storage-website-row"
                key={`${profile.id}-${site.origin}`}
              >
                <details
                  onToggle={(event) => {
                    if (event.currentTarget.open) {
                      const key = profile.reviewId + '-' + site.origin;
                      if (
                        detailStatus[key]?.startsWith('Details unavailable')
                      ) {
                        detailAttempts.current.delete(
                          `${revision.current}:${key}`,
                        );
                        detailRetries.current.push({
                          profile,
                          site,
                          search: '',
                        });
                        pumpDetails.current();
                      }
                    }
                  }}
                >
                  <summary>
                    <div className="storage-website-copy">
                      <strong title={site.origin}>
                        {new URL(site.origin).host}
                      </strong>
                      {report.profiles.length > 1 && (
                        <small>{profile.name}</small>
                      )}
                    </div>
                    <span
                      className="storage-website-size"
                      title={
                        !site.detailsLoaded && site.usageBytes === 0
                          ? 'Website data is being measured. HTTP cache and cookie file sizes are excluded.'
                          : 'Website data estimate, excluding HTTP cache and cookie file sizes.'
                      }
                    >
                      {!site.detailsLoaded && site.usageBytes === 0 ? (
                        detailStatus[
                          profile.reviewId + '-' + site.origin
                        ]?.startsWith('Details unavailable') ? (
                          'Unavailable'
                        ) : (
                          <>
                            <LoaderCircle
                              size={12}
                              className="loading-spinner"
                            />{' '}
                            Measuring…
                          </>
                        )
                      ) : (
                        storageBytes(site.usageBytes)
                      )}
                    </span>
                  </summary>
                  <div className="storage-breakdown">
                    {detailStatus[profile.reviewId + '-' + site.origin] && (
                      <p role="status" className="storage-status">
                        {detailStatus[profile.reviewId + '-' + site.origin] ===
                          'loading' && (
                          <LoaderCircle size={12} className="loading-spinner" />
                        )}
                        {detailStatus[profile.reviewId + '-' + site.origin] ===
                        'loading'
                          ? 'Loading details…'
                          : detailStatus[profile.reviewId + '-' + site.origin]}
                      </p>
                    )}
                    <p>
                      Shared by: {profile.groups.join(', ') || profile.name}
                    </p>
                    {site.breakdown.map((item, index) => (
                      <div key={index}>
                        <span>{item.label}</span>
                        <span>{storageBytes(item.bytes)}</span>
                      </div>
                    ))}
                    <div>
                      <span>Cookies</span>
                      <span>{site.cookies}</span>
                    </div>
                    {!site.breakdown.length && (
                      <p>
                        {site.usageBytes === null
                          ? 'Storage usage could not be measured.'
                          : 'No additional storage breakdown reported.'}
                      </p>
                    )}
                  </div>
                </details>
                {actions(profile, site.origin)}
              </div>
            ))}
          </div>
          {rows.length > visibleCount && (
            <Button
              size="1"
              variant="ghost"
              color="gray"
              onClick={() => setVisibleCount((value) => value + 100)}
            >
              Show more ({rows.length - visibleCount})
            </Button>
          )}
          <details className="storage-measurement-note">
            <summary>About these estimates</summary>
            <p className="storage-help">
              Website sizes and profile disk use are estimates. Storage includes
              shared databases, cache and extension files, counted once per
              browser session. Website estimates exclude HTTP cache, cookie
              bytes and shared database overhead. Website sizes update as their
              background measurements finish. Some stored websites may not be
              listed.
            </p>
            {report.notices.map((notice, index) => (
              <p className="storage-help" role="status" key={index}>
                {notice}
              </p>
            ))}
            {report.profiles.some((profile) => profile.partial) && (
              <p className="storage-help" role="status">
                Some sizes are unavailable. Select a profile or refresh to
                retry.
              </p>
            )}
          </details>
        </>
      )}
      {!loading && !rows.length && !error && (
        <EmptyState
          icon={<Database size={26} />}
          title={
            query
              ? 'No matching websites'
              : !ready
                ? 'No browser profiles'
                : 'No stored websites found'
          }
          description="Stored website data for your browser profiles appears here."
        />
      )}
      {error && (
        <Button
          variant="soft"
          size="2"
          onClick={() => void refresh(true)}
          disabled={loading || clearing}
        >
          Try again
        </Button>
      )}
    </div>
  );
}
