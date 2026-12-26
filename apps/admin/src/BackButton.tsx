export function BackButton({
  onClick,
  disabled,
  view,
}: {
  onClick: () => void;
  disabled?: boolean;
  /** Closes a view that has no address of its own (DESIGN-112). */
  view?: boolean;
}) {
  return (
    <button
      className="tertiary-action back-action"
      type="button"
      data-back={view ? 'view' : 'record'}
      disabled={disabled}
      onClick={onClick}
    >
      <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M19 12H5m7-7-7 7 7 7" />
      </svg>
      <span>Zurück</span>
    </button>
  );
}
