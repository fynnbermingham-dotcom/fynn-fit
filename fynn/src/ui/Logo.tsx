/**
 * The app mark: a calorie ring split in three, on the violet tint. The same
 * drawing is used for the PWA icons (see scripts/generate-icons.mjs).
 */
export function Logo({ size = 72, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 512 512"
      role="img"
      aria-label="Fynn"
    >
      <defs>
        <linearGradient id="fynn-logo-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7d5ff0" />
          <stop offset="1" stopColor="#5a3dd0" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" fill="url(#fynn-logo-bg)" />
      <g fill="none" strokeWidth="50" transform="rotate(-90 256 256)">
        <circle cx="256" cy="256" r="146" stroke="#ffffff" strokeDasharray="300 618" strokeDashoffset="0" />
        <circle cx="256" cy="256" r="146" stroke="#ffffff" strokeOpacity="0.72" strokeDasharray="250 668" strokeDashoffset="-318" />
        <circle cx="256" cy="256" r="146" stroke="#ffffff" strokeOpacity="0.46" strokeDasharray="314 604" strokeDashoffset="-586" />
      </g>
      <path
        d="M256 316c-34-14-52-44-50-80 2-30 22-56 50-72 28 16 48 42 50 72 2 36-16 66-50 80z"
        fill="#ffffff"
      />
      <path d="M256 186v118" stroke="#6a4ce2" strokeWidth="9" strokeLinecap="round" />
    </svg>
  );
}
