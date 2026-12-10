/** Lightweight shared recovery, including lazy renderer loading failures. */
export function AIRichFallback({
  source,
  partial = false,
}: {
  source: string;
  partial?: boolean;
}) {
  return (
    <div>
      <p className="ai-rich-recovery-notice" role="status">
        {partial
          ? 'Some content could not be displayed.'
          : 'This rich response could not be displayed.'}
      </p>
      <details className="ai-rich-fallback">
        <summary>View response as text</summary>
        <pre>{source}</pre>
      </details>
    </div>
  );
}
