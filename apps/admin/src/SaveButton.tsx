import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';

const shownFor = 2200;

/**
 * SAVED-01: a save button that answers where it was pressed. Once the server
 * confirmed the save it reads „Gespeichert“ for a moment; a failed save never
 * does. The name for assistive technology stays the action, because the
 * page's own status message already announces the result.
 */
export function SaveButton({
  busy,
  saved,
  children,
  ...button
}: {
  busy: boolean;
  /** True while the page reports this very save as confirmed. */
  saved: boolean;
  children: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const [shown, setShown] = useState(false),
    wasBusy = useRef(busy);
  useEffect(() => {
    const finished = wasBusy.current && !busy;
    wasBusy.current = busy;
    if (!finished || !saved) {
      if (busy) setShown(false);
      return;
    }
    setShown(true);
  }, [busy, saved]);
  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(() => setShown(false), shownFor);
    return () => window.clearTimeout(timer);
  }, [shown]);
  return (
    <button {...button} data-saved={shown || undefined}>
      <span className="save-label">
        <span>{children}</span>
        {shown && (
          <span aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
            >
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
            Gespeichert
          </span>
        )}
      </span>
    </button>
  );
}
