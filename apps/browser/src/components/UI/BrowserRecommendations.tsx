import { useEffect, useState } from 'react';
import { Cloud, Download, Palette, Keyboard, Leaf, Globe, Sparkles, Blocks, Columns2, Smartphone, FormInput, History } from 'lucide-react';
import { HookIcon } from './HookIcon';
import { SuggestionMenu } from './SuggestionMenu';
import { browser } from '../../browser/client';
import { useSyncSuggestionEligibility } from './AccountSyncSuggestion';
import { RECENT_TABS_PANEL_ID } from '../../browser/sidebarPanels';

export interface RecommendationActions {
  onMarketplace: () => boolean;
  onGroupView?: () => Promise<void>;
  onOpenPanel?: (id: 'autofill' | typeof RECENT_TABS_PANEL_ID) => void;
}

const key = 'kudium-browser-recommendations-v1';
const day = 86400000;
const recommendations = [
  { id: 'hooks', icon: HookIcon, title: 'Supercharge websites with hooks', description: 'Add useful tools and make websites work your way.', action: 'Explore hooks', section: '' },
  { id: 'import', icon: Download, title: 'Bring your browser with you', description: 'Import from Arc, Chrome, Dia, Edge & more.', action: 'Import browsing data', section: 'import' },
  { id: 'sync', icon: Cloud, title: 'Sync your account', description: 'Keep spaces and groups available on your other devices.', action: 'Set up sync', section: 'sync' },
  { id: 'appearance', icon: Palette, title: 'Make Kudium feel like you', description: 'Explore themes and customize your browser layout.', action: 'Customize appearance', section: 'appearance' },
  { id: 'shortcuts', icon: Keyboard, title: 'Move faster with shortcuts', description: 'Discover quick ways to switch tabs and open your tools.', action: 'Explore shortcuts', section: 'shortcuts' },
  { id: 'group-view', icon: Columns2, title: 'Switch to Group View', description: 'See groups and their tabs side by side in this space.', action: 'Switch view' },
  { id: 'devices', icon: Smartphone, title: 'Use AI on your phone', description: 'Connect your iPhone or Android and let AI handle a task from start to finish.', action: 'Open Devices' },
  { id: 'autofill', icon: FormInput, title: 'Autofill from the sidebar', description: 'Choose saved details to fill a form on this page.', action: 'Open Autofill' },
  { id: 'recent-tabs', icon: History, title: 'Find a recent tab', description: 'Revisit tabs across all groups or narrow the list to one group.', action: 'Open Recent tabs' },
  { id: 'performance', icon: Leaf, title: 'Give your Mac some breathing room', description: 'Let inactive tabs sleep to reduce memory use.', action: 'Explore performance', section: 'performance' },
  { id: 'routing', icon: Globe, title: 'Send links to the right space', description: 'Choose where links from other apps should open.', action: 'Set up link routing', section: 'routing' },
  { id: 'ai', icon: Sparkles, title: 'Meet your browser assistant', description: 'Choose an AI model to help with pages and your workspace.', action: 'Explore Assistant', section: 'ai' },
  { id: 'extensions', icon: Blocks, title: 'Bring your favorite extensions', description: 'Use extensions in selected groups or across your browser.', action: 'Explore extensions', section: 'extensions' },
] as const;
interface RecommendationState { started: number; hiddenUntil: number; done: string[] }
function read(): RecommendationState {
  const fallback = { started: Date.now(), hiddenUntil: 0, done: [] as string[] };
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (saved && Number.isFinite(saved.started) && Number.isFinite(saved.hiddenUntil) && Array.isArray(saved.done))
      return { started: saved.started, hiddenUntil: saved.hiddenUntil, done: saved.done.filter((id: unknown) => typeof id === 'string') };
    if (localStorage.getItem('kudium-browser-import-suggestion')) fallback.done.push('import');
    if (localStorage.getItem('kudium-first-group-sync-suggestion') === 'dismissed') fallback.done.push('sync');
    localStorage.setItem(key, JSON.stringify(fallback));
  } catch { /* The current window still supports recommendations. */ }
  return fallback;
}
export function BrowserRecommendations({ onMarketplace, onGroupView, onOpenPanel }: RecommendationActions) {
  const [state, setState] = useState(read);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState<{ id: string; message: string }>();
  const [pending, setPending] = useState(false);
  const introduced = Math.min(recommendations.length, 3 + Math.floor(Math.max(0, now - state.started) / day) * 2);
  const syncEligible = useSyncSuggestionEligibility();
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const changed = (event: StorageEvent) => { if (event.key === key) { setState(read()); setError(undefined); refresh(); } };
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', changed);
    // One wakeup at the next introduction or snooze deadline; no polling.
    const nextIntroduction = state.started + (Math.floor(Math.max(0, now - state.started) / day) + 1) * day;
    const deadline = state.hiddenUntil > now ? state.hiddenUntil : nextIntroduction;
    const timer = state.hiddenUntil > now || introduced < recommendations.length
      ? window.setTimeout(refresh, Math.max(1, Math.min(2147483647, deadline - now))) : undefined;
    return () => { clearTimeout(timer); window.removeEventListener('focus', refresh); window.removeEventListener('storage', changed); };
  }, [state.started, state.hiddenUntil, now, introduced]);
  const save = (next: RecommendationState) => {
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Keep in-memory choices. */ }
    setState(next); setNow(Date.now());
  };
  const item = recommendations.slice(0, introduced).find(item =>
    !state.done.includes(item.id) &&
    (item.id !== 'sync' || syncEligible) &&
    (item.id !== 'group-view' || onGroupView) &&
    (item.id !== 'autofill' && item.id !== 'recent-tabs' || onOpenPanel)
  );
  if (now < state.hiddenUntil || !item) return null;
  const done = () => save({ ...read(), done: [...new Set([...read().done, ...state.done, item.id])] });
  const later = () => save({ ...state, hiddenUntil: Date.now() + 3 * day });
  const open = async () => {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      if (item.id === 'hooks') { if (!onMarketplace()) { setError({ id: item.id, message: 'Select an unlocked tab to explore the marketplace.' }); return; } }
      else if (item.id === 'group-view') await onGroupView?.();
      else if (item.id === 'devices') await browser.devices({ action: 'reveal' });
      else if (item.id === 'autofill') onOpenPanel?.('autofill');
      else if (item.id === 'recent-tabs') onOpenPanel?.(RECENT_TABS_PANEL_ID);
      else await browser.preferences('open', { section: item.section });
      done();
    } catch {
      setError({ id: item.id, message: 'Could not open this feature. Please try again.' });
    } finally {
      setPending(false);
    }
  };
  return <SuggestionMenu actions={() => pending ? [] : [
    [{ label: item.action, run: open }],
    [{ label: 'Not Now', sublabel: 'Returns in 3 days', run: later }, { label: 'Don’t Suggest This Again', run: done }],
  ]}><section className="browser-recommendations" aria-busy={pending} aria-label="Discover Kudium">
    <div className="recommendation-stack">
      <article className="onboarding-suggestion recommendation-card" data-front key={item.id}>
        <item.icon size={16} aria-hidden="true" /><div><strong>{item.title}</strong><p>{item.description}</p>
          <div className="recommendation-actions"><button type="button" disabled={pending} onClick={open}>{item.action}</button>
            <button className="recommendation-later" type="button" title="Hide recommendations for 3 days" disabled={pending} onClick={later}>Later</button>
          </div>
        </div>
      </article>
    </div>
    {error?.id === item.id && <p role="alert">{error.message}</p>}
  </section></SuggestionMenu>;
}
