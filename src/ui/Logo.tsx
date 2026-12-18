/**
 * The Fynn Fit mark: the suite's violet tile and three-part ring, with a
 * pulse line in the middle. The same drawing makes the PWA icons
 * (scripts/generate-icons.mjs).
 */
export function Logo({ size = 72, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 512 512" role="img" aria-label="Fynn Fit">
      <defs>
        <linearGradient id="fynnfit-logo-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7d5ff0" />
          <stop offset="1" stopColor="#5a3dd0" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" fill="url(#fynnfit-logo-bg)" />
      <g fill="none" strokeWidth="50" transform="rotate(-90 256 256)">
        <circle cx="256" cy="256" r="146" stroke="#ffffff" strokeDasharray="300 618" strokeDashoffset="0" />
        <circle cx="256" cy="256" r="146" stroke="#ffffff" strokeOpacity="0.72" strokeDasharray="250 668" strokeDashoffset="-318" />
        <circle cx="256" cy="256" r="146" stroke="#ffffff" strokeOpacity="0.46" strokeDasharray="314 604" strokeDashoffset="-586" />
      </g>
      <path d="M176 262h34l22-52 40 104 24-62 14 10h26" fill="none" stroke="#ffffff" strokeWidth="26" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
