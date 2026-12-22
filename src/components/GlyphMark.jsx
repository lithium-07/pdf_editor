import { useId } from 'react';

export default function GlyphMark({ size = 28, className = '' }) {
  const gradId = useId();
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#222226" />
          <stop offset="100%" stopColor="#0d0d0f" />
        </linearGradient>
      </defs>
      <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="7.5" fill={`url(#${gradId})`} stroke="#3f3f46" strokeWidth="1.5" />
      <path d="M19.8 8.8A8.2 8.2 0 1 0 24.2 16.5H16.6" stroke="#fafafa" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="21.1" y="7.5" width="3.8" height="3.8" rx="0.7" transform="rotate(45 23 9.4)" fill="#3b82f6" />
    </svg>
  );
}
