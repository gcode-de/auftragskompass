import { useId } from 'react';

// BRAND-02: the AuftragsKompass mark - an open ring (the course, the job that
// closes) with a needle in the dialog stripe's coral-to-amber pointing out of
// its gap. Same drawing as public/favicon.svg; decorative wherever the brand
// link already carries the name.
export function BrandMark({ size = 24 }: { size?: number }) {
  const gradient = useId();
  return (
    <svg
      className="brand-mark"
      aria-hidden="true"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      focusable="false"
    >
      <defs>
        <linearGradient id={gradient} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#ff6b69" />
          <stop offset="1" stopColor="#ffba5e" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="#12305c" />
      <path
        d="M16 7a9 9 0 1 1-9 9"
        fill="none"
        stroke="#fff"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path d="M7.5 7.5 19 13l-6 6Z" fill={`url(#${gradient})`} />
    </svg>
  );
}
