import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from 'react';
import {
  NativeContextMenu as Menu,
  showNativeContextMenu,
} from './NativeContextMenu';

export interface SuggestionAction {
  label: string;
  /** Opens a submenu instead of running. */
  actions?: SuggestionAction[];
  sublabel?: string;
  disabled?: boolean;
  run?: () => void;
}
/** Groups of actions, separated by lines. Empty groups disappear. */
export type SuggestionActions = SuggestionAction[][];

export const HideSuggestionsContext = createContext<(() => void) | undefined>(
  undefined,
);

const items = (actions: SuggestionAction[]): ReactNode[] =>
  actions.map(({ label, sublabel, disabled, run, actions: inner }) =>
    inner ? (
      <Menu.Sub key={label}>
        <Menu.SubTrigger>{label}</Menu.SubTrigger>
        {items(inner)}
      </Menu.Sub>
    ) : (
      <Menu.Item
        key={`${label}:${sublabel || ''}`}
        sublabel={sublabel}
        disabled={disabled}
        onSelect={run}
      >
        {label}
      </Menu.Item>
    ),
  );

/** A shortcut to some of a suggestion's actions, also built only when opened. */
export function SuggestionMenuButton({
  label,
  actions,
  disabled,
  children,
}: {
  label: string;
  actions: () => SuggestionAction[];
  disabled: boolean;
  children: ReactNode;
}) {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return (
    <button
      type="button"
      className="chrome-icon-button workspace-row-action"
      aria-label={label}
      aria-haspopup="menu"
      title={label}
      disabled={disabled}
      onClick={() => {
        showNativeContextMenu(
          <Menu.Content>{items(actions())}</Menu.Content>,
          () => mounted.current,
        ).catch(() => {});
      }}
    >
      {children}
    </button>
  );
}

/**
 * Every suggestion says what can be done with it: `actions` is required, so a
 * new kind cannot fall back to a menu about the widget alone. It is called only
 * when the menu opens, and must not load, save or connect to anything.
 */
export function SuggestionMenu({
  actions,
  children,
}: {
  actions: () => SuggestionActions;
  children: ReactNode;
}) {
  const hide = useContext(HideSuggestionsContext);
  return (
    <Menu.Root
      menu={() => {
        const groups = [
          ...actions(),
          hide ? [{ label: 'Hide Suggestions', run: hide }] : [],
        ].filter((group) => group.length);
        return (
          <Menu.Content>
            {groups.flatMap((group, index) => [
              // Groups have no identity beyond their order in this one menu.
              // eslint-disable-next-line react/no-array-index-key
              ...(index ? [<Menu.Separator key={`line-${index}`} />] : []),
              ...items(group),
            ])}
          </Menu.Content>
        );
      }}
    >
      {children}
    </Menu.Root>
  );
}
