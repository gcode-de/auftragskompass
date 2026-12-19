export type InlineSaveStateValue = 'pending' | 'saving' | 'saved' | 'error';

const labels: Record<InlineSaveStateValue, string> = {
  pending: 'Noch offen',
  saving: 'Wird gespeichert',
  saved: 'Gespeichert',
  error: 'Prüfung erforderlich',
};

// Kept outside labels so the field name stays stable.
export function InlineSaveState({
  state,
}: {
  state?: InlineSaveStateValue | undefined;
}) {
  return (
    <span
      className="inline-save-state"
      data-state={state ?? 'empty'}
      role={state ? 'status' : undefined}
      aria-hidden={state ? undefined : true}
    >
      {state ? labels[state] : '\u00a0'}
    </span>
  );
}
