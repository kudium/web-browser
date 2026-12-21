import { Button } from '@radix-ui/themes';

export function LibraryHeader({
  count,
  noun,
  disabled,
  clearLabel = 'Clear history',
  onClear,
  title,
}: {
  count: number;
  noun: string;
  disabled: boolean;
  clearLabel?: string;
  onClear: () => void;
  title?: string;
}) {
  return (
    <header className="library-panel-header">
      <span>
        {title || `${count} ${noun}${count === 1 ? '' : 's'}`}
      </span>
      <Button size="1" variant="ghost" disabled={disabled} onClick={onClear}>
        {clearLabel}
      </Button>
    </header>
  );
}
