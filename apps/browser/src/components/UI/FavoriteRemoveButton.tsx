import { Minus } from 'lucide-react';

/** Unpin a shortcut without closing or deleting its underlying tab or group. */
export function FavoriteRemoveButton({ title, onRemove, onFocus }: {
  title: string;
  onRemove: () => void;
  onFocus?: () => void;
}) {
  return <button type="button" className="favorite-remove chrome-icon-button workspace-row-action"
    aria-label={`Remove ${title} from Favorites`} title="Remove from Favorites"
    onFocus={onFocus} onClick={event => { event.stopPropagation(); onRemove(); }}>
    <Minus size={14} aria-hidden="true" />
  </button>;
}
