import { Button } from '@radix-ui/themes';
import { RotateCw, ArrowLeft, LockOpen } from 'lucide-react';
import { BrowserState } from '../../browser/contracts';
import { TerminalStatus, TerminalDestination } from './TerminalStatus';
import { INSECURE_PAGE, pageFailure } from '../../browser/pageStatus';

export function PageStatus({
  state,
  url,
  retry,
  back,
  allowInsecure,
}: {
  state: BrowserState | undefined;
  url: string;
  retry: () => void;
  back: () => void;
  allowInsecure?: () => void;
}) {
  if (!state?.error) return null;
  const insecure = state.errorCode === INSECURE_PAGE;
  const message = pageFailure(state.errorCode);
  let host = '';
  try {
    host = new URL(state.failedURL || url).host;
  } catch {
    host = '';
  }
  return (
    <TerminalStatus
      tone="error"
      label={message.title}
      icon={insecure ? <LockOpen size={28} /> : undefined}
    >
      <TerminalDestination>
        <h1>{message.title}</h1>
      </TerminalDestination>
      {host && <p className="terminal-error-host">{host}</p>}
      <p className="terminal-error-description">{message.description}</p>
      <div className="terminal-status-actions">
        {insecure && state.canGoBack && (
          <Button onClick={back}>
            <ArrowLeft size={16} />
            Go back
          </Button>
        )}
        {insecure && allowInsecure && (
          <Button variant="soft" color="gray" onClick={allowInsecure}>
            Continue anyway
          </Button>
        )}
        {!insecure && (
          <Button onClick={retry}>
            <RotateCw size={16} />
            Try again
          </Button>
        )}
        {!insecure && state.canGoBack && (
          <Button variant="soft" onClick={back}>
            <ArrowLeft size={16} />
            Go back
          </Button>
        )}
      </div>
      {!insecure && (
        <details className="terminal-status-details">
          <summary>Details</summary>
          <p>{state.error}</p>
          {state.errorCode !== undefined && (
            <p>Error code: {state.errorCode}</p>
          )}
        </details>
      )}
    </TerminalStatus>
  );
}
