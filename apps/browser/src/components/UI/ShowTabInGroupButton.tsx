import { LocateFixed } from 'lucide-react';

export function ShowTabInGroupButton({ title, onReveal, className }: {
  title: string;
  onReveal: () => void;
  className: string;
}) {
  return <button type="button" className={`chrome-icon-button workspace-row-action ${className}`}
    aria-label={`Reveal ${title} in group`} title="Show tab in group"
    onClick={event => { event.stopPropagation(); onReveal(); }}>
    <LocateFixed size={14} aria-hidden="true" />
  </button>;
}
