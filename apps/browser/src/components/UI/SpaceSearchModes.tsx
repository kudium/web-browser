export type SpaceSearchMode = 'groups' | 'tabs';

const modeKey = 'kudiumbrowser-space-search-mode';
const modes = [
  { id: 'groups', label: 'Groups' },
  { id: 'tabs', label: 'Tabs' },
] as const;

export const savedSpaceSearchMode = (): SpaceSearchMode =>
  localStorage.getItem(modeKey) === 'tabs' ? 'tabs' : 'groups';

export const saveSpaceSearchMode = (mode: SpaceSearchMode) =>
  localStorage.setItem(modeKey, mode);

/** What the open space search looks through, with the number of results. */
export function SpaceSearchModes({
  mode,
  onChange,
  count,
  filtering,
  covered,
}: {
  mode: SpaceSearchMode;
  onChange: (mode: SpaceSearchMode) => void;
  count: number;
  filtering: boolean;
  /** Suggestions float over this row; keep its space. */
  covered?: boolean;
}) {
  const noun = mode === 'tabs' ? 'tab' : 'group';
  const summary = `${count} ${noun}${count === 1 ? '' : 's'}`;
  return (
    <div className="space-search-modes" data-covered={covered || undefined}>
      <div className="space-search-mode-switch" role="group" aria-label="Search in">
        {modes.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            // Keep typing in the field after a pointer switch.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onChange(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <span className="space-search-status" role="status">
        {filtering && !count ? 'No matches' : summary}
      </span>
    </div>
  );
}
