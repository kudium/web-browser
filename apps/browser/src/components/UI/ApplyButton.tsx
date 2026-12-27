import { Button } from '@radix-ui/themes';
import { useEffect, useState } from 'react';

export function ApplyButton({
  disabled,
  onApply,
}: {
  disabled?: boolean;
  onApply: () => void | Promise<boolean>;
}) {
  const [saved, setSaved] = useState(0);
  useEffect(() => {
    if (!saved) return undefined;
    const timer = setTimeout(() => setSaved(0), 1500);
    return () => clearTimeout(timer);
  }, [saved]);
  return (
    <Button
      type="button"
      variant="surface"
      color="gray"
      title="Save changes and keep settings open"
      disabled={disabled}
      aria-label="Apply"
      onClick={async () => {
        setSaved(0);
        const result = onApply();
        if (!result || (await result)) setSaved(Date.now());
      }}
    >
      <span aria-live="polite">{saved ? 'Saved' : 'Apply'}</span>
    </Button>
  );
}
