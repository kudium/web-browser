import { Button } from '@radix-ui/themes';
import { ShieldCheck } from 'lucide-react';

/** One approval prompt for account sign-in in Sync and Cloud relay. */
export function AccountConnectionPrompt({
  code,
  busy,
  onContinue,
  onCancel,
}: {
  code?: string;
  busy: boolean;
  onContinue: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="sync-key-setup">
      <strong>
        <ShieldCheck size={18} /> Compare the device code
      </strong>
      <p>
        Finish signing in on the website, then approve this code. This page
        updates automatically.
      </p>
      <code>{code}</code>
      <div className="sync-sign-in-actions">
        <Button variant="soft" disabled={busy} onClick={onContinue}>
          Continue on website
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onCancel}>
          Cancel connection
        </Button>
      </div>
    </div>
  );
}
