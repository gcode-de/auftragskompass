import { useEffect, useState } from 'react';

export function Snackbar({
  message,
  action,
  lasting = false,
}: {
  message: string;
  // DESIGN-107: one way back beside the message, e.g. „Rückgängig“.
  action?: { label: string; disabled?: boolean; onClick: () => void } | null;
  /** Stays until it is closed. */
  lasting?: boolean;
}) {
  const [shown, setShown] = useState('');
  useEffect(() => {
    setShown(message);
    if (!message || lasting) return;
    const timer = window.setTimeout(() => setShown(''), 8000);
    return () => window.clearTimeout(timer);
  }, [message, lasting]);
  return (
    <div className="snackbar" data-open={Boolean(shown)}>
      <span role="status">{shown}</span>
      {shown && action && (
        <button
          type="button"
          className="snackbar-action"
          disabled={action.disabled}
          onClick={action.onClick}
        >
          {action.label}
        </button>
      )}
      {shown && (
        <button
          type="button"
          aria-label="Meldung schließen"
          onClick={() => setShown('')}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      )}
    </div>
  );
}
