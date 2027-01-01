const time = new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
  }),
  day = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' });

/** „12:40“ today, „31.12., 12:40“ before. */
function standText(at: number) {
  const date = new Date(at);
  return date.toDateString() === new Date().toDateString()
    ? time.format(date)
    : day.format(date) + ', ' + time.format(date);
}

/**
 * LASTSTATE-01: with nothing to show yet, the page says that it loads. Over
 * the last state of this device it names that state until the server answered;
 * the note lies above the page, so nothing moves when it goes.
 */
export function LoadingNote({
  loading,
  empty,
  since,
  children,
}: {
  loading: boolean;
  empty: boolean;
  /** When the shown state is from this device, its time. */
  since: number | null;
  children: string;
}) {
  if (empty) return loading ? <p role="status">{children}</p> : null;
  if (since !== null)
    return (
      <p className="stand-note" role="status">
        Stand {standText(since)}
        {loading ? ' · wird aktualisiert …' : ' · nicht aktualisiert'}
      </p>
    );
  return loading ? (
    <p className="sr-only" role="status">
      {children}
    </p>
  ) : null;
}
