import { createContext, useContext, type ReactNode } from 'react';
import { NativeContextMenu as Menu } from './NativeContextMenu';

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
