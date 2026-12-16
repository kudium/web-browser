import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { ChromeIconButton } from './ChromeIconButton';

/** One message above the page, framed like the panels it sits between. */
export function BrowserNotice({
  icon,
  children,
  actions,
  onDismiss,
  dismissLabel = 'Dismiss',
}: {
  icon?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
}) {
  return (
    <div className="browser-notice" role="status">
      {icon}
      <span className="browser-notice-copy">{children}</span>
      {actions}
      {onDismiss && (
        <ChromeIconButton icon={X} label={dismissLabel} onClick={onDismiss} />
      )}
    </div>
  );
}

BrowserNotice.defaultProps = {
  icon: undefined,
  actions: undefined,
  onDismiss: undefined,
  dismissLabel: 'Dismiss',
};
