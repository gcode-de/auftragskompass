/**
 * DESIGN-79: the one status line of the administration. Every panel reports
 * its flow through this line instead of repeating the ARIA contract: a normal
 * flow state is a polite status, a failed or uncertain state is an alert.
 * The line keeps its place in the layout so a state change is read where the
 * action happened.
 */
export function StatusLine({
  message,
  error = false,
}: {
  message: string;
  error?: boolean;
}) {
  return <p role={error ? 'alert' : 'status'}>{message}</p>;
}
