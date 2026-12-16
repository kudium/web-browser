import { ChevronDown } from 'lucide-react';

/** Names the current space and opens its menu, including the other spaces. */
export function SpaceTitleButton({ name, focusLabel, onOpen }: {
  name: string;
  focusLabel?: string;
  onOpen: () => void;
}) {
  const label = focusLabel ? `Focus · ${focusLabel}` : name;
  return (
    <button
      type="button"
      className="space-title-menu"
      aria-label={`Space menu for ${name}`}
      aria-haspopup="menu"
      title={label}
      onClick={onOpen}
    >
      <span className="space-title-name">{label}</span>
      <ChevronDown size={13} aria-hidden="true" />
    </button>
  );
}
SpaceTitleButton.defaultProps = { focusLabel: undefined };
