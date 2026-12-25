// DESIGN-108: a contact's initials and the icons of the ways to reach it,
// shared by the directory and the record.
export function contactInitials({ name }: { name: string }) {
  const words = name
    .split(/\s+/)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')).toLocaleUpperCase(
    'de',
  );
}
const paths = {
  phone:
    'M6.6 3.5 9 4l1.2 4-2 1.6a12 12 0 0 0 5.9 5.9l1.6-2 4 1.2.5 2.4a2 2 0 0 1-2 2.4A16 16 0 0 1 4.2 5.5a2 2 0 0 1 2.4-2Z',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
};
export function ContactIcon({ kind }: { kind: keyof typeof paths }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[kind]} />
    </svg>
  );
}
