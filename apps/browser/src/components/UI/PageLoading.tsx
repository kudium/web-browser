export function PageLoading({
  loading,
  title,
}: {
  loading: boolean;
  title: string;
}) {
  return (
    <div
      className="page-loading"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {loading && (
        <>
          <span className="loading-status-text">Loading {title}…</span>
          <div className="page-loading-track" aria-hidden="true">
            <span />
          </div>
        </>
      )}
    </div>
  );
}
