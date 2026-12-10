import type { ReactNode } from 'react';
import { Unplug } from 'lucide-react';

/** Shared authorization row for local clients and cloud connectors. */
export function ExternalAIClientRow({
  name,
  detail,
  detailTitle,
  children,
  busy,
  pending,
  onRevoke,
  revokeLabel = `Revoke ${name}`,
}: {
  name: string;
  detail?: string;
  detailTitle?: string;
  children: ReactNode;
  busy: boolean;
  pending?: boolean;
  onRevoke: () => void;
  revokeLabel?: string;
}) {
  return (
    <li className="ai-client-row" data-pending={pending || undefined}>
      <div className="ai-client-identity">
        <span title={name}>
          {name}
          {detail && <small title={detailTitle || detail}>{detail}</small>}
        </span>
        <button
          type="button"
          className="chrome-icon-button workspace-row-action ai-client-revoke"
          aria-label={revokeLabel}
          title={revokeLabel}
          disabled={busy}
          onClick={onRevoke}
        >
          <Unplug size={14} />
        </button>
      </div>
      {children}
    </li>
  );
}
